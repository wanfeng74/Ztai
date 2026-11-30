# 计算器：Falcon UI 实现说明

> 资料类型：本项目源码整理
>
> 当前事实来源：`ui`；`reference-LoliAPP/ui` 仅作上游参考

## 身份与集成状态

`ui/package.json` 将该应用声明为“计算器”，使用 Falcon UI、Vue 和 TypeScript 构建。它是 LoliAPP 的本体页面源码；笔上 QQ 以 overlay 接入包合并进同一份检出，两者共用宿主 `ui/src/app.json` 页面配置。本目录只描述计算器本身。

## 功能概览

- 基础四则运算、括号、幂和阶乘。
- `pi`、`e` 常量。
- 三角函数与反三角函数。
- `ln`、`log`、平方根和立方根。
- 弧度/角度切换和反函数按键模式。
- 自动负号、隐式括号、小数点和表达式合法性检查。
- 非法表达式、定义域错误和有限精度结果的显示处理。

## 推荐阅读顺序

1. [页面与交互](页面与交互.md)
2. [表达式引擎](表达式引擎.md)
3. [暗码入口与权限边界](暗码入口与权限边界.md)
4. [源码映射](源码映射.md)

## 相关官方页面

- [基础组件](../official/app/ui/base.md)
- [文本组件](../official/app/ui/text.md)
- [页面导航](../official/app/event/jump.md)
- [全局事件](../official/app/event/global.md)
- [应用生命周期](../official/app/life.md)
