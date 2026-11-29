<!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
> 来源：[https://docs.posc.net/#/pstore/CHANGELOG](https://docs.posc.net/#/pstore/CHANGELOG)
> 提取日期：2026-09-13
> 资料类型：官方文档整理（未对原厂实现另行验证）

> 注意：此页属于站点附录 PStore SDK，不是 Falcon 核心框架 API。

# CHANGELOG

## 未发布

### 改进：Release 硬化抽成公共函数，bridge 与 license 统一套用

此前 Release 硬化只加在 `jsapi_pstore_license.so` 上，`jsapi_bridge.so`
带着全符号、未 strip 发出去，逆向缺口比 license 还大。

- **`pstore_harden(<target>)`**（`jsapi/CMakeLists.txt`）：Release 下统一
  `-fvisibility=hidden` / inlines-hidden、`-ffunction-sections` +
  `-fdata-sections` + `--gc-sections`、`--exclude-libs,ALL`、`--build-id=none`、
  `-fstack-protector-strong`、`POST_BUILD strip -s`。bridge 与 license 都调用。
- **`-fvisibility=hidden` 不藏入口**：`custom_init_jsapis` 等由
  `JQUICK_EXPORT`（`visibility("default")`）显式导出；license 已按此发布验证。
- **`LOLI_LOG_STRIP_VERBOSE` 仍只给 license**：bridge 靠 N/D/I 级转发
  JS `console.*`，剥掉会丢页面日志。
- **可选 `-DPSTORE_OLLVM=ON`**：注入 `-mllvm -fla/-bcf/-sub/-split`。默认关；
  当前交叉工具链是 **GCC，没有 ollvm**。非 Clang 打开会 `FATAL_ERROR`，避免
  GCC 碰到 `-mllvm` 报一堆难懂的错。真正启用需自备 ollvm-clang 交叉工具链。

**仍未做**：`.so` 自校验哈希；ollvm 的实际启用（缺工具链，开关只是接上口子）。
须用新 CMake 重编两个 `.so` 后发版；本次未重编。

### 优化：运行时热路径减少每页重复 IO（不牺牲安全）

守卫按页注入，每翻一页都同步调 `checkLicense`/`checkUpdate`。虽然重活（RSA
验签、全部 `.js.bin` 哈希、联网）已由 `gCache` 挡住，但仍有两处每页重复的
文件读取：

- **`readSysConfigKey`（LicenseCheck.cpp）**：`checkLicense` 在会话缓存命中
  之前就要先读 `dev_sn`（缓存 key = `sn|appid`），所以即使命中也每页重读并
  重解析 `/userdata/cfg/sys_config.conf`。改为按 key 在进程内 memoize（只缓存
  非空结果）。`dev_sn`/`sku` 是运行期不变的设备标识，非校验开关，缓存无安全影响。
- **`is_debugged`（CloudSec.cpp）**：原先开两遍 `/proc/self/status`（TracerPid
  一遍、PPid 一遍）。合并为单次遍历同时取两者，检测语义完全一致
  （TracerPid、PPid 各只出现一次）。反调试仍每页执行，未做任何缓存/节流。

**刻意不做**的两项（会削弱安全，明确拒绝）：

- 不在 JS 守卫里加「进程内已检查、跳过 `checkLicense`」标志。JS 可被攻击者
  提前置位从而绕过后续所有校验；去重必须留在 `.so` 内的 `gCache`。
- 不对 `is_debugged` 做缓存或节流。缓存后「插上调试器翻一页即绕过」会成立。

须重编 `.so`（bridge 与 license 都受影响：`is_debugged` 在 CloudSec，
`readSysConfigKey` 在 license）并真机验证后发版。本次未重编 `.so`。

### 改进：注入守卫用首尾成对标记定界，防重复更稳

守卫此前只有尾部一个 `/* pstore-license */`，定位靠「必须紧跟块级 `<script>`、
以 `;(function(){` 开头」的位置+结构规则。守卫一旦不在紧邻 `<script>` 的位置
（构建重排、中间插了别的代码），就会被判成「无法识别的残留」而卡住构建。

改为**首尾各一个 `/* pstore-license */`**，守卫成为一对标记定界的块：

- 定位、逐字节比对、替换都只认这一对标记，不再依赖守卫位置
- `inject` 幂等：重复运行识别「已有守卫」跳过，不产生第二个守卫
- 标记计数分流：0=注入，1=旧格式（尾标记）自动升级为首尾标记，2=按新格式
  比对/升级，>2=结构异常明确报错
- 旧格式（历史只有尾标记的守卫）`inject` 时自动升级；`--check` 会要求先重跑
  `inject` 升级
- 页面文案里单独出现一次同名字符串不会被误判成守卫（凑不成一对）

`inject.test.js` 增补 6 个用例：首尾标记、幂等、游离单标记拒绝、多对标记拒绝、
外链 `<script src>` 跳过、旧格式升级。

### 修复：TLS 信任根与线上证书对不上导致设备连不上（fail-closed）

线上 `store.posc.net` 在 Cloudflare 后面，证书签发方已从 Let's Encrypt 切到
**Google Trust Services（链: posc.net → WE1 → GTS Root R4）**，但 `.so` 里内嵌的
信任根还是 Let's Encrypt（ISRG X1/X2）。逻辑是「只信内嵌根、设不上就让连接失败、
绝不回退系统 CA」，于是设备拒绝了合法的真证书 → `checkLicense`/`checkUpdate`
联网全部 `error:*` 连不上。这不是防护被绕过，是把自己人挡在门外。

根因是「钉单一 CA」在 Cloudflare 后面本就不成立：Cloudflare 会在 LE / Google
Trust Services / SSL.com 之间轮换签发 CA，钉死一家迟早断连，且无法远程修复。

改为**内嵌市面主流 CA 根证书（Mozilla 全量，约 120 张，curl `cacert.pem`）**，
仍绕开系统 CA 库：

- Cloudflare 用哪家公共 CA 都覆盖，换 CA 不再 fail-closed 断连
- 抓包代理（Charles/Fiddler/mitmproxy）装进系统的自定义根、自签证书仍过不了
  （不在内嵌库里），配合 `VERIFYHOST=2` 域名仍须匹配 —— 防自签、防常规抓包不变
- `tools/gen-ca-header.mjs` 重写为拉取 curl `cacert.pem` 并**校验官方 sha256** 后
  生成 `jsapi/src/Fetch/CloudCA.h`
- 合并重复：`LicenseCheck.cpp` 原本自带一份 ISRG X1/X2，与 `CloudCA.h` 分叉；现改为
  共用 `CloudCA.h`。`CLOUD_CA_PEM` 改成 C++17 `inline` 变量，避免被两个编译单元
  各存一份（否则 license.so 里重复 ~180KB）

代价：每个 `.so` 体积约 +180KB。上限：浏览器级信任，防网络抓包与自签，防不住公共
CA 误签或物理逆向 `.so`；防伪造授权仍由应用层 RSA token 签名保证，与信任哪些 CA 无关。

**须重编三个架构的 `.so` 并真机联网验证后再发版。** 源码与生成器已改，本次未重编 `.so`。

### 修复：密钥目录里两份同料副本，以及三处形同虚设的防线

`sdk/keys/dev-*.pem` 与 `manifest-*.pem` 逐字节相同（同一 SPKI
`18ebe1ee9b487bce`）——拆钥迁移把旧共享钥收成了 manifest 钥，却把源文件留在原地。
由此产生的三个问题一并修掉：

- **`make-zip.js` 的排除只挡文件名**。它拒绝 `dev-private.pem` 却照常打包
  `manifest-private.pem`，而两者是同一份材料，等于没少发出去任何密钥；反过来把
  `token-private.pem` 改个名就能溜进包。现改为按**内容 SPKI 指纹**判定：包内唯一
  允许的私钥是 `keys/manifest-private.pem`，token 私钥、来历不明的私钥、同料但改名
  或换位置的副本一律拒绝出包，模板目录也过同一道检查。基准指纹取自
  `signing_key.h`（即 `.so` 里焊死的那两把），改 `sdk/keys/` 动不了基准。
- **`sign-manifest.js` 的 legacy 回退已无意义**。回退到同料的 `dev-private.pem`
  签出来的结果一模一样，唯一效果是在 manifest 钥被误删时静默继续，吞掉「密钥目录
  被动过」的信号。已删除该回退，缺钥直接失败并提示跑 `gen-keys`。
- **`check-keys.js` 的提示含糊**。原来只笼统说「不要当 token 钥用」。现按指纹分三类：
  等于 token 钥判失败，等于 manifest 钥提示是冗余副本（删掉不丢材料），两者都不等则
  提示这是第三把钥、需人工确认签过哪些包。

`gen-keys.js` 新增 `pruneLegacy()`：迁移完成后删掉与 manifest 钥同料的
`dev-*.pem`，防止这个状态再次出现；指纹不同则保留并交给 `check-keys` 报出来。

仓库里那两份同料副本已删除（材料保留在 `manifest-*.pem`）。两把公钥、`signing_key.h`
与三个 `prebuilt/*.so` 均未改动，已发布的包和设备上的 token 不受影响。

### 文档：写明 manifest 钥的实际边界

manifest 私钥按设计随每个 zip 分发，且就是拆钥前那把共享钥的同一份材料，从未轮换。
先前 `KEYS-WARNING.txt` 写「若包内出现 dev-private.pem，这包作废」，读起来像是这把钥
不该外发，与实际不符。现在 `keys/README.md`、`GUIDE.md` §1.2 和包内警告统一说明：
manifest 签名只防误改与无钥篡改，挡不住拿到过 SDK zip 的人重签包；授权判定全靠只在
服务器的 token 钥。要让 manifest 签名具备对抗性，需改成每开发者一把钥 + 商店侧签发。

### chore: profiles.json 标注未编译机型

`aarch64-glibc-y01`、`aarch64-glibc-y02`、`aarch64-glibc-p61`、`arm-glibc-x51`
已登记但没有交叉编译产物，`check-keys` 每次都刷 4 条警告，把真缺口淹没。这四个加
`"planned": true`，`check-keys` 只列成说明；声明了 `ciArtifact` 却没落到 `prebuilt/`
的才报警告（提示跑 `fetch-artifacts`）。`--strict` 下两者仍判失败。

### chore: sdk/ 目录整理（scripts / tools / test）

- 日常出包脚本 → `sdk/scripts/`
- 维护脚本 → `sdk/tools/`（make-zip / fetch-artifacts / sync-sign / build-so）
- 测试 → `sdk/test/`
- CLI / 根 `package.json` / 文档路径已跟进；`_archive/` 与密钥未动

### feat: CLI `pstore-license-sdk` + `sdk/package.json`（0.1.0-beta.4）

- `bin/pstore-license-sdk.js`：setup / inject / libs / preflight / sign / check-keys /
  gen-keys / obfuscate，等价调用现有脚本。
- **不提供 `*.js.tpl`**：原生 `.so` + inject 已取代纯 JS 守卫模板。
- `VERSION` / 包版本 → `0.1.0-beta.4`。

### 文档：入口收拢 + SPEC 瘦身（协议真源）

- `README.md` 入口 + 脚本/CLI 命令表；上手在 `GUIDE.md`。
- SPEC 去掉未落地 npm 目录幻想稿，改为「已实现的 CLI + zip」；修正拆钥表述。

### 修复：manifest 验签排序两端分叉（会让付费应用全部起不来）

`sign-manifest.js` 的 `buildSigningInput()` 按 **key** 排序，`LicenseCheck.cpp`
的 `rebuildSigningInput()` 却先拼成 `key=value` 再对整行 `std::sort`。
`-`(0x2D) < `=`(0x3D)，所以一旦出现互为前缀的页面名（`page` 与 `page-abc`），
两端顺序分叉，签名输入不同 → RSA 验签必然失败。出包侧毫无征兆（照签成功），
reason 只报 `signature-mismatch`，极易误判成密钥或 `.so` 代次问题。
rollup 的 chunk 名带内容哈希，`page-<hash>` 随时可能出现。

源码修于 `d8179b0`（删掉那行 `std::sort` —— `std::map` 迭代顺序本身就是
key 升序）。`prebuilt/` 三个 `.so` 重编于 `3fb6df8`，产物取自 CI
（`native.yml` run #34，headSha `d8179b0`）：

```
x7 (aarch64-glibc-y02_1)  429936 -> 425832
s6 (arm-glibc-s61)        342768 -> 338672
a7 (arm-uclibc-a6p)       334596 -> 330492
```

各缩小约 4 KB，与移除 `std::sort` 的模板实例化一致。`check-keys.js` 通过，
两把公钥仍内嵌，SPKI 指纹未变。

真机 A/B 已验证（Y02-1，`apps/testpaid` 加与 `home` 互为前缀的 `home-detail` 页，
同一份代码只换包内 `.so`）：旧 `.so` → `manifest-failed:signature-mismatch`，
新 `.so` → `not-entitled`。后者在 `verifyManifest` 之后，即验签已过。
`arm-glibc-s61` / `arm-uclibc-a6p` 无对应机型，只过了 `readelf` 与 `check-keys`。

重编走 `.github/workflows/native.yml` + `sdk/fetch-artifacts.js`，
本机（Windows 无 WSL）编不了，详见 `GUIDE.md` 第 6 节末尾。

## 0.1.0-beta.3（2026-08-15）

### 破坏性变更：manifest 钥与 token 钥分离

以前 `sdk/keys/dev-private.pem` 同时签 `.amr` manifest 和后端离线授权 token。
zip 带上这把钥，持有者就能伪造任意设备的授权。

现在是两套钥：

- `manifest-private.pem`：只给 `sign-manifest.js`。可以进 zip。
- `token-private.pem`：只给后端。`make-zip.js` 拒绝打包它和旧的 `dev-private.pem`。
  （后续版本改为按内容指纹判定，见本文件顶部「密钥目录里两份同料副本」一节。）

`.so` 内嵌两把公钥，验包和验 token 各用各的。后端优先读
`PSTORE_TOKEN_SIGN_PRIVATE_KEY[_FILE]`，旧名 `PSTORE_SIGN_PRIVATE_KEY` 仍能启动但会打警告。

`gen-keys.js` 若看到旧 `dev-private.pem`，会收成 manifest 钥（已签的包不用重签），
再新生成 token 钥。

**上线必须同时做：** 服务器换成新的 `token-private.pem`，重编并下发 `.so`。
只换一边，联网领到的新 token 会对不上。设备上旧 token 会失效，联网后领新的。

旧 zip 里的 `dev-private.pem` 仍能伪造**旧** token；本版 `.so` 不再认那把钥签的 token。

### 工具

- `sdk/check-keys.js`：核对 `signing_key.h`、`keys/*.pem`、prebuilt `.so` 是否成对（SPKI 指纹）。
- `_lab/license-test` 增加 `npm run preflight`。
- `inject.js` 不再吞掉 `checkUpdate` 异常；守卫正文变了会重注入。
- README / SPEC 按**付费授权**与**免费更新**两条线重写；免费应用不注入守卫、不签 manifest。

## 0.1.0-beta.2（2026-08-09）

### 破坏性变更：出包改为半自动，`package-libs.js` 不再代跑出包与签名

`package-libs.js` 现在**只做一件事**：把 `prebuilt/` 的 `.so` 复制进应用
`libs/<arch>-<sku>/`。原先它在复制完之后会自动 `execSync('node ../aiot.js -q -p')`
再调 `sign-manifest.js`，想做成一步到位 —— 那条 shim 路径是相对字符串，而
`execSync` 的 `cwd` 是应用目录，于是 `../aiot.js` 按**应用目录**解析，对任何第三方
应用都必然 `MODULE_NOT_FOUND`（对 PStore 自己也不对，真实位置是 `../apps/aiot.js`）。
更糟的是失败点在 `.so` 已复制之后，留下「`.so` 到位但包没出没签」的半成品，
且 `die()` 之前已经写了文件。

出包命令高度依赖环境（全局 `aiot-cli` / 本地 `node_modules` / Node 24 需要 shim），
SDK 猜不准，所以不再代跑。**迁移：**把原来的一条命令拆成三条：

```bash
node <PStore>/sdk/package-libs.js <app>     # 复制 .so
aiot-cli -q -p                              # 出包（按自己环境选命令）
node <PStore>/sdk/sign-manifest.js <app>    # 签名
```

顺带加固：所有 profile 先整体校验再动手复制（任一未知或缺 `.so` 就先报错退出，
不留半成品），未声明 `licenseProfiles` 从「警告后继续」改为直接报错并列出可用值，
完成后打印后续两步提示。

### 修复

- **`package-libs.js` 不再静默覆盖自建 `.so`**。目标位置已有 `.so` 时默认跳过并保留，
  要用 `prebuilt/` 的版本顶掉得显式加 `--force`。原先无条件覆盖，日志里只显示一行
  正常的「复制成功」，看不出应用自己交叉编译的产物（可能改了 BASE URL、加了自定义
  校验）被换成了 prebuilt 版 —— 装到设备上才发现行为不对。
  另外只认 `libjsapi_pstore_license.so`，`libjsapi_bridge.so` / `libcurl.so` /
  `libsqlite3.so` 一概不碰，检测到会打印提示说明它们被原样保留。
- **`licenseProfiles` 新增直通模式，机型不在 `PROFILE_MAP` 里也能出包**。原先未知
  profile 一律 `die('未知 profile')`，挡住了两类合法用法：自建 `.so` 的，和新机型
  （必须先改 SDK 源码才能出包）。现在不在 `PROFILE_MAP` 里的条目按**包内目录名**
  处理，只校验 `libs/<该名>/libjsapi_pstore_license.so` 已存在，SDK 不复制任何东西。
  两种写法可在同一数组混用。直通条目连 `--force` 也不覆盖 —— 那是使用者自己的编译
  产物，SDK 手上没有「更新的版本」。
  兜底副本的取源也跟着修：原先写死 `plan[0].soSrc`，全直通场景下它是 `null` 会崩，
  现在先找有真实源的条目，全是直通就从应用自己的 `libs/<dirName>/` 拷一份上来。
- **`sdk/prebuilt/` 三个 `.so` 纳入版本库**（1.1 MB）。它们是交付 zip 的必需内容，
  原先只存在于本机未跟踪状态 —— 换台机器 clone 下来打 zip 会静默缺 `.so`。
- **`gen-keys.js` 不再给 zip 接收方凭空造出 `jsapi/` 目录**。它原来无条件
  `mkdirSync` + `writeFileSync` 写 `jsapi/src/license/signing_key.h`，而交付 zip 里
  没有 `jsapi/`，于是接收方目录里多出一个对他毫无用处的 header（他用的是
  `prebuilt/` 里编好的 `.so`，不自己编译）。现在检测到 `.so` 源码树不存在就跳过
  并说明原因。
- **`make-zip.js` 排除 `_archive/`**，否则接收方会看到已废弃的纯 JS 守卫实现
  并以为需要 import。
- **模板 `_lab/license-test` 的 build 脚本不再依赖 `../../node_modules`**。原写法
  `node ../../node_modules/aiot-vue-cli/src/cli.js` 在 zip 交付时必然失败 ——
  包内不含 `node_modules/`。改用 `npx aiot-cli`，并加 `_build-order` 字段按顺序
  写清每一步。

### 变更

- **归档纯 JS 守卫死代码**：`sdk/src/{guard,device,license}.js` → `sdk/_archive/js-guard/`。
  这三个文件已被 `.so` 取代（`inject.js` 注入的是 `require('pstore_license')` 的同步
  IIFE，不再 import 它们），此前唯一的「引用」来自 `obfuscate.js` 的清单与 SPEC 旧描述。
  `sdk/src/sign.js` 保留 —— 它是请求签名权威副本，仍在构建链路上。
- **文档修正**：README 的构建流水线原先会让人构建两遍签两遍；打包器放行改为推荐
  `sdk/patch-toolchain.js` 而非手抄 sed；SPEC §15.1/§15.4 描述的 `lib/`、`bin/`、
  `*.js.tpl` 目录逐个验证均不存在，已标注「未实现的构想」并补真实布局；
  SPEC §6 的「后台异步执行」设计未实现（`LicenseCheck.cpp` 无任何 `std::thread`），
  已标注。

### 新增（与后端同步）

- **文档：免费应用可单独使用 `checkUpdate`**。`.so` 里 `verifyManifest()` 只在
  `checkLicense` 路径调用，`checkUpdate` 不碰它、也不要求 `entitled`，只依赖
  `dev_sn` + 设备密钥 + `sku`。免费应用接更新检测无需签名 manifest、无需页面守卫
  （`inject.js` 对非付费应用直接 `exit 0`）。见 `README.md`「免费应用也能只用 checkUpdate」。
- **新增 `has_iap`（含应用内付费）纯展示标记**。`packages` 集合新增布尔字段，
  列表 / 详情 / check-update 三个接口都会返回。它与 `is_paid`、`authorized` 正交
  （免费包也可为 `true`），**不参与 license/授权判定**，`.so` 侧不读取该字段。
  商店不参与内购交易，所以它不是安全边界 —— 详见 `pstore-backend/SECURITY.md` §5.1。
- **修复 `sign-manifest.js` 抹掉 manifest 展示字段**：原实现从零构造
  `{appid, version, created_at, pages, signature}` 再整体覆盖，把 aiot-cli
  `steps/manifest.js` 已生成的 `appName` / `icon` / `quickjs` / `props` / `cert`
  全部丢弃 → 引擎注册时读不到名称和图标（`packages.json` 里为空串），
  **应用不出现在桌面上**。现改为在打包器 manifest 之上追加签名字段。
  签名输入格式未变（`appid\nversion\ncreated_at\npages`），预编译 `.so` 无需重编。
  注意字段顺序：`.so` 侧 `extractJsonString()` 是全文首次匹配，顶层 `version`
  必须排在 `quickjs.version` 之前（打包器插入顺序本身满足）。

## 0.1.0-beta.1（2026-08-02）

首个 beta zip 交付版（仅限可信接收方，内含共享私钥）。

- `require('pstore_license').checkLicense(appid)`：manifest RSA-SHA256 验签 +
  `.js.bin` 哈希比对 + 设备密钥 challenge-response + 离线 token（7 天）
- `require('pstore_license').checkUpdate(appid)`：更新检测，内存缓存 10min +
  磁盘缓存 30min，强制更新守卫拦截入口
- TLS CA 固定（ISRG Root X1/X2）+ 请求 HMAC 签名 + nonce/timestamp 防重放
- 反调试/反注入（TracerPid / LD_PRELOAD / maps 扫描）
- `.so` 混淆：strip + 符号隐藏 + OBFSTR 编译期字符串混淆（已验证产物无明文）
- 多架构预编译 `.so`：aarch64-glibc-y02_1 / arm-glibc-s61 / arm-uclibc-a6p
- 构建工具链：inject.js（守卫注入/--check）+ sign-manifest.js + package-libs.js
  + patch-toolchain.js + obfuscate.js + gen-keys.js
- 模板应用：`template/license-test/`（最小付费骨架，已在 Y02-1 真机验证）

已知边界：不防 `.so` 被整体替换；beta 密钥为共享测试密钥，正式版必须轮换。
