<!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
> 来源：[https://docs.posc.net/#/pstore/SPEC](https://docs.posc.net/#/pstore/SPEC)
> 提取日期：2026-09-13
> 资料类型：官方文档整理（未对原厂实现另行验证）

> 注意：此页属于站点附录 PStore SDK，不是 Falcon 核心框架 API。

# PStore License SDK 规范

> 威胁模型与协议。接入步骤见 [`GUIDE.md`](./GUIDE.md)，脚本索引见 [`README.md`](./README.md)。
> 冲突时以本文 + 源码为准：`.so` → `jsapi/src/license/LicenseCheck.cpp`，后端 → `pstore-backend/`。

版本：与 [`VERSION`](https://docs.posc.net/#/VERSION) 对齐（当前 `0.1.0-beta.4`）。

---

## 1. 目标与范围

- 付费应用：防改包、防重放、防抓包；未授权同步退出。
- 免费应用：只接 `checkUpdate`，不注入 `checkLicense`、不签 manifest。
- 多架构：aarch64/glibc、armv7/glibc、armv7/uclibc（机型表见 `profiles.json`）。
- **不宣称**绝对防 root；目标是显著提高攻击成本。

---

## 2. 威胁模型

攻击者已 root，能读写 `/userdata`、改 `.js.bin` / `.so`、抓包 MITM。
假定：**不能**轻易伪造硬件 SN；**不能**拿到服务器上的 **token 私钥**。

两把 RSA 钥（已拆开）：

| 钥 | 谁持有私钥 | 用途 |
|---|---|---|
| **manifest** | 开发者本机（可进 SDK zip） | `sign-manifest.js` 签包内 manifest |
| **token** | **仅服务器**（绝不进 zip） | 签 7 天离线授权 token |

`.so` 内嵌两把公钥：`MANIFEST_PUBLIC_KEY_PEM` / `TOKEN_PUBLIC_KEY_PEM`。

---

## 3. 架构

```
信任根 = 两把 RSA 公钥焊在 libjsapi_pstore_license.so
                │
    ┌───────────┼───────────┐
    ▼           ▼           ▼
 manifest    challenge    TLS CA pin
 验签+哈希    +离线 token   (主流 CA 全量)
    │           │
    ▼           ▼
 同步 guard   7 天 token
 finish()     临期续签
```

付费链路：商店下载门（服务端）→ 出包签 manifest → 运行时 `.so` 校验 → 后端 challenge。
后两层是 SDK；前两层分别是商店与 `sign-manifest.js`。

---

## 4. 反改包

### 4.1 Manifest

1. **构建**：对每个 `.js.bin` 算 SHA256；用 **manifest 私钥** RSA-SHA256 签
   `{appid, version, created_at, pages}`（pages 按 **key** 字典序拼输入，与 `.so` 一致）。
   `sign-manifest.js` 在打包器已有 manifest 上**追加**字段，不整体覆盖（否则丢 `appName`/`icon`）。
2. **运行**：`checkLicense` 用 `MANIFEST_PUBLIC_KEY_PEM` 验签，再比对磁盘 `.js.bin` 哈希。
   失败 → `manifest-failed:*` → `finish()`。

### 4.2 `.so` 自身

- **没有**对 `.so` 再签一层；引擎 `manifest.cert` 管安装完整性。
- `.so` 侧已有：`strip`、`-fvisibility=hidden`（含 inlines-hidden）、`--gc-sections`、
  `--exclude-libs,ALL`、去 `build-id`、`-fstack-protector-strong`、`OBFSTR`、
  license 侧 Release 裁 `LOG_I`、反调试、挑战证明持有设备密钥。
  这套硬化经 `pstore_harden()` 统一套用到 **bridge 与 license 两个 `.so`**
  （此前只硬化 license，bridge 带全符号发布）。
- ollvm 控制流混淆：提供**可选构建开关** `-DPSTORE_OLLVM=ON`，注入
  `-mllvm -fla/-bcf/-sub/-split`。默认关；**需把交叉工具链换成 ollvm-clang**
  才能启用（当前是 GCC，无 ollvm；开关打开而非 clang 会 `FATAL_ERROR`）。
- 未做：`.so` 自校验哈希；ollvm 的实际启用（缺 ollvm-clang 交叉工具链）。

### 4.3 设备密钥

- 明文：`/userdata/pstore/.device_key` → `{device_id, key}`（商店首次联网写入）。
- `effective_key = HKDF-SHA256(salt=appid, ikm=raw_key || SN)`，`SN` 来自
  `/userdata/cfg/sys_config.conf` 的 `dev_sn`。
- 拷到别的笔：本地 `sn-mismatch`；即使改文件，后端用 master key 派生仍 401。

---

## 5. 挑战与离线 token

1. `POST /api/device/challenge` → `{nonce, timestamp}`（设备身份在签名头，不在 body）。
2. `.so`：`HMAC-SHA256(effective_key, nonce||appid||timestamp)`。
3. `POST /api/device/verify-challenge` → `{entitled, token, expires_at, config?}`。
4. Token：`{appid, device_id, entitled, issued_at, expires_at}`，**token 私钥**签发；
   `.so` 用 `TOKEN_PUBLIC_KEY_PEM` 验，并核对 `appid` / `device_id==dev_sn`。
   有效期 **7 天**，**无宽限期**；临期窗口内机会性续签（可云控）。

`timestamp` 容忍 ±300s；`nonce` 一次性（`api_nonces`）。

---

## 6. Guard 行为

- `inject.js` 注入同步 IIFE：`checkLicense` 未授权或 `.so` 加载失败 → 同 tick `finish()`。
- 默认再 `checkUpdate`；`force_update` → 拒绝进入（付费）。`pstore.checkUpdate=false` 可关。
- 无后台线程：网络刷新阻塞调用方；缓存命中不联网。
- 免费应用不注入；自己调 `checkUpdate`，强制更新也不自动 `finish()`。

---

## 7. TLS 与防重放

- 内嵌市面主流 CA 根（Mozilla 全量，`tools/gen-ca-header.mjs` 生成），绕开系统 CA 库，
  `CURLOPT_CAINFO_BLOB`；钉扎失败则不发请求。服务端在 Cloudflare 后面，换 CA 不影响；
  抓包代理/自签根不在内嵌库里 → 过不了。（早先只信 LE，Cloudflare 切 GTS 后全断。）
- 签名请求 `FOLLOWLOCATION=0`。
- 防重放：nonce + timestamp（见 §5）。

---

## 8. JS 混淆（可选）

- `obfuscate.js` + `pstore.obfuscate.preset`：`off` / `safe` / `strong`。
- 主要服务商店 `src/res/*`；第三方模板通常不用。
- **不要**混淆 `sdk/src/sign.js`（权威副本）。
- 敏感 URL/路径在 **C++ `OBFSTR`**，不是「构建加密、`.so` 解密给 JS」。

---

## 9. 更新检测

```js
require('pstore_license').checkUpdate(appid)
// { ok, has_update, version, force_update, min_required_version,
//   description, checksum, size, download_url, local_version, reason }
```

- `GET /api/device/check-update?sku=`；响应可捎带 `config`（TTL 等，见运行期云控）。
- 内存/磁盘缓存过期才联网；`download_url` 仅已授权设备。
- 免费 / 付费选用见 [`README.md`](./README.md)；清单见 [`GUIDE.md`](./GUIDE.md)。

---

## 10. 多架构

- 机型表单一来源：`profiles.json`。当前 CI/prebuilt：**y02_1 / s61 / a6p**。
- 包内目录：`libs/<arch>-<sku>/libjsapi_pstore_license.so`（如 `libs/arm64-y02_1/`）。
- armv7 glibc 与 uclibc **不能**共用同一 `libs/arm/`。
- SKU 名以真机实测为准，**不要**用后台 SKU 字符串反推（X7P ≠ `y02`，真机是 `popcorn`）。
- 细节与踩坑：`docs/05-miniapp-dev/09-native-module-build.md` §4。

---

## 11. 后端配套（摘要）

| 能力 | 说明 |
|---|---|
| challenge / verify-challenge | §5 |
| check-update | `force_update` / `min_required_version` / `checksum` / `download_url` + 可选 `config` |
| `packages.has_iap` | 展示标记，不参与授权 |
| `api_nonces` | 防重放 |
| 环境变量 | `PSTORE_TOKEN_SIGN_PRIVATE_KEY[_FILE]`（旧名 `PSTORE_SIGN_*` 仍可用但警告） |

算法细节：`pstore-backend/SECURITY.md`。

---

## 12. 交付与目录（已实现）

### 12.1 两种用法

1. **本仓库 / zip**：解压后
   `node <sdk>/bin/pstore-license-sdk.js <命令> [<app>]`
   或 `node <sdk>/scripts/<脚本>.js`（与 CLI 等价）。
2. **本地 npm 包**：`sdk/package.json` 包名 `pstore-license-sdk`，
   `bin.pstore-license-sdk` → `bin/pstore-license-sdk.js`。
   `npm link` / `npm install file:…/sdk` 后可用 `pstore-license-sdk` / `npx pstore-license-sdk`。

打 zip：`node sdk/tools/make-zip.js` → `dist/pstore-license-sdk-<VERSION>.zip`
（`sdk/` + `template/`←`_lab/license-test`）。密钥策略按**内容指纹**判定，不看文件名：
包内唯一允许的私钥是 `sdk/keys/manifest-private.pem`；token 私钥、来历不明的私钥、
与 manifest 同料但改名或换位置的副本，一律拒绝出包。基准指纹取自 `signing_key.h`。

### 12.2 为什么没有 `*.js.tpl`

旧草案里的 `license.js.tpl` / `guard.js.tpl` 属于**纯 JS 守卫**时代。
现已由 `libjsapi_pstore_license.so` + `inject` 注入的同步 IIFE 取代，**不再向应用拷 JS 模板**。
`_archive/js-guard/` 仅存史，不参与构建、不进 zip。

### 12.3 目录

```
sdk/
├── package.json / VERSION / profiles.json
├── bin/pstore-license-sdk.js      # CLI
├── scripts/                       # 日常出包脚本
│   inject / package-libs / sign-manifest / patch-toolchain
│   preflight / gen-keys / check-keys / obfuscate
├── tools/                         # 维护：make-zip / fetch-artifacts / sync-sign / build-so
├── test/                          # node:test（不进 zip）
├── README.md / GUIDE.md / SPEC.md / CHANGELOG.md
├── prebuilt/<profile>/libjsapi_pstore_license.so
├── keys/                          # *.pem gitignore；README 说明职责
├── src/sign.js                    # 请求 HMAC 权威副本（商店用）
└── _archive/                      # 旧纯 JS 守卫，不构建、不进 zip
```

命令表：[`README.md`](./README.md)。

### 12.4 里程碑（原 Phase 1–6）

| 项 | 状态 |
|---|---|
| manifest 签名 + `.so` 验签/哈希 | 已落地 |
| challenge + 离线 token（独立 token 钥） | 已落地 |
| TLS CA pin + nonce 防重放 | 已落地 |
| inject / package-libs / preflight / check-keys | 已落地 |
| checkUpdate + 多 ABI prebuilt | 已落地 |
| CLI `pstore-license-sdk` + `sdk/package.json` | 已落地（beta.4） |
| bridge+license 统一 Release 硬化（pstore_harden） | 已落地 |
| ollvm 构建开关 `-DPSTORE_OLLVM`（需 ollvm-clang 工具链） | 开关已落地 / 实启用未做 |
| `.so` 自校验哈希 | 未做（可选） |

---

## 13. 已知限制

- 替换整颗 `.so` 并同步改引擎 cert：SDK 无额外验签。
- 已 root 的坚定攻击者最终仍可能逆向；成本问题，不是绝对安全。
- 无网且 token 过期：付费应用打不开。
- RISC-V（如 S7）未覆盖。

---

## 14. 相关源码

| 路径 | 角色 |
|---|---|
| `jsapi/src/license/LicenseCheck.cpp` | `.so` 行为真相 |
| `jsapi/src/license/signing_key.h` | 两把公钥 |
| `sdk/scripts/sign-manifest.js` / `inject.js` / `check-keys.js` | 出包侧 |
| `sdk/src/sign.js` + `sdk/tools/sync-sign.js` | 商店请求签名 |
| `pstore-backend/security.go` | token 签发 / challenge |
| `pstore-backend/SECURITY.md` / `api.md` | 后端文档 |
