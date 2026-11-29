#pragma once

#include <string>
#include <unordered_map>
#include <memory>
#include <vector>
#include <functional>
#include <mutex>
#include <queue>
#include <thread>
#include <atomic>
#include <condition_variable>
#include <chrono>
#include <curl/curl.h>
#include "jqutil_v2/jqutil.h"

// ============================================================
// 数据结构
// ============================================================

struct FetchResponseData {
    bool success;
    long status;
    std::string body;
    std::string errorMsg;
    std::string url;
    std::unordered_map<std::string, std::string> headers;
};

struct FetchOptionsData {
    std::string method = "GET";
    std::unordered_map<std::string, std::string> headers;
    std::string body;
    long timeout = 30;
    bool followRedirects = true;
    bool verifySSL = true;
};

// ============================================================
// 流式传输相关
// ============================================================

enum class StreamEventType {
    DATA,
    HEADER,
    ERROR,
    DONE
};

struct StreamEvent {
    StreamEventType type;
    std::string data;
    long statusCode = 0;
    std::unordered_map<std::string, std::string> headers;
};

class StreamSession {
public:
    explicit StreamSession(uint32_t id);
    ~StreamSession();

    uint32_t getId() const { return sessionId; }
    void Start(const std::string& url, const FetchOptionsData& opts);
    void Abort();
    std::vector<StreamEvent> DrainEvents();
    bool IsFinished() const { return finished.load(); }

    static size_t StreamWriteCallback(void* contents, size_t size, size_t nmemb, void* userp);
    static size_t StreamHeaderCallback(char* buffer, size_t size, size_t nitems, void* userp);

private:
    uint32_t sessionId;
    std::atomic<bool> aborted{false};
    std::atomic<bool> finished{false};

    std::mutex eventMutex;
    std::vector<StreamEvent> pendingEvents;

    CURL* curlHandle = nullptr;
    std::mutex curlMutex;

    std::thread workerThread;

    bool headerSent = false;
    long currentStatus = 0;
    std::unordered_map<std::string, std::string> currentHeaders;

    void PushEvent(StreamEvent evt);
    CURL* GetCurlHandle();
    void SetCurlHandle(CURL* handle);
};

// ============================================================
// WebSocket 相关
// ============================================================

enum class WSEventType {
    OPEN,
    MESSAGE,
    BINARY,
    CLOSE,
    ERROR,
    PONG
};

struct WSEvent {
    WSEventType type;
    std::string data;
    uint16_t closeCode = 0;
};

enum class WSReadyState {
    CONNECTING = 0,
    OPEN = 1,
    CLOSING = 2,
    CLOSED = 3
};

class WebSocketSession {
public:
    explicit WebSocketSession(uint32_t id);
    ~WebSocketSession();

    uint32_t getId() const { return sessionId; }

    void Connect(const std::string& url, const std::vector<std::string>& protocols,
                 const std::unordered_map<std::string, std::string>& headers,
                 bool verifySSL);

    void Send(const std::string& data, bool binary = false);
    void Close(uint16_t code = 1000, const std::string& reason = "");
    void Ping(const std::string& data = "");

    std::vector<WSEvent> DrainEvents();

    // 唤醒钩子：PushEvent 入队后回调（如上层引擎 WakeEngine），
    // 让事件在到达时即被上层处理，而不必等上层的轮询 tick。
    // 需在 Connect 前设置；回调不得阻塞、不得递归再触碰本对象。
    void SetWaker(std::function<void()> wakerFn);

    // 事件推送：注册后由 recv 线程经 postJSThread 主动回调，JS 侧不必再轮询 poll()。
    // 两个方法都只允许在 JS 线程上调用，callbackFunc 的引用计数由调用方持有的那一侧负责。
    void SetEventCallback(JSContext* ctx, JSValue func);
    void ClearEventCallback();

    WSReadyState GetReadyState() const { return readyState.load(); }
    bool IsTerminated() const { return readyState.load() == WSReadyState::CLOSED; }

    // shouldClose 需要被进度回调 lambda 访问，保持 public
    std::atomic<bool> shouldClose{false};

private:
    struct PendingSendFrame {
        uint8_t opcode = 0;
        std::string payload;
    };

    uint32_t sessionId;
    std::atomic<WSReadyState> readyState{WSReadyState::CONNECTING};
    std::atomic<bool> recvThreadExited{true};
    std::atomic<bool> senderThreadExited{true};

    CURL* curlHandle = nullptr;
    curl_socket_t sockfd = CURL_SOCKET_BAD;
    std::mutex curlMutex;

    std::thread recvThread;
    std::thread senderThread;

    std::mutex eventMutex;
    std::vector<WSEvent> pendingEvents;

    std::mutex sendMutex;
    std::mutex sendQueueMutex;
    std::condition_variable sendQueueCv;
    std::queue<PendingSendFrame> sendQueue;
    bool closeFrameQueued = false;

    std::string recvBuffer;
    size_t recvBufferOffset = 0;
    std::mutex recvBufferMutex;

    std::mutex callbackMutex;
    JSContext* callbackCtx = nullptr;
    JSValue callbackFunc;
    // 一串帧只排一次 JS 线程投递，投递到达后再一次性 drain，避免每帧一次 hop
    std::atomic<bool> dispatchScheduled{false};

    void PushEvent(WSEvent evt);
    void ScheduleDispatch();
    void NotifyWaker();

    std::mutex wakerMutex;
    std::function<void()> waker;
    void RecvLoop();
    void SenderLoop();
    bool QueueFrame(uint8_t opcode, std::string payload, bool prioritize);
    void WakeSocket();

    bool DoHandshake(const std::string& host, const std::string& path, int port,
                     const std::vector<std::string>& protocols,
                     const std::unordered_map<std::string, std::string>& extraHeaders);
    bool SendFrame(uint8_t opcode, const void* data, size_t len);
    bool ReadFrame(uint8_t& opcode, std::string& payload);
    bool RawSend(const void* data, size_t len);
    bool RawRecv(void* buf, size_t len);
    bool WaitReadable(int timeoutMs);
};

// ============================================================
// 文件下载相关
// ============================================================

enum class DownloadEventType {
    PROGRESS,
    DONE,
    ERROR
};

struct DownloadEvent {
    DownloadEventType type;
    std::string message;
    double downloadedBytes = 0;
    double totalBytes = 0;
};

class DownloadSession {
public:
    explicit DownloadSession(uint32_t id);
    ~DownloadSession();

    uint32_t getId() const { return sessionId; }
    void Start(const std::string& url, const std::string& savePath, const FetchOptionsData& opts);
    void Abort();
    std::vector<DownloadEvent> DrainEvents();
    bool IsFinished() const { return finished.load(); }

    static size_t WriteCallback(void* ptr, size_t size, size_t nmemb, void* userdata);
    static int ProgressCallback(void* clientp, curl_off_t dltotal, curl_off_t dlnow,
                                curl_off_t ultotal, curl_off_t ulnow);

private:
    uint32_t sessionId;
    std::atomic<bool> aborted{false};
    std::atomic<bool> finished{false};

    std::mutex eventMutex;
    std::vector<DownloadEvent> pendingEvents;

    CURL* curlHandle = nullptr;
    FILE* fileHandle = nullptr;
    std::mutex curlMutex;

    std::thread workerThread;

    std::chrono::steady_clock::time_point lastProgressTime;

    void PushEvent(DownloadEvent evt);
    CURL* GetCurlHandle();
    void SetCurlHandle(CURL* handle);
};

// ============================================================
// 异步任务管理器
// ============================================================

class FetchAsyncManager {
public:
    using Callback = std::function<void()>;

    static void EnqueueRequest(const std::string& url, const FetchOptionsData& opts,
                               JSContext* ctx, JSValue resolveFunc, JSValue rejectFunc);

    static uint32_t CreateStream(const std::string& url, const FetchOptionsData& opts);
    static StreamSession* GetStream(uint32_t id);
    static void DestroyStream(uint32_t id);

    static uint32_t CreateWebSocket(const std::string& url,
                                     const std::vector<std::string>& protocols,
                                     const std::unordered_map<std::string, std::string>& headers,
                                     bool verifySSL);
    static WebSocketSession* GetWebSocket(uint32_t id);
    static void DestroyWebSocket(uint32_t id);

    static uint32_t CreateDownload(const std::string& url, const std::string& savePath,
                                    const FetchOptionsData& opts);
    static DownloadSession* GetDownload(uint32_t id);
    static void DestroyDownload(uint32_t id);

    // 模块初始化时注入 JS 线程环境，worker 线程借它把结果投递回 JS 线程
    static void SetEnv(JQUTIL_NS::JQTemplateEnv* env);
    static JQuick::sp<JQUTIL_NS::JQTemplateEnv> GetEnv();
    static bool IsShuttingDown() { return shuttingDown.load(); }

    static void ReleaseAll();

private:
    // 在 JS 线程上构造响应对象并兑现 promise
    static void DeliverFetchResult(JSContext* ctx, JSValue resolveFunc, JSValue rejectFunc,
                                   const FetchResponseData& data);

    static std::mutex envMutex;
    static JQuick::sp<JQUTIL_NS::JQTemplateEnv> jsEnv;

    static std::mutex streamMutex;
    static std::unordered_map<uint32_t, std::unique_ptr<StreamSession>> streams;

    static std::mutex wsMutex;
    static std::unordered_map<uint32_t, std::unique_ptr<WebSocketSession>> webSockets;

    static std::mutex downloadMutex;
    static std::unordered_map<uint32_t, std::unique_ptr<DownloadSession>> downloads;

    static std::atomic<uint32_t> nextId;
    static std::atomic<bool> shuttingDown;

    // 跟踪仍在后台线程中执行的 EnqueueRequest 请求数，
    // ReleaseAll() 需要等待它们结束后才能安全放行（避免它们在 App 销毁后才回填 ctx）
    static std::mutex pendingMutex;
    static std::condition_variable pendingCv;
    static int pendingFetchCount;
};

// ============================================================
// Bridge 类
// ============================================================

class FetchBridge {
public:
    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);

    static JSValue JsFetch(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsFetchStream(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsWebSocketConstructor(JSContext* ctx, JSValueConst new_target, int argc, JSValueConst* argv);

    static JSValue JsWsSend(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsWsClose(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsWsPing(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsWsPoll(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsWsSetEventCallback(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsWsGetReadyState(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsWsDestroy(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);

    static JSValue JsStreamPoll(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsStreamAbort(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsStreamDestroy(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsStreamIsFinished(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);

    static JSValue JsDownloadFile(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsDownloadPoll(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsDownloadAbort(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsDownloadDestroy(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
    static JSValue JsDownloadIsFinished(JSContext* ctx, JSValueConst this_val, int argc, JSValueConst* argv);
};
