<!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
> 来源：[https://docs.posc.net/#/pstore/README](https://docs.posc.net/#/pstore/README)
> 提取日期：2026-09-13
> 资料类型：官方文档整理（未对原厂实现另行验证）

> 注意：此页属于站点附录 PStore SDK，不是 Falcon 核心框架 API。

# PStore License SDK

> **版本：0.1.0-beta.4（zip / 本地 package 交付）**
>
> 笔上跑的是 `libjsapi_pstore_license.so`（模块名 `pstore_license`）。
> 本目录提供 CLI `pstore-license-sdk` 与底层脚本：拷 `.so`、（付费）注入守卫、（付费）签 manifest、核对密钥。
> manifest 签名钥与离线 token 签发钥已分开：zip 只带 manifest 私钥，token 私钥只留服务器。

## 文档怎么读

| 文件 | 职责 |
|---|---|
| **[GUIDE.md](./GUIDE.md)** | **上手**：线性流程，照做一遍就能出包；含真机验证与排错表 |
| **[SPEC.md](./SPEC.md)** | **协议 / 威胁模型**：冲突时以它为准 |
| **本文** | 入口、免费/付费对照、**脚本命令表** |
| [CHANGELOG.md](./CHANGELOG.md) | 版本记录 |
| [keys/README.md](./keys/README.md) | 密钥文件说明 |
| 后端 `pstore-backend/SECURITY.md` | 服务端算法与部署配套 |

第一次接入 → 先看 **GUIDE**。查「某个脚本干什么 / 参数」→ 看下面命令表。查协议细节 → SPEC。

## 免费 vs 付费（同一颗 `.so`）

| | 免费 | 付费 |
|---|---|---|
| 目的 | `checkUpdate` 查商店有没有新版本 | 未开通 / 改包不能跑 |
| 调用 | 自己写 `checkUpdate(appid)` | `inject.js` 注入 `checkLicense`（默认再 `checkUpdate`） |
| `isPaid: true` | 不写 | 写 |
| `inject.js` / `sign-manifest.js` | **不跑** | **必跑**（签名必须在出包之后） |
| 包内 `.so` | **要** | **要** |
| 本地私钥 | 不用 | `manifest-private.pem` |

付费模板：`_lab/license-test/`（`package.json` 里有 `_build-order`）。

---

## 脚本命令表

统一入口（推荐）：

```bash
# 在应用目录，或末尾跟 <app>
npx pstore-license-sdk setup
npx pstore-license-sdk inject [--check] [<app>]
npx pstore-license-sdk libs [--check|--force] [<app>]
npx pstore-license-sdk preflight [<app>]
npx pstore-license-sdk sign [<app>]          # 付费，出包之后
npx pstore-license-sdk check-keys [--strict]
npx pstore-license-sdk gen-keys
```

没装 CLI 时等价直跑：`node <SDK>/bin/pstore-license-sdk.js <命令> …`
（在 SDK 目录 `npm link` 或 `npm i` 本目录后，即可用上面的 `npx pstore-license-sdk`。）

没有 `*.js.tpl`：旧纯 JS 守卫模板已废弃；页面守卫由 `inject` 写入，运行时是 `.so`。

### 目录

```
sdk/
├── bin/                 # CLI：pstore-license-sdk
├── scripts/             # 日常出包：inject / libs / sign / …
├── tools/               # 维护：make-zip / fetch-artifacts / sync-sign / build-so
├── test/                # node:test
├── prebuilt/ keys/ src/
├── profiles.json package.json VERSION
├── README.md GUIDE.md SPEC.md CHANGELOG.md
└── _archive/            # 旧纯 JS 守卫存档（不构建、不进 zip）
```

`<SDK>` = 你拿到的 PStore License SDK 目录；`<app>` = 应用目录。下面等价于 CLI 调到的底层脚本（均在 `scripts/` 或 `tools/`）。

### 日常出包（第三方应用）

| 命令 | 谁用 | 做什么 |
|---|---|---|
| `… setup` / `scripts/patch-toolchain.js` | 免费+付费，每台机一次 | 放行 `require('pstore_license')` |
| `… libs` / `scripts/package-libs.js` | 免费+付费，出包前 | 按 `licenseProfiles` 拷 prebuilt `.so` |
| `… preflight` / `scripts/preflight.js` | 免费+付费，出包前 | 一次跑 inject/libs/toolchain/amr 检查 |
| `… inject` / `scripts/inject.js` | **仅付费** | 每页注入守卫 |
| `… sign` / `scripts/sign-manifest.js` | **仅付费**，**出包后** | 签 manifest 并写回 `.amr` |
| `… obfuscate` / `scripts/obfuscate.js` | 可选 | JS 混淆（`pstore.obfuscate`） |
| `aiot-cli -q -p` / `npx …` / `node <dictpen>/apps/aiot.js -q -p` | 出包 | 生成 `.amr` |

硬顺序：

1. **`.so` 必须在出包前拷好**（否则包里没有 `libs/`，`require` 失败）。
2. **签名必须在出包后**（`sign-manifest` 读 `.falcon_/` 里的 `.js.bin`）。

### 密钥与 `.so` 产物

| 命令 | 做什么 |
|---|---|
| `… gen-keys` / `scripts/gen-keys.js` | 生成 / 迁移 manifest+token 钥，写 `signing_key.h` |
| `… check-keys` / `scripts/check-keys.js` | 头文件 / pem / prebuilt `.so` 公钥是否成对 |
| `… check-keys --strict` | 缺 prebuilt 的 profile 也失败 |
| `bash sdk/tools/build-so.sh [profile]` | 交叉编译（要 WSL/工具链；一般用 prebuilt） |
| `node sdk/tools/fetch-artifacts.js` | 从 CI 拉三个 ABI 的 `.so` 进 `prebuilt/` |

### 仓库维护（一般不用碰）

| 命令 | 做什么 |
|---|---|
| `node sdk/tools/sync-sign.js [--check]` | 同步 `sdk/src/sign.js` → 商店 `src/res/sign.js` |
| `node sdk/tools/make-zip.js` | 打 SDK zip 交付包 |
| `npm run test:sdk`（仓库根） | `sdk/test/` 下 node:test |

机型表：`sdk/profiles.json`（`package-libs` / `build-so` / `fetch-artifacts` 同一份）。当前交付默认有 prebuilt 的：`aarch64-glibc-y02_1`、`arm-glibc-s61`、`arm-uclibc-a6p`。

---

## 别跟商店自己的补丁搞混

| | SDK `scripts/patch-toolchain.js` | 商店根目录 `npm run patch:toolchain` |
|---|---|---|
| 放行谁 | **`pstore_license`** | **`bridge`**（外加一批 Vue/compiler 修复） |
| 谁跑 | 接 SDK 的第三方应用 | 只构建 **PStore 商店本体** |
| 能否互相代替 | **不能** | **不能** |

第三方应用（免费或付费）一律跑 **SDK 这份**。商店自己构建不替代你应用的 `setup`。

商店本体构建仍走根目录 `package.json`（`build` / `build:prod` / `test:sdk` 等），它不是付费应用，但会签 manifest 保留桌面 `appName` / `icon`。细节见 GUIDE，不要把商店脚本抄进第三方应用。

---

## 最短路径

```bash
# 每台开发机一次
npx pstore-license-sdk setup

# 免费：每次出包
npx pstore-license-sdk libs <app>
npx pstore-license-sdk preflight <app>
aiot-cli -q -p

# 付费：每次出包（签名在最后）
npx pstore-license-sdk gen-keys
npx pstore-license-sdk check-keys
npx pstore-license-sdk inject <app>
npx pstore-license-sdk libs <app>
npx pstore-license-sdk preflight <app>
aiot-cli -q -p
npx pstore-license-sdk sign <app>
```

完整步骤、reason 表、真机日志：全部在 **[GUIDE.md](./GUIDE.md)**。
