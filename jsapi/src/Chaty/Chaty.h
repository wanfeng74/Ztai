#ifndef CHATY_H
#define CHATY_H

#include "jqutil_v2/jqutil.h"
#include "Fetch/Fetch.hpp"
#include "ChatyJson.h"

#include <string>
#include <vector>
#include <map>
#include <mutex>
#include <atomic>
#include <thread>
#include <condition_variable>
#include <unordered_map>
#include <chrono>
#include <functional>
#include <cstdint>
#include <sys/types.h>

// ============================================================
// Chaty 原生引擎：
//   连接 / 重连 / 鉴权(auth + auth_password) / RC4 加密 transport
//   / 心跳（设备信息+电池）/ 健康检查 / message_batch ACK
//   / echo 请求响应(Promise) / 远程 SSH(PTY)
//   全部在 native 线程完成，JS 侧只接收事件回调做页面展示。
//
// 复用 Fetch 模块的 WebSocketSession 做底层传输：
//   引擎线程自己 DrainEvents，不注册 JS 回调，事件不经过 JS 轮询。
// ============================================================

class ChatyEngine {
public:
    static ChatyEngine* Instance();

    // ---------- JS 线程调用 ----------
    // options: {url, token, mac, nickname, clientPassword, lastSeq, verifySSL}
    bool Start(const chaty::Json& options);
    void Stop();
    // 运行时更新配置（url/token 变化时自动强制重连）
    bool UpdateConfig(const chaty::Json& options);
    void ForceReconnect();
    // 加密发送（未鉴权时自动排队，鉴权成功后 flush）
    bool Send(const chaty::Json& payload);
    // 带回执的请求：自动生成 echo 前缀并注册 waiter，响应到达后兑现 Promise
    bool SendRequest(const chaty::Json& payload, int timeoutMs,
                     const JQUTIL_NS::JQAsyncInfo& asyncInfo);
    void UpdateActivityStatus(const std::string& status);
    void SetEventCallback(JSContext* ctx, JSValue func);
    void SendHeartbeatNow();
    chaty::Json GetState();
    void WakeEngine();

    // App 销毁时释放（bridge.cpp 生命周期回调）
    static void ForceRelease();

    // 供 bridge 注入 JS 线程环境
    static void SetEnv(JQUTIL_NS::JQTemplateEnv* env);
    static JQuick::sp<JQUTIL_NS::JQTemplateEnv> GetEnv();

private:
    ChatyEngine();
    ~ChatyEngine();

    // ---------- engine 线程 ----------
    void EngineLoop();
    void Tick(int64_t nowMs);
    void TryConnect(int64_t nowMs);
    void ProcessWsEvents(int64_t nowMs);
    void HandleInbound(const chaty::Json& data, int64_t nowMs);
    void HandleRemotePty(const chaty::Json& data, int64_t nowMs);
    void SendAuth(int64_t nowMs);
    void SendHeartbeat(int64_t nowMs);
    void SendInitialSync(int64_t nowMs);
    void ScheduleReconnect(int64_t nowMs);
    void HandleDisconnect(int64_t nowMs, const char* reason, uint16_t closeCode = 0);
    void FlushPendingSends();
    void PushStateEvent();
    void CheckRequestTimeouts(int64_t nowMs);
    void ResolveAllRequests(const char* errMsg);

    // ---------- 加密 transport（RC4 + FNV1a tag + Base64） ----------
    std::string EncryptPayload(const chaty::Json& payload);
    bool DecryptInbound(const std::string& raw, chaty::Json& out);
    std::string GetCipherPassword();

    // ---------- 远程 PTY ----------
    void PtyOpen(int cols, int rows, const std::string& echo);
    void PtyWrite(const std::string& data);
    void PtyResize(int cols, int rows);
    void PtyClose();
    void PtyTick(int64_t nowMs);
    void PtySendData(const std::string& data);
    void SendRawPacket(const chaty::Json& payload);   // 加密直发（engine 线程）
    void SendPlainPacket(const chaty::Json& payload); // 明文直发（auth 用）

    // ---------- 电池（直接读 sysfs，避免 fork shell） ----------
    void ReadBattery(int& level, std::string& status);

    // ---------- JS 事件投递 ----------
    void PushJsEvent(const std::string& type, const chaty::Json& data);
    void ScheduleJsDispatch();
    void DispatchJsEvents();

    // ---------- 配置（JS 线程写 / engine 线程读，mutex 保护） ----------
    std::mutex cfgMutex;
    std::string cfgUrl;
    std::string cfgToken;
    std::string cfgMac;
    std::string cfgNick;
    std::string cfgClientPassword;
    std::string cfgSelfId;
    long long cfgLastSeq = 0;
    // 协议版本握手：auth 携带 protocol_version/client_version/build_code，
    // 服务端据此识别客户端代际（0/缺省=旧版）。JS 侧 Start/UpdateConfig 注入。
    long long cfgProtocolVersion = 1;
    std::string cfgClientVersion;
    std::string cfgBuildCode;
    bool cfgVerifySSL = false;
    bool cfgPlainTransport = false;  // cookie 登录(ck-)时后续消息走明文
    std::string activityStatus;

    // ---------- 连接状态（engine 线程独占，除 atomic 外） ----------
    std::atomic<bool> enabled{false};
    std::atomic<bool> connecting{false};
    std::atomic<bool> connected{false};
    std::atomic<bool> authed{false};
    std::atomic<bool> manualStop{false};

    WebSocketSession* ws = nullptr;
    uint32_t wsSessionId = 0;
    int64_t lastAttemptAt = 0;
    int64_t sessionStartAt = 0;
    int64_t lastSessionDuration = 0;
    int64_t authSentAt = 0;
    int64_t lastInboundAt = 0;
    int64_t lastHeartbeatAt = 0;
    int64_t nextReconnectAt = 0;
    int64_t initialSyncAt = 0;
    int64_t initialSyncStep = 0;   // 0=未发 1=login已发 2=friends已发 3=groups已发(完成)
    int64_t healthCheckSentAt = 0;
    int reconnectAttempt = 0;
    int healthFailCount = 0;
    // 被服务器 1012「replaced by new connection」顶替的连续次数：
    // 同 MAC 双会话（前台 JS WS + native 引擎）是设计内场景，被踢后立刻
    // 重连会反手踢掉对方形成互踢循环，ScheduleReconnect 按此计数拉长退避。
    // 会话存活 ≥60s（稳定阈值）证明共存成功时清零。
    int replacedKickCount = 0;
    bool authSent = false;
    bool healthChecking = false;
    std::string authEcho;        // 本次会话 auth 的 echo
    std::string passwordEcho;    // 本次会话 auth_password 的 echo

    // ---------- PTY（engine 线程独占） ----------
    int ptyMaster = -1;
    pid_t ptyPid = -1;
    int ptyCols = 80;
    int ptyRows = 24;
    int64_t ptyOpenedAt = 0;
    int64_t ptyLastPollAt = 0;
    int64_t ptyLastSentAt = 0;

    // ---------- 流量代理 http_proxy（worker 线程执行 curl，结果经 Send() 回传） ----------
    // 服务器下发 {post_type:"relay", relay_type:"http_proxy", params:{job_id,url,method,headers,body,timeout}}，
    // 原生拦截执行（弱 JS 引擎处理 2MB 级响应会卡 UI），JS 层零感知。
    // 线程规则：abort 任意线程可置（幂等非阻塞）；join 只允许 engine 线程收尾
    // （EngineLoop 退出后 + ~ChatyEngine 兜底），HandleDisconnect/Stop 绝不 join——
    // 它们会被 JS 线程与 engine 线程并发调到，双 join 同一 std::thread 是 UB。
    struct ProxyJob {
        std::thread th;
        std::shared_ptr<std::atomic<bool>> abort;  // worker 与回收方共享
        std::atomic<bool> done{false};             // worker 最后置位，回收方据此 join
    };
    struct ProxyJobSpec {
        std::string jobId;
        std::string url;
        std::string method;
        std::string body;
        std::vector<std::pair<std::string, std::string>> headers;
        long timeoutSec = 40;
    };
    void HandleHttpProxy(const chaty::Json& params);
    void RunProxyJob(ProxyJobSpec spec, std::shared_ptr<std::atomic<bool>> abort, ProxyJob* job);
    bool ExecProxyCurl(const ProxyJobSpec& spec, std::atomic<bool>* abort,
                       std::string& bodyOut, long& statusOut, std::string& errOut);
    void ReapProxyJobs();   // Tick 顶部回收已 done 的线程（锁内摘出、锁外 join）
    void AbortProxyJobs();  // 断线/停机时置 abort（非阻塞）
    void JoinProxyJobs();   // engine 线程收尾：abort 全部 + join 全部
    std::mutex proxyJobsMutex;
    std::vector<std::unique_ptr<ProxyJob>> proxyJobs;
    std::mutex proxyCountMutex;
    int proxyRunning = 0;              // 并发上限 2，worker 收尾自行递减（防断线窗口漏减）
    uint64_t proxyJobsDone = 0;        // 累计完成数（GetState 可观测）
    std::string lastProxyError;        // 最近一次错误（截断 100，GetState 可观测）
    std::once_flag curlInitOnce;       // worker 线程首次 spawn 前 curl_global_init

    // ---------- engine 线程 ----------
    std::thread engineThread;
    std::atomic<bool> engineRunning{false};
    // JS 线程的强制重连请求（ForceReconnect / Start 配置变更）：
    // 断连要 delete ws，而 engine 线程的 Tick 正在无锁使用 ws——JS 线程
    // 直接 HandleDisconnect 就是 UAF。置标志 + WakeEngine，engine 线程
    // 在 Tick 顶部消费，保证 ws 只在 engine 线程上销毁。
    std::atomic<bool> pendingForceReconnect{false};
    std::mutex wakeMutex;
    std::condition_variable wakeCv;
    // 唤醒粘滞标志：notify 到达时 engine 可能正在 Tick（不在 wait 上），
    // 无谓词的 wait_for 会永久丢掉该通知（随机延迟≤1个tick）。wakePending 保证不丢。
    bool wakePending = false;

    // ---------- 待发送队列（engine 线程独占，鉴权前排队） ----------
    std::vector<std::string> pendingSends;
    // ---------- JS 线程投递的发送（mutex 保护，engine tick 消费） ----------
    std::mutex crossMutex;
    std::vector<std::string> crossThreadSends;

    // ---------- JS 事件队列 ----------
    struct JsEvent {
        std::string type;      // state/login/message/notice/relay/echo
        std::string json;      // 附带对象（原始 JSON 文本）
    };
    std::mutex jsEventsMutex;
    std::vector<JsEvent> jsEvents;
    std::atomic<bool> jsDispatchScheduled{false};

    // ---------- JS 回调 ----------
    std::mutex callbackMutex;
    JSContext* callbackCtx = nullptr;
    JSValue callbackFunc = JS_UNDEFINED;

    // ---------- request waiters（JS 线程注册 / engine 线程兑现） ----------
    struct PendingReq {
        std::string echo;
        JQUTIL_NS::JQAsyncInfo info;
        int64_t deadline = 0;
    };
    std::mutex reqMutex;
    std::map<std::string, PendingReq> pendingReqs;

    // ---------- request echo 计数 ----------
    std::atomic<uint64_t> reqCounter{0};

    static std::mutex s_instanceMutex;
    static ChatyEngine* s_instance;
    static JQuick::sp<JQUTIL_NS::JQTemplateEnv> s_env;
    static std::mutex s_envMutex;
    static std::atomic<bool> s_released;
};

// ============================================================
// JS 桥接层
// ============================================================
class ChatyBridge : public JQUTIL_NS::JQBaseObject {
public:
    ChatyBridge();
    ~ChatyBridge() override;

    void start(JQUTIL_NS::JQFunctionInfo& info);
    void stop(JQUTIL_NS::JQFunctionInfo& info);
    void updateConfig(JQUTIL_NS::JQFunctionInfo& info);
    void forceReconnect(JQUTIL_NS::JQFunctionInfo& info);
    void send(JQUTIL_NS::JQFunctionInfo& info);
    void request(JQUTIL_NS::JQAsyncInfo& info);          // Promise
    void updateActivityStatus(JQUTIL_NS::JQFunctionInfo& info);
    void setEventCallback(JQUTIL_NS::JQFunctionInfo& info);
    void getState(JQUTIL_NS::JQFunctionInfo& info);
    void sendHeartbeatNow(JQUTIL_NS::JQFunctionInfo& info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
    static void ForceReleaseAll();
};

// JSValue <-> chaty::Json 转换（quickjs API）
namespace chaty {
    bool JsonFromJSValue(JSContext* ctx, JSValueConst val, Json& out);
    JSValue JsonToJSValue(JSContext* ctx, const Json& j);
}

#endif
