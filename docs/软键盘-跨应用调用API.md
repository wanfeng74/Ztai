# LoliAPP 软键盘 · 跨应用调用公开 API（v1）

LoliAPP（appid `8001687764241341`，尾1）的软键盘（Rime 拼音 / 扫词 / 剪贴板）开放给笔上任意 miniapp 调用。

- **发起**：`$falcon.navTo`（跨应用拉起本来就只有这一条路）
- **回传**：本机 HTTP `127.0.0.1`，调用方只需具备 HTTP GET 能力，**无需 Shell / Datas 权限**（原生 weex 对 http 的支持远好于跨应用读写）
- **提示**：结果落盘后 LoliAPP 桌面灵动岛会**跨应用置顶**显示「输入已完成」

要求 LoliAPP ≥ **v1.22.4**（更早版本只能走文末的 Shell cat 兜底）。

## 0. 前置条件

笔上已安装并**至少启动过一次** LoliAPP。它的 app.js onLaunch 会拉起本地静态 HTTP 服务，进程存活期间常驻（LoliAPP 在后台也不停，只有进程被销毁才停；下次启动自动恢复）。

健康检查（任一端口探测通即可）：

```
GET http://127.0.0.1:18080/__ping__     → 200 "pong"
```

端口约定 18080；被其他应用的本地服务占用时自动落 18081-18085（native 保留段），逐个探测。

## 1. 拉起键盘

```js
$falcon.navTo('falcon://8001687764241341/tools_keyboard', {
  data: { text: '预填文本' },   // 可选
  kbReq: '<唯一请求ID>'          // 必填，建议仅 [A-Za-z0-9_-]，如 Date.now() + '_1'
})
```

用户点 Done / Cancel 后键盘页自动 `finish()` 返回调用方应用。

## 2. 轮询结果（HTTP，推荐）

```
GET http://127.0.0.1:18080/@file//userdisk/loli/datas/kb_ext_result_<kbReq>.db
```

注意 `/@file//` 后是**绝对路径**（双斜杠是前缀拼接，非笔误）。`/@file/` 是本地服务的绝对路径旁路，**与哪个应用占用端口、其 rootPath 是什么都无关**——因此调用方无需关心端口归属。

- `404` → 未完成，继续轮询（建议 400ms 间隔，5 分钟兜底超时）
- `200` → body 为 JSON 文本：

```json
{ "value": "用户输入的内容", "cancelled": false, "ts": 1760123456789 }
```

`cancelled: true` 表示用户点了 Cancel（value 为空串）。

## 3. 协议自描述（发现机制）

```
GET http://127.0.0.1:18080/@file//userdisk/loli/datas/kb_api_info.db
```

```json
{ "api": "kaxi-keyboard", "version": 1, "appid": "8001687764241341",
  "page": "tools_keyboard", "resultPrefix": "kb_ext_result_",
  "baseUrl": "http://127.0.0.1:18080", "ts": 1760123456789 }
```

调用方可先取此文件动态获得 appid / 页面名 / 结果键前缀，避免硬编码。

## 4. Shell cat 兜底（调用方有 Shell 时）

```sh
cat /userdisk/loli/datas/kb_ext_result_<kbReq>.db
```

文件内容即上面的 JSON 文本。LoliMedio（尾9）目前走的就是这条链路，HTTP 与之并存、互不影响。

## 实现备注

- native `Shell.startLocalHttpServer` 是**纯静态 GET/HEAD 文件服务**（其他 method 一律 405），不能当 POST 路由用；本 API 只借它的 `/__ping__` 与 `/@file/` 绝对路径旁路，结果文件由键盘页 Datas.write 落盘，天然同源。
- 键盘页 `emitKeyboardResult` 在写结果前会再次确保 HTTP 服务在跑（幂等），因此即使 onLaunch 时机错过，首次外部调用也会把服务带起来。
- 灵动岛提示经 `pushDesktopNotification`（`_mergeKey: kb_ext_result`），连续调用合并计数，不刷屏。
