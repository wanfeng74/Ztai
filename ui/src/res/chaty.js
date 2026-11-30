// chaty.js - Chaty 专用前后台 Mixin
import { CHATY_AVATAR_URL, CHATY_WS_URL, openKeyboard, pushDesktopNotification, clearDesktopNotifications, normalizeChatyAvatarUrl, createChatyAvatarProxyUrl } from './base.js';
import { readDesktopActivity, readDesktopRuntimeStatus } from './activity-status.js';
import { nowVersion, buildCode } from './version.js';

// 协议代际：0=旧客户端（auth 不带版本字段，服务端默认值），1=首个带版本握手的代际。
// 以后协议要变形（如 seq 语义、批次格式）先递增此值，服务端按值分流，不再靠猜。
const CHATY_PROTOCOL_VERSION = 1;
const CHATY_HEARTBEAT_INTERVAL = 15000;
const CHATY_ONLINE_STATUS_MIN_INTERVAL = 1000;
const CHATY_MESSAGE_SHARD_SIZE = 200;
const CHATY_MESSAGE_WINDOW_SHARDS = 2;
const CHATY_MESSAGE_PREVIEW_LIMIT = 240;
const CHATY_POPUP_NOTICE_MAX_DESC = 120;
const CHATY_MEME_LABEL_MAP = {
  scared: '吓一跳',
  sob: '呜呜',
  wow: '哇',
  hmph: '哼',
  shy: '害羞',
  hug: '抱抱',
  speechless: '无语',
  peek: '暗中观察',
  angry: '生气',
  confused: '疑惑',
  awkward: '额'
};

function limitChatyPreviewText(text) {
  var s = String(text || '');
  if (s.length <= CHATY_MESSAGE_PREVIEW_LIMIT) return s;
  return s.slice(0, CHATY_MESSAGE_PREVIEW_LIMIT) + '…';
}

function hasChatyRichTextMarkers(text) {
  var s = String(text || '');
  return s.indexOf('[CQ:') >= 0 || /\[chaty_meme:/i.test(s) || s.indexOf('http://') >= 0 || s.indexOf('https://') >= 0;
}

function limitChatyPopupDesc(text) {
  var s = String(text || '');
  if (s.length <= CHATY_POPUP_NOTICE_MAX_DESC) return s;
  return s.slice(0, CHATY_POPUP_NOTICE_MAX_DESC) + '…';
}

function getChatyMemePartById(id) {
  var key = String(id || '').trim().toLowerCase();
  if (!key) return null;
  var label = CHATY_MEME_LABEL_MAP[key];
  if (!label) return null;
  return { type: 'meme', id: key, label: label };
}

// 多层解包列表回包：服务端群/好友列表可能落在 frame 顶层、frame.data、甚至 data.data 里。
// 旧逻辑只认固定一层，形状不合就静默丢弃 —— 表现为"服务端明明回了列表，本机永远停在旧缓存"。
// 命中返回数组（可为空，空数组也是服务端的真实意图）；彻底没命中返回 null，由调用方决定兜底。
export function chatyFindListArray(value, keys, depth) {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object' || depth <= 0) return null;
  var names = Array.isArray(keys) ? keys : [];
  var i, val;
  for (i = 0; i < names.length; i++) {
    val = value[names[i]];
    if (Array.isArray(val)) return val;
  }
  var wrappers = ['data', 'result'];
  for (i = 0; i < wrappers.length; i++) {
    val = value[wrappers[i]];
    if (Array.isArray(val)) return val;
    if (val && typeof val === 'object') {
      var deep = chatyFindListArray(val, keys, depth - 1);
      if (deep) return deep;
    }
  }
  return null;
}

function chatyMessageHasMention(message, selfId) {
  var targetId = String(selfId || '');
  if (Array.isArray(message)) {
    for (var i = 0; i < message.length; i++) {
      var seg = message[i];
      if (!seg || seg.type !== 'at') continue;
      var qq = String((seg.data && seg.data.qq) || '');
      if (qq === 'all') return true;
      if (targetId && qq === targetId) return true;
    }
    return false;
  }
  var text = String(message || '');
  if (!text) return false;
  if (text.indexOf('[CQ:at,qq=all') >= 0) return true;
  if (targetId && text.indexOf('[CQ:at,qq=' + targetId) >= 0) return true;
  return false;
}
function getShellOutput(result) {
  if (result === null || result === undefined) return '';
  if (typeof result === 'string') return result;
  if (result && typeof result.output === 'string') return result.output;
  if (result && typeof result.stdout === 'string') return result.stdout;
  return '';
}

function getChatyShell(ctx) {
  return (ctx && (ctx.$qqShell || ctx.$chatyBgShell || ctx.shell || ctx.Shell)) || null;
}

export function stripChatyDeviceSuffix(id) {
  // 去掉设备后缀 _rk/_a/_cvi（mac 登录时服务器回推的 user_id 是纯 mac，
  // 而本机 selfId 带 _rk 后缀，直接 === 永远判不成自己）
  return String(id || '').trim().replace(/_(rk|a|cvi)$/i, '');
}

var CHATY_SYSTEM_NOTICE_ID = 'system_notice';
// 2026-10-12: loliyo.cc 库重开+手机号登录后管理员换成 qq19150500763（power==1）；
// 权威判定已改服务端 sugar_power（is_sugar_admin_token），这里的硬名单只是兜底
var CHATY_ADMIN_IDS = ['qq241898129', 'qq19150500763'];

export function chatyIsSystemNoticeId(id) {
  return String(id || '').trim() === CHATY_SYSTEM_NOTICE_ID;
}

export function chatyIsSelfId(senderId, selfId) {
  var s = String(senderId || '').trim();
  var self = String(selfId || '').trim();
  if (!s || !self) return false;
  if (s === self) return true;
  var ss = stripChatyDeviceSuffix(s);
  var st = stripChatyDeviceSuffix(self);
  if (!ss || !st) return false;
  return ss === st;
}

function normalizeMacAddress(value) {
  var text = String(value || '').trim().toLowerCase();
  if (!text) return '';
  var hex = '';
  for (var i = 0; i < text.length; i++) {
    var ch = text.charAt(i);
    if ((ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f')) hex += ch;
    else if (ch === ':' || ch === '-' || ch === '.' || ch === ' ') {}
    else return '';
  }
  if (hex.length !== 12) return '';
  return hex.slice(0, 2) + ':' + hex.slice(2, 4) + ':' + hex.slice(4, 6) + ':' + hex.slice(6, 8) + ':' + hex.slice(8, 10) + ':' + hex.slice(10, 12);
}

function readLocalMacAddress(ctx) {
  var shell = getChatyShell(ctx);
  if (!shell) return '';
  try {
    if (typeof shell.getWlan0Address === 'function') {
      var addr = normalizeMacAddress(shell.getWlan0Address() || '');
      if (addr) return addr;
    }
  } catch (e) {}
  if (!shell.exec) return '';
  try {
    var res = shell.exec('cat /sys/class/net/wlan0/address 2>/dev/null || cat /sys/class/net/eth0/address 2>/dev/null');
    return normalizeMacAddress(getShellOutput(res).trim());
  } catch (e2) {
    return '';
  }
}

function resolveLocalMacAddressAsync(ctx, done) {
  var cb = typeof done === 'function' ? done : function () {};
  var shell = getChatyShell(ctx);
  var finished = false;
  var finish = function (value) {
    if (finished) return;
    finished = true;
    cb(normalizeMacAddress(value || ''));
  };
  if (!shell) {
    finish('');
    return;
  }
  try {
    if (typeof shell.getWlan0Address === 'function') {
      var result = shell.getWlan0Address();
      if (result && typeof result.then === 'function') {
        result.then(function (value) {
          var addr = normalizeMacAddress(value || '');
          if (addr) finish(addr);
          else finish(readLocalMacAddress(ctx));
        }).catch(function () {
          finish(readLocalMacAddress(ctx));
        });
        return;
      }
      var syncAddr = normalizeMacAddress(result || '');
      if (syncAddr) {
        finish(syncAddr);
        return;
      }
    }
  } catch (e) {}
  finish(readLocalMacAddress(ctx));
}

function applyChatyIdentityConfig(config, token) {
  var normalized = normalizeMacAddress(token || '');
  if (!normalized) return false;
  var changed = false;
  if (config.sugarAuth || String(config.wsToken || '').indexOf('ck-') === 0) {
    // 正太云身份：只补 transportMac（mac_address 字段），不覆盖 wsToken/selfId/selfNick，
    // 身份与头像由服务端 bg_login 回填；兼容旧配置缺少 sugarAuth 标记的情况。
    if (config.sugarAuth !== true) {
      config.sugarAuth = true;
      changed = true;
    }
    if (config.transportMac !== normalized) {
      config.transportMac = normalized;
      changed = true;
    }
    return changed;
  }
  if (config.wsToken !== normalized) {
    config.wsToken = normalized;
    changed = true;
  }
  if (config.transportMac !== normalized) {
    config.transportMac = normalized;
    changed = true;
  }
  if (!config.selfId) {
    config.selfId = normalized + '_rk';
    changed = true;
  } else if (config.selfId.indexOf('_') < 0) {
    // 旧配置的纯 MAC 身份迁移为带 _rk 后缀（本机 = rk 设备）
    config.selfId = normalized + '_rk';
    changed = true;
  }
  if (!config.selfNick) {
    var rawMac = normalized.replace(/:/g, '');
    config.selfNick = rawMac.length >= 4 ? rawMac.slice(-4) : (rawMac || 'User');
    changed = true;
  }
  return changed;
}

function readChatyRuntimeStatus(ctx) {
  var runtime = readDesktopRuntimeStatus(ctx);
  if (runtime && typeof runtime === 'object' && runtime.status) {
    return String(runtime.status || '').trim();
  }
  var activity = readDesktopActivity(ctx);
  var activityPriority = parseInt((activity && activity.priority) || 0, 10) || 0;
  if (activity && activity.active !== false && activityPriority >= 100 && activity.label) {
    return String(activity.label || '').trim();
  }
  var dbase = (ctx && (ctx.$chatyBgDbase || ctx.$Dbase || ctx.$qqDbase)) || null;
  if (dbase && typeof dbase.read === 'function') {
    try {
      var playerState = dbase.read('desktop_player_state');
      if (playerState && playerState.playing) return '听歌ing';
    } catch (e) {}
  }
  if (activity && activity.active !== false && activityPriority > 0 && activity.label) {
    return String(activity.label || '').trim();
  }
  return '';
}

function pruneProcessedMsgIds(store) {
  var keys = Object.keys(store || {});
  if (keys.length <= 1000) return;
  for (var i = 0; i < keys.length - 500; i++) delete store[keys[i]];
}

function markProcessedMsgId(store, msgId) {
  if (msgId === undefined || msgId === null || msgId === '') return;
  store[String(msgId)] = true;
  pruneProcessedMsgIds(store);
}

function generateChatyRandomPassword(length) {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  var size = typeof length === 'number' && length > 0 ? Math.floor(length) : 32;
  var out = '';
  for (var i = 0; i < size; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

// chaty_ws_config 模块级读写缓存：页面与后台引擎共享同一 JS 运行时，
// 原实现每个 WS 事件/每条消息都同步 dbase.read 整份配置，连接时的
// 历史风暴会放大成明显卡顿。所有写入都走 writeChatyConfig 以保证缓存一致。
var chatyWsConfigCache = null;

function readChatyConfig(dbase) {
  if (chatyWsConfigCache) return chatyWsConfigCache;
  if (!dbase || typeof dbase.read !== 'function') return {};
  try {
    var cfg = dbase.read('chaty_ws_config');
    if (cfg && typeof cfg === 'object') { chatyWsConfigCache = cfg; return cfg; }
  } catch (e) {}
  return {};
}

function writeChatyConfig(dbase, patch) {
  if (!dbase || typeof dbase.write !== 'function') return patch || {};
  var cfg = readChatyConfig(dbase);
  var next = {};
  var k = '';
  for (k in cfg) {
    if (cfg.hasOwnProperty(k)) next[k] = cfg[k];
  }
  patch = patch || {};
  for (k in patch) {
    if (patch.hasOwnProperty(k) && patch[k] !== undefined) next[k] = patch[k];
  }
  try { dbase.write('chaty_ws_config', next); } catch (e) {}
  chatyWsConfigCache = next;
  return next;
}

// 屏蔽名单：Dbase 单键 chaty_blocklist 存 uid 数组，页面与后台引擎共享缓存
//（同 chatyWsConfigCache 模式）；比较时去设备后缀，与 chatyIsSelfId 同规则。
var chatyBlocklistCache = null;

function readChatyBlocklist(dbase) {
  if (chatyBlocklistCache) return chatyBlocklistCache;
  if (!dbase || typeof dbase.read !== 'function') return [];
  try {
    var list = dbase.read('chaty_blocklist');
    if (Array.isArray(list)) { chatyBlocklistCache = list; return list; }
  } catch (e) {}
  return [];
}

function writeChatyBlocklist(dbase, list) {
  var next = Array.isArray(list) ? list : [];
  if (dbase && typeof dbase.write === 'function') {
    try { dbase.write('chaty_blocklist', next); } catch (e) {}
  }
  chatyBlocklistCache = next;
  return next;
}

export function chatyBlocklistHas(list, uid) {
  if (!Array.isArray(list) || list.length === 0 || uid === undefined || uid === null) return false;
  var target = stripChatyDeviceSuffix(uid);
  if (!target) return false;
  for (var i = 0; i < list.length; i++) {
    if (stripChatyDeviceSuffix(list[i]) === target) return true;
  }
  return false;
}

function buildChatyMessageStoreKey(chatType, chatId) {
  return 'chaty_msg_' + chatType + '_' + chatId;
}
function buildChatyMessageMetaKey(chatType, chatId) {
  return buildChatyMessageStoreKey(chatType, chatId) + '__meta';
}

function buildChatyMessageShardKey(chatType, chatId, shardIndex) {
  return buildChatyMessageStoreKey(chatType, chatId) + '__part_' + shardIndex;
}

function normalizeChatyMessageMeta(meta) {
  var raw = meta && typeof meta === 'object' ? meta : {};
  var latestShard = parseInt(raw.latestShard, 10);
  var totalMessages = parseInt(raw.totalMessages, 10);
  if (isNaN(latestShard)) latestShard = -1;
  if (isNaN(totalMessages) || totalMessages < 0) totalMessages = 0;
  return {
    version: 2,
    shardSize: CHATY_MESSAGE_SHARD_SIZE,
    latestShard: latestShard,
    totalMessages: totalMessages,
    updatedAt: raw.updatedAt || Date.now()
  };
}

function splitChatyMessageShards(messages) {
  var list = Array.isArray(messages) ? messages : [];
  var out = [];
  for (var i = 0; i < list.length; i += CHATY_MESSAGE_SHARD_SIZE) {
    out.push(list.slice(i, i + CHATY_MESSAGE_SHARD_SIZE));
  }
  return out;
}

function writeChatyMessageMeta(dbase, chatType, chatId, meta) {
  if (!dbase || typeof dbase.write !== 'function') return normalizeChatyMessageMeta(meta);
  var next = normalizeChatyMessageMeta(meta);
  try { dbase.write(buildChatyMessageMetaKey(chatType, chatId), next); } catch (e) {}
  return next;
}

function ensureChatyMessageMeta(dbase, chatType, chatId) {
  if (!dbase || typeof dbase.read !== 'function') return normalizeChatyMessageMeta(null);
  try {
    var stored = dbase.read(buildChatyMessageMetaKey(chatType, chatId));
    if (stored && typeof stored === 'object' && stored.version === 2) {
      return normalizeChatyMessageMeta(stored);
    }
  } catch (e) {}

  var legacyKey = buildChatyMessageStoreKey(chatType, chatId);
  var legacy = [];
  try {
    var raw = dbase.read(legacyKey);
    if (Array.isArray(raw)) legacy = raw;
  } catch (e2) {}

  if (legacy.length > 0) {
    var chunks = splitChatyMessageShards(legacy);
    for (var i = 0; i < chunks.length; i++) {
      try { dbase.write(buildChatyMessageShardKey(chatType, chatId, i), chunks[i]); } catch (e3) {}
    }
    try { dbase.write(legacyKey, []); } catch (e4) {}
    return writeChatyMessageMeta(dbase, chatType, chatId, {
      version: 2,
      shardSize: CHATY_MESSAGE_SHARD_SIZE,
      latestShard: chunks.length - 1,
      totalMessages: legacy.length,
      updatedAt: Date.now()
    });
  }

  return writeChatyMessageMeta(dbase, chatType, chatId, {
    version: 2,
    shardSize: CHATY_MESSAGE_SHARD_SIZE,
    latestShard: -1,
    totalMessages: 0,
    updatedAt: Date.now()
  });
}

function readChatyMessageShards(dbase, chatType, chatId, startShard, endShard) {
  var out = [];
  if (!dbase || typeof dbase.read !== 'function') return out;
  var start = parseInt(startShard, 10);
  var end = parseInt(endShard, 10);
  if (isNaN(start) || isNaN(end) || start > end || end < 0) return out;
  if (start < 0) start = 0;
  for (var i = start; i <= end; i++) {
    try {
      var shard = dbase.read(buildChatyMessageShardKey(chatType, chatId, i)) || [];
      if (Array.isArray(shard) && shard.length > 0) {
        out = out.concat(shard);
      }
    } catch (e) {}
  }
  return out;
}

function markChatyStoredMessageRecalled(dbase, chatType, chatId, messageId) {
  if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') return false;
  var meta = ensureChatyMessageMeta(dbase, chatType, chatId);
  var idStr = String(messageId || '');
  var changed = false;
  for (var shardIndex = 0; shardIndex <= meta.latestShard; shardIndex++) {
    try {
      var shard = dbase.read(buildChatyMessageShardKey(chatType, chatId, shardIndex)) || [];
      if (!Array.isArray(shard)) continue;
      for (var i = 0; i < shard.length; i++) {
        var message = shard[i];
        if (!message || String(message.msgId || '') !== idStr || message.recalled) continue;
        message.recalled = true;
        message.text = '消息已撤回';
        message.parts = null;
        message.raw = '';
        shard.splice(i, 1, message);
        changed = true;
      }
      if (changed) dbase.write(buildChatyMessageShardKey(chatType, chatId, shardIndex), shard);
    } catch (e) {}
  }
  return changed;
}

function loadChatyMessageWindow(dbase, chatType, chatId, shardCount, endShardOverride) {
  var meta = ensureChatyMessageMeta(dbase, chatType, chatId);
  var latestShard = meta.latestShard;
  if (latestShard < 0) {
    return {
      messages: [],
      startShard: 0,
      endShard: -1,
      latestShard: -1,
      totalMessages: 0,
      hasOlder: false
    };
  }
  var count = parseInt(shardCount, 10);
  if (isNaN(count) || count <= 0) count = CHATY_MESSAGE_WINDOW_SHARDS;
  var endShard = endShardOverride === undefined || endShardOverride === null ? latestShard : parseInt(endShardOverride, 10);
  if (isNaN(endShard) || endShard < 0) endShard = latestShard;
  if (endShard > latestShard) endShard = latestShard;
  var startShard = Math.max(0, endShard - count + 1);
  return {
    messages: readChatyMessageShards(dbase, chatType, chatId, startShard, endShard),
    startShard: startShard,
    endShard: endShard,
    latestShard: latestShard,
    totalMessages: meta.totalMessages,
    hasOlder: startShard > 0
  };
}

function persistChatyLoadedMessageWindow(dbase, chatType, chatId, startShard, messages) {
  if (!dbase || typeof dbase.write !== 'function') {
    return normalizeChatyMessageMeta({
      latestShard: Array.isArray(messages) && messages.length > 0 ? 0 : -1,
      totalMessages: Array.isArray(messages) ? messages.length : 0
    });
  }
  var start = parseInt(startShard, 10);
  if (isNaN(start) || start < 0) start = 0;
  var list = Array.isArray(messages) ? messages : [];
  if (list.length === 0 && start === 0) {
    return writeChatyMessageMeta(dbase, chatType, chatId, {
      version: 2,
      shardSize: CHATY_MESSAGE_SHARD_SIZE,
      latestShard: -1,
      totalMessages: 0,
      updatedAt: Date.now()
    });
  }
  var chunks = splitChatyMessageShards(list);
  for (var i = 0; i < chunks.length; i++) {
    try { dbase.write(buildChatyMessageShardKey(chatType, chatId, start + i), chunks[i]); } catch (e) {}
  }
  return writeChatyMessageMeta(dbase, chatType, chatId, {
    version: 2,
    shardSize: CHATY_MESSAGE_SHARD_SIZE,
    latestShard: chunks.length > 0 ? (start + chunks.length - 1) : (start - 1),
    totalMessages: start * CHATY_MESSAGE_SHARD_SIZE + list.length,
    updatedAt: Date.now()
  });
}

// 后台引擎消息追加：只读/写尾部分片 + meta，替代每条消息的
// 整窗 loadChatyMessageWindow + persistChatyLoadedMessageWindow
// （原实现每收一条消息都要序列化/反序列化整个消息窗口，是消息
// 风暴期 JS 线程的主要卡顿源）。返回 false 表示重复消息。
function appendChatyBgStoredMessage(dbase, chatType, chatId, msgObj) {
  if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') return false;
  var meta = ensureChatyMessageMeta(dbase, chatType, chatId);
  var latest = parseInt(meta.latestShard, 10);
  if (isNaN(latest) || latest < 0) latest = -1;
  var shard = [];
  if (latest >= 0) {
    try {
      shard = dbase.read(buildChatyMessageShardKey(chatType, chatId, latest)) || [];
      if (!Array.isArray(shard)) shard = [];
    } catch (e) { shard = []; }
  }
  var idStr = msgObj.msgId || null;
  var scanFrom = shard.length - 200;
  if (scanFrom < 0) scanFrom = 0;
  for (var k = shard.length - 1; k >= scanFrom; k--) {
    var m = shard[k];
    if (!m) continue;
    if (idStr && m.msgId === idStr) return false;
    if (!idStr && m.time === msgObj.time && m.senderId === msgObj.senderId && m.raw === msgObj.raw) return false;
    // 自己发的消息回执 reconcile：原消息还在 sending 状态（msgId 未被
    // handleSendAck 更新到后台 DB），用 isSelf + raw/text 相似 + 时间窗
    // 匹配，找到就原地更新而非 append，避免下方重复出现一条
    if (msgObj.isSelf && m.isSelf && m.sendStatus === 'sending') {
      var sameRaw = m.raw && msgObj.raw && m.raw === msgObj.raw;
      var sameText = m.text === msgObj.text;
      var timeGap = Math.abs((m.time || 0) - (msgObj.time || 0));
      if ((sameRaw || sameText) && timeGap <= 30) {
        m.msgId = msgObj.msgId || m.msgId || null;
        m.senderName = msgObj.senderName || m.senderName;
        m.senderId = msgObj.senderId || m.senderId;
        m.text = msgObj.text || m.text;
        m.raw = msgObj.raw || m.raw;
        m.time = msgObj.time || m.time;
        m.sendStatus = 'sent';
        delete m.sendError;
        shard[k] = m;
        try { dbase.write(buildChatyMessageShardKey(chatType, chatId, latest), shard); } catch (e) {}
        writeChatyMessageMeta(dbase, chatType, chatId, {
          version: 2,
          shardSize: CHATY_MESSAGE_SHARD_SIZE,
          latestShard: latest,
          totalMessages: parseInt(meta.totalMessages, 10) || 0,
          updatedAt: Date.now()
        });
        return true;
      }
    }
  }
  if (latest < 0) {
    latest = 0;
    shard = [msgObj];
    try { dbase.write(buildChatyMessageShardKey(chatType, chatId, latest), shard); } catch (e) {}
  } else if (shard.length >= CHATY_MESSAGE_SHARD_SIZE) {
    // 尾分片已满：滚动到新分片，旧分片无需重写
    latest += 1;
    shard = [msgObj];
    try { dbase.write(buildChatyMessageShardKey(chatType, chatId, latest), shard); } catch (e) {}
  } else {
    shard.push(msgObj);
    try { dbase.write(buildChatyMessageShardKey(chatType, chatId, latest), shard); } catch (e) {}
  }
  writeChatyMessageMeta(dbase, chatType, chatId, {
    version: 2,
    shardSize: CHATY_MESSAGE_SHARD_SIZE,
    latestShard: latest,
    totalMessages: (parseInt(meta.totalMessages, 10) || 0) + 1,
    updatedAt: Date.now()
  });
  return true;
}

function ensureChatyClientPassword(config) {
  var next = config && typeof config === 'object' ? config : {};
  if (typeof next.clientPassword === 'string' && next.clientPassword.length === 32) return false;
  next.clientPassword = generateChatyRandomPassword(32);
  return true;
}

// lastSeq 内存屏障 + 3s 节流落盘：原实现每条消息都 read+write 整份配置，
// 消息风暴时是同步 IO 热点。flush 时直读磁盘做单调校验，避免旧值回退。
var chatyLastSeqMem = 0;
var chatyLastSeqFlushTimer = null;
var chatyLastSeqDbase = null;

function updateChatyStoredLastSeq(dbase, seq) {
  var n = parseInt(seq, 10);
  if (!dbase || !dbase.read || !dbase.write || isNaN(n) || n <= 0) return 0;
  if (n <= chatyLastSeqMem) return chatyLastSeqMem;
  chatyLastSeqMem = n;
  chatyLastSeqDbase = dbase;
  if (chatyLastSeqFlushTimer) return n;
  chatyLastSeqFlushTimer = setTimeout(function () {
    chatyLastSeqFlushTimer = null;
    var target = chatyLastSeqDbase;
    if (!target || !chatyLastSeqMem) return;
    try {
      var cfg = target.read('chaty_ws_config');
      if (!cfg || typeof cfg !== 'object') cfg = {};
      var last = parseInt(cfg.lastSeq, 10);
      if (!isNaN(last) && last >= chatyLastSeqMem) return;
      cfg.lastSeq = chatyLastSeqMem;
      target.write('chaty_ws_config', cfg);
      chatyWsConfigCache = cfg;
    } catch (e) {}
  }, 3000);
  return n;
}

function parseChatyCqParams(paramsStr) {
  var out = {};
  var list = String(paramsStr || '').split(',');
  for (var i = 0; i < list.length; i++) {
    var item = list[i];
    if (!item) continue;
    var idx = item.indexOf('=');
    if (idx < 0) continue;
    out[item.slice(0, idx)] = item.slice(idx + 1);
  }
  return out;
}

function buildChatyCqSegment(type, params) {
  var parts = [];
  for (var key in params) {
    if (!params.hasOwnProperty(key)) continue;
    parts.push(key + '=' + params[key]);
  }
  return '[CQ:' + type + ',' + parts.join(',') + ']';
}

function guessChatyMimeByPath(path) {
  var text = String(path || '').toLowerCase();
  if (/\.png($|\?)/.test(text)) return 'image/png';
  if (/\.gif($|\?)/.test(text)) return 'image/gif';
  if (/\.webp($|\?)/.test(text)) return 'image/webp';
  if (/\.bmp($|\?)/.test(text)) return 'image/bmp';
  return 'image/jpeg';
}

function isLocalImageSource(source) {
  var src = String(source || '');
  return src.indexOf('file://') === 0 || src.indexOf('/userdisk/') === 0 || src.indexOf('./') === 0 || src.indexOf('../') === 0;
}

function quoteShellPath(path) {
  return "'" + String(path || '').replace(/'/g, "'\\''") + "'";
}

// ============================================================================
// 1. 前台 UI 交互 Mixin (给 chaty.vue 使用)
// ============================================================================
export const chatyMixin = {
  data: function () {
    return {
      wsUrl: '',
      wsToken: '',
      transportMac: '',
      wsConnected: false,
      selfId: '',
      selfNick: '',
      selfAvatar: '',

      showSettings: false,
      activeTab: 'chats',

      // 侧栏列表收起态（rail 常驻）；个人主页覆盖列表+消息区
      sideCollapsed: true,
      profileOpen: false,
      profileTab: 'profile',

      currentChat: null,
      selectedMsg: null,

      chatList: [],
      groupList: [],
      friendList: [],

      messageStore: {},
      messageWindowState: {},
      messages: [],

      displayCount: 50,
      echoCounter: 0,
      processedMsgIds: {},
      pendingOutgoingByEcho: {},
      localMessageSeed: 0,

      dbInitialized: false,
      loadingHistory: false,
      historyLoaded: false,

      desktopNoticeEnabled: true,
      blocklist: [],
      
      _bgSyncActive: false,
      _bgStateSeen: false,
      pendingImages: [],
      onlineUsers: {},
      onlineCount: 0,
      totalCount: 0,
      avatarLoadState: {},
      avatarSourceUsage: null
    };
  },

  computed: {
    displayedMessages: function () {
      if (!this.messages || this.messages.length === 0) return [];
      var base = this.messages;
      // 屏蔽用户的历史消息在展示层隐藏（自己/系统行不受影响）
      if (this.blocklist && this.blocklist.length) {
        var filtered = [];
        for (var bi = 0; bi < base.length; bi++) {
          var bm = base[bi];
          if (!bm || bm.isSelf || bm.isSystem || !chatyBlocklistHas(this.blocklist, bm.senderId)) filtered.push(bm);
        }
        base = filtered;
      }
      if (base.length <= this.displayCount) return base;
      return base.slice(base.length - this.displayCount);
    },
    hasMoreMessages: function () {
      return this.getRemainingHistoryCount() > 0;
    },
    loadMoreMessageCount: function () {
      return this.getRemainingHistoryCount();
    },
    canRecallSelectedMessage: function () {
      var message = this.selectedMsg;
      if (!message || !message.isSelf || !message.msgId || message.recalled || message.sendStatus === 'sending') return false;
      return Math.floor(Date.now() / 1000) - Number(message.time || 0) <= 120;
    }
  },

  beforeDestroy: function () {
    this._stopBgSync();
    this.flushChatMessagesSaves();
    if (this._sbThrottleTimer) { clearTimeout(this._sbThrottleTimer); this._sbThrottleTimer = null; }
    if (this._friendListSaveTimer) {
      clearTimeout(this._friendListSaveTimer);
      this._friendListSaveTimer = null;
      if (Array.isArray(this.friendList)) this.saveFriendListToDB(this.friendList);
    }
  },

  methods: {
    loadMoreMessages: function () {
      this.displayCount += 50;
    },

    initChatyBridge: function (externalBridge) {
      var M = externalBridge || null;
      if (!M) { try { M = require('bridge'); } catch (e) {} }
      if (!M && typeof bridge !== 'undefined') M = bridge;

      if (M) {
        var actualM = M.default ? M.default : M;
        this.$qqBridge = actualM;
        this.$qqFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch : null;
        this.$qqShell = (actualM.Shell && typeof actualM.Shell.exec === 'function') ? actualM.Shell : null;
        this.$qqDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                      : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase : null;
      }

      this.initDatabase();
      this.loadSettings();
      this.loadAllChatsFromDB();
    },

    initDatabase: function () {
      if (!this.$qqDbase || this.dbInitialized) return;
      try {
        var testRead = this.$qqDbase.read('chaty_db_init');
        if (!testRead) {
          this.$qqDbase.write('chaty_db_init', { initialized: true, version: 1 });
        }
        this.dbInitialized = true;
      } catch (e) {}
    },

    saveDesktopNoticeMode: function () {
      if (!this.$qqDbase) return;
      try { this.$qqDbase.write('chaty_desktop_notice_enabled', this.desktopNoticeEnabled !== false); } catch(e) {}
    },

    loadDesktopNoticeMode: function () {
      if (!this.$qqDbase) return;
      try {
        var val = this.$qqDbase.read('chaty_desktop_notice_enabled');
        this.desktopNoticeEnabled = (val !== false);
      } catch(e) {
        this.desktopNoticeEnabled = true;
      }
    },

    loadBlocklist: function () {
      this.blocklist = readChatyBlocklist(this.$qqDbase);
    },

    isBlockedUser: function (uid) {
      return chatyBlocklistHas(this.blocklist, uid);
    },

    // 切换屏蔽状态，返回切换后是否处于屏蔽中
    toggleBlockUser: function (uid) {
      if (uid === undefined || uid === null || uid === '') return false;
      var list = Array.isArray(this.blocklist) ? this.blocklist.slice() : [];
      var target = stripChatyDeviceSuffix(uid);
      var idx = -1;
      for (var i = 0; i < list.length; i++) {
        if (stripChatyDeviceSuffix(list[i]) === target) { idx = i; break; }
      }
      var blocked;
      if (idx >= 0) { list.splice(idx, 1); blocked = false; }
      else { list.push(String(uid)); blocked = true; }
      this.blocklist = writeChatyBlocklist(this.$qqDbase, list);
      return blocked;
    },

    loadSettings: function () {
      if (!this.$qqDbase) return;
      this.loadDesktopNoticeMode();
      this.loadBlocklist();
      try {
        var saved = readChatyConfig(this.$qqDbase);
        if (saved) {
          if (saved.wsUrl) this.wsUrl = saved.wsUrl;
          if (saved.wsToken) this.wsToken = saved.wsToken;
          if (saved.transportMac) this.transportMac = saved.transportMac;
          if (saved.selfId) this.selfId = saved.selfId;
          if (saved.selfNick) this.selfNick = saved.selfNick;

          this._startBgSync();
        }
      } catch (e) {}
    },

    saveSettings: function () {
      if (!this.$qqDbase) return;
      try {
        writeChatyConfig(this.$qqDbase, {
          wsUrl: this.wsUrl, wsToken: this.wsToken,
          transportMac: this.transportMac,
          selfId: this.selfId, selfNick: this.selfNick,
          sugarAuth: this.sugarAuth === true
        });
      } catch (e) {}
    },

    _startBgSync: function () {
      if (this._bgSyncActive) return;
      this._bgSyncActive = true;
      var self = this;

      this._fullSyncFromDB();

      this._bgMsgHandler = function (e) {
        var payload = e.data || e;
        if (!payload) return;
        self._handleBgPush(payload);
      };

      this._bgStateHandler = function (e) {
        var payload = e.data || e;
        if (!payload) return;
        self._bgStateSeen = true;
        self._handleBgStateChange(payload);
      };

      if (typeof $falcon !== 'undefined') {
        $falcon.on('chaty_bg_msg', this._bgMsgHandler);
        $falcon.on('chaty_bg_state', this._bgStateHandler);
      }

      this.clearChatyDesktopMessages();
      this._notifyBgEngine('fg_opened', {});
    },

    clearChatyDesktopMessages: function () {
      if (this.$qqDbase) {
        try { this.$qqDbase.write('chaty_desktop_messages', []); } catch (e) {}
      }
      clearDesktopNotifications(this, 'chaty');
    },

    _stopBgSync: function () {
      if (!this._bgSyncActive) return;
      this._bgSyncActive = false;

      if (typeof $falcon !== 'undefined') {
        if (this._bgMsgHandler) {
          try { $falcon.off('chaty_bg_msg', this._bgMsgHandler); } catch(e) {}
          this._bgMsgHandler = null;
        }
        if (this._bgStateHandler) {
          try { $falcon.off('chaty_bg_state', this._bgStateHandler); } catch(e) {}
          this._bgStateHandler = null;
        }
      }

      this._notifyBgEngine('fg_closed', {});
    },

    _notifyBgEngine: function (action, data) {
      if (typeof $falcon !== 'undefined') {
        $falcon.trigger('chaty_bg_command', {
          action: action,
          data: data || {}
        });
      }
    },

    _fullSyncFromDB: function () {
      if (!this.$qqDbase) return;
      try {
        var bgState = this.$qqDbase.read('chaty_bg_state');
        if (bgState) {
          this.wsConnected = bgState.connected || false;
          this.selfNick = bgState.nick || this.selfNick;
        }

        var config = readChatyConfig(this.$qqDbase);
        if (config) {
          this.selfId = config.selfId || this.selfId;
          this.selfNick = config.selfNick || this.selfNick;
        }

        this._syncChatListFromDB();

        var friends = this.$qqDbase.read('chaty_bg_friends');
        if (Array.isArray(friends)) this.friendList = friends;
        var groups = this.$qqDbase.read('chaty_bg_groups');
        if (Array.isArray(groups)) this.groupList = groups;
        var onlineStatus = this.$qqDbase.read('chaty_bg_online_status');
        if (onlineStatus && Array.isArray(onlineStatus.users)) {
          this.handleOnlineStatus(onlineStatus);
        }

        if (this.currentChat) {
          var key = this.currentChat.type + '_' + this.currentChat.id;
          this.messageStore[key] = this.loadMessagesFromDB(this.currentChat.type, this.currentChat.id);
          this.messages = this.messageStore[key];
        }
      } catch (e) {}
    },

    _syncChatListFromDB: function () {
      if (!this.$qqDbase) return [];
      var chatData = [];
      try { chatData = this.$qqDbase.read('chaty_chat_list') || []; } catch (e) { chatData = []; }
      if (Array.isArray(chatData)) this.chatList = chatData;
      return this.chatList;
    },

    _syncChatMessagesFromDB: function (chatType, chatId) {
      var key = chatType + '_' + chatId;
      var dbMessages = this.loadMessagesFromDB(chatType, chatId);
      this.messageStore[key] = Array.isArray(dbMessages) ? dbMessages : [];
      if (this.currentChat && String(this.currentChat.id) === String(chatId) && this.currentChat.type === chatType) {
        this.messages = this.messageStore[key];
      }
      return this.messageStore[key];
    },

    // 连接建立时后台引擎会推送成串事件（好友/群/会话/逐会话新消息），
    // 原实现每个事件都全量重读会话列表 + 消息窗口，风暴期明显卡顿。
    // 这里合并为一次延迟同步（80ms 窗口内的更新只做一遍 DB 读）。
    _syncForegroundAfterBgMessage: function (chatType, chatId) {
      if (!this._fgSyncPending) this._fgSyncPending = {};
      this._fgSyncPending[chatType + '_' + chatId] = { chatType: chatType, chatId: String(chatId) };
      if (this._fgSyncTimer) return;
      var self = this;
      this._fgSyncTimer = setTimeout(function () {
        self._fgSyncTimer = null;
        var pend = self._fgSyncPending;
        self._fgSyncPending = null;
        if (!pend) return;
        self._syncChatListFromDB();
        for (var k in pend) {
          if (!Object.prototype.hasOwnProperty.call(pend, k)) continue;
          var item = pend[k];
          self._syncChatMessagesFromDB(item.chatType, item.chatId);
          if (self.currentChat && String(self.currentChat.id) === String(item.chatId) && self.currentChat.type === item.chatType) {
            self.clearUnread(item.chatType, item.chatId);
            self.messages = self.getMessagesArray(item.chatType, item.chatId);
            self.scrollToBottom(false);
          }
        }
      }, 80);
    },

    _cancelForegroundSync: function () {
      if (this._fgSyncTimer) { clearTimeout(this._fgSyncTimer); this._fgSyncTimer = null; }
      this._fgSyncPending = null;
    },

    // 会话列表等价比较：内容一致就不整体换引用（换引用必触发整列表重渲染）
    _chatListSame: function (a, b) {
      if (a === b) return true;
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) {
        var x = a[i] || {}, y = b[i] || {};
        if (String(x.id) !== String(y.id) || x.type !== y.type
          || (x.name || '') !== (y.name || '')
          || (x.lastMsg || '') !== (y.lastMsg || '')
          || (x.lastTime || 0) !== (y.lastTime || 0)
          || (x.unread || 0) !== (y.unread || 0)) return false;
      }
      return true;
    },

    // 前台快速通道：引擎推 new_message 时已带完整消息对象且已落库，这里内存
    // 去重入列即可。旧路径每条消息 80ms 后整窗重读 DB + JSON 反序列化整个
    // 消息窗口并重建数组，消息风暴时是聊天页卡顿主源。会话窗口未物化时直接
    // 跳过（selectChat 时自然从 DB 读到最新），不为后台消息触发整窗读。
    _ingestPushedMessage: function (chatType, chatId, pushed) {
      if (!pushed || typeof pushed !== 'object') return false;
      try {
        var sid = String(chatId);
        var key = chatType + '_' + sid;
        if (!this.messageStore[key]) return true;
        var msgArray = this.messageStore[key];
        var idStr = (pushed.msgId !== undefined && pushed.msgId !== null) ? String(pushed.msgId) : null;
        if (idStr) {
          if (this.processedMsgIds[idStr]) return true;
          if (this.findMessageIndexById(msgArray, idStr) >= 0) return true;
        } else {
          var rawMsg = pushed.raw, msgTime = pushed.time, senderId = pushed.senderId;
          for (var j = msgArray.length - 1; j >= Math.max(0, msgArray.length - 50); j--) {
            var ex = msgArray[j];
            if (ex && ex.time === msgTime && String(ex.senderId) === String(senderId) && ex.raw === rawMsg) return true;
          }
        }
        // 自发消息广播 = 事实回执：先合并本地 sending 副本，不再追加第二条
        //（上面按 msgId 的去重对 msgId 还是 null 的 sending 副本永远失配）
        if (pushed.isSelf && this.reconcileSendingSelfMessage(chatType, sid, pushed, 300)) {
          this.saveChatMessagesToDB(chatType, sid);
          if (this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === chatType) {
            if (this.messages !== msgArray) this.messages = msgArray;
            this.scrollToBottom(false);
          }
          return true;
        }
        if (idStr) markProcessedMsgId(this.processedMsgIds, idStr);
        msgArray.push(pushed);
        var win = this.messageWindowState[key];
        if (win) win.totalMessages = (parseInt(win.totalMessages, 10) || 0) + 1;
        if (this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === chatType) {
          if (this.messages !== msgArray) this.messages = msgArray;
          this.clearUnread(chatType, sid);
          this.scrollToBottom(false);
        }
        return true;
      } catch (e) {
        return false;
      }
    },

    _handleBgPush: function (payload) {
      var type = payload.type;

      if (type === 'group_echo') {
        // 引擎转发的群操作回执：回调注册在本页面实例（_groupOpCall），此处认领分发
        var gdata = payload.data || {};
        var gecho = String(gdata.echo || '');
        var gcb = this._groupOpCallbacks && this._groupOpCallbacks[gecho];
        if (gcb) {
          delete this._groupOpCallbacks[gecho];
          gcb(gdata);
        }
        return;
      }

      if (type === 'send_ack') {
        this.handleSendAck(payload.data || payload);
        return;
      }

      if (type === 'new_message') {
        var chatType = payload.chatType;
        var chatId = String(payload.chatId);
        if (!chatType || !chatId) return;
        // 快速通道：引擎推送已带完整消息对象且已落库，内存去重入列即可；
        // 无消息对象或异常时才回退旧的 80ms 整窗 DB 重读路径
        if (this._ingestPushedMessage(chatType, chatId, payload.message)) return;
        this._syncForegroundAfterBgMessage(chatType, chatId);
        return;
      }

      if (type === 'message_recall') {
        var recallData = payload.data || payload;
        if (!recallData.chatType || recallData.chatId === undefined || recallData.chatId === null) return;
        this._syncForegroundAfterBgMessage(recallData.chatType, String(recallData.chatId));
        return;
      }

      if (type === 'chat_list_update') {
        var nextChatList = Array.isArray(payload.chatList) ? payload.chatList : payload.data;
        if (Array.isArray(nextChatList)) {
          // 引擎侧不知道前台开着哪个会话，其未读计数含当前会话：先归一再比对，
          // 防止「开着聊天还亮角标」+ 等价误判
          var zeroedEntry = null;
          if (this.currentChat) {
            for (var ci = 0; ci < nextChatList.length; ci++) {
              var cc = nextChatList[ci];
              if (cc && String(cc.id) === String(this.currentChat.id) && cc.type === this.currentChat.type && cc.unread) {
                cc.unread = 0;
                zeroedEntry = cc;
              }
            }
          }
          if (!this._chatListSame(this.chatList, nextChatList)) {
            this.chatList = nextChatList;
          }
          // 归一过的未读要落库 + 通知引擎（引擎 DB 记的是 +1，不回写重进页面角标复活）
          if (zeroedEntry) this.clearUnread(zeroedEntry.type, zeroedEntry.id);
        }
        return;
      }

      if (type === 'friend_list') {
        if (Array.isArray(payload.data)) {
          this.friendList = payload.data;
          this.saveFriendListToDB(payload.data);
        }
        return;
      }

      if (type === 'group_list') {
        if (Array.isArray(payload.data)) {
          this.groupList = payload.data;
          this.saveGroupListToDB(payload.data);
        }
        return;
      }

      if (type === 'online_status') {
        this.handleOnlineStatus(payload.data || payload);
        return;
      }
      if (type === 'history_summary') {
        this.loadingHistory = true;
        this.historyLoaded = false;
        return;
      }
      if (type === 'history_complete') {
        this.loadingHistory = false;
        this.historyLoaded = true;
        this._fullSyncFromDB();
        if (this.currentChat) {
          this.clearUnread(this.currentChat.type, this.currentChat.id);
          var key = this.currentChat.type + '_' + this.currentChat.id;
          if (this.messageStore[key]) this.messages = this.messageStore[key];
          var self = this;
          setTimeout(function () { self.scrollToBottom(true); }, 100);
        }
        return;
      }
    },

    _handleBgStateChange: function (payload) {
      if (payload.connected !== undefined) {
        this.wsConnected = payload.connected;
        if (payload.connected === false) {
          this.failPendingOutgoingMessages('网络已断开');
        }
      }
      if (payload.nick) {
        this.selfNick = payload.nick;
      }
      if (payload.selfId) {
        this.selfId = payload.selfId;
      }
    },

    getMessagesArray: function (chatType, chatId) {
      var key = chatType + '_' + chatId;
      if (!this.messageStore[key]) {
        var dbMessages = this.loadMessagesFromDB(chatType, chatId);
        this.messageStore[key] = dbMessages || [];
      }
      return this.messageStore[key];
    },

    getMessageWindowState: function (chatType, chatId) {
      var key = chatType + '_' + chatId;
      if (!this.messageWindowState[key]) {
        this.messageWindowState[key] = {
          startShard: 0,
          endShard: -1,
          latestShard: -1,
          totalMessages: 0,
          hasOlder: false
        };
      }
      return this.messageWindowState[key];
    },

    getRemainingHistoryCount: function () {
      if (!this.currentChat) return 0;
      var key = this.currentChat.type + '_' + this.currentChat.id;
      var state = this.messageWindowState[key] || null;
      var loadedHidden = Math.max(0, (this.messages ? this.messages.length : 0) - this.displayCount);
      if (!state) return loadedHidden;
      var olderUnloaded = Math.max(0, (parseInt(state.totalMessages, 10) || 0) - (this.messages ? this.messages.length : 0));
      return loadedHidden + olderUnloaded;
    },

    findMessageIndexById: function (msgArray, msgId) {
      if (!msgId || !Array.isArray(msgArray)) return -1;
      var idStr = String(msgId);
      for (var i = msgArray.length - 1; i >= 0; i--) {
        if (String((msgArray[i] && msgArray[i].msgId) || '') === idStr) return i;
      }
      return -1;
    },

    nextLocalMessageId: function () {
      this.localMessageSeed += 1;
      return 'local_' + Date.now() + '_' + this.localMessageSeed;
    },

    extractSendAckMessageId: function (payload) {
      if (!payload || typeof payload !== 'object') return '';
      var msgId = payload.message_id;
      if (msgId === undefined || msgId === null) msgId = payload.messageId;
      if (msgId === undefined || msgId === null) msgId = payload.id;
      return (msgId === undefined || msgId === null) ? '' : String(msgId);
    },

    // 自发消息回执就地合并：原生引擎的 echo 事件桥真机上疑似断链（send 回执
    // 推不到页面，消息永远「发送中」），唯一可靠的回执是服务端把自发消息广播
    // 回来。入列前先找「sending 状态的自发消息 + raw/text 相同」，命中就原地
    // 合并补 msgId/置 sent，不再追加第二条；并清掉对应 pending，防止后续断线
    // 兜底把已确认的消息翻成 failed。maxTimeGap 兜住设备时钟偏移（活消息放宽，
    // 历史回放收严防旧消息吞并新发送）。
    reconcileSendingSelfMessage: function (chatType, chatId, msgObj, maxTimeGap) {
      if (!msgObj || !msgObj.isSelf) return false;
      var gap = typeof maxTimeGap === 'number' && maxTimeGap > 0 ? maxTimeGap : 30;
      var msgArray = this.getMessagesArray(chatType, chatId);
      var idx = -1;
      for (var j = msgArray.length - 1; j >= Math.max(0, msgArray.length - 30); j--) {
        var item = msgArray[j];
        if (!item || !item.isSelf || item.sendStatus !== 'sending') continue;
        var sameRaw = item.raw && msgObj.raw && String(item.raw) === String(msgObj.raw);
        var sameText = !!msgObj.text && String(item.text || '') === String(msgObj.text);
        var timeGap = Math.abs((item.time || 0) - (msgObj.time || 0));
        if ((sameRaw || sameText) && timeGap <= gap) { idx = j; break; }
      }
      if (idx < 0) return false;

      var merged = msgArray[idx];
      merged.msgId = msgObj.msgId || merged.msgId || null;
      merged.senderName = msgObj.senderName || merged.senderName;
      merged.senderId = msgObj.senderId || merged.senderId;
      merged.text = msgObj.text || merged.text;
      merged.raw = msgObj.raw || merged.raw;
      merged.time = msgObj.time || merged.time;
      merged.isSelf = true;
      merged.sendStatus = 'sent';
      delete merged.sendError;
      msgArray.splice(idx, 1, merged);
      if (merged.msgId) markProcessedMsgId(this.processedMsgIds, merged.msgId);

      var mergedLocalId = String(merged.localId || '');
      if (mergedLocalId) {
        var pendings = this.pendingOutgoingByEcho || {};
        for (var pk in pendings) {
          if (pendings.hasOwnProperty(pk) && pendings[pk] && String(pendings[pk].localId || '') === mergedLocalId) {
            delete pendings[pk];
          }
        }
      }
      return true;
    },

    reconcileSelfMessage: function (chatType, chatId, chatName, msgObj) {
      var msgArray = this.getMessagesArray(chatType, chatId);
      var idx = -1;
      var idStr = msgObj.msgId ? String(msgObj.msgId) : '';

      if (idStr) {
        for (var i = msgArray.length - 1; i >= Math.max(0, msgArray.length - 100); i--) {
          if (String(msgArray[i].msgId || '') === idStr) {
            idx = i;
            break;
          }
        }
      }

      if (idx < 0) {
        for (var j = msgArray.length - 1; j >= Math.max(0, msgArray.length - 20); j--) {
          var item = msgArray[j];
          if (!item || !item.isSelf) continue;
          var sameRaw = item.raw && msgObj.raw && item.raw === msgObj.raw;
          var sameText = item.text === msgObj.text;
          var timeGap = Math.abs((item.time || 0) - (msgObj.time || 0));
          if ((sameRaw || sameText) && timeGap <= 30) {
            idx = j;
            break;
          }
        }
      }

      if (idx < 0) return false;

      var merged = msgArray[idx] || {};
      merged.msgId = msgObj.msgId || merged.msgId || null;
      merged.senderName = msgObj.senderName || merged.senderName;
      merged.senderId = msgObj.senderId || merged.senderId;
      merged.text = msgObj.text || merged.text;
      merged.parts = msgObj.parts || merged.parts;
      merged.raw = msgObj.raw || merged.raw;
      merged.time = msgObj.time || merged.time;
      merged.isSelf = true;
      merged.sendStatus = 'sent';
      delete merged.sendError;
      msgArray.splice(idx, 1, merged);

      if (merged.msgId) markProcessedMsgId(this.processedMsgIds, merged.msgId);
      this.saveChatMessagesToDB(chatType, chatId);
      this.touchChat(chatType, chatId, chatName, merged.text, merged.time, true);

      if (this.currentChat && String(this.currentChat.id) === String(chatId) && this.currentChat.type === chatType) {
        this.messages = msgArray;
        this.clearUnread(chatType, chatId);
        this.scrollToBottom(true);
      }
      return true;
    },

    handleSendAck: function (packet) {
      var echo = String((packet && packet.echo) || '');
      if (echo.indexOf('send_') !== 0) return false;

      var pending = this.pendingOutgoingByEcho[echo];
      if (!pending) return true;

      var ok = !packet || packet.status === undefined || packet.status === 'ok' || packet.status === 'success';
      if (packet && packet.retcode !== undefined && packet.retcode !== 0) ok = false;

      var payload = (packet && packet.data) ? packet.data : {};
      var messageId = this.extractSendAckMessageId(payload);
      var msgArray = this.getMessagesArray(pending.chatType, pending.chatId);
      var idx = -1;

      for (var i = msgArray.length - 1; i >= 0; i--) {
        var item = msgArray[i];
        if (item && String(item.localId || '') === String(pending.localId || '')) {
          idx = i;
          break;
        }
      }

      if (idx < 0) {
        // 兜底认领：消息窗口被 DB 重读整替（sending 消息未落库先被冲掉）时
        // localId 扫不到，退回 raw/text 相似匹配，也要把「发送中」解除掉
        for (var f = msgArray.length - 1; f >= Math.max(0, msgArray.length - 30); f--) {
          var fb = msgArray[f];
          if (!fb || !fb.isSelf || fb.sendStatus !== 'sending') continue;
          var sameRawF = pending.raw && fb.raw && String(pending.raw) === String(fb.raw);
          var sameTextF = !!pending.text && String(fb.text || '') === String(pending.text);
          var gapF = Math.abs((fb.time || 0) - (pending.time || 0));
          if ((sameRawF || sameTextF) && gapF <= 60) { idx = f; break; }
        }
      }

      if (idx >= 0) {
        var msg = msgArray[idx];
        if (messageId) {
          msg.msgId = messageId;
          markProcessedMsgId(this.processedMsgIds, messageId);
        }
        if (payload.time) msg.time = payload.time;
        msg.sendStatus = ok ? 'sent' : 'failed';
        if (ok) delete msg.sendError;
        else msg.sendError = packet && (packet.wording || packet.message) ? String(packet.wording || packet.message) : '发送失败';
        msg.senderName = this.selfNick || msg.senderName || this.selfId || 'Me';
        msg.senderId = String(this.selfId || msg.senderId || '');
        msgArray.splice(idx, 1, msg);
        this.saveChatMessagesToDB(pending.chatType, pending.chatId);

        if (this.currentChat && String(this.currentChat.id) === String(pending.chatId) && this.currentChat.type === pending.chatType) {
          this.messages = msgArray;
        }
      }

      if (!ok && this.toast) this.toast('发送失败');
      delete this.pendingOutgoingByEcho[echo];
      return true;
    },

    failPendingOutgoingMessages: function (reason) {
      var errText = String(reason || '发送失败');
      var pendings = this.pendingOutgoingByEcho || {};
      var changedChats = {};
      for (var echo in pendings) {
        if (!pendings.hasOwnProperty(echo)) continue;
        var pending = pendings[echo];
        if (!pending) continue;
        var msgArray = this.getMessagesArray(pending.chatType, pending.chatId);
        for (var i = msgArray.length - 1; i >= 0; i--) {
          var item = msgArray[i];
          if (item && String(item.localId || '') === String(pending.localId || '')) {
            item.sendStatus = 'failed';
            item.sendError = errText;
            msgArray.splice(i, 1, item);
            this.saveChatMessagesToDB(pending.chatType, pending.chatId);
            changedChats[pending.chatType + '_' + pending.chatId] = true;
            break;
          }
        }
        delete pendings[echo];
      }
      if (this.currentChat) {
        var activeKey = this.currentChat.type + '_' + this.currentChat.id;
        if (changedChats[activeKey]) {
          this.messages = this.getMessagesArray(this.currentChat.type, this.currentChat.id);
        }
      }
    },

    loadMessagesFromDB: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return [];
      try {
        var window = loadChatyMessageWindow(this.$qqDbase, chatType, chatId, CHATY_MESSAGE_WINDOW_SHARDS);
        var state = this.getMessageWindowState(chatType, chatId);
        state.startShard = window.startShard;
        state.endShard = window.endShard;
        state.latestShard = window.latestShard;
        state.totalMessages = window.totalMessages;
        state.hasOlder = window.hasOlder;
        return window.messages || [];
      } catch (e) {
        return [];
      }
    },

    saveChatMessagesToDB: function (chatType, chatId) {
      // 防抖入口：聊天消息按 200 条/分片持久化，旧版每条消息都把
      // 已加载的全部分片重写一遍——加载的历史越多，收一条消息越卡。
      // 合并为每 1.2s 最多一次；真正的写库在 _saveChatMessagesToDBNow，
      // fire 时重读 messageStore 与窗口状态，防抖窗口内的消息一并写入。
      if (!this.$qqDbase || !this.dbInitialized) return;
      var key = chatType + '_' + chatId;
      if (!this._msgSavePending) this._msgSavePending = {};
      if (this._msgSavePending[key]) return;
      var self = this;
      this._msgSavePending[key] = {
        chatType: chatType,
        chatId: chatId,
        timer: setTimeout(function () {
          var pend = self._msgSavePending;
          if (pend && pend[key]) { clearTimeout(pend[key].timer); delete pend[key]; }
          self._saveChatMessagesToDBNow(chatType, chatId);
        }, 1200)
      };
    },

    // 立即落盘（跳过防抖），页面销毁等需要保证数据落地的时机调用
    flushChatMessagesSaves: function (chatType, chatId) {
      if (!this._msgSavePending) return;
      var pend = this._msgSavePending;
      if (chatType !== undefined && chatId !== undefined) {
        var key = chatType + '_' + chatId;
        if (pend[key]) {
          clearTimeout(pend[key].timer);
          delete pend[key];
          this._saveChatMessagesToDBNow(chatType, chatId);
        }
        return;
      }
      for (var k in pend) {
        if (!Object.prototype.hasOwnProperty.call(pend, k)) continue;
        var entry = pend[k];
        clearTimeout(entry.timer);
        delete pend[k];
        this._saveChatMessagesToDBNow(entry.chatType, entry.chatId);
      }
    },

    _saveChatMessagesToDBNow: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try {
        var key = chatType + '_' + chatId;
        var msgs = this.messageStore[key] || [];
        var state = this.getMessageWindowState(chatType, chatId);
        var meta = persistChatyLoadedMessageWindow(this.$qqDbase, chatType, chatId, state.startShard, msgs);
        state.endShard = meta.latestShard;
        state.latestShard = meta.latestShard;
        state.totalMessages = meta.totalMessages;
        state.hasOlder = state.startShard > 0;
      } catch (e) {}
    },

    loadOlderMessagesFromDB: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return 0;
      var key = chatType + '_' + chatId;
      var state = this.getMessageWindowState(chatType, chatId);
      if (!state.hasOlder || state.startShard <= 0) return 0;
      var olderWindow = loadChatyMessageWindow(this.$qqDbase, chatType, chatId, 1, state.startShard - 1);
      if (!olderWindow.messages || olderWindow.messages.length === 0) {
        state.startShard = olderWindow.startShard;
        state.hasOlder = olderWindow.hasOlder;
        state.totalMessages = olderWindow.totalMessages;
        return 0;
      }
      var current = this.messageStore[key] || [];
      this.messageStore[key] = olderWindow.messages.concat(current);
      state.startShard = olderWindow.startShard;
      state.endShard = Math.max(state.endShard, olderWindow.endShard);
      state.latestShard = Math.max(state.latestShard, olderWindow.latestShard);
      state.totalMessages = olderWindow.totalMessages;
      state.hasOlder = olderWindow.hasOlder;
      if (this.currentChat && String(this.currentChat.id) === String(chatId) && this.currentChat.type === chatType) {
        this.messages = this.messageStore[key];
      }
      return olderWindow.messages.length;
    },

    loadAllChatsFromDB: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try {
        var chatData = this.$qqDbase.read('chaty_chat_list') || [];
        if (chatData.length > 0) this.chatList = chatData;
      } catch (e) {}
    },

    saveChatListToDB: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      this._chatListDirty = false;
      try { this.$qqDbase.write('chaty_chat_list', this.chatList); } catch (e) {}
    },

    // 会话列表防抖落盘：touchChat 每条消息都会触发整表写（大 JSON 序列化），
    // 合并为 1s 最多一次；页面销毁时 flushChatListSave 兜底。
    scheduleChatListSave: function () {
      this._chatListDirty = true;
      if (this._chatListSaveTimer) return;
      var self = this;
      this._chatListSaveTimer = setTimeout(function () {
        self._chatListSaveTimer = null;
        if (self._chatListDirty) self.saveChatListToDB();
      }, 1000);
    },

    flushChatListSave: function () {
      if (this._chatListSaveTimer) {
        clearTimeout(this._chatListSaveTimer);
        this._chatListSaveTimer = null;
      }
      if (this._chatListDirty) this.saveChatListToDB();
    },

    resolveChatySelfId: function (id) {
      var value = String(id || '').trim();
      if (!value) return value;
      // 已带设备后缀（_rk/_a/_cvi）则保持原样
      if (/_rk$/i.test(value) || /_a$/i.test(value) || /_cvi$/i.test(value)) return value;
      // 服务端返回的纯 MAC：若与本机 MAC 一致，视为本机身份，补 _rk 后缀
      var cfg = this.$chatyBgDbase ? (readChatyConfig(this.$chatyBgDbase) || {}) : {};
      var localMac = normalizeMacAddress(cfg.transportMac || this.transportMac || '');
      if (localMac && normalizeMacAddress(value) === localMac) return value + '_rk';
      return value;
    },

    getChatyDeviceTag: function (id, deviceType) {
      var dt = String(deviceType || '').trim().toLowerCase();
      if (dt) {
        if (dt === 'rk') return 'rk';
        if (dt === 'cvi') return 'cvi';
        if (dt === 'android' || dt === 'a') return 'Android';
        return dt;
      }
      var value = String(id || '').trim();
      if (!value) return '';
      if (chatyIsSystemNoticeId(value)) return '';
      if (/_rk$/i.test(value)) return 'rk';
      if (/_cvi$/i.test(value)) return 'cvi';
      if (/_a$/i.test(value)) return 'Android';
      return '未知设备';
    },

    rebuildChatyAvatarUsage: function () {
      var owners = { private: {}, group: {} };
      var addOwner = function (target, avatar, id) {
        var normalized = normalizeChatyAvatarUrl(avatar);
        var sid = String(id === undefined || id === null ? '' : id);
        if (!normalized || !sid) return;
        var urlKey = 'url:' + normalized;
        var idKey = 'id:' + sid;
        if (!target[urlKey]) target[urlKey] = {};
        target[urlKey][idKey] = true;
      };

      var online = this.onlineUsers || {};
      for (var onlineId in online) {
        if (!online.hasOwnProperty(onlineId)) continue;
        addOwner(owners.private, online[onlineId] && online[onlineId].avatar, onlineId);
      }

      var friends = Array.isArray(this.friendList) ? this.friendList : [];
      for (var i = 0; i < friends.length; i++) {
        addOwner(owners.private, friends[i] && friends[i].avatar, friends[i] && friends[i].user_id);
      }

      var groups = Array.isArray(this.groupList) ? this.groupList : [];
      for (var g = 0; g < groups.length; g++) {
        var groupAvatar = normalizeChatyAvatarUrl(groups[g] && groups[g].avatar) || normalizeChatyAvatarUrl(groups[g] && groups[g].group_avatar);
        addOwner(owners.group, groupAvatar, groups[g] && groups[g].group_id);
      }

      var usage = { private: {}, group: {} };
      var copyOwners = function (source, target) {
        for (var key in source) {
          if (!source.hasOwnProperty(key)) continue;
          target[key] = source[key];
        }
      };
      copyOwners(owners.private, usage.private);
      copyOwners(owners.group, usage.group);
      this.avatarSourceUsage = usage;
      return usage;
    },

    isChatyAvatarShared: function (type, id, avatar) {
      var normalized = normalizeChatyAvatarUrl(avatar);
      if (!normalized) return false;
      var usage = this.avatarSourceUsage || this.rebuildChatyAvatarUsage();
      var bucket = type === 'group' ? usage.group : usage.private;
      var owners = bucket['url:' + normalized] || {};
      var currentIdKey = 'id:' + String(id === undefined || id === null ? '' : id);
      for (var ownerKey in owners) {
        if (owners.hasOwnProperty(ownerKey) && ownerKey !== currentIdKey) return true;
      }
      return false;
    },

    findChatyAvatarCandidate: function (type, id, explicitAvatar) {
      var sid = String(id === undefined || id === null ? '' : id);
      var direct = normalizeChatyAvatarUrl(explicitAvatar);
      if (direct && !this.isChatyAvatarShared(type, sid, direct)) return direct;

      if (type === 'group') {
        var groups = Array.isArray(this.groupList) ? this.groupList : [];
        for (var g = 0; g < groups.length; g++) {
          if (String(groups[g].group_id) !== sid) continue;
          var groupAvatar = normalizeChatyAvatarUrl(groups[g].avatar) || normalizeChatyAvatarUrl(groups[g].group_avatar);
          return this.isChatyAvatarShared('group', sid, groupAvatar) ? '' : groupAvatar;
        }
        return '';
      }

      var online = this.onlineUsers && this.onlineUsers[sid];
      var onlineAvatar = normalizeChatyAvatarUrl(online && online.avatar);
      if (onlineAvatar && !this.isChatyAvatarShared('private', sid, onlineAvatar)) return onlineAvatar;

      var friends = Array.isArray(this.friendList) ? this.friendList : [];
      for (var i = 0; i < friends.length; i++) {
        if (String(friends[i].user_id) === sid) {
          var friendAvatar = normalizeChatyAvatarUrl(friends[i].avatar);
          return this.isChatyAvatarShared('private', sid, friendAvatar) ? '' : friendAvatar;
        }
      }
      return '';
    },

    getAvatarUrl: function (type, id, explicitAvatar) {
      var sid = String(id === undefined || id === null ? '' : id);
      var key = String(type || 'private') + ':' + sid;
      // 模板同一头像位每次渲染会调本方法 2 次（v-if + :src），且页面上
      // 任意响应式变更都会整树重渲——findChatyAvatarCandidate 内部要
      // 线性扫 friendList/groupList 并 normalize URL，未缓存时一帧就是
      // 几百次全表扫描（点啥都卡的直接原因）。400ms 短 TTL：同一次渲染
      // 突发全部命中缓存，好友/群头像变更最多晚 400ms 生效；加载失败与
      // 重置路径在 onChatyAvatarError/resetChatyAvatarFailures 里即时
      // 清键，不受 TTL 影响。
      var cache = this._chatyAvatarUrlCache;
      if (!cache) cache = this._chatyAvatarUrlCache = {};
      var now = Date.now();
      var explicitKey = explicitAvatar ? String(explicitAvatar) : '';
      var hit = cache[key];
      if (hit && hit.expire > now && hit.explicitKey === explicitKey) return hit.url;
      var primary = this.findChatyAvatarCandidate(type, sid, explicitAvatar);
      var state = this.avatarLoadState && this.avatarLoadState[key];
      var url;
      if (!state || state.primary !== primary) url = primary || createChatyAvatarProxyUrl(sid);
      else if (state.stage === 'fallback') url = createChatyAvatarProxyUrl(sid);
      else if (state.stage === 'failed') url = '';
      else url = primary || createChatyAvatarProxyUrl(sid);
      cache[key] = { expire: now + 400, explicitKey: explicitKey, url: url };
      return url;
    },

    onChatyAvatarError: function (type, id, explicitAvatar) {
      var sid = String(id === undefined || id === null ? '' : id);
      var key = String(type || 'private') + ':' + sid;
      var primary = this.findChatyAvatarCandidate(type, sid, explicitAvatar);
      var current = this.avatarLoadState && this.avatarLoadState[key];
      var nextStage = primary && (!current || current.primary !== primary || current.stage !== 'fallback') ? 'fallback' : 'failed';
      var nextState = Object.assign({}, this.avatarLoadState || {});
      nextState[key] = { primary: primary, stage: nextStage };
      this.avatarLoadState = nextState;
      if (this._chatyAvatarUrlCache) delete this._chatyAvatarUrlCache[key];
    },

    resetChatyAvatarFailures: function (type, id) {
      if (type === undefined || id === undefined) {
        this.avatarLoadState = {};
        this._chatyAvatarUrlCache = {};
        return;
      }
      var key = String(type || 'private') + ':' + String(id);
      var nextState = Object.assign({}, this.avatarLoadState || {});
      delete nextState[key];
      this.avatarLoadState = nextState;
      if (this._chatyAvatarUrlCache) delete this._chatyAvatarUrlCache[key];
    },

    getChatyAvatarInitial: function (name) {
      var text = String(name || '').trim();
      return text ? Array.from(text)[0] : '?';
    },

    isCurrent: function (c) {
      if (!this.currentChat) return false;
      return String(this.currentChat.id) === String(c.id) && this.currentChat.type === c.type;
    },

    callKeyboard: function (initVal, callback) {
      openKeyboard(initVal || '').then(function (val) {
        if (callback) callback(val);
      }).catch(function () {
        if (callback) callback(null);
      });
    },

    extractKBValue: function (data) {
      if (typeof data === 'string') return data;
      if (data && typeof data === 'object') {
        if (typeof data.value === 'string') return data.value;
        if (typeof data.text === 'string') return data.text;
        if (typeof data.data === 'string') return data.data;
        if (typeof data.key === 'string') return data.key;
      }
      return '';
    },

    editField: function (field) {
      var self = this;
      self.callKeyboard(self[field], function (val) {
        if (val !== undefined && val !== null) self[field] = val;
      });
    },

    openInputKB: function () {
      if (!this.currentChat) return;
      if (!this.wsConnected) return;
      
      var self = this;
      self.callKeyboard('', function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    selectMessage: function (m) {
      if (this.isSelectedMsg(m)) {
        this.selectedMsg = null;
      } else {
        this.selectedMsg = m;
      }
    },

    isSelectedMsg: function (m) {
      if (!this.selectedMsg) return false;
      if (m.msgId && this.selectedMsg.msgId) return String(m.msgId) === String(this.selectedMsg.msgId);
      return m.time === this.selectedMsg.time && m.senderId === this.selectedMsg.senderId && m.text === this.selectedMsg.text;
    },

    _groupOpCall: function (action, params, cb) {
      var echo = 'groupop_' + (++this.echoCounter);
      if (!this._groupOpCallbacks) this._groupOpCallbacks = {};
      this._groupOpCallbacks[echo] = function (data) {
        var ok = false;
        if (data) {
          if (data.status === 'ok' || data.status === 'success') ok = true;
          if (data.retcode === 0) ok = true;
        }
        var msg = (data && data.msg) || '';
        if (cb) cb(ok, data && data.data, msg, data);
      };
      this.wsSend({ action: action, params: params, echo: echo });
    },

    createGroup: function (name, cb) {
      name = String(name || '').trim();
      if (!name) { if (cb) cb(false, null, '群名不能为空'); return; }
      this._groupOpCall('create_group', { group_name: name }, cb);
    },

    joinGroupById: function (gid, cb) {
      gid = String(gid || '').trim();
      if (!gid) { if (cb) cb(false, null, '群号不能为空'); return; }
      this._groupOpCall('join_group', { group_id: gid }, cb);
    },

    openCreateGroup: function () {
      var self = this;
      if (!self.wsConnected) { self.toast('未连接服务器'); return; }
      self.callKeyboard('', function (val) {
        var name = String(val || '').trim();
        if (!name) return;
        self.createGroup(name, function (ok, data, msg) {
          if (ok) {
            self.toast('创建成功：' + ((data && data.group_name) || name));
            self.wsSend({ action: 'get_group_list', echo: 'e_groups' });
            if (data && data.group_id) {
              self.openGroup({ group_id: data.group_id, group_name: (data && data.group_name) || name });
            }
          } else {
            self.toast('创建失败：' + (msg || '未知错误'));
          }
        });
      });
    },

    openJoinGroup: function () {
      var self = this;
      if (!self.wsConnected) { self.toast('未连接服务器'); return; }
      self.callKeyboard('', function (val) {
        var gid = String(val || '').trim();
        if (!gid) return;
        var clean = gid.replace(/[^0-9]/g, '');
        if (!clean) { self.toast('请输入群号（数字）'); return; }
        self.joinGroupById(clean, function (ok, data, msg) {
          if (ok) {
            self.toast(msg === '已在群中' ? '你已在该群中' : '加入成功');
            self.wsSend({ action: 'get_group_list', echo: 'e_groups' });
            var gid2 = data && (data.group_id || data.gid);
            if (gid2) {
              self.openGroup({ group_id: gid2, group_name: (data && (data.group_name || data.name)) || String(gid2) });
            }
          } else {
            self.toast('加入失败：' + (msg || '未知错误'));
          }
        });
      });
    },

    recallMessage: function () {
      if (!this.canRecallSelectedMessage || !this.currentChat) return;
      var messageId = String(this.selectedMsg.msgId);
      this.wsSend({
        action: 'recall_message',
        params: { message_id: messageId },
        echo: 'recall_' + (++this.echoCounter)
      });
      this.selectedMsg = null;
    },

    copyMessage: function () {
      if (!this.selectedMsg || !this.selectedMsg.text) { this.selectedMsg = null; return; }
      var text = String(this.selectedMsg.text);
      try {
        var arr = [];
        if (this.$qqDbase) {
          var r = this.$qqDbase.read('tools_clipboard_history');
          if (Array.isArray(r)) arr = r;
        }
        var idx = arr.indexOf(text);
        if (idx >= 0) arr.splice(idx, 1);
        arr.unshift(text);
        if (arr.length > 50) arr = arr.slice(0, 50);
        if (this.$qqDbase) this.$qqDbase.write('tools_clipboard_history', arr);
      } catch(e) {}
      this.selectedMsg = null;
    },

    quoteMessage: function () {
      if (!this.selectedMsg || !this.currentChat) return;
      if (!this.wsConnected) return;
      
      var prefix = this.selectedMsg.msgId ? '[CQ:reply,id=' + this.selectedMsg.msgId + ']' : '';
      var self = this;
      self.selectedMsg = null;
      self.callKeyboard(prefix, function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    atUser: function () {
      if (!this.selectedMsg || !this.currentChat) return;
      if (!this.wsConnected) return;
      
      var prefix = '[CQ:at,qq=' + this.selectedMsg.senderId + '] ';
      var self = this;
      self.selectedMsg = null;
      self.callKeyboard(prefix, function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    connectWS: function (force) {
      this._notifyBgEngine('connect', {
        wsUrl: this.wsUrl,
        wsToken: this.wsToken,
        force: force === true
      });
      this.saveSettings();
      this.showSettings = false;
    },

    disconnectWS: function () {
      this._notifyBgEngine('disconnect', {});
    },

    wsSend: function (obj) {
      this._notifyBgEngine('ws_send', obj);
    },

    refreshData: function () {
      this._fullSyncFromDB();
      if (this.wsUrl) {
        this._notifyBgEngine('refresh', {});
        if (!this.wsConnected) {
          this._notifyBgEngine('connect', {
            wsUrl: this.wsUrl,
            wsToken: this.wsToken,
            force: false
          });
        }
      } else {
        this.showSettings = true;
      }
    },

    handleOnlineStatus: function (data) {
      if (!data || !data.users) return;
      // 在线广播是常驻全量推送（全体用户），无变化时整表重建 friendList +
      // 同步落盘全是白烧：先算变更签名，相同直接跳过（省一次整页重渲染）
      var sigParts = [];
      for (var s = 0; s < data.users.length; s++) {
        var su = data.users[s] || {};
        sigParts.push(String(su.user_id) + ':' + (su.online === true ? 1 : 0) + ':'
          + (su.battery !== undefined ? su.battery : -1) + ':' + (su.battery_status || '')
          + ':' + (su.activity_status || '') + ':' + (su.nickname || '') + ':' + (su.avatar || '')
          + ':' + (su.device_type || ''));
      }
      var onlineSig = (data.online_count || 0) + '/' + (data.total_count || 0) + '/' + sigParts.join('|');
      if (onlineSig === this._chatyOnlineSig) return;
      this._chatyOnlineSig = onlineSig;
      this.onlineCount = data.online_count || 0;
      this.totalCount = data.total_count || data.users.length;
      var map = {};
      for (var i = 0; i < data.users.length; i++) {
        var u = data.users[i];
        map[String(u.user_id)] = {
          userId: String(u.user_id),
          nickname: u.nickname || u.user_id,
          avatar: u.avatar || '',
          battery: u.battery !== undefined ? u.battery : -1,
          batteryStatus: u.battery_status || '',
          activityStatus: u.activity_status || '',
          deviceType: u.device_type || '',
          online: u.online === true
        };
      }
      this.onlineUsers = map;
      if (!Array.isArray(this.friendList)) this.friendList = [];
      var selfId = String(this.selfId || '');
      
      var existingMap = {};
      for (var m = 0; m < this.friendList.length; m++) {
        var existingF = this.friendList[m];
        existingMap[String(existingF.user_id)] = existingF;
      }
      
      var newList = [];
      for (var k = 0; k < data.users.length; k++) {
        var user = data.users[k] || {};
        var uid = String(user.user_id || '');
        if (!uid || chatyIsSelfId(uid, selfId)) continue;
        
        var f = existingMap[uid] || {
          user_id: uid,
          nickname: user.nickname || uid,
          avatar: user.avatar || '',
          remark: '',
          device_type: user.device_type || ''
        };
        
        var info = map[uid];
        newList.push(Object.assign({}, f, {
          _online: !!(info && info.online),
          _battery: info ? info.battery : -1,
          _batteryStatus: info ? info.batteryStatus : '',
          _activityStatus: info ? info.activityStatus : ''
        }));
      }
      
      this.friendList = newList;
      // 落盘去抖：逐帧同步写 DB 在广播风暴下拖 JS 线程，收敛为 2s 尾随一次
      // （beforeDestroy 会 flush，不丢数据）
      if (!this._friendListSaveTimer) {
        var saveSelf = this;
        this._friendListSaveTimer = setTimeout(function () {
          saveSelf._friendListSaveTimer = null;
          if (Array.isArray(saveSelf.friendList)) saveSelf.saveFriendListToDB(saveSelf.friendList);
        }, 2000);
      }
    },

    handleMessageBatch: function (data) {
      if (!data || !data.messages) return;
      var batch = data.messages;
      var batchId = String(data.batch_id || '');
      var count = batch.length;

      for (var i = 0; i < count; i++) {
        var msg = batch[i];
        if (msg && msg.post_type === 'message') {
          this.handleIncomingMsg(msg);
        }
      }

      // Send acknowledgment
      if (batchId) {
        this.sendMsgAck(batchId, count);
      }
    },

    sendMsgAck: function (batchId, count) {
      this.wsSend({
        action: 'msg_ack',
        params: {
          batch_id: String(batchId),
          count: count
        }
      });
    },

    handleRelayMessage: function (data) {
      var relayType = data.relay_type;
      if (relayType === 'login_info' && data.data) {
        this.selfId = this.resolveChatySelfId(String(data.data.user_id || ''));
        this.selfNick = data.data.nickname || this.selfId;
        if (data.data.avatar) this.selfAvatar = data.data.avatar;
        this.saveSettings();
        return;
      }
      if (relayType === 'history_summary') { this.loadingHistory = true; return; }
      if (relayType === 'history_message' && data.data) { this.handleHistoryMessage(data.data); return; }
      if (relayType === 'history_message_batch' && Array.isArray(data.data)) {
        this.handleHistoryBatch(data.data);
        return;
      }
      if (relayType === 'history_complete') {
        this.loadingHistory = false;
        this.historyLoaded = true;
        this.saveChatListToDB();
        if (this.currentChat) {
          var key = this.currentChat.type + '_' + this.currentChat.id;
          if (this.messageStore[key]) {
            this.messages = this.messageStore[key];
            var self = this;
            setTimeout(function () { self.scrollToBottom(true); }, 100);
          }
        }
        return;
      }
    },

    handleHistoryMessage: function (msgData) {
      this.handleHistoryBatch([msgData]);
    },

    handleHistoryBatch: function (batch) {
      try {
        if (!Array.isArray(batch) || batch.length === 0) return;

        var touched = {};
        var maxSeq = 0;
        for (var i = 0; i < batch.length; i++) {
          var msgData = batch[i];
          if (!msgData) continue;

          var chatType = msgData.chat_type;
          var chatId = String(msgData.chat_id);
          var senderId = String(msgData.sender_id);
          var senderName = msgData.sender_name || senderId;
          var time = msgData.time;
          var rawMsg = msgData.message;
          var textPreview = this.extractText(rawMsg);
          var isSelf = chatyIsSelfId(senderId, String(this.selfId));
          var msgId = msgData.message_id ? String(msgData.message_id) : null;

          var msgObj = {
            msgId: msgId,
            senderName: senderName, senderId: senderId,
            senderAvatar: normalizeChatyAvatarUrl(msgData.sender_avatar || msgData.avatar || (msgData.sender && msgData.sender.avatar)),
            senderDeviceType: (msgData.sender && msgData.sender.device_type) || '',
            text: msgData.recalled ? '消息已撤回' : textPreview,
            parts: null, raw: msgData.recalled ? '' : rawMsg, time: time, isSelf: isSelf,
            recalled: msgData.recalled === true
          };

          var msgArray = this.getMessagesArray(chatType, chatId);
          var exists = false;
          if (msgId && this.findMessageIndexById(msgArray, msgId) >= 0) exists = true;
          for (var j = msgArray.length - 1; !exists && j >= Math.max(0, msgArray.length - 200); j--) {
            var ex = msgArray[j];
            if (!msgId && ex.time === time && ex.senderId === senderId && ex.raw === rawMsg) { exists = true; break; }
          }
          if (exists) continue;

          // 自发历史回放：若本地还有 sending 副本（回执丢失），就地合并不追加
          if (isSelf && this.reconcileSendingSelfMessage(chatType, chatId, msgObj, 30)) {
            // 已合并进本地 sending 消息，条数不变
          } else {
            if (msgId) markProcessedMsgId(this.processedMsgIds, msgId);
            msgArray.push(msgObj);
          }
          var seq = parseInt(msgData.seq || msgData.message_id, 10);
          if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
          touched[chatType + '_' + chatId] = {
            chatType: chatType,
            chatId: chatId,
            senderName: senderName,
            textPreview: textPreview,
            time: time,
            isSelf: isSelf
          };
        }

        var currentChanged = false;
        for (var key in touched) {
          if (!touched.hasOwnProperty(key)) continue;
          var meta = touched[key];
          var chatMsgs = this.getMessagesArray(meta.chatType, meta.chatId);
          chatMsgs.sort(function(a, b) { return a.time - b.time; });
          this.saveChatMessagesToDB(meta.chatType, meta.chatId);
          var chatName = meta.chatType === 'group' ? this.findGroupName(meta.chatId) : (meta.senderName || this.findFriendName(meta.chatId) || meta.chatId);
          var lastMsg = chatMsgs.length > 0 ? chatMsgs[chatMsgs.length - 1] : null;
          this.touchChatSilent(
            meta.chatType,
            meta.chatId,
            chatName,
            lastMsg ? lastMsg.text : meta.textPreview,
            lastMsg ? lastMsg.time : meta.time,
            lastMsg ? lastMsg.isSelf : meta.isSelf
          );

          if (this.currentChat && String(this.currentChat.id) === String(meta.chatId) && this.currentChat.type === meta.chatType) {
            currentChanged = true;
          }
        }

        if (currentChanged && this.currentChat) {
          this.messages = this.getMessagesArray(this.currentChat.type, this.currentChat.id);
        }
        if (maxSeq > 0 && this.$qqDbase) updateChatyStoredLastSeq(this.$qqDbase, maxSeq);
      } catch (e) {}
    },

    touchChatSilent: function (type, id, name, lastMsg, lastTime, isSelf) {
      var sid = String(id);
      var isCur = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
      this.updateChatEntry(type, sid, {
        name: name,
        lastMsg: lastMsg,
        lastTime: lastTime,
        incrementUnread: !isSelf && !isCur,
        moveToTop: false
      });
    },

    handleEcho: function (data) {
      var echo = String(data.echo || '');
      var d = data.data;
      if (echo.indexOf('groupop_') === 0) {
        var gcb = this._groupOpCallbacks && this._groupOpCallbacks[echo];
        if (gcb) {
          delete this._groupOpCallbacks[echo];
          gcb(data);
        }
        return;
      }
      if (echo.indexOf('set_profile_') === 0) {
        var ok = data.status === undefined || data.status === 'ok' || data.status === 'success';
        if (data.retcode !== undefined && data.retcode !== 0) ok = false;
        if (!ok) {
          if (this.toast) this.toast('昵称修改失败');
        } else {
          var nextNick = (d && d.nickname) ? String(d.nickname) : String(this._pendingNickValue || '');
          if (nextNick) {
            this.selfNick = nextNick;
            this.saveSettings();
          }
          if (this.toast) this.toast('昵称已更新');
        }
        this._pendingNickEcho = '';
        this._pendingNickValue = '';
        return;
      }
      if (echo.indexOf('send_') === 0) {
        this.handleSendAck(data);
        return;
      }
      // 列表回包可能不带 data 字段（组列表直接在帧顶层），不能一票否决
      if (!d && echo !== 'e_friends' && echo !== 'e_groups') return;
      if (echo === 'e_login') {
        this.selfId = this.resolveChatySelfId(String(d.user_id || ''));
        this.selfNick = d.nickname || this.selfId;
        if (d && d.is_admin !== undefined) this.persistChatyAdminFlag(!!d.is_admin);
        this.saveSettings();
      } else if (echo === 'e_friends') {
        // 整帧解包（列表可能在 d / data 顶层 / 多包一层）；找到数组就接受，含空数组
        var friends = chatyFindListArray(data, ['friends', 'friend_list', 'list', 'data'], 3);
        if (friends) {
          this.friendList = friends;
          this.saveFriendListToDB(friends);
        }
      } else if (echo === 'e_groups') {
        var groups = chatyFindListArray(data, ['groups', 'group_list', 'list', 'data'], 3);
        if (groups) {
          this.groupList = groups;
          this.saveGroupListToDB(groups);
        }
      }
    },

    handleIncomingMsg: function (data) {
      var msgId = data.message_id;
      if (msgId !== undefined && msgId !== null) {
        var idKey = String(msgId);
        if (this.processedMsgIds[idKey]) return;
        markProcessedMsgId(this.processedMsgIds, idKey);
        if (this.$qqDbase) updateChatyStoredLastSeq(this.$qqDbase, idKey);
      }

      var isGroup = data.message_type === 'group';
      var chatType = isGroup ? 'group' : 'private';
      var senderId = String(data.user_id || '');
      var isSelf = chatyIsSelfId(senderId, String(this.selfId));
      // 私聊中发送者为自己时（其他设备发的消息），会话 ID 取对端 target_id
      var chatId = String(isGroup ? data.group_id : (isSelf && data.target_id !== undefined && data.target_id !== null ? data.target_id : data.user_id));
      // 兜底：私聊对端落到自己头上、而 target_id 是别人 ⇒ 必是自发回执被误判，归到 target 会话
      if (!isGroup && !isSelf && data.target_id !== undefined && data.target_id !== null
          && chatyIsSelfId(chatId, String(this.selfId)) && !chatyIsSelfId(String(data.target_id), String(this.selfId))) {
        isSelf = true;
        chatId = String(data.target_id);
      }
      // 屏蔽名单：丢弃其消息（群/私聊同规则）。msgId 去重与 last_seq 已在上方推进，
      // 重连不会重放；库中旧消息由 displayedMessages 过滤隐藏
      if (!isSelf && this.isBlockedUser(senderId)) return;
      var senderName = '';
      if (data.sender) senderName = data.sender.card || data.sender.nickname || String(data.sender.user_id || '');

      var rawMsg = data.message;
      var textPreview = this.extractText(rawMsg);
      var time = data.time || Math.floor(Date.now() / 1000);
      var chatName = isGroup ? this.findGroupName(chatId) : (senderName || this.findFriendName(chatId) || chatId);
      // 群管理事件（系统通知身份发的群消息）→ 居中灰字系统行，不进普通气泡
      var isGroupEvent = isGroup && senderId === CHATY_SYSTEM_NOTICE_ID;

      var msgObj = {
        msgId: msgId !== undefined && msgId !== null ? String(msgId) : null,
        senderName: senderName, senderId: senderId,
        senderAvatar: normalizeChatyAvatarUrl((data.sender && data.sender.avatar) || data.sender_avatar || data.avatar),
        senderDeviceType: (data.sender && data.sender.device_type) || '',
        text: textPreview, parts: null, raw: rawMsg, time: time, isSelf: false,
        isSystem: isGroupEvent, systemText: isGroupEvent ? textPreview : ''
      };
      if (isSelf) {
        msgObj.isSelf = true;
        if (this.reconcileSelfMessage(chatType, chatId, chatName, msgObj)) return;
      }

      var msgArray = this.getMessagesArray(chatType, chatId);
      
      var isDup = false;
      var idStr = msgId !== undefined && msgId !== null ? String(msgId) : null;
      if (idStr && this.findMessageIndexById(msgArray, idStr) >= 0) return;
      for (var i = msgArray.length - 1; i >= Math.max(0, msgArray.length - 50); i--) {
        var m = msgArray[i];
        if (!idStr && m.time === time && m.senderId === senderId && m.raw === rawMsg) { isDup = true; break; }
      }
      if (isDup) return;

      msgArray.push(msgObj);
      this.saveChatMessagesToDB(chatType, chatId);

      this.touchChat(chatType, chatId, chatName, textPreview, time, msgObj.isSelf);

      if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
        this.messages = msgArray;
        this.clearUnread(chatType, chatId);
        this.scrollToBottom(false);
      }
    },

    extractText: function (message) {
      if (typeof message === 'string') {
        if (message.indexOf('[CQ:') < 0 && !/\[chaty_meme:/i.test(message)) return limitChatyPreviewText(message);
        return limitChatyPreviewText(message
          .replace(/\[CHATY_MEME:[^\]]+\]/ig, '[表情包]')
          .replace(/\[CQ:image,[^\]]*\]/g, '[图片]')
          .replace(/\[CQ:face,[^\]]*\]/g, '[表情]')
          .replace(/\[CQ:at,qq=([^,\]]+)[^\]]*\]/g, function (_, qq) {
            return qq === 'all' ? '@全体成员' : ('@' + qq);
          })
          .replace(/\[CQ:reply,[^\]]*\]/g, '[回复]')
          .replace(/\[CQ:record,[^\]]*\]/g, '[语音]')
          .replace(/\[CQ:video,[^\]]*\]/g, '[视频]')
          .replace(/\[CQ:forward,[^\]]*\]/g, '[转发]')
          .replace(/\[CQ:json,[^\]]*\]/g, '[JSON]')
          .replace(/\[CQ:\w+,[^\]]*\]/g, '[消息]'));
      }
      if (Array.isArray(message)) {
        var parts = [];
        for (var i = 0; i < message.length; i++) {
          var seg = message[i];
          if (!seg) continue;
          var t = seg.type || '';
          var sd = seg.data || {};
          if (t === 'text') parts.push(sd.text || '');
          else if (t === 'image') parts.push('[图片]');
          else if (t === 'face') parts.push('[表情]');
          else if (t === 'at') parts.push((sd.qq === 'all') ? '@全体成员' : ('@' + (sd.qq || '')));
          else if (t === 'reply') parts.push('[回复]');
          else if (t === 'record') parts.push('[语音]');
          else if (t === 'video') parts.push('[视频]');
          else parts.push('[' + t + ']');
        }
        return limitChatyPreviewText(parts.join(''));
      }
      return limitChatyPreviewText(String(message || ''));
    },

    findGroupName: function (gid) {
      var s = String(gid);
      for (var i = 0; i < this.groupList.length; i++) {
        if (String(this.groupList[i].group_id) === s) return this.groupList[i].group_name || ('群' + s);
      }
      return '群' + s;
    },

    findFriendName: function (uid) {
      var s = String(uid);
      for (var i = 0; i < this.friendList.length; i++) {
        if (String(this.friendList[i].user_id) === s) return this.friendList[i].remark || this.friendList[i].nickname || s;
      }
      return '';
    },

    normalizeListPayload: function (payload, keys) {
      var found = chatyFindListArray(payload, keys, 3);
      return found ? found : [];
    },

    saveFriendListToDB: function (list) {
      if (!this.$qqDbase || !this.dbInitialized || !Array.isArray(list)) return;
      try { this.$qqDbase.write('chaty_bg_friends', list); } catch (e) {}
    },

    saveGroupListToDB: function (list) {
      if (!this.$qqDbase || !this.dbInitialized || !Array.isArray(list)) return;
      try { this.$qqDbase.write('chaty_bg_groups', list); } catch (e) {}
    },

    updateChatEntry: function (type, id, options) {
      var sid = String(id);
      var opts = options || {};
      var found = -1;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) { found = i; break; }
      }
      if (found < 0 && opts.createIfMissing === false) return null;

      var prev = found >= 0 ? (this.chatList[found] || {}) : {};
      var chat = {
        id: sid,
        name: prev.name || sid,
        type: type,
        lastMsg: prev.lastMsg || '',
        lastTime: prev.lastTime || 0,
        unread: prev.unread || 0
      };

      if (opts.name && opts.name !== sid) chat.name = opts.name;

      var nextTime = opts.lastTime || 0;
      var shouldRefreshPreview = false;
      if (opts.forcePreviewUpdate) {
        shouldRefreshPreview = true;
      } else if (!chat.lastTime) {
        shouldRefreshPreview = !!(opts.lastMsg || nextTime);
      } else if (nextTime && nextTime >= chat.lastTime) {
        shouldRefreshPreview = true;
      }

      if (shouldRefreshPreview) {
        if (opts.lastMsg !== undefined && opts.lastMsg !== null) chat.lastMsg = opts.lastMsg;
        if (nextTime) chat.lastTime = nextTime;
      }

      if (opts.incrementUnread) chat.unread = (chat.unread || 0) + 1;
      if (opts.resetUnread) chat.unread = 0;

      // 等价短路：内容与位置都没变就不 splice——splice 换新对象必触发整列表
      // 重渲染，clearUnread/touchChat 的无变化更新在此被吸收
      if (found >= 0 && !(opts.moveToTop && found > 0)
        && (prev.name || '') === (chat.name || '')
        && (prev.lastMsg || '') === (chat.lastMsg || '')
        && (prev.lastTime || 0) === (chat.lastTime || 0)
        && (prev.unread || 0) === (chat.unread || 0)) {
        return prev;
      }

      if (found >= 0) {
        if (opts.moveToTop && found > 0) {
          this.chatList.splice(found, 1);
          this.chatList.unshift(chat);
        } else {
          this.chatList.splice(found, 1, chat);
        }
      } else if (opts.moveToTop) {
        this.chatList.unshift(chat);
      } else {
        this.chatList.push(chat);
      }

      return chat;
    },

    isChatySystemNotice: function (id) {
      return chatyIsSystemNoticeId(id);
    },

    chatySelfIsAdmin: function () {
      try {
        var cfg = {};
        if (this.$chatyBgDbase) cfg = readChatyConfig(this.$chatyBgDbase) || {};
        if (!cfg.isAdmin && this.$qqDbase) cfg = readChatyConfig(this.$qqDbase) || {};
        if (cfg.isAdmin) return true;
      } catch (e) {}
      return CHATY_ADMIN_IDS.indexOf(String(this.selfId || '').trim()) >= 0;
    },

    // 服务端 is_admin（sugar_power==1 判定）落盘；只写变化值，防每次回包 BSON 抖动。
    // 旧字段缺失（旧服务端）不写，保留 CHATY_ADMIN_IDS 兜底结果。
    persistChatyAdminFlag: function (isAdmin) {
      try {
        var dbase = this.$chatyBgDbase || this.$qqDbase;
        if (!dbase) return;
        var next = !!isAdmin;
        var cur = readChatyConfig(dbase) || {};
        if (!!cur.isAdmin === next) return;
        writeChatyConfig(dbase, { isAdmin: next });
      } catch (e) {}
    },

    touchChat: function (type, id, name, lastMsg, lastTime, isSelf) {
      var sid = String(id);
      var isCurrentChat = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
      this.updateChatEntry(type, sid, {
        name: name,
        lastMsg: lastMsg,
        lastTime: lastTime,
        incrementUnread: !isCurrentChat && !isSelf,
        moveToTop: true,
        forcePreviewUpdate: true
      });
      this.scheduleChatListSave();
    },

    clearUnread: function (type, id) {
      var sid = String(id);
      this.updateChatEntry(type, sid, { resetUnread: true, createIfMissing: false });
      // 别在这里同步 saveChatListToDB：点一次会话就整表 BSON 序列化落盘，
      // 是"点会话卡一下"的来源之一。updateChatEntry 与本行都走 1s 防抖，
      // 页面销毁时 flushChatListSave 兜底，不丢数据。
      this.scheduleChatListSave();
      this._notifyBgEngine('chat_seen', {
        chatType: type,
        chatId: sid
      });
    },

    selectChat: function (chat) {
      var sid = String(chat.id);
      var type = chat.type;
      this.selectedMsg = null;
      this.pendingImages = [];
      this.currentChat = { id: sid, name: chat.name, type: type };
      this.displayCount = 50;
      this.clearUnread(type, sid);
      this.messages = this.getMessagesArray(type, sid);
      var self = this;
      setTimeout(function () { self.scrollToBottom(true); }, 100);
    },

    openGroup: function (g) {
      var id = String(g.group_id);
      var name = g.group_name || ('群' + id);
      this.ensureChatAndOpen('group', id, name);
    },

    openFriend: function (f) {
      var id = String(f.user_id);
      var name = f.remark || f.nickname || id;
      this.ensureChatAndOpen('private', id, name);
    },

    ensureChatAndOpen: function (type, id, name) {
      var sid = String(id);
      var found = null;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) { found = this.chatList[i]; break; }
      }
      if (!found) {
        found = { id: sid, name: name, type: type, lastMsg: '', lastTime: 0, unread: 0 };
        this.chatList.unshift(found);
        this.saveChatListToDB();
      }
      this.activeTab = 'chats';
      this.selectChat(found);
    },

    doSend: function (text) {
      if (!this.currentChat || !text) return;
      if (!this.wsConnected) return;
      
      var type = this.currentChat.type;
      var id = this.currentChat.id;
      var numId = parseInt(id, 10) || 0;
      var echo = 'send_' + (++this.echoCounter);
      var localId = this.nextLocalMessageId();
      var payload = {};
      if (type === 'group') {
        payload = { action: 'send_group_msg', params: { group_id: numId, message: text }, echo: echo, client_msg_id: localId };
      } else {
        payload = { action: 'send_private_msg', params: { user_id: id, message: text }, echo: echo, client_msg_id: localId };
      }
      this.wsSend(payload);

      var time = Math.floor(Date.now() / 1000);
      var textPreview = this.extractText(text);

      var msgObj = {
        msgId: null,
        localId: localId,
        senderName: this.selfNick || this.selfId || 'Me',
        senderId: String(this.selfId),
        text: textPreview, parts: null, raw: text, time: time, isSelf: true,
        sendStatus: 'sending'
      };

      var msgArray = this.getMessagesArray(type, id);
      msgArray.push(msgObj);
      this.pendingOutgoingByEcho[echo] = {
        chatType: type,
        chatId: String(id),
        chatName: this.currentChat.name || String(id),
        localId: localId,
        // raw/text/time 给 handleSendAck 的兜底认领用（localId 失配时退回相似匹配）
        raw: text,
        text: textPreview,
        time: time
      };
      this.saveChatMessagesToDB(type, id);
      this.messages = msgArray;
      this.touchChat(type, id, this.currentChat.name, textPreview, time, true);
      this.clearUnread(type, id);
      this.selectedMsg = null;
      this.scrollToBottom(true);
    },

    scrollToBottom: function (force) {
      var self = this;
      if (!self.currentChat || !self.messages || self.messages.length === 0) return;
      if (force === true) {
        if (self._sbThrottleTimer) { clearTimeout(self._sbThrottleTimer); self._sbThrottleTimer = null; }
        self._sbPending = false;
        self._scrollToBottomRun(true);
        return;
      }
      // 自动跟滚节流：消息风暴时每条消息都两连 getComponentRect + scrollToElement
      // 把原生调用堆起来卡 UI，合并为 250ms 一次尾随触发（强制滚动不受限）
      self._sbPending = true;
      if (self._sbThrottleTimer) return;
      self._sbThrottleTimer = setTimeout(function () {
        self._sbThrottleTimer = null;
        if (!self._sbPending) return;
        self._sbPending = false;
        if (!self.currentChat || !self.messages || self.messages.length === 0) return;
        self._scrollToBottomRun(false);
      }, 250);
    },

    _scrollToBottomRun: function (force) {
      var self = this;
      var run = function () {
        try {
          var anchor = self.$refs.msgBottomAnchor;
          if (!anchor) return;
          
          if (force === true) {
            self.$page.$dom.scrollToElement(anchor, { offset: 0 });
            return;
          }
          
          if (self.$page && self.$page.$dom && self.$page.$dom.getComponentRect) {
            var scrollerRef = self.$refs.msgScroller;
            self.$page.$dom.getComponentRect(scrollerRef, function(scrollRect) {
              if (!scrollRect || !scrollRect.size) {
                self.$page.$dom.scrollToElement(anchor, { offset: 0 });
                return;
              }
              self.$page.$dom.getComponentRect(anchor, function(anchorRect) {
                if (!anchorRect || !anchorRect.size) {
                  self.$page.$dom.scrollToElement(anchor, { offset: 0 });
                  return;
                }
                var dist = anchorRect.size.top - scrollRect.size.bottom;
                if (dist > 150) {
                  // User scrolled up, do not auto scroll
                } else {
                  self.$page.$dom.scrollToElement(anchor, { offset: 0 });
                }
              });
            });
          } else {
            self.$page.$dom.scrollToElement(anchor, { offset: 0 });
          }
        } catch (e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function () { setTimeout(run, 50); });
      } else {
        setTimeout(run, 50);
      }
    },

    fmtTime: function (ts) {
      if (!ts) return '';
      var d = new Date(ts * 1000);
      var h = d.getHours();
      var m = d.getMinutes();
      return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    },

    isImageUrl: function(u) {
      if (!u || typeof u !== 'string') return false;
      return /^https?:\/\/.+\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(u);
    },

    parseMessageParts: function(message) {
      if (Array.isArray(message)) {
        var arr = [];
        for (var i = 0; i < message.length; i++) {
          var seg = message[i];
          if (!seg) continue;
          var t = seg.type || '';
          var sd = seg.data || {};
          if (t === 'text') {
            var ts = String(sd.text || '');
            if (!ts) continue;
            var ps = this.parseTextParts(ts);
            for (var j = 0; j < ps.length; j++) arr.push(ps[j]);
          } else if (t === 'image') {
            var u = sd.url || sd.file || '';
            if (u) {
              if (u.indexOf('base64://') === 0) {
                u = 'data:image/jpeg;base64,' + u.slice(9);
              }
              arr.push({ type: 'image', src: u });
            } else arr.push({ type: 'text', text: '[图片]' });
          } else if (t === 'at') {
            arr.push({
              type: 'at',
              qq: String(sd.qq || ''),
              name: sd.name || sd.text || sd.card || sd.nickname || sd.display || ''
            });
          } else if (t === 'reply') {
            arr.push({ type: 'reply', id: String(sd.id || ''), text: sd.text || '' });
          } else {
            var label = (t === 'face') ? '[表情]' : (t === 'record') ? '[语音]' : (t === 'video') ? '[视频]' : '[' + t + ']';
            arr.push({ type: 'text', text: label });
          }
        }
        return arr;
      }
      var s = String(message || '');
      return this.parseTextParts(s);
    },

    parseTextParts: function(s) {
      if (!s) return [];
      if (!hasChatyRichTextMarkers(s)) return [{ type: 'text', text: s }];
      var parts = [];
      var reCQ = /\[CHATY_MEME:([a-z0-9_-]+)\]|\[CQ:(image|at|reply),([^\]]+)\]/ig;
      var last = 0;
      var m;
      while ((m = reCQ.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) {
          var mid = s.slice(last, idx);
          var p2 = this.splitUrls(mid);
          for (var k = 0; k < p2.length; k++) parts.push(p2[k]);
        }
        
        if (m[1]) {
          var meme = getChatyMemePartById(m[1]);
          if (meme) parts.push(meme);
          else parts.push({ type: 'text', text: m[0] });
          last = idx + m[0].length;
          continue;
        }

        var type = m[2];
        var paramsStr = m[3];
        var params = {};
        paramsStr.split(',').forEach(function(kv) {
          var arr = kv.split('=');
          if(arr.length >= 2) params[arr[0]] = arr.slice(1).join('=');
        });

        if (type === 'image') {
          var u = (params.url || params.file || '').replace(/&/g, '&');
          if (u.indexOf('base64://') === 0) {
            u = 'data:image/jpeg;base64,' + u.slice(9);
          }
          parts.push({ type: 'image', src: u });
        } else if (type === 'at') {
          parts.push({
            type: 'at',
            qq: params.qq || '',
            name: params.name || params.text || params.card || params.nickname || params.display || ''
          });
        } else if (type === 'reply') {
          parts.push({ type: 'reply', id: params.id || '', text: params.text || '' });
        }
        
        last = idx + m[0].length;
      }
      if (last < s.length) {
        var tail = s.slice(last);
        var p3 = this.splitUrls(tail);
        for (var t = 0; t < p3.length; t++) parts.push(p3[t]);
      }
      return parts;
    },

    splitUrls: function(s) {
      var parts = [];
      var re = /https?:\/\/[^\s]+/g;
      var last = 0;
      var m;
      while ((m = re.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) parts.push({ type: 'text', text: s.slice(last, idx) });
        var url = m[0];
        if (this.isImageUrl(url)) parts.push({ type: 'image', src: url });
        else parts.push({ type: 'text', text: url });
        last = idx + url.length;
      }
      if (last < s.length) parts.push({ type: 'text', text: s.slice(last) });
      return parts;
    },

    getMsgParts: function(m) {
      if (m && m.recalled) return [{ type: 'text', text: '消息已撤回' }];
      if (m && Array.isArray(m.parts)) return m.parts;
      if (m && m.raw !== undefined && m.raw !== null) {
        var parsed = this.parseMessageParts(m.raw);
        m.parts = parsed;
        return parsed;
      }
      return this.parseMessageParts(m ? m.text : '');
    },

    isOnlyImage: function(m) {
      var parts = this.getMsgParts(m);
      if (!parts || parts.length !== 1) return false;
      return parts[0].type === 'image' || parts[0].type === 'meme';
    }
  }
};

// ============================================================================
// 2. 后台引擎 Mixin (给 desktop.vue 使用)
// ============================================================================
export const chatyBgMixin = {
  data: function () {
    return {
      chatyBgEnabled: false,
      chatyBgConnected: false,
      chatyBgNick: '',
      chatyBgUnread: 0,
      chatyDesktopNoticeEnabled: true,
      chatyPopupNoticeEnabled: true,
      chatyPopupVisible: false,
      chatyPopupTitle: '',
      chatyPopupDesc: '',
      chatyPopupMeta: null,

      _chatyFgActive: false,
      _chatyBgConnecting: false,
      _chatyBgLastConnectTime: 0,
      _chatyBgConnectedAt: 0,
      _chatyBgManualStop: false,
      // ★ 常驻引擎持有者(desktop)设为 true：销毁时不停引擎，避免重进时
      //   原生 Start() 里 engineThread.join() 等永不退出的旧线程 -> 系统死机
      keepChatyEngineAlive: false,
      _chatyPendingNickEcho: '',
      _chatyPendingNickValue: '',
      _chatyPendingWsSends: [],
      _chatyBgAuthed: false,
      _chatyBgPendingEchoWaiters: {},
      _chatyBgSendChain: null,
      _chatyBgResolveIdentityPending: false,
      _chatyBgReplayUnreadMode: false,
      _chatyBgLastInboundAt: 0,
      _chatyBgFriendsCache: [],
      _chatyBgGroupsCache: [],
      _chatyBgOnlineStatusTimer: null,
      _chatyBgPendingOnlineStatus: null,
      _chatyBgLastOnlineStatusAt: 0,
      _chatyBridgeInitTimer: null,
      _chatyBridgeInitAttempts: 0
    };
  },
  beforeDestroy: function () {
    if (this._chatyBridgeInitTimer) clearTimeout(this._chatyBridgeInitTimer);
    this._chatyBridgeInitTimer = null;
    // ★ 常驻持有者不在此停引擎（停=置原生 enabled=false 但线程仍活着，
    //   重进 Start 会 join 死锁）；临时接管者(chaty.vue)才停
    if (!this.keepChatyEngineAlive) {
      this.stopChatyBackground();
    }
    if (this._chatyActivityTimer) {
      clearInterval(this._chatyActivityTimer);
      this._chatyActivityTimer = null;
    }
    if (typeof $falcon !== 'undefined' && this._chatyBgCmdHandler) {
      try { $falcon.off('chaty_bg_command', this._chatyBgCmdHandler); } catch(e) {}
      this._chatyBgCmdHandler = null;
    }
  },
  methods: {
    appendChatyStartupLog: function (stage, fields) {
      if (!this.$chatyBgDbase || typeof this.$chatyBgDbase.appendLog !== 'function') return;
      var safe = { stage: String(stage || 'unknown').slice(0, 48) };
      fields = fields || {};
      ['native', 'started', 'connected', 'authed'].forEach(function (key) {
        if (typeof fields[key] === 'boolean') safe[key] = fields[key];
      });
      if (typeof fields.readyState === 'number' && isFinite(fields.readyState)) safe.readyState = fields.readyState;
      if (typeof fields.retcode === 'number' && isFinite(fields.retcode)) safe.retcode = fields.retcode;
      try { this.$chatyBgDbase.appendLog('chaty_startup', JSON.stringify(safe)); } catch (e) {}
    },
    _sendChatyBgPacket: function (payload) {
      // chaty 只允许走原生引擎：加密/排队/发送全由 native 完成，无 JS 传输层
      if (!this.$chatyBgChaty) throw new Error('native chaty engine not ready');
      return this.$chatyBgChaty.send(payload);
    },

    _sendChatyBgRequest: function (payload, timeoutMs) {
      var waitMs = typeof timeoutMs === 'number' && timeoutMs > 0 ? timeoutMs : 15000;
      // 原生引擎自动生成 echo、跟踪响应、超时/断连兜底，直接返回 Promise
      if (!this.$chatyBgChaty) return Promise.reject(new Error('native chaty engine not ready'));
      return this.$chatyBgChaty.request(
        payload && typeof payload === 'object' ? payload : {},
        waitMs
      );
    },

    // ---------- 原生引擎事件入口：页面只负责展示分发 ----------
    _handleChatyNativeEvents: function (events) {
      if (!events || !events.length) return;
      for (var i = 0; i < events.length; i++) {
        var ev = events[i] || {};
        var data = ev.data;
        try {
          if (ev.type === 'state') {
            this._handleChatyNativeState(data);
          } else if (ev.type === 'login') {
            this._handleChatyNativeLogin(data);
          } else if (ev.type === 'message') {
            this.handleChatyBgMessage(data);
          } else if (ev.type === 'notice') {
            var noticeType = data ? String(data.notice_type || '') : '';
            if (noticeType === 'online_status') this.handleChatyBgOnlineStatus(data);
            else if (noticeType === 'message_recall') this.handleChatyBgRecall(data);
            // ★ 与 JS WebSocket 路径对齐：群列表变更通知也要处理（原生引擎路径此前被丢弃，
            //   表现为别的设备建群/加群后本机群列表永不更新）
            else if (noticeType === 'group_list_update') this.handleChatyBgGroupListUpdate(data);
          } else if (ev.type === 'relay') {
            this.handleChatyBgRelay(data);
          } else if (ev.type === 'echo') {
            this.handleChatyBgEcho(data);
          }
        } catch (e) {}
      }
    },

    _handleChatyNativeState: function (st) {
      if (!st || typeof st !== 'object') return;
      this._chatyBgConnecting = !!st.connecting;
      this._chatyBgAuthed = !!st.authed;
      var usable = !!st.connected && !!st.authed;
      if (usable && !this.chatyBgConnected) {
        // 鉴权完成（原生引擎已完成心跳/初始同步调度）
        this._chatyBgConnecting = false;
        this._chatyBgLastConnectTime = Date.now();
        this._chatyBgConnectedAt = Date.now();
        this._chatyBgLastInboundAt = Date.now();
        this.chatyBgConnected = true;
        this.syncChatyBgState();
        this._chatyPushStateToFg();
        this._flushChatyBgPendingSends();
        this._pushChatyActivityStatus();
        // ★ 群列表兑底：连接建立后同时走 request 通道拉一份（诊断 echo 事件桥是否断链）
        this._chatyFetchGroupsViaRequest();
        // ★ 管理员身份：连接即拉（系统通知发送权限的真源在服务端 sugar_power）
        this._chatyFetchAdminViaRequest();
      } else if (!usable && this.chatyBgConnected) {
        // 原生引擎自行调度重连，JS 只同步 UI 状态
        this._chatyBgConnectedAt = 0;
        this.chatyBgConnected = false;
        this._chatyBgAuthed = false;
        this.syncChatyBgState();
        this._chatyPushStateToFg();
      }
    },

    // ---------- 原生引擎群列表兑底拉取（走 request/Promise 通道，绕开 echo 事件桥） ----------
    // 背景：e_groups 回包走 PushJsEvent("echo") 事件桥，真机上疑似断链（群列表永远停在旧缓存）；
    // request 通道由 C++ pendingReqs 直接兑现 Promise，是独立回包路径。两条通道都拉，谁通走谁。
    _chatyFetchGroupsViaRequest: function () {
      if (!this.$chatyBgChaty || typeof this.$chatyBgChaty.request !== 'function') return;
      if (!this.chatyBgConnected) return;
      var self = this;
      var packet = { action: 'get_group_list', echo: 'e_groups_rq' + Date.now() };
      this._sendChatyBgRequest(packet, 12000).then(function (data) {
        try {
          var ok = !data || data.status === undefined || data.status === 'ok' || data.status === 'success';
          if (data && data.retcode !== undefined && data.retcode !== 0) ok = false;
          if (!ok) { self.appendChatyStartupLog('groups_rq_reject'); return; }
          // ★ 关键修复：旧逻辑只解析 data.data 一层，回包形状不合（组列表在顶层 / 多包一层 /
          //   原生 Promise 直接回数据本身）就静默丢弃 —— 服务端明明回了，列表却永远停在旧缓存。
          //   现在多层解包；只要确认找到了数组就接受，哪怕是空数组（服务端真没群就该清掉旧缓存）。
          var groups = chatyFindListArray(data, ['groups', 'group_list', 'list', 'data'], 3);
          if (!groups) {
            var ks = '';
            try { ks = Object.keys(data || {}).join(','); } catch (e3) {}
            self.appendChatyStartupLog('groups_rq_shape:' + String(ks).slice(0, 30));
            return;
          }
          self.appendChatyStartupLog('groups_rq_ok_n' + groups.length);
          self._chatyBgGroupsCache = groups;
          if (self.$chatyBgDbase) { try { self.$chatyBgDbase.write('chaty_bg_groups', groups); } catch (e) {} }
          self._chatyPushListToFg('group_list', groups);
        } catch (e) {}
      }).catch(function () {
        self.appendChatyStartupLog('groups_rq_timeout');
      });
    },

    // ---------- 管理员身份拉取（原生引擎 login 事件只透传 selfId/nickname，is_admin 走 request 通道自取） ----------
    _chatyFetchAdminViaRequest: function () {
      if (!this.$chatyBgChaty || typeof this.$chatyBgChaty.request !== 'function') return;
      if (!this.chatyBgConnected) return;
      var self = this;
      var packet = { action: 'get_login_info', echo: 'e_admin_rq' + Date.now() };
      this._sendChatyBgRequest(packet, 12000).then(function (data) {
        try {
          var ok = !data || data.status === undefined || data.status === 'ok' || data.status === 'success';
          if (data && data.retcode !== undefined && data.retcode !== 0) ok = false;
          if (!ok) { self.appendChatyStartupLog('admin_rq_reject'); return; }
          var d = (data && data.data && typeof data.data === 'object') ? data.data : data;
          if (!d || d.is_admin === undefined) {
            var ks = '';
            try { ks = Object.keys(data || {}).join(','); } catch (e3) {}
            self.appendChatyStartupLog('admin_rq_shape:' + String(ks).slice(0, 30));
            return;
          }
          self.persistChatyAdminFlag(!!d.is_admin);
          self.appendChatyStartupLog('admin_rq_ok_' + (!!d.is_admin ? '1' : '0'));
        } catch (e) {}
      }).catch(function () {
        self.appendChatyStartupLog('admin_rq_timeout');
      });
    },

    _handleChatyNativeLogin: function (data) {
      if (!data || !this.$chatyBgDbase) return;
      try {
        var loginUserId = this.resolveChatySelfId(String(data.selfId || data.user_id || ''));
        var config = writeChatyConfig(this.$chatyBgDbase, {
          selfId: loginUserId,
          selfNick: data.nickname || ''
        });
        this.chatyBgNick = config.selfNick || '';
      } catch (e) {}
      this.syncChatyBgState();
      this._chatyPushStateToFg();
    },

    // ---------- 活动状态上报（原生引擎随心跳发送） ----------
    _pushChatyActivityStatus: function () {
      if (!this.$chatyBgChaty || typeof this.$chatyBgChaty.updateActivityStatus !== 'function') return;
      var status = String(readChatyRuntimeStatus(this) || '');
      if (status === (this._chatyLastActivityPushed || null)) return;
      this._chatyLastActivityPushed = status;
      try {
        this.$chatyBgChaty.updateActivityStatus(status);
        // 状态变化时立即触发一次心跳，让服务端尽快看到
        if (typeof this.$chatyBgChaty.sendHeartbeatNow === 'function' && this.chatyBgConnected) {
          this.$chatyBgChaty.sendHeartbeatNow();
        }
      } catch (e) {}
    },

    _startChatyActivityTimer: function () {
      if (this._chatyActivityTimer) {
        clearInterval(this._chatyActivityTimer);
        this._chatyActivityTimer = null;
      }
      var self = this;
      // 与心跳同频刷新活动状态（听歌/摸鱼等 label 变化自动带上报）
      this._chatyActivityTimer = setInterval(function () {
        if (!self.chatyBgEnabled) return;
        self._pushChatyActivityStatus();
      }, CHATY_HEARTBEAT_INTERVAL);
    },

    _enqueueChatyBgWsSend: function (payload) {
      var self = this;
      var chain = this._chatyBgSendChain || Promise.resolve();
      this._chatyBgSendChain = chain.then(function () {
        return self._processChatyBgWsSend(payload);
      }).catch(function () {
        return null;
      });
      return this._chatyBgSendChain;
    },

    _processChatyBgWsSend: async function (payload) {
      if (!payload || typeof payload !== 'object') return null;
      var nextPayload = payload;
      try {
        nextPayload = await this._prepareChatyBgOutgoingPayload(payload);
      } catch (e) {
        this._chatyPushSendAckToFg({
          echo: payload.echo || '',
          status: 'failed',
          retcode: 1,
          message: e && e.message ? e.message : String(e || 'send failed'),
          wording: e && e.message ? e.message : String(e || 'send failed')
        });
        return null;
      }
      if (this.$chatyBgChaty) {
        // 原生引擎：未鉴权自动缓存、鉴权后自动加密发送；引擎未启动才回退 JS 队列
        var sent = false;
        try { sent = this.$chatyBgChaty.send(nextPayload) !== false; } catch (e) { sent = false; }
        if (!sent) this._queueChatyBgSend(nextPayload);
        return nextPayload;
      }
      // 引擎不可用（旧固件无模块/start 失败）：缓存等引擎恢复，禁止 JS 传输兜底
      this._queueChatyBgSend(nextPayload);
      return null;
    },

    _prepareChatyBgOutgoingPayload: async function (payload) {
      if (!payload || typeof payload !== 'object') return payload;
      var nextPayload = JSON.parse(JSON.stringify(payload));
      var params = nextPayload.params && typeof nextPayload.params === 'object' ? nextPayload.params : null;
      if (!params || typeof params.message !== 'string') return nextPayload;
      if (nextPayload.action !== 'send_private_msg' && nextPayload.action !== 'send_group_msg' && nextPayload.action !== 'send_msg') {
        return nextPayload;
      }
      params.message = await this._replaceChatyLocalImagesInMessage(params.message);
      nextPayload.params = params;
      return nextPayload;
    },

    _replaceChatyLocalImagesInMessage: async function (messageText) {
      var text = String(messageText || '');
      if (text.indexOf('[CQ:image,') < 0) return text;
      var re = /\[CQ:image,([^\]]+)\]/g;
      var last = 0;
      var out = '';
      var match = null;
      while ((match = re.exec(text)) !== null) {
        out += text.slice(last, match.index);
        var params = parseChatyCqParams(match[1]);
        var src = params.file || params.url || '';
        if (isLocalImageSource(src)) {
          var finalUrl = await this._uploadChatyLocalImage(src);
          params.file = finalUrl;
          params.url = finalUrl;
        }
        out += buildChatyCqSegment('image', params);
        last = match.index + match[0].length;
      }
      out += text.slice(last);
      return out;
    },

    _shellExecText: function (command) {
      var shell = this.$chatyBgShell || this.Shell || null;
      if (!shell || typeof shell.exec !== 'function') throw new Error('shell unavailable');
      var result = shell.exec(command);
      if (result && typeof result.output === 'string') return String(result.output || '');
      return typeof result === 'string' ? result : '';
    },

    _readChatyFileSizeBytesAsync: async function (path) {
      var shell = this.$chatyBgShell || this.Shell || null;
      if (shell && typeof shell.getFileSizeAsync === 'function') {
        try {
          var size = await shell.getFileSizeAsync(path);
          if (size > 0) return size;
        } catch(e) {}
      }
      return this._readChatyFileSizeBytes(path);
    },

    _readChatyFileSizeBytes: function (path) {
      var cmd = 'sh -c "wc -c < ' + quoteShellPath(path) + ' 2>/dev/null || stat -c%s ' + quoteShellPath(path) + ' 2>/dev/null"';
      var output = this._shellExecText(cmd);
      var m = String(output || '').match(/(\d{1,12})/);
      if (!m) throw new Error('cannot read file size');
      var size = parseInt(m[1], 10);
      if (isNaN(size) || size <= 0) throw new Error('empty file');
      return size;
    },

    _readChatyFileChunkBase64Async: async function (path, chunkIndex, chunkBytes) {
      var bs = parseInt(chunkBytes, 10);
      if (isNaN(bs) || bs <= 0) bs = 32768;
      var skip = parseInt(chunkIndex, 10);
      if (isNaN(skip) || skip < 0) skip = 0;
      
      var shell = this.$chatyBgShell || this.Shell || null;
      if (shell && typeof shell.readFileChunkBase64Async === 'function') {
        try {
          var b64 = await shell.readFileChunkBase64Async(path, skip * bs, bs);
          if (b64) return b64;
        } catch(e) {}
      }
      return this._readChatyFileChunkBase64(path, chunkIndex, chunkBytes);
    },

    _readChatyFileChunkBase64: function (path, chunkIndex, chunkBytes) {
      var bs = parseInt(chunkBytes, 10);
      if (isNaN(bs) || bs <= 0) bs = 32768;
      var skip = parseInt(chunkIndex, 10);
      if (isNaN(skip) || skip < 0) skip = 0;
      var cmd = 'sh -c "dd if=' + quoteShellPath(path) + ' bs=' + bs + ' skip=' + skip + ' count=1 2>/dev/null | (base64 2>/dev/null || toybox base64 2>/dev/null) | tr -d \'\\r\\n\'"';
      return String(this._shellExecText(cmd) || '').replace(/\s+/g, '');
    },

    _assertChatyBgRequestOk: function (resp, fallbackMessage) {
      var ok = !!resp && (resp.status === undefined || resp.status === 'ok' || resp.status === 'success');
      if (resp && resp.retcode !== undefined && resp.retcode !== 0) ok = false;
      if (ok) return resp;
      var msg = '';
      if (resp) msg = resp.wording || resp.message || '';
      if (!msg) msg = fallbackMessage || 'request failed';
      throw new Error(String(msg));
    },

    _uploadChatyLocalImage: async function (source) {
      var path = String(source || '').replace(/^file:\/\//, '');
      if (!path) throw new Error('missing local image path');
      var totalSize = await this._readChatyFileSizeBytesAsync(path);
      if (totalSize > 12 * 1024 * 1024) throw new Error('image too large');
      var uploadId = 'u_' + Date.now() + '_' + Math.floor(Math.random() * 100000);
      var mime = guessChatyMimeByPath(path);
      var fileName = path.split('/').pop().split('\\').pop() || ('image_' + Date.now() + '.jpg');
      var chunkBytes = 32768;
      var totalChunks = Math.ceil(totalSize / chunkBytes);
      var beginResp = this._assertChatyBgRequestOk(await this._sendChatyBgRequest({
        action: 'upload_begin',
        echo: 'bg_upload_begin_' + uploadId,
        params: {
          upload_id: uploadId,
          file_name: fileName,
          mime: mime,
          total_size: totalSize
        }
      }, 15000), 'upload begin failed');
      var beginData = beginResp && beginResp.data ? beginResp.data : {};
      var chunkLimit = parseInt(beginData.chunk_limit, 10);
      if (!isNaN(chunkLimit) && chunkLimit > 1024) {
        chunkBytes = Math.min(chunkLimit, 32768);
        totalChunks = Math.ceil(totalSize / chunkBytes);
      }
      for (var i = 0; i < totalChunks; i++) {
        var base64Chunk = await this._readChatyFileChunkBase64Async(path, i, chunkBytes);
        if (!base64Chunk) {
          throw new Error('failed to read image chunk');
        }
        this._assertChatyBgRequestOk(await this._sendChatyBgRequest({
          action: 'upload_chunk',
          echo: 'bg_upload_chunk_' + uploadId + '_' + i,
          params: {
            upload_id: uploadId,
            index: i,
            total_chunks: totalChunks,
            data: base64Chunk
          }
        }, 15000), 'upload chunk failed');
      }
      var commitResp = this._assertChatyBgRequestOk(await this._sendChatyBgRequest({
        action: 'upload_commit',
        echo: 'bg_upload_commit_' + uploadId,
        params: {
          upload_id: uploadId
        }
      }, 20000), 'upload commit failed');
      var respData = commitResp && commitResp.data ? commitResp.data : {};
      if (!respData.url) throw new Error('upload url missing');
      return String(respData.url);
    },

    _pushChatyBgHistoryStatus: function (type, data) {
      this._chatyPushListToFg(type, data || {});
    },

    _computeChatyUnreadFromList: function (chatList) {
      var list = Array.isArray(chatList) ? chatList : [];
      var unread = 0;
      for (var i = 0; i < list.length; i++) {
        unread += parseInt((list[i] && list[i].unread) || 0, 10) || 0;
      }
      return unread;
    },

    _loadChatyBgChatList: function () {
      if (!this.$chatyBgDbase) return [];
      try {
        var chatList = this.$chatyBgDbase.read('chaty_chat_list') || [];
        return Array.isArray(chatList) ? chatList : [];
      } catch (e) {
        return [];
      }
    },

    _writeChatyBgChatList: function (chatList) {
      if (!this.$chatyBgDbase) return;
      try { this.$chatyBgDbase.write('chaty_chat_list', chatList); } catch (e) {}
    },

    _updateChatyBgUnreadState: function (chatList) {
      this.chatyBgUnread = this._computeChatyUnreadFromList(chatList);
      this.syncChatyBgState();
    },

    _pushChatyBgChatListToFg: function (chatList) {
      this._chatyPushListToFg('chat_list_update', Array.isArray(chatList) ? chatList : []);
    },

    markChatyChatSeen: function (chatType, chatId) {
      if (!this.$chatyBgDbase) return;
      var sid = String(chatId || '');
      if (!sid) return;
      var chatList = this._loadChatyBgChatList();
      var changed = false;
      for (var i = 0; i < chatList.length; i++) {
        var item = chatList[i];
        if (!item) continue;
        if (String(item.id) === sid && item.type === chatType) {
          if ((item.unread || 0) !== 0) {
            item.unread = 0;
            changed = true;
          }
          break;
        }
      }
      if (!changed) {
        this._updateChatyBgUnreadState(chatList);
        return;
      }
      this._writeChatyBgChatList(chatList);
      this._updateChatyBgUnreadState(chatList);
      this._pushChatyBgChatListToFg(chatList);
    },

    _applyChatyBgHistoryBatch: function (batch) {
      if (!this.$chatyBgDbase || !Array.isArray(batch) || batch.length === 0) return;
      var touched = {};
      var maxSeq = 0;
      var markUnread = !!this._chatyBgReplayUnreadMode;
      for (var i = 0; i < batch.length; i++) {
        var item = batch[i];
        if (!item) continue;
        var chatType = item.chat_type;
        var chatId = String(item.chat_id || '');
        if (!chatType || !chatId) continue;
        var msgId = item.message_id !== undefined && item.message_id !== null ? String(item.message_id) : null;
        var msgKey = buildChatyMessageStoreKey(chatType, chatId);
        var entry = touched[msgKey];
        if (!entry) {
          entry = {
            window: loadChatyMessageWindow(this.$chatyBgDbase, chatType, chatId, CHATY_MESSAGE_WINDOW_SHARDS),
            messages: []
          };
          entry.messages = entry.window.messages || [];
          touched[msgKey] = entry;
        }
        var msgs = entry.messages;
        var textPreview = this.chatyExtractText(item.message);
        var senderId = String(item.sender_id || '');
        var time = item.time || Math.floor(Date.now() / 1000);
        var exists = false;
        for (var j = msgs.length - 1; j >= Math.max(0, msgs.length - 200); j--) {
          var old = msgs[j];
          if (msgId && String(old.msgId || '') === msgId) { exists = true; break; }
          if (!msgId && old.time === time && old.senderId === senderId && old.raw === item.message) { exists = true; break; }
        }
        if (exists) continue;
        var isSelfMsg = chatyIsSelfId(senderId, String((readChatyConfig(this.$chatyBgDbase) || {}).selfId || ''));
        // 自发历史回放：前台 sending 副本已落库时就地合并（回执丢失场景），不追加
        if (isSelfMsg) {
          var mergedSending = false;
          for (var r = msgs.length - 1; r >= Math.max(0, msgs.length - 30); r--) {
            var sm = msgs[r];
            if (!sm || !sm.isSelf || sm.sendStatus !== 'sending') continue;
            var smSameRaw = sm.raw && item.message && String(sm.raw) === String(item.message);
            var smSameText = !!textPreview && String(sm.text || '') === String(textPreview);
            var smGap = Math.abs((sm.time || 0) - (time || 0));
            if ((smSameRaw || smSameText) && smGap <= 30) {
              sm.msgId = msgId || sm.msgId || null;
              sm.senderName = item.sender_name || sm.senderName;
              sm.senderId = senderId;
              sm.text = textPreview || sm.text;
              sm.raw = item.message;
              sm.time = time || sm.time;
              sm.sendStatus = 'sent';
              delete sm.sendError;
              mergedSending = true;
              break;
            }
          }
          if (mergedSending) {
            var seqM = parseInt(item.seq || item.message_id, 10);
            if (!isNaN(seqM) && seqM > maxSeq) maxSeq = seqM;
            continue;
          }
        }
        msgs.push({
          msgId: msgId,
          senderName: item.sender_name || senderId,
          senderId: senderId,
          senderDeviceType: String(item.device_type || ''),
          text: textPreview,
          parts: null,
          raw: item.message,
          time: time,
          isSelf: isSelfMsg
        });
        var seq = parseInt(item.seq || item.message_id, 10);
        if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
        if (!touched[msgKey + '_meta']) {
          touched[msgKey + '_meta'] = {
            chatType: chatType,
            chatId: chatId,
            senderName: item.sender_name || senderId,
            textPreview: textPreview,
            time: time,
            unreadCount: 0,
            noticeSenderName: item.sender_name || senderId,
            noticeText: textPreview
          };
        }
        touched[msgKey + '_meta'].senderName = item.sender_name || senderId;
        touched[msgKey + '_meta'].textPreview = textPreview;
        touched[msgKey + '_meta'].time = time;
        if (markUnread && !chatyIsSelfId(senderId, String((readChatyConfig(this.$chatyBgDbase) || {}).selfId || ''))) {
          touched[msgKey + '_meta'].unreadCount += 1;
          touched[msgKey + '_meta'].noticeSenderName = item.sender_name || senderId;
          touched[msgKey + '_meta'].noticeText = textPreview;
        }
      }

      var chatList = this._loadChatyBgChatList();

      for (var key in touched) {
        if (!touched.hasOwnProperty(key)) continue;
        if (/_meta$/.test(key)) continue;
        var entry2 = touched[key] || {};
        var arr = entry2.messages || [];
        arr.sort(function (a, b) { return (a.time || 0) - (b.time || 0); });
        var meta = key.replace(/^chaty_msg_/, '').split('_');
        var chatType2 = meta[0];
        var chatId2 = meta.slice(1).join('_');
        var metaInfo = touched[key + '_meta'] || {};
        persistChatyLoadedMessageWindow(this.$chatyBgDbase, chatType2, chatId2, (entry2.window && entry2.window.startShard) || 0, arr);
        var extra = metaInfo;
        var lastMsg = arr.length > 0 ? arr[arr.length - 1] : null;
        if (!lastMsg) continue;
        var found = -1;
        for (var n = 0; n < chatList.length; n++) {
          if (String(chatList[n].id) === String(chatId2) && chatList[n].type === chatType2) {
            found = n;
            break;
          }
        }
        var chatName = chatType2 === 'group' ? ('群' + chatId2) : (lastMsg.senderName || chatId2);
        if (found >= 0) {
          if (!chatList[found].lastTime || lastMsg.time >= chatList[found].lastTime) {
            chatList[found].lastMsg = lastMsg.text;
            chatList[found].lastTime = lastMsg.time;
            if (!chatList[found].name) chatList[found].name = chatName;
          }
          if (extra.unreadCount > 0) {
            chatList[found].unread = (parseInt(chatList[found].unread, 10) || 0) + extra.unreadCount;
          }
        } else {
          chatList.push({
            id: chatId2,
            name: chatName,
            type: chatType2,
            lastMsg: lastMsg.text,
            lastTime: lastMsg.time,
            unread: extra.unreadCount > 0 ? extra.unreadCount : 0
          });
        }
        if (extra.unreadCount > 0 && !this._chatyFgActive) {
          var noticeDesc = chatType2 === 'group'
            ? ((extra.noticeSenderName || chatName) + ': ' + (extra.noticeText || lastMsg.text || ''))
            : (extra.noticeText || lastMsg.text || '');
          this.pushChatyDesktopNotice('💬', '#5CE0C4', chatName, noticeDesc, chatType2, chatId2, extra.unreadCount);
        }
      }
      chatList.sort(function (a, b) { return (b.lastTime || 0) - (a.lastTime || 0); });
      this._writeChatyBgChatList(chatList);
      this._updateChatyBgUnreadState(chatList);
      this._pushChatyBgChatListToFg(chatList);
      if (maxSeq > 0) {
        updateChatyStoredLastSeq(this.$chatyBgDbase, maxSeq);
        // 历史回放也同步 last_seq 到原生引擎（重连防重放）
        if (this.$chatyBgChaty && typeof this.$chatyBgChaty.updateConfig === 'function' && maxSeq > (this._chatyNativeLastSeqPushed || 0)) {
          this._chatyNativeLastSeqPushed = maxSeq;
          try { this.$chatyBgChaty.updateConfig({ lastSeq: maxSeq }); } catch (natHistErr) {}
        }
      }
    },

    _writeChatyDesktopMessages: function () {
      if (!this.$chatyBgDbase) return;
      var chatyMsgs = [];
      if (Array.isArray(this.desktopMessages)) {
        for (var i = 0; i < this.desktopMessages.length; i++) {
          if (this.desktopMessages[i] && this.desktopMessages[i].route === 'chaty') chatyMsgs.push(this.desktopMessages[i]);
        }
      }
      try { this.$chatyBgDbase.write('chaty_desktop_messages', chatyMsgs); } catch(e) {}
      try { this.$chatyBgDbase.write('ob_desktop_messages', Array.isArray(this.desktopMessages) ? this.desktopMessages : []); } catch(e2) {}
    },

    _restoreChatyDesktopMessages: function () {
      if (!this.$chatyBgDbase) return;

      var savedAll = null;
      try { savedAll = this.$chatyBgDbase.read('ob_desktop_messages'); } catch(e) { savedAll = null; }
      if (Array.isArray(savedAll) && savedAll.length > 0) {
        if (!Array.isArray(this.desktopMessages) || this.desktopMessages.length === 0) {
          this.desktopMessages = savedAll;
        }
      }

      var savedChaty = null;
      try { savedChaty = this.$chatyBgDbase.read('chaty_desktop_messages'); } catch(e2) { savedChaty = null; }

      var chatyMsgs = [];
      if (Array.isArray(savedChaty) && savedChaty.length > 0) {
        for (var i = 0; i < savedChaty.length; i++) {
          if (savedChaty[i] && savedChaty[i].route === 'chaty') chatyMsgs.push(savedChaty[i]);
        }
      } else if (Array.isArray(savedAll) && savedAll.length > 0) {
        for (var j = 0; j < savedAll.length; j++) {
          if (savedAll[j] && savedAll[j].route === 'chaty') chatyMsgs.push(savedAll[j]);
        }
      }

      if (chatyMsgs.length > 0) {
        var base = [];
        if (Array.isArray(this.desktopMessages) && this.desktopMessages.length > 0) {
          for (var k = 0; k < this.desktopMessages.length; k++) {
            if (this.desktopMessages[k] && this.desktopMessages[k].route !== 'chaty') base.push(this.desktopMessages[k]);
          }
        }
        this.desktopMessages = chatyMsgs.concat(base);
        if (this.desktopMessages.length > 30) this.desktopMessages = this.desktopMessages.slice(0, 30);
      }

      this._updateChatyBgUnreadState(this._loadChatyBgChatList());
    },

    _queueChatyBgSend: function (payload) {
      if (!payload) return;
      this._chatyPendingWsSends.push(payload);
      if (this._chatyPendingWsSends.length > 100) {
        this._chatyPendingWsSends = this._chatyPendingWsSends.slice(-100);
      }
    },

    _flushChatyBgPendingSends: function () {
      if (!this.$chatyBgChaty || !this._chatyBgAuthed || !this._chatyPendingWsSends.length) return;
      var queue = this._chatyPendingWsSends.slice();
      this._chatyPendingWsSends = [];
      for (var i = 0; i < queue.length; i++) {
        this._enqueueChatyBgWsSend(queue[i]);
      }
    },

    ensureChatyBgConfig: function () {
      if (!this.$chatyBgDbase) return null;
      var config = readChatyConfig(this.$chatyBgDbase);

      var changed = false;
      // ★ 与页面 setupFixedConnection 的策略保持一致：线路固定，wsUrl 一律以内置默认为准。
      //   旧版本曾把 wss://ws.loliyc.com 写进设备配置（chaty_ws_config），而这里以前只在
      //   wsUrl 为空时才填默认值 —— 旧值永远优先，后台引擎开机直连旧服务器，
      //   群/好友列表拿的全是旧服务端的数据。强制覆盖并落库。
      if (config.wsUrl !== CHATY_WS_URL) {
        config.wsUrl = CHATY_WS_URL;
        changed = true;
      }

      if (!config.wsToken) {
        var token = '';
        var sh = this.Shell;
        if (sh && sh.getWlan0Address) {
          try {
            var directValue = sh.getWlan0Address();
            if (!directValue || typeof directValue.then !== 'function') {
              token = String(directValue || '').trim();
            }
          } catch (e) {}
        }
        if (!token && sh && sh.exec) {
          try {
            var r = sh.exec('cat /sys/class/net/wlan0/address 2>/dev/null || cat /sys/class/net/eth0/address 2>/dev/null');
            if (r && typeof r.output === 'string') token = String(r.output || '').trim();
            else if (typeof r === 'string') token = String(r || '').trim();
          } catch (e) {}
        }
        if (token) changed = applyChatyIdentityConfig(config, token) || changed;
      }
      if (!config.transportMac) {
        config.transportMac = normalizeMacAddress(readLocalMacAddress(this) || config.wsToken || '');
        if (config.transportMac) changed = true;
      }
      // Older stable builds persisted a bare MAC as selfId. The current
      // server distinguishes device families by suffix; users whose token was
      // already present never entered resolveChatyBgIdentity(), so that legacy
      // identity was never migrated and authentication was closed repeatedly.
      var stableIdentityToken = normalizeMacAddress(config.transportMac || config.wsToken || '');
      if (stableIdentityToken && (!config.selfId || String(config.selfId).indexOf('_') < 0)) {
        changed = applyChatyIdentityConfig(config, stableIdentityToken) || changed;
      }
      if (ensureChatyClientPassword(config)) changed = true;

      if (changed) {
        writeChatyConfig(this.$chatyBgDbase, config);
      }
      return config;
    },
    resolveChatyBgIdentity: function (onDone) {
      if (!this.$chatyBgDbase) {
        if (typeof onDone === 'function') onDone(null);
        return;
      }
      if (this._chatyBgResolveIdentityPending) return;
      this._chatyBgResolveIdentityPending = true;
      var self = this;
      resolveLocalMacAddressAsync(this, function (token) {
        self._chatyBgResolveIdentityPending = false;
        var config = readChatyConfig(self.$chatyBgDbase);
        var changed = false;
        if (token) {
          changed = applyChatyIdentityConfig(config, token) || changed;
        }
        if (changed) {
          writeChatyConfig(self.$chatyBgDbase, config);
        }
        if (typeof onDone === 'function') onDone(config);
        if (self.chatyBgEnabled && !self.chatyBgConnected && !self._chatyBgConnecting) {
          var latest = readChatyConfig(self.$chatyBgDbase);
          if (latest && latest.wsUrl && latest.wsToken && latest.transportMac) {
            self.startChatyBackground('identity_ready');
          }
        }
      });
    },
    initChatyBackground: function (bridgeModule) {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_init_background_begin');
      if (!bridgeModule) {
        try { bridgeModule = require('bridge'); } catch (e) {}
        if (!bridgeModule && typeof bridge !== 'undefined') bridgeModule = bridge;
      }
      if (!bridgeModule) {
        if (this._chatyBridgeInitAttempts < 8 && !this._chatyBridgeInitTimer) {
          var retrySelf = this;
          this._chatyBridgeInitAttempts += 1;
          this._chatyBridgeInitTimer = setTimeout(function () {
            retrySelf._chatyBridgeInitTimer = null;
            retrySelf.initChatyBackground(null);
          }, 250);
        }
        return;
      }
      var actualM = bridgeModule.default ? bridgeModule.default : bridgeModule;

      this.$chatyBgDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                       : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase
                       : (actualM && typeof actualM.read === 'function') ? actualM : null;
      this.$chatyBgFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch
                       : (actualM && typeof actualM.fetch === 'function') ? actualM : null;
      this.$chatyBgShell = (actualM.Shell && typeof actualM.Shell.exec === 'function') ? actualM.Shell : null;
      // 原生 Chaty 引擎：连接/鉴权/心跳/重连/RC4加密/远程PTY 全部在 native 线程
      this.$chatyBgChaty = (actualM.Chaty && typeof actualM.Chaty.start === 'function') ? actualM.Chaty : null;

      if (!this.$chatyBgDbase) {
        if (this._chatyBridgeInitAttempts < 8 && !this._chatyBridgeInitTimer) {
          var retrySelf2 = this;
          this._chatyBridgeInitAttempts += 1;
          this._chatyBridgeInitTimer = setTimeout(function () {
            retrySelf2._chatyBridgeInitTimer = null;
            retrySelf2.initChatyBackground(null);
          }, 250);
        }
        return;
      }
      this._chatyBridgeInitAttempts = 0;
      if (this._chatyBridgeInitTimer) clearTimeout(this._chatyBridgeInitTimer);
      this._chatyBridgeInitTimer = null;
      this.appendChatyStartupLog('bridge_ready', { native: !!this.$chatyBgChaty });

      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_ensure_config_begin');
      var initialConfig = this.ensureChatyBgConfig();
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_ensure_config_end', 'hasToken=' + (!!(initialConfig && initialConfig.wsToken)) + ', hasMac=' + (!!(initialConfig && initialConfig.transportMac)));
      if (!initialConfig || !initialConfig.wsToken || !initialConfig.transportMac) {
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_resolve_identity_begin');
        this.resolveChatyBgIdentity();
      }

      try {
        var noticeVal = this.$chatyBgDbase.read('chaty_desktop_notice_enabled');
        this.chatyDesktopNoticeEnabled = (noticeVal !== false);
      } catch(e) {
        this.chatyDesktopNoticeEnabled = true;
      }
      try {
        var popupVal = this.$chatyBgDbase.read('chaty_popup_notice_enabled');
        this.chatyPopupNoticeEnabled = (popupVal !== false);
      } catch(e2) {
        this.chatyPopupNoticeEnabled = true;
      }

      this.chatyBgEnabled = true;
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_restore_messages_begin');
      this._restoreChatyDesktopMessages();
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_restore_messages_end');

      // 注册原生引擎事件回调：页面只处理展示，不再跑协议逻辑
      if (this.$chatyBgChaty && typeof this.$chatyBgChaty.setEventCallback === 'function') {
        var selfCb = this;
        try {
          this.$chatyBgChaty.setEventCallback(function (events) {
            selfCb._handleChatyNativeEvents(events);
          });
        } catch (cbErr) {}
      }

      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_start_background_begin');
      this.startChatyBackground('init');
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_start_background_end');

      this._startChatyActivityTimer();

      if (typeof $falcon !== 'undefined') {
        var self = this;
        if (this._chatyBgCmdHandler) {
          try { $falcon.off('chaty_bg_command', this._chatyBgCmdHandler); } catch(e) {}
        }
        this._chatyBgCmdHandler = function (e) {
          self.handleChatyBgCommand(e);
        };
        $falcon.on('chaty_bg_command', this._chatyBgCmdHandler);
      }
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_init_background_finish');
    },

    // ★ 登录/退出后同步 chaty 登录账号：读最新 sys_login_session 更新 wsToken 并触发重连
    refreshChatyBgCookie: function () {
      if (!this.$chatyBgDbase || typeof this.$chatyBgDbase.read !== 'function') return;
      var session = null;
      try { session = this.$chatyBgDbase.read('sys_login_session'); } catch (e) {}
      var cookie = (session && session.cookie) ? String(session.cookie || '') : '';
      var config = readChatyConfig(this.$chatyBgDbase) || {};
      var newToken = cookie || config.transportMac || config.selfId || '';
      var oldToken = String(config.wsToken || '');
      if (oldToken === newToken) return;
      // ★ 写入前验证：该 cookie 刚被后台鉴权拒绝（无效/过期），不再写回，直接清登录态回退 MAC 身份
      if (cookie && this._chatyBgCookieRejected && cookie === this._chatyBgCookieRejected) {
        this._chatyBgFallbackFromCookie('refresh_chaty_bg_cookie_rejected');
        return;
      }
      writeChatyConfig(this.$chatyBgDbase, {
        wsToken: newToken,
        sugarAuth: !!cookie
      });
      // native 引擎：更新 token 并强制重连
      if (this.$chatyBgChaty && typeof this.$chatyBgChaty.updateConfig === 'function') {
        try { this.$chatyBgChaty.updateConfig({ token: newToken }); } catch (e) {}
      }
      // JS 路径 / 通知后台重连
      try {
        this._notifyBgEngine('connect', {
          wsUrl: config.wsUrl || '',
          wsToken: newToken,
          force: true
        });
      } catch (e) {}
    },

    // ★ 正太云 cookie 失效回退：鉴权被拒且当前为 cookie 登录（ck- 前缀）时，
    // 清除 sys_login_session，wsToken 回退本机 MAC 身份（sugarAuth=false），
    // 重置重连状态立即重连，避免后台引擎拿无效 cookie 无限重连。
    // 返回 true 表示已执行 cookie 回退；返回 false 表示非 cookie 登录，无需处理。
    _chatyBgFallbackFromCookie: function (reason) {
      var config = this.$chatyBgDbase ? readChatyConfig(this.$chatyBgDbase) : {};
      var token = String(config.wsToken || '');
      if (token.indexOf('ck-') !== 0) return false; // 非 cookie 登录，无需回退
      this._chatyBgCookieRejected = token;
      if (typeof this.logDesktopTrace === 'function') {
        this.logDesktopTrace('chaty_cookie_auth_fallback', String(reason || 'auth_rejected').slice(0, 40));
      }
      this.appendChatyStartupLog('cookie_auth_fallback', {
        native: !!this.$chatyBgChaty,
        reason: String(reason || 'auth_rejected').slice(0, 40)
      });
      // 1) 清除正太云登录态（与前台 logout 一致）
      if (this.$chatyBgDbase && typeof this.$chatyBgDbase.write === 'function') {
        try { this.$chatyBgDbase.write('sys_login_session', null); } catch (e) {}
      }
      // 2) wsToken 回退本机 MAC 身份，sugarAuth=false
      var fallbackToken = config.transportMac || config.selfId || '';
      writeChatyConfig(this.$chatyBgDbase, {
        wsToken: fallbackToken,
        sugarAuth: false
      });
      // 3) native 引擎同步更新 token
      if (this.$chatyBgChaty && typeof this.$chatyBgChaty.updateConfig === 'function') {
        try { this.$chatyBgChaty.updateConfig({ token: fallbackToken, sugarAuth: false }); } catch (e) {}
      }
      // 4) 通知后台立即重连（force 走 handleChatyBgCommand 的 connect 分支；重连节奏由原生引擎自管）
      try {
        this._notifyBgEngine('connect', {
          wsUrl: config.wsUrl || '',
          wsToken: fallbackToken,
          force: true
        });
      } catch (e) {}
      return true;
    },

    handleChatyBgCommand: function (e) {
      var payload = e.data || e;
      if (!payload || !payload.action) return;

      if (payload.action === 'set_desktop_notice') {
        var enabled = !(payload.data && payload.data.enabled === false);
        this.chatyDesktopNoticeEnabled = enabled;
        if (this.$chatyBgDbase) {
          try { this.$chatyBgDbase.write('chaty_desktop_notice_enabled', enabled); } catch(e) {}
        }
        if (!enabled) this.clearChatyDesktopMessages();
      } else if (payload.action === 'set_popup_notice') {
        var popupEnabled = !(payload.data && payload.data.enabled === false);
        this.chatyPopupNoticeEnabled = popupEnabled;
        if (this.$chatyBgDbase) {
          try { this.$chatyBgDbase.write('chaty_popup_notice_enabled', popupEnabled); } catch(e3) {}
        }
        if (!popupEnabled) this.dismissChatyPopupNotice();
      } else if (payload.action === 'refresh_bg' || payload.action === 'refresh') {
        if (this.$chatyBgChaty && this._chatyBgAuthed) {
          try {
            this._sendChatyBgPacket({ action: 'get_login_info', echo: 'bg_login' });
            this._sendChatyBgPacket({ action: 'get_friend_list', echo: 'e_friends' });
            this._sendChatyBgPacket({ action: 'get_group_list', echo: 'e_groups' });
          } catch(e) {}
        }
        this.syncChatyBgState();
      } else if (payload.action === 'ws_send') {
        if (payload.data) {
          if (payload.data.action === 'set_profile' && payload.data.params && payload.data.params.nickname) {
            this._chatyPendingNickEcho = String(payload.data.echo || '');
            this._chatyPendingNickValue = String(payload.data.params.nickname || '');
          }
          if (this.$chatyBgChaty && this._chatyBgAuthed) {
            try {
              this._enqueueChatyBgWsSend(payload.data);
            } catch(e) {
              this._queueChatyBgSend(payload.data);
            }
          } else {
            this._queueChatyBgSend(payload.data);
            if (!this.chatyBgConnected && !this._chatyBgConnecting) {
              this.chatyBgEnabled = true;
              this.startChatyBackground('queued_send');
            }
          }
        }
      } else if (payload.action === 'fg_opened') {
        this._chatyFgActive = true;
        // ★改动2: 前台打开时清桌面通知
        this.clearChatyDesktopMessages();
        this.dismissChatyPopupNotice();
        this._pushChatyActivityStatus();
        this._chatyPushStateToFg();
      } else if (payload.action === 'fg_closed') {
        this._chatyFgActive = false;
        this._pushChatyActivityStatus();
      } else if (payload.action === 'connect') {
        this.chatyBgEnabled = true;
        if (payload.data) {
          if (this.$chatyBgDbase) {
            try {
              var config = readChatyConfig(this.$chatyBgDbase);
              if (payload.data.wsUrl) config.wsUrl = payload.data.wsUrl;
              if (payload.data.wsToken !== undefined) config.wsToken = payload.data.wsToken;
              writeChatyConfig(this.$chatyBgDbase, config);
            } catch(e) {}
          }
        }
        var force = !!(payload.data && payload.data.force);
        if (force) {
          this.startChatyBackground('command_force');
        } else if (!this.chatyBgConnected && !this._chatyBgConnecting) {
          this.startChatyBackground('command');
        }
      } else if (payload.action === 'disconnect') {
        this.stopChatyBackground();
      } else if (payload.action === 'chat_seen') {
        var seenType = payload.data ? payload.data.chatType : '';
        var seenId = payload.data ? payload.data.chatId : '';
        if (seenType && seenId) this.markChatyChatSeen(seenType, seenId);
      }
    },

    clearChatyDesktopMessages: function () {
      if (this.$chatyBgDbase) {
        try { this.$chatyBgDbase.write('chaty_desktop_messages', []); } catch (e) {}
      }
      this._updateChatyBgUnreadState(this._loadChatyBgChatList());
      clearDesktopNotifications(this, 'chaty');
    },

    _destroyChatyBgSocket: function () {
      if (this._chatyBgOnlineStatusTimer) { clearTimeout(this._chatyBgOnlineStatusTimer); this._chatyBgOnlineStatusTimer = null; }
      this._chatyBgAuthed = false;
      this._chatyBgConnecting = false;
      this._chatyBgSendChain = null;
      this._chatyBgLastInboundAt = 0;
      this._chatyBgPendingOnlineStatus = null;
      this._chatyBgLastOnlineStatusAt = 0;
      var waiters = this._chatyBgPendingEchoWaiters || {};
      for (var echo in waiters) {
        if (waiters.hasOwnProperty(echo) && waiters[echo] && waiters[echo].reject) {
          waiters[echo].reject(new Error('socket closed'));
        }
      }
      this._chatyBgPendingEchoWaiters = {};
    },

    _chatyPushStateToFg: function () {
      if (!this._chatyFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('chaty_bg_state', {
        connected: this.chatyBgConnected,
        nick: this.chatyBgNick,
        selfId: this.$chatyBgDbase ? (readChatyConfig(this.$chatyBgDbase).selfId || '') : ''
      });
    },

    _chatyPushMsgToFg: function (chatType, chatId, chatName, msgObj) {
      if (!this._chatyFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('chaty_bg_msg', {
        type: 'new_message',
        chatType: chatType,
        chatId: chatId,
        chatName: chatName,
        message: msgObj
      });
    },

    _chatyPushRecallToFg: function (chatType, chatId, messageId) {
      if (!this._chatyFgActive || typeof $falcon === 'undefined') return;
      $falcon.trigger('chaty_bg_msg', {
        type: 'message_recall',
        data: { chatType: chatType, chatId: String(chatId), messageId: String(messageId) }
      });
    },

    _chatyPushListToFg: function (listType, data) {
      if (!this._chatyFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('chaty_bg_msg', {
        type: listType,
        data: data
      });
    },

    _chatyPushSendAckToFg: function (payload) {
      if (!this._chatyFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('chaty_bg_msg', {
        type: 'send_ack',
        data: payload || {}
      });
    },

    // 群操作（groupop_*）请求由前台页面经 ws_send 发出、回调也注册在前台实例上；
    // 引擎收到回执时本实例没有对应回调——必须原样转发给前台分发，否则回执被丢弃、
    // 页面回调永不触发（表现为群成员卡永远「正在加载成员」、建群/踢人等无结果提示）
    _chatyPushEchoToFg: function (payload) {
      if (!this._chatyFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('chaty_bg_msg', {
        type: 'group_echo',
        data: payload || {}
      });
    },

    startChatyBackground: function (reason) {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_startChatyBackground_enter');
      if (!this.$chatyBgDbase) return;
      this.appendChatyStartupLog('start_' + String(reason || 'unknown').slice(0, 24), { native: !!this.$chatyBgChaty });

      // ---------- 唯一传输 = 原生引擎：连接/鉴权/心跳/重连/加密全在 engine 线程 ----------
      // 无原生模块（旧固件）不回落 JS：保持离线，由页面重进/fg connect 命令再触发。
      if (!this.$chatyBgChaty) {
        this.appendChatyStartupLog('no_native_engine', { native: false });
        this._chatyBgConnecting = false;
        return;
      }
      var natConfig = this.ensureChatyBgConfig();
      if (!natConfig || !natConfig.wsUrl || !natConfig.wsToken || !natConfig.transportMac) {
        this.resolveChatyBgIdentity();
        return;
      }
      this._chatyBgManualStop = false;
      try {
        var natLastSeq = parseInt(natConfig.lastSeq, 10);
        if (isNaN(natLastSeq) || natLastSeq < 0) natLastSeq = 0;
        var nativeStarted = this.$chatyBgChaty.start({
          url: natConfig.wsUrl,
          token: natConfig.wsToken,
          mac: natConfig.transportMac,
          nickname: natConfig.selfNick || '',
          clientPassword: natConfig.clientPassword || '',
          selfId: String(natConfig.selfId || ''),
          lastSeq: natLastSeq,
          verifySSL: false,
          protocolVersion: CHATY_PROTOCOL_VERSION,
          clientVersion: nowVersion,
          buildCode: buildCode
        }) === true;
        if (!nativeStarted) throw new Error('native start returned false');
        this.appendChatyStartupLog('native_start', { native: true, started: true });
        this.chatyBgNick = natConfig.selfNick || '';
        this._pushChatyActivityStatus();
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_native_engine_started');
      } catch (natErr) {
        // start 失败保留引擎实例等下一次触发重试；绝不 null 掉回落 JS WebSocket
        this.appendChatyStartupLog('native_start', { native: true, started: false });
        this._chatyBgConnecting = false;
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('chaty_native_start_fail', (natErr && natErr.message) || String(natErr));
      }
    },

    stopChatyBackground: function () {
      this._chatyBgManualStop = true;
      // 原生引擎：直接停引擎（断开 WS + 停止重连调度）
      if (this.$chatyBgChaty) {
        try { this.$chatyBgChaty.stop(); } catch (natStopErr) {}
      }
      this._destroyChatyBgSocket();
      this._chatyBgConnectedAt = 0;
      this.chatyBgConnected = false;
      this._chatyBgAuthed = false;
      this.syncChatyBgState();
      this._chatyPushStateToFg();
    },

    _flushChatyBgOnlineStatus: function () {
      if (this._chatyBgOnlineStatusTimer) {
        clearTimeout(this._chatyBgOnlineStatusTimer);
        this._chatyBgOnlineStatusTimer = null;
      }
      var data = this._chatyBgPendingOnlineStatus;
      if (!data) return;
      this._chatyBgPendingOnlineStatus = null;
      this._chatyBgLastOnlineStatusAt = Date.now();
      // 全量在线名单是 ~百KB 级大包（全体注册用户都在里面）：每次广播都同步落盘，
      // JS 回落模式下断开风暴期几秒一包，同步闪存写把整个 UI 周期性卡死。
      // Dbase 只是前台打开 chaty 页时的种子数据，改 30s 尾随防抖（窗口内只写最新
      // 一份），前台列表的实时性走下面的内存推送不受影响。
      this._chatyOnlineStatusForDb = data;
      if (!this._chatyOnlineStatusDbTimer) {
        var self = this;
        this._chatyOnlineStatusDbTimer = setTimeout(function () {
          self._chatyOnlineStatusDbTimer = null;
          var latest = self._chatyOnlineStatusForDb;
          if (!latest || !self.$chatyBgDbase) return;
          try { self.$chatyBgDbase.write('chaty_bg_online_status', latest); } catch(e) {}
        }, 30000);
      }
      this._chatyPushListToFg('online_status', data);
    },

    handleChatyBgOnlineStatus: function (data) {
      if (!data) return;
      this._chatyBgPendingOnlineStatus = data;
      var now = Date.now();
      var elapsed = now - (this._chatyBgLastOnlineStatusAt || 0);
      if (elapsed >= CHATY_ONLINE_STATUS_MIN_INTERVAL) {
        this._flushChatyBgOnlineStatus();
        return;
      }
      if (this._chatyBgOnlineStatusTimer) return;
      var self = this;
      this._chatyBgOnlineStatusTimer = setTimeout(function () {
        self._flushChatyBgOnlineStatus();
      }, CHATY_ONLINE_STATUS_MIN_INTERVAL - elapsed);
    },

    handleChatyBgMessageBatch: function (data) {
      var batch = (data && Array.isArray(data.messages)) ? data.messages : [];
      var batchId = data && data.batch_id ? String(data.batch_id) : '';

      // message_batch 的 ACK 由原生引擎在 C++ 内直接回（Chaty.cpp），JS 无需也不应回包

      for (var i = 0; i < batch.length; i++) {
        var item = batch[i];
        if (item && item.post_type === 'message') {
          this.handleChatyBgMessage(item);
        } else if (item && item.post_type === 'notice' && item.notice_type === 'message_recall') {
          this.handleChatyBgRecall(item);
        }
      }
    },

    handleChatyBgRecall: function (data) {
      if (!data || !this.$chatyBgDbase || data.message_id === undefined || data.message_id === null) return;
      var chatType = data.message_type === 'group' ? 'group' : 'private';
      var chatId = '';
      if (chatType === 'group') {
        chatId = String(data.group_id || '');
      } else {
        var selfId = String(readChatyConfig(this.$chatyBgDbase).selfId || '');
        chatId = String(chatyIsSelfId(data.user_id, selfId) ? data.target_id : data.user_id || '');
      }
      if (!chatId) return;
      if (!markChatyStoredMessageRecalled(this.$chatyBgDbase, chatType, chatId, data.message_id)) return;
      var chatList = this._loadChatyBgChatList();
      for (var i = 0; i < chatList.length; i++) {
        if (chatList[i].type === chatType && String(chatList[i].id) === chatId) {
          var latest = loadChatyMessageWindow(this.$chatyBgDbase, chatType, chatId, 1).messages || [];
          var last = latest.length ? latest[latest.length - 1] : null;
          if (last) {
            chatList[i].lastMsg = last.text || '';
            chatList[i].lastTime = last.time || chatList[i].lastTime;
          }
          break;
        }
      }
      this._writeChatyBgChatList(chatList);
      this._pushChatyBgChatListToFg(chatList);
      this._chatyPushRecallToFg(chatType, chatId, data.message_id);
    },

    _chatyBgAdvanceLastSeq: function (msgId) {
      if (msgId === undefined || msgId === null || !this.$chatyBgDbase) return;
      updateChatyStoredLastSeq(this.$chatyBgDbase, msgId);
      // 同步到原生引擎：重连时 auth 携带最新 last_seq，避免消息重放
      if (this.$chatyBgChaty && typeof this.$chatyBgChaty.updateConfig === 'function') {
        var natSeq = parseInt(msgId, 10);
        if (!isNaN(natSeq) && natSeq > (this._chatyNativeLastSeqPushed || 0)) {
          this._chatyNativeLastSeqPushed = natSeq;
          try { this.$chatyBgChaty.updateConfig({ lastSeq: natSeq }); } catch (natCfgErr) {}
        }
      }
    },

    handleChatyBgMessage: function (data) {
      var isGroup = data.message_type === 'group';
      var chatType = isGroup ? 'group' : 'private';

      var selfId = '';
      if (this.$chatyBgDbase) {
        try {
          var config = readChatyConfig(this.$chatyBgDbase);
          // selfId 缺失（配置未回填/升级丢失）时退 transportMac，否则自发回执
          // 全被当成别人发来的 → 建出「自己给自己发消息」的会话
          selfId = config.selfId || normalizeMacAddress(config.transportMac || '') || '';
        } catch(e) {}
      }
      if (!selfId) selfId = normalizeMacAddress(this.transportMac || '') || '';

      var senderId = String(data.user_id || '');
      var isSelf = chatyIsSelfId(senderId, selfId);
      // 私聊中发送者为自己时（其他设备发的消息），会话 ID 取对端 target_id
      var chatId = String(isGroup ? data.group_id : (isSelf && data.target_id !== undefined && data.target_id !== null ? data.target_id : data.user_id));
      // 兜底：私聊对端落到自己头上、而 target_id 是别人 ⇒ 必是自发回执被误判
      //（曾致「转头自己给自己发了同样的消息」+ 发送方消息永远卡在发送中）
      if (!isGroup && !isSelf && data.target_id !== undefined && data.target_id !== null
          && chatyIsSelfId(chatId, selfId) && !chatyIsSelfId(String(data.target_id), selfId)) {
        isSelf = true;
        chatId = String(data.target_id);
      }

      // 屏蔽名单：丢消息但必须照常推进 last_seq，否则重连会反复重放被屏蔽消息
      if (!isSelf && chatyBlocklistHas(readChatyBlocklist(this.$chatyBgDbase), senderId)) {
        this._chatyBgAdvanceLastSeq(data.message_id);
        return;
      }

      var senderName = '';
      if (data.sender) senderName = data.sender.card || data.sender.nickname || String(data.sender.user_id || '');

      var textPreview = this.chatyExtractText(data.message);
      var hasMention = isGroup ? chatyMessageHasMention(data.message, selfId) : false;
      var shouldPopup = !isSelf && ((!isGroup) || hasMention);

      var chatName = '';
      if (isGroup) {
        var groups = Array.isArray(this._chatyBgGroupsCache) && this._chatyBgGroupsCache.length > 0 ? this._chatyBgGroupsCache : [];
        if (groups.length === 0) {
          try {
            groups = this.$chatyBgDbase.read('chaty_bg_groups') || [];
            this._chatyBgGroupsCache = Array.isArray(groups) ? groups : [];
          } catch(e) {}
        }
        for (var i = 0; i < groups.length; i++) {
          if (String(groups[i].group_id) === chatId) { chatName = groups[i].group_name || ''; break; }
        }
        if (!chatName) chatName = '群' + chatId;
      } else {
        var friends = Array.isArray(this._chatyBgFriendsCache) && this._chatyBgFriendsCache.length > 0 ? this._chatyBgFriendsCache : [];
        if (friends.length === 0) {
          try {
            friends = this.$chatyBgDbase.read('chaty_bg_friends') || [];
            this._chatyBgFriendsCache = Array.isArray(friends) ? friends : [];
          } catch(e) {}
        }
        for (var j = 0; j < friends.length; j++) {
          if (String(friends[j].user_id) === chatId) { chatName = friends[j].remark || friends[j].nickname || ''; break; }
        }
        if (!chatName) chatName = senderName || chatId;
      }

      var msgId = data.message_id;
      var time = data.time || Math.floor(Date.now() / 1000);
      // 群管理事件：与前台 handleIncomingMsg 同规则打系统标记（落库/推送统一形状）
      var isGroupEvent = isGroup && senderId === CHATY_SYSTEM_NOTICE_ID;

      var msgObj = {
        msgId: msgId !== undefined ? String(msgId) : null,
        senderName: senderName,
        senderId: senderId,
        senderDeviceType: (data.sender && data.sender.device_type) || '',
        text: textPreview,
        parts: null,
        raw: data.message,
        time: time,
        isSelf: isSelf,
        isSystem: isGroupEvent,
        systemText: isGroupEvent ? textPreview : ''
      };

      if (this.$chatyBgDbase) {
        try {
          // 只读/写尾部分片：原实现每条消息都整窗 load + persist
          // （序列化整个消息窗口），消息风暴时是 JS 线程的主要卡顿源
          if (!appendChatyBgStoredMessage(this.$chatyBgDbase, chatType, chatId, msgObj)) return;

          var chatList = this._loadChatyBgChatList();
          var found = -1;
          for (var n = 0; n < chatList.length; n++) {
            if (String(chatList[n].id) === chatId && chatList[n].type === chatType) { found = n; break; }
          }

          if (found >= 0) {
            chatList[found].lastMsg = textPreview;
            chatList[found].lastTime = time;
            chatList[found].name = chatName;
            chatList[found].unread = isSelf ? (chatList[found].unread || 0) : (chatList[found].unread || 0) + 1;
            if (found > 0) {
              var item = chatList.splice(found, 1)[0];
              chatList.unshift(item);
            }
          } else {
            chatList.unshift({
              id: chatId, name: chatName, type: chatType,
              lastMsg: textPreview, lastTime: time, unread: isSelf ? 0 : 1
            });
          }
          this._writeChatyBgChatList(chatList);
          this._chatyBgAdvanceLastSeq(msgId);

          this._updateChatyBgUnreadState(chatList);
          this._pushChatyBgChatListToFg(chatList);

          this._chatyPushMsgToFg(chatType, chatId, chatName, msgObj);

          if (!isSelf) {
            var noticeDesc = isGroup ? (senderName + ': ' + textPreview) : textPreview;
            this.pushChatyDesktopNotice('💬', '#5CE0C4', chatName, noticeDesc, chatType, chatId);
            if (shouldPopup) {
              this.showChatyPopupNotice(
                isGroup ? ('群聊 @ 提醒 · ' + chatName) : ('私聊消息 · ' + chatName),
                noticeDesc,
                {
                  chatType: chatType,
                  chatId: chatId,
                  senderId: senderId,
                  senderName: senderName
                }
              );
            }
          }

        } catch(e) {}
      }
    },

    handleChatyBgRelay: function (data) {
      if (data.relay_type === 'http_proxy') {
        // 流量代理：中转（mtwm）把已签名的上游 HTTP 请求交本设备出口执行
        this._handleChatyBgHttpProxy((data && data.params) || {});
        return;
      }
      if (data.relay_type === 'login_info' && data.data && this.$chatyBgDbase) {
        try {
          var loginUserId = this.resolveChatySelfId(String(data.data.user_id || ''));
          var config = writeChatyConfig(this.$chatyBgDbase, {
            selfId: loginUserId,
            selfNick: data.data.nickname || ''
          });
          this.chatyBgNick = config.selfNick || '';
        } catch(e) {}
        this._chatyPushStateToFg();
        return;
      }
      if (data.relay_type === 'history_summary') {
        var replayLastSeq = parseInt((data.data && data.data.last_seq) || 0, 10);
        this._chatyBgReplayUnreadMode = !isNaN(replayLastSeq) && replayLastSeq > 0;
        this._pushChatyBgHistoryStatus('history_summary', data.data || {});
        return;
      }
      if (data.relay_type === 'history_message_batch' && Array.isArray(data.data)) {
        this._applyChatyBgHistoryBatch(data.data);
        return;
      }
      if (data.relay_type === 'history_complete') {
        this._chatyBgReplayUnreadMode = false;
        if (this._chatyFgActive) {
          this.clearChatyDesktopMessages();
          this.dismissChatyPopupNotice();
        }
        this._pushChatyBgHistoryStatus('history_complete', data.data || {});
      }
    },

    // ---------- 流量代理（http_proxy）：本设备作为上游请求出口 ----------
    // 链路：中转 → chaty → 本机 Fetch 执行 → 分片回传 → 中转解析 → 页面。
    _handleChatyBgHttpProxy: function (params) {
      var self = this;
      if (!this._chatyBgAuthed) return; // 未鉴权不响应（同 remote_pty 门禁）
      var jobId = String(params.job_id || '');
      if (!jobId) return;
      var replyErr = function (msg) {
        try {
          self._sendChatyBgPacket({
            action: 'http_proxy_result',
            params: { job_id: jobId, error: String(msg || 'error').slice(0, 100) }
          });
        } catch (e) {}
      };
      var url = String(params.url || '');
      if (!/^https?:\/\//.test(url)) { replyErr('bad url'); return; }
      var method = String(params.method || 'GET').toUpperCase();
      if (method !== 'GET' && method !== 'POST') { replyErr('bad method'); return; }
      var timeout = parseInt(params.timeout, 10);
      if (!(timeout > 0) || timeout > 40) timeout = 40;
      if ((this._chatyBgProxyRunning || 0) >= 2) { replyErr('busy'); return; }
      var Fetch = this.$chatyBgFetch;
      if (!Fetch || typeof Fetch.fetch !== 'function') { replyErr('fetch unavailable'); return; }
      this._chatyBgProxyRunning = (this._chatyBgProxyRunning || 0) + 1;
      var done = function () {
        self._chatyBgProxyRunning = Math.max(0, (self._chatyBgProxyRunning || 1) - 1);
      };
      Fetch.fetch(url, {
        method: method,
        headers: (params.headers && typeof params.headers === 'object') ? params.headers : {},
        body: (params.body != null) ? String(params.body) : '',
        // 老固件 CA 库普遍缺/旧，默认校验会让全部 https 任务秒败（WS 连接同款 false）
        verifySSL: false,
        timeout: timeout
      }).then(function (res) {
        var textPromise;
        if (res && typeof res.text === 'function') textPromise = res.text();
        else if (res && typeof res.text === 'string') textPromise = Promise.resolve(res.text);
        else if (res && typeof res.body === 'string') textPromise = Promise.resolve(res.body);
        else if (res && res.data && typeof res.data === 'object') textPromise = Promise.resolve(JSON.stringify(res.data));
        else textPromise = Promise.resolve(String((res && res.data) || ''));
        var status = 0;
        if (res) {
          if (typeof res.status === 'number') status = res.status;
          else if (typeof res.statusCode === 'number') status = res.statusCode;
        }
        return textPromise.then(function (text) {
          self._sendChatyBgProxyChunks(jobId, status, String(text || ''));
          done();
        });
      }).catch(function (err) {
        done();
        // 带上失败原因（curl strerror / 异常 message），裸 'fetch failed' 排障时零信息
        var why = '';
        try {
          why = String((err && (err.message || err.errmsg || err.msg)) || err || '').slice(0, 90);
        } catch (e) {}
        replyErr('fetch failed: ' + why);
      });
    },

    _chatyBgByteLen: function (s) {
      // UTF-8 字节数（代理对按 2 个 BMP 码元近似，只用于切块预算，偏保守即可）
      var n = 0;
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        n += (c < 0x80 ? 1 : (c < 0x800 ? 2 : 3));
      }
      return n;
    },

    _sendChatyBgProxyChunks: function (jobId, status, text) {
      // 服务端单包上限 MAX_ACTION_MESSAGE_BYTES=128KB，按 90KB 字节预算切片回传
      var BUDGET = 90 * 1024;
      var LIMIT = 2 * 1024 * 1024;
      if (this._chatyBgByteLen(text) > LIMIT) {
        try {
          this._sendChatyBgPacket({
            action: 'http_proxy_result',
            params: { job_id: jobId, error: 'response too large' }
          });
        } catch (e) {}
        return;
      }
      var chunks = [];
      var start = 0;
      while (start < text.length) {
        var seg = text.slice(start, start + 45 * 1024);
        while (seg.length > 512 && this._chatyBgByteLen(seg) > BUDGET) {
          seg = seg.slice(0, Math.ceil(seg.length * 0.8));
        }
        chunks.push(seg);
        start += seg.length;
      }
      if (!chunks.length) chunks = [''];
      for (var i = 0; i < chunks.length; i++) {
        try {
          this._sendChatyBgPacket({
            action: 'http_proxy_result',
            params: {
              job_id: jobId,
              status: status,
              chunk: chunks[i],
              index: i,
              total: chunks.length
            }
          });
        } catch (e) {
          return; // 连接异常，剩余分片作废（服务端 job 超时兜底）
        }
      }
    },

    handleChatyBgEcho: function (data) {
      // 启动竞态修复：DB 未就绪也处理回执（落库在分支内按需守卫），避免群/好友列表永远停在旧数据
      this._chatyBgLastInboundAt = Date.now();
      var echo = String(data.echo || '');
      var waiter = this._chatyBgPendingEchoWaiters[echo];
      if (waiter && waiter.resolve) waiter.resolve(data);
      if (echo.indexOf('groupop_') === 0) {
        var gcb = this._groupOpCallbacks && this._groupOpCallbacks[echo];
        if (gcb) {
          delete this._groupOpCallbacks[echo];
          gcb(data);
        } else {
          this._chatyPushEchoToFg(data);
        }
        return;
      }
      try {
        if (echo.indexOf('set_profile_') === 0) {
          var ok = data.status === undefined || data.status === 'ok' || data.status === 'success';
          if (data.retcode !== undefined && data.retcode !== 0) ok = false;
          if (ok) {
            var nextNick = (data.data && data.data.nickname) ? String(data.data.nickname) : String(this._chatyPendingNickValue || '');
            if (nextNick) {
              var config = writeChatyConfig(this.$chatyBgDbase, { selfNick: nextNick });
              this.chatyBgNick = config.selfNick || nextNick;
              this.syncChatyBgState();
              this._chatyPushStateToFg();
            }
          }
          this._chatyPendingNickEcho = '';
          this._chatyPendingNickValue = '';
          return;
        }
        if (echo.indexOf('send_') === 0) {
          this._chatyPushSendAckToFg({
            echo: echo,
            status: data.status,
            retcode: data.retcode,
            message: data.message,
            wording: data.wording,
            data: data.data || {}
          });
          return;
        }
        // ★ 回包形状不定：列表可能在 data.data、frame 顶层或多包一层。旧逻辑先卡
        //   `!data.data` 再只解一层，形状不合就整帧丢弃。现在整帧多层解包，
        //   找到数组就接受（含空数组 —— 服务端真没群就该清掉旧缓存）。
        if (echo === 'bg_login') {
          if (data && data.data && data.data.is_admin !== undefined) {
            this.persistChatyAdminFlag(!!data.data.is_admin);
          }
        } else if (echo === 'e_friends') {
          var friends = chatyFindListArray(data, ['friends', 'friend_list', 'list', 'data'], 3);
          if (friends) {
            this._chatyBgFriendsCache = friends;
            if (this.$chatyBgDbase) { try { this.$chatyBgDbase.write('chaty_bg_friends', friends); } catch (e) {} }
            this._chatyPushListToFg('friend_list', friends);
          }
        } else if (echo === 'e_groups') {
          var groups = chatyFindListArray(data, ['groups', 'group_list', 'list', 'data'], 3);
          if (groups) {
            this._chatyBgGroupsCache = groups;
            if (this.$chatyBgDbase) { try { this.$chatyBgDbase.write('chaty_bg_groups', groups); } catch (e) {} }
            this._chatyPushListToFg('group_list', groups);
          }
        }
      } catch(e) {}
    },

    handleChatyBgGroupListUpdate: function (data) {
      // 推送通知：以服务端给的列表为准（含空列表），整帧解包防止形状不合被丢
      var groups = chatyFindListArray(data, ['groups', 'group_list', 'list', 'data'], 3);
      if (!Array.isArray(groups)) groups = [];
      this._chatyBgGroupsCache = groups;
      if (this.$chatyBgDbase) {
        try { this.$chatyBgDbase.write('chaty_bg_groups', groups); } catch (e) {}
      }
      this._chatyPushListToFg('group_list', groups);
    },

    syncChatyBgState: function () {
      if (!this.$chatyBgDbase) return;
      try {
        var newState = {
          enabled: this.chatyBgEnabled,
          connected: this.chatyBgConnected,
          nick: this.chatyBgNick,
          unread: this.chatyBgUnread,
          noticeEnabled: this.chatyDesktopNoticeEnabled,
          popupEnabled: this.chatyPopupNoticeEnabled
        };
        var newStateStr = JSON.stringify(newState);
        if (this._chatyLastSavedStateStr === newStateStr) return;
        this._chatyLastSavedStateStr = newStateStr;
        this.$chatyBgDbase.write('chaty_bg_state', newState);
      } catch(e) {}
    },

    resolveChatySelfId: function (id) {
      var value = String(id || '').trim();
      if (!value) return value;
      // 已带设备后缀（_rk/_a/_cvi）则保持原样
      if (/_rk$/i.test(value) || /_a$/i.test(value) || /_cvi$/i.test(value)) return value;
      // 服务端返回的纯 MAC：若与本机 MAC 一致，视为本机身份，补 _rk 后缀
      var cfg = this.$chatyBgDbase ? (readChatyConfig(this.$chatyBgDbase) || {}) : {};
      var localMac = normalizeMacAddress(cfg.transportMac || this.transportMac || '');
      if (localMac && normalizeMacAddress(value) === localMac) return value + '_rk';
      return value;
    },

    getChatyDeviceTag: function (id, deviceType) {
      var dt = String(deviceType || '').trim().toLowerCase();
      if (dt) {
        if (dt === 'rk') return 'rk';
        if (dt === 'cvi') return 'cvi';
        if (dt === 'android' || dt === 'a') return 'Android';
        return dt;
      }
      var value = String(id || '').trim();
      if (!value) return '';
      if (chatyIsSystemNoticeId(value)) return '';
      if (/_rk$/i.test(value)) return 'rk';
      if (/_cvi$/i.test(value)) return 'cvi';
      if (/_a$/i.test(value)) return 'Android';
      return '未知设备';
    },

    rebuildChatyAvatarUsage: function () {
      var owners = { private: {}, group: {} };
      var addOwner = function (target, avatar, id) {
        var normalized = normalizeChatyAvatarUrl(avatar);
        var sid = String(id === undefined || id === null ? '' : id);
        if (!normalized || !sid) return;
        var urlKey = 'url:' + normalized;
        var idKey = 'id:' + sid;
        if (!target[urlKey]) target[urlKey] = {};
        target[urlKey][idKey] = true;
      };

      var online = this.onlineUsers || {};
      for (var onlineId in online) {
        if (!online.hasOwnProperty(onlineId)) continue;
        addOwner(owners.private, online[onlineId] && online[onlineId].avatar, onlineId);
      }

      var friends = Array.isArray(this.friendList) ? this.friendList : [];
      for (var i = 0; i < friends.length; i++) {
        addOwner(owners.private, friends[i] && friends[i].avatar, friends[i] && friends[i].user_id);
      }

      var groups = Array.isArray(this.groupList) ? this.groupList : [];
      for (var g = 0; g < groups.length; g++) {
        var groupAvatar = normalizeChatyAvatarUrl(groups[g] && groups[g].avatar) || normalizeChatyAvatarUrl(groups[g] && groups[g].group_avatar);
        addOwner(owners.group, groupAvatar, groups[g] && groups[g].group_id);
      }

      var usage = { private: {}, group: {} };
      var copyOwners = function (source, target) {
        for (var key in source) {
          if (!source.hasOwnProperty(key)) continue;
          target[key] = source[key];
        }
      };
      copyOwners(owners.private, usage.private);
      copyOwners(owners.group, usage.group);
      this.avatarSourceUsage = usage;
      return usage;
    },

    isChatyAvatarShared: function (type, id, avatar) {
      var normalized = normalizeChatyAvatarUrl(avatar);
      if (!normalized) return false;
      var usage = this.avatarSourceUsage || this.rebuildChatyAvatarUsage();
      var bucket = type === 'group' ? usage.group : usage.private;
      var owners = bucket['url:' + normalized] || {};
      var currentIdKey = 'id:' + String(id === undefined || id === null ? '' : id);
      for (var ownerKey in owners) {
        if (owners.hasOwnProperty(ownerKey) && ownerKey !== currentIdKey) return true;
      }
      return false;
    },

    findChatyAvatarCandidate: function (type, id, explicitAvatar) {
      var sid = String(id === undefined || id === null ? '' : id);
      var direct = normalizeChatyAvatarUrl(explicitAvatar);
      if (direct && !this.isChatyAvatarShared(type, sid, direct)) return direct;

      if (type === 'group') {
        var groups = Array.isArray(this.groupList) ? this.groupList : [];
        for (var g = 0; g < groups.length; g++) {
          if (String(groups[g].group_id) !== sid) continue;
          var groupAvatar = normalizeChatyAvatarUrl(groups[g].avatar) || normalizeChatyAvatarUrl(groups[g].group_avatar);
          return this.isChatyAvatarShared('group', sid, groupAvatar) ? '' : groupAvatar;
        }
        return '';
      }

      var online = this.onlineUsers && this.onlineUsers[sid];
      var onlineAvatar = normalizeChatyAvatarUrl(online && online.avatar);
      if (onlineAvatar && !this.isChatyAvatarShared('private', sid, onlineAvatar)) return onlineAvatar;

      var friends = Array.isArray(this.friendList) ? this.friendList : [];
      for (var i = 0; i < friends.length; i++) {
        if (String(friends[i].user_id) === sid) {
          var friendAvatar = normalizeChatyAvatarUrl(friends[i].avatar);
          return this.isChatyAvatarShared('private', sid, friendAvatar) ? '' : friendAvatar;
        }
      }
      return '';
    },

    getAvatarUrl: function (type, id, explicitAvatar) {
      var sid = String(id === undefined || id === null ? '' : id);
      var key = String(type || 'private') + ':' + sid;
      // 模板同一头像位每次渲染会调本方法 2 次（v-if + :src），且页面上
      // 任意响应式变更都会整树重渲——findChatyAvatarCandidate 内部要
      // 线性扫 friendList/groupList 并 normalize URL，未缓存时一帧就是
      // 几百次全表扫描（点啥都卡的直接原因）。400ms 短 TTL：同一次渲染
      // 突发全部命中缓存，好友/群头像变更最多晚 400ms 生效；加载失败与
      // 重置路径在 onChatyAvatarError/resetChatyAvatarFailures 里即时
      // 清键，不受 TTL 影响。
      var cache = this._chatyAvatarUrlCache;
      if (!cache) cache = this._chatyAvatarUrlCache = {};
      var now = Date.now();
      var explicitKey = explicitAvatar ? String(explicitAvatar) : '';
      var hit = cache[key];
      if (hit && hit.expire > now && hit.explicitKey === explicitKey) return hit.url;
      var primary = this.findChatyAvatarCandidate(type, sid, explicitAvatar);
      var state = this.avatarLoadState && this.avatarLoadState[key];
      var url;
      if (!state || state.primary !== primary) url = primary || createChatyAvatarProxyUrl(sid);
      else if (state.stage === 'fallback') url = createChatyAvatarProxyUrl(sid);
      else if (state.stage === 'failed') url = '';
      else url = primary || createChatyAvatarProxyUrl(sid);
      cache[key] = { expire: now + 400, explicitKey: explicitKey, url: url };
      return url;
    },

    onChatyAvatarError: function (type, id, explicitAvatar) {
      var sid = String(id === undefined || id === null ? '' : id);
      var key = String(type || 'private') + ':' + sid;
      var primary = this.findChatyAvatarCandidate(type, sid, explicitAvatar);
      var current = this.avatarLoadState && this.avatarLoadState[key];
      var nextStage = primary && (!current || current.primary !== primary || current.stage !== 'fallback') ? 'fallback' : 'failed';
      var nextState = Object.assign({}, this.avatarLoadState || {});
      nextState[key] = { primary: primary, stage: nextStage };
      this.avatarLoadState = nextState;
      if (this._chatyAvatarUrlCache) delete this._chatyAvatarUrlCache[key];
    },

    resetChatyAvatarFailures: function (type, id) {
      if (type === undefined || id === undefined) {
        this.avatarLoadState = {};
        this._chatyAvatarUrlCache = {};
        return;
      }
      var key = String(type || 'private') + ':' + String(id);
      var nextState = Object.assign({}, this.avatarLoadState || {});
      delete nextState[key];
      this.avatarLoadState = nextState;
      if (this._chatyAvatarUrlCache) delete this._chatyAvatarUrlCache[key];
    },

    getChatyAvatarInitial: function (name) {
      var text = String(name || '').trim();
      return text ? Array.from(text)[0] : '?';
    },

    getChatyAvatarUrl: function (type, id) {
      return CHATY_AVATAR_URL + '?cache=' + id;
    },

    pushChatyDesktopNotice: function (icon, color, title, desc, chatType, chatId, incrementCount) {
      // Chaty 前台页打开时，不往桌面推送重复通知。
      if (this._chatyFgActive) return;
      if (this.chatyDesktopNoticeEnabled === false) return;

      pushDesktopNotification(this, {
        icon: icon,
        color: color,
        title: title,
        desc: desc,
        route: 'chaty',
        avatarUrl: this.getChatyAvatarUrl(chatType, chatId),
        count: parseInt(incrementCount, 10) || 1,
        _mergeKey: chatType && chatId ? chatType + '_' + chatId : '',
        suppressGlobalModal: true
      });
    },

    dismissChatyPopupNotice: function () {
      if (this.globalNotificationVisible && this.globalNotificationData && this.globalNotificationData.route === 'chaty') {
        if (typeof this.dismissGlobalNotification === 'function') {
          this.dismissGlobalNotification();
        } else {
          this.globalNotificationVisible = false;
        }
      }
    },

    openChatyPopupNotice: function () {
      this.dismissChatyPopupNotice();
      if (typeof this.openApp === 'function') this.openApp('chaty');
    },

    showChatyPopupNotice: function (title, desc, meta) {
      if (this._chatyFgActive) return;
      if (this.chatyPopupNoticeEnabled === false) return;
      var payload = {
        title: String(title || 'Chaty 新消息'),
        desc: limitChatyPopupDesc(desc || ''),
        route: 'chaty',
        icon: '💬',
        color: '#5CE0C4',
        avatarUrl: meta && meta.chatType && meta.chatId ? this.getChatyAvatarUrl(meta.chatType, meta.chatId) : '',
        count: 1
      };
      if (typeof this.handleGlobalNotificationModal === 'function') {
        this.handleGlobalNotificationModal(payload);
      } else if (typeof $falcon !== 'undefined') {
        $falcon.trigger('show_global_notification_modal', payload);
      }
    },


    chatyExtractText: function (message) {
      if (typeof message === 'string') {
        if (message.indexOf('[CQ:') < 0) return limitChatyPreviewText(message);
        return limitChatyPreviewText(message
          .replace(/\[CQ:image,[^\]]*\]/g, '[图片]')
          .replace(/\[CQ:face,[^\]]*\]/g, '[表情]')
          .replace(/\[CQ:at,qq=([^,\]]+)[^\]]*\]/g, function (_, qq) {
            return qq === 'all' ? '@全体成员' : ('@' + qq);
          })
          .replace(/\[CQ:reply,[^\]]*\]/g, '[回复]')
          .replace(/\[CQ:record,[^\]]*\]/g, '[语音]')
          .replace(/\[CQ:video,[^\]]*\]/g, '[视频]')
          .replace(/\[CQ:\w+,[^\]]*\]/g, '[消息]'));
      }
      if (Array.isArray(message)) {
        return limitChatyPreviewText(message.map(function(seg) {
          if (!seg) return '';
          var t = seg.type || '', sd = seg.data || {};
          if (t === 'text') return sd.text || '';
          if (t === 'image') return '[图片]';
          if (t === 'face') return '[表情]';
          if (t === 'at') return (sd.qq === 'all') ? '@全体成员' : ('@' + (sd.qq || ''));
          return '[' + t + ']';
        }).join(''));
      }
      return limitChatyPreviewText(String(message || ''));
    },

    chatyIsImageUrl: function(u) {
      if (!u || typeof u !== 'string') return false;
      return /^https?:\/\/.+\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(u);
    },

    chatySplitUrls: function(s) {
      var parts = [];
      var re = /https?:\/\/[^\s]+/g;
      var last = 0;
      var m;
      while ((m = re.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) parts.push({ type: 'text', text: s.slice(last, idx) });
        var url = m[0];
        if (this.chatyIsImageUrl(url)) parts.push({ type: 'image', src: url });
        else parts.push({ type: 'text', text: url });
        last = idx + url.length;
      }
      if (last < s.length) parts.push({ type: 'text', text: s.slice(last) });
      return parts;
    },

    chatyParseTextParts: function(s) {
      if (!s) return [];
      if (!hasChatyRichTextMarkers(s)) return [{ type: 'text', text: s }];
      var parts = [];
      var reCQ = /\[CHATY_MEME:([a-z0-9_-]+)\]|\[CQ:(image|at|reply),([^\]]+)\]/ig;
      var last = 0;
      var m;
      while ((m = reCQ.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) {
          var mid = s.slice(last, idx);
          var midParts = this.chatySplitUrls(mid);
          for (var i = 0; i < midParts.length; i++) parts.push(midParts[i]);
        }

        if (m[1]) {
          var meme = getChatyMemePartById(m[1]);
          if (meme) parts.push(meme);
          else parts.push({ type: 'text', text: m[0] });
          last = idx + m[0].length;
          continue;
        }

        var type = m[2];
        var paramsStr = m[3];
        var params = {};
        paramsStr.split(',').forEach(function(kv) {
          var arr = kv.split('=');
          if (arr.length >= 2) params[arr[0]] = arr.slice(1).join('=');
        });

        if (type === 'image') {
          var u = params.url || params.file || '';
          if (u.indexOf('base64://') === 0) {
            u = 'data:image/jpeg;base64,' + u.slice(9);
          }
          if (u) parts.push({ type: 'image', src: u });
          else parts.push({ type: 'text', text: '[图片]' });
        } else if (type === 'at') {
          parts.push({
            type: 'at',
            qq: params.qq || '',
            name: params.name || params.text || params.card || params.nickname || params.display || ''
          });
        } else if (type === 'reply') {
          parts.push({ type: 'reply', id: params.id || '', text: params.text || '' });
        }

        last = idx + m[0].length;
      }
      if (last < s.length) {
        var tail = s.slice(last);
        var tailParts = this.chatySplitUrls(tail);
        for (var j = 0; j < tailParts.length; j++) parts.push(tailParts[j]);
      }
      return parts;
    },

    chatyParseMessageParts: function (message) {
      if (Array.isArray(message)) {
        var arr = [];
        for (var i = 0; i < message.length; i++) {
          var seg = message[i];
          if (!seg) continue;
          var t = seg.type || '', sd = seg.data || {};
          if (t === 'text') { arr.push({ type: 'text', text: sd.text || '' }); }
          else if (t === 'image') { arr.push({ type: 'image', src: sd.url || sd.file || '' }); }
          else if (t === 'at') {
            arr.push({
              type: 'at',
              qq: String(sd.qq || ''),
              name: sd.name || sd.text || sd.card || sd.nickname || sd.display || ''
            });
          }
          else if (t === 'reply') {
            arr.push({ type: 'reply', id: String(sd.id || ''), text: sd.text || '' });
          }
          else { arr.push({ type: 'text', text: '[' + t + ']' }); }
        }
        return arr;
      }
      return [{ type: 'text', text: this.chatyExtractText(message) }];
    }
  }
};
