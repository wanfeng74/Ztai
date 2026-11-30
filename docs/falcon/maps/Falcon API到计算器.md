# Falcon API 到计算器

| Falcon 能力 | 计算器实现 | 说明 |
|---|---|---|
| `<div>` / `<text>` | `index.vue`、`button.vue` | 显示区、键盘和状态文本 |
| 组件 `click` 事件 | `Button` → `click(expr)` | 输入表达式对象 |
| 页面显示生命周期 | `mounted()`、`onShow()` | 清空状态并预热计算核心 |
| `$falcon.navTo` | `desktop.vue`、`index.vue` | 桌面进入计算器及结果路由 |
| Native 数据模块 | `index.vue` 的配置读取 | 获取入口配置；不参与纯数学求值 |
| 全局权限事件/令牌 | `gate.js`、`permission.js` | 隐藏页面的作用域校验 |

## 当前集成结论

计算器源码位于 `ui`，是 LoliAPP 的本体页面。交付给词典笔的整包里，
笔上 QQ 以 overlay 接入包的形式合并进同一份检出，共用宿主 `ui/src/app.json`：

- 笔上 QQ 的页面代码在 `integrations/loliapp/overlay/ui/src/pages/apps/qqbot/`，
  合并后为 `ui/src/pages/apps/qqbot/`；
- 桌面「笔上 QQ」入口由 `apps_qqbot` 改为 `apps_qqbot_entry`（先进入口状态机）；
- 计算器页面本身未被 overlay 改写。

因此「使用 Falcon API」和「已并入交付包」是两件事，本文只描述计算器本体对 Falcon 能力的使用。
