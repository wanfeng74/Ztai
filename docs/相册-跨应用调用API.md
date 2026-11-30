# LoliAPP 相册 · 跨应用调用公开 API（v1）

LoliAPP（appid `8001687764241341`，尾1）的相册选图开放给笔上任意 miniapp 调用。协议与软键盘跨应用 API（见 `软键盘-跨应用调用API.md`）同构，只换了页面与结果键前缀，方便接入方照抄。

- **发起**：`$falcon.navTo` 拉起 LoliAPP 相册页并直接进入选择模式（不依赖 `from` 白名单）
- **回传**：本机 HTTP `127.0.0.1` 直读结果文件，**无需 Shell / Datas 权限**；调用方有 Shell 时可用 `cat` 兜底
- **提示**：结果落盘后 LoliAPP 桌面灵动岛会**跨应用置顶**显示「图片已选择，已回传调用方」/「已取消选图，已回传调用方」

要求 LoliAPP ≥ **v2.0.20**。

## 0. 前置条件

笔上已安装并**至少启动过一次** LoliAPP（本地静态 HTTP 服务随进程常驻）。健康检查与端口约定同键盘 API：`GET http://127.0.0.1:18080/__ping__` → 200 `pong`，约定 18080、被占自动落 18081-18085。

## 1. 拉起相册

```js
$falcon.navTo('falcon://8001687764241341/tools_gallery', {
  glReq: '<唯一请求ID>',                        // 必填，建议仅 [A-Za-z0-9_-]
  glCaller: 'falcon://<你的appid>/index'        // 可选，am 通道不可用时回跳目标
})
```

`glReq` 存在即强制选择模式：大图预览右下角出现选择按钮。用户点选择/取消后相册页自动收尾返回调用方（优先 `am.moveToBack` 下移自身，退回 `navTo(glCaller)`，最差普通 `finish()`）。

## 2. 轮询结果（HTTP，推荐）

```
GET http://127.0.0.1:18080/@file//userdisk/loli/datas/gl_ext_result_<glReq>.db
```

`/@file//` 后是**绝对路径**（双斜杠是前缀拼接，非笔误）；`/@file/` 旁路与端口占用者/rootPath 无关。

- `404` → 未完成，继续轮询（建议 400ms 间隔，5 分钟兜底超时）
- `200` → body 为 JSON 文本：

```json
{ "value": "/userdisk/Pictures/20261011_001234_567.jpg", "cancelled": false, "ts": 1760123456789 }
```

`value` 是所选图片的**绝对路径**（不含 `file://` 前缀）；`cancelled: true` 表示用户未选退出（含返回键/关页，页内 `onUnload` 补写，调用方轮询不会挂死）。

## 3. Shell cat 兜底（调用方有 Shell 时）

```sh
cat /userdisk/loli/datas/gl_ext_result_<glReq>.db
```

文件内容即上面的 JSON 文本。LoliMedia（尾9）的 `openGallery()` 就是 HTTP 优先 + Shell cat 兜底的双链路实现（`res/base.js`）。

## 实现备注

- 结果文件由相册页 `emitGalleryResult` 经 Datas.write 落盘，写前会 `registerChunkBridge` + 复用键盘链路的 `ensureKeyboardHttpResultService` 幂等拉起 HTTP 服务，因此即使 onLaunch 时机错过，首次外部调用也会把服务带起来。
- 灵动岛提示经 `pushDesktopNotification`（`_mergeKey: gl_ext_result`），连续调用合并计数，不刷屏。
- 收尾链路 `finishGalleryPage` 与键盘页 `finishKeyboardPage` 同款：**不 require('am')**（页面 require 未实现原生模块 = 加载即黑屏），只走 `$falcon.am` / `$falcon.$am` 探测。
