# Falcon 生命周期与路由在笔上 QQ 中的落地

> 资料类型：官方 API 与本项目代码的映射
>
> 笔上 QQ 以 LoliAPP（计算器）宿主 + overlay 接入包的形式落地，页面代码在
> `integrations/loliapp/overlay/ui/src/pages/apps/qqbot/`，合并进宿主检出后为
> `ui/src/pages/apps/qqbot/`。

## 生命周期映射

| Falcon 概念 | 笔上 QQ 实现 | 说明 |
|---|---|---|
| `App.onLaunch` | 宿主 `ui/src/app.js`（LoliAPP 本体，本项目不改结构） | 初始化 Bridge、设备 profile 和页面基类 |
| `App.onShow` / `App.onHide` | 宿主 `ui/src/app.js` | 应用前后台切换 |
| 页面 `onLoad` | overlay 各流程页组件 | 首次创建时设置数据和根组件 |
| 页面 `onShow` | `entry.vue`、`qqbot.vue` 等 | 恢复状态机判定、轮询和连接 |
| 页面 `onHide` | `entry.vue`、`qqbot.vue` 等 | 停止轮询、释放监听或保存状态 |
| `onUnload` | 页面自身清理逻辑 | 解除事件、定时器和临时资源 |

页面里访问原生能力必须用**静态 `require('bridge')` + try/catch**，不要写
`typeof require === 'function'` 这类守卫：打包器会把 `require('bridge')` 的调用改写成
Falcon 模块表查找，而 `typeof require` 在页面作用域里仍是 `undefined`，守卫会永远进不去。

## 路由调用

官方 `$falcon.navTo(target, options)` 在项目中的实际用法：

- 桌面入口 `ui/src/pages/index/desktop.vue`：`apps_qqbot` → **`apps_qqbot_entry`**（先走状态机）；
- 状态机按判定结果 `navTo` 到 `apps_qqbot_mode` / `apps_qqbot_shop` / `apps_qqbot_deploy` / `apps_qqbot_custom`；
- 部署页与账号面板之间跳转（账号面板的「重新扫码登录」指向部署页）；
- 页面返回桌面用 `navTo('desktop')`。

页面关闭使用 `$page.finish()` 或 `$falcon.closePageBy*` 的封装，具体权限由页面和运行时决定。

## 入口状态机

状态机 `decideDeviceEntry()` 在 `integrations/loliapp/overlay/ui/src/res/qq-account.js`，由 `entry.vue` 调用：

```text
桌面入口（apps_qqbot_entry）
  ↓
自动登记设备（不输账号密码）
  ↓
「自由部署 / 官方部署」二选一（apps_qqbot_mode）
  ├─ 官方部署
  │    ├─ 还没有本站账号密码 → 设置账号密码（apps_qqbot_signup，不可跳过）
  │    ├─ 没有有效会员 → 商店（apps_qqbot_shop，会员充到设备）
  │    ├─ 无实例 / 未登录 → 部署页（apps_qqbot_deploy）→ 扫码登 QQ（NapCat）
  │    └─ 其余 → 聊天页（apps_qqbot）
  └─ 自由部署 → 自有 NapCat 配置（apps_qqbot_custom，需先填一次自己的 QQ 号）→ 聊天页
```

- 设备身份、设备令牌与设备登记由 `res/qq-account.js` 负责；「一台设备 = 一个 QQ」由服务端把关。
- **没有独立的账号登录页**：官方部署的「扫码登 QQ」就是部署页里的 NapCat 扫码。
- 会话失效但服务端确认过会员与实例时，允许先进聊天页再由后台校验兜底。

## 事件使用约定

全局事件必须成对执行 `on/off`。后台 QQ 消息、键盘返回值和媒体结果都通过事件或短生命周期回调传递；页面离开时必须解除监听，避免重复触发和内存泄漏。

## 计算器入口关系

计算器源码（`ui`）是 LoliAPP 的本体页面；桌面卡片通过 `$falcon.navTo` 打开计算器页。
笔上 QQ 是同一份 LoliAPP 检出上的 overlay 接入包，两者共用同一个 `ui/src/app.json` 页面配置，
注册关系见 [计算器源码映射](../calculator/源码映射.md)。

## 官方参考

- [应用生命周期](../official/app/life.md)
- [页面导航](../official/app/event/jump.md)
- [全局事件](../official/app/event/global.md)
- [应用和页面管理](../official/jsapi/system/falcon/pages.md)
