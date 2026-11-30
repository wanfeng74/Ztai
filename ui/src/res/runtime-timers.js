// Ztai · 补齐文件（上游仓库未提交该模块，缺失会导致 aiot-cli 打包时 qjsc 编译失败）
// 语义：与运行时的全局定时器等价。原模块名暗示「页面/运行时感知的定时器」，
// 但仓库里没有任何实现可参考；这里提供直通实现，行为与直接调用全局 setTimeout 一致。
const _g = typeof globalThis !== 'undefined' ? globalThis : {};

function _pick(name) {
  if (_g && typeof _g[name] === 'function') return _g[name].bind(_g);
  return function () { return 0; };
}

export function setTimeout(fn, ms) { return _pick('setTimeout')(fn, ms); }
export function setInterval(fn, ms) { return _pick('setInterval')(fn, ms); }
export function clearTimeout(id) { return _pick('clearTimeout')(id); }
export function clearInterval(id) { return _pick('clearInterval')(id); }

export default { setTimeout, setInterval, clearTimeout, clearInterval };
