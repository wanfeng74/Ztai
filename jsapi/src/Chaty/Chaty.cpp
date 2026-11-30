// Chaty.cpp — Chaty 原生引擎实现
// 连接/重连/鉴权/RC4加密transport/心跳/健康检查/message_batch ACK/
// echo请求响应(Promise)/远程SSH(PTY) 全部在 native 线程完成。
// JS 侧只通过 setEventCallback 接收事件做页面展示。
#include "Chaty/Chaty.h"

#include <algorithm>
#include <cctype>
#include <cerrno>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <random>
#include <sstream>
#include <unordered_set>

#include <fcntl.h>
#include <signal.h>
#include <sys/ioctl.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <termios.h>
#include <unistd.h>
#include <pthread.h>
#include <time.h>

// ============================================================
// 协议常量（与 ui/src/res/chaty.js 保持一致）
// ============================================================
namespace {

const char* kTransportPrefix = "data:image/jpeg;base64,";
const size_t kNonceSize = 8;
const size_t kTagSize = 4;

const int64_t kHeartbeatIntervalMs = 15000;
const int64_t kHealthIdleThresholdMs = 45000;
const int64_t kHealthCheckIntervalMs = 5000;
const int64_t kHealthRequestTimeoutMs = 15000;
const int64_t kConnectThrottleMs = 5000;
const int64_t kReconnectBaseDelayMs = 8000;
const int64_t kReconnectMaxDelayMs = 180000;
const int64_t kReconnectStableThresholdMs = 60000;
const int64_t kReconnectMinUnstableDelayMs = 20000;
const int64_t kAuthTimeoutMs = 20000;
const int64_t kEngineTickMs = 100;
// 连接阶段兜底超时：TCP 通了但 WS 握手 stalled（弱网黑洞）时 DoHandshake 的
// RawRecv 会无限轮询，engine 不设上限就一直挂在 CONNECTING（表现为断线后卡很久）
const int64_t kConnectTimeoutMs = 15000;

const int64_t kPtyPollIntervalMs = 300;
const int64_t kPtySendRateLimitMs = 100;
const int64_t kPtyGuardTimeoutMs = 5 * 60 * 1000;
const size_t kPtyMaxReadPerPoll = 48 * 1024;

const char* kBatteryDirs[] = {
    "/sys/devices/platform/ff200000.i2c/i2c-0/0-0020/rk817-battery/power_supply/battery",
    "/sys/class/power_supply/battery",
    "/sys/class/power_supply/BAT0",
    "/sys/class/power_supply/maxfg"
};

int64_t NowMs() {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (int64_t)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

std::string TrimStr(const std::string& value) {
    size_t start = 0;
    while (start < value.size() && isspace((unsigned char)value[start])) start++;
    size_t end = value.size();
    while (end > start && isspace((unsigned char)value[end - 1])) end--;
    return value.substr(start, end - start);
}

// 归一化 MAC：提取 hex，校验 12 位，输出 aa:bb:cc:dd:ee:ff
std::string NormalizeMac(const std::string& value) {
    std::string text = TrimStr(value);
    std::transform(text.begin(), text.end(), text.begin(), ::tolower);
    if (text.empty()) return "";
    std::string hex;
    for (size_t i = 0; i < text.size(); i++) {
        char ch = text[i];
        if ((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f')) hex += ch;
        else if (ch == ':' || ch == '-' || ch == '.' || ch == ' ') { /* skip */ }
        else return "";
    }
    if (hex.size() != 12) return "";
    return hex.substr(0, 2) + ":" + hex.substr(2, 2) + ":" + hex.substr(4, 2) + ":" +
           hex.substr(6, 2) + ":" + hex.substr(8, 2) + ":" + hex.substr(10, 2);
}

// ---------- RC4 + FNV1a + Base64 transport ----------

void Rc4Bytes(const std::string& key, const char* data, size_t len, char* out) {
    unsigned char s[256];
    for (int i = 0; i < 256; i++) s[i] = (unsigned char)i;
    unsigned j = 0;
    for (int n = 0; n < 256; n++) {
        j = (j + s[n] + (unsigned char)key[n % key.size()]) & 255;
        unsigned char tmp = s[n];
        s[n] = s[j];
        s[j] = tmp;
    }
    unsigned i2 = 0, j2 = 0;
    for (size_t x = 0; x < len; x++) {
        i2 = (i2 + 1) & 255;
        j2 = (j2 + s[i2]) & 255;
        unsigned char t = s[i2];
        s[i2] = s[j2];
        s[j2] = t;
        unsigned char k = s[(s[i2] + s[j2]) & 255];
        out[x] = (char)((unsigned char)data[x] ^ k);
    }
}

uint32_t Fnv1a32(const char* data, size_t len) {
    uint32_t hash = 2166136261u;
    for (size_t i = 0; i < len; i++) {
        hash ^= (unsigned char)data[i];
        hash *= 16777619u;
    }
    return hash;
}

// 增量 FNV1a：支持 password || nonce || plain 三段拼接只算一个哈希
uint32_t Fnv1a32Continue(uint32_t hash, const std::string& a, const std::string& b) {
    for (size_t i = 0; i < a.size(); i++) {
        hash ^= (unsigned char)a[i];
        hash *= 16777619u;
    }
    for (size_t i = 0; i < b.size(); i++) {
        hash ^= (unsigned char)b[i];
        hash *= 16777619u;
    }
    return hash;
}

std::string Base64Encode(const char* data, size_t len) {
    static const char chars[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    std::string ret;
    ret.reserve(((len + 2) / 3) * 4);
    for (size_t i = 0; i < len; i += 3) {
        unsigned int b1 = (unsigned char)data[i];
        unsigned int b2 = (i + 1 < len) ? (unsigned char)data[i + 1] : 0;
        unsigned int b3 = (i + 2 < len) ? (unsigned char)data[i + 2] : 0;
        unsigned int triple = (b1 << 16) | (b2 << 8) | b3;
        ret += chars[(triple >> 18) & 63];
        ret += chars[(triple >> 12) & 63];
        ret += (i + 1 < len) ? chars[(triple >> 6) & 63] : '=';
        ret += (i + 2 < len) ? chars[triple & 63] : '=';
    }
    return ret;
}

int Base64DecodeChar(char c) {
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a' + 26;
    if (c >= '0' && c <= '9') return c - '0' + 52;
    if (c == '+') return 62;
    if (c == '/') return 63;
    return -1;
}

std::string Base64Decode(const std::string& text) {
    std::string out;
    out.reserve(text.size() / 4 * 3 + 3);
    int buf = 0, bits = 0;
    for (size_t i = 0; i < text.size(); i++) {
        char c = text[i];
        if (c == '=') break;
        int v = Base64DecodeChar(c);
        if (v < 0) continue;
        buf = (buf << 6) | v;
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            out += (char)((buf >> bits) & 0xFF);
        }
    }
    return out;
}

std::string RandomNonce(size_t len) {
    static std::mt19937 rng((unsigned int)NowMs() ^ 0x5f3759df);
    static std::uniform_int_distribution<int> dist(0, 255);
    std::string out;
    out.reserve(len);
    for (size_t i = 0; i < len; i++) out += (char)dist(rng);
    return out;
}

bool StartsWith(const std::string& s, const char* prefix) {
    size_t plen = strlen(prefix);
    return s.size() >= plen && s.compare(0, plen, prefix) == 0;
}

// ---------- 流量代理 http_proxy（与 ui/src/res/chaty.js 的 JS 版契约一致） ----------
const size_t kProxyChunkBudget = 90 * 1024;        // 每片原始字节预算（服务器 MAX_ACTION_MESSAGE_BYTES=128KB，留 JSON 转义余量）
const size_t kProxyMaxBodyBytes = 2 * 1024 * 1024; // 响应体上限，超出按 response too large 报错
const int kProxyMaxTimeoutSec = 40;
const int kProxyMaxConcurrency = 2;
const long kProxyConnectTimeoutSec = 10;
const size_t kProxyErrTextMax = 100;               // chaty.js:4846 同款截断

struct ProxyCurlCtx {
    std::string* body;
    std::atomic<bool>* abort;
};

size_t ProxyWriteCb(char* ptr, size_t size, size_t nmemb, void* userdata) {
    ProxyCurlCtx* ctx = (ProxyCurlCtx*)userdata;
    size_t bytes = size * nmemb;
    if (ctx->body->size() + bytes > kProxyMaxBodyBytes) return 0;  // 返回 0 → CURLE_WRITE_ERROR
    ctx->body->append(ptr, bytes);
    return bytes;
}

int ProxyXferInfoCb(void* clientp, curl_off_t, curl_off_t, curl_off_t, curl_off_t) {
    std::atomic<bool>* abort = (std::atomic<bool>*)clientp;
    return abort->load() ? 1 : 0;  // 非零中断传输（NOPROGRESS=0 时才会被调，含 DNS 阶段——已链 c-ares）
}

// 检查 in[i] 起始的 UTF-8 序列是否良构（RFC 3629：拒续字节开头/截断/过长 C0-C1/
// 代理区 ED A0-BF/超 U+10FFFF），返回序列长度，0 = 非法。
// 服务器 websockets 对 text 帧做严格 UTF-8 校验，非法字节会直接断掉 chaty 长连接。
size_t Utf8WellFormedLen(const std::string& in, size_t i) {
    unsigned char c = (unsigned char)in[i];
    if (c < 0x80) return 1;
    size_t len;
    unsigned char lo, hi;  // 第二字节的合法窗口
    if (c >= 0xC2 && c <= 0xDF)      { len = 2; lo = 0x80; hi = 0xBF; }
    else if (c == 0xE0)              { len = 3; lo = 0xA0; hi = 0xBF; }
    else if (c >= 0xE1 && c <= 0xEC) { len = 3; lo = 0x80; hi = 0xBF; }
    else if (c == 0xED)              { len = 3; lo = 0x80; hi = 0x9F; }
    else if (c >= 0xEE && c <= 0xEF) { len = 3; lo = 0x80; hi = 0xBF; }
    else if (c == 0xF0)              { len = 4; lo = 0x90; hi = 0xBF; }
    else if (c >= 0xF1 && c <= 0xF3) { len = 4; lo = 0x80; hi = 0xBF; }
    else if (c == 0xF4)              { len = 4; lo = 0x80; hi = 0x8F; }
    else return 0;
    if (i + len > in.size()) return 0;
    unsigned char c1 = (unsigned char)in[i + 1];
    if (c1 < lo || c1 > hi) return 0;
    for (size_t k = 2; k < len; k++) {
        if (((unsigned char)in[i + k] & 0xC0) != 0x80) return 0;
    }
    return len;
}

// 非法 UTF-8 字节 → Latin-1 双字节兜底（与 QuickJS JS_NewString 的兜底字节一致，
// 即 JS 版 Fetch 天然保证的合法性，native 版必须显式做）。正常美团 JSON 整体
// 合法走快速路径原样返回。
std::string SanitizeUtf8(const std::string& in) {
    bool valid = true;
    for (size_t i = 0; i < in.size();) {
        size_t len = Utf8WellFormedLen(in, i);
        if (len == 0) { valid = false; break; }
        i += len;
    }
    if (valid) return in;

    std::string out;
    out.reserve(in.size() + 16);
    for (size_t i = 0; i < in.size();) {
        size_t len = Utf8WellFormedLen(in, i);
        if (len > 0) {
            out.append(in, i, len);
            i += len;
        } else {
            unsigned char c = (unsigned char)in[i];
            out += (char)(0xC0 | (c >> 6));
            out += (char)(0x80 | (c & 0x3F));
            i++;
        }
    }
    return out;
}

// 按 90KB 预算切片；切点落在 UTF-8 续字节上时最多回退 3 字节避开，
// 仍不行按硬预算切（sanitize 后不会发生，防御性保底防死循环）。
// 空响应也返回 1 个空片——服务器重组要求 total>0（chaty.js:4923 同款）。
std::vector<std::string> SliceProxyChunks(const std::string& body) {
    std::vector<std::string> chunks;
    if (body.empty()) {
        chunks.push_back(std::string());
        return chunks;
    }
    size_t start = 0;
    while (start < body.size()) {
        size_t len = std::min(kProxyChunkBudget, body.size() - start);
        if (start + len < body.size()) {
            size_t cut = start + len;
            size_t back = 0;
            while (back < 3 && cut > start && ((unsigned char)body[cut] & 0xC0) == 0x80) {
                cut--;
                back++;
            }
            len = cut - start;
            if (len == 0) len = kProxyChunkBudget;
        }
        chunks.push_back(body.substr(start, len));
        start += len;
    }
    return chunks;
}

} // namespace

// ============================================================
// JSValue <-> chaty::Json 转换
// ============================================================
namespace chaty {

bool JsonFromJSValue(JSContext* ctx, JSValueConst val, Json& out) {
    if (JS_IsUndefined(val) || JS_IsNull(val)) {
        out = Json::null();
        return true;
    }
    if (JS_IsBool(val)) {
        out = Json::ofBool(JS_ToBool(ctx, val) != 0);
        return true;
    }
    if (JS_IsNumber(val)) {
        double d = 0;
        if (JS_ToFloat64(ctx, &d, val) != 0) return false;
        out = Json::ofNum(d);
        return true;
    }
    if (JS_IsString(val)) {
        size_t len = 0;
        const char* s = JS_ToCStringLen(ctx, &len, val);
        if (!s) return false;
        out = Json::ofStr(std::string(s, len));
        JS_FreeCString(ctx, s);
        return true;
    }
    if (JS_IsArray(ctx, val)) {
        out = Json::ofArr();
        JSValue lenVal = JS_GetPropertyStr(ctx, val, "length");
        uint32_t len = 0;
        JS_ToUint32(ctx, &len, lenVal);
        JS_FreeValue(ctx, lenVal);
        for (uint32_t i = 0; i < len; i++) {
            JSValue item = JS_GetPropertyUint32(ctx, val, i);
            Json sub;
            bool ok = JsonFromJSValue(ctx, item, sub);
            JS_FreeValue(ctx, item);
            if (!ok) return false;
            out.push(sub);
        }
        return true;
    }
    if (JS_IsObject(val)) {
        out = Json::ofObj();
        JSPropertyEnum* props = nullptr;
        uint32_t count = 0;
        if (JS_GetOwnPropertyNames(ctx, &props, &count, val,
                                   JS_GPN_STRING_MASK | JS_GPN_ENUM_ONLY) != 0) {
            return false;
        }
        for (uint32_t i = 0; i < count; i++) {
            JSAtom atom = props[i].atom;
            const char* keyStr = JS_AtomToCString(ctx, atom);
            if (!keyStr) continue;
            JSValue item = JS_GetProperty(ctx, val, atom);
            Json sub;
            bool ok = JsonFromJSValue(ctx, item, sub);
            JS_FreeValue(ctx, item);
            if (ok) out.set(keyStr, sub);
            JS_FreeCString(ctx, keyStr);
        }
        for (uint32_t i = 0; i < count; i++) JS_FreeAtom(ctx, props[i].atom);
        js_free(ctx, props);
        return true;
    }
    out = Json::null();
    return true;
}

JSValue JsonToJSValue(JSContext* ctx, const Json& j) {
    switch (j.type) {
        case Json::NUL:  return JS_NULL;
        case Json::BOOL: return JS_NewBool(ctx, j.boolVal ? 1 : 0);
        case Json::NUM:
            if (j.numIsInt) return JS_NewInt64(ctx, (int64_t)j.numVal);
            return JS_NewFloat64(ctx, j.numVal);
        case Json::STR:  return JS_NewStringLen(ctx, j.strVal.data(), j.strVal.size());
        case Json::ARR: {
            JSValue arr = JS_NewArray(ctx);
            for (size_t i = 0; i < j.arr.size(); i++) {
                JS_SetPropertyUint32(ctx, arr, (uint32_t)i, JsonToJSValue(ctx, j.arr[i]));
            }
            return arr;
        }
        case Json::OBJ: {
            JSValue obj = JS_NewObject(ctx);
            for (size_t i = 0; i < j.obj.size(); i++) {
                JS_SetPropertyStr(ctx, obj, j.obj[i].first.c_str(),
                                  JsonToJSValue(ctx, j.obj[i].second));
            }
            return obj;
        }
    }
    return JS_NULL;
}

} // namespace chaty

// ============================================================
// ChatyEngine 静态成员
// ============================================================
std::mutex ChatyEngine::s_instanceMutex;
ChatyEngine* ChatyEngine::s_instance = nullptr;
JQuick::sp<JQUTIL_NS::JQTemplateEnv> ChatyEngine::s_env;
std::mutex ChatyEngine::s_envMutex;
std::atomic<bool> ChatyEngine::s_released{false};

ChatyEngine* ChatyEngine::Instance() {
    std::lock_guard<std::mutex> lock(s_instanceMutex);
    if (!s_instance) {
        s_released.store(false);
        s_instance = new ChatyEngine();
    }
    return s_instance;
}

void ChatyEngine::SetEnv(JQUTIL_NS::JQTemplateEnv* env) {
    std::lock_guard<std::mutex> lock(s_envMutex);
    s_env = env;
}

JQuick::sp<JQUTIL_NS::JQTemplateEnv> ChatyEngine::GetEnv() {
    std::lock_guard<std::mutex> lock(s_envMutex);
    return s_env;
}

ChatyEngine::ChatyEngine() {}

ChatyEngine::~ChatyEngine() {
    engineRunning.store(false);
    wakeCv.notify_all();
    if (engineThread.joinable()) engineThread.join();
    JoinProxyJobs();  // 兜底：EngineLoop 退出时已 join 过，这里防任何漏网 worker 比 this 活得久
    PtyClose();
    if (ws) {
        delete ws;
        ws = nullptr;
    }
    // ForceRelease 由 JS 线程触发，此时释放回调句柄是安全的
    {
        std::lock_guard<std::mutex> lock(callbackMutex);
        if (callbackCtx && !JS_IsUndefined(callbackFunc)) {
            JS_FreeValue(callbackCtx, callbackFunc);
        }
        callbackCtx = nullptr;
        callbackFunc = JS_UNDEFINED;
    }
}

void ChatyEngine::ForceRelease() {
    std::lock_guard<std::mutex> lock(s_instanceMutex);
    if (s_released.exchange(true)) return;
    if (s_instance) {
        delete s_instance;
        s_instance = nullptr;
    }
}

// ============================================================
// 加密 transport
// ============================================================

std::string ChatyEngine::GetCipherPassword() {
    std::lock_guard<std::mutex> lock(cfgMutex);
    std::string mac = NormalizeMac(cfgMac);
    if (mac.empty()) mac = NormalizeMac(cfgToken);
    return mac.empty() ? cfgToken : mac;
}

std::string ChatyEngine::EncryptPayload(const chaty::Json& payload) {
    std::string plain = payload.dump();
    std::string nonce = RandomNonce(kNonceSize);
    std::string password = GetCipherPassword();
    std::string key = password + "|" + nonce;
    std::string cipher(plain.size(), '\0');
    Rc4Bytes(key, plain.data(), plain.size(), &cipher[0]);

    // tag = FNV1a(password_utf8 || nonce || plain)
    uint32_t hash = Fnv1a32(password.data(), password.size());
    hash = Fnv1a32Continue(hash, nonce, plain); // 见下方实现（拼接三段）

    std::string packet;
    packet.reserve(nonce.size() + kTagSize + cipher.size());
    packet += nonce;
    packet += (char)((hash >> 24) & 0xFF);
    packet += (char)((hash >> 16) & 0xFF);
    packet += (char)((hash >> 8) & 0xFF);
    packet += (char)(hash & 0xFF);
    packet += cipher;
    return kTransportPrefix + Base64Encode(packet.data(), packet.size());
}

bool ChatyEngine::DecryptInbound(const std::string& raw, chaty::Json& out) {
    if (!StartsWith(raw, kTransportPrefix)) {
        return chaty::Json::parse(raw, out);
    }
    std::string packet = Base64Decode(raw.substr(strlen(kTransportPrefix)));
    if (packet.size() < kNonceSize + kTagSize) return false;
    std::string nonce = packet.substr(0, kNonceSize);
    std::string tag = packet.substr(kNonceSize, kTagSize);
    std::string cipher = packet.substr(kNonceSize + kTagSize);
    std::string password = GetCipherPassword();
    std::string key = password + "|" + nonce;
    std::string plain(cipher.size(), '\0');
    Rc4Bytes(key, cipher.data(), cipher.size(), &plain[0]);

    // 校验 tag
    uint32_t hash = Fnv1a32Continue(Fnv1a32(password.data(), password.size()), nonce, plain);
    if ((unsigned char)tag[0] != ((hash >> 24) & 0xFF) ||
        (unsigned char)tag[1] != ((hash >> 16) & 0xFF) ||
        (unsigned char)tag[2] != ((hash >> 8) & 0xFF) ||
        (unsigned char)tag[3] != (hash & 0xFF)) {
        return false;
    }
    return chaty::Json::parse(plain, out);
}

// ============================================================
// 生命周期 / 配置（JS 线程）
// ============================================================

bool ChatyEngine::Start(const chaty::Json& options) {
    if (s_released.load()) return false;
    std::string oldUrl, oldToken;
    bool configChanged = false;
    {
        std::lock_guard<std::mutex> lock(cfgMutex);
        oldUrl = cfgUrl;
        oldToken = cfgToken;
        if (options.isObj()) {
            const chaty::Json* v;
            if ((v = options.get("url")) && v->isStr()) cfgUrl = v->strVal;
            if ((v = options.get("token")) && v->isStr()) cfgToken = v->strVal;
            cfgPlainTransport = StartsWith(cfgToken, "ck-");
            if ((v = options.get("mac")) && v->isStr()) cfgMac = v->strVal;
            if ((v = options.get("nickname")) && v->isStr()) cfgNick = v->strVal;
            if ((v = options.get("clientPassword")) && v->isStr()) cfgClientPassword = v->strVal;
            if ((v = options.get("selfId")) && v->isStr()) cfgSelfId = v->strVal;
            if ((v = options.get("lastSeq")) && v->isNum()) cfgLastSeq = (long long)v->numVal;
            if ((v = options.get("protocolVersion")) && v->isNum()) cfgProtocolVersion = (long long)v->numVal;
            if ((v = options.get("clientVersion")) && v->isStr()) cfgClientVersion = v->strVal;
            if ((v = options.get("buildCode")) && v->isStr()) cfgBuildCode = v->strVal;
            if ((v = options.get("verifySSL"))) cfgVerifySSL = v->isBool() ? v->boolVal : (v->isNum() && v->numVal != 0);
        }
        if (cfgUrl.empty() || cfgToken.empty()) return false;
        configChanged = (!oldUrl.empty() || !oldToken.empty()) &&
                        (cfgUrl != oldUrl || cfgToken != oldToken);
    }

    manualStop.store(false);
    if (!enabled.exchange(true)) {
        if (engineThread.joinable()) engineThread.join();
        engineRunning.store(true);
        engineThread = std::thread([this]() { EngineLoop(); });
    }
    if (configChanged && engineRunning.load()) {
        // url/token 变化：断开旧连接、立即用新配置重连。断连要 delete ws，
        // 只能在 engine 线程做（JS 线程直接 HandleDisconnect 会与 Tick 中
        // 无锁的 ws 使用构成 UAF→崩溃/堆损坏），置标志由下个 tick 消费。
        pendingForceReconnect.store(true);
    }
    nextReconnectAt = 0;  // 立即尝试连接
    lastAttemptAt = 0;    // 绕过连接节流
    WakeEngine();
    PushStateEvent();
    return true;
}

void ChatyEngine::Stop() {
    enabled.store(false);
    manualStop.store(true);
    // ★ 修复重进 Desktop 系统死机：引擎线程必须在 Stop 时真正退出。
    //   原实现只置 enabled=false，引擎线程在 EngineLoop 里空转永不退出，
    //   下次 Start() 的 engineThread.join() 会永久阻塞 -> 死锁死机。
    engineRunning.store(false);
    wakeCv.notify_all();
    if (engineThread.joinable()) engineThread.join();
    WakeEngine();
    PushStateEvent();
}

bool ChatyEngine::UpdateConfig(const chaty::Json& options) {
    if (s_released.load() || !options.isObj()) return false;
    std::string newUrl, newToken;
    {
        std::lock_guard<std::mutex> lock(cfgMutex);
        const chaty::Json* v;
        if ((v = options.get("url")) && v->isStr() && !v->strVal.empty()) { newUrl = v->strVal; cfgUrl = newUrl; }
        if ((v = options.get("token")) && v->isStr() && !v->strVal.empty()) { newToken = v->strVal; cfgToken = newToken; cfgPlainTransport = StartsWith(cfgToken, "ck-"); }
        if ((v = options.get("mac")) && v->isStr()) cfgMac = v->strVal;
        if ((v = options.get("nickname")) && v->isStr()) cfgNick = v->strVal;
        if ((v = options.get("clientPassword")) && v->isStr()) cfgClientPassword = v->strVal;
        if ((v = options.get("selfId")) && v->isStr()) cfgSelfId = v->strVal;
        if ((v = options.get("lastSeq")) && v->isNum()) cfgLastSeq = (long long)v->numVal;
        if ((v = options.get("protocolVersion")) && v->isNum()) cfgProtocolVersion = (long long)v->numVal;
        if ((v = options.get("clientVersion")) && v->isStr()) cfgClientVersion = v->strVal;
        if ((v = options.get("buildCode")) && v->isStr()) cfgBuildCode = v->strVal;
    }
    // url/token 变化 → 强制重连走新配置
    if (!newUrl.empty() || !newToken.empty()) ForceReconnect();
    return true;
}

void ChatyEngine::ForceReconnect() {
    if (!enabled.load()) return;
    // 不在 JS 线程直接 HandleDisconnect：engine 线程的 Tick 无锁使用 ws，
    // 这里 delete 就是 UAF。置标志 + 唤醒，engine 线程在 Tick 顶部消费
    // （消费时会清零退避与节流，立即重连）。
    pendingForceReconnect.store(true);
    WakeEngine();
}

bool ChatyEngine::Send(const chaty::Json& payload) {
    if (s_released.load() || !enabled.load() || !payload.isObj()) return false;
    // pendingSends/crossThreadSends 由 engine 线程消费；这里只投递文本
    std::string text = payload.dump();
    {
        std::lock_guard<std::mutex> lock(crossMutex);
        crossThreadSends.push_back(text);
    }
    WakeEngine();
    return true;
}

bool ChatyEngine::SendRequest(const chaty::Json& payload, int timeoutMs,
                              const JQUTIL_NS::JQAsyncInfo& asyncInfo) {
    if (s_released.load() || !enabled.load() || !payload.isObj()) return false;

    // 保留调用方自带的 echo（如 upload_begin/chunk/commit），没有才生成
    std::string echoStr = payload.getString("echo", "");
    if (echoStr.empty()) {
        uint64_t seq = reqCounter.fetch_add(1) + 1;
        char echoBuf[64];
        snprintf(echoBuf, sizeof(echoBuf), "bg_req_%lld_%llu",
                 (long long)(NowMs() / 1000), (unsigned long long)seq);
        echoStr = echoBuf;
    }

    chaty::Json packet = payload;
    packet.set("echo", chaty::Json::ofStr(echoStr));

    PendingReq req;
    req.echo = echoStr;
    req.info = asyncInfo;
    req.deadline = NowMs() + (timeoutMs > 0 ? timeoutMs : 15000);
    {
        std::lock_guard<std::mutex> lock(reqMutex);
        pendingReqs[echoStr] = req;
    }
    if (!Send(packet)) {
        std::lock_guard<std::mutex> lock(reqMutex);
        pendingReqs.erase(echoStr);
        return false;
    }
    return true;
}

void ChatyEngine::UpdateActivityStatus(const std::string& status) {
    std::lock_guard<std::mutex> lock(cfgMutex);
    activityStatus = status;
}

void ChatyEngine::SetEventCallback(JSContext* ctx, JSValue func) {
    {
        std::lock_guard<std::mutex> lock(callbackMutex);
        if (callbackCtx && !JS_IsUndefined(callbackFunc)) {
            JS_FreeValue(callbackCtx, callbackFunc);
        }
        callbackCtx = ctx;
        callbackFunc = func;  // 引用由本侧接管
    }
    // 注册前可能已积压事件，补投一次
    ScheduleJsDispatch();
}

void ChatyEngine::SendHeartbeatNow() {
    lastHeartbeatAt = 0;  // 让下一次 tick 立即触发
    WakeEngine();
}

chaty::Json ChatyEngine::GetState() {
    chaty::Json out = chaty::Json::ofObj();
    out.set("enabled", chaty::Json::ofBool(enabled.load()));
    out.set("connecting", chaty::Json::ofBool(connecting.load()));
    out.set("connected", chaty::Json::ofBool(connected.load()));
    out.set("authed", chaty::Json::ofBool(authed.load()));
    {
        std::lock_guard<std::mutex> lock(cfgMutex);
        out.set("url", chaty::Json::ofStr(cfgUrl));
        out.set("mac", chaty::Json::ofStr(cfgMac));
        out.set("nickname", chaty::Json::ofStr(cfgNick));
    }
    {
        std::lock_guard<std::mutex> lock(reqMutex);
        out.set("pendingRequests", chaty::Json::ofInt((long long)pendingReqs.size()));
    }
    {
        // http_proxy 可观测：native 拦截后 JS 对代理任务无事件可见性，只能从这里看
        std::lock_guard<std::mutex> lock(proxyCountMutex);
        out.set("proxyJobs", chaty::Json::ofInt((long long)proxyRunning));
        out.set("proxyJobsDone", chaty::Json::ofInt((long long)proxyJobsDone));
        out.set("lastProxyError", chaty::Json::ofStr(lastProxyError));
    }
    return out;
}

void ChatyEngine::WakeEngine() {
    {
        // 先置粘滞标志再通知：engine 在 Tick 中的窗口内也不会丢唤醒
        std::lock_guard<std::mutex> lock(wakeMutex);
        wakePending = true;
    }
    wakeCv.notify_all();
}

// ============================================================
// 发送辅助（engine 线程）
// ============================================================

void ChatyEngine::SendPlainPacket(const chaty::Json& payload) {
    if (!ws || ws->GetReadyState() != WSReadyState::OPEN) return;
    ws->Send(payload.dump());
}

void ChatyEngine::SendRawPacket(const chaty::Json& payload) {
    if (!ws || ws->GetReadyState() != WSReadyState::OPEN) return;
    if (cfgPlainTransport) { ws->Send(payload.dump()); return; }
    ws->Send(EncryptPayload(payload));
}

// ============================================================
// engine 线程主循环
// ============================================================

void ChatyEngine::EngineLoop() {
    // 引擎线程降低优先级，避免与音频/渲染抢占 CPU
    setpriority(PRIO_PROCESS, 0, 5);

    while (engineRunning.load()) {
        {
            std::unique_lock<std::mutex> lock(wakeMutex);
            // 谓词消费 wakePending：Tick 期间到达的 notify 不再丢失（否则发送随机延迟≤1个tick）
            wakeCv.wait_for(lock, std::chrono::milliseconds(kEngineTickMs),
                            [this]() { return wakePending; });
            wakePending = false;
        }

        if (!engineRunning.load()) break;
        int64_t now = NowMs();
        Tick(now);
    }

    // engine 线程唯一 join 点：退出前收尾所有 http_proxy worker。
    // HandleDisconnect/Stop 只置 abort 绝不 join——它们会被 JS 线程与 engine
    // 线程并发调到，两处 join 同一 std::thread 是 UB。
    JoinProxyJobs();
}

void ChatyEngine::Tick(int64_t nowMs) {
    // 回收已完成的 http_proxy worker 线程：必须放在所有早退 return 之前，
    // 否则断线重连退避期间（最长 180s）没人 join，线程句柄泄漏堆积
    ReapProxyJobs();

    if (!enabled.load()) return;

    // JS 线程的强制重连请求（ForceReconnect / Start 配置变更）在此消费：
    // ws 只在 engine 线程销毁，杜绝与 Tick 的并发 UAF
    if (pendingForceReconnect.exchange(false)) {
        HandleDisconnect(nowMs, "force_reconnect");
        reconnectAttempt = 0;
        nextReconnectAt = 0;  // 立即重连
        lastAttemptAt = 0;    // 绕过连接节流
    }

    // 跨线程投递的发送请求并入 engine 队列
    {
        std::vector<std::string> incoming;
        {
            std::lock_guard<std::mutex> lock(crossMutex);
            if (!crossThreadSends.empty()) incoming.swap(crossThreadSends);
        }
        for (size_t i = 0; i < incoming.size(); i++) {
            // 入队的是明文 JSON：cookie 登录走明文，否则 RC4 加密（与协议一致）
            if (authed.load() && ws && ws->GetReadyState() == WSReadyState::OPEN) {
                chaty::Json j;
                if (chaty::Json::parse(incoming[i], j) && j.isObj()) {
                    if (cfgPlainTransport) { ws->Send(incoming[i]); }
                    else { ws->Send(EncryptPayload(j)); }
                }
            } else {
                pendingSends.push_back(incoming[i]);
            }
        }
    }

    if (!ws) {
        TryConnect(nowMs);
        return;
    }

    // 连接阶段兜底超时：握手 stalled（弱网黑洞）时 recv 线程会无限轮询，
    // 这里按连接发起时间兜底断开，把节奏交还重连调度
    if (connecting.load() && lastAttemptAt > 0 &&
        nowMs - lastAttemptAt > kConnectTimeoutMs) {
        HandleDisconnect(nowMs, "connect_timeout");
        return;
    }

    ProcessWsEvents(nowMs);

    if (!ws) return;  // ProcessWsEvents 里可能已触发断开

    // 连接已建立但尚未鉴权 → 发 auth
    if (connected.load() && !authSent && !authed.load()) {
        SendAuth(nowMs);
    }

    // 鉴权超时：OPEN 后 20s 仍未完成鉴权 → 重连
    if (connected.load() && !authed.load() && authSent &&
        nowMs - authSentAt > kAuthTimeoutMs) {
        HandleDisconnect(nowMs, "auth_timeout");
        return;
    }

    if (authed.load()) {
        // 心跳
        if (nowMs - lastHeartbeatAt >= kHeartbeatIntervalMs) {
            SendHeartbeat(nowMs);
        }
        // 初始同步（login → friends → groups，间隔 120ms）
        if (initialSyncStep < 3) {
            SendInitialSync(nowMs);
        }
        // 健康检查：45s 无入站流量则探测
        if (healthChecking) {
            if (nowMs - healthCheckSentAt > kHealthRequestTimeoutMs) {
                healthChecking = false;
                healthFailCount++;
                if (healthFailCount >= 2) {
                    HandleDisconnect(nowMs, "health_check_failed");
                    return;
                }
            }
        } else if (nowMs - lastInboundAt > kHealthIdleThresholdMs &&
                   nowMs - healthCheckSentAt > kHealthCheckIntervalMs) {
            healthChecking = true;
            healthCheckSentAt = nowMs;
            chaty::Json pkt = chaty::Json::ofObj();
            pkt.set("action", chaty::Json::ofStr("get_login_info"));
            char echo[64];
            snprintf(echo, sizeof(echo), "bg_health_%lld", (long long)nowMs);
            pkt.set("echo", chaty::Json::ofStr(echo));
            SendRawPacket(pkt);
        }
    }

    PtyTick(nowMs);
    CheckRequestTimeouts(nowMs);
}

void ChatyEngine::TryConnect(int64_t nowMs) {
    if (manualStop.load()) return;
    if (nowMs < nextReconnectAt) return;
    if (lastAttemptAt > 0 && nowMs - lastAttemptAt < kConnectThrottleMs) return;

    std::string url;
    bool verifySSL = false;
    {
        std::lock_guard<std::mutex> lock(cfgMutex);
        url = cfgUrl;
        verifySSL = cfgVerifySSL;
    }
    if (url.empty()) return;

    lastAttemptAt = nowMs;
    connecting.store(true);
    connected.store(false);
    authed.store(false);
    authSent = false;
    healthChecking = false;
    healthFailCount = 0;

    wsSessionId++;
    ws = new WebSocketSession(wsSessionId);
    std::vector<std::string> protocols;
    std::unordered_map<std::string, std::string> headers;
    // Connect 前挂唤醒钩子：OPEN/MESSAGE/CLOSE/ERROR 一到即唤醒 engine 线程处理，
    // 入站消息与断线事件不再等下一个 tick（原来平均多吃 50ms）
    ws->SetWaker([this]() { WakeEngine(); });
    ws->Connect(url, protocols, headers, verifySSL);
    // 注意：Connect 是异步的（内部线程完成握手），OPEN 事件由 ProcessWsEvents 消费
}

void ChatyEngine::ProcessWsEvents(int64_t nowMs) {
    if (!ws) return;
    std::vector<WSEvent> events = ws->DrainEvents();
    for (size_t i = 0; i < events.size(); i++) {
        const WSEvent& evt = events[i];
        switch (evt.type) {
            case WSEventType::OPEN:
                connecting.store(false);
                connected.store(true);
                sessionStartAt = nowMs;
                lastInboundAt = nowMs;
                authSent = false;
                PushStateEvent();
                break;
            case WSEventType::MESSAGE: {
                chaty::Json data;
                if (DecryptInbound(evt.data, data)) {
                    HandleInbound(data, nowMs);
                }
                break;
            }
            case WSEventType::CLOSE:
                HandleDisconnect(nowMs, "ws_close", evt.closeCode);
                return;
            case WSEventType::ERROR:
                HandleDisconnect(nowMs, "ws_error");
                return;
            default:
                break;
        }
    }
    // 连接线程已把 readyState 置 CLOSED 但没排事件时兜底
    if (ws && ws->GetReadyState() == WSReadyState::CLOSED) {
        HandleDisconnect(nowMs, "ws_closed");
    }
}

// ============================================================
// 鉴权 / 心跳 / 初始同步（engine 线程）
// ============================================================

void ChatyEngine::ReadBattery(int& level, std::string& status) {
    level = -1;
    status = "";
    for (int i = 0; i < 4; i++) {
        std::ifstream capFile(std::string(kBatteryDirs[i]) + "/capacity");
        if (!capFile.is_open()) continue;
        int v = -1;
        capFile >> v;
        capFile.close();
        if (v < 0) continue;
        if (v > 100) v = 100;
        level = v;
        std::ifstream statFile(std::string(kBatteryDirs[i]) + "/status");
        if (statFile.is_open()) {
            std::getline(statFile, status);
            status = TrimStr(status);
            statFile.close();
        }
        return;
    }
}

void ChatyEngine::SendAuth(int64_t nowMs) {
    std::string selfId, nick, mac, token, activity, clientVersion, buildCode;
    long long lastSeq = 0, protocolVersion = 1;
    {
        std::lock_guard<std::mutex> lock(cfgMutex);
        selfId = cfgSelfId;
        nick = cfgNick;
        mac = cfgMac;
        token = cfgToken;
        lastSeq = cfgLastSeq;
        protocolVersion = cfgProtocolVersion;
        clientVersion = cfgClientVersion;
        buildCode = cfgBuildCode;
        activity = activityStatus;
    }

    int batteryLevel = -1;
    std::string batteryStatus;
    ReadBattery(batteryLevel, batteryStatus);

    chaty::Json params = chaty::Json::ofObj();
    // ★ cookie 登录（token 以 "ck-" 开头）：必须用 cookie 作 access_token，服务端靠 ck- 前缀走砂糖云校验；
    //   否则 selfId(MAC) 非空时 access_token 会退回 MAC 身份，即使已登录砂糖云账号仍显示本机身份。
    const bool isCookieLogin = StartsWith(token, "ck-");
    params.set("access_token", chaty::Json::ofStr(isCookieLogin ? token : (!selfId.empty() ? selfId : token)));
    params.set("mac_address", chaty::Json::ofStr(NormalizeMac(mac)));
    // 设备类型：从 selfId 后缀解析（_rk/_a/_cvi），cookie 登录时服务端也据此识别设备
    {
        std::string devType;
        if (selfId.size() >= 3 && selfId.compare(selfId.size() - 3, 3, "_rk") == 0) devType = "rk";
        else if (selfId.size() >= 2 && selfId.compare(selfId.size() - 2, 2, "_a") == 0) devType = "android";
        else if (selfId.size() >= 4 && selfId.compare(selfId.size() - 4, 4, "_cvi") == 0) devType = "cvi";
        if (!devType.empty()) params.set("device_type", chaty::Json::ofStr(devType));
    }
    params.set("nickname", chaty::Json::ofStr(nick));
    params.set("last_seq", chaty::Json::ofInt(lastSeq));
    // 协议版本握手：服务端 0/缺省=旧客户端，按代际分流行为（避免协议问题）
    params.set("protocol_version", chaty::Json::ofInt(protocolVersion));
    params.set("client_version", chaty::Json::ofStr(clientVersion));
    params.set("build_code", chaty::Json::ofStr(buildCode));
    params.set("battery", chaty::Json::ofInt(batteryLevel));
    params.set("battery_status", chaty::Json::ofStr(batteryStatus));
    params.set("activity_status", chaty::Json::ofStr(activity));

    chaty::Json pkt = chaty::Json::ofObj();
    pkt.set("action", chaty::Json::ofStr("auth"));
    pkt.set("params", params);
    char echo[64];
    snprintf(echo, sizeof(echo), "bg_auth_%lld", (long long)nowMs);
    pkt.set("echo", chaty::Json::ofStr(echo));
    authEcho = echo;
    SendPlainPacket(pkt);  // auth 走明文（与 js 实现一致）
    authSent = true;
    authSentAt = nowMs;
}

void ChatyEngine::SendHeartbeat(int64_t nowMs) {
    if (!authed.load()) return;
    std::string activity;
    {
        std::lock_guard<std::mutex> lock(cfgMutex);
        activity = activityStatus;
    }
    int batteryLevel = -1;
    std::string batteryStatus;
    ReadBattery(batteryLevel, batteryStatus);

    chaty::Json params = chaty::Json::ofObj();
    params.set("battery", chaty::Json::ofInt(batteryLevel));
    params.set("battery_status", chaty::Json::ofStr(batteryStatus));
    params.set("activity_status", chaty::Json::ofStr(activity));

    chaty::Json pkt = chaty::Json::ofObj();
    pkt.set("action", chaty::Json::ofStr("heartbeat"));
    pkt.set("params", params);
    char echo[64];
    snprintf(echo, sizeof(echo), "bg_heartbeat_%lld", (long long)nowMs);
    pkt.set("echo", chaty::Json::ofStr(echo));
    SendRawPacket(pkt);
    lastHeartbeatAt = nowMs;
}

void ChatyEngine::SendInitialSync(int64_t nowMs) {
    if (!authed.load()) return;
    if (initialSyncAt == 0) initialSyncAt = nowMs;
    int64_t elapsed = nowMs - initialSyncAt;
    if (initialSyncStep == 0) {
        chaty::Json pkt = chaty::Json::ofObj();
        pkt.set("action", chaty::Json::ofStr("get_login_info"));
        pkt.set("echo", chaty::Json::ofStr("bg_login"));
        SendRawPacket(pkt);
        initialSyncStep = 1;
    } else if (initialSyncStep == 1 && elapsed >= 120) {
        chaty::Json pkt = chaty::Json::ofObj();
        pkt.set("action", chaty::Json::ofStr("get_friend_list"));
        pkt.set("echo", chaty::Json::ofStr("e_friends"));
        SendRawPacket(pkt);
        initialSyncStep = 2;
    } else if (initialSyncStep == 2 && elapsed >= 240) {
        chaty::Json pkt = chaty::Json::ofObj();
        pkt.set("action", chaty::Json::ofStr("get_group_list"));
        pkt.set("echo", chaty::Json::ofStr("e_groups"));
        SendRawPacket(pkt);
        initialSyncStep = 3;
    }
}

// ============================================================
// 断开 / 重连（engine 线程）
// ============================================================

void ChatyEngine::HandleDisconnect(int64_t nowMs, const char* reason, uint16_t closeCode) {
    // 只置 abort 不 join（幂等非阻塞）：worker 观察到后立即停止 fetch 与分片发送。
    // 断线后回传的分片服务器侧按过期 job 丢弃，继续发只是浪费流量。
    AbortProxyJobs();
    PtyClose();
    if (closeCode == 1012) {
        // 服务器「replaced by new connection」：同 MAC 另一会话发起 auth 把
        // 本会话踢了（前台 JS WS 与 native 引擎双开是设计内场景）。立刻重连
        // 会反手把对方踢掉形成互踢共振，计数交给 ScheduleReconnect 拉长退避。
        replacedKickCount++;
    }
    if (sessionStartAt > 0) {
        lastSessionDuration = nowMs - sessionStartAt;
        if (lastSessionDuration >= kReconnectStableThresholdMs) {
            reconnectAttempt = 0;
            replacedKickCount = 0;  // 存活≥60s 证明双会话共存成功，清零互踢计数
        }
    } else {
        lastSessionDuration = 0;
    }
    if (ws) {
        WebSocketSession* old = ws;
        ws = nullptr;
        delete old;  // 析构会 join 收发线程
    }
    sessionStartAt = 0;
    connecting.store(false);
    connected.store(false);
    authed.store(false);
    authSent = false;
    initialSyncStep = 0;
    initialSyncAt = 0;
    ResolveAllRequests("socket closed");
    PushStateEvent();
    if (enabled.load() && !manualStop.load()) {
        ScheduleReconnect(nowMs);
    }
}

void ChatyEngine::ScheduleReconnect(int64_t nowMs) {
    int nextAttempt = reconnectAttempt + 1;
    int64_t delay = nextAttempt <= 3
        ? kReconnectBaseDelayMs
        : (int64_t)(kReconnectBaseDelayMs * (1 << std::min(nextAttempt - 3, 10)));
    if (lastSessionDuration > 0 && lastSessionDuration < kReconnectStableThresholdMs) {
        if (delay < kReconnectMinUnstableDelayMs) delay = kReconnectMinUnstableDelayMs;
    }
    if (delay > kReconnectMaxDelayMs) delay = kReconnectMaxDelayMs;
    // 互踢退避：被 1012「replaced by new connection」顶替后立刻重连，
    // auth 会反手把同 MAC 的另一会话踢掉（服务器对 idle 超阈值的旧会话
    // 执行互踢），两边无限互踢。按连续被踢次数 30s/60s/90s… 递增退避，
    // 给对方心跳留出刷新窗口；会话稳定存活 60s 后计数清零恢复常态。
    if (replacedKickCount > 0) {
        int64_t kickDelay = 30000LL * replacedKickCount;
        if (kickDelay > kReconnectMaxDelayMs) kickDelay = kReconnectMaxDelayMs;
        if (delay < kickDelay) delay = kickDelay;
    }
    // 抖动 0.75 ~ 1.25
    double jitter = 0.75 + ((NowMs() % 1000) / 1000.0) * 0.5;
    delay = (int64_t)(delay * jitter);
    reconnectAttempt = nextAttempt;
    nextReconnectAt = nowMs + delay;
}

void ChatyEngine::FlushPendingSends() {
    if (!ws || ws->GetReadyState() != WSReadyState::OPEN) {
        pendingSends.clear();
        return;
    }
    for (size_t i = 0; i < pendingSends.size(); i++) {
        // 队列中是明文 JSON：cookie 登录走明文，否则加密
        chaty::Json j;
        if (chaty::Json::parse(pendingSends[i], j) && j.isObj()) {
            if (cfgPlainTransport) { ws->Send(pendingSends[i]); }
            else { ws->Send(EncryptPayload(j)); }
        }
    }
    pendingSends.clear();
}

// ============================================================
// 入站协议分发（engine 线程）
// ============================================================

void ChatyEngine::HandleInbound(const chaty::Json& data, int64_t nowMs) {
    lastInboundAt = nowMs;
    if (!data.isObj()) return;

    std::string echo = data.getString("echo", "");
    std::string postType = data.getString("post_type", "");

    // ---------- 引擎内部 echo ----------
    if (!echo.empty()) {
        if (StartsWith(echo, "bg_auth_")) {
            bool ok = !data.has("status") || data.getString("status") == "ok" ||
                      data.getString("status") == "success";
            const chaty::Json* ret = data.get("retcode");
            if (ret && ret->isNum() && (long long)ret->numVal != 0) ok = false;
            if (!ok) {
                HandleDisconnect(nowMs, "auth_rejected");
                return;
            }
            // 二段鉴权：auth_password（加密）
            std::string clientPassword;
            {
                std::lock_guard<std::mutex> lock(cfgMutex);
                clientPassword = cfgClientPassword;
            }
            chaty::Json params = chaty::Json::ofObj();
            params.set("password", chaty::Json::ofStr(clientPassword));
            chaty::Json pkt = chaty::Json::ofObj();
            pkt.set("action", chaty::Json::ofStr("auth_password"));
            pkt.set("params", params);
            char echoBuf[64];
            snprintf(echoBuf, sizeof(echoBuf), "bg_password_%lld", (long long)nowMs);
            pkt.set("echo", chaty::Json::ofStr(echoBuf));
            passwordEcho = echoBuf;
            SendRawPacket(pkt);
            return;
        }
        if (StartsWith(echo, "bg_password_")) {
            bool ok = !data.has("status") || data.getString("status") == "ok" ||
                      data.getString("status") == "success";
            const chaty::Json* ret = data.get("retcode");
            if (ret && ret->isNum() && (long long)ret->numVal != 0) ok = false;
            if (!ok) {
                HandleDisconnect(nowMs, "auth_password_rejected");
                return;
            }
            authed.store(true);
            lastHeartbeatAt = nowMs;
            initialSyncStep = 0;
            initialSyncAt = 0;
            FlushPendingSends();
            PushStateEvent();
            return;
        }
        if (StartsWith(echo, "bg_health_")) {
            healthChecking = false;
            healthFailCount = 0;
            return;
        }
        if (echo == "bg_login") {
            const chaty::Json* d = data.get("data");
            if (d && d->isObj()) {
                std::string selfId = d->getString("user_id", "");
                std::string nickname = d->getString("nickname", "");
                chaty::Json login = chaty::Json::ofObj();
                login.set("selfId", chaty::Json::ofStr(selfId));
                login.set("nickname", chaty::Json::ofStr(nickname));
                PushJsEvent("login", login);
                {
                    std::lock_guard<std::mutex> lock(cfgMutex);
                    if (!selfId.empty()) cfgSelfId = selfId;
                    if (!nickname.empty()) cfgNick = nickname;
                }
            }
            return;
        }
        // 带回执的 request：兑现 Promise
        {
            std::lock_guard<std::mutex> lock(reqMutex);
            std::map<std::string, PendingReq>::iterator it = pendingReqs.find(echo);
            if (it != pendingReqs.end()) {
                JQUTIL_NS::JQAsyncInfo info = it->second.info;
                pendingReqs.erase(it);
                info.postJSON(data.dump());
                return;
            }
        }
    }

    // ---------- 远程 PTY ----------
    std::string action = data.getString("action", "");
    std::string ptyAction = data.getString("pty_action", "");
    std::string typeField = data.getString("type", "");
    if (postType == "remote_pty" || StartsWith(action, "remote_pty_") ||
        StartsWith(ptyAction, "remote_pty_") || StartsWith(typeField, "remote_pty_")) {
        HandleRemotePty(data, nowMs);
        return;
    }

    // ---------- message_batch：先 ACK 再分发（服务端 RETRY_TIMEOUT=5s） ----------
    if (postType == "message_batch") {
        const chaty::Json* messages = data.get("messages");
        const chaty::Json* batchIdField = data.get("batch_id");
        std::string batchId;
        if (batchIdField) {
            if (batchIdField->isStr()) batchId = batchIdField->strVal;
            else if (batchIdField->isNum()) {
                char buf[32];
                snprintf(buf, sizeof(buf), "%lld", (long long)batchIdField->numVal);
                batchId = buf;
            }
        }
        size_t count = (messages && messages->isArr()) ? messages->arr.size() : 0;
        if (!batchId.empty() && authed.load()) {
            chaty::Json params = chaty::Json::ofObj();
            params.set("batch_id", chaty::Json::ofStr(batchId));
            params.set("count", chaty::Json::ofInt((long long)count));
            chaty::Json ack = chaty::Json::ofObj();
            ack.set("action", chaty::Json::ofStr("msg_ack"));
            ack.set("params", params);
            SendRawPacket(ack);
        }
        if (messages && messages->isArr()) {
            for (size_t i = 0; i < messages->arr.size(); i++) {
                const chaty::Json& item = messages->arr[i];
                if (!item.isObj()) continue;
                std::string itemPost = item.getString("post_type", "");
                if (itemPost == "message") {
                    PushJsEvent("message", item);
                } else if (itemPost == "notice" &&
                           item.getString("notice_type", "") == "message_recall") {
                    PushJsEvent("notice", item);
                }
            }
        }
        return;
    }

    // ---------- 普通 message / notice / relay ----------
    if (postType == "message") {
        PushJsEvent("message", data);
        return;
    }
    if (postType == "notice") {
        PushJsEvent("notice", data);
        return;
    }
    // 流量代理：原生拦截（relay_type 在顶层）。2MB 级菜单 JSON 若走 JS 处理器
    // （解析+切片+RC4）会卡 UI；这里直接 worker 线程 curl + 分片回传，JS 零感知。
    // 其余 relay 子类型照旧转发 JS。
    if (postType == "relay" && data.getString("relay_type", "") == "http_proxy") {
        const chaty::Json* proxyParams = data.get("params");
        HandleHttpProxy(proxyParams ? *proxyParams : chaty::Json::ofObj());
        return;
    }
    if (postType == "relay") {
        PushJsEvent("relay", data);
        return;
    }

    // ---------- 其它 echo 响应（e_friends / e_groups / set_profile_ / send_ 等） ----------
    if (!echo.empty()) {
        PushJsEvent("echo", data);
        return;
    }
}

// ============================================================
// 远程 PTY / SSH（engine 线程）
// ============================================================

void ChatyEngine::HandleRemotePty(const chaty::Json& data, int64_t nowMs) {
    // 安全门槛：仅允许已鉴权且连接存活的会话处理远程 PTY
    if (!authed.load() || !ws || ws->GetReadyState() != WSReadyState::OPEN) return;

    std::string subAction = data.getString("action", "");
    if (subAction.empty()) subAction = data.getString("pty_action", "");
    if (subAction.empty()) subAction = data.getString("type", "");

    if (subAction == "remote_pty_open" || subAction == "open") {
        const chaty::Json* params = data.get("params");
        int cols = 80, rows = 24;
        const chaty::Json* v;
        if ((v = data.get("cols")) && v->isNum()) cols = (int)v->numVal;
        else if (params && (v = params->get("cols")) && v->isNum()) cols = (int)v->numVal;
        if ((v = data.get("rows")) && v->isNum()) rows = (int)v->numVal;
        else if (params && (v = params->get("rows")) && v->isNum()) rows = (int)v->numVal;
        if (cols <= 0) cols = 80;
        if (rows <= 0) rows = 24;
        PtyOpen(cols, rows, data.getString("echo", ""));
        return;
    }

    if (subAction == "remote_pty_write" || subAction == "write" || subAction == "input") {
        std::string input;
        const chaty::Json* v = data.get("data");
        if (v && v->isStr()) input = v->strVal;
        else {
            const chaty::Json* params = data.get("params");
            if (params && (v = params->get("data")) && v->isStr()) input = v->strVal;
        }
        if (!input.empty()) PtyWrite(input);
        return;
    }

    if (subAction == "remote_pty_resize" || subAction == "resize") {
        const chaty::Json* params = data.get("params");
        int cols = 80, rows = 24;
        const chaty::Json* v;
        if ((v = data.get("cols")) && v->isNum()) cols = (int)v->numVal;
        else if (params && (v = params->get("cols")) && v->isNum()) cols = (int)v->numVal;
        if ((v = data.get("rows")) && v->isNum()) rows = (int)v->numVal;
        else if (params && (v = params->get("rows")) && v->isNum()) rows = (int)v->numVal;
        PtyResize(cols, rows);
        return;
    }

    if (subAction == "remote_pty_close" || subAction == "close") {
        PtyClose();
        return;
    }
}

void ChatyEngine::PtyOpen(int cols, int rows, const std::string& echo) {
    PtyClose();
    ptyCols = cols;
    ptyRows = rows;

    int master = posix_openpt(O_RDWR | O_NOCTTY);
    if (master < 0) return;
    if (grantpt(master) < 0 || unlockpt(master) < 0) {
        close(master);
        return;
    }
    char* slaveName = ptsname(master);
    if (!slaveName) {
        close(master);
        return;
    }

    pid_t pid = fork();
    if (pid < 0) {
        close(master);
        return;
    }
    if (pid == 0) {
        // 子进程：新会话 + 终端挂载 + 执行 bash
        setsid();
        int slave = open(slaveName, O_RDWR);
        if (slave < 0) _exit(1);
        ioctl(slave, TIOCSCTTY, 0);
        dup2(slave, 0);
        dup2(slave, 1);
        dup2(slave, 2);
        if (slave > 2) close(slave);
        close(master);
        execlp("bash", "bash", "--norc", (char*)nullptr);
        execlp("sh", "sh", (char*)nullptr);
        _exit(1);
    }

    ptyMaster = master;
    ptyPid = pid;
    ptyOpenedAt = NowMs();
    ptyLastPollAt = 0;
    ptyLastSentAt = 0;

    // 非阻塞读 + 初始窗口尺寸
    fcntl(master, F_SETFL, fcntl(master, F_GETFL) | O_NONBLOCK);
    struct winsize ws;
    memset(&ws, 0, sizeof(ws));
    ws.ws_col = (unsigned short)cols;
    ws.ws_row = (unsigned short)rows;
    ioctl(master, TIOCSWINSZ, &ws);

    // 回复 open ack
    chaty::Json pkt = chaty::Json::ofObj();
    pkt.set("post_type", chaty::Json::ofStr("remote_pty"));
    pkt.set("action", chaty::Json::ofStr("remote_pty_ack"));
    pkt.set("status", chaty::Json::ofStr("ok"));
    pkt.set("echo", chaty::Json::ofStr(echo));
    SendRawPacket(pkt);
}

void ChatyEngine::PtyWrite(const std::string& data) {
    if (ptyMaster < 0) return;
    size_t sent = 0;
    while (sent < data.size()) {
        ssize_t n = write(ptyMaster, data.data() + sent, data.size() - sent);
        if (n <= 0) {
            if (n < 0 && errno == EINTR) continue;
            break;
        }
        sent += (size_t)n;
    }
}

void ChatyEngine::PtyResize(int cols, int rows) {
    if (ptyMaster < 0) return;
    if (cols <= 0) cols = 80;
    if (rows <= 0) rows = 24;
    ptyCols = cols;
    ptyRows = rows;
    struct winsize ws;
    memset(&ws, 0, sizeof(ws));
    ws.ws_col = (unsigned short)cols;
    ws.ws_row = (unsigned short)rows;
    ioctl(ptyMaster, TIOCSWINSZ, &ws);
}

void ChatyEngine::PtyClose() {
    if (ptyMaster >= 0) {
        close(ptyMaster);
        ptyMaster = -1;
    }
    if (ptyPid > 0) {
        kill(ptyPid, SIGHUP);
        kill(ptyPid, SIGKILL);
        int status = 0;
        waitpid(ptyPid, &status, 0);
        ptyPid = -1;
    }
}

void ChatyEngine::PtySendData(const std::string& data) {
    chaty::Json pkt = chaty::Json::ofObj();
    pkt.set("post_type", chaty::Json::ofStr("remote_pty"));
    pkt.set("action", chaty::Json::ofStr("remote_pty_data"));
    pkt.set("data", chaty::Json::ofStr(data));
    SendRawPacket(pkt);
}

void ChatyEngine::PtyTick(int64_t nowMs) {
    if (ptyMaster < 0) return;

    // 子进程退出检测
    if (ptyPid > 0) {
        int status = 0;
        pid_t r = waitpid(ptyPid, &status, WNOHANG);
        if (r == ptyPid || (r < 0 && errno == ECHILD)) {
            ptyPid = -1;
            PtyClose();
            return;
        }
    }

    // 安全超时：open 后 5 分钟未收到 close 自动关闭
    if (nowMs - ptyOpenedAt > kPtyGuardTimeoutMs) {
        PtyClose();
        return;
    }

    // 300ms 轮询间隔
    if (ptyLastPollAt > 0 && nowMs - ptyLastPollAt < kPtyPollIntervalMs) return;
    ptyLastPollAt = nowMs;

    // 100ms 发送限流
    if (ptyLastSentAt > 0 && nowMs - ptyLastSentAt < kPtySendRateLimitMs) return;

    std::string output;
    char buf[4096];
    size_t total = 0;
    while (total < kPtyMaxReadPerPoll) {
        ssize_t n = read(ptyMaster, buf, sizeof(buf));
        if (n > 0) {
            output.append(buf, (size_t)n);
            total += (size_t)n;
            continue;
        }
        break;  // EAGAIN / EOF
    }
    if (!output.empty()) {
        ptyLastSentAt = nowMs;
        PtySendData(output);
    }
}

// ============================================================
// 流量代理 http_proxy（engine 线程分发 + worker 线程执行）
// ============================================================

void ChatyEngine::HandleHttpProxy(const chaty::Json& params) {
    // 语义逐条对齐 chaty.js _handleChatyBgHttpProxy：未鉴权静默丢弃
    if (!authed.load()) return;
    if (!params.isObj()) return;

    std::string jobId = params.getString("job_id", "");
    if (jobId.empty()) return;  // 无法回指的包，丢弃

    auto replyErr = [&](const std::string& err) {
        chaty::Json p = chaty::Json::ofObj();
        p.set("job_id", chaty::Json::ofStr(jobId));
        p.set("error", chaty::Json::ofStr(err));
        chaty::Json pkt = chaty::Json::ofObj();
        pkt.set("action", chaty::Json::ofStr("http_proxy_result"));
        pkt.set("params", p);
        SendRawPacket(pkt);  // 本函数只在 engine 线程被调，直发安全
    };

    std::string url = params.getString("url", "");
    std::string method = params.getString("method", "GET");
    std::transform(method.begin(), method.end(), method.begin(), ::toupper);
    if (!StartsWith(url, "http://") && !StartsWith(url, "https://")) {
        replyErr("bad url");
        return;
    }
    if (method != "GET" && method != "POST") {
        replyErr("bad method");
        return;
    }

    ProxyJobSpec spec;
    spec.jobId = jobId;
    spec.url = url;
    spec.method = method;
    spec.timeoutSec = (long)params.getNumber("timeout", (double)kProxyMaxTimeoutSec);
    if (spec.timeoutSec < 1) spec.timeoutSec = 1;
    if (spec.timeoutSec > kProxyMaxTimeoutSec) spec.timeoutSec = kProxyMaxTimeoutSec;
    const chaty::Json* bodyField = params.get("body");
    if (bodyField && bodyField->isStr()) spec.body = bodyField->strVal;
    const chaty::Json* headersField = params.get("headers");
    if (headersField && headersField->isObj()) {
        for (size_t i = 0; i < headersField->obj.size(); i++) {
            if (headersField->obj[i].second.isStr()) {
                spec.headers.push_back(std::make_pair(headersField->obj[i].first,
                                                      headersField->obj[i].second.strVal));
            }
        }
    }

    {
        std::lock_guard<std::mutex> lock(proxyCountMutex);
        if (proxyRunning >= kProxyMaxConcurrency) {
            replyErr("busy");
            return;
        }
        proxyRunning++;
    }

    // curl_global_init 非线程安全且全工程此前无人调用（惰性 init 有并发风险），首次 spawn 前补上
    std::call_once(curlInitOnce, []() { curl_global_init(CURL_GLOBAL_ALL); });

    auto abort = std::make_shared<std::atomic<bool>>(false);
    std::unique_ptr<ProxyJob> job(new ProxyJob());
    job->abort = abort;
    ProxyJob* jobRaw = job.get();
    {
        std::lock_guard<std::mutex> lock(proxyJobsMutex);
        proxyJobs.push_back(std::move(job));
        // 先入册再起线程：vector 只由 engine 线程结构性地改动，worker 只写 done/abort
        proxyJobs.back()->th = std::thread([this, spec, abort, jobRaw]() {
            RunProxyJob(spec, abort, jobRaw);
        });
    }
}

void ChatyEngine::RunProxyJob(ProxyJobSpec spec, std::shared_ptr<std::atomic<bool>> abort,
                              ProxyJob* job) {
    // 代理拉取（最多 2MB 多轮拷贝+RC4+base64）降优先级：不与音频/渲染抢 CPU
    ::setpriority(PRIO_PROCESS, 0, 5);
    std::string body;
    long status = 0;
    std::string err;
    bool ok = ExecProxyCurl(spec, abort.get(), body, status, err);

    auto sendResult = [&](const chaty::Json& resultParams) {
        chaty::Json pkt = chaty::Json::ofObj();
        pkt.set("action", chaty::Json::ofStr("http_proxy_result"));
        pkt.set("params", resultParams);
        Send(pkt);  // 线程安全投递（crossThreadSends），绝不直接碰 ws
    };

    if (ok) {
        // 先净化再切片：二进制/坏编码响应里的非法 UTF-8 会污染 WS text 帧，
        // 服务器 websockets 校验失败直接断掉 chaty 长连接
        std::vector<std::string> chunks = SliceProxyChunks(SanitizeUtf8(body));
        for (size_t i = 0; i < chunks.size(); i++) {
            if (abort->load()) break;  // 断线后不再灌死分片（服务器按过期 job 丢弃）
            chaty::Json p = chaty::Json::ofObj();
            p.set("job_id", chaty::Json::ofStr(spec.jobId));
            p.set("status", chaty::Json::ofInt((long long)status));
            p.set("chunk", chaty::Json::ofStr(chunks[i]));
            p.set("index", chaty::Json::ofInt((long long)i));
            p.set("total", chaty::Json::ofInt((long long)chunks.size()));
            sendResult(p);
        }
    } else if (!abort->load()) {
        chaty::Json p = chaty::Json::ofObj();
        p.set("job_id", chaty::Json::ofStr(spec.jobId));
        p.set("error", chaty::Json::ofStr(err));
        sendResult(p);
    }

    // 收尾：并发槽立即释放（若等回收方减，断线窗口里只增不减 → 重连后永久 busy）
    {
        std::lock_guard<std::mutex> lock(proxyCountMutex);
        proxyRunning--;
        proxyJobsDone++;
        if (!ok && err != "aborted" && err.size() > 0) lastProxyError = err;
    }
    job->done.store(true);  // 最后一步：ReapProxyJobs 据此摘出 join
}

bool ChatyEngine::ExecProxyCurl(const ProxyJobSpec& spec, std::atomic<bool>* abort,
                                std::string& bodyOut, long& statusOut, std::string& errOut) {
    CURL* curl = curl_easy_init();
    if (!curl) {
        errOut = "fetch failed: curl init";
        return false;
    }

    bodyOut.clear();
    ProxyCurlCtx ctx;
    ctx.body = &bodyOut;
    ctx.abort = abort;

    struct curl_slist* headerList = nullptr;
    // Content-Length/Transfer-Encoding 大小写不敏感跳过：服务器原样透传的头带旧值
    // 会与 curl 自算的长度冲突；Host 等其余头忠实转发（JS 版 Fetch 同样全量透传）
    for (size_t i = 0; i < spec.headers.size(); i++) {
        std::string lower = spec.headers[i].first;
        std::transform(lower.begin(), lower.end(), lower.begin(), ::tolower);
        if (lower == "content-length" || lower == "transfer-encoding") continue;
        headerList = curl_slist_append(headerList,
                                       (spec.headers[i].first + ": " + spec.headers[i].second).c_str());
    }

    curl_easy_setopt(curl, CURLOPT_URL, spec.url.c_str());
    curl_easy_setopt(curl, CURLOPT_NOSIGNAL, 1L);   // worker 线程必需
    curl_easy_setopt(curl, CURLOPT_NOPROGRESS, 0L); // 打开进度回调，abort 才能中断 DNS/TCP/TLS 阶段
    curl_easy_setopt(curl, CURLOPT_XFERINFODATA, abort);
    curl_easy_setopt(curl, CURLOPT_XFERINFOFUNCTION, ProxyXferInfoCb);
    curl_easy_setopt(curl, CURLOPT_TIMEOUT_MS, (long)spec.timeoutSec * 1000);
    curl_easy_setopt(curl, CURLOPT_CONNECTTIMEOUT, kProxyConnectTimeoutSec);
    curl_easy_setopt(curl, CURLOPT_FOLLOWLOCATION, 1L);
    // 与 chaty.js JS 处理器一致：老固件 CA 库普遍缺/旧，默认校验会让全部 https 任务
    // 死在证书验证（CURLE_SSL_CACERT，握手后 ~1s 失败）。WS 连接同款不校验。
    curl_easy_setopt(curl, CURLOPT_SSL_VERIFYPEER, 0L);
    curl_easy_setopt(curl, CURLOPT_SSL_VERIFYHOST, 0L);
    curl_easy_setopt(curl, CURLOPT_WRITEFUNCTION, ProxyWriteCb);
    curl_easy_setopt(curl, CURLOPT_WRITEDATA, &ctx);
    if (spec.method == "POST") {
        curl_easy_setopt(curl, CURLOPT_POST, 1L);
        // curl 契约：POSTFIELDSIZE 必须先于 COPYPOSTFIELDS 设置——copy 按当下 size 记录
        // 发送语义，后设会导致请求体阶段挂死直到总超时（libcurl 8.5 实测复现）
        curl_easy_setopt(curl, CURLOPT_POSTFIELDSIZE, (long)spec.body.size());
        // COPY + 显式长度：二进制安全（不走 strlen）
        curl_easy_setopt(curl, CURLOPT_COPYPOSTFIELDS, spec.body.c_str());
    } else {
        curl_easy_setopt(curl, CURLOPT_HTTPGET, 1L);
    }
    if (headerList) curl_easy_setopt(curl, CURLOPT_HTTPHEADER, headerList);
    // 不设 ACCEPT_ENCODING/USERAGENT：headers 里服务器侧已 setdefault 移动端 UA，
    // 凭空加头会改变签名请求的指纹（JS 版 Fetch 也不设）

    CURLcode res = curl_easy_perform(curl);
    bool ok = false;
    if (res == CURLE_OK) {
        curl_easy_getinfo(curl, CURLINFO_RESPONSE_CODE, &statusOut);
        ok = true;
    } else if (res == CURLE_WRITE_ERROR) {
        errOut = "response too large";  // 2MB 写中断映射（与 chaty.js 一致）
    } else if (res == CURLE_ABORTED_BY_CALLBACK) {
        errOut = "aborted";
    } else if (res == CURLE_SSL_CACERT || res == CURLE_PEER_FAILED_VERIFICATION) {
        // 固件缺 CA bundle 与真实证书问题都归到这里，单独标注便于排查
        errOut = std::string("fetch failed: ssl ca cert (") + curl_easy_strerror(res) + ")";
    } else {
        errOut = std::string("fetch failed: ") + curl_easy_strerror(res);
    }
    if (headerList) curl_slist_free_all(headerList);
    curl_easy_cleanup(curl);
    if (!ok && errOut.size() > kProxyErrTextMax) errOut.resize(kProxyErrTextMax);
    return ok;
}

void ChatyEngine::ReapProxyJobs() {
    std::vector<std::unique_ptr<ProxyJob>> finished;
    {
        std::lock_guard<std::mutex> lock(proxyJobsMutex);
        for (std::vector<std::unique_ptr<ProxyJob>>::iterator it = proxyJobs.begin();
             it != proxyJobs.end();) {
            if ((*it)->done.load()) {
                finished.push_back(std::move(*it));
                it = proxyJobs.erase(it);
            } else {
                ++it;
            }
        }
    }
    // 锁外 join：worker 收尾若还要拿 proxyCountMutex，持锁 join 会自死锁
    for (size_t i = 0; i < finished.size(); i++) {
        if (finished[i]->th.joinable()) finished[i]->th.join();
    }
}

void ChatyEngine::AbortProxyJobs() {
    std::lock_guard<std::mutex> lock(proxyJobsMutex);
    for (size_t i = 0; i < proxyJobs.size(); i++) {
        proxyJobs[i]->abort->store(true);
    }
}

void ChatyEngine::JoinProxyJobs() {
    std::vector<std::unique_ptr<ProxyJob>> jobs;
    {
        std::lock_guard<std::mutex> lock(proxyJobsMutex);
        jobs.swap(proxyJobs);
    }
    for (size_t i = 0; i < jobs.size(); i++) {
        jobs[i]->abort->store(true);  // 先中断（xferinfo 生效后 join 很快返回）
        if (jobs[i]->th.joinable()) jobs[i]->th.join();
    }
}

// ============================================================
// request 超时 / 断连兜底（engine 线程）
// ============================================================

void ChatyEngine::CheckRequestTimeouts(int64_t nowMs) {
    std::vector<JQUTIL_NS::JQAsyncInfo> expired;
    {
        std::lock_guard<std::mutex> lock(reqMutex);
        for (std::map<std::string, PendingReq>::iterator it = pendingReqs.begin();
             it != pendingReqs.end();) {
            if (nowMs > it->second.deadline) {
                expired.push_back(it->second.info);
                pendingReqs.erase(it++);
            } else {
                ++it;
            }
        }
    }
    for (size_t i = 0; i < expired.size(); i++) {
        expired[i].postError("request timeout");
    }
}

void ChatyEngine::ResolveAllRequests(const char* errMsg) {
    std::vector<JQUTIL_NS::JQAsyncInfo> all;
    {
        std::lock_guard<std::mutex> lock(reqMutex);
        for (std::map<std::string, PendingReq>::iterator it = pendingReqs.begin();
             it != pendingReqs.end(); ++it) {
            all.push_back(it->second.info);
        }
        pendingReqs.clear();
    }
    for (size_t i = 0; i < all.size(); i++) {
        all[i].postError(errMsg ? errMsg : "socket closed");
    }
}

// ============================================================
// JS 事件投递（参考 Fetch 的 postJSThread 主动上报模式）
// ============================================================

void ChatyEngine::PushJsEvent(const std::string& type, const chaty::Json& data) {
    {
        std::lock_guard<std::mutex> lock(jsEventsMutex);
        JsEvent evt;
        evt.type = type;
        evt.json = data.dump();
        jsEvents.push_back(evt);
    }
    ScheduleJsDispatch();
}

void ChatyEngine::PushStateEvent() {
    chaty::Json st = chaty::Json::ofObj();
    st.set("enabled", chaty::Json::ofBool(enabled.load()));
    st.set("connecting", chaty::Json::ofBool(connecting.load()));
    st.set("connected", chaty::Json::ofBool(connected.load()));
    st.set("authed", chaty::Json::ofBool(authed.load()));
    PushJsEvent("state", st);
}

void ChatyEngine::ScheduleJsDispatch() {
    {
        std::lock_guard<std::mutex> lock(callbackMutex);
        if (!callbackCtx || JS_IsUndefined(callbackFunc)) return;
    }
    if (jsDispatchScheduled.exchange(true)) return;

    JQuick::sp<JQUTIL_NS::JQTemplateEnv> env = GetEnv();
    if (env == NULL) {
        jsDispatchScheduled.store(false);
        return;
    }
    env->postJSThread([this]() {
        // 先查静态 released 标志：引擎可能在本闭包排队期间被 ForceRelease 删除
        if (s_released.load()) return;
        jsDispatchScheduled.store(false);
        DispatchJsEvents();
    });
}

void ChatyEngine::DispatchJsEvents() {
    std::vector<JsEvent> events;
    {
        std::lock_guard<std::mutex> lock(jsEventsMutex);
        if (jsEvents.empty()) return;
        events.swap(jsEvents);
    }

    JSContext* ctx = nullptr;
    JSValue func = JS_UNDEFINED;
    {
        std::lock_guard<std::mutex> lock(callbackMutex);
        ctx = callbackCtx;
        if (!ctx || JS_IsUndefined(callbackFunc)) return;
        func = JS_DupValue(ctx, callbackFunc);
    }

    JSValue arr = JS_NewArray(ctx);
    for (size_t i = 0; i < events.size(); i++) {
        JSValue evt = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, evt, "type", JS_NewString(ctx, events[i].type.c_str()));
        JSValue data = JS_ParseJSON(ctx, events[i].json.c_str(), events[i].json.size(), "<chaty>");
        if (JS_IsException(data)) data = JS_NULL;
        JS_SetPropertyStr(ctx, evt, "data", data);
        JS_SetPropertyUint32(ctx, arr, (uint32_t)i, evt);
    }
    JSValue ret = JS_Call(ctx, func, JS_UNDEFINED, 1, &arr);
    JS_FreeValue(ctx, ret);
    JS_FreeValue(ctx, arr);
    JS_FreeValue(ctx, func);
}

// ============================================================
// ChatyBridge — JS 桥接层（全部转发到 ChatyEngine 单例）
// ============================================================

namespace {
std::mutex g_chatyBridgeRegistryMutex;
std::unordered_set<ChatyBridge*> g_chatyBridgeRegistry;

// Bson -> chaty::Json（request 的 payload 参数转换）
void JsonFromBson(const JQUTIL_NS::Bson& b, chaty::Json& out) {
    if (b.is_null()) { out = chaty::Json::null(); return; }
    if (b.is_bool()) { out = chaty::Json::ofBool(b.bool_value()); return; }
    if (b.is_number()) { out = chaty::Json::ofNum(b.number_value()); return; }
    if (b.is_string()) { out = chaty::Json::ofStr(b.string_value()); return; }
    if (b.is_array()) {
        out = chaty::Json::ofArr();
        const JQUTIL_NS::Bson::array& items = b.array_items();
        for (size_t i = 0; i < items.size(); i++) {
            chaty::Json sub;
            JsonFromBson(items[i], sub);
            out.push(sub);
        }
        return;
    }
    if (b.is_object()) {
        out = chaty::Json::ofObj();
        const JQUTIL_NS::Bson::object& items = b.object_items();
        for (JQUTIL_NS::Bson::object::const_iterator it = items.begin();
             it != items.end(); ++it) {
            chaty::Json sub;
            JsonFromBson(it->second, sub);
            out.set(it->first, sub);
        }
        return;
    }
    out = chaty::Json::null();
}
} // namespace

ChatyBridge::ChatyBridge() {
    std::lock_guard<std::mutex> lock(g_chatyBridgeRegistryMutex);
    g_chatyBridgeRegistry.insert(this);
}

ChatyBridge::~ChatyBridge() {
    std::lock_guard<std::mutex> lock(g_chatyBridgeRegistryMutex);
    g_chatyBridgeRegistry.erase(this);
}

void ChatyBridge::ForceReleaseAll() {
    // App 销毁：停引擎、释放回调句柄（JS 线程触发，安全）
    ChatyEngine::ForceRelease();
}

void ChatyBridge::start(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    chaty::Json options;
    if (info.Length() >= 1) {
        JsonFromJSValue(ctx, info[0], options);
    }
    bool ok = ChatyEngine::Instance()->Start(options);
    info.GetReturnValue().Set(ok);
}

void ChatyBridge::stop(JQUTIL_NS::JQFunctionInfo& info) {
    ChatyEngine::Instance()->Stop();
    info.GetReturnValue().Set(true);
}

void ChatyBridge::updateConfig(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    chaty::Json options;
    if (info.Length() >= 1) {
        JsonFromJSValue(ctx, info[0], options);
    }
    bool ok = ChatyEngine::Instance()->UpdateConfig(options);
    info.GetReturnValue().Set(ok);
}

void ChatyBridge::forceReconnect(JQUTIL_NS::JQFunctionInfo& info) {
    ChatyEngine::Instance()->ForceReconnect();
    info.GetReturnValue().Set(true);
}

void ChatyBridge::send(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    chaty::Json payload;
    if (info.Length() < 1 || !JsonFromJSValue(ctx, info[0], payload) || !payload.isObj()) {
        info.GetReturnValue().Set(false);
        return;
    }
    bool ok = ChatyEngine::Instance()->Send(payload);
    info.GetReturnValue().Set(ok);
}

void ChatyBridge::request(JQUTIL_NS::JQAsyncInfo& info) {
    if (info.Length() < 1 || !info[0].is_object()) {
        info.postError("request: payload object required");
        return;
    }
    int timeoutMs = 15000;
    if (info.Length() >= 2 && info[1].is_number()) {
        timeoutMs = (int)info[1].number_value();
        if (timeoutMs <= 0) timeoutMs = 15000;
    }
    chaty::Json payload;
    JsonFromBson(info[0], payload);
    if (!payload.isObj()) {
        info.postError("request: invalid payload");
        return;
    }
    if (!ChatyEngine::Instance()->SendRequest(payload, timeoutMs, info)) {
        info.postError("request: engine not started");
    }
}

void ChatyBridge::updateActivityStatus(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string status;
    if (info.Length() >= 1) {
        size_t len = 0;
        const char* s = JS_ToCStringLen(ctx, &len, info[0]);
        if (s) {
            status.assign(s, len);
            JS_FreeCString(ctx, s);
        }
    }
    ChatyEngine::Instance()->UpdateActivityStatus(status);
    info.GetReturnValue().Set(true);
}

void ChatyBridge::setEventCallback(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() >= 1 && JS_IsFunction(ctx, info[0])) {
        ChatyEngine::Instance()->SetEventCallback(ctx, JS_DupValue(ctx, info[0]));
    } else {
        ChatyEngine::Instance()->SetEventCallback(ctx, JS_UNDEFINED);
    }
    info.GetReturnValue().Set(true);
}

void ChatyBridge::getState(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    chaty::Json st = ChatyEngine::Instance()->GetState();
    info.GetReturnValue().Set(JsonToJSValue(ctx, st));
}

void ChatyBridge::sendHeartbeatNow(JQUTIL_NS::JQFunctionInfo& info) {
    ChatyEngine::Instance()->SendHeartbeatNow();
    info.GetReturnValue().Set(true);
}

JSValue ChatyBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    ChatyEngine::SetEnv(env);

    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "Chaty");

    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new ChatyBridge();
    });

    tpl->SetProtoMethod("start", &ChatyBridge::start);
    tpl->SetProtoMethod("stop", &ChatyBridge::stop);
    tpl->SetProtoMethod("updateConfig", &ChatyBridge::updateConfig);
    tpl->SetProtoMethod("forceReconnect", &ChatyBridge::forceReconnect);
    tpl->SetProtoMethod("send", &ChatyBridge::send);
    tpl->SetProtoMethodPromise("request", &ChatyBridge::request);
    tpl->SetProtoMethod("updateActivityStatus", &ChatyBridge::updateActivityStatus);
    tpl->SetProtoMethod("setEventCallback", &ChatyBridge::setEventCallback);
    tpl->SetProtoMethod("getState", &ChatyBridge::getState);
    tpl->SetProtoMethod("sendHeartbeatNow", &ChatyBridge::sendHeartbeatNow);

    return tpl->CallConstructor();
}
