# 笔上 QQ 与 NapCat Worker

> 资料类型：本项目实现整理

## 职责分离

| 组件 | 负责 | 不负责 |
|---|---|---|
| 词典笔 AMR | QQ UI、设备能力、会话展示、用户操作 | 运行 QQNT/NapCat、持有 Worker 管理凭据 |
| Node.js 控制面 | 设备身份、授权、更新、实例路由、媒体中转 | 直接模拟 QQ 协议 |
| NapCat Worker | 容器生命周期、WebUI、OneBot 连接、实例隔离 | 把 QQ 密码或 WebUI 凭据返回设备 |
| NapCat/QQNT | QQ 登录和实际 Action/Event | 直接被设备访问 |

## 通道

```text
设备 WebSocket → 控制面设备网关 → Worker WebSocket → NapCat OneBot
设备 HTTP     → 控制面 API       → Worker/服务端服务
```

当前代码同时保留设备级通道和实例级通道。实例由服务端绑定，设备不能任意切换到其他实例。

## OneBot 覆盖

协议清单要求保留 NapCat 的 **179 个 Action 和 31 个 Event**。不支持或被安全策略拦截时返回结构化原因，不能伪造成功。设备端的高级 API 页面只提供需要明确参数的调用，敏感凭据类 Action 不向设备透传。

## 登录状态

部署页会根据 Worker/NapCat 状态显示准备中、等待二维码、登录中或已登录。二维码刷新、快捷登录和断线恢复由 Worker 代理；设备只消费脱敏后的状态和二维码数据。

## 消息可靠性

服务端先把 Worker 收到的事件写入实例消息日志，再尝试实时投递。设备前后台连接使用实例序号同步并去重，断线补收不依赖单次 WebSocket 在线状态。

## 安全边界

- 设备不接触 Admin Token、Worker Token、NapCat WebUI Token 或 QQ 密码。
- 每台设备只能访问绑定 Worker/实例。
- Action 的读写、凭据、人工确认和未实现状态由服务端策略层决定。
- Worker 与 NapCat 的 Docker 数据目录不属于设备端文件系统。

**NapCat 镜像里的 QQ/QQNT 会过期（否则新登录会被 QQ 拒）**：真机现象（2026-09-25）：部署/扫码时报
`serverErrorCode: 45`/「你当前使用的QQ版本过低，请前往QQ官网下载最新版QQ后重试」—— 不是我们的业务代码问题，
是容器里的 QQ 版本低于 QQ 服务端当前门槛。

- **生产实际用的是自建镜像**：`BIXIA_NAPCAT_IMAGE=localhost/bixia-napcat:<QQ构建号>`（当时是 `qq40990`，
  另有一个 `qq40990-test2` 测试构建）。所以处理办法 = **用更新的 QQ/NapCat 重建这个本地镜像**，
  而不是把 env 换成上游镜像（上游 `mlikiowa/napcat-docker` 只是仓库里的默认值：`.env.example` 里那份，
  当前已升到 `v4.18.28` / `sha256:2cc70b45…36b5`，只在没有 env 覆盖时生效）。
- 换镜像必须**重启 worker**（镜像在 worker 启动时读一次）。**2026-09-25 深夜起 `KillMode` 已由
  `control-group` 改为 `process`，重启 worker 不再带走容器**（线上实测：11 个容器全部存活、Uptime 连续、
  实例保持 `logged_in`、无需重新扫码）。但**换镜像本身仍需重建容器**（`restart` 不换镜像），
  那一步才会让用户掉登录、需要重新扫码 —— **必须选低峰期并提前告知用户**。
  细节见 `docs/linux-deployment.md` §4。
- 已经登录成功的实例不受版本门槛影响（它们是在门槛生效前登进去的），所以在换镜像前它们仍可正常使用。

## 验证边界

Action/Event 清单、路由和结构化错误可以用自动化验证；真实 QQ 收发、扫码后的登录态、媒体上传和设备显示必须在真机/手机 QQ 上验证。详见 [验证边界与未完成项](验证边界与未完成项.md)。

## 官方参考

- [全局事件](../official/app/event/global.md)
- [页面导航](../official/app/event/jump.md)
- [应用包管理](../official/jsapi/system/falcon/pm.md)
- [应用升级](../official/jsapi/system/falcon/updater.md)
