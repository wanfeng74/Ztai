#include "HttpServer.h"

#include <sys/socket.h>
#include <sys/types.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <arpa/inet.h>
#include <unistd.h>
#include <fcntl.h>
#include <poll.h>
#include <errno.h>
#include <string.h>
#include <stdio.h>
#include <stdlib.h>
#include <chrono>

namespace {

const size_t kMaxHeaderBytes = 16 * 1024;
const size_t kMaxBodyBytes = 1024 * 1024;
const int kReadTimeoutSec = 5;
const int kMaxPending = 8;

int64_t NowMs() {
    return std::chrono::duration_cast<std::chrono::milliseconds>(
        std::chrono::steady_clock::now().time_since_epoch()).count();
}

void JsonEscapeInto(const std::string& s, std::string& out) {
    out.push_back('"');
    for (size_t i = 0; i < s.size(); i++) {
        unsigned char c = (unsigned char)s[i];
        switch (c) {
            case '"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[8];
                    snprintf(buf, sizeof(buf), "\\u%04x", c);
                    out += buf;
                } else {
                    out.push_back((char)c);
                }
        }
    }
    out.push_back('"');
}

// URL percent 解码（'+' 在 query 语境下译为空格）
std::string UrlDecode(const std::string& s, bool plusAsSpace) {
    std::string out;
    out.reserve(s.size());
    auto hex = [](char h) -> int {
        if (h >= '0' && h <= '9') return h - '0';
        if (h >= 'a' && h <= 'f') return h - 'a' + 10;
        if (h >= 'A' && h <= 'F') return h - 'A' + 10;
        return -1;
    };
    for (size_t i = 0; i < s.size(); i++) {
        char c = s[i];
        if (c == '%' && i + 2 < s.size()) {
            int hi = hex(s[i + 1]);
            int lo = hex(s[i + 2]);
            if (hi >= 0 && lo >= 0) {
                out.push_back((char)((hi << 4) | lo));
                i += 2;
                continue;
            }
        }
        if (c == '+' && plusAsSpace) { out.push_back(' '); continue; }
        out.push_back(c);
    }
    return out;
}

const char* StatusText(int status) {
    switch (status) {
        case 200: return "OK";
        case 400: return "Bad Request";
        case 404: return "Not Found";
        case 409: return "Conflict";
        case 500: return "Internal Server Error";
        case 503: return "Service Unavailable";
        case 504: return "Gateway Timeout";
        default: return "OK";
    }
}

} // namespace

std::mutex HttpServerEngine::s_instanceMutex;
HttpServerEngine* HttpServerEngine::s_instance = nullptr;
JQuick::sp<JQUTIL_NS::JQTemplateEnv> HttpServerEngine::s_env;
std::mutex HttpServerEngine::s_envMutex;
std::atomic<bool> HttpServerEngine::s_released{false};

HttpServerEngine* HttpServerEngine::Instance() {
    std::lock_guard<std::mutex> lock(s_instanceMutex);
    if (!s_instance) {
        s_released.store(false);
        s_instance = new HttpServerEngine();
    }
    return s_instance;
}

void HttpServerEngine::SetEnv(JQUTIL_NS::JQTemplateEnv* env) {
    std::lock_guard<std::mutex> lock(s_envMutex);
    s_env = env;
}

JQuick::sp<JQUTIL_NS::JQTemplateEnv> HttpServerEngine::GetEnv() {
    std::lock_guard<std::mutex> lock(s_envMutex);
    return s_env;
}

HttpServerEngine::HttpServerEngine() {}

HttpServerEngine::~HttpServerEngine() {
    Stop();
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

void HttpServerEngine::ForceRelease() {
    std::lock_guard<std::mutex> lock(s_instanceMutex);
    if (s_released.exchange(true)) return;
    if (s_instance) {
        delete s_instance;
        s_instance = nullptr;
    }
}

// ============================================================
// 生命周期
// ============================================================

bool HttpServerEngine::Start(int port_, const std::string& bindAddr_, int holdTimeoutMs_) {
    if (running.load()) {
        if (port_ == port) return true; // 幂等
        Stop();
    }
    if (port_ <= 0 || port_ > 65535) return false;
    port = port_;
    if (!bindAddr_.empty()) bindAddr = bindAddr_;
    if (holdTimeoutMs_ >= 1000) holdTimeoutMs = holdTimeoutMs_;

    listenFd = ::socket(AF_INET, SOCK_STREAM, 0);
    if (listenFd < 0) return false;
    int one = 1;
    setsockopt(listenFd, SOL_SOCKET, SO_REUSEADDR, &one, sizeof(one));

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_port = htons((uint16_t)port);
    if (::inet_pton(AF_INET, bindAddr.c_str(), &addr.sin_addr) != 1) {
        addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    }
    if (::bind(listenFd, (struct sockaddr*)&addr, sizeof(addr)) != 0) {
        CloseFd(listenFd);
        listenFd = -1;
        return false;
    }
    if (::listen(listenFd, 8) != 0) {
        CloseFd(listenFd);
        listenFd = -1;
        return false;
    }

    running.store(true);
    acceptThread = std::thread([this]() { AcceptLoop(); });
    reaperThread = std::thread([this]() { ReaperLoop(); });
    return true;
}

void HttpServerEngine::Stop() {
    if (!running.exchange(false)) {
        // 未在跑也可能有残留 pending（异常路径），兜底清一次
    }
    if (listenFd >= 0) {
        ::shutdown(listenFd, SHUT_RDWR);
        CloseFd(listenFd);
        listenFd = -1;
    }
    if (acceptThread.joinable()) acceptThread.join();
    if (reaperThread.joinable()) reaperThread.join();
    // 摘掉所有挂起连接：回 503 让调用方立刻失败重试，而不是干等
    std::map<uint64_t, Pending> drained;
    {
        std::lock_guard<std::mutex> lock(pendingMutex);
        drained.swap(pendingMap);
    }
    for (auto& kv : drained) {
        WriteResponseAndClose(kv.second.fd, 503, "{\"error\":\"server_stopped\"}", "application/json");
    }
}

void HttpServerEngine::CloseFd(int fd) {
    if (fd >= 0) ::close(fd);
}

// ============================================================
// accept / 请求解析
// ============================================================

void HttpServerEngine::AcceptLoop() {
    while (running.load()) {
        struct pollfd pfd;
        pfd.fd = listenFd;
        pfd.events = POLLIN;
        pfd.revents = 0;
        int pr = ::poll(&pfd, 1, 300);
        if (pr <= 0) continue;
        if (!(pfd.revents & POLLIN)) continue;
        int fd = ::accept(listenFd, nullptr, nullptr);
        if (fd < 0) continue;
        int one = 1;
        setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof(one));
        struct timeval tv;
        tv.tv_sec = kReadTimeoutSec;
        tv.tv_usec = 0;
        setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
        HandleConnection(fd); // 同步读完请求；之后连接交 pending/reaper/respond
    }
}

void HttpServerEngine::HandleConnection(int fd) {
    // ---- 读请求头 ----
    std::string buf;
    buf.reserve(4096);
    size_t headerEnd = std::string::npos;
    while (buf.size() < kMaxHeaderBytes) {
        char tmp[4096];
        ssize_t n = ::recv(fd, tmp, sizeof(tmp), 0);
        if (n <= 0) { CloseFd(fd); return; }
        buf.append(tmp, (size_t)n);
        headerEnd = buf.find("\r\n\r\n");
        if (headerEnd != std::string::npos) break;
    }
    if (headerEnd == std::string::npos) {
        WriteResponseAndClose(fd, 400, "{\"error\":\"bad_request\"}", "application/json");
        return;
    }
    std::string head = buf.substr(0, headerEnd);
    std::string body = buf.substr(headerEnd + 4);

    // ---- 请求行 ----
    size_t lineEnd = head.find("\r\n");
    std::string reqLine = lineEnd == std::string::npos ? head : head.substr(0, lineEnd);
    size_t sp1 = reqLine.find(' ');
    size_t sp2 = sp1 == std::string::npos ? std::string::npos : reqLine.find(' ', sp1 + 1);
    if (sp1 == std::string::npos || sp2 == std::string::npos) {
        WriteResponseAndClose(fd, 400, "{\"error\":\"bad_request\"}", "application/json");
        return;
    }
    std::string method = reqLine.substr(0, sp1);
    std::string target = reqLine.substr(sp1 + 1, sp2 - sp1 - 1);

    // ---- 头域（只关心 Content-Length，其余原样透传给 JS）----
    long contentLength = 0;
    std::string headersJson;
    headersJson.push_back('{');
    bool firstHeader = true;
    size_t pos = lineEnd == std::string::npos ? head.size() : lineEnd + 2;
    while (pos < head.size()) {
        size_t eol = head.find("\r\n", pos);
        if (eol == std::string::npos) eol = head.size();
        std::string line = head.substr(pos, eol - pos);
        pos = eol + 2;
        size_t colon = line.find(':');
        if (colon == std::string::npos) continue;
        std::string name = line.substr(0, colon);
        std::string value = line.substr(colon + 1);
        while (!value.empty() && (value[0] == ' ' || value[0] == '\t')) value.erase(0, 1);
        if (!name.empty()) {
            if (!firstHeader) headersJson.push_back(',');
            firstHeader = false;
            JsonEscapeInto(name, headersJson);
            headersJson.push_back(':');
            JsonEscapeInto(value, headersJson);
        }
        if (name == "Content-Length" || name == "content-length") {
            contentLength = strtol(value.c_str(), nullptr, 10);
            if (contentLength < 0) contentLength = 0;
            if ((size_t)contentLength > kMaxBodyBytes) contentLength = (long)kMaxBodyBytes;
        }
    }
    headersJson.push_back('}');

    // ---- 请求体 ----
    while ((long)body.size() < contentLength) {
        char tmp[8192];
        ssize_t n = ::recv(fd, tmp, sizeof(tmp), 0);
        if (n <= 0) break;
        body.append(tmp, (size_t)n);
    }
    if ((long)body.size() > contentLength) body.resize((size_t)contentLength);

    // ---- path / query ----
    std::string path = target;
    std::string queryString;
    size_t qm = target.find('?');
    if (qm != std::string::npos) {
        path = target.substr(0, qm);
        queryString = target.substr(qm + 1);
    }
    path = UrlDecode(path, false);
    std::string queryJson;
    queryJson.push_back('{');
    bool firstPair = true;
    size_t qp = 0;
    while (qp <= queryString.size() && !queryString.empty()) {
        size_t amp = queryString.find('&', qp);
        if (amp == std::string::npos) amp = queryString.size();
        std::string pair = queryString.substr(qp, amp - qp);
        qp = amp + 1;
        if (pair.empty()) continue;
        size_t eq = pair.find('=');
        std::string k = UrlDecode(eq == std::string::npos ? pair : pair.substr(0, eq), true);
        std::string v = eq == std::string::npos ? "" : UrlDecode(pair.substr(eq + 1), true);
        if (!firstPair) queryJson.push_back(',');
        firstPair = false;
        JsonEscapeInto(k, queryJson);
        queryJson.push_back(':');
        JsonEscapeInto(v, queryJson);
    }
    queryJson.push_back('}');

    // ---- 无 JS 回调：立即 503，别让调用方干挂 ----
    {
        std::lock_guard<std::mutex> lock(callbackMutex);
        if (!callbackCtx || JS_IsUndefined(callbackFunc)) {
            WriteResponseAndClose(fd, 503, "{\"error\":\"no_handler\"}", "application/json");
            return;
        }
    }

    // ---- 注册 pending ----
    uint64_t id;
    {
        std::lock_guard<std::mutex> lock(pendingMutex);
        if (pendingMap.size() >= kMaxPending) {
            WriteResponseAndClose(fd, 503, "{\"error\":\"too_many_pending\"}", "application/json");
            return;
        }
        id = nextId++;
        Pending p;
        p.id = id;
        p.fd = fd;
        p.deadlineMs = NowMs() + holdTimeoutMs;
        pendingMap[id] = p;
    }

    // ---- 推事件 ----
    std::string json;
    json.reserve(256 + body.size());
    json += "{\"id\":";
    json += std::to_string(id);
    json += ",\"method\":";
    JsonEscapeInto(method, json);
    json += ",\"path\":";
    JsonEscapeInto(path, json);
    json += ",\"queryString\":";
    JsonEscapeInto(queryString, json);
    json += ",\"query\":";
    json += queryJson;
    json += ",\"headers\":";
    json += headersJson;
    json += ",\"body\":";
    JsonEscapeInto(body, json);
    json.push_back('}');
    PushJsEvent("request", json);
}

// ============================================================
// reaper：hold 超时 / 断连检测
// ============================================================

void HttpServerEngine::ReaperLoop() {
    while (running.load()) {
        std::vector<Pending> expired;
        std::vector<Pending> aborted;
        {
            std::lock_guard<std::mutex> lock(pendingMutex);
            int64_t now = NowMs();
            for (auto it = pendingMap.begin(); it != pendingMap.end();) {
                Pending p = it->second;
                if (now > p.deadlineMs) {
                    expired.push_back(p);
                    it = pendingMap.erase(it);
                    continue;
                }
                char c;
                ssize_t n = ::recv(p.fd, &c, 1, MSG_PEEK | MSG_DONTWAIT);
                if (n == 0 || (n < 0 && errno != EAGAIN && errno != EWOULDBLOCK && errno != EINTR)) {
                    aborted.push_back(p);
                    it = pendingMap.erase(it);
                    continue;
                }
                ++it;
            }
        }
        for (size_t i = 0; i < expired.size(); i++) {
            // hold 超时原生直接答 504：调用方按 kbReq 幂等重挂，不丢输入
            WriteResponseAndClose(expired[i].fd, 504, "{\"error\":\"hold_timeout\"}", "application/json");
        }
        for (size_t i = 0; i < aborted.size(); i++) {
            CloseFd(aborted[i].fd);
            PushJsEvent("abort", "{\"id\":" + std::to_string(aborted[i].id) + "}");
        }
        if (!running.load()) break;
        // 500ms 节拍，分段 sleep 让 Stop 更快生效
        for (int i = 0; i < 5 && running.load(); i++) usleep(100 * 1000);
    }
}

// ============================================================
// respond（JS 线程）
// ============================================================

bool HttpServerEngine::Respond(uint64_t id, int status, const std::string& body, const std::string& mime) {
    Pending p;
    bool found = false;
    {
        std::lock_guard<std::mutex> lock(pendingMutex);
        auto it = pendingMap.find(id);
        if (it != pendingMap.end()) {
            p = it->second;
            pendingMap.erase(it);
            found = true;
        }
    }
    if (!found) return false; // 已被 reaper 超时/断连处理，或重复 respond——幂等 false
    WriteResponseAndClose(p.fd, status, body, mime.empty() ? "application/json" : mime);
    return true;
}

void HttpServerEngine::WriteResponseAndClose(int fd, int status, const std::string& body, const std::string& mime) {
    std::string head;
    head.reserve(128);
    head += "HTTP/1.1 ";
    head += std::to_string(status);
    head.push_back(' ');
    head += StatusText(status);
    head += "\r\nContent-Type: ";
    head += mime;
    head += "\r\nContent-Length: ";
    head += std::to_string(body.size());
    head += "\r\nConnection: close\r\nAccess-Control-Allow-Origin: *\r\n\r\n";
    std::string out = head + body;
    size_t sent = 0;
    while (sent < out.size()) {
        ssize_t n = ::send(fd, out.data() + sent, out.size() - sent, MSG_NOSIGNAL);
        if (n <= 0) break;
        sent += (size_t)n;
    }
    ::shutdown(fd, SHUT_RDWR);
    CloseFd(fd);
}

void HttpServerEngine::GetState(std::string& outJson) {
    size_t pending = 0;
    {
        std::lock_guard<std::mutex> lock(pendingMutex);
        pending = pendingMap.size();
    }
    outJson = "{\"running\":";
    outJson += running.load() ? "true" : "false";
    outJson += ",\"port\":";
    outJson += std::to_string(port);
    outJson += ",\"pending\":";
    outJson += std::to_string(pending);
    outJson.push_back('}');
}

// ============================================================
// JS 事件投递（与 Chaty 同一模式：队列 + postJSThread 批投）
// ============================================================

void HttpServerEngine::PushJsEvent(const std::string& type, const std::string& dataJson) {
    {
        std::lock_guard<std::mutex> lock(jsEventsMutex);
        JsEvent evt;
        evt.type = type;
        evt.json = dataJson;
        jsEvents.push_back(evt);
    }
    ScheduleJsDispatch();
}

void HttpServerEngine::ScheduleJsDispatch() {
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
        // 引擎可能在本闭包排队期间被 ForceRelease 删除
        if (s_released.load()) return;
        jsDispatchScheduled.store(false);
        DispatchJsEvents();
    });
}

void HttpServerEngine::DispatchJsEvents() {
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
        JSValue data = JS_ParseJSON(ctx, events[i].json.c_str(), events[i].json.size(), "<httpserver>");
        if (JS_IsException(data)) data = JS_NULL;
        // 扁平展开：request/abort 的字段直接铺在事件对象上（桌面页键盘宿主约定）
        if (JS_IsObject(data)) {
            JSValue idv = JS_GetPropertyStr(ctx, data, "id");
            if (!JS_IsUndefined(idv)) JS_SetPropertyStr(ctx, evt, "id", JS_DupValue(ctx, idv));
            JS_FreeValue(ctx, idv);
            const char* flatKeys[] = {"method", "path", "queryString", "query", "headers", "body"};
            for (size_t k = 0; k < sizeof(flatKeys) / sizeof(flatKeys[0]); k++) {
                JSValue v = JS_GetPropertyStr(ctx, data, flatKeys[k]);
                if (!JS_IsUndefined(v)) JS_SetPropertyStr(ctx, evt, flatKeys[k], JS_DupValue(ctx, v));
                JS_FreeValue(ctx, v);
            }
        }
        JS_SetPropertyStr(ctx, evt, "data", data);
        JS_SetPropertyUint32(ctx, arr, (uint32_t)i, evt);
    }
    JSValue ret = JS_Call(ctx, func, JS_UNDEFINED, 1, &arr);
    JS_FreeValue(ctx, ret);
    JS_FreeValue(ctx, arr);
    JS_FreeValue(ctx, func);
}

void HttpServerEngine::SetEventCallback(JSContext* ctx, JSValue func) {
    std::lock_guard<std::mutex> lock(callbackMutex);
    if (callbackCtx && !JS_IsUndefined(callbackFunc)) {
        JS_FreeValue(callbackCtx, callbackFunc);
    }
    callbackCtx = ctx;
    callbackFunc = func; // 调用方已 Dup（或 JS_UNDEFINED）
}

// ============================================================
// HttpServerBridge — JS 桥接层
// ============================================================

void HttpServerBridge::ForceReleaseAll() {
    HttpServerEngine::ForceRelease();
}

namespace {
std::string JsToString(JSContext* ctx, JSValueConst v) {
    size_t len = 0;
    const char* s = JS_ToCStringLen(ctx, &len, v);
    std::string out;
    if (s) {
        out.assign(s, len);
        JS_FreeCString(ctx, s);
    }
    return out;
}
}

void HttpServerBridge::start(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    int port = 18090;
    int holdTimeoutSec = 60;
    std::string bindAddr = "127.0.0.1";
    if (info.Length() >= 1 && JS_IsObject(info[0])) {
        JSValue pv = JS_GetPropertyStr(ctx, info[0], "port");
        int32_t p32 = 0;
        if (JS_IsNumber(pv) && JS_ToInt32(ctx, &p32, pv) == 0 && p32 > 0) port = p32;
        JS_FreeValue(ctx, pv);
        JSValue bv = JS_GetPropertyStr(ctx, info[0], "bind");
        if (JS_IsString(bv)) bindAddr = JsToString(ctx, bv);
        JS_FreeValue(ctx, bv);
        JSValue hv = JS_GetPropertyStr(ctx, info[0], "holdTimeoutSec");
        int32_t h32 = 0;
        if (JS_IsNumber(hv) && JS_ToInt32(ctx, &h32, hv) == 0 && h32 >= 1) holdTimeoutSec = h32;
        JS_FreeValue(ctx, hv);
    }
    bool ok = HttpServerEngine::Instance()->Start(port, bindAddr, holdTimeoutSec * 1000);
    info.GetReturnValue().Set(ok);
}

void HttpServerBridge::stop(JQUTIL_NS::JQFunctionInfo& info) {
    HttpServerEngine::Instance()->Stop();
    info.GetReturnValue().Set(true);
}

void HttpServerBridge::respond(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() < 3) {
        info.GetReturnValue().Set(false);
        return;
    }
    int64_t id = 0;
    if (JS_ToInt64(ctx, &id, info[0]) != 0 || id <= 0) {
        info.GetReturnValue().Set(false);
        return;
    }
    int32_t status = 200;
    JS_ToInt32(ctx, &status, info[1]);
    std::string body = JsToString(ctx, info[2]);
    std::string mime = info.Length() >= 4 ? JsToString(ctx, info[3]) : "application/json";
    bool ok = HttpServerEngine::Instance()->Respond((uint64_t)id, status, body, mime);
    info.GetReturnValue().Set(ok);
}

void HttpServerBridge::setEventCallback(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    if (info.Length() >= 1 && JS_IsFunction(ctx, info[0])) {
        HttpServerEngine::Instance()->SetEventCallback(ctx, JS_DupValue(ctx, info[0]));
    } else {
        HttpServerEngine::Instance()->SetEventCallback(ctx, JS_UNDEFINED);
    }
    info.GetReturnValue().Set(true);
}

void HttpServerBridge::getState(JQUTIL_NS::JQFunctionInfo& info) {
    JSContext* ctx = info.GetContext();
    std::string json;
    HttpServerEngine::Instance()->GetState(json);
    JSValue v = JS_ParseJSON(ctx, json.c_str(), json.size(), "<httpserver>");
    info.GetReturnValue().Set(v);
}

JSValue HttpServerBridge::CreateClass(JQUTIL_NS::JQModuleEnv* env) {
    HttpServerEngine::SetEnv(env);

    JQUTIL_NS::JQFunctionTemplateRef tpl = JQUTIL_NS::JQFunctionTemplate::New(env, "HttpServer");

    tpl->InstanceTemplate()->setObjectCreator([]() {
        return new HttpServerBridge();
    });

    tpl->SetProtoMethod("start", &HttpServerBridge::start);
    tpl->SetProtoMethod("stop", &HttpServerBridge::stop);
    tpl->SetProtoMethod("respond", &HttpServerBridge::respond);
    tpl->SetProtoMethod("setEventCallback", &HttpServerBridge::setEventCallback);
    tpl->SetProtoMethod("getState", &HttpServerBridge::getState);

    return tpl->CallConstructor();
}
