# 笔上 QQ × LoliAPP（计算器）现状与计划

> **时效**：2026-09-20 现状稿（**取代** 2026-09-13 基线稿），2026-09-25 按「设备即身份 + 网站本站账号密码」补记。
> **资料类型**：项目现状整理 + 主人计划逐条对账。
> **事实来源**：LoliAPP 检出（本仓库 `ui/` 源码 + 改造提交）、笔上 QQ 工程（`server/`、`worker/`、`integrations/loliapp/`、`test/`）、
> 构建与装机记录、生产探测输出。**不引用旧文档措辞**。
> **标记口径**：
> `已实现` = 源码 + 调用链存在；`自动化通过` = 有新鲜测试/静态校验证据；
> `真机未验证` = 需要目标词典笔或人眼看屏幕；`受上游阻塞` = 客户端已实现但本环境 NapCat 侧不工作；
> `不做` = 已确认无接口或超出本仓库边界，并写明原因。

## 0. 一句话结论

**计算器（LoliAPP）侧的笔上 QQ 改造已经全部落地到源码，并五次装机验证。**

主流程真机跑通（有直接证据）：
**自动登记设备（不输账号密码）→「自由部署 / 官方部署」二选一 → 官方分支：部署官方实例 →
部署页里扫码登 QQ（NapCat）→ 实例通道 WebSocket → 聊天页消息同步**。

（2026-09-25 起：**独立的账号登录页已整条删除** —— 设备即身份，`apps_qqbot_login` 不再存在；
没有有效会员时一律先给二选一，历史记录中的"QQ 号+密码登录"属于当时的真实流程快照。
同日起：**网站登录改用「QQ 号 + 用户在笔上自设的本站密码」**（`POST /api/v1/auth/site/login`，
会话 30 天），密码**只能在笔上**设置/修改（`POST /api/v1/account/credentials`），网站不做设置与找回；
设备端两套登录（`/api/v1/auth/qq/password-login`、`/api/v1/auth/qq/start` + `/auth/qq/poll`）
与网站旧登录（`/api/v1/auth/account/password-login`）一律 **404**；独立设备端应用 `device/` 已整目录删除。）
阶段 4 的七项消息体验问题（离线未读 / 消息遗漏 / 图片 / @ 与引用 / 长句 / 撤回 / 视频与转发）全部改完并装机；
阶段 5 的搜索、关闭会话、群管理、表情包、加好友、拍一拍、长按菜单、QQ 空间、群相册也都进了包。

**还没做完的三块**（都不是「忘了写」，而是各有明确原因）：

1. **NapCat 数据包后端不可用**导致群公告 / 群签到 / 群精华 / 群相册 / 拉历史 / 发说说在本环境一起失败——上游问题，客户端只能翻成人话如实报错；
2. **画面观感需要人眼看屏幕**（C1 未读分界线、C2 图片、C3 展开全文、C4 撤回角标、C5 视频首帧）——AI 侧无法替代；
3. **上游分叉**：本仓库锁在 v1.14.27，官方 `stable` 已到 v1.14.85，中间 45 个提交尚未对齐（详见 §4 阶段 1）。

## 1. 范围与仓库边界

### 1.1 本项目（「笔上 QQ 接入计算器」）由两半组成

| 半边 | 在哪里 | 内容 |
|---|---|---|
| **计算器宿主 + 笔上 QQ 集成码**（**本仓库**） | `LoliAPP` `stable` 分支（本地检出 `loli/`） | `ui/` 全部前端源码：计算器本体 + 被接入的 QQ 客户端（`ui/src/pages/apps/qqbot*`、`ui/src/res/qq-*.js`） |
| 笔上 QQ 工程 | `D:\DSH\工作区\笔上QQ`（工作区仓库） | `server/`（控制面）、`worker/`（NapCat 运行体）、`integrations/loliapp/`（接入包）、`test/`、`docs/` |

**本仓库看不到** `server/`、`worker/`、`NapCat`——它们不在 LoliAPP 里，只在笔上 QQ 工程里。

### 1.2 改造是怎么落进本仓库的

改造**不是**手改 `ui/src` 就完事，而是走「overlay 快照 + 合并脚本 + 校验」的可复现闭环：

```text
笔上 QQ 工程 integrations/loliapp/overlay/**   ← 接入后的完整文件快照（唯一事实源）
        │  node scripts/apply-loliapp-merge.mjs --target <LoliAPP 检出>
        ▼
本仓库 ui/src/**                               ← 快照落位 + app.json / desktop.vue 两处定点改写
        │  node scripts/apply-loliapp-merge.mjs --target <dir> --check   （只读，退出码 0 = 一致）
        ▼
      校验通过
```

- `qqbot.vue` / `qqbot.js` 相对上游改动过大，从 2026-09-13 起**整文件进 overlay**，不再用锚点逐处改写
  （锚点找不到时脚本**直接报错退出**，绝不静默漏改）。
- 改了本仓库的这几个文件后，**必须回灌 overlay 并重跑 `--check`**，否则接入包与真实产物分叉。
- 当前 overlay 共 **22 个文件** + `ui/src/app.json`、`ui/src/pages/index/desktop.vue` 两处定点改写。

### 1.3 与上游的关系（重要）

| 项 | 值 |
|---|---|
| 上游仓库 | `Loliyer520/LoliAPP` |
| 本地分叉基线 | `a3240273`（v1.14.27，2026-09-13 锁定） |
| 本地 `stable` 领先基线 | **45 个提交**（笔上 QQ 改造 + 上游摘取） |
| 上游 `stable` 当前 | `a494480e`（**v1.14.85**，2026-09-19） |
| 版本号策略 | **每次构建 +0.01**（主人 2026-09-24 要求）；**只有一个事实源** `integrations/loliapp/overlay/ui/src/res/version.js#nowVersion`（本次实测 **1.14.148**），回灌脚本同步进 `ui/package.json`（决定 AMR 文件名与包内 `manifest.version`） |

> ⚠️ **风险**：真机上 LoliAPP 宿主会弹「发现新版本 v1.14.85 → 立即重启」。**绝不能点**——
> appid `8001687764241342` 就是 LoliAPP 本体，官方包一旦装上会把集成的笔上 QQ 整个覆盖掉。

## 2. 已经实现（本仓库可核验）

### 2.1 接入层与流程页

新增文件（全部在 `ui/src/`）：

| 文件 | 作用 |
|---|---|
| `res/qq-account.js` | **对接层（唯一入口）**：唯一服务地址、旧地址迁移、匿名设备登记、设备会话读写、入口状态机、实例通道 URL、REST 客户端、存储适配、自有接入与模式选择 |
| `res/qq-device-id.js` | **稳定设备 ID 来源链**：`/var/lib/dbus/machine-id` → `/proc/cpuinfo` 的 `Serial` → 原生 wlan0 → `/sys/class/net/wlan0/address` → `ip link show wlan0`；**明确不含** `/proc/sys/kernel/random/uuid`（每次读都变） |
| `res/qq-message-archive.js` | 聊天记录本地归档：热区截断、分页回读、消息合并去重、**防写短护栏** |
| `res/qq-legacy-merge.js` | 一次性把多账号遗留的 `acct_<qq>_` 前缀键单调合并回裸键（宿主无 `keys()`，只能做在读取端） |
| `res/qq-unread.js` | 离线未读：已读游标、未读分界、加载进度、真已读回执 |
| `res/qq-seq.js` | 同步游标与**跳号判定**（跳号不推进游标，触发补拉） |
| `res/qq-media.js` | 媒体 URL 解析：容器内路径、视频首帧（QQ Thumb 小图）、转发媒体、过期 rkey 换新链接、显示副本/缩略图/降采样 |
| `res/qq-parts.js` | 消息 parts 派生缓存：按「消息对象 + 源数组身份」缓存正文/引用段 |
| `res/qq-text.js` | @ 显示名优先级（群名片 > 群昵称 > 好友昵称 > QQ 号）、引用摘要 |
| `res/qq-qzone.js` | QQ 空间发说说（`ugc_right` 枚举、指定好友、图片来源白名单） |
| `res/qq-follow.js` | 跟随滚动合并器：短窗口内多次回底请求合并成一次 |
| `res/qq-diag.js` | 诊断环形缓冲：内存优先 + 节流落盘 |
| `res/version.js` | **版本号唯一事实源** `nowVersion`：决定桌面卡片 / 设置页显示的版本，回灌脚本同步进 `ui/package.json` |
| `pages/apps/qqbot/entry.vue` | 设备优先状态机：自动登记 → 二选一 →（官方）账号密码 / 会员 / 官方实例 → 进聊天（命中完整快照先进聊天页再后台校验） |
| `pages/apps/qqbot/signup.vue` | **本站账号密码设置页**（`apps_qqbot_signup`）：QQ 号 + 密码 + 二次确认；只有官方部署这条路会进 |
| `pages/apps/qqbot/shop.vue` | 购买/续费：套餐、微信/支付宝下单、付款码轮询、用户网站二维码 |
| `pages/apps/qqbot/deploy.vue` | 部署：无实例则建、有实例刷新二维码、QQ 不一致拒绝进入、本地重编码二维码；扫码被风控反复拒绝时可用「重置实例数据」自救（警告确认 → 服务端强制 60 秒冷却，期间不出码） |
| `pages/apps/qqbot/panel.vue` | 账号面板：账号/会员/实例/订单/发票 + 跳转入口 |
| `pages/apps/qqbot/mode.vue` | 选择接入方式：自有 NapCat（自由部署）/ 官方服务（官方部署） |
| `pages/apps/qqbot/custom.vue` | 自有接入配置：正向 WS / 反向 WS 两种协议 |

改写文件：

| 文件 | 改了什么 |
|---|---|
| `pages/apps/qqbot.vue` | 聊天主页面：连接层改走账号会话派生的 `/i/<instanceId>/ws`；会话/群/联系人三栏、搜索、消息渲染、群工具、设置 |
| `res/qqbot.js` | 消息引擎：归档落盘、批量历史合并、游标、已读回执、存储读回解析、写放大诊断 |
| `src/app.json`（定点改写） | 注册流程页 `apps_qqbot_entry/signup/shop/deploy/mode/custom` + 原有 `apps_qqbot_panel`；**已删除的账号登录页 `apps_qqbot_login` 由合并脚本强制移除，出现即校验失败** |
| `pages/index/desktop.vue`（定点改写） | 桌面「笔上 QQ」入口 `apps_qqbot` → **`apps_qqbot_entry`**（先进状态机）；并记录 bridge 就绪与点击时刻用于启动诊断 |

> **历史备注**：2026-09-24 曾在 `src/app.js` 定点注入 `exposeNativeBridgeToPages()`；2026-09-25 真机证明
> 该固件的 app 级作用域拿不到 bridge，注入**已整个撤掉**（定点改写从三处回到两处），
> 页面级静态 `require('bridge')` 才是正路。

状态机函数（都在 `qq-account.js`）：`decideModeRoute`、`decideCustomStep`、`decideDeviceEntry`、
`decideCachedEntry`、`shouldAutoNavigate`、`describeInstanceState`
（`decideEntryStep` / `shouldStartQqLogin` 已随账号登录一起删除）。

### 2.2 聊天主页面能力（`pages/apps/qqbot.vue`）

| 分组 | 已实现 |
|---|---|
| 三栏与搜索 | 消息 / 群 / 联系人三栏；顶栏搜索按**名称与号码**过滤三区（`filteredChatList` / `filteredGroupList` / `filteredFriendList`） |
| 消息渲染 | 文本、`@`、引用、图片、系统表情 `face`、商城表情 `mface`、语音 `record`、视频、文件、合并转发、**未知段兜底不崩** |
| 消息菜单 | 长按弹任务栏：回复 / 复制 / 转发 / 撤回 / **展开全文** / 诊断（点击也保留，防长按不灵） |
| 群工具 | 群成员列表（全部 / 群主 / 管理，带角色与头衔）、群签到、群公告、群精华、群相册 |
| 会话设置 | 指定会话拉取历史记录、**关闭会话**（新消息自动恢复）、灵动岛提示开关、自有服务器推送开关 |
| 账号与服务器 | QQ 空间发说说、连接 / 重新连接 / 断开（本机账号列表与「＋添加账号」已随多账号能力删除） |
| 个人资料页 | 头像 / 昵称 / QQ 号 / 连接状态、好友与入群申请面板（同意 / 拒绝）、设置 |
| 图片查看器 | 缩放、复位、**保存到相册** |
| 后台运行 | 后台模式（退出保持连接）、灵动岛全局开关 + 逐会话开关 |

### 2.3 阶段 4「消息体验」七项（C1–C7）——全部已实现并装机

| 项 | 状态 | 关键实现 / 证据 |
|---|---|---|
| C1 离线未读 | `已实现`，画面待主人复看 | `res/qq-unread.js` + 已读游标 + 常驻分界线「以下为未读消息（共 N 条）」；已读回执走 `wsSendRaw`（有真实返回值，不再 fire-and-forget 误判） |
| C2 图片概率不显示 | `已实现` + `自动化通过`，装机后画面待主人复看 | ① 宿主 `<image>` 加载 QQ rkey 直链**既不触发 `load` 也不触发 `error`**（同 URL 用设备 curl 是 200 + 合法 JPEG）→ 改成**先落盘 `/userdisk/loli/qqbot-media` 再用 `file://` 渲染**，未下好先退回直链 + 退避重试 + 可点占位。② 2026-09-24 真机取证（主人报「图片位置只有一个黑框」）：rkey 过期后 CDN 回 **HTTP 400 + 70 字节 JSON**（`retcode -5503007 download url has expired`），宿主 `downloadFile` 只认「传输结束」照样报 `done`，脏报文被当图片落盘并记成缓存成功 → 空框且无提示；设备 282 个缓存文件里 91 个 70 字节、26 个 0 字节、2 个 120 字节（`{"ok`）全是这类脏数据。现落盘后**验货**（`mediaFileLooksUsable`：≥128 字节 **且** JPEG/PNG/GIF/WEBP 魔数之一），不合法就删文件 + 显式判失败 → 至少出现「图片加载失败，点击重试」占位；**rkey 过期后重新取链**（NapCat `get_image` 换新直链）仍属未实现 |
| C3 @ 与引用 / 长句 | `已实现` | @ 走「群名片 > 群昵称 > 好友昵称 > QQ 号」；引用单行摘要 + 截断；长句折叠 + 任务栏「展开全文/收起」 |
| C4 撤回 | `已实现` | `applyRecallMark` **只加标记不覆盖原文**；气泡角标 + 会话列表预览「[已撤回] 原文」 |
| C5 视频 / 转发 | `已实现` | NapCat video 段 `url` 是**容器内路径**，改由控制面 `/api/v1/media/instance-file` 转发；封面直接取 QQ 自存的 `Video/<月>/Thumb/<md5>_0.png`（生产取证），不下载整段视频 |
| C6 消息遗漏 | `已实现` + **真机链路证据** | 跳号时游标停在上一个连续序号并补拉；`live-napcat-message-gap.mjs` 生产实跑 `sent 4 / received 4 / missing []`；设备诊断环实测游标 276 → 280 吸掉 4 条 |
| C7 聊天记录被写短 | **根因定论 + 已缓解** | 设备探针实测：16 个消息键全是**字符串形态**，旧代码当空表写回（144 → 3）。现 `loadMessagesFromDB` 解析字符串 + 归档防写短护栏 + `write_skip`；三次装机**逐键对比 0 键丢失**。**修复前已被写短的历史本地找不回**，只能靠服务端 `messageLog`（保留 7 天）按游标补拉 |

### 2.4 多账号（一支笔多个 QQ）—— 已删除

> ⚠️ **该能力已彻底删除。** 客户端账号表、`acct_<qq>_` 按键前缀隔离、设置页「本机账号（N 个）」切换、入口页「先选账号」**全部移除**；历史 `acct_<qq>_` 键改由 `res/qq-legacy-merge.js` **单调合并**回裸键（数组取并集、对象按 `updatedAt`／缺失退 `seq` 取更新一方、数字取较大、未知形状保守保留裸键），其它账号的 `acct_<其它QQ>_*` 键原样保留，`acct_*` 历史键**永不删除、永不新写**（当备份留着）。服务端恢复严格口径：**一台设备只能绑一个 QQ**——设备登记换 QQ 返回 409 `DEVICE_QQ_MISMATCH`，同一个 QQ 绑到第二台设备返回 403 `INSTANCE_BOUND_TO_OTHER_DEVICE`；管理台实例行新增「解绑/改绑设备」补救入口（`POST /api/v1/admin/instances/:id/rebind`）。权威记录见 `docs/product-scope-one-qq-per-device.md`。

**以下为已删除能力的原始记录（保留作历史）：**

- 服务端账号唯一键 `(deviceId, qqUin)` + 实例按账号隔离；
- 客户端**按键隔离** + 旧数据惰性迁移（`ob_legacy_owner` 只允许一个账号认领旧数据）；
- 宿主不提供 `keys()` 时**主动退化为单账号**并在诊断环留 `account_scope_skipped`——宁可先不做，也不让历史看起来丢了；
- **真机验证**：`ob_accounts`、`ob_legacy_owner`、`acct_<qq>_` 命名空间键（11 → 19 → 20 → 33）出现，装机前后 **0 键丢失**。

> **现状说明**：上面提到的 `account_scope_skipped`、`ob_legacy_owner`、惰性迁移等具体行为**都已不存在**（随多账号能力一起删除）；回迁后的真机存储表现需重装 AMR + 重启运行时，**待验证**。

### 2.5 自有接入（给自己有服务器的用户）

`mode.vue` + `custom.vue` + `qq-account.js` 里的 `decideModeRoute` / `decideCustomStep`：

- **正向 WS**：填 NapCat 地址 + token → 验证并连接；
- **反向 WS**：客户端生成一次性接入地址（token 只显示一次）→ 填进 NapCat `websocketClients.url`；
- 设备**不保存**用户 NapCat 的令牌；连接凭证在设备令牌为空时回退用账号会话令牌；
- 目前**只有自有通道**执行限速（官方服务不受限），生产实测 `tier=throttled` / `tier=official` 两档都验过。

### 2.6 对接层与安全边界

| 边界 | 实现 |
|---|---|
| 唯一服务地址 | `https://qq.tesbin.top:10002`（`QQBOT_SERVER_BASE_URL`）；旧的无端口地址 `https://qq.tesbin.top` 由 `normalizeBaseUrl` 自动迁移 |
| 第三方中转域名归零 | `ui/src` 内 `relay.loliyo.cc` / `relay.loliyc.com` **0 命中**（`apply-loliapp-merge.mjs` 每次校验） |
| 明确保留 | `q1.qlogo.cn` / `p.qlogo.cn`（腾讯官方头像 CDN）；`res/base.js` 里的 `auth.loliyc.com` 等属 **LoliAPP 其他应用**，不在笔上 QQ 范围 |
| 设备不持有 | Admin Token、Worker Token、NapCat WebUI Token、QQ 密码一概不进设备存储 |
| 包内可核验 | `verify-loliapp-amr.mjs` 断言包内 `baseUrl` 与 `accountEntry` |

### 2.7 卡顿与图片加载治理（2026-09-24，主人反馈「上下滑动非常卡、图片加载很慢」）

真机取证（`adb` + 设备 9307 端口 DevTools + 存储快照对比，均为 2026-09-24 实测）：

| 证据 | 数值 |
|---|---|
| `miniapp` 进程 CPU | 20 秒内 2881 jiffies ≈ **1.4 个核**持续在烧（tid 274 占 7.0s、3614 3.8s、1146 3.8s、813 2.4s） |
| 存储写放大 | `preferences.json` 2.19MB，**60 秒内被整份重写 54 次**（≈118MB/分钟）——宿主「写一个键 = 整份重写」 |
| 放大来源 | 每条消息触发 3 条 `legacy_migrate` + 1 条 `write` + 若干诊断写；`ob_store_diag`（4.9KB）/`ob_sync_diag`（1.4KB）两个诊断环**每条事件写一次** |
| 空闲网络 | 仅 ~17.6KB/s，排除网络饱和 |
| 其它 | 消息行头像是 **640px** 远程大图（显示框 32px）；图片每次渲染都重新下载（切会话清空内存缓存）；`_imgFetchActive` 只涨不落 → 每张图被错开 1.2s |

修复（源码唯一事实源仍是 `integrations/loliapp/overlay/`，已回灌 `loli/`）：

| 项 | 做法 |
|---|---|
| legacy 回迁不再每次读都回写 | `res/qq-legacy-merge.js`：裸键已含 acct_ 全部条目时保持裸键原顺序直接返回（旧实现按 acct_ 顺序重排 → 「结果≠裸键」永真 → 每读必写整份存储）；并给每个键加「本会话已处理」标记（acct_ 是冻结备份） |
| 诊断不再按事件写存储 | 新增 `res/qq-diag.js`：内存环形缓冲 + 60 秒节流落盘，页面隐藏/销毁立刻落盘；键名与字段不变，真机读法不变 |
| 跟随滚动风暴 | 新增 `res/qq-follow.js`：150ms 窗口内多次回底合并成一次（强制跟随仍立即执行） |
| 图片不再重复下载 | `res/qqbot.js`：落盘前先验货复用设备上已有的同名缓存文件；`_imgFetchActive` 改成进函数 ++/出函数 --，所有出口统一释放 |
| 头像成本 | 消息行/会话列表/群成员列表头像由 `s=640` 降到 `s=140`；连续消息的头像用 `v-if` 不渲染（旧实现 `opacity:0` 仍会去下载） |

**第二轮（2026-09-24 晚，主人：「消息一多就卡，只要消息少都不卡」）** —— 卡顿量与**渲染行数**成正比，与后台 CPU 无关。定位到两处：① 每行每渲染要跑 ~10 次 `getReplyParts`/`getBodyParts`（每次新建数组 + 全量过滤 parts），叠加 3 次 `isMessageGroupContinuation`（内部再各取 2 次 `getBodyParts`）；② 未读多时旧逻辑把渲染窗口抬到**未读条数**（99+ 未读 → 进会话就渲染上百行）。修复：`res/qq-parts.js` 按「消息对象 + 源数组身份」缓存正文/引用段（源数组换了自动失效）；`QQBOT_MSG_UNREAD_RENDER_MAX = 80` 给初次渲染封顶，未读起点落在窗口之前时 `res/qq-unread.js#unreadDividerVisible` 把分隔线钉在窗口顶部（信息不丢、行数有界）。装机 `修复消息卡顿.amr`（v1.14.88）。**仍待做**：列表不做虚拟化（Weex `<list>/<cell>`），「加载更多」之后行数仍可继续增长 —— 这是下一轮唯一的已知结构性卡顿源。

**第三轮（2026-09-24 晚，主人：「在图片页面还是卡，哪怕只有一张图」）** —— 与消息条数无关的**单图**卡顿，根因是**存的是 QQ 原图**：抽样两张缓存是 **3072×4096（12.6MP，未压缩位图约 48MB）** 与 9.4MB 的 JPEG，笔屏只有 936×280、可用内存 229MB（free 曾低到 11MB）；316 个缓存文件里 39 个 >1MB、目录共 156MB。修复：`res/qq-media.js` 新增 `mediaOriginalSiblingPath` / `mediaDownscaleFilter` / `MEDIA_DOWNSCALE_MIN_BYTES`，`qqbot.js#_useMediaDisplayFile` 在**落盘与复用两条路径**上把 >256KB 的图用设备自带 ffmpeg 生成「不超过屏宽」的显示副本供渲染，原图改名 `<名>.orig.<ext>` 保留（`saveViewerImage` 存相册时优先用原图）。设备实测：12.6MP → 936×1248/269KB 耗时 **852ms**，`sh -c '... &'` **9ms 返回**（不阻塞 UI），产物 1 秒内就绪。护栏：已有 `.orig` 兄弟即视为显示副本，**不重复降采样**。已缓存的大图会在首次渲染时逐个换副本（每张约 0.9 秒，仅一次）。

**第四轮（2026-09-24 深夜，主人：「有图片还是卡」）** —— 第三轮的降采样是**被动**的（只有图片被渲染过一次才转换），存量里几十张原图永远轮不到。补齐 `_startMediaDownscaleSweep`：进聊天页后台用 `find` 扫描存量，串行把每张换成屏宽显示副本（间隔 1.5 秒、单会话上限 120 张、5 分钟内不重复扫），原图全部保留为 `.orig`。设备实测（AI 直接观测）：`.orig` **4 → 92**、>1MB 未处理 **39 → 3**（剩下 3 个是故意跳过的 mp4）、显示副本中位数 **65KB**。这一轮同时抓出三个真机 bug：① `fileExistsOnDevice` 是永不失效缓存，显示副本丢失时误判"已降过"→ 渲染不存在的路径（真机出现 1 张坏图）；② 扫描命令的一行 `for/case/|` 语法经宿主 `shell.exec` 会报 `unexpected "("` 并**静默返回空**，清扫一次没跑且零诊断；③ 清扫只探测前 3 个候选就收工（`find` 开头多是已降过的副本）→ 剩下 22 张原图永远排不到。三者都已修复并补了对应诊断与测试。

**第四轮补修（2026-09-24，主人：「你截图看看，图片呢？」）** —— 聊天页里图片变成灰白空框且**永久不恢复**。定位：不是文件问题（101 个显示副本全部有效、0 缺失），是**渲染卡住** —— `miniapp_cli start desktop` 再进聊天页，同一张图立刻正常。根因是第三/四轮的转换用 `mv` 把原图挪走，正在显示的 `<image>` 在那一瞬间找不到文件即变灰白，而 `src` 未变，Weex 不会自动重载。修复：`mediaDownscaleTempPath` + **cp 备份 → ffmpeg 写 `.down.jpg` → 原子 `mv` 换入**，显示路径全程有效；设备实测 13.2MB 原图转换窗口内**空档 0 次**。装机 v1.14.95。

**第五轮（2026-09-24 深夜，主人：「我上下滑动聊天页面不跟手，不是卡顿问题」）** —— 主人同时勾选四种表现：响应发涩 / 被拽回底部 / 滑动中跳一下 / 只有消息多或有图的会话犯。核查结论：滚动容器上**没有任何 `@scroll`/手势 JS**，所以逐帧 JS 开销不是主因。修了两处：① **被拽回底部** —— 自动回底原先只靠「锚点距视口 >150px」的启发式，在底部附近（<150px）任何新消息/图片加载都会立刻回底；改为 `<scroller @scroll="onMsgScroll">` 用事件自带的 `contentOffset`/`contentSize` 精确判断（零额外重渲染，只在状态变化时写响应式），`msgAtBottom === false` 时非强制回底一律按住；② **每帧成本** —— 32~84px 显示框的头像全都在请求 640×640（1.6MB 位图/张，一屏 30 行几十 MB），9 处全改 140。已排除：启动罩子 `v-if` 默认 false、200ms 音频计时器空转、滚动容器无嵌套。**下一步**：消息列表虚拟化（主人已同意），减少每帧视图数。

**第五轮续（2026-09-24，主人：「你截图看看，图片呢？」）** —— 截图确认：灰白空框不是文件丢失（101 个显示副本全部有效），而是**渲染卡住**：上一版降采样先 `mv 原图 → .orig`，正在显示的 `<image>` 那一瞬间找不到文件即变灰白，`src` 未变则 Weex 不会重载（退出重进才恢复）。改成 `cp` 备份 + 写 `.down.jpg` + 原子 `mv` 换入，设备实测 13.2MB 原图转换窗口内**空档 0 次**（v1.14.95）。随后顺藤查出**真正主因**：媒体缓存 360 张里有 **106 个脏文件（约 30%）** —— 70 字节的 `download url has expired` 报文与 0 字节空文件，因为"复用分支不删、超时分支不清"而长期存活，渲染回退到过期直链后宿主既不 load 也不 error → **永久空白框**。修复：脏缓存即删 + 显式 `imgFailed`（可点重试）+ 存量清理（`ob_media_junk_last` 实测 `removed:49`，脏文件 67 → 20）。**根因仍在**：QQ CDN rkey 过期需要在失败时向 NapCat 取新链接（服务端/协议改动，未做）。

**第六轮（2026-09-24 深夜，主人：「只要一加载图片就会卡…你必须让图片加载后不再占用资源」）** —— 真机量化定位：气泡显示框只有 **160×160**（表情 108×108），却渲染**屏宽显示副本**（抽样 **1216×1946 ≈ 2.37MP ≈ 9MB 位图/张**）→ 一屏 20~30 张 = **180~270MB**；进程 **VmRSS 实测 656~723MB**、malloc 已用 115MB。宿主没有可用释放接口：`miniapp_cli trimImageCache` 在这个固件里返回 `TODO`（实测 RSS 不降）。修复：**气泡新增 320px 缩略图 tier**（`MEDIA_THUMB_WIDTH` / `mediaThumbPath` / `_ensureMediaThumb`）：气泡 `:src` 走 `imageThumbSrc`（渲染期只读内存映射、不做 shell 探测；生成完成后 `$set` 换图），查看器点击走 `imageViewerSrc`（大图）。同一张图 **9MB → 0.65MB（小 14 倍）**，缩略图平均 22KB；存量 233 张按同一命令预生成（合计 5.2MB）。真机又抓出自己一个 bug：临时产物 `.part` 结尾时 ffmpeg 推断不出输出格式，必须显式 `-f mjpeg`。**仍待做**：列表虚拟化 —— 只有"离屏行不存在"才能真正释放离屏图片位图，这是"加载后不再占资源"的最后一环。

**第六轮补记（2026-09-24，列表虚拟化的失败尝试）** —— 为让"离屏行的图片位图被释放"，把消息列表从 `<scroller>` + 全量 `v-for` 改成 Weex 原生回收的 `<list>/<cell>`：构建无模板报错（`ok:true`、无非 `<list>` 相关告警），但装机后**整页空白** —— `Page(apps_qqbot) Elm=0`（此前 678~715）、截图仅 1747 字节，判定宿主运行时**没有注册 `list`/`cell`**，模板渲染整体失败。已回滚模板、重装并验证恢复（`Elm=423`、页面完整），装机版本 v1.14.105（功能等同 v1.14.103）。**结论：本机不能走 `<list>` 做虚拟化**，只能在 JS 侧做窗口化（只渲染最近 N 行 + 分页），或先验证其它候选容器。

**第七轮（2026-09-25，主人：过期 rkey 取新链接 + 「重新下载」按钮 + 视频秒级打开）** —— ① **过期 rkey 换新链接**：客户端本来就能用自己的 OneBot WebSocket 直接调 NapCat（`wsSendRaw({action,params,echo})` 按 `echo` 前缀配对回包），所以**不用改服务端**。新增 `requestNapCatAction`（超时/发不出去都回调 null，不假装成功）→ `refreshImageUrl`（`get_image`）→ `resolveNapcatMediaUrl`：回包给现成直链就直接用，给**容器内路径**（`/app/.config/QQ/...`）就经控制面 `GET /api/v1/media/instance-file` 转发成带凭据、支持 Range 的 https（**不过期**）。图片段补存 NapCat 的 `file` 标识（原来被丢掉，等于无从换地址）；`retryImage` 改成**先换新地址再下载**（换不到才回退原直链）并先删坏缓存；界面在失败占位里加了可点的**「重新下载」**按钮。纯逻辑抽到 `qq-media.js#isContainerMediaPath / mediaInstanceFileUrl / pickNapcatMediaSource`（图片与视频共用一份 URL 实现）。② **视频秒级打开**：旧流程是先把**整包**下完才播（缓存里见过 20.7MB 的 mp4）；而 `tools/video.vue#preparePlaybackPath()` 本就会把非本地路径交给原生 `Video.getProxyUrl()` 做本地代理、边下边播。改成**直接把地址交给播放页**（本地已有缓存时仍优先本地）。

**待做（主人 2026-09-25 新要求）· 离线未读同步重构**：① 设备端掉线重连后**约 2 秒内**完成离线消息同步；② 用户在设备端**读过的消息**（打开当前消息列表后把该列表里的消息全部标记为已读）在重连后**不再拉取**，只新增未读；③ 拉未读时**全屏**显示「正在获取未读消息，共 X 条，已获取 Y 条」。现状：客户端有全局 `ob_msg_cursor`（seq）+ 服务端 `device_ready → message_sync_request` 游标补拉，以及每会话的已读游标 `ob_read_<type>_<id>` 与未读分界线 `locateUnreadStart`；重构要点是把"拉取"从全局 seq 改成**按会话读游标过滤**（已读的直接跳过、不进列表），并把未读进度从列表内的一行升级为全屏遮罩。

**装机与实测（2026-09-24，`修复卡顿.amr` = v1.14.86，sha256 `cf3003eb…`，A/B 槽 `b/`）**：
同一账号、同一页面下 CPU 由 **811 → 154 jiffies/20s（−81%）**；设备端 `ob_store_diag` 环形 40 条覆盖的时间由 ~50 秒拉长到 **118.4 秒**，`legacy_migrate` 由**每条消息 3 条**降到**每 2 分钟 1 条**，`ob_sync_diag` 由常满 20 条降到 5 条；图片缓存目录 30 秒内 **0 变化**（旧版每次渲染都重下）。
另有一条与旧记录冲突的实测事实：**A/B 装机 + `miniapp_cli start` 之后新代码即时生效**（`miniapp` 进程 PID 不变，但页面已用新槽位的 bundle；本次与图片修复那次都可由设备端行为变化证伪「必须重启运行时才生效」）。仍需 `adb reboot` 的情况没人验证过，且规则上禁止。

**未验证**：「滑动是否不卡、图片是否更快」属观感项，必须主人用手指复看（自动化只能证明契约与静态验收）。

### 2.8 构建与验证证据

| 检查 | 命令 | 结果（2026-09-20） |
|---|---|---|
| 全量测试 | `npm test`（笔上 QQ 工程） | **183 个测试文件全过**，退出码 0（其中 `test/loliapp-*.test.mjs` **122 项**） |
| 语法 | `npm run lint` | 137 个文件通过 |
| 集成包一致性 | `node scripts/apply-loliapp-merge.mjs --target loli --check` | 退出码 0（18 个 overlay 文件 + 2 处定点改写 + 域名扫描全部通过） |
| 文档一致性 | `npm run check:docs` | falcon 131 份 + 现状稿镜像同步通过 |
| AMR 产物 | `build-loliapp-amr.ps1` + `verify-loliapp-amr.mjs` | `ok: true`（bridge x7 `46429750…`，`baseUrl` 与 `accountEntry` 断言通过） |

**装机记录（五次，全部「备份偏好 → 卸载 → 安装 → 还原偏好 → 启动」，未重启设备）**

| 次序 | 内容 | AMR sha256（前 8 位）/ 字节 |
|---|---|---|
| 1 | 主流程联调包 | `65a1c32e…` / 6,279,712 |
| 2 | 当前 AMR（含 `acct_` 单调回迁） | `b50f9269…` / 6,300,856 |
| 3 | QQ 空间 / 群相册包 | `13401011…` / 6,303,244 |
| 4 | 已读回执修复 + 无响应接口「到点给结论」 | `68e478f7…` / 6,303,503 |
| 5 | C1/C2/C3/C5 修复 + 拍一拍/语音入口搬移（**其中的语音入口已于 2026-09-25 下线**） | `74aaad24…` / 6,309,522 |

**真机已验（有独立证据）**：装包哈希与设备内 JS 包逐字节一致；页面栈 `App(8001687764241342) → Page(apps_qqbot_entry) → Page(apps_qqbot)` 正常；
登录会话落盘 `ob_account_session`；部署建实例 → `waiting_scan` → 扫码后 `logged_in` / `matchesAccount=true`；
实例通道收到 `device_ready` 与 `message_sync_batch`；群列表与群消息渲染；游标补拉闭环；写入守卫未触发；多次装机 0 键丢失。

### 2.9 语音发送（右上角入口 + 「发送语音」面板）—— 已删除

> ⚠️ **该功能已整体下线（2026-09-25，主人要求）。** 右上角 FAB 的语音图标、`openVoicePicker` 选音面板、`probeVoiceCapability` 能力探测、`sendVoiceFile` / `sendVoicePick` 发送通道、录音目录扫描（`/userdisk/loli/tyc` 等）**全部删除**；只给这个入口用的 `ui/src/pages/apps/qqbot/voice.png` 也一并移除，并已登记进 `scripts/apply-loliapp-merge.mjs` 的 `REMOVED_OVERLAY_FILES`（检出里再出现即 `--check` 失败）。
> **只删「发送」**：收到语音的气泡渲染与播放路径（`record` 段 / `msg-record-*`）**不受影响，照常保留**。
> 下线守卫：`test/loliapp-session-tools.test.mjs`「语音发送已下线」+ `test/loliapp-media-cache.test.mjs` 的入口断言。

## 3. 目前暂未实现（逐条，附原因）

### 3.1 受上游阻塞：客户端已实现，本环境 NapCat 不工作

根因一句话：NapCat 容器内 **数据包后端（PacketBackend）不可用**，启动自检就报
`[PacketClient] sendPacket 超时 cmd=OidbSvcTrpcTcp.0x9067_202 timeout=3000ms`；
群签到 / 群公告 / 群精华 / 群相册 / 拉取聊天记录 / QQ 空间发说说**全部走 OIDB 数据包**，所以一起失败。

| 项 | 状态 | 说明 |
|---|---|---|
| 群签到 `set_group_sign` | `受上游阻塞` | 真机直接拿到 NapCat 的 `packetBackend不可用` |
| 群公告 `_get_group_notice` | `受上游阻塞` | 生产探测**连续两次 20 秒无响应** |
| 群精华 `get_essence_msg_list` | `受上游阻塞`（间歇） | 探测时 ok（该群 0 条），真机反馈打不开 |
| 群相册 `get_qun_album_list` | `受上游阻塞`（接口本身 ok） | 探测 ✅ 返回 `album_list`；但**有内容的相册未验证** |
| QQ 空间发说说 `send_qzone_msg` | `受上游阻塞` | 探测**20 秒超时、未返回 tid**（即没发出去，无需清理） |
| 指定会话拉历史 | `受上游阻塞` | 同属 OIDB 一类 |

客户端对以上六项的统一做法：**12 秒 `toolDeadline` 到点给明确结论**，并把 NapCat 黑话翻成人话
（`describeOneBotFailure`：「服务器上的 QQ 数据包后端不可用（NapCat 侧问题，不是笔上 QQ 的 bug）…」），
**绝不假装成功**。已排除是本项目配置问题：容器内 `napcat.json` 与默认值逐字段一致，镜像版本与 NapCat 官方 Dockerfile 同一套。

### 3.2 真机未验证（需要人眼看屏幕 / 手指操作）

| 项 | 为什么不能由 AI 替代 |
|---|---|
| C1 未读分界线与手机 QQ 红点消失 | 要截图比对「分界线画在哪、红点有没有消」 |
| C2 图片占位 / 点击重试的观感 | 要看到底渲染成什么 |
| C3 展开全文、@ 与引用摘要的排版 | 要人眼判断可读性 |
| C4 撤回角标、C5 视频首帧封面 | 同上 |
| 拍一拍的新入口位置 | 主人 2026-09-20 指定的搬位是否顺手 |
| 有内容的群相册 | 探测所属群相册为空 |
| 触摸注入不可用 | `/bin/send_event` 打印已写入但页面无反应（截图 sha256 逐字节不变），只能真人点 |

### 3.3 明确「不做」及原因

| 项 | 原因 |
|---|---|
| 浏览 QQ 空间**动态流** | NapCat **没有**对应只读 Action（无接口可用） |
| 提升进程优先级 / 修复磁盘安装位置 | 属设备**原生层**（Native/Shell），不在 Web 客户端范围；且边界规则**禁止 Shell 覆盖运行中的 AMR** |
| QQ 内存泄漏「根治」 | 根因在 QQNT/NapCat 侧，本仓库无修改权限；只做**缓解**（切会话/退出页面释放图片与文本缓存、内存会话数上限 6） |

### 3.4 上游未对齐（本仓库技术债）

| 项 | 说明 |
|---|---|
| 45 个上游提交未合入 | 官方 `stable` 已到 v1.14.85；本地**代码**基线仍是 `a3240273`（v1.14.27，构建版本号已按「每次 +0.01」推进到 1.14.86）。已**摘取**三批（性能优化 + chaty 原生化链、safemod 受限桌面链、files/bilis 三处 UI 修复 + chaty 防抖），其余未摘 |
| 版本号 | 2026-09-24 起按主人要求「每次构建 +0.01」，**当前 1.14.148**。**只有一个事实源**：`integrations/loliapp/overlay/ui/src/res/version.js#nowVersion`（决定桌面卡片/设置页显示的版本），回灌脚本同步进 `ui/package.json`（决定 AMR 文件名与 `manifest.version`），不一致时 `--check` 失败。此前长期停 1.14.27：既会让官方自更新提示一直出现（点一下即覆盖笔上 QQ），也让商店按旧 manifest 判定需要更新 |
| cvi / cvia 平台 | 未验证（只有 rk 平台有真机结论） |

## 4. 未来怎么做（路线图）

### 阶段 0：固化现状（本次整理已完成）

- ✅ 重写本现状稿，把「已实现 / 未实现 / 原因 / 复测步骤」对齐到 2026-09-20 的真实证据；
- ✅ 清理仓库里的构建产物与历史备份文件，补文档索引；
- ✅ 保持 `apply-loliapp-merge.mjs --check` 与 `check-falcon-docs-sync.mjs` 双绿。
- **验收**：`--check` 退出码 0、`npm run check:docs` 退出码 0、文档与源码链接一致。

### 阶段 1：真机观感收口（需要主人的眼睛）

- 装最新 AMR（先卸载再安装，**不要 `adb reboot`**），逐条走 `docs/device-hardware-test-matrix.md` 的 C1–C7 复测清单；
- 每项记录「截图 + 诊断环键」（`ob_entry_diag` / `ob_sync_diag` / `ob_store_diag` / `qqbot_connection`）；
- 通过则把状态从 `真机未验证` 改成 `已验证`，不通过则按「现象 → 根因 → 修复点 → 回归用例」闭环。
- **验收**：C1–C7 逐项有截图或明确失败记录。

### 阶段 2：上游对齐（技术债，优先级最高）

- 上游一旦更新 `stable`，**必须重审 `integrations/loliapp/overlay` 冲突**后重新构建；
  **不允许**在旧 overlay 上直接叠新包。
- 摘取策略沿用已定的三批模式：只取代码、**不取版本号**，冲突只允许出现在 `ui/package.json`。
- 需要单独评估的危险项：`b4aab2b6`（chaty 拆除 JS 传输层，净删 1216 行）与我们的 `chaty.js` 不同代，强合会炸。
- **验收**：`--check` 通过、`npm test` 全绿、AMR 构建 + `verify-loliapp-amr` 通过、真机主流程复测通过。

### 阶段 3：受阻塞功能（等 NapCat 修 PacketBackend）

- 跟进上游 NapCat 的 `packetBackend` issue；修复后重跑 `scripts/live-napcat-capability-probe.mjs` 复验六个 OIDB Action；
- 复验通过就把 §3.1 的六项从 `受上游阻塞` 改 `已实现`，并补真机复测。
- **验收**：群签到 / 群公告 / 群精华 / 群相册 / 拉历史 / 发说说在生产探测里全部返回 ok。

### 阶段 4：扩展功能（已实现但可继续打磨）

已经做过一轮（搜索、关闭会话、群管理、表情包、加好友、拍一拍、长按菜单、QQ 空间、群相册）。
下一轮候选：消息内搜索、@ 提醒、会话置顶、图片长按保存、批量已读；每一项都必须先写清
**「入口 → 触发 → 状态 → 失败提示」**，不允许出现「点了没反应」的按钮（现有静态护栏 86 个交互入口）。

### 阶段 5：发布与运维

每次改动走同一套闭环：

```text
apply-loliapp-merge --check  →  语法检查  →  相关测试  →  AMR 构建 + verify-loliapp-amr
      →  真机矩阵  →  装机记录（AMR 名 / 字节数 / sha256 / 回滚点）
```

- 装机一律「先卸载旧包再安装」，**不重启设备**（重启会触发重新授权/重新扫码）；
- 免重新扫码的办法：先 `adb pull` `preferences.json`，装完再 push 回去并 `chmod 644`；
- 每个包都留回滚点（`server/data/backups/amr-pre-*.amr`）。

## 5. 关键边界与风险

1. **NapCat / QQNT 只能运行在 Worker**，不进入 AMR；笔端不持有 Admin / Worker / NapCat WebUI 凭据与 QQ 密码；
   **服务端也不保存任何 QQ 密码**（设备端旧登录接口与 `qqAccounts` 已删除）；本站账号密码只用于网站登录，且只能在笔上重设。
2. **每台设备只能访问绑定 Worker**；一个 QQ 不能同时登录两个实例。
3. **上游自更新是最大运行风险**：官方 v1.14.85 提示一旦被点「立即重启」，笔上 QQ 会被整个覆盖。
4. **不要用 `podman restart` 重启 NapCat 容器**（本机实测 SIGTERM 超时 + netavark 清理失败，会丢掉登录态且没有免扫码退路）。
5. 群工具失败的根因是 **NapCat 数据包后端**，不是本项目 bug——不要往客户端方向误修。
6. 任何页面如果只有 Mock、编译成功或桌面截图，**不得写成真机通过**。

## 6. 参考索引

**本仓库内**

- [Falcon / WalOS HaaS UI 文档与项目实现索引](falcon/README.md)（官方 112 页快照 + 本项目实现导读，127 份；本仓库是随源码上传的**镜像副本**）
- `README.md`（LoliAPP 本体的目录结构、构建、交叉编译、部署说明）

**笔上 QQ 工程内（不在本仓库）**

- `integrations/loliapp/README.md`：LoliAPP 合并集成包（overlay + 合并脚本 + 验证记录）
- `docs/阶段2-5-完成情况.md`：主人计划逐条对账（2026-09-20）
- `docs/device-hardware-test-matrix.md`：真机测试矩阵与五次装机、七项复测清单
- `docs/交接报告-2026-09-20.md`：逐条复核与根因表
- `docs/superpowers/specs/2026-09-12-account-instance-flow-design.md`：账号 · 会员 · 实例统一流程设计
- `docs/releases/0.2.3-stage2-3-web-delivery.md` 等：上线与回滚点

## 7. 文档维护约定（Falcon 文档包）

`docs/falcon/**` 是**唯一事实源**（在笔上 QQ 工作区），本仓库的 `docs/falcon/**` 是随源码上传的**镜像副本**：

| 事实源 | 镜像 | 适配规则 |
|---|---|---|
| `docs/falcon/**`（127 份） | 本仓库 `docs/falcon/**` | 把表示计算器源码目录的前缀替换成 `ui`；`README.md` 额外插入镜像说明块 |
| `docs/笔上QQ-现状与计划.md` | 本仓库 `docs/笔上QQ-现状与计划.md` | 只改相对链接指向 |

```powershell
npm run check:docs                                    # 只读校验，0 = 同步，1 = 漂移
node scripts/check-falcon-docs-sync.mjs --sync        # 改了事实源后同步镜像
```

改了 `docs/falcon/` 或本现状稿，**先改事实源再同步镜像**，不要只改一边。
