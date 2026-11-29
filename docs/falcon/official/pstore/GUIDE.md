<!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
> 来源：[https://docs.posc.net/#/pstore/GUIDE](https://docs.posc.net/#/pstore/GUIDE)
> 提取日期：2026-09-13
> 资料类型：官方文档整理（未对原厂实现另行验证）

> 注意：此页属于站点附录 PStore SDK，不是 Falcon 核心框架 API。

# PStore License SDK 上手教程

> 配套文档分工：
>
> | 文件 | 职责 |
> |---|---|
> | **本文 GUIDE** | **上手**：线性流程，照做一遍就能出包；含真机验证与排错 |
> | [`README`](./README.md) | 入口 + **脚本命令表**（查某个脚本干什么） |
> | [`SPEC`](./SPEC.md) | **协议 / 威胁模型**；冲突时以它为准 |
>
> 全文命令用统一 CLI `pstore-license-sdk`。装过 SDK（在 SDK 目录 `npm link`，或
> `npm i` 本目录）就能直接 `npx pstore-license-sdk …`；没装则用等价写法
> `node <SDK>/bin/pstore-license-sdk.js …`。`<SDK>` = 你拿到的 PStore License SDK
> 目录（内含 `bin/` `scripts/` `tools/`），`<app>` = 你的应用目录。

---

## 0. 先分清你要做哪种应用

这一步选错，后面全部白做。

| | 免费应用 | 付费应用 |
|---|---|---|
| `.so` 要不要打进包 | **要** | **要** |
| `package.json` 写 `isPaid: true` | 不写 | 写 |
| 跑 `inject.js` | **不跑** | **必跑** |
| 跑 `sign-manifest.js` | **不跑** | **必跑，且在出包之后** |
| 用到本地私钥 | 不用 | 用 `manifest-private.pem` |
| 未授权时的行为 | 照常运行 | 同一 tick 内 `finish()` |

两者共用同一个 `.so`，区别只在**调哪个导出函数**：免费调 `checkUpdate`，
付费由注入的守卫调 `checkLicense`。

`.so` 必打进包的原因：`require('pstore_license')` 是页面顶部的静态 require，
包里没有 `libs/` 就直接加载失败 → 白屏。这条对免费应用同样成立。

---

## 1. 一次性环境准备

每台开发机做一遍，不是每次出包。

### 1.1 放行原生模块名

```bash
npx pstore-license-sdk setup
# 等价: node <SDK>/scripts/patch-toolchain.js
```

打包器（aiot-vue-cli 内的 rollup）默认会把 `require('pstore_license')` 当普通模块解析，
报 `MODULE_NOT_FOUND`。这个脚本把模块名加进 external 白名单。幂等，重复跑无害。

`--check` 只查不改，`preflight.js` 会自动调它。

> 注意：**PStore 商店自己**那份 `npm run patch:toolchain`（根目录 `package.json`）
> 只放行 `bridge`，和这个脚本不是一套，别混用。

### 1.2 生成 manifest 签名钥（只有付费应用需要）

```bash
npx pstore-license-sdk gen-keys
npx pstore-license-sdk check-keys   # 立刻核对，别等出包才发现
# 等价: node <SDK>/scripts/gen-keys.js / check-keys.js
```

生成 `sdk/keys/` 下四个文件。**两把钥各司其职，混用等于没拆**：

| 文件 | 谁用 | 能进 zip 吗 |
|---|---|---|
| `manifest-private.pem` | 本地 `sign-manifest.js` 签包 | 可以 |
| `manifest-public.pem` | 焊进 `.so`（`MANIFEST_PUBLIC_KEY_PEM`） | — |
| `token-private.pem` | **只放服务器**，签离线授权 token | **绝对不行** |
| `token-public.pem` | 焊进 `.so`（`TOKEN_PUBLIC_KEY_PEM`） | — |

公钥焊死在 `jsapi/src/license/signing_key.h`，随 `.so` 编译进去。所以**换钥必须重编 `.so`**，
只换一边（只换服务器 / 只换 `.so`）会导致联网领到的 token 验不过。

旧的 `dev-private.pem` 是拆钥之前的共享钥，**进过 SDK zip，不能再当 token 钥用**。
`gen-keys` 会把它收成 manifest 钥后删掉同料副本；`check-keys.js` 按指纹分三种情况处置：
等于 token 公钥直接判失败，等于 manifest 钥提示删冗余副本，两者都不等则提示这是第三把钥、
需要人工确认签过哪些包。

要清楚 manifest 钥的边界：它**按设计随每个 zip 分发**，而且就是那把旧共享钥的同一份材料，
从未轮换。所以 manifest 签名只防误改与无钥篡改，挡不住拿到过 SDK zip 的人重签包；
真正的授权判定全靠只在服务器的 token 钥。细节见 [`keys/README`](./keys/README.md)。

---

## 2. 免费应用：完整走一遍

### 2.1 声明机型

`<app>/package.json`：

```json
{
  "appid": "8001XXXXXXXXXXXXX",
  "pstore": {
    "licenseProfiles": ["aarch64-glibc-y02_1"]
  }
}
```

**不要**写 `isPaid: true`。`licenseProfiles` 决定拷哪份 `.so`，免费应用也必须写。

Y02-1 用 `aarch64-glibc-y02_1`。当前 `sdk/prebuilt/` 只有三个能用：

```
aarch64-glibc-y02_1     Y02-1（本项目主力机）
arm-glibc-s61
arm-uclibc-a6p
```

> ℹ️ 这三个 `.so` 已于 2026-08-16 重编，含「验签排序」修复（`3fb6df8`，产物来自 CI）。
> `aarch64-glibc-y02_1` 已在 Y02-1 真机 A/B 验证；另两个只过了 `readelf` 与
> `check-keys`，没有对应机型可试。缺陷背景与重编方法见第 6 节末尾。

`profiles.json` 里还列了 y01 / y02 / p61 / x51，但**没有编译产物**，写了会在
`package-libs.js` 阶段失败。`check-keys.js` 会把缺哪些警告出来。

### 2.2 出包

```bash
cd <app>
npx pstore-license-sdk libs .     # 必须在出包之前
npx pstore-license-sdk preflight .
npx aiot-cli -q -p
```

顺序不能颠倒：`package-libs.js` 往 `libs/` 里放 `.so`，出包命令才会把它打进 `.amr`。
反了就是包里没有 `libs/`，笔上白屏。

Node 24 会撞 aiot-cli 的 http_parser，改用 shim：

```bash
node <dictpen>/apps/aiot.js -q -p
```

免费应用**不跑** `inject.js` 和 `sign-manifest.js`。前者见到非付费会自己跳过（但容易
让人误以为已经接了授权），后者免费路径根本不验。

### 2.3 页面里自己调

免费应用的 SDK **只做更新检测**，不拦启动、不验授权。强制更新也**不会**自动退出，
要提示还是要退出，UI 得你自己画。

```js
var L = require('pstore_license')
var u = L.checkUpdate('8001XXXXXXXXXXXXX')

if (!u || !u.ok) {
  // 查更新失败不是致命错误，绝对不要在这里退出应用
  console.warn('[pstore] 查更新失败: ' + ((u && u.reason) || 'no-response'))
  return
}
if (u.force_update) {
  // 商店勾了强制更新，或本地版本低于 min_required_version
  // 自己提示「请到 PStore 商店更新」，需要的话再 $falcon.$app.finish()
  return
}
if (u.has_update) {
  // 可选更新：提示去商店。应用自己不能下包安装
}
```

同步调用，内存缓存 10 分钟、磁盘 30 分钟，过期才真的阻塞联网。建议放启动页 `mounted`。

`download_url` 只发给已授权设备，免费应用拿不到也不该用——引导用户去 PStore 商店更新。

### 2.4 查更新 404 的排查顺序

`reason: http-404` 按这个顺序查，九成是前两条：

1. **这支笔打开过 PStore 商店吗** —— 没有就没有 `/userdata/pstore/.device_key`，
   请求发不出去（`reason` 会是 `no-device-key`）
2. **后端 `device_models` 有这支笔的 SKU 吗** —— SKU 对不上直接 404
3. 这个包发布到该机型了吗（审核通过 + 绑了机型）
4. appid 拼错了 → `not-listed`（当成没有更新，不是错误）

---

## 3. 付费应用：完整走一遍

### 3.1 标记付费

```json
{
  "appid": "8001XXXXXXXXXXXXX",
  "pstore": {
    "isPaid": true,
    "licenseProfiles": ["aarch64-glibc-y02_1"]
  }
}
```

模板直接抄 `_lab/license-test/package.json`（里面有 `_build-order` 字段写明顺序）。

### 3.2 出包（顺序是硬约束）

```bash
cd <app>
npx pstore-license-sdk check-keys          # 1. 先确认钥没问题
npx pstore-license-sdk inject .            # 2. 注入页面守卫
npx pstore-license-sdk libs .      # 3. 拷 .so（出包之前）
npx pstore-license-sdk preflight .         # 4. 复查
npx aiot-cli -q -p                       # 5. 出包
npx pstore-license-sdk sign .     # 6. 签名（出包之后）
```

两条颠倒了就出事的：

- **`.so` 必须在出包之前拷好** —— 否则 `.amr` 里没 `libs/`，`require` 失败，白屏。
- **签名必须在出包之后** —— `sign-manifest.js` 读 `.falcon_/` 里已编译的 `.js.bin`
  算哈希再写回 `.amr`。先签后出包 = 签到上一版的哈希，真机上必然
  `manifest-failed:hash-mismatch`。

`inject.js` 做的事：读 `src/app.json` 的页面清单 → 在每个块级 `<script>` 之后插入一段
同步 IIFE → 调 `checkLicense(appid)`，未授权或 `.so` 加载失败就 `finish()`。
默认还会调 `checkUpdate`，`force_update` 时拒绝进入并提示去商店；
`pstore.checkUpdate: false` 可以关掉这段，自己画 UI。

`inject.js . --check` 只校验不改文件，适合挂 CI。

### 3.3 商店侧

appid 必须在后台标为付费且审核通过。笔必须先打开过商店（写入设备密钥）。
未开通拒绝进入；开通后 `.so` 联网领一枚 7 天的离线 token，之后断网也能用。

**不要把 `token-private.pem` 放进应用或 zip。**

---

## 4. `.so` 相关的校验

这一节是本文重点。校验分两个完全不同的时机：**出包前**（你在电脑上查）
和**运行时**（`.so` 在笔上查）。

### 4.1 出包前：三道自检

#### `check-keys.js` —— 查密钥与 `.so` 是否配套

```bash
npx pstore-license-sdk check-keys
npx pstore-license-sdk check-keys --strict   # 缺 prebuilt 的 profile 也算失败
```

五项检查：

1. `signing_key.h` 里两把公钥能解析，**且互不相同**（相同 = 拆钥失败，直接判错）
2. `sdk/keys/*.pem` 与头文件的 SPKI 一致，且私钥与公钥配对
3. 遗留 `dev-*.pem` 按指纹分类（== token 钥判失败，== manifest 钥提示删冗余）
4. **每个 `prebuilt/*/libjsapi_pstore_license.so` 里都能找到两把公钥的 PEM 数据行**
5. `profiles.json` 与 `prebuilt/` 目录对照：标了 `planned` 的只列成说明，
   声明了 `ciArtifact` 却没落到 `prebuilt/` 的才报警告（`--strict` 下一律判失败）

第 3 项是这个脚本最有价值的地方：它直接在 `.so` 二进制里搜公钥的 base64 行，
所以能抓住「改了 `signing_key.h` 但忘了重编 `.so`」这种最容易犯、又最难查的错。
输出长这样：

```
[check-keys] manifest SPKI 18ebe1ee9b487bce
[check-keys] token    SPKI 10237d610e1badbd
[check-keys] so aarch64-glibc-y02_1 manifest=ok token=ok size=425832
```

指纹是 SPKI 的 SHA-256，可以直接和服务器对：

```bash
# 在服务器上，结果应等于上面的 token SPKI
openssl rsa -in token-private.pem -pubout -outform DER | sha256sum
```

**不打印私钥内容**，输出可以贴到工单里。

#### `package-libs.js` —— 查 `.so` 在不在包内该在的位置

```bash
npx pstore-license-sdk libs <app>            # 拷
npx pstore-license-sdk libs <app> --check    # 只查
```

按 `licenseProfiles` 保证 `libs/<包内目录>/libjsapi_pstore_license.so` 到位，
另放一份 `libs/libjsapi_pstore_license.so` 兜底。

**带 SKU 的目录名必须对**：Y02-1 是 `libs/arm64-y02_1/`。引擎按设备 ABI 挑子目录，
匹配不上会黑屏。纯 `libs/arm64/` 的回退路径没有实测过，别指望。

`licenseProfiles` 支持两种写法，可混用：

- **prebuilt**（名字在 `profiles.json` 里）→ 从 `sdk/prebuilt/` 复制
- **直通**（名字不在表里，如 `arm64-x7`）→ SDK 不复制，只检查文件已经在那儿了；
  用于自建 `.so`（改过 BASE URL 之类）或表里没有的机型

已存在的 `.so` 默认不覆盖，要用 prebuilt 顶掉加 `--force`；直通条目连 `--force` 也不动。
出错时先整体校验再动手，不会拷一半留个残局。

只认 `libjsapi_pstore_license.so`，不碰 `bridge` / `curl` / `sqlite3`。

#### `preflight.js` —— 出包前一次查齐

```bash
npx pstore-license-sdk preflight <app>
```

串起前面三个的 `--check`，外加一项：若目录里已有 `.amr`，检查包内 `manifest.json`
有没有 `signature`（付费包还查有没有 `pages`）。全只读，任一失败 exit 1，适合挂 prebuild。

### 4.2 运行时：`.so` 在笔上校验什么

付费应用调 `checkLicense(appid)` 时，`.so` 内部按顺序过这几关
（实现在 `jsapi/src/license/LicenseCheck.cpp`）：

**第 0 关 · appid 白名单**（`isValidAppid`）
appid 会拼进文件路径（`.update_cache.<appid>`）、JSON 请求体和 token 缓存键。
含路径分隔符或引号的值能导致路径穿越写任意文件。用白名单而非黑名单，
与后端 `main.go` 的 `appidPattern`、`store.vue` 的 `isSafeName()` 三端一致。
不合法 → `invalid-appid`。

**第 1 关 · 环境检测**（`CloudSec::is_debugged()` / `is_injected()`）
检测 TracerPid、LD_PRELOAD、可疑 maps。命中 → `compromised-environment`，
**不再往下走**。

> 抓包调试时这一关会拒绝，是**预期行为不是 bug**。`runDictPen` 的
> `LD_PRELOAD=sniff_hook.so` 就会触发。

**第 2 关 · 设备身份**
读 `dev_sn` 与 `/userdata/pstore/.device_key`，比对二者的 device_id。
对不上 → `sn-mismatch`（这就是「拷 `.amr` 到别的笔」被挡住的地方）。
没有密钥文件 → `no-device-key`（先打开一次商店）。

**第 3 关 · manifest 验签**（`verifyManifest`，这是防改包的核心）

按顺序做四件事：

1. 读安装目录的 `manifest.json`，比对 `appid` 与传入的一致（否则 `manifest-appid-mismatch`）
2. 用 `MANIFEST_PUBLIC_KEY_PEM` 做 **RSA-SHA256 验签**，签名输入是
   `appid \n version \n created_at \n` 再跟上每个页面的 `key=sha256`（按 key 排序）
   —— 不匹配 → `signature-mismatch`
3. **逐个重算 `.js.bin` 的 SHA-256**，与 manifest 里记的比对 —— 不一致 →
   `hash-mismatch:<页面名>`，缺文件 → `missing-jsbin:<页面名>`
4. 全过 → `manifest-ok`

第 2 步验的是「这份清单是我签的」，第 3 步验的是「盘上的代码就是清单里那份」。
两步都在才挡得住改包：只验签名的话，攻击者可以改 `.js.bin` 不改 manifest；
只比哈希的话，改完 `.js.bin` 顺手改 manifest 就行了。

**第 4 关 · 授权状态**
先看本地离线 token（`verifyLicenseToken`），用 `TOKEN_PUBLIC_KEY_PEM` 验签，
并**严格比对 payload 里的 appid 与 device_id**。这个比对是补过的洞：早先只验签名和
过期时间，导致 A 笔的 token 拷到 B 笔能用、便宜应用的 token 挪到贵应用的键下能用。
现在缺字段（旧 token 没有）一律算绑定失败，重走联网领新 token 自愈。

本地 token 不可用就走后端挑战-应答：`POST /api/device/challenge` 拿 nonce，
`POST /api/device/verify-challenge` 换 `{entitled, token, expires_at}`。
HTTP 非 2xx → `challenge-http-*` / `verify-http-*`。

TLS 只信任内嵌 CA（市面主流 CA 全量，绕开系统 CA 库），请求带 HMAC 签名，challenge 带 nonce + timestamp
防重放。

### 4.3 `.so` 校验挡不住什么

写清楚边界比夸大能力有用：

| 威胁 | 挡不挡 | 说明 |
|---|---|---|
| `.amr` 拷到别的笔装 | ✅ | 设备密钥绑 SN |
| actmgr 直接开内页绕过启动页 | ✅ | 每个页面都注入守卫 |
| 改 `.js.bin` 去掉校验 | ✅ | manifest 验签 + 逐文件哈希 |
| 改 manifest 配合改码 | ✅ | 签名用的私钥不在包里 |
| 中间人改后端响应 | ✅ | 内嵌 CA + 请求 HMAC |
| 重放旧响应离线过关 | ✅ | nonce + timestamp |
| 调试器 / 注入环境 | ✅ | 拒绝运行（副作用：抓包也被拒） |
| **换掉包内的 `.so`** | ❌ | 需要系统完整性支持，SDK 层面做不到 |
| 免费应用的强制更新 | ❌ | SDK 不会自动退出，UI 自己画 |

未授权时在**同一 tick 内**退出，没有「先渲染再拒绝」的窗口。但如果应用把内容画在
守卫之前，那是应用自己的问题。

---

## 5. 真机验证

```bash
export MSYS_NO_PATHCONV=1
ADB=/d/environment/adb-platform-tools/adb.exe   # 不是 AndroidSDK/platform-tools，那个目录不存在

$ADB shell "miniapp_cli debugApp <appid>"        # 先开日志路由，否则看不到 console
$ADB shell "tail -f /userdata/applog/YD_PEN_APP.log"
```

注意两件事：不开 `debugApp` 第三方 `console.*` 根本不落盘；开了之后**只有
`console.warn` 会写进日志**。

**免费应用**该看到：能正常进页，日志里有 `checkUpdate` 的 `ok` / `has_update` / `reason`。
商店发新版本后 `has_update=true`。

**付费应用**三步验：

1. 未开通 → `[pstore-license] 拒绝进入: <reason>` 然后 `finish`
2. 开通后 → 能进；拔网络再开还能进（离线 token 生效）
3. 手改一个 `.js.bin` → `manifest-failed:hash-mismatch:<页面>` → 拒绝

reason 常见三个：`no-device-key`（没开过商店）、
`compromised-environment`（在调试/抓包）、`manifest-failed:*`（签名或哈希对不上，
九成是签名和出包顺序颠倒了）。完整排错见下一节。

---

## 6. 出错先查这张表

| 现象 | 先查 |
|---|---|
| 白屏、`require` 失败 | `.so` 有没有打进包（`package-libs.js --check`），SKU 目录名对不对 |
| `MODULE_NOT_FOUND: pstore_license` | 跑过 `patch-toolchain.js` 吗 |
| `manifest-failed:hash-mismatch` | 签名是不是在出包**之前**跑的 |
| `manifest-failed:signature-mismatch` | `check-keys.js` 过不过；`.so` 和当前 `signing_key.h` 是不是同一代；页面名里有没有互为前缀的（见下方警告） |
| 付费应用领 token 失败 | 服务器 token 钥的 SPKI 与 `.so` 内 token 公钥是否一致 |
| `checkUpdate` 一直 404 | 笔开过商店吗；后端 SKU 对得上吗 |
| 抓包时应用起不来 | 正常，`compromised-environment` 是设计如此 |
| aiot-cli 报 http_parser | Node 24，改用 `apps/aiot.js` shim |

> ✅ **页面名互为前缀曾导致付费应用验签必然失败 —— 已修（`d8179b0`），`prebuilt/`
> 三个 `.so` 已重编（`3fb6df8`）并经 Y02-1 真机 A/B 验证。**
>
> 根因（`sign-manifest.js` 按 **key** 排序、旧 `LicenseCheck.cpp` 按整行 `std::sort`，
> 因 `-`(0x2D) < `=`(0x3D) 使 `page` / `page-<hash>` 两端排序分叉、签名输入不同）、
> 体积变化与 A/B 验证结论，完整记在 [`CHANGELOG`](./CHANGELOG.md) 的「manifest 验签
> 排序两端分叉」条目，这里不再重复。
>
> 只在一种情况下需要关心：你手上的 `.so` 还是旧代次（reason 卡在 `signature-mismatch`
> 且已排除密钥问题）。此时按下面走 CI 重编。
>
> ### 怎么重编（本机编不了，走 CI）
>
> 交叉工具链前缀见 `sdk/profiles.json`：
>
> ```
> aarch64-glibc-y02_1  aarch64-buildroot-linux-gnu-
> arm-glibc-s61        arm-buildroot-linux-gnueabihf-
> arm-uclibc-a6p       arm-rockchip1050-linux-uclibcgnueabihf-   ← 厂商工具链
> ```
>
> 这些都是 Linux ELF 工具链，Windows/Git Bash 跑不了，本机也没装 WSL，
> `sdk/tools/build-so.sh` 用不上。**正规路径是 `.github/workflows/native.yml`**：
> 它在裸 `ubuntu-latest` 上按 `tools/config.sh` 的 `PROFILES` 表 `wget`
> 下载工具链（不依赖任何私有容器镜像），编出 `.so` 后先 `readelf` 校验
> 架构/类型/体积、再查 `loli_log` 符号是否解析，最后上传三个产物
> `libjsapi_pstore_license-{x7,s6,a7}`。
>
> 改了 `jsapi/**` 推到 `pstore` 分支会**自动触发**，也可手动 `workflow_dispatch`：
>
> ```bash
> gh workflow run native.yml --ref pstore          # 手动触发（可选）
> gh run list --workflow native.yml --branch pstore --limit 5
>
> export GITHUB_TOKEN=$(gh auth token)
> node sdk/tools/fetch-artifacts.js                       # 拉最新 success 运行的三个产物
> npx pstore-license-sdk check-keys   # 确认两把公钥仍内嵌
> ```
>
> `fetch-artifacts.js` 只认 `pstore` 分支**最新**一次运行，且结论非 `success`
> 时直接退出（要用失败运行的产物得显式 `--allow-failed`）；写盘前校验 ELF
> 魔数与体积下限，缺任何一个架构都非零退出 —— 少一个架构等于那个机型装上黑屏，
> 而出包时不会有任何提示。
>
> 换工具链重编有 ABI 风险：新工具链可能引入目标设备 libc 不支持的符号版本，
> 导致 `.so` 加载失败——那比原缺陷严重。重编后**必须**用 `readelf` 核对
> 架构与最高 GLIBC 符号版本不高于原版，并跑 `check-keys.js` 确认两把公钥仍在。
> `arm-uclibc-a6p` 尤其要当心：uclibc 没有 glibc 那样的符号版本兼容保证，
> 换 uclibc 版本很可能装不上，且需要真机（A6P）验证。

---

## 7. 相关文档

- `README.md` —— 入口 + 脚本命令表（查某个脚本干什么）
- `SPEC.md` —— 威胁模型与协议细节（免费路径见 §9.4）
- `keys/README.md` —— 密钥文件职责
- `CHANGELOG.md` —— 版本变更
- `../pstore-backend/SECURITY.md` —— 后端签名与授权算法
