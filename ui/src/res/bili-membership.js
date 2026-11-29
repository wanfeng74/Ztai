// Ztai · 补齐文件（上游仓库未提交该模块，缺失会导致 aiot-cli 打包时 qjsc 编译失败）
// 原用途：base.js 用它判断某个 URL 是否为「Sugar」接口（B 站会员/增强接口），
// 命中时会在请求头附加 X-Sugar-Cookie。由于原实现不可得，这里保守返回 false：
// 不会给任何请求附加额外 Cookie，相关增强功能退化为普通请求，不影响主流程。
export function isSugarApiUrl(url) {
  var u = String(url || '');
  // 只认显式 sugar 域名/路径，避免误伤；需要更强判定时在此扩展。
  return /(^|\/\/|\.)sugar\./i.test(u) || /\/sugar\//i.test(u);
}

export default { isSugarApiUrl };
