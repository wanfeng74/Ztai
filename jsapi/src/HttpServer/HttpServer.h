#ifndef HTTP_SERVER_H
#define HTTP_SERVER_H

#include "jqutil_v2/jqutil.h"
#include <JQuickContext.h>
#include <string>
#include <vector>
#include <map>
#include <mutex>
#include <atomic>
#include <thread>
#include <cstdint>

// ============================================================
// HttpServer 原生引擎：应用内动态 HTTP 服务（bridge 首个「服务端」模块）。
//
// 动机：Shell.startLocalHttpServer 是纯静态 GET/HEAD 文件服务，JS 永远收不到
// 请求回调，也没有「挂起连接等结果」的能力。跨应用键盘（LoliMedia → LoliAPP）
// 需要长轮询通道：调用方 GET /kb 挂起 → 本应用 JS 弹键盘 → 用户输完 →
// respond() 把结果随该连接的响应返回。只能在原生层实现。
//
// 线程模型：
//   accept 线程：收连接并同步读完整个请求（本机低频调用，逐连接处理足够；
//     读取带 5s 超时与 16KB 头/1MB 体上限防挂死），读完注册 pending（id→fd）
//     并推 JS request 事件，连接进入挂起状态；
//   reaper 线程：500ms 扫一次 pending——
//     · 超过 holdTimeoutMs → 原生直接回 504 {"error":"hold_timeout"} 关闭；
//     · recv(MSG_PEEK|MSG_DONTWAIT)==0 → 客户端断连，推 JS abort 事件并关闭；
//   respond()（JS 线程）：按 id 摘出连接，写响应并关闭；找不到（已被 reaper
//     处理/重复调用）返回 false，幂等。
//
// JS 事件形态（扁平，与桌面页键盘宿主约定）：
//   {type:'request', id, method, path, queryString, query:{...}, headers:{...}, body}
//   {type:'abort',   id}
// ============================================================

class HttpServerEngine {
public:
    static HttpServerEngine* Instance();

    // JS 线程调用。重复 Start 同配置幂等返回 true；不同配置先 Stop 再起。
    bool Start(int port, const std::string& bindAddr, int holdTimeoutMs);
    void Stop();
    void SetEventCallback(JSContext* ctx, JSValue func);
    bool Respond(uint64_t id, int status, const std::string& body, const std::string& mime);
    void GetState(std::string& outJson);

    // App 销毁时释放（bridge.cpp 生命周期回调，JS 线程触发）
    static void ForceRelease();

    // 供 bridge 注入 JS 线程环境（postJSThread 用）
    static void SetEnv(JQUTIL_NS::JQTemplateEnv* env);
    static JQuick::sp<JQUTIL_NS::JQTemplateEnv> GetEnv();

private:
    HttpServerEngine();
    ~HttpServerEngine();

    void AcceptLoop();
    void ReaperLoop();
    // 同步读完一个请求并注册 pending + 推事件；失败自行关闭 fd
    void HandleConnection(int fd);
    // 推 JS 事件（任意线程安全）
    void PushJsEvent(const std::string& type, const std::string& dataJson);
    void ScheduleJsDispatch();
    void DispatchJsEvents();

    struct Pending {
        uint64_t id;
        int fd;
        int64_t deadlineMs;
    };
    // 写响应并关闭（不持锁调用；fd 已从 pendingMap 摘除）
    void WriteResponseAndClose(int fd, int status, const std::string& body, const std::string& mime);
    void CloseFd(int fd);

    std::atomic<bool> running{false};
    int listenFd = -1;
    int port = 0;
    std::string bindAddr = "127.0.0.1";
    int holdTimeoutMs = 60000;

    std::thread acceptThread;
    std::thread reaperThread;

    std::mutex pendingMutex;
    std::map<uint64_t, Pending> pendingMap;
    uint64_t nextId = 1;

    // ---------- JS 事件队列 ----------
    struct JsEvent {
        std::string type;
        std::string json;
    };
    std::mutex jsEventsMutex;
    std::vector<JsEvent> jsEvents;
    std::atomic<bool> jsDispatchScheduled{false};

    // ---------- JS 回调 ----------
    std::mutex callbackMutex;
    JSContext* callbackCtx = nullptr;
    JSValue callbackFunc = JS_UNDEFINED;

    static std::mutex s_instanceMutex;
    static HttpServerEngine* s_instance;
    static JQuick::sp<JQUTIL_NS::JQTemplateEnv> s_env;
    static std::mutex s_envMutex;
    static std::atomic<bool> s_released;
};

// ============================================================
// JS 桥接层
//   var srv = $falcon.jsapi.HttpServer;
//   srv.start({port:18090, bind:'127.0.0.1', holdTimeoutSec:60});
//   srv.setEventCallback(function(events){ ... });
//   srv.respond(id, 200, '{"ok":1}', 'application/json');
//   srv.stop(); srv.getState();
// ============================================================
class HttpServerBridge : public JQUTIL_NS::JQBaseObject {
public:
    void start(JQUTIL_NS::JQFunctionInfo& info);
    void stop(JQUTIL_NS::JQFunctionInfo& info);
    void respond(JQUTIL_NS::JQFunctionInfo& info);
    void setEventCallback(JQUTIL_NS::JQFunctionInfo& info);
    void getState(JQUTIL_NS::JQFunctionInfo& info);

    static JSValue CreateClass(JQUTIL_NS::JQModuleEnv* env);
    static void ForceReleaseAll();
};

#endif // HTTP_SERVER_H
