// ===== 多上游服务目录（upstreams.js）本体占位版（2.0.89）=====
// LoliAPP 本体的内置哔哩页固定走 api.loliyc.com（见 base.js BILI_API_URL 钉死），
// 不存在多上游/服务目录概念。本文件只为 apps/bilis.vue 的 import 提供签名兼容：
// svcAppFromPayload 恒 null → 页面永不进入 _svcCtx 分支（数据域/请求全回落全局
// 固定线路）；getUpstream 恒 null → ensureSvcCaps 不会被触发（其调用点在 _svcCtx
// 存在时才会走到）。
export function listUpstreams() { return []; }
export function getUpstream(id) { return null; }
export function findUpstreamByBaseUrl(baseUrl) { return null; }
export function addUpstream(opts) { return null; }
export function removeUpstream(id) { return false; }
export function setUpstreamEnabled(id, enabled) { return false; }
export function renameUpstream(id, name) { return false; }
export function probeUpstreamEntry(entry, force) { return Promise.resolve(false); }
export function probeAllUpstreams(force) { return Promise.resolve([]); }
export function collectServiceApps(svcTypeRoutes, primaryServices) { return []; }
export function svcAppFromPayload(payload) { return null; }
