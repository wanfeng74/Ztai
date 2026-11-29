<!-- GENERATED FILE: DO NOT EDIT MANUALLY -->
> 来源：[https://docs.posc.net/#/pstore/keys/README](https://docs.posc.net/#/pstore/keys/README)
> 提取日期：2026-09-13
> 资料类型：官方文档整理（未对原厂实现另行验证）

> 注意：此页属于站点附录 PStore SDK，不是 Falcon 核心框架 API。

# SDK 密钥

**免费应用不需要这些文件。** `checkUpdate` 用设备密钥走 HMAC 请求头，不验 token RSA，也不验 manifest。

付费应用才用下面两套互不共用的 RSA-2048 钥。`*.pem` 已 gitignore，只留这份说明。

上手步骤见 [`../GUIDE.md`](../GUIDE.md) §1.2；脚本索引见 [`../README.md`](../README.md)。

| 文件 | 用途 | 能否进 zip |
|---|---|---|
| `manifest-private.pem` / `manifest-public.pem` | `sign-manifest.js` 签 `.amr` | 可以（公钥本来就嵌在 `.so` 里） |
| `token-private.pem` / `token-public.pem` | 后端签离线授权 token | **私钥不行** |

生成：

```bash
npx pstore-license-sdk gen-keys
```

若只有拆钥前的旧 `dev-private.pem`，脚本会把它收成 manifest 钥（已签的包不用重签），再新生成 token 钥，然后**删掉同料的 `dev-*.pem`**——留着两份同一把钥只会造成误判。token 钥必须换到服务器：`PSTORE_TOKEN_SIGN_PRIVATE_KEY_FILE`。

公钥变了之后要重编 `libjsapi_pstore_license.so`，并与后端新 token 钥一起上线。旧的离线 token 会失效，设备联网后会领新的。

核对：

```bash
npx pstore-license-sdk check-keys
```

## manifest 钥能防什么、不能防什么

manifest 私钥**按设计随每个 SDK zip 分发**，第三方开发者要用它给自己的包签名。它同时就是拆钥之前 `dev-private.pem` 的同一份材料，至今没有轮换过。

所以 manifest 签名 + `.js.bin` SHA-256 的作用是：

- 能防包在传输、安装过程中损坏或被无钥篡改；
- **不能**防拿到过任意一版 SDK zip 的人重新签一个改过的包。

真正的授权判定只在 token 钥这一侧：token 私钥只存在于 PStore 服务器，`.so` 用内嵌的 token 公钥验签，并把 token 严格绑定到 appid 与设备 SN。持有 SDK zip 伪造不了设备授权。

如果哪天要让 manifest 签名具备对抗性，必须改成「每个开发者一把钥 + 商店侧签发」，而不是继续共用这一把。

## 出包时的密钥策略

`sdk/tools/make-zip.js` 按**内容指纹**而不是文件名检查每个待打包文件：

- 指纹等于 token 公钥的私钥：拒绝出包；
- 指纹既非 manifest 也非 token 的私钥：拒绝出包；
- 与 manifest 私钥同料但不在 `keys/manifest-private.pem` 这个唯一位置（改名、多处副本、混进模板）：拒绝出包。

基准指纹取自 `jsapi/src/license/signing_key.h`，即 `.so` 里焊死的那两把，改 `sdk/keys/` 动不了判定基准。
