// qq-diag.js - 诊断环形缓冲：内存优先 + 节流落盘
//
// 真机取证（2026-09-24 卡顿排查，主人反馈「上下滑动非常卡、图片加载很慢」）：
//   宿主存储是「写一个键 = 整份 preferences.json 重写一次」——实测 2.19MB 的存储
//   每分钟被整份重写 **54 次**（≈118MB/分钟），而诊断原本是「每条事件写一次」：
//   `ob_store_diag` + `ob_sync_diag` 两个诊断键，加上 legacy 回迁的诊断，就让存储
//   每分钟被重写几十次。诊断只用于排查，不值得按事件付整份重写的代价。
// 所以：诊断先进内存环形缓冲，按 DIAG_FLUSH_MS 节流落盘（默认 60 秒一次），
// 页面隐藏/销毁时立即落盘 —— 真机上仍然读得到最近一分钟的证据，但写放大归零。
//
// 落盘时把「存储里已有的 + 内存里攒的」合并后写回（保留跨会话连续性，且不重复），
// 成功后清空内存缓冲；写失败则保留，下个窗口重试（不丢证据）。

export const DIAG_FLUSH_MS = 60000;
export const STORE_DIAG_KEY = 'ob_store_diag';
export const SYNC_DIAG_KEY = 'ob_sync_diag';
export const STORE_DIAG_LIMIT = 40;
// 2026-09-25：媒体换地址/下载失败会连着刷十几条（一次连拍就把历史挤没了），20 条不够排查，
// 提到 60。仍然是内存环形 + 节流落盘，每次只写这一个键的一份，写库体积不变。
export const SYNC_DIAG_LIMIT = 60;

// 诊断记录：stage + ts 打头，其余字段原样带上（与旧格式一致，真机读法不变）。
export function diagRecord(stage, info, ts) {
  const rec = { stage: String(stage == null ? '' : stage), ts: Number(ts) || Date.now() };
  if (info && typeof info === 'object') {
    for (const k of Object.keys(info)) rec[k] = info[k];
  }
  return rec;
}

// 环形缓冲：只保留最后 limit 条（就地裁剪，返回同一个数组便于复用）。
export function pushDiagRing(ring, record, limit) {
  const list = Array.isArray(ring) ? ring : [];
  list.push(record);
  const cap = Number(limit) > 0 ? Math.floor(Number(limit)) : 1;
  if (list.length > cap) list.splice(0, list.length - cap);
  return list;
}

// 合并「已落盘的旧环」与「内存里攒的新记录」：保序、只留最后 limit 条。
export function mergeDiagRing(stored, pending, limit) {
  const cap = Number(limit) > 0 ? Math.floor(Number(limit)) : 1;
  const merged = (Array.isArray(stored) ? stored.slice() : [])
    .concat(Array.isArray(pending) ? pending : []);
  if (merged.length > cap) merged.splice(0, merged.length - cap);
  return merged;
}

// 距离上次落盘是否已经超过节流窗口。
export function shouldFlushDiag(lastFlushAt, now, intervalMs) {
  const interval = Number(intervalMs) > 0 ? Number(intervalMs) : DIAG_FLUSH_MS;
  const last = Number(lastFlushAt) || 0;
  if (!last) return true;
  return Number(now) - last >= interval;
}

function storedRing(db, key, limit) {
  try {
    const value = typeof db.read === 'function' ? db.read(key) : null;
    let list = value;
    if (typeof list === 'string') { try { list = JSON.parse(list); } catch (_) { list = null; } }
    if (!Array.isArray(list)) return [];
    return list.slice(-limit);
  } catch (_) { return []; }
}

// 诊断缓冲区：push 只改内存并排一次节流落盘，flush 才真正写存储。
// setTimer/clearTimer/now 可注入，便于在 Node 里做确定性测试。
export function createDiagBuffer(options) {
  const opts = options || {};
  const setTimer = typeof opts.setTimer === 'function' ? opts.setTimer : (fn, ms) => setTimeout(fn, ms);
  const clearTimer = typeof opts.clearTimer === 'function' ? opts.clearTimer : (t) => clearTimeout(t);
  const now = typeof opts.now === 'function' ? opts.now : () => Date.now();
  const flushMs = Number(opts.flushMs) > 0 ? Number(opts.flushMs) : DIAG_FLUSH_MS;

  const state = {
    store: [],
    sync: [],
    db: null,
    timer: null,
    lastFlushAt: 0,
  };

  function dirty() {
    return state.store.length > 0 || state.sync.length > 0;
  }

  function schedule(db) {
    if (db) state.db = db;
    if (state.timer) return;
    const wait = Math.max(0, flushMs - (now() - state.lastFlushAt));
    state.timer = setTimer(() => {
      state.timer = null;
      flush();
    }, wait);
  }

  function writeRing(db, key, pending, limit) {
    const merged = mergeDiagRing(storedRing(db, key, limit), pending, limit);
    return db.write(key, merged) !== false;
  }

  // 立即落盘（节流窗口未到也可强制调用：页面隐藏/销毁时用）。
  function flush(db) {
    if (db) state.db = db;
    if (!dirty()) return false;
    const target = state.db;
    if (!target || typeof target.write !== 'function') return false;
    const pendingStore = state.store;
    const pendingSync = state.sync;
    let ok = false;
    try {
      ok = writeRing(target, STORE_DIAG_KEY, pendingStore, STORE_DIAG_LIMIT)
        && writeRing(target, SYNC_DIAG_KEY, pendingSync, SYNC_DIAG_LIMIT);
    } catch (_) { ok = false; }
    if (state.timer) { clearTimer(state.timer); state.timer = null; }
    if (!ok) {
      schedule(target); // 写失败：留证据，下个窗口重试
      return false;
    }
    state.store = [];
    state.sync = [];
    state.lastFlushAt = now();
    return true;
  }

  return {
    pushStore(db, stage, info) {
      state.store = pushDiagRing(state.store, diagRecord(stage, info, now()), STORE_DIAG_LIMIT);
      schedule(db);
    },
    pushSync(db, stage, info) {
      state.sync = pushDiagRing(state.sync, diagRecord(stage, info, now()), SYNC_DIAG_LIMIT);
      schedule(db);
    },
    flush,
    pending() {
      return { store: state.store.length, sync: state.sync.length, dirty: dirty(), scheduled: !!state.timer };
    },
    snapshot() {
      return { store: state.store.slice(), sync: state.sync.slice() };
    },
  };
}
