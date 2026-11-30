# Ztai · 正太

> 网易有道词典笔（YDPX7-6 / RK aarch64，兼容 S6 / CVI armv7）上的多功能小程序。
> 本项目是 [LoliAPP](https://github.com/wanfeng74/LoliAPP) 的**完整 UI 换皮重做版**：功能逻辑与原生调用保持不变，界面 / 交互 / 图标 / 配色全部推翻重做，并移除了文件管理、Shell、应用商店三个页面。

## 功能

- **计算器**：科学计算；输入 `159357` 再按 `=` 进入桌面
- **桌面 / 启动器**：品牌顶栏 + 两行图标网格 + 内置深色壁纸 + 统一图标集
- **键盘**：Rime 自定义键盘（中 / 英 / 符号 / 数字布局）
- **工具箱**：设备概览、录音、备忘、日历、天气、时间、网络、蓝牙、设备面板
- **应用**：笔上 QQ、正太聊天、哔哩、CC 远程、笔上 Ai、课程表、小说、外卖 / WebUI
- **工具**：阅读器、相册、视频、相机、FFmpeg 播放器、AMR 安装器、安全模式
- **设置 / 正太云账号 / 软件更新**

## Ztai 设计系统

统一由 `ui/src/ztai/` 提供：

| 文件 | 作用 |
|---|---|
| `theme.less` | 颜色 / 圆角 / 间距 token（海军蓝 + 薄荷 + 长春花） |
| `ZPage.vue` | 页面壳：渐变背景 + 顶部导航（品牌 + 页面名 + 返回） |
| `ZCard.vue` | 卡片：玻璃表面 + 薄荷细描边 + 可选高亮 |
| `ZKey.vue` | 计算器按键（只走 click 提交，touch 仅驱动按压态） |
| `ZBtn.vue` | 通用按钮（solid / ghost / accent / danger） |

老页面换肤约定：在 `<style scoped>` 末尾追加 `/* ===== Ztai <页面名> v2 ===== */` 覆盖块，**不改 `<script>` 逻辑**。

## 构建

> 必须使用 **Node 18**（aiot-vue-cli 不兼容 Node 20+）。

```bash
cd ui
npm install
node ../tools/with_generated_version.js aiot-cli -c -q -p -s
```

产物：`ui/8001687764241341.2_2_1.amr`（约 5.56 MB）

## 安装到设备

```bash
adb push ui/8001687764241341.2_2_1.amr /userdisk/Favorite/
adb shell "miniapp_cli install /userdisk/Favorite/8001687764241341.2_2_1.amr"
adb shell "kill -9 \$(pidof miniapp); sleep 5; miniapp_cli start 8001687764241341 index"
```

## 目录结构

```
ui/        小程序前端（Vue 2 / Falcon weex 风格），ui/src/ztai 为设计系统
jsapi/     原生 QuickJS 桥接库（libjsapi_bridge_{x7,s6,cva}.so）
rime/      Rime 输入法源码与许可证
tools/     构建脚本（aiot 工具链补丁、版本注入）
docs/      文档（含《项目交接文档.md》：构建 / 调试 / 踩坑 / 待办）
```

## 交接与维护

- 交接文档：[docs/项目交接文档.md](docs/项目交接文档.md)
- 开发约定：**不要改页面 `<script>` 逻辑**；新页面用 `ui/src/ztai/` 组件。

## 许可

本仓库整体以 **AGPL-3.0** 发布（见 `LICENSE`）。Rime 输入法相关部分保留其原始许可证（见 `rime/`、`rime/THIRD_PARTY_NOTICES.md`），分发时不得删除。
原始 LoliAPP 作者：wanfeng74；Ztai 换皮重做：penosext。
