// qq-legacy-merge.js - 一次性回迁：acct_<qq>_ 前缀键 → 裸键
//
// 产品已回到「一台设备 = 一个 QQ」，账号命名空间（ob_accounts / ob_account_current、
// acct_<qq>_ 前缀隔离、按账号切换）整个删除。但用户笔上已经存在带前缀的键，例如
// acct_1329253961_ob_msg_group_390831568 / acct_1329253961_ob_msg_cursor /
// acct_<qq>_ob_read_* / acct_<qq>_ob_msgarc_* / acct_<qq>_ob_chat_list /
// acct_<qq>_ob_hidden_chats。删掉隔离后如果只是把读写切回裸键，用户会看到
// 「聊天记录 / 已读 / 游标全没了」，所以必须在读取端把这些历史键搬回裸键。
//
// 为什么只能在读取端搬：宿主 Dbase 没有 keys()（本机已知事实，Falcon 存储的同步
// read 还只能看到 hydrate 过的键），枚举不出前缀键，无法在启动时一次性遍历搬迁。
// 于是把回迁做进「读」里（readStoreWithLegacy）：读到哪个键就把历史值**合并**进裸键。
//
// 合并而不是二选一，是拿真机基线 `prefs-baseline-before-multiaacct-removal.json`
// 实测定的（128 键 = 40 裸 + 88 acct_，其中 81 个属于本 QQ）：
//   - acct_ 是「多账号时期」的活跃数据，明显更新：ob_msg_cursor 裸 seq=276 /
//     updatedAt=1789860424726，acct_ seq=43186 / updatedAt=1790247267526（新 4.5 天）；
//   - ob_read_* 的 updatedAt 同样是 acct_ 更新；ob_sync_diag / qqbot_payload 亦然；
//   - 消息 / 会话 / 表情数组里，除 ob_add_requests 外**每个 acct_ 数组都是裸键的超集**
//     （8→18、2→118、50→73…）；ob_add_requests 则是「两条不同的请求」，谁都不是超集。
// 所以裸键是启用多账号之前的旧快照，单纯「裸键优先」会把游标拉回 276 → 重放上千条
// 事件（就是之前修过的抖动）；而单纯「acct_ 优先」在回迁一次之后，裸键继续前进，
// 下次启动又会被冻结的 acct_ 值压回去。两种单向取舍都会回退，必须做单调合并。
//
// 合并规则（mergeLegacyValue）保证**单调**：只增不减、只取更新的，于是天然幂等 ——
// 回迁后裸键 == 合并结果，再读不会重复写，也不会被 acct_ 拖回去。
//   数组：把只在裸键里的条目（更旧、且没被 acct_ 覆盖）前置，再接 acct_ 的全量，
//         两边重复的条目只保留 acct_ 那份；acct_ 是超集时结果就等于 acct_。
//   对象：按 updatedAt（缺失时退 seq）取更新的一方；无从比较时保守保留裸键。
//   数字：取较大值。
// 其它未知形状：保守保留裸键（宁可不合并，也不覆盖可能更新过的数据）。
//
// 不丢数据的保证：acct_* 历史键**永不删除**（留着当备份，合并可以反复发生），
// 也**永不新写**（新数据一律写裸键）。合并结果写回裸键失败（宿主写失败）时不影响
// 本次读取，下一次读还会再试 —— 最坏情况只是每次多一次回退读，任何情况下都不会丢。
import { readStored } from './qq-account.js';

export const LEGACY_ACCOUNT_KEY_PREFIX = 'acct_';

export function hasStoredValue(value) {
  return value !== null && value !== undefined && value !== '';
}

// 历史键类型，只用于诊断：真机上读 ob_store_diag 就能看到到底搬回了哪一类键。
export function legacyStoreKeyKind(key) {
  var name = String(key == null ? '' : key);
  if (name.indexOf('ob_msgarc') === 0) return 'archive';
  if (name.indexOf('ob_msg_cursor') === 0) return 'cursor';
  if (name.indexOf('ob_read_') === 0) return 'read';
  if (name.indexOf('ob_msg_') === 0) return 'message';
  if (name === 'ob_chat_list') return 'chat_list';
  if (name === 'ob_hidden_chats') return 'hidden_chats';
  return 'other';
}

// acct_<qq>_<key>；键本身已经带前缀、或没有当前 QQ 时返回空串（没有回退路径）。
export function legacyAccountKey(key, qqUin) {
  var name = String(key == null ? '' : key);
  var qq = String(qqUin == null ? '' : qqUin).trim();
  if (!name || !qq || name.indexOf(LEGACY_ACCOUNT_KEY_PREFIX) === 0) return '';
  return LEGACY_ACCOUNT_KEY_PREFIX + qq + '_' + name;
}

// 数组条目去重口径：优先消息 / 请求 id；没有 id 的条目视为不可去重，一定保留。
function legacyEntryId(item) {
  if (item === null || typeof item !== 'object') return '';
  var raw = item.msgId || item.messageId || item.id || item.flag;
  return raw === undefined || raw === null ? '' : String(raw);
}

function mergeLegacyArray(current, legacy) {
  var currentIds = Object.create(null);
  for (var c = 0; c < current.length; c += 1) {
    var curKey = legacyEntryId(current[c]);
    if (curKey) currentIds[curKey] = true;
  }
  // 2026-09-24 卡顿修复：裸键已经把 acct_ 的条目全包含了（acct_ 是冻结的备份，这是稳态）
  // 时，数据没有任何增量 —— 直接返回裸键原样。旧实现会把这些条目按 acct_ 的顺序重排，
  // 于是「合并结果 ≠ 裸键」永远成立，**每读一次就回写一次整份存储**：真机实测每条消息
  // 触发 3 次 legacy 回迁写回，整份 2.19MB 存储每分钟被重写 54 次。这里保持一致顺序，
  // 让回迁真正幂等（写一次即收敛）。
  var missingFromBare = false;
  for (var m = 0; m < legacy.length; m += 1) {
    var legacyId = legacyEntryId(legacy[m]);
    if (!legacyId || !currentIds[legacyId]) { missingFromBare = true; break; }
  }
  if (!missingFromBare) return current;
  var legacyIds = Object.create(null);
  for (var i = 0; i < legacy.length; i += 1) {
    var id = legacyEntryId(legacy[i]);
    if (id) legacyIds[id] = true;
  }
  var bareOnly = [];
  for (var j = 0; j < current.length; j += 1) {
    var curId = legacyEntryId(current[j]);
    if (!curId || !legacyIds[curId]) bareOnly.push(current[j]);
  }
  // acct_ 是超集时 bareOnly 为空，结果就是 acct_ 本身（保持它自己的时间顺序）；
  // 否则把裸键独有的（更旧的）条目前置 —— 这样第二次读到的顺序与写回的一致，不再重复写。
  return bareOnly.length ? bareOnly.concat(legacy) : legacy;
}

// 游标 / 已读标记的「新旧」口径：先看 updatedAt，再看 seq。
function legacyStampOf(value) {
  if (!value || typeof value !== 'object') return null;
  var fields = ['updatedAt', 'seq'];
  for (var i = 0; i < fields.length; i += 1) {
    var n = Number(value[fields[i]]);
    if (isFinite(n) && n > 0) return n;
  }
  return null;
}

// 单调合并：结果永远「不小于」两边，所以幂等 —— 合并后裸键继续前进也不会被 acct_ 拖回去。
export function mergeLegacyValue(current, legacy) {
  if (Array.isArray(current) && Array.isArray(legacy)) return mergeLegacyArray(current, legacy);
  if (current && legacy && typeof current === 'object' && typeof legacy === 'object'
    && !Array.isArray(current) && !Array.isArray(legacy)) {
    var curStamp = legacyStampOf(current);
    var legStamp = legacyStampOf(legacy);
    if (curStamp !== null && legStamp !== null) return legStamp > curStamp ? legacy : current;
    return current; // 无从比较（没有时间戳 / 序号）：保守保留裸键
  }
  if (typeof current === 'number' && typeof legacy === 'number') {
    return legacy > current ? legacy : current;
  }
  return current; // 未知形状：保守保留裸键
}

function sameStoredValue(a, b) {
  if (a === b) return true;
  try { return JSON.stringify(a) === JSON.stringify(b); } catch (_) { return false; }
}

// 统一的回退读入口：裸键与 acct_<qq>_<key> 单调合并，只有合并结果真的变了才写回裸键。
// onMigrate(key) 在真的发生一次写回时回调，用于诊断计数。
export function readStoreWithLegacy(dbase, key, qqUin, onMigrate) {
  if (!dbase || typeof dbase.read !== 'function') return null;
  var name = String(key == null ? '' : key);
  var value = readStored(dbase, name);
  var legacyKey = legacyAccountKey(name, qqUin);
  if (!legacyKey) return value;
  var legacy = readStored(dbase, legacyKey);
  if (!hasStoredValue(legacy)) return value;
  var merged = hasStoredValue(value) ? mergeLegacyValue(value, legacy) : legacy;
  if (!sameStoredValue(merged, value)) {
    try {
      if (dbase.write(name, merged) !== false) {
        // 只做合并；不动、不删 legacyKey。
        if (typeof onMigrate === 'function') onMigrate(name);
      }
    } catch (_) { /* 写回失败不影响本次读取，下次读会再试 */ }
  }
  return merged;
}

// 把宿主存储包一层：读走 readStoreWithLegacy，写永远写裸键。
// 标记 __bixiaLegacyFallback 让重复安装幂等；__bixiaInner 保留原始句柄。
export function createLegacyFallbackStore(dbase, qqUin, onMigrate) {
  if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') return dbase;
  // 本次会话已经处理过的键：acct_ 是**冻结备份、永不新写**，第一次处理（回迁成功或
  // 确认没有增量）之后就没有再读再合并的意义。不记的话每次读都要再读一遍 acct_ 大值、
  // 再跑一次深度合并 + JSON.stringify 比对 —— 真机上这是收消息时的 JS 热点。
  // 回写失败时不记，下个窗口还会重试（保留「写失败不影响本次读取」的语义）。
  var settled = Object.create(null);
  function readWithLegacyMemo(key) {
    var name = String(key == null ? '' : key);
    var value = readStored(dbase, name);
    if (settled[name]) return value;
    var legacyKey = legacyAccountKey(name, qqUin);
    if (!legacyKey) { settled[name] = true; return value; }
    var legacy = readStored(dbase, legacyKey);
    if (!hasStoredValue(legacy)) { settled[name] = true; return value; }
    var merged = hasStoredValue(value) ? mergeLegacyValue(value, legacy) : legacy;
    if (sameStoredValue(merged, value)) { settled[name] = true; return merged; }
    try {
      // 只做合并；不动、不删 legacyKey。
      if (dbase.write(name, merged) !== false) {
        settled[name] = true;
        if (typeof onMigrate === 'function') onMigrate(name);
      }
    } catch (_) { /* 写回失败不影响本次读取，下次读会再试 */ }
    return merged;
  }
  var store = {
    read: readWithLegacyMemo,
    // 写路径一律写裸键，永不新写 acct_* 键。
    write: function (key, value) { return dbase.write(String(key == null ? '' : key), value); },
  };
  if (typeof dbase.readMode === 'function') store.readMode = function () { return dbase.readMode(); };
  if (typeof dbase.flush === 'function') store.flush = function () { return dbase.flush(); };
  if (typeof dbase.hydrate === 'function') store.hydrate = function (keys) { return dbase.hydrate(keys); };
  if (typeof dbase.keys === 'function') {
    // acct_* 只是历史备份：不能当成现存键暴露出去，否则会被上层当会话/消息再读一遍。
    store.keys = function () {
      try { return (dbase.keys() || []).filter(function (item) { return String(item).indexOf(LEGACY_ACCOUNT_KEY_PREFIX) !== 0; }); }
      catch (_) { return []; }
    };
  }
  Object.defineProperty(store, '__bixiaLegacyFallback', { value: true, enumerable: false });
  Object.defineProperty(store, '__bixiaInner', { value: dbase, enumerable: false });
  return store;
}
