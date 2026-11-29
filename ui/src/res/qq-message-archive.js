// ===== 本地消息存储：热窗口 + 归档分页 =====
// 旧实现每次落盘都把每个会话剪到最近 500 条（slice(-500)），用户翻过的更早
// 聊天记录过一阵就被丢掉。现在：
//   ob_msg_<chat>            = 热窗口（最近 200 条），打开会话立刻能渲染；
//   ob_msgarc_<chat>_<page>  = 归档分页（每页 400 条），只追加不丢弃；
//   ob_msgarc_meta_<chat>    = 归档元数据（已封页数 / 开口页条数）。
// 单次落盘只序列化一页，历史再多也不会让写库体积失控。
//
// 说明：这套逻辑单独成模块，方便笔上QQ 仓库的 node 测试直接覆盖
// （integrations/loliapp/overlay 下有一份同步副本）。

const QQBOT_MSG_HOT_SIZE = 200;
const QQBOT_MSG_ARCHIVE_PAGE = 400;
// 2026-10-25 卡顿修复：每页 400 条，进会话一次读 2 页 = 800 条全部进 Vue 深度观察，
// 低配笔上光建响应式就要几百毫秒。先只读最近 1 页，更早的由「加载更多」按页补。
const QQBOT_MSG_ARCHIVE_LOAD_PAGES = 1;
// 单次「进会话」最多一次渲染多少行。2026-09-24 卡顿修复（主人：「消息一多就卡，消息少都不卡」）：
// 未读多时旧逻辑把渲染窗口直接抬到未读条数（99+ 未读 = 一次渲染上百行含头像/富文本的行），
// 而列表不做虚拟化，行数就是卡顿量。这里给初次渲染设上限：未读起点落在窗口之前时，
// 未读分隔线钉在窗口顶部（见 qqbot.js#showUnreadDivider），信息不丢、行数有界。
const QQBOT_MSG_UNREAD_RENDER_MAX = 40;
// 归档去重键只保留最近一段（防止前台 / 后台引擎并发写时重复归档），
// 不随历史无限增长。
const QQBOT_MSG_ARCHIVE_KEY_WINDOW = 3000;

const qqMsgArchiveCache = typeof WeakMap === 'function' ? new WeakMap() : null;

function qqMsgArchiveMetaKey(chatType, chatId) { return 'ob_msgarc_meta_' + chatType + '_' + chatId; }
function qqMsgArchivePageKey(chatType, chatId, page) { return 'ob_msgarc_' + chatType + '_' + chatId + '_' + page; }

function qqReadStoredJson(db, key) {
  if (!db || typeof db.read !== 'function') return null;
  try {
    var value = db.read(key);
    if (typeof value === 'string') { try { value = JSON.parse(value); } catch (e) { return null; } }
    return value === undefined ? null : value;
  } catch (e) { return null; }
}

// 落盘只保留渲染需要的字段：rawPacket（整包事件）与 parts/rawMessage 内容重复，
// _renderParts/_archived 是运行期标记，都可以重建。
function qqSerializeMessagesForStore(msgs) {
  var list = Array.isArray(msgs) ? msgs : [];
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var m = list[i];
    if (!m) { out.push(m); continue; }
    var copy = {};
    for (var k in m) {
      if (!Object.prototype.hasOwnProperty.call(m, k)) continue;
      if (k.charAt(0) === '_' || k === 'rawPacket') continue;
      copy[k] = m[k];
    }
    copy.seq = Number((m.rawPacket && m.rawPacket.bixia_instance_seq) || m.seq || 0) || 0;
    out.push(copy);
  }
  return out;
}

function qqMessageStoreKey(m) {
  if (!m) return '';
  if (m.msgId !== undefined && m.msgId !== null && m.msgId !== '') return 'i' + m.msgId;
  return 'f' + Number(m.time || 0) + '|' + String(m.senderId || '') + '|' + String(m.text || '');
}

function qqArchiveMarkKey(state, key) {
  if (!state || !key) return false;
  if (state.recentSet[key]) return false;
  state.recentSet[key] = true;
  state.recentKeys.push(key);
  if (state.recentKeys.length > QQBOT_MSG_ARCHIVE_KEY_WINDOW) {
    var drop = state.recentKeys.splice(0, Math.floor(QQBOT_MSG_ARCHIVE_KEY_WINDOW / 2));
    for (var i = 0; i < drop.length; i++) delete state.recentSet[drop[i]];
  }
  return true;
}

function qqMsgArchiveStateFor(db, chatType, chatId) {
  if (!qqMsgArchiveCache) return null;
  var cache = qqMsgArchiveCache.get(db);
  if (!cache) { cache = {}; qqMsgArchiveCache.set(db, cache); }
  var key = chatType + '_' + chatId;
  var state = cache[key];
  if (!state) {
    var meta = qqReadStoredJson(db, qqMsgArchiveMetaKey(chatType, chatId));
    var sealed = Math.max(0, Number(meta && meta.sealed) || 0);
    var openCount = Math.max(0, Number(meta && meta.openCount) || 0);
    var open = [];
    if (openCount > 0) {
      var loaded = qqReadStoredJson(db, qqMsgArchivePageKey(chatType, chatId, sealed));
      if (Array.isArray(loaded)) open = loaded;
    }
    state = { sealed: sealed, open: open, recentKeys: [], recentSet: {} };
    for (var i = 0; i < open.length; i++) qqArchiveMarkKey(state, qqMessageStoreKey(open[i]));
    cache[key] = state;
  }
  return state;
}

// 把会话消息写成本地可恢复的两段：热窗口 + 归档分页。
// 入参 msgs 既可以是内存里的完整列表（前台引擎），也可以只是热窗口
// （后台引擎从 ob_msg_ 读回来的那一段）。已归档过的消息带 _archived 标记，
// 不会被重复归档；热窗口以外的未标记消息就是本轮要归档的内容。
function qqPersistChatMessages(db, chatType, chatId, msgs, opts) {
  if (!db || typeof db.write !== 'function') return { hot: 0, archived: 0, pages: 0 };
  var list = Array.isArray(msgs) ? msgs : [];
  // 防写短护栏（与 qqbot.js 的 write_skip 双保险）：调用方读到空表/半截表时，
  // 绝不能把库里已有的热窗口冲掉——真机上出现过 group_147697117 从 144 条掉到 3 条。
  // 确实要清空/替换的调用方必须显式传 { allowShrink: true }，避免悄悄丢历史。
  var allowShrink = Boolean(opts && opts.allowShrink);
  if (!allowShrink) {
    var stored = qqReadStoredJson(db, 'ob_msg_' + chatType + '_' + chatId);
    if (Array.isArray(stored) && stored.length > list.length) list = qqMergeMessageArrays(stored, list);
  }
  var hotSize = Math.max(1, Number(opts && opts.hotSize) || QQBOT_MSG_HOT_SIZE);
  var hotStart = Math.max(0, list.length - hotSize);
  try { db.write('ob_msg_' + chatType + '_' + chatId, qqSerializeMessagesForStore(list.slice(hotStart))); } catch (e) {}
  var state = qqMsgArchiveStateFor(db, chatType, chatId);
  if (!state) return { hot: list.length - hotStart, archived: 0, pages: 0 };
  var fresh = [];
  for (var i = 0; i < hotStart; i++) {
    var m = list[i];
    if (!m || m._archived) continue;
    var dedupe = qqMessageStoreKey(m);
    if (dedupe && state.recentSet[dedupe]) { m._archived = true; continue; }
    fresh.push(m);
  }
  if (fresh.length) {
    for (var j = 0; j < fresh.length; j++) {
      var item = fresh[j];
      item._archived = true;
      qqArchiveMarkKey(state, qqMessageStoreKey(item));
      state.open.push(item);
    }
    while (state.open.length >= QQBOT_MSG_ARCHIVE_PAGE) {
      var page = state.open.slice(0, QQBOT_MSG_ARCHIVE_PAGE);
      try { db.write(qqMsgArchivePageKey(chatType, chatId, state.sealed), qqSerializeMessagesForStore(page)); } catch (e) {}
      state.sealed += 1;
      state.open = state.open.slice(QQBOT_MSG_ARCHIVE_PAGE);
    }
    if (state.open.length) {
      try { db.write(qqMsgArchivePageKey(chatType, chatId, state.sealed), qqSerializeMessagesForStore(state.open)); } catch (e) {}
    }
    try {
      db.write(qqMsgArchiveMetaKey(chatType, chatId), {
        sealed: state.sealed,
        openCount: state.open.length,
        total: state.sealed * QQBOT_MSG_ARCHIVE_PAGE + state.open.length,
        updatedAt: Date.now()
      });
    } catch (e) {}
  }
  return {
    hot: list.length - hotStart,
    archived: state.sealed * QQBOT_MSG_ARCHIVE_PAGE + state.open.length,
    pages: state.sealed
  };
}

// 按页读取归档：默认只取最新几页，返回 nextOlderPage 供"加载更多"继续往前翻。
function qqLoadArchivedMessages(db, chatType, chatId, maxPages) {
  var result = { messages: [], loadedPages: 0, nextOlderPage: -1, total: 0 };
  if (!db || typeof db.read !== 'function') return result;
  var meta = qqReadStoredJson(db, qqMsgArchiveMetaKey(chatType, chatId));
  if (!meta) return result;
  var sealed = Math.max(0, Number(meta.sealed) || 0);
  var openCount = Math.max(0, Number(meta.openCount) || 0);
  result.total = sealed * QQBOT_MSG_ARCHIVE_PAGE + openCount;
  var budget = Math.max(0, Number(maxPages) || 0);
  var collected = [];
  var loaded = 0;
  for (var p = sealed - 1; p >= 0 && loaded < budget; p--) {
    var page = qqReadStoredJson(db, qqMsgArchivePageKey(chatType, chatId, p));
    if (!Array.isArray(page) || !page.length) break;
    collected.unshift(page);
    loaded += 1;
  }
  if (budget > 0 && openCount > 0) {
    var openPage = qqReadStoredJson(db, qqMsgArchivePageKey(chatType, chatId, sealed));
    if (Array.isArray(openPage) && openPage.length) collected.push(openPage);
  }
  result.loadedPages = loaded;
  result.nextOlderPage = sealed - loaded - 1;
  for (var i = 0; i < collected.length; i++) result.messages = result.messages.concat(collected[i]);
  return result;
}

function qqLoadOlderArchivePage(db, chatType, chatId, pageIndex) {
  if (!db || typeof db.read !== 'function' || !(Number(pageIndex) >= 0)) return [];
  var page = qqReadStoredJson(db, qqMsgArchivePageKey(chatType, chatId, pageIndex));
  return Array.isArray(page) ? page : [];
}

// 合并两段消息（按 msgId / 时间+发送者+文本去重，按时间排序）。
// 用途：落盘前发现内存里的消息比库里少时，先把库里的补回来，
// 避免"内存只有 1 条 → 把 144 条历史写没"这类事故。
function qqMergeMessageArrays(primary, secondary) {
  var out = [];
  var seen = {};
  var lists = [primary, secondary];
  for (var li = 0; li < lists.length; li++) {
    var list = Array.isArray(lists[li]) ? lists[li] : [];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m) continue;
      var key = qqMessageStoreKey(m);
      if (!key) continue;
      if (seen[key]) continue;
      seen[key] = true;
      out.push(m);
    }
  }
  out.sort(function (a, b) { return Number(a && a.time || 0) - Number(b && b.time || 0); });
  return out;
}

export {
  QQBOT_MSG_HOT_SIZE,
  QQBOT_MSG_ARCHIVE_PAGE,
  QQBOT_MSG_ARCHIVE_LOAD_PAGES,
  QQBOT_MSG_UNREAD_RENDER_MAX,
  qqMsgArchiveMetaKey,
  qqMsgArchivePageKey,
  qqSerializeMessagesForStore,
  qqPersistChatMessages,
  qqLoadArchivedMessages,
  qqLoadOlderArchivePage,
  qqMergeMessageArrays,
};
