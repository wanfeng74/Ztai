# LoliAPP

词典笔（有道 YDPX7-6 / RK 平台）上的多功能小程序：计算器、Bilibili 客户端、键盘、
QQ 机器人、音乐、阅读器等。基于 aiot/falcon（weex 风格 Vue 2）开发，原生能力通过
QuickJS 桥接库 `libjsapi_bridge.so` 提供。

> ⚠️ **这个 `main` 不是官方原版 LoliAPP，而是「已接入笔上 QQ」的维护主线。**
> 2026-09-25 由「笔上 QQ」工程的工作副本强推上来（保留完整上游历史）；
> 需要未接入的官方版，请用上游仓库的其他分支。
> 版本号从 **1.15.0** 起在本分支独立递增，不再与上游 v1.14.85 对齐。

## 接手先读：三个最容易踩的坑

1. **构建必须用 Node 18**（aiot-vue-cli 不兼容 Node 20+，会在 `process.binding('http_parser')` 崩），
   而且 npm script 的 shell 必须是 Git Bash（`mkdir -p` 在 cmd 下会被当成目录名）。
2. **不要点宿主弹出的「发现新版本 → 立即重启」**：appid `8001687764241342` 就是 LoliAPP 本体，
   官方包覆盖上去会把接入的笔上 QQ 整体抹掉。设备的更新走下面我们自己的分发站。
3. **版本号只有一个事实源**：`ui/src/res/version.js` 的 `nowVersion`。`ui/package.json` 的
   `version` 必须与它一致（AMR 文件名与包内 manifest 都取这个值），否则会出现
   「包名是新版本、桌面卡片还显示旧版本」的假象。

## 目录结构

```
ui/      小程序前端（aiot-vue-cli 构建，页面在 src/pages/）
  src/pages/apps/qqbot.vue          笔上 QQ 聊天主页面 + 连接层（本分支接入）
  src/pages/apps/qqbot/*.vue        笔上 QQ 流程页：entry（入口状态机）/ mode（选接入方式）/
                                    signup（设置本站账号密码）/ shop（购买续费）/
                                    deploy（部署官方实例并扫码登 QQ）/
                                    custom（自有接入配置）/ panel（账号面板）
  src/pages/apps/onion/base.js      onion 应用；内含一份历史更新地址拷贝，改地址时要同步
  src/pages/index/desktop.vue       桌面（带「检查更新 → 下载 → 安装」链路）
  src/pages/tools/update.vue        「软件更新」页（走遗留 version.json 口径）
  src/pages/tools/keyboard.vue      键盘页（Rime 词库按需下载）
  src/res/base.js                   全局基址：账号 / 应用商店 / **更新分发地址在这里**
  src/res/qq-*.js                   笔上 QQ 对接层：账号、设备身份、消息归档、未读、游标、
                                    媒体、消息拼装、转发、QQ 空间、诊断、旧数据合并
  src/res/version.js                版本号事实源（nowVersion）
jsapi/   原生桥接库（QuickJS C++ 扩展：视频/Shell/输入法/Chaty 等）
  src/       X7/RK (aarch64) 源码
  src_s6/    S6/CVI (armv7) 源码（同名文件覆盖 src/）
  produce/   预编译产物 libjsapi_bridge_{x7,s6,cvi}.so
  deps/      各平台依赖（curl/sqlite3/rime 静态库）
rime/    输入法词库资源包（安装包只带小清单，30MB+ 词库运行时下载，见 `tools/keyboard.vue`）
tools/   构建辅助脚本（含 aiot-vue-cli 工具链补丁）
docs/    文档：笔上 QQ 现状与计划 + Falcon/WalOS HaaS UI 文档包
```

## 笔上 QQ 集成（本分支特有）

本分支在计算器宿主里接入了「笔上 QQ」——一个走**自有控制面 + NapCat Worker** 的 QQ 客户端：
桌面点「笔上 QQ」→ 入口状态机（设备登记 → 选接入方式 → 部署 / 配置 → 聊天）。
控制面服务端与 Worker **不在这个仓库**，在「笔上 QQ」工程仓库里。

- 现状、已实现 / 暂未实现清单与后续路线：[`docs/笔上QQ-现状与计划.md`](docs/笔上QQ-现状与计划.md)
- Falcon / WalOS HaaS UI 文档与项目实现索引：[`docs/falcon/README.md`](docs/falcon/README.md)
- 设备身份口径：deviceId 由**串号**派生（见 `ui/src/res/qq-device-id.js`），一台设备对一个 QQ

> ⚠️ 本仓库的 `docs/falcon/**` 是**镜像副本**，唯一事实源在「笔上 QQ」工程工作区的 `docs/falcon/`；
> 不要只改这里，改完事实源要用 `scripts/check-falcon-docs-sync.mjs --sync` 同步。

## 构建 UI 包（.amr）

必须先打工具链补丁再构建（把 aiot-vue-cli 的编译器切换到 @vue/compiler-sfc，
并把对应平台的原生库同步进打包目录）：

```sh
cd ui
npm ci                                   # Node 18（aiot-vue-cli 不兼容 Node 20+）
node ../tools/patch_aiot_toolchain.js    # 必须！不打补丁会产出无法渲染的包
node node_modules/aiot-vue-cli/src/cli.js build -c -q -p -s
# 产物：ui/<appid>.<version>.amr，例如 8001687764241342.1_15_0.amr
```

- 切换机型：交叉编译原生库时同步环境变量 `LOLIAPP_NATIVE_TARGET`（默认 `x7`，另一个是 `s6`）。
- 「笔上 QQ」工程里还有一层封装脚本，会自动找 Node 18、打补丁、构建并校验产物：
  `integrations/loliapp/build-loliapp-amr.ps1 -Target <本仓库路径>`；
  校验脚本是 `scripts/verify-loliapp-amr.mjs`（检查流程页是否注册齐、控制面域名、原生库一致性）。
- 构建产物里 `*.js.bin` 是**编译后的字符串表**，中文与函数名可能被改写，直接 grep 中文会误判。

## 分发与更新（kashic-hub）

设备上的「检查更新 / 下载新版本 / 应用商店列表」都打同一个分发站。**2026-09-25 起为
kashic-hub**：`https://sq.kashic.cn`，本项目 slug = `loliapp`。

| 用途 | 地址 |
|---|---|
| 版本契约（客户端检查更新） | `https://sq.kashic.cn/p/loliapp/version4.json` |
| 契约最新版（含 sha256） | `https://sq.kashic.cn/p/loliapp/latest.json` |
| 应用商店列表 | `https://sq.kashic.cn/p/loliapp/files/shops.json` |
| 版本信息日志 | `https://sq.kashic.cn/p/loliapp/files/versionInfo.txt` |
| 遗留 `version.json` | `https://sq.kashic.cn/p/loliapp/files/version.json` |
| 资产（AMR / 词库等） | `https://sq.kashic.cn/p/loliapp/files/<文件名>` |

要点：

- **kashic 的路径模型和旧站不一样**：只有**服务端生成的契约**在 `/p/<slug>/` 下
  （`version4.json`、`latest.json`），**其余一切文件**都在 `/p/<slug>/files/` 下
  （`shops.json`、`versionInfo.txt`、`version.json`、AMR、词库……）。
  把静态文件拼到 `/p/<slug>/` 上会 **404** —— 这是本次搬迁实际踩到的坑，改地址时务必逐个 curl 验证。
- 因此 `ui/src/res/base.js` 有两个基址常量：`APP_UPDATE_BASE_URL`（生成的契约）与
  `APP_UPDATE_FILES_BASE_URL`（静态文件）；四类地址由 `APP_VERSION2_URL`、`SHOP_LIST_URL`、
  `APP_VERSION_INFO_URL`、`APP_VERSION_JSON_URL` 分别拼出，下载走 `createAppDownloadUrl()`。
  `ui/src/pages/apps/onion/base.js` 有一份历史拷贝，同步改。
- `version4.json` 与旧站同形：`{version, version_cvi, version_cva, version_loli, version_rk, version_rka}`，
  客户端按机型取其中一个（`version` 是默认值）。
- **资产文件名必须按规则命名**：`loli_v<版本>.amr`（CVI 机型是 `cvi_v<版本>.amr`）——
  客户端就是照这个规则拼下载地址的，改名字会 404。
- **设置页的「版本更新记录」读的是 `/p/loliapp/files/versionInfo.txt`**（纯文本，客户端
  `settings.vue#parseChangelog` 按 `# vX.Y.Z` 分块渲染），**不是**发布契约里的 `notes`。
  只推 `components` 不更新这份文件，笔上就只会变版本号、看不到更新记录 —— 见发布流程第 6 步。

### 发布一个新版本

1. 改版本号：`ui/src/res/version.js` 的 `nowVersion`，并同步 `ui/package.json` 的 `version`；
2. 构建出 `ui/<appid>.<ver>.amr`，改名为 `loli_v<版本>.amr`，算 `sha256`；
3. 用**分发 key**（管理员在 kashic 后台签发，只显示一次，**不要写进仓库**，从环境变量读）推送：

   ```sh
   curl -s -X POST https://sq.kashic.cn/api/projects/loliapp/releases \
     -H "Authorization: Bearer $KASHIC_HUB_KEY" \
     -F "version=1.15.0" -F "notes=更新说明" -F "channel=stable" \
     -F "file=@./loli_v1.15.0.amr"
   ```

   多机型项目也可以按**分量**逐个推（每个分量成为当前版本的一个资产）：

   ```sh
   curl -s -X POST https://sq.kashic.cn/api/projects/loliapp/components \
     -H "Authorization: Bearer $KASHIC_HUB_KEY" \
     -F "name=loli" -F "version=1.15.0" -F "file=@./loli_v1.15.0.amr"
   ```

4. **回读契约核对**（这步不能省）：`curl -s https://sq.kashic.cn/p/loliapp/latest.json`
   的 `tag_name` 与资产 `digest` 必须和本地 `sha256` 一致，才算发布成功。
5. **再 spot-check 一遍设备真正会打的地址**（全部要 200）：`version4.json`、
   `files/shops.json`、`files/versionInfo.txt`、`files/version.json`、`files/loli_v<版本>.amr`。
   `version4.json` 里只有被推送的机型版本会变（本项目按分量推 `loli` 时，`version_loli` 与
   默认 `version` 更新，`version_cvi` 等保持旧值 —— 这正是「只给有包的机型发更新」）。
   注意回读要等一两秒，服务端契约不是瞬时刷新。

6. **更新记录（`versionInfo.txt`）**：把新版本块加到这份纯文本**最前面**（格式 `# vX.Y.Z`，
   下面 `重要：` / `新增功能：` / `优化修复：` 各一段、条目用 `-` 开头），再用同一个
   components 接口上传 —— **文件名保持不变即原地替换**（资产名就是上传的文件名）：

   ```sh
   curl -s -X POST https://sq.kashic.cn/api/projects/loliapp/components \
     -H "Authorization: Bearer $KASHIC_HUB_KEY" \
     -F "name=versionInfo.txt" -F "version=1.15.1" -F "file=@./versionInfo.txt"
   ```

   实测副作用：服务端会把它当成一个「分量」，于是 `version4.json` 多出一个
   `version_versionInfo.txt` 键、`latest.json` 多列一个资产；**客户端只读 `version` / `version_cvi`，
   对更新判定没有影响**（上传前建议先把旧的那份留个本地备份）。

设备侧链路：拉 `version4.json` 比版本 → 拼 `loli_v<新版本>.amr` → 从 `/p/loliapp/files/` 下载 →
交给 Shell 执行 `miniapp_cli install` 装进 A/B 槽（运行中的小程序要重启运行时才换成新包）。

### 旧址搬迁记录（2026-09-25）

旧分发站 `https://sq.loliyo.cc/a/posc`（契约与资产同目录）与 `https://sq.loliyc.com/a/posc`（遗留）
即将过期，已迁到上面的 kashic 地址。逐项核对结果（旧站路径 → 新站路径）：

| 资源 | 旧站 | kashic | 处理 |
|---|---|---|---|
| `version4.json` | `/a/posc/version4.json` 200 | `/p/loliapp/version4.json` 200，**服务端生成**、已报 1.15.0 | 已迁 |
| `shops.json` | `/a/posc/shops.json` 200 | `/p/loliapp/files/shops.json` 200（6059B，内容一致） | 已迁 |
| `versionInfo.txt` | `/a/posc/versionInfo.txt` 200 | `/p/loliapp/files/versionInfo.txt` 200（10287B，内容一致） | 已迁 |
| `version.json` | 遗留站 404 | `/p/loliapp/files/version.json` 200 | 已迁 |
| AMR（`loli_` / `cvi_` / `cva_` / `rka_` / `rk_`） | `/a/posc/<文件>` 200 | `/p/loliapp/files/<文件>` 200，sha256 一致 | 已迁 |
| Rime 词库 `wanxiang-pure-17.2.5+loli.1.zip` | `/a/posc/…` 200 | `/p/loliapp/files/…` 200，sha256 一致（`a7c5a9ec…`） | 已迁 |
| `a.tar`（`pages/apps/webui.vue` 的网页包） | **404** | 无此文件 | 两边都没有，属早已失效的引用，本次未处理 |
| `spell_dict.txt`（`app.js` 的拼写词典） | **404** | 无此文件 | 同上 |

也就是说：**更新链路（版本契约 + 商店列表 + AMR + 词库）已经全部不在旧站上了**；剩下两处旧站引用
本来就已经 404，功能和本次搬迁无关。要复活它们，需要先把文件本身找回来再发布。

## 部署到设备

```sh
adb push <app>.amr /userdisk/Favorite/8001687764241342.amr
adb shell miniapp_cli install /userdisk/Favorite/8001687764241342.amr
adb shell miniapp_cli start 8001687764241342 index            # 正常启动计算器
adb shell miniapp_cli start 8001687764241342 apps_qqbot_entry # 直接进笔上 QQ 入口
```

装机经验（真机踩过）：

- 设备端偏好文件在
  `/userdisk/secondary/miniapp/data/mini_app/pkg/8001687764241342/data/sharedpreferences/preferences.json`。
  **直接 `adb pull` 会截断**，要先在设备上 `cp` 到 `/tmp` 再拉；重装后 `mkdir -p` 目录再
  `push` 回去并 `chmod 644`。
- `miniapp_cli uninstall` 会清掉 Falcon 存储（`preferences.json` 从 ~6KB 变 174B），
  重装后要重新登录；原生 Dbase（`/userdisk/loli/datas`）不受影响。
- 同版本号重装也生效（走 A/B 槽），不必先 uninstall。
- **装完要重启运行时才跑新代码**，不要 `adb reboot`（每次重启都要重新授权 / 重新扫码）。

## 交叉编译原生库（X7 / aarch64）

设备为 Buildroot glibc 2.36，libstdc++ 最高 GLIBCXX_3.4.29（GCC 11）。
**必须静态链接 libstdc++**，否则 dlopen 报 `GLIBCXX_3.4.30 not found`：

```sh
cd jsapi
cmake -B build_docker \
  -DCROSS_TOOLCHAIN_PREFIX=/usr/bin/aarch64-linux-gnu- \
  -DDEPS_ROOT=$PWD/deps/x7 \
  -DRIME_DEPS_ROOT=$PWD/deps/x7/rime \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_SHARED_LINKER_FLAGS='-static-libstdc++ -static-libgcc'
cmake --build build_docker -j4
cp build_docker/libjsapi_bridge.so produce/libjsapi_bridge_x7.so
```

（Debian bookworm 的 `gcc-aarch64-linux-gnu` 工具链与设备 glibc 2.36 匹配。）

## 已知平台限制（X7）

- `<hole>` 的穿透区域（alpha=0）在元素卸载/缩放后**不会重绘**，页面存续期内
  无法愈合。B 站内嵌播放关闭后通过整体重挂列表子树（`contentEpoch`）以新绘制
  内容覆盖，副作用是列表回到顶部。
- 原生 `Video.cleanup()` 需等待管线迁移到 `GST_STATE_NULL` 再释放，否则
  kmssink 的 DRM 视频平面不会禁用，停止后残留黑帧。
- `video-player` 组件内部子树会被 `.ov` 弹窗遮罩盖住，需要渲染在视频上方的
  UI（弹幕/控制栏）必须放到页面根层（zIndex > hole 的 10000）。

## 配置

`/etc/miniapp/resources/cfg.json` 支持 `width/height/direction/xoffset/yoffset`，
原生侧 `Shell.getScreenSize()` 会全部返回，视频坐标按其旋转/偏移映射。
