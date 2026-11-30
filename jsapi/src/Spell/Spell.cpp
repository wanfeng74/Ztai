#include "Spell/Spell.h"
#include "Spell/RimeResources.h"

#include <rime_api.h>

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cmath>
#include <condition_variable>
#include <cstdio>
#include <cstring>
#include <deque>
#include <dlfcn.h>
#include <fcntl.h>
#include <experimental/filesystem>
#include <fstream>
#include <map>
#include <mutex>
#include <random>
#include <sstream>
#include <string>
#include <sys/resource.h>
#include <sys/stat.h>
#include <thread>
#include <unistd.h>
#include <unordered_map>
#include <vector>

namespace fs = std::experimental::filesystem;

namespace {

constexpr const char* kDataVersion = "wanxiang-pure-17.2.5+loli.1";
constexpr const char* kFullSchema = "loli_wanxiang_pure";
constexpr const char* kT9Schema = "loli_wanxiang_t9";
// 按键合批上限与单批时间预算：T9 单键全量切分在弱 ARM 上可达数百毫秒，
// 无界合批会把 Rime 串行锁连续占用秒级，拖死 JS 线程的一切同步调用。
constexpr size_t kKeyBatchLimit = 8;
constexpr int kKeyBatchBudgetMs = 180;

enum class EngineState { Idle, Starting, Ready, Error };

struct SessionRecord {
    RimeSessionId nativeId = 0;
    std::string schema;
    // 该会话累计已执行的 process_key 次数（含未处理的键）：随终态 dump 以
    // "kc" 下发，前端用它对账乐观显示——kc == 前端提交数即这帧已追平
    unsigned long long keys = 0;
};

std::string stateName(EngineState state) {
    switch (state) {
        case EngineState::Starting: return "starting";
        case EngineState::Ready: return "ready";
        case EngineState::Error: return "error";
        default: return "idle";
    }
}

std::string jsString(JSContext* ctx, JSValueConst value) {
    if (!JS_IsString(value)) return {};
    const char* raw = JS_ToCString(ctx, value);
    std::string result = raw ? raw : "";
    if (raw) JS_FreeCString(ctx, raw);
    return result;
}

std::string objectString(JSContext* ctx, JSValueConst object, const char* key) {
    if (!JS_IsObject(object)) return {};
    JSValue value = JS_GetPropertyStr(ctx, object, key);
    std::string result = jsString(ctx, value);
    JS_FreeValue(ctx, value);
    return result;
}

int objectInt(JSContext* ctx, JSValueConst object, const char* key, int fallback) {
    if (!JS_IsObject(object)) return fallback;
    JSValue value = JS_GetPropertyStr(ctx, object, key);
    int32_t result = fallback;
    if (JS_IsNumber(value)) JS_ToInt32(ctx, &result, value);
    JS_FreeValue(ctx, value);
    return result;
}

void setString(JSContext* ctx, JSValue object, const char* key, const std::string& value) {
    JS_SetPropertyStr(ctx, object, key, JS_NewStringLen(ctx, value.data(), value.size()));
}

void setBool(JSContext* ctx, JSValue object, const char* key, bool value) {
    JS_SetPropertyStr(ctx, object, key, JS_NewBool(ctx, value));
}

void setInt(JSContext* ctx, JSValue object, const char* key, int value) {
    JS_SetPropertyStr(ctx, object, key, JS_NewInt32(ctx, value));
}

bool isHanWord(const std::string& text) {
    if (text.empty() || text.size() > 96) return false;
    for (size_t i = 0; i < text.size();) {
        unsigned char c = static_cast<unsigned char>(text[i]);
        if (c < 0x80) return false;
        size_t n = c < 0xE0 ? 2 : (c < 0xF0 ? 3 : 4);
        if (i + n > text.size()) return false;
        for (size_t j = 1; j < n; ++j) {
            if ((static_cast<unsigned char>(text[i + j]) & 0xC0) != 0x80) return false;
        }
        i += n;
    }
    return true;
}

bool isPinyinCode(const std::string& code) {
    if (code.empty() || code.size() > 128) return false;
    for (char c : code) {
        if (!((c >= 'a' && c <= 'z') || c == '\'' || c == ' ')) return false;
    }
    return true;
}

std::string makeOpaqueId() {
    unsigned char bytes[16] = {};
    int fd = ::open("/dev/urandom", O_RDONLY | O_CLOEXEC);
    ssize_t count = fd >= 0 ? ::read(fd, bytes, sizeof(bytes)) : -1;
    if (fd >= 0) ::close(fd);
    if (count != static_cast<ssize_t>(sizeof(bytes))) {
        std::random_device rd;
        for (auto& byte : bytes) byte = static_cast<unsigned char>(rd());
    }
    static const char* hex = "0123456789abcdef";
    std::string id;
    id.reserve(sizeof(bytes) * 2);
    for (unsigned char byte : bytes) {
        id.push_back(hex[byte >> 4]);
        id.push_back(hex[byte & 15]);
    }
    return id;
}

// Rime 引擎：从 RimeIme.cpp 合并而来，作为 Spell 的唯一内部引擎
class RimeEngine {
public:
    static RimeEngine& Instance() {
        static RimeEngine engine;
        return engine;
    }

    void Start() {
        std::lock_guard<std::mutex> lock(mutex_);
        if (state_ == EngineState::Starting || state_ == EngineState::Ready) return;
        if (worker_.joinable()) worker_.join();
        cancelRequested_.store(false);
        errorCategory_.clear();
        resourceStatus_ = {};
        state_ = EngineState::Starting;
        worker_ = std::thread([this]() { Initialize(); });
    }

    EngineState State() const {
        // atomic 读，绝不碰 mutex_：starting 期的状态轮询若等锁，会被
        // worker 的重切分临界区一起拖住。
        return state_.load(std::memory_order_acquire);
    }

    std::string ErrorCategory() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return errorCategory_;
    }

    int ActiveSessions() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return static_cast<int>(sessions_.size());
    }

    loli::rime::ResourceStatus Resources() const {
        std::lock_guard<std::mutex> lock(mutex_);
        return resourceStatus_;
    }

    bool CreateSession(const std::string& kind, std::string* opaqueId, std::string* error) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (state_ != EngineState::Ready || !api_) {
            if (error) *error = state_ == EngineState::Starting ? "starting" : "engine_unavailable";
            return false;
        }
        RimeSessionId id = api_->create_session();
        const char* schema = kind == "t9" ? kT9Schema : kFullSchema;
        if (!id || !api_->select_schema(id, schema)) {
            if (id) api_->destroy_session(id);
            if (error) *error = "schema_unavailable";
            return false;
        }
        std::string token;
        do token = makeOpaqueId(); while (sessions_.count(token));
        sessions_[token] = {id, kind == "t9" ? "t9" : "full"};
        if (opaqueId) *opaqueId = token;
        return true;
    }

    JSValue StateObject(JSContext* ctx, const std::string& token, bool handled,
                        const std::string& forcedError = {}) {
        std::lock_guard<std::mutex> lock(mutex_);
        return StateObjectLocked(ctx, token, handled, forcedError);
    }

    JSValue ProcessKey(JSContext* ctx, const std::string& token, int keyCode, int modifiers) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = sessions_.find(token);
        if (!ReadySession(it)) return StateObjectLocked(ctx, token, false, "invalid_session");
        // 注意：这里刻意不做“preedit 超长自动上屏”保护——九键下 12 字符 preedit
        // 只相当于 4 个音节，强制上屏会把长词/长句打断（用户实测反馈）。
        // 异步模式下重切分在 worker 线程，长串最多让候选回推变慢，不会卡 JS 线程。
        bool handled = api_->process_key(it->second.nativeId, keyCode, modifiers);
        return StateObjectLocked(ctx, token, handled, {});
    }

    JSValue SelectCandidate(JSContext* ctx, const std::string& token, int index) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = sessions_.find(token);
        if (!ReadySession(it) || index < 0 || index >= 20)
            return StateObjectLocked(ctx, token, false, "invalid_candidate");
        bool handled = api_->select_candidate_on_current_page
            ? api_->select_candidate_on_current_page(it->second.nativeId, static_cast<size_t>(index))
            : api_->select_candidate(it->second.nativeId, static_cast<size_t>(index));
        return StateObjectLocked(ctx, token, handled, handled ? "" : "candidate_rejected");
    }

    JSValue ChangePage(JSContext* ctx, const std::string& token, bool backward) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = sessions_.find(token);
        if (!ReadySession(it)) return StateObjectLocked(ctx, token, false, "invalid_session");
        bool handled = api_->change_page && api_->change_page(it->second.nativeId, backward);
        return StateObjectLocked(ctx, token, handled, handled ? "" : "page_boundary");
    }

    JSValue ClearComposition(JSContext* ctx, const std::string& token) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = sessions_.find(token);
        if (!ReadySession(it)) return StateObjectLocked(ctx, token, false, "invalid_session");
        api_->clear_composition(it->second.nativeId);
        return StateObjectLocked(ctx, token, true, {});
    }

    bool DestroySession(const std::string& token) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = sessions_.find(token);
        if (it == sessions_.end()) return false;
        bool ok = api_ && api_->destroy_session(it->second.nativeId);
        sessions_.erase(it);
        return ok;
    }

    bool Sync() {
        std::lock_guard<std::mutex> lock(mutex_);
        return state_ == EngineState::Ready && api_ && api_->sync_user_data();
    }

    struct ImportResult { bool ok = false; int imported = 0; int skipped = 0; bool already = false; };

    ImportResult ImportLegacy(const std::string& migrationId,
                              const std::vector<std::tuple<std::string, std::string, int>>& entries) {
        std::lock_guard<std::mutex> lock(mutex_);
        ImportResult result;
        if (state_ != EngineState::Ready || !api_ || migrationId.empty()) return result;
        fs::path marker = userDir_ / ("." + migrationId + ".applied");
        if (fs::exists(marker)) { result.ok = true; result.already = true; return result; }

        RimeSessionId session = api_->create_session();
        if (!session || !api_->select_schema(session, kFullSchema)) {
            if (session) api_->destroy_session(session);
            return result;
        }
        for (const auto& entry : entries) {
            const std::string& text = std::get<0>(entry);
            const std::string& code = std::get<1>(entry);
            int weight = std::get<2>(entry);
            if (!isHanWord(text) || !isPinyinCode(code)) { ++result.skipped; continue; }
            api_->clear_composition(session);
            if (!api_->set_input || !api_->set_input(session, code.c_str())) { ++result.skipped; continue; }
            RimeCandidateListIterator iterator = {};
            bool selected = false;
            int index = 0;
            if (api_->candidate_list_begin(session, &iterator)) {
                while (index < 200 && api_->candidate_list_next(&iterator)) {
                    if (iterator.candidate.text && text == iterator.candidate.text) {
                        int repeats = std::max(1, std::min(4, static_cast<int>(std::log2(weight + 2.0))));
                        api_->candidate_list_end(&iterator);
                        for (int n = 0; n < repeats; ++n) {
                            if (n > 0) api_->set_input(session, code.c_str());
                            if (!api_->select_candidate(session, static_cast<size_t>(index))) break;
                            RimeCommit commit = {};
                            RIME_STRUCT_INIT(RimeCommit, commit);
                            if (api_->get_commit(session, &commit)) api_->free_commit(&commit);
                        }
                        selected = true;
                        break;
                    }
                    ++index;
                }
                if (!selected) api_->candidate_list_end(&iterator);
            }
            selected ? ++result.imported : ++result.skipped;
        }
        api_->destroy_session(session);
        result.ok = true;
        std::ofstream out(marker, std::ios::trunc);
        out << kDataVersion << "\n";
        out.close();
        ::chmod(marker.c_str(), 0600);
        return result;
    }

    bool ClearLearning() {
        std::lock_guard<std::mutex> lock(mutex_);
        if (state_ != EngineState::Ready || !api_) return false;
        for (const auto& pair : sessions_) api_->destroy_session(pair.second.nativeId);
        sessions_.clear();
        std::error_code ec;
        for (const char* name : {"loli_wanxiang_pure.userdb", "loli_wanxiang_t9.userdb"})
            fs::remove_all(userDir_ / name, ec);
        for (const auto& item : fs::directory_iterator(userDir_, ec)) {
            std::string name = item.path().filename().string();
            if (name.find("rime_legacy_import_") != std::string::npos) fs::remove(item.path(), ec);
        }
        std::ofstream marker(userDir_ / ".learning_cleared", std::ios::trunc);
        marker << kDataVersion << "\n";
        marker.close();
        return true;
    }

    void ReleaseAll(bool keepCallback) {
        cancelRequested_.store(true);
        std::thread joiner;
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (worker_.joinable()) joiner = std::move(worker_);
        }
        if (joiner.joinable()) joiner.join();
        // 先停异步 worker 并回收线程：它消化最后一个 job 需要拿 mutex_，
        // join 必须发生在任何 mutex_ 临界区之外（等待上限 = 单 job 耗时，
        // 按键 job 的时间预算保证有界）。
        stopWorker_.store(true);
        jobCv_.notify_all();
        if (asyncWorker_.joinable()) asyncWorker_.join();
        workerRunning_.store(false);
        {
            std::lock_guard<std::mutex> l(jobMutex_);
            jobs_.clear();
        }
        {
            std::lock_guard<std::mutex> l(pushMutex_);
            pendingStates_.clear();
            pushScheduled_ = false;
        }
        std::lock_guard<std::mutex> lock(mutex_);
        if (api_) {
            for (const auto& pair : sessions_) api_->destroy_session(pair.second.nativeId);
            sessions_.clear();
            if (searchSessionT9_) { api_->destroy_session(searchSessionT9_); searchSessionT9_ = 0; }
            if (searchSessionFull_) { api_->destroy_session(searchSessionFull_); searchSessionFull_ = 0; }
            if (state_ == EngineState::Ready) api_->sync_user_data();
            api_->finalize();
            api_ = nullptr;
        }
        state_ = EngineState::Idle;
        errorCategory_.clear();
        if (!keepCallback) {
            // 仅模块卸载时释放 JS 回调。引擎 reload（词库更新）必须保留：
            // 键盘页的回调注册是一次性的，这里清掉后没人重注册，异步通道
            // 永久失效，键盘退化成同步逐键模式——T9 每键全量切分直接卡死
            // JS 线程（九键死机的实锤根因之一）。
            std::lock_guard<std::mutex> lock(cbMutex_);
            if (stateCbCtx_ && !JS_IsUndefined(stateCbFunc_))
                JS_FreeValue(stateCbCtx_, stateCbFunc_);
            stateCbCtx_ = nullptr;
            stateCbFunc_ = JS_UNDEFINED;
            asyncMode_.store(false, std::memory_order_release);
        } else {
            // reload：回调还在（asyncMode 仍开）就必须把 worker 重新拉起，
            // 否则 SubmitKey 继续入队却无人消费——按键石沉大海。
            std::lock_guard<std::mutex> lock(cbMutex_);
            if (stateCbCtx_ && !JS_IsUndefined(stateCbFunc_))
                StartAsyncWorkerLocked();
        }
    }

    // 旧 API 兼容：search 返回候选词字符串数组
    std::vector<std::string> SearchSync(const std::string& input, bool isT9, int limit = 50) {
        std::vector<std::string> results;
        Start();
        std::lock_guard<std::mutex> lock(mutex_);
        if (state_ != EngineState::Ready || !api_ || input.empty()) return results;

        // 持久 search session：与异步 search 路径一致，避免每次 create/destroy + select_schema
        RimeSessionId session = EnsureSearchSessionLocked(isT9 ? kT9Schema : kFullSchema);
        if (!session) return results;
        if (!api_->set_input || !api_->set_input(session, input.c_str())) {
            for (unsigned char c : input) {
                if (c >= 'a' && c <= 'z') api_->process_key(session, c, 0);
                else if (c >= '0' && c <= '9') api_->process_key(session, c, 0);
            }
        }
        RimeContext context = {};
        RIME_STRUCT_INIT(RimeContext, context);
        if (api_->get_context(session, &context)) {
            int count = std::max(0, std::min(limit, context.menu.num_candidates));
            for (int i = 0; i < count; ++i) {
                if (context.menu.candidates[i].text)
                    results.push_back(context.menu.candidates[i].text);
            }
            api_->free_context(&context);
        }
        return results;
    }

    std::string DebugInfo() {
        std::lock_guard<std::mutex> lock(mutex_);
        std::stringstream ss;
        ss << "Rime:" << stateName(state_);
        ss << " Sessions:" << sessions_.size();
        if (!errorCategory_.empty()) ss << " Err:" << errorCategory_;
        ss << " Version:" << kDataVersion;
        return ss.str();
    }

    // ---- 异步事件化（参考 Chaty 事件模型）----
    // JS 线程只能通过 submit* 投递操作，重逻辑全在 worker 线程，
    // 从而把 Rime 全量切分的同步阻塞移出 JS 线程。

    void SetEnv(JQUTIL_NS::JQTemplateEnv* env) {
        spellEnv_ = env;
    }

    bool AsyncMode() const {
        // 原子读，绝不碰 mutex_：Submit* 在 JS 线程每次按键都会调用，
        // 而 worker 重切分时整段持有 mutex_（可达数十毫秒）——
        // 若在这里等锁，UI 线程会被 worker 一起拖住（高速连击卡死的主因）。
        return asyncMode_.load(std::memory_order_acquire);
    }

    void SetStateCallback(JSContext* ctx, JSValue cb) {
        // 回调对独立用 cbMutex_ 保护，与 mutex_（Rime 串行锁）解耦
        std::lock_guard<std::mutex> lock(cbMutex_);
        if (stateCbCtx_ && !JS_IsUndefined(stateCbFunc_))
            JS_FreeValue(stateCbCtx_, stateCbFunc_);
        stateCbCtx_ = ctx;
        stateCbFunc_ = cb;
        asyncMode_.store(!JS_IsUndefined(cb), std::memory_order_release);
        if (!JS_IsUndefined(stateCbFunc_)) StartAsyncWorkerLocked();
    }

    // 投递按键操作；开启异步时返回 true（真实状态经回调推送），否则 false（走同步回退）
    bool SubmitKey(const std::string& token, int key, int modifiers) {
        if (!AsyncMode()) return false;
        AsyncJob j; j.kind = 0; j.token = token; j.a = key; j.b = modifiers;
        EnqueueJob(std::move(j));
        return true;
    }

    // 投递 search 操作；开启异步时返回 true（结果经回调推送），否则 false（走同步回退）
    bool SubmitSearch(const std::string& input, bool isT9) {
        if (!AsyncMode()) return false;
        AsyncJob j; j.kind = 4; j.str = input; j.a = isT9 ? 1 : 0;
        // search 不需要 token（持久 session），用固定值便于日志
        j.token = "__search__";
        EnqueueJob(std::move(j));
        return true;
    }

    // 投递 select 操作；开启异步时返回 true，否则 false（走同步回退）
    bool SubmitSelect(const std::string& token, int index) {
        if (!AsyncMode()) return false;
        AsyncJob j; j.kind = 1; j.token = token; j.a = index;
        EnqueueJob(std::move(j));
        return true;
    }

    // 投递 changePage 操作；开启异步时返回 true，否则 false（走同步回退）
    bool SubmitChangePage(const std::string& token, bool backward) {
        if (!AsyncMode()) return false;
        AsyncJob j; j.kind = 2; j.token = token; j.b = backward ? 1 : 0;
        EnqueueJob(std::move(j));
        return true;
    }

    // 投递 clearComposition 操作；开启异步时返回 true，否则 false（走同步回退）
    bool SubmitClear(const std::string& token) {
        if (!AsyncMode()) return false;
        AsyncJob j; j.kind = 3; j.token = token;
        EnqueueJob(std::move(j));
        return true;
    }

private:
    using SessionIterator = std::unordered_map<std::string, SessionRecord>::iterator;

    bool ReadySession(const SessionIterator& it) const {
        return state_ == EngineState::Ready && api_ && it != sessions_.end() &&
               api_->find_session(it->second.nativeId);
    }

    void Initialize() {
        // 后台初始化降优先级：sha256 校验/librime 部署耗时长，
        // 不能抢占音频管线（ffmpeg|aplay）的 CPU，否则播放卡顿
        ::setpriority(PRIO_PROCESS, 0, 10);

        std::string error;
        fs::path slotRoot = ResolveSlotRoot(error);
        loli::rime::ResourcePaths resources;
        fs::path user = "/userdisk/loliapp/rime/user";
        fs::path staging = "/userdisk/loliapp/rime/staging";
        bool fullyVerified = false;

        loli::rime::StatusCallback report =
            [this](const loli::rime::ResourceStatus& status) {
                std::fprintf(stderr,
                             "[Spell/Rime] source=%s state=%s progress=%d reason=%s error=%s\n",
                             status.source.c_str(), status.state.c_str(), status.progress,
                             status.repairReason.empty() ? "none" : status.repairReason.c_str(),
                             status.errorCategory.empty() ? "none" : status.errorCategory.c_str());
                std::lock_guard<std::mutex> lock(mutex_);
                resourceStatus_ = status;
            };

        if (error.empty()) {
            // 常规启动浅校验：词库几十上百 MB 的全量 SHA-256 在弱 ARM 上要烧数秒
            // CPU（每次启动都做，开机即卡）。seal+size 一致即信任，静默损坏由
            // 下面探针失败后的深度修复重试兜底。
            bool prepared = loli::rime::PrepareBundledResources(
                slotRoot, kDataVersion, cancelRequested_, report,
                &resources, &error, /*deepVerify=*/false, &fullyVerified);
            if (!prepared && error.empty()) error = "resource_unavailable";
        }
        std::error_code ec;
        if (error.empty()) {
            fs::create_directories(user, ec);
            if (ec) error = "user_directory";
            fs::create_directories(staging, ec);
            if (ec) error = "staging_directory";
            ::chmod(user.c_str(), 0700);
            ::chmod(staging.c_str(), 0700);
        }

        RimeApi* api = nullptr;
        if (error.empty()) {
            api = rime_get_api();
            if (!api) error = "api_unavailable";
        }
        // 两次尝试：浅校验直起 → 探针失败且树未经全量验证时，深度校验修复后再起
        for (int attempt = 0; attempt < 2 && error.empty(); ++attempt) {
            if (attempt == 1) {
                if (fullyVerified) {
                    // 树已全量验证过仍起不来，问题不在词库
                    error = "schema_unavailable";
                    api->finalize();
                    break;
                }
                api->finalize();
                loli::rime::ResourcePaths retryResources;
                bool repaired = loli::rime::PrepareBundledResources(
                    slotRoot, kDataVersion, cancelRequested_, report,
                    &retryResources, &error, /*deepVerify=*/true);
                if (!repaired && error.empty()) error = "resource_unavailable";
                if (!repaired) break;
                resources = retryResources;
            }
            RimeTraits traits = {};
            RIME_STRUCT_INIT(RimeTraits, traits);
            std::string sharedStr = resources.shared.string();
            std::string prebuiltStr = resources.prebuilt.string();
            std::string userStr = user.string();
            std::string stagingStr = staging.string();
            traits.shared_data_dir = sharedStr.c_str();
            traits.prebuilt_data_dir = prebuiltStr.c_str();
            traits.user_data_dir = userStr.c_str();
            traits.staging_dir = stagingStr.c_str();
            traits.distribution_name = "LoliAPP";
            traits.distribution_code_name = "LoliAPP";
            traits.distribution_version = "1.12.117";
            traits.app_name = "rime.loliapp";
            traits.min_log_level = 3;
            traits.log_dir = "";
            api->setup(&traits);
            api->initialize(&traits);
            RimeSessionId probe = api->create_session();
            if (!probe || !api->select_schema(probe, kFullSchema)) {
                if (probe) api->destroy_session(probe);
                if (attempt == 0) continue;   // 触发深度修复重试
                error = "schema_unavailable";
                api->finalize();
            } else if (probe) {
                api->destroy_session(probe);
            }
        }

        std::lock_guard<std::mutex> lock(mutex_);
        if (error.empty()) {
            api_ = api;
            userDir_ = user;
            state_ = EngineState::Ready;
        } else {
            api_ = nullptr;
            errorCategory_ = error;
            resourceStatus_.state = "error";
            resourceStatus_.errorCategory = error;
            state_ = EngineState::Error;
        }
    }

    fs::path ResolveSlotRoot(std::string& error) const {
        Dl_info info = {};
        if (!dladdr(reinterpret_cast<void*>(rime_get_api), &info) || !info.dli_fname) {
            error = "slot_path";
            return {};
        }
        fs::path library = fs::absolute(info.dli_fname);
        std::error_code ec;
        if (fs::is_symlink(library, ec)) {
            fs::path resolved = fs::read_symlink(library, ec);
            if (!resolved.empty()) library = resolved;
        }
        fs::path root = library.parent_path().parent_path();
        if (root.empty()) error = "slot_path";
        return root;
    }

    JSValue StateObjectLocked(JSContext* ctx, const std::string& token, bool handled,
                              const std::string& forcedError) {
        JSValue object = JS_NewObject(ctx);
        setBool(ctx, object, "handled", handled);
        auto it = sessions_.find(token);
        if (!forcedError.empty() || !ReadySession(it)) {
            setString(ctx, object, "composition", "");
            setInt(ctx, object, "cursor", 0);
            JS_SetPropertyStr(ctx, object, "candidates", JS_NewArray(ctx));
            setInt(ctx, object, "page", 0);
            setBool(ctx, object, "isLastPage", true);
            setInt(ctx, object, "highlightedIndex", -1);
            setString(ctx, object, "schema", it == sessions_.end() ? "" : it->second.schema);
            if (!forcedError.empty()) setString(ctx, object, "errorCategory", forcedError);
            return object;
        }

        RimeCommit commit = {};
        RIME_STRUCT_INIT(RimeCommit, commit);
        if (api_->get_commit(it->second.nativeId, &commit)) {
            if (commit.text) setString(ctx, object, "commit", std::string(commit.text).substr(0, 1024));
            api_->free_commit(&commit);
        }

        RimeContext context = {};
        RIME_STRUCT_INIT(RimeContext, context);
        JSValue candidates = JS_NewArray(ctx);
        if (api_->get_context(it->second.nativeId, &context)) {
            std::string composition = context.composition.preedit ? context.composition.preedit : "";
            setString(ctx, object, "composition", composition.substr(0, 256));
            setInt(ctx, object, "cursor", std::max(0, context.composition.cursor_pos));
            int count = std::max(0, std::min(20, context.menu.num_candidates));
            for (int index = 0; index < count; ++index) {
                JSValue candidate = JS_NewObject(ctx);
                std::string text = context.menu.candidates[index].text ? context.menu.candidates[index].text : "";
                std::string comment = context.menu.candidates[index].comment ? context.menu.candidates[index].comment : "";
                setString(ctx, candidate, "text", text.substr(0, 256));
                setString(ctx, candidate, "comment", comment.substr(0, 128));
                setInt(ctx, candidate, "index", index);
                JS_SetPropertyUint32(ctx, candidates, static_cast<uint32_t>(index), candidate);
            }
            setInt(ctx, object, "page", std::max(0, context.menu.page_no));
            setBool(ctx, object, "isLastPage", context.menu.is_last_page);
            setInt(ctx, object, "highlightedIndex", context.menu.highlighted_candidate_index);
            api_->free_context(&context);
        } else {
            setString(ctx, object, "composition", "");
            setInt(ctx, object, "cursor", 0);
            setInt(ctx, object, "page", 0);
            setBool(ctx, object, "isLastPage", true);
            setInt(ctx, object, "highlightedIndex", -1);
        }
        JS_SetPropertyStr(ctx, object, "candidates", candidates);
        setString(ctx, object, "schema", it->second.schema);
        return object;
    }

    // ------------------------------------------------------------
    // 异步 worker 私有实现（操作串行、结果以 JSON 推回 JS）
    // ------------------------------------------------------------
    struct AsyncJob {
        int kind = 0;   // 0=processKey 1=select 2=changePage 3=clear 4=search
        std::string token;
        int a = 0;      // keyCode / index / isT9(0=full,1=t9)
        int b = 0;      // modifiers / backward
        std::string str; // search query
    };

    void EnqueueJob(AsyncJob&& job) {
        {
            std::lock_guard<std::mutex> lock(jobMutex_);
            jobs_.push_back(std::move(job));
        }
        jobCv_.notify_one();
    }

    void StartAsyncWorkerLocked() {
        if (workerRunning_.load()) return;
        // 旧 worker 置 stop 后到真正退出之间存在窗口：此时 workerRunning_
        // 仍为 true，跳过启动，旧线程随即退出，队列从此无人消费——所有
        // 按键投递石沉大海、键盘永久无响应的元凶。先 join 回收旧线程再启新。
        if (asyncWorker_.joinable()) asyncWorker_.join();
        stopWorker_.store(false);
        workerRunning_.store(true);
        asyncWorker_ = std::thread([this]() { WorkerLoop(); });
    }

    static std::string JsonEscape(const std::string& s) {
        // 词条/注释可能含控制字符（如换行、TAB），若不转义会让整段 JSON 解析失败，
        // 导致 JS_ParseJSON 返回 NULL、回调整批丢弃、候选区无响应。
        if (s.find_first_of("\"\\\n\r\t") == std::string::npos) {
            bool hasControl = false;
            for (unsigned char c : s) if (c < 0x20) { hasControl = true; break; }
            if (!hasControl) return s;
        }
        static const char* kHex = "0123456789abcdef";
        std::string out;
        out.reserve(s.size() + 32);
        for (unsigned char c : s) {
            switch (c) {
                case '"':  out += "\\\""; break;
                case '\\': out += "\\\\"; break;
                case '\n': out += "\\n"; break;
                case '\r': out += "\\r"; break;
                case '\t': out += "\\t"; break;
                default:
                    if (c < 0x20) {
                        out += "\\u00";
                        out.push_back(kHex[(c >> 4) & 0xF]);
                        out.push_back(kHex[c & 0xF]);
                    } else {
                        out.push_back(static_cast<char>(c));
                    }
            }
        }
        return out;
    }

    void WorkerLoop() {
        for (;;) {
            AsyncJob job;
            {
                std::unique_lock<std::mutex> lock(jobMutex_);
                while (jobs_.empty()) {
                    if (stopWorker_.load()) { workerRunning_.store(false); return; }
                    jobCv_.wait(lock);
                }
                // 调度策略：按键类任务（processKey/select/changePage/clear）优先出队，
                // 保证打字状态回推不被慢 search 拖延；队列里连续多个过期 search
                // 只保留最后一个（去抖），避免无效的全量查询空转。
                bool hasKeyJob = false;
                for (const auto& pending : jobs_) {
                    if (pending.kind != 4) { hasKeyJob = true; break; }
                }
                if (hasKeyJob) {
                    for (auto iter = jobs_.begin(); iter != jobs_.end(); ++iter) {
                        if (iter->kind != 4) { job = std::move(*iter); jobs_.erase(iter); break; }
                    }
                } else {
                    job = std::move(jobs_.back());
                    jobs_.clear();
                }
            }
            // 合批：快速连按时队列会堆积同会话的多个按键任务。逐键顺序执行
            // （终态与逐键处理完全一致），但把 N 次的 get_context+JSON 序列化
            // +前端重渲染合并成 1 次，消除打字回显的排队滞后。上限与时间预算
            // 双保险（kKeyBatchLimit/kKeyBatchBudgetMs）：断批后剩余键保序
            // 插回队首下一轮继续，锁占用被钉死在单键耗时级别。
            std::vector<AsyncJob> keyBatch;
            if (job.kind == 0) {
                keyBatch.push_back(std::move(job));
                std::lock_guard<std::mutex> lock(jobMutex_);
                for (auto iter = jobs_.begin(); iter != jobs_.end() && keyBatch.size() < kKeyBatchLimit;) {
                    if (iter->kind == 0 && iter->token == keyBatch.front().token) {
                        keyBatch.push_back(std::move(*iter));
                        iter = jobs_.erase(iter);
                    } else {
                        ++iter;
                    }
                }
            }
            bool handled = false;
            {
                std::lock_guard<std::mutex> lock(mutex_);   // 串行访问 Rime 会话
                std::string json;
                if (!keyBatch.empty()) {
                    auto it = sessions_.find(keyBatch.front().token);
                    bool sessionValid = ReadySession(it);
                    std::vector<std::string> midCommits;
                    size_t consumed = 0;
                    if (sessionValid) {
                        const auto batchDeadline = std::chrono::steady_clock::now()
                                                 + std::chrono::milliseconds(kKeyBatchBudgetMs);
                        for (const AsyncJob& kj : keyBatch) {
                            // 会话可能在批量中途被销毁
                            if (!api_->find_session(it->second.nativeId)) { handled = false; break; }
                            handled = api_->process_key(it->second.nativeId, kj.a, kj.b);
                            ++consumed;
                            // kc 与前端逐次 processKey 提交计数一一对应（未处理的键也计：
                            // 前端无法区分），用于乐观显示对账「这帧反映到第几键」
                            ++it->second.keys;
                            // 批内可能产生多次提交（连续标点/快速连选）；commit 队列
                            // 在这里就被排空，终态 dump 的 get_commit 拿不到任何东西，
                            // 必须逐键捕获（get_commit 很轻，不拷候选菜单）全部回推
                            RimeCommit mid = {};
                            RIME_STRUCT_INIT(RimeCommit, mid);
                            if (api_->get_commit(it->second.nativeId, &mid)) {
                                if (mid.text && (midCommits.empty() || midCommits.back() != mid.text))
                                    midCommits.push_back(mid.text);
                                api_->free_commit(&mid);
                            }
                            // 时间预算：T9 单键切分可达数百毫秒，无预算的一批会把
                            // mutex_ 连续持有秒级，JS 线程的所有同步调用（重输/切
                            // 布局/关页面）一起冻结——九键「死机」体感的主因。
                            if (consumed < keyBatch.size()
                                && std::chrono::steady_clock::now() > batchDeadline) {
                                break;
                            }
                        }
                    }
                    if (!sessionValid) {
                        // 会话已销毁（切布局/重输竞态）：这批键已无意义，原样回队
                        // 会永远空转，直接丢批并推一帧空状态让前端自愈
                        json = DumpStateJsonLocked(keyBatch.front().token, false);
                        PushStateToJs(keyBatch.front().token, json);
                    } else {
                        if (consumed < keyBatch.size()) {
                            // 未消化的键保序放回队首（按键绝不可丢弃）
                            std::lock_guard<std::mutex> jl(jobMutex_);
                            for (size_t ri = keyBatch.size(); ri > consumed; --ri)
                                jobs_.push_front(std::move(keyBatch[ri - 1]));
                        }
                        // 积压判定：本批没消化完，或队列里还有同会话按键在排队
                        bool backlog = consumed < keyBatch.size();
                        if (!backlog) {
                            std::lock_guard<std::mutex> jl(jobMutex_);
                            for (const auto& pending : jobs_) {
                                if (pending.kind == 0 && pending.token == keyBatch.front().token) {
                                    backlog = true;
                                    break;
                                }
                            }
                        }
                        if (backlog) {
                            // 追赶期（用户正在连击）：中间态候选没有人看，每轮的
                            // dump+推送+前端整页渲染全是白烧的 CPU，还和切分抢
                            // 时间片拉长积压。有 commit 必须推（文字上屏不能丢，
                            // 推 partial 轻帧，前端只上屏不动候选显示），无 commit
                            // 整帧跳过——CPU 全留给切分本身，尽快追平。
                            for (size_t ci = 0; ci < midCommits.size(); ++ci) {
                                PushStateToJs(keyBatch.front().token,
                                    "{\"handled\":true,\"sid\":\"" + JsonEscape(keyBatch.front().token) +
                                    "\",\"partial\":1,\"commit\":\"" + JsonEscape(midCommits[ci]) + "\"}");
                            }
                        } else {
                            // 追平：批内 commit 全部经 partial 轻帧滚给前端（终态
                            // dump 不含它们），再推终态
                            for (size_t ci = 0; ci < midCommits.size(); ++ci) {
                                PushStateToJs(keyBatch.front().token,
                                    "{\"handled\":true,\"sid\":\"" + JsonEscape(keyBatch.front().token) +
                                    "\",\"partial\":1,\"commit\":\"" + JsonEscape(midCommits[ci]) + "\"}");
                            }
                            json = DumpStateJsonLocked(keyBatch.front().token, handled);
                            PushStateToJs(keyBatch.front().token, json);
                        }
                    }
                } else {
                    auto it = sessions_.find(job.token);
                    if (ReadySession(it)) {
                        if (job.kind == 1) {
                            int idx = job.a;
                            handled = idx >= 0 && idx < 20 && (api_->select_candidate_on_current_page
                                ? api_->select_candidate_on_current_page(it->second.nativeId, static_cast<size_t>(idx))
                                : api_->select_candidate(it->second.nativeId, static_cast<size_t>(idx)));
                        } else if (job.kind == 2) {
                            handled = api_->change_page && api_->change_page(it->second.nativeId, job.b == 1);
                        } else if (job.kind == 3) {
                            api_->clear_composition(it->second.nativeId);
                            handled = true;
                        }
                    }
                    if (job.kind == 4) {
                        // 异步 search：用持久 session 缓存避免每次 create/destroy
                        json = DumpSearchJsonLocked(job.token, job.str, job.a == 1);
                    } else {
                        json = DumpStateJsonLocked(job.token, handled);
                    }
                    PushStateToJs(job.token, json);
                }
            }
        }
    }

    // 获取或创建持久 search session（懒初始化，按 schema 缓存）
    RimeSessionId EnsureSearchSessionLocked(const char* schema) {
        if (!api_) return 0;
        if (schema == kT9Schema && searchSessionT9_ && api_->find_session(searchSessionT9_))
            return searchSessionT9_;
        if (schema == kFullSchema && searchSessionFull_ && api_->find_session(searchSessionFull_))
            return searchSessionFull_;
        RimeSessionId id = api_->create_session();
        if (id && api_->select_schema(id, schema)) {
            if (schema == kT9Schema) searchSessionT9_ = id;
            else searchSessionFull_ = id;
            return id;
        }
        if (id) api_->destroy_session(id);
        return 0;
    }

    std::string DumpSearchJsonLocked(const std::string& token, const std::string& input, bool isT9) {
        std::stringstream ss;
        ss << "{\"handled\":true,\"sid\":\"" << JsonEscape(token) << "\",\"kind\":\"search\"";
        ss << ",\"query\":\"" << JsonEscape(input) << "\"";
        ss << ",\"schema\":\"" << (isT9 ? "t9" : "full") << "\"";
        const char* schema = isT9 ? kT9Schema : kFullSchema;
        RimeSessionId session = EnsureSearchSessionLocked(schema);
        if (!session || state_ != EngineState::Ready || !api_) {
            ss << ",\"candidates\":[]}";
            return ss.str();
        }
        if (!api_->set_input || !api_->set_input(session, input.c_str())) {
            api_->clear_composition(session);
            for (unsigned char c : input) {
                if (c >= 'a' && c <= 'z') api_->process_key(session, c, 0);
                else if (c >= '0' && c <= '9') api_->process_key(session, c, 0);
            }
        }
        RimeContext context = {};
        RIME_STRUCT_INIT(RimeContext, context);
        ss << ",\"candidates\":[";
        if (api_->get_context(session, &context)) {
            int count = std::max(0, std::min(50, context.menu.num_candidates));
            bool first = true;
            for (int i = 0; i < count; ++i) {
                if (!context.menu.candidates[i].text) continue;
                if (!first) ss << ",";
                first = false;
                ss << "\"" << JsonEscape(std::string(context.menu.candidates[i].text).substr(0, 256)) << "\"";
            }
            api_->free_context(&context);
        }
        ss << "]}";
        return ss.str();
    }

    std::string DumpStateJsonLocked(const std::string& token, bool handled) {
        std::stringstream ss;
        ss << "{\"handled\":" << (handled ? "true" : "false")
           << ",\"sid\":\"" << JsonEscape(token) << "\"";
        auto it = sessions_.find(token);
        if (it == sessions_.end() || !ReadySession(it)) {
            ss << ",\"composition\":\"\",\"cursor\":0,\"candidates\":[],\"page\":0,"
                  "\"isLastPage\":true,\"highlightedIndex\":-1";
        } else {
            RimeCommit commit = {};
            RIME_STRUCT_INIT(RimeCommit, commit);
            if (api_->get_commit(it->second.nativeId, &commit)) {
                if (commit.text) ss << ",\"commit\":\"" << JsonEscape(std::string(commit.text).substr(0, 1024)) << "\"";
                api_->free_commit(&commit);
            }
            RimeContext context = {};
            RIME_STRUCT_INIT(RimeContext, context);
            if (api_->get_context(it->second.nativeId, &context)) {
                std::string composition = context.composition.preedit ? context.composition.preedit : "";
                ss << ",\"kc\":" << it->second.keys;
                ss << ",\"composition\":\"" << JsonEscape(composition.substr(0, 256)) << "\"";
                ss << ",\"cursor\":" << std::max(0, context.composition.cursor_pos);
                int count = std::max(0, std::min(20, context.menu.num_candidates));
                ss << ",\"candidates\":[";
                for (int i = 0; i < count; i++) {
                    if (i) ss << ",";
                    std::string text = context.menu.candidates[i].text ? context.menu.candidates[i].text : "";
                    std::string comment = context.menu.candidates[i].comment ? context.menu.candidates[i].comment : "";
                    ss << "{\"text\":\"" << JsonEscape(text.substr(0, 256))
                       << "\",\"comment\":\"" << JsonEscape(comment.substr(0, 128))
                       << "\",\"index\":" << i << "}";
                }
                ss << "]";
                ss << ",\"page\":" << std::max(0, context.menu.page_no);
                ss << ",\"isLastPage\":" << (context.menu.is_last_page ? "true" : "false");
                ss << ",\"highlightedIndex\":" << std::max(0, context.menu.highlighted_candidate_index);
                api_->free_context(&context);
            } else {
                ss << ",\"composition\":\"\",\"cursor\":0,\"candidates\":[],\"page\":0,"
                      "\"isLastPage\":true,\"highlightedIndex\":-1";
            }
        }
        ss << "}";
        return ss.str();
    }

    void PushStateToJs(const std::string& token, const std::string& json) {
        bool doPost = false;
        {
            std::lock_guard<std::mutex> lock(pushMutex_);
            pendingStates_.push_back(json);
            if (!pushScheduled_) { pushScheduled_ = true; doPost = true; }
        }
        if (!doPost) return;
        JQuick::sp<JQUTIL_NS::JQTemplateEnv> env = spellEnv_;
        if (env == NULL) { pushScheduled_ = false; return; }
        env->postJSThread([this]() { DispatchStates(); });
    }

    void DispatchStates() {
        std::deque<std::string> states;
        {
            std::lock_guard<std::mutex> lock(pushMutex_);
            pushScheduled_ = false;
            if (pendingStates_.empty()) return;
            states.swap(pendingStates_);
        }
        JSContext* ctx = nullptr;
        JSValue func = JS_UNDEFINED;
        {
            // 只取回调对专用锁，不等 worker 的 mutex_：
            // worker 重切分期间 JS 线程在这里等锁会把整次 UI 刷新冻结
            std::lock_guard<std::mutex> lock(cbMutex_);
            ctx = stateCbCtx_;
            if (!ctx || JS_IsUndefined(stateCbFunc_)) return;
            func = JS_DupValue(ctx, stateCbFunc_);
        }
        JSValue arr = JS_NewArray(ctx);
        for (size_t i = 0; i < states.size(); i++) {
            JSValue data = JS_ParseJSON(ctx, states[i].c_str(), states[i].size(), "<rime>");
            if (JS_IsException(data)) data = JS_NULL;
            JS_SetPropertyUint32(ctx, arr, (uint32_t)i, data);
        }
        JSValue ret = JS_Call(ctx, func, JS_UNDEFINED, 1, &arr);
        JS_FreeValue(ctx, ret);
        JS_FreeValue(ctx, arr);
        JS_FreeValue(ctx, func);
    }

    mutable std::mutex mutex_;
    std::atomic<bool> cancelRequested_{false};
    // atomic：State()（starting 期 120ms 轮询）无锁读取，不等 worker 临界区
    std::atomic<EngineState> state_{EngineState::Idle};
    std::string errorCategory_;
    loli::rime::ResourceStatus resourceStatus_;
    RimeApi* api_ = nullptr;
    std::thread worker_;
    fs::path userDir_;
    std::unordered_map<std::string, SessionRecord> sessions_;

    // ---- 异步 worker 成员 ----
    std::mutex jobMutex_;
    std::condition_variable jobCv_;
    std::deque<AsyncJob> jobs_;
    std::atomic<bool> workerRunning_{false};
    std::atomic<bool> stopWorker_{false};
    // 可 join 的 worker 线程句柄（此前 detached + 仅以 workerRunning_ 判活，
    // stop/重启窗口期会漏启新线程，队列从此无人消费——键盘永久无响应）
    std::thread asyncWorker_;
    JQuick::sp<JQUTIL_NS::JQTemplateEnv> spellEnv_;
    JSContext* stateCbCtx_ = nullptr;
    JSValue stateCbFunc_ = JS_UNDEFINED;
    std::mutex pushMutex_;
    bool pushScheduled_ = false;
    std::deque<std::string> pendingStates_;
    // 回调对专用锁：与 mutex_（Rime 串行锁）分离，保证 JS 线程
    // （AsyncMode/DispatchStates）永远不等 worker 的重切分
    mutable std::mutex cbMutex_;
    std::atomic<bool> asyncMode_{false};
    // 持久 search session 缓存（异步 search 用，避免每次 create/destroy）
    RimeSessionId searchSessionT9_ = 0;
    RimeSessionId searchSessionFull_ = 0;
};

JSValue statusObject(JSContext* ctx) {
    RimeEngine& engine = RimeEngine::Instance();
    JSValue object = JS_NewObject(ctx);
    EngineState state = engine.State();
    setString(ctx, object, "state", stateName(state));
    setString(ctx, object, "dataVersion", kDataVersion);
    setInt(ctx, object, "activeSessions", engine.ActiveSessions());
    loli::rime::ResourceStatus resources = engine.Resources();
    setString(ctx, object, "resourceState", resources.state);
    setString(ctx, object, "resourceSource", resources.source);
    setInt(ctx, object, "resourceProgress", resources.progress);
    if (!resources.repairReason.empty()) setString(ctx, object, "repairReason", resources.repairReason);
    std::string error = engine.ErrorCategory();
    if (!error.empty()) setString(ctx, object, "errorCategory", error);
    return object;
}

}  // namespace

// ---- 旧 API（兼容）----

void SpellBridge::init(JQUTIL_NS::JQFunctionInfo &info) {
    RimeEngine::Instance().Start();
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), true));
}

void SpellBridge::search(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        info.GetReturnValue().Set(JS_NewArray(ctx));
        return;
    }
    const char* cstr = JS_ToCString(ctx, info[0]);
    std::string key = cstr ? cstr : "";
    JS_FreeCString(ctx, cstr);

    // 异步模式（已注册 stateCallback）：投递到 worker 线程，结果经回调推送
    if (RimeEngine::Instance().SubmitSearch(key, false)) {
        info.GetReturnValue().Set(JS_NewArray(ctx));
        return;
    }

    std::vector<std::string> cands = RimeEngine::Instance().SearchSync(key, false);

    JSValue arr = JS_NewArray(ctx);
    for (size_t i = 0; i < cands.size(); i++) {
        JS_SetPropertyUint32(ctx, arr, (uint32_t)i, JS_NewString(ctx, cands[i].c_str()));
    }
    info.GetReturnValue().Set(arr);
}

void SpellBridge::searchT9(JQUTIL_NS::JQFunctionInfo &info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 1 || !JS_IsString(info[0])) {
        info.GetReturnValue().Set(JS_NewArray(ctx));
        return;
    }
    const char* cstr = JS_ToCString(ctx, info[0]);
    std::string key = cstr ? cstr : "";
    JS_FreeCString(ctx, cstr);

    // 异步模式（已注册 stateCallback）：投递到 worker 线程，结果经回调推送
    if (RimeEngine::Instance().SubmitSearch(key, true)) {
        info.GetReturnValue().Set(JS_NewArray(ctx));
        return;
    }

    std::vector<std::string> cands = RimeEngine::Instance().SearchSync(key, true);

    JSValue arr = JS_NewArray(ctx);
    for (size_t i = 0; i < cands.size(); i++) {
        JS_SetPropertyUint32(ctx, arr, (uint32_t)i, JS_NewString(ctx, cands[i].c_str()));
    }
    info.GetReturnValue().Set(arr);
}

void SpellBridge::debug(JQUTIL_NS::JQFunctionInfo &info) {
    std::string debugInfo = RimeEngine::Instance().DebugInfo();
    info.GetReturnValue().Set(JS_NewString(info.GetContext(), debugInfo.c_str()));
}

void SpellBridge::dumpDict(JQUTIL_NS::JQFunctionInfo &info) {
    // 词库已由 Rime 引擎管理，不再导出内嵌词库
    info.GetReturnValue().Set(JS_NewInt32(info.GetContext(), -1));
}

void SpellBridge::reload(JQUTIL_NS::JQFunctionInfo &info) {
    // 重新启动 Rime 引擎（词库可能已更新）。必须保留 JS 状态回调：
    // 键盘页只在挂载时注册一次，清掉后无人重注册，异步通道永久失效。
    RimeEngine::Instance().ReleaseAll(/*keepCallback=*/true);
    RimeEngine::Instance().Start();
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), true));
}

// ---- Rime session API（原 RimeIme）----

void SpellBridge::start(JQUTIL_NS::JQFunctionInfo& info) {
    RimeEngine::Instance().Start();
    info.GetReturnValue().Set(statusObject(info.GetContext()));
}

void SpellBridge::getStatus(JQUTIL_NS::JQFunctionInfo& info) {
    info.GetReturnValue().Set(statusObject(info.GetContext()));
}

void SpellBridge::createSession(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string schema = info.Length() > 0 ? objectString(ctx, info[0], "schema") : "full";
    std::string id, error;
    bool ok = RimeEngine::Instance().CreateSession(schema, &id, &error);
    JSValue object = JS_NewObject(ctx);
    setBool(ctx, object, "ok", ok);
    if (ok) setString(ctx, object, "sessionId", id);
    else {
        setString(ctx, object, "state", stateName(RimeEngine::Instance().State()));
        setString(ctx, object, "errorCategory", error);
    }
    info.GetReturnValue().Set(object);
}

void SpellBridge::processKey(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string id = info.Length() > 0 ? jsString(ctx, info[0]) : "";
    int32_t key = 0, modifiers = 0;
    if (info.Length() > 1) JS_ToInt32(ctx, &key, info[1]);
    if (info.Length() > 2) JS_ToInt32(ctx, &modifiers, info[2]);
    RimeEngine& eng = RimeEngine::Instance();
    // 已注册 stateCallback：异步投递，重切分在后台线程，JS 线程不阻塞
    if (eng.SubmitKey(id, key, modifiers)) {
        JSValue st = JS_NewObject(ctx);
        setBool(ctx, st, "handled", true);
        setBool(ctx, st, "async", true);
        setString(ctx, st, "composition", "");
        info.GetReturnValue().Set(st);
        return;
    }
    info.GetReturnValue().Set(eng.ProcessKey(ctx, id, key, modifiers));
}

void SpellBridge::selectCandidate(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string id = info.Length() > 0 ? jsString(ctx, info[0]) : "";
    int32_t index = -1;
    if (info.Length() > 1) JS_ToInt32(ctx, &index, info[1]);
    RimeEngine& eng = RimeEngine::Instance();
    // 异步模式：投递到 worker，结果经回调推送
    if (eng.SubmitSelect(id, index)) {
        JSValue st = JS_NewObject(ctx);
        setBool(ctx, st, "async", true);
        info.GetReturnValue().Set(st);
        return;
    }
    info.GetReturnValue().Set(eng.SelectCandidate(ctx, id, index));
}

void SpellBridge::changePage(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string id = info.Length() > 0 ? jsString(ctx, info[0]) : "";
    bool backward = info.Length() > 1 && JS_ToBool(ctx, info[1]);
    RimeEngine& eng = RimeEngine::Instance();
    // 异步模式：投递到 worker，结果经回调推送
    if (eng.SubmitChangePage(id, backward)) {
        JSValue st = JS_NewObject(ctx);
        setBool(ctx, st, "async", true);
        info.GetReturnValue().Set(st);
        return;
    }
    info.GetReturnValue().Set(eng.ChangePage(ctx, id, backward));
}

void SpellBridge::clearComposition(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string id = info.Length() > 0 ? jsString(ctx, info[0]) : "";
    RimeEngine& eng = RimeEngine::Instance();
    // 异步模式：投递到 worker，结果经回调推送
    if (eng.SubmitClear(id)) {
        JSValue st = JS_NewObject(ctx);
        setBool(ctx, st, "async", true);
        info.GetReturnValue().Set(st);
        return;
    }
    info.GetReturnValue().Set(eng.ClearComposition(ctx, id));
}

void SpellBridge::setStateCallback(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    RimeEngine& eng = RimeEngine::Instance();
    if (info.Length() >= 1 && JS_IsFunction(ctx, info[0])) {
        eng.SetStateCallback(ctx, JS_DupValue(ctx, info[0]));
    } else {
        eng.SetStateCallback(ctx, JS_UNDEFINED);
    }
    info.GetReturnValue().Set(true);
}

void SpellBridge::destroySession(JQUTIL_NS::JQFunctionInfo& info) {
    std::string id = info.Length() > 0 ? jsString(info.GetContext(), info[0]) : "";
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), RimeEngine::Instance().DestroySession(id)));
}

void SpellBridge::syncUserData(JQUTIL_NS::JQFunctionInfo& info) {
    info.GetReturnValue().Set(JS_NewBool(info.GetContext(), RimeEngine::Instance().Sync()));
}

void SpellBridge::importLegacyWords(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string migrationId = info.Length() > 0 ? objectString(ctx, info[0], "migrationId") : "";
    std::vector<std::tuple<std::string, std::string, int>> entries;
    if (info.Length() > 0 && JS_IsObject(info[0])) {
        JSValue array = JS_GetPropertyStr(ctx, info[0], "entries");
        uint32_t length = 0;
        JSValue lengthValue = JS_GetPropertyStr(ctx, array, "length");
        JS_ToUint32(ctx, &length, lengthValue);
        JS_FreeValue(ctx, lengthValue);
        length = std::min<uint32_t>(length, 500);
        for (uint32_t index = 0; index < length; ++index) {
            JSValue entry = JS_GetPropertyUint32(ctx, array, index);
            std::string text = objectString(ctx, entry, "text");
            std::string code = objectString(ctx, entry, "code");
            int weight = objectInt(ctx, entry, "weight", 1);
            entries.emplace_back(text, code, std::max(1, std::min(100000, weight)));
            JS_FreeValue(ctx, entry);
        }
        JS_FreeValue(ctx, array);
    }
    auto result = RimeEngine::Instance().ImportLegacy(migrationId, entries);
    JSValue object = JS_NewObject(ctx);
    setBool(ctx, object, "ok", result.ok);
    setInt(ctx, object, "imported", result.imported);
    setInt(ctx, object, "skipped", result.skipped);
    setBool(ctx, object, "alreadyApplied", result.already);
    info.GetReturnValue().Set(object);
}

void SpellBridge::clearLearning(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    JSValue object = JS_NewObject(ctx);
    bool ok = RimeEngine::Instance().ClearLearning();
    setBool(ctx, object, "ok", ok);
    setInt(ctx, object, "removedDictionaries", ok ? 2 : 0);
    info.GetReturnValue().Set(object);
}

void SpellBridge::ForceReleaseAll() {
    RimeEngine::Instance().ReleaseAll(/*keepCallback=*/false);
}

JSValue SpellBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    RimeEngine::Instance().SetEnv(env);
    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Spell");

    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new SpellBridge();
    });

    // 旧 API
    tpl->SetProtoMethod("init", &SpellBridge::init);
    tpl->SetProtoMethod("search", &SpellBridge::search);
    tpl->SetProtoMethod("searchT9", &SpellBridge::searchT9);
    tpl->SetProtoMethod("debug", &SpellBridge::debug);
    tpl->SetProtoMethod("dumpDict", &SpellBridge::dumpDict);
    tpl->SetProtoMethod("reload", &SpellBridge::reload);

    // Rime session API
    tpl->SetProtoMethod("start", &SpellBridge::start);
    tpl->SetProtoMethod("getStatus", &SpellBridge::getStatus);
    tpl->SetProtoMethod("createSession", &SpellBridge::createSession);
    tpl->SetProtoMethod("processKey", &SpellBridge::processKey);
    tpl->SetProtoMethod("selectCandidate", &SpellBridge::selectCandidate);
    tpl->SetProtoMethod("changePage", &SpellBridge::changePage);
    tpl->SetProtoMethod("clearComposition", &SpellBridge::clearComposition);
    tpl->SetProtoMethod("destroySession", &SpellBridge::destroySession);
    tpl->SetProtoMethod("syncUserData", &SpellBridge::syncUserData);
    tpl->SetProtoMethod("importLegacyWords", &SpellBridge::importLegacyWords);
    tpl->SetProtoMethod("clearLearning", &SpellBridge::clearLearning);
    tpl->SetProtoMethod("setStateCallback", &SpellBridge::setStateCallback);

    return tpl->CallConstructor();
}
