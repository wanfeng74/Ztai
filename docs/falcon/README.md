# Falcon / WalOS HaaS UI 文档与项目实现索引

> 这是本地整理版，不是官方网页的直接镜像。
>
> 官方资料来源：[docs.posc.net](https://docs.posc.net/)，提取日期：2026-09-13。
> 当前项目资料来源：本仓库代码、测试、交接文档和 `ui` 源码。

> **本副本说明（LoliAPP 仓库）**：这份文档包同时存在于「笔上 QQ」工程工作区的 `docs/falcon/`，
> 这里是随源码上传的**镜像副本**，**唯一事实源是笔上 QQ 工作区的 `docs/falcon/`**——不要只改这里。
> 在本仓库里，文中 `ui/`、`ui/src/...` 指本站点（计算器 / LoliAPP）源码；
> 文中 `server/`、`worker/`、`integrations/loliapp/` 指笔上 QQ 工程（不在本仓库）。
> 镜像与事实源的差异规则：把事实源中的 `source-loli/ui` 替换为 `ui`（本说明块除外）。
> 笔上 QQ 的现状、未实现清单与后续计划见 [笔上QQ-现状与计划.md](../笔上QQ-现状与计划.md)。
> 同步校验：在笔上 QQ 工作区运行 `npm run check:docs`（脚本 `scripts/check-falcon-docs-sync.mjs`，只读）。

## 这份文档包解决什么问题

本目录把 Falcon 小程序框架资料拆成可检索的 Markdown 文件，并把它和当前两个应用的实现放在同一张导航图上：

- **官方 Falcon 文档**：按官方侧栏保留 112 个页面，统一了标题、站内链接、路径占位符和来源标记。
- **笔上 QQ**：从 `server/`、`worker/` 和 `integrations/loliapp/overlay/` 中提炼客户端生命周期与路由、QQ 与 NapCat Worker、设备能力与验证边界。
- **计算器**：从 `ui` 提炼页面、按键、表达式引擎和权限入口，并说明它与笔上 QQ 接入包共用同一份 LoliAPP 检出与 `app.json` 的关系。
- **交叉映射**：把 Falcon API 和两个应用的代码位置、验证状态放在一起，便于从概念追到实现。

## 先看这里

| 目的 | 入口 |
|---|---|
| 了解 Falcon 是什么 | [Falcon 框架介绍](official/index.md) |
| 按官方章节浏览全部页面 | [官方文档目录](#官方-falcon-文档) |
| 查每个页面的官方 URL | [官方页面来源表](maps/官方页面来源表.md) |
| 了解笔上 QQ 的真实架构 | [Falcon 生命周期与路由](bixia-qq/Falcon生命周期与路由.md) |
| 了解计算器的当前实现 | [计算器说明](calculator/README.md) |
| 按 API 查项目代码 | [Falcon API → 计算器](maps/Falcon%20API到计算器.md) |
| 查看提取追溯资料 | [官方原始侧栏](official/_source/sidebar.md) · [封面页快照](official/_source/coverpage.md) |

## 推荐阅读路线

### 新接手 Falcon 开发

1. [文档介绍](official/aboutfile.md)
2. [简单上手流程](official/quick/simple.md) → [开发环境安装](official/quick/env.md) → [开发插件](official/quick/vscode.md)
3. [应用生命周期](official/app/life.md) → [全局&应用对象](official/app/global.md)
4. [前端基础组件](official/app/ui/base.md) → [通用样式](official/app/css/common/common.md) → [通用组件事件](official/app/event/common.md)
5. [系统级别 JSAPI](official/jsapi/system/system.md) → [页面导航](official/jsapi/system/falcon/nav.md) → [应用升级](official/jsapi/system/falcon/updater.md)
6. [模拟器介绍](official/app/simulator/intro.md) → [Chrome 调试](official/debug/chrome/chrome.md)

### 接手笔上 QQ

1. [Falcon 生命周期与路由](bixia-qq/Falcon生命周期与路由.md)
2. [QQ 与 NapCat Worker](<bixia-qq/QQ与NapCat Worker.md>)
3. [媒体、键盘与设备能力](bixia-qq/媒体键盘与设备能力.md)
4. [验证边界与未完成项](bixia-qq/验证边界与未完成项.md)

### 接手计算器

1. [页面与交互](calculator/页面与交互.md)
2. [表达式引擎](calculator/表达式引擎.md)
3. [暗码入口与权限边界](calculator/暗码入口与权限边界.md)
4. [源码映射](calculator/源码映射.md)

## 官方 Falcon 文档

下面的树是本地入口，链接均指向拆分后的 Markdown 文件；官方页面的来源 URL 和提取状态见[官方页面来源表](maps/官方页面来源表.md)。PStore 单列为站点附录，不等同于 Falcon 核心 API。

### 介绍

- [文档介绍](official/aboutfile.md)
- [Falcon 小程序框架介绍](official/index.md)
- [垂直产品演示效果](official/show.md)

### 快速开始

- [简单上手流程](official/quick/simple.md)
- [开发环境安装](official/quick/env.md)
- [更多支持](official/quick/addts.md)
- [开发插件](official/quick/vscode.md)
- [命令行工具](official/quick/commandline.md)
- [miniapp_cli 指令介绍](official/quick/cli.md)

### 应用开发

- [应用生命周期](official/app/life.md)
- [全局与应用对象](official/app/global.md)

#### UI 组件

- [前端基础组件](official/app/ui/base.md)
- [<div> 组件](official/app/ui/div.md)
- [<text> 组件](official/app/ui/text.md)
- [<image> 组件](official/app/ui/image.md)
- [<scroller> 组件](official/app/ui/scroller.md)
- [<image-frame> 组件](official/app/ui/image-frame.md)
- [<input> 组件](official/app/ui/input.md)
- [<textarea> 组件](official/app/ui/textarea.md)
- [<slider> 组件](official/app/ui/slider.md)
- [<richtext> 组件](official/app/ui/richtext.md)
- [<canvas> 组件](official/app/ui/canvas.md)
- [<lottie> 组件](official/app/ui/lottie.md)
- [<qrcode> 组件](official/app/ui/qrcode.md)
- [<modal> 组件](official/app/ui/modal.md)
- [<seekbar> 组件](official/app/ui/seekbar.md)
- [图片扩展功能](official/app/pic.md)

#### CSS 样式

- [通用样式](official/app/css/common/common.md)
- [盒模型](official/app/css/common/box.md)
- [Flexbox](official/app/css/common/flex.md)
- [Transition](official/app/css/common/transition.md)
- [Transform](official/app/css/common/transform.md)
- [线性渐变](official/app/css/common/line_grad.md)
- [阴影（box-shadow）](official/app/css/common/shadow.md)
- [其它基本样式](official/app/css/common/other.md)
- [文本样式](official/app/css/text.md)
- [字库配置](official/app/css/font.md)
- [CSS 单元](official/app/css/css-base.md)
- [CSS 动画](official/app/css/css-animation.md)
- [Less 支持](official/app/css/less.md)
- [CSS 切换与多主题](official/app/css/theme.md)
- [多分辨率自适应机制](official/app/css/css-screen.md)

#### 事件

- [通用组件事件](official/app/event/common.md)
- [页面跳转](official/app/event/jump.md)
- [全局事件](official/app/event/global.md)
- [模块事件](official/app/event/model.md)
- [左滑事件](official/app/event/touch.md)

#### 模拟器与模块

- [模拟器介绍](official/app/simulator/intro.md)
- [模拟器注意事项](official/app/simulator/attention.md)
- [如何使用页面模块](official/app/modelUse/use.md)

### JSAPI

#### 系统级别 JSAPI

- [系统级别 JSAPI](official/jsapi/system/system.md)
- [文件操作（fs）](official/jsapi/system/file_crypto/fs.md)
- [storage-kv 存储](official/jsapi/system/file_crypto/storage-kv.md)
- [SQLite 数据库](official/jsapi/system/file_crypto/sqlite.md)
- [zip 压缩与解压](official/jsapi/system/file_crypto/zip.md)
- [crypto 加解密](official/jsapi/system/file_crypto/crypto.md)
- [nav 页面导航](official/jsapi/system/falcon/nav.md)
- [应用和页面管理](official/jsapi/system/falcon/pages.md)
- [am 应用栈管理](official/jsapi/system/falcon/am.md)
- [pm 应用包管理](official/jsapi/system/falcon/pm.md)
- [updater 应用升级](official/jsapi/system/falcon/updater.md)

#### Walos 扩展 JSAPI

- [Walos 扩展 JSAPI总览](official/jsapi/bashi/bashi.md)
- [算法](official/jsapi/bashi/algm.md)
- [文件操作扩展](official/jsapi/bashi/file.md)
- [音视频](official/jsapi/bashi/mpp.md)
- [本地视频播放](official/jsapi/bashi/mplayer.md)
- [网络](official/jsapi/bashi/nm.md)
- [GPIO](official/jsapi/bashi/gpio.md)
- [串口](official/jsapi/bashi/uart.md)
- [MQTT](official/jsapi/bashi/mqtt.md)
- [HTTP](official/jsapi/bashi/http.md)
- [HTTP Server](official/jsapi/bashi/httpserver.md)
- [刷卡](official/jsapi/bashi/nfc.md)
- [身份证](official/jsapi/bashi/pid.md)
- [看门狗](official/jsapi/bashi/wdt.md)
- [时间](official/jsapi/bashi/time.md)
- [其它扩展](official/jsapi/bashi/misc.md)
- [WebRTC](official/jsapi/bashi/webrtc.md)

#### JSAPI 扩展方案与环境

- [JSAPI：hello 模块封装讲解](official/jsapi/ext/hello.md)
- [JSAPI：入参和解析](official/jsapi/ext/params.md)
- [JSAPI：如何编译](official/jsapi/ext/compile.md)
- [容器框架服务](official/jsapi/env/main.md)
- [容器全局信息](official/jsapi/env/global.md)
- [模拟器混入 mock JSAPI 代码](official/jsapi/mock_jsapi.md)
- [JSAPI 私有库与共享库使用说明](official/jsapi/jsapi_use_mode.md)
- [不同架构下私有库的 AMR 包方案](official/jsapi/arch.md)

### 开源案例

- [公版案例](official/opensource/case1.md)
- [智能闹钟](official/opensource/case2.md)
- [智能空调](official/opensource/case3.md)
- [时钟](official/opensource/case4.md)
- [智能手表](official/opensource/case5.md)
- [厂测案例](official/opensource/case6.md)

### 优化与调试

#### Chrome 调试

- [App 调试技巧](official/debug/chrome/app.md)
- [使用 Chrome 浏览器调试](official/debug/chrome/chrome.md)
- [DOM 节点调试](official/debug/chrome/dom.md)

#### 性能、内存与测试

- [性能调试分析](official/debug/performance/analysis.md)
- [卡片圆角性能损耗](official/debug/performance/loss.md)
- [内存泄漏分析](official/debug/memory/leak.md)
- [应用内存泄漏问题排查一](official/debug/memory/leak_screen.md)
- [Monkey 测试](official/debug/test/monkey.md)

### 系统环境与编译

- [系统配置](official/system_env_compile/sys_conf.md)
- [不同系统适配要求](official/system_env_compile/ui_fit.md)
- [Linux 系统库依赖](official/system_env_compile/linux.md)
- [设备预置包配置说明](official/system_env_compile/preset.md)
- [应用更新](official/system_env_compile/update.md)

### PStore 应用市场与授权 SDK（附录）

> 安全提示：本附录中的 `token-private.pem`、`token-public.pem` 和 `GITHUB_TOKEN` 只是官方示例里的文件名/环境变量名；本地整理没有包含任何密钥、令牌值或账号数据。

- [SDK 总览与命令表](official/pstore/README.md)
- [上手教程（免费与付费）](official/pstore/GUIDE.md)
- [协议与威胁模型](official/pstore/SPEC.md)
- [密钥文件说明](official/pstore/keys/README.md)
- [版本变更](official/pstore/CHANGELOG.md)

### FAQ

- [开发环境](official/faq/env.md)
- [配置 alias 目录别名](official/faq/alias.md)

## 笔上 QQ：当前项目实现

这里记录的是本仓库可以定位到的实现，不把桌面预览、构建成功或历史截图写成真机通过。

- [笔上 QQ 生命周期与路由](bixia-qq/Falcon生命周期与路由.md)
- [QQ 与 NapCat Worker](<bixia-qq/QQ与NapCat Worker.md>)
- [媒体、键盘与设备能力](bixia-qq/媒体键盘与设备能力.md)
- [验证边界与未完成项](bixia-qq/验证边界与未完成项.md)

关键边界：NapCat/QQNT 只运行在 Worker；笔端不持有管理员、Worker、NapCat WebUI 凭据或 QQ 密码（服务端也不保存任何 QQ 密码）。真实硬件、扫码后的 QQ 行为和最终 AMR 安装/升级仍按验证矩阵记录。

## 计算器：LoliAPP 宿主与笔上 QQ 接入包

计算器源码位于 `ui`。笔上 QQ 不是独立应用，而是挂在同一份 LoliAPP 检出上的 overlay 接入包
（事实源 `integrations/loliapp/overlay/ui/src/`），两者共用宿主 `ui/src/app.json` 页面配置。
以下文档说明计算器如何使用 Falcon UI 和导航能力，同时保留集成状态边界。

- [计算器总览](calculator/README.md)
- [页面与交互](calculator/页面与交互.md)
- [表达式引擎](calculator/表达式引擎.md)
- [暗码入口与权限边界](calculator/暗码入口与权限边界.md)
- [源码映射](calculator/源码映射.md)

安全边界：文档不保存明文暗码、哈希表、Token、Cookie、密码、私钥或设备原始串号；隐藏页面必须在目标页重新校验一次性上下文。

## 交叉映射与追溯

- [Falcon API 到计算器](maps/Falcon%20API到计算器.md)
- [官方页面来源表（112 页）](maps/官方页面来源表.md)
- [本次整理的设计记录](../superpowers/specs/2026-09-13-falcon-docs-integration-design.md)
- [官方提取侧栏快照](official/_source/sidebar.md)
- [官方封面页快照](official/_source/coverpage.md)

## 状态与维护约定

| 标记 | 含义 |
|---|---|
| `官方资料` | 来自已登录官方站点的页面快照，做过结构和链接整理；不代表当前固件行为已验证 |
| `代码存在` | 当前仓库可以定位到对应源码和调用链 |
| `自动化通过` | 有测试、契约、构建或静态检查证据 |
| `真机未验证` | 需要目标词典笔、Native Bridge 或真实设备节点 |
| `扫码后未验证` | 需要手机 QQ 和真实 NapCat 登录态 |
| `待确认` | 现有资料不足以证明结论 |

维护时遵循以下规则：

1. 官方页面内容以 `official/` 为拆分后的资料层；来源 URL 和提取日期保留在页面顶部。
2. 代码行为以仓库源码和测试为准；如果实现变化，先更新对应项目文档和本索引的链接/状态。
3. 新增或移除官方页面时同步更新[官方页面来源表](maps/官方页面来源表.md)和本目录树。
4. 项目自身的示例路径、Token、密码和私钥只能以占位符出现；官方页面中保留的 `/home/walos` 仅表示厂商设备工作目录，不代表本机路径或秘密。

## 单一事实源与镜像

本目录（笔上 QQ 工作区 `docs/falcon/`）是 Falcon 文档包的**唯一事实源**。

计算器仓库里另有一份**镜像副本** `loli/docs/falcon/`（随源码上传，便于在计算器仓库内直接翻阅）。
两份不是各管一半，而是「改事实源 → 同步镜像」的单一方向：

| 事实源 | 镜像 | 适配规则（事实源 → 镜像） |
|---|---|---|
| `docs/falcon/**`（127 份） | `loli/docs/falcon/**` | ① 所有文件：把表示计算器源码目录的前缀（事实源里写作 `source-loli` + `/ui`）替换成 `ui`（路径措辞按镜像所在仓库调整）；② `README.md` 额外在「当前项目资料来源」段后插入镜像说明块 |
| `docs/笔上QQ-现状与计划.md` | `loli/docs/笔上QQ-现状与计划.md` | 交接报告相对链接改指工作区：`](交接报告-2026-09-20.md)` → `](../../docs/交接报告-2026-09-20.md)` |

**校验（只读，退出码 0 = 同步，1 = 漂移）**：

```powershell
npm run check:docs     # = node scripts/check-falcon-docs-sync.mjs
```

**同步镜像**（改了事实源之后执行，会写 `loli/docs/`）：

```powershell
node scripts/check-falcon-docs-sync.mjs --sync
```

比较前会去掉 UTF-8 BOM 并把 CRLF 归一成 LF，所以**换行符差异不算漂移**
（当前 `loli/` 仓库没有 `.gitattributes`，镜像侧是 CRLF，这是已知且可接受的）。
除上面两条适配规则外，镜像必须与事实源逐字一致；只在一侧出现的文件也算漂移。
改了 `docs/falcon/` 就应同步 `loli/docs/falcon/` 并跑一次 `npm run check:docs`。
