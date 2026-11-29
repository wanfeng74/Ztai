// qq-follow.js - 跟随滚动合并器
//
// 2026-09-24 卡顿修复：气泡图片「加载完成」和「本地缓存成功」各触发一次跟随回底，
// 而每次回底都要走 $nextTick + 定时器 + 两次 getComponentRect + scrollToElement。
// 一屏 30 张图 = 60 条这样的链路，在不做虚拟化的 Weex 列表上是滚动卡顿的直接来源。
// 把窗口内的多次请求合并成一次真正的回底即可：回调自己会重新读 DOM 现状，
// 所以「只跑最后一次」与「每次都跑」在结果上等价。
//
// 强制跟随（开会话 / 发言 / 桌面往返）不受合并窗口约束：它会取消待执行的合并请求，
// 立刻执行，语义与旧实现一致。

export const FOLLOW_COALESCE_MS = 150;

export function createFollowCoalescer(options) {
  const opts = options || {};
  const setTimer = typeof opts.setTimer === 'function' ? opts.setTimer : (fn, ms) => setTimeout(fn, ms);
  const clearTimer = typeof opts.clearTimer === 'function' ? opts.clearTimer : (t) => clearTimeout(t);
  const delayMs = Number(opts.delayMs) > 0 ? Number(opts.delayMs) : FOLLOW_COALESCE_MS;

  let timer = null;
  let pendingRun = null;

  function cancel() {
    if (timer === null) return;
    clearTimer(timer);
    timer = null;
    pendingRun = null;
  }

  function fire() {
    const run = pendingRun;
    timer = null;
    pendingRun = null;
    if (typeof run === 'function') { try { run(); } catch (_) { /* 跟随失败不影响页面 */ } }
  }

  return {
    // force=true：取消待执行的合并请求并立刻执行（强制跟随）
    // force=false：窗口内只有第一次会真正排程，其余合并掉
    request(run, force) {
      if (typeof run !== 'function') return false;
      if (force) {
        cancel();
        try { run(); } catch (_) { /* ignore */ }
        return true;
      }
      if (timer !== null) return false;
      pendingRun = run;
      timer = setTimer(fire, delayMs);
      return true;
    },
    pending() { return timer !== null; },
    cancel,
  };
}
