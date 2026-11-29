# jsapi HttpServer 模块（v1.22.9 起）

应用内动态 HTTP 服务，bridge 首个「服务端」模块。源码 `jsapi/src/HttpServer/`，
随 libjsapi_bridge.so 一起编进 `libs/libjsapi_bridge.so` 打包进 amr。

## 为什么需要它

`Shell.startLocalHttpServer` 是固件内置的**纯静态 GET/HEAD 文件服务**：JS 收不到
请求回调、连接挂不住、响应体造不了。跨应用键盘需要「调用方 GET 挂起 → 本应用
弹键盘 → 用户输完 → 结果随该连接响应返回」的长轮询通道，只能原生实现。

## JS API（`$falcon.jsapi.HttpServer`，运行时探测，**绝不 require**）

```js
var srv = $falcon.jsapi.HttpServer;   // 模块不在（旧 .so）→ undefined，走兜底
srv.start({ port: 18090, bind: '127.0.0.1', holdTimeoutSec: 60 }); // → bool，幂等
srv.setEventCallback(function (events) { /* events: 数组，批量投递 */ });
srv.respond(id, 200, '{"value":"...","cancelled":false,"ts":123}', 'application/json'); // → bool
srv.stop();
srv.getState(); // → { running, port, pending }
```

### 事件形态（扁平展开 + data 原始对象）

```js
{ type: 'request', id: 1, method: 'GET', path: '/kb',
  queryString: 'kbReq=x1&data=abc', query: { kbReq: 'x1', data: 'abc' },
  headers: { Host: '...' }, body: '' }
{ type: 'abort', id: 1 }   // 客户端在 respond 前断连
```

### 语义约定

- **hold-until-respond**：请求读完注册 pending 后连接挂起，直到 `respond(id,...)`
  或超期。`holdTimeoutSec`（默认 60s）到点原生**直接回 504** `{"error":"hold_timeout"}`——
  调用方按业务键（kbReq）幂等重挂即可，输入不丢。
- `respond` 幂等：id 不存在（已超时/已断连/重复调用）返回 false，不炸。
- 无 JS 回调时收到请求 → 立即 503 `{"error":"no_handler"}`，不让调用方干挂。
- 上限：8 个并发 pending（超出 503 `too_many_pending`）、16KB 头、1MB 体、5s 读超时。
- `stop()` / App 销毁（bridge 生命周期回调）→ 所有挂起连接回 503 `server_stopped`。

## 跨应用键盘通道（消费者：LoliMedia ≥1.21.15）

```
LoliMedia                                    LoliAPP（本模块 + 桌面页宿主）
   │  GET /ping（2s 探测）                      │
   │ ───────────────────────►  200 {ok:1,v}    │
   │  GET /kb?kbReq=&data=&placeholder=&inputMode=  （挂起）
   │ ───────────────────────►  点亮悬浮键盘      │
   │         用户输入…                           │
   │  ◄───────────────────────  respond(id, 200, {value,cancelled,ts})
   │  （60s hold 超时 → 504，同 kbReq 重挂继续等）
```

降级链：ping 不通 → 悬浮文件通道（kb_ext_pending 轮询）→ navTo 页面链路。
连续 5 次传输层失败 → 同样降级（navTo 能重新拉起应用）。

端口 18090（18080-18085 是静态文件服务段），仅绑 127.0.0.1。
