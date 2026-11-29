// rccws.js — Remote CC WebSocket 协议层（连接 64 服务器 cc-bridge，远程对话 Claude Code）
// 协议 v0.2：上行 {action, params, echo}，下行 {post_type, session_id, echo}
// 组织方式跟随 res/qqbot.js 惯例：导出 mixin + 纯函数工具。
// 后台模式参考 qqBgMixin：连接由 desktop.vue 的后台引擎持有，页面关闭后
// turn 继续跑，final/ask 触发桌面通知（pushDesktopNotification）。

import { pushDesktopNotification, clearDesktopNotifications } from './res/base.js';

// 通知头像：用 App 图标（桌面消息卡与全局弹窗都走 avatarUrl）。
// .js 模块里 require png 打包器不解析（全工程图片引用都在 .vue 里），
// 这里 require 会抛错被吞成空串——真实可用的 URL 由 desktop.vue 以
// rcIconUrl 注入（见 rccBgMixin/_notifyRccwsEvent），此 require 留作兜底
var RCCWS_ICON = '';
try { RCCWS_ICON = require('./res/desktop/yuanchengkongzhi.icon.png'); } catch (e) {}

// 通知头像解析：页面注入（desktop.vue data 里的 .vue require 返回值）优先，
// 模块级兜底其次；都取不到时为空串——灵动岛按 route 兜到 App 图标，
// 桌面消息卡会退化成 color 色块，所以 desktop.vue 必须注入 rcIconUrl
function rcNotifyIcon(ctx) {
  if (RCCWS_ICON) return RCCWS_ICON;
  var u = ctx && ctx.rcIconUrl;
  return typeof u === 'string' ? u : '';
}

const RCCWS_DB_KEY = 'rccws_config';
const RCCWS_SESS_STATE_KEY = 'rccws_sess_state';
const RCCWS_BG_MODE_KEY = 'rccws_background_mode';
const RCCWS_MSG_PREFIX = 'rccws_msgs_';
const RCCWS_MSG_SHARD_SIZE = 200;
const RCCWS_MSG_WINDOW_SHARDS = 2;
const RCCWS_RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 16000, 30000];
const RCCWS_PING_INTERVAL_MS = 25000;
// 半开连接看门狗（cws-client 同款）：ping 每 25s 一次，pong 超 70s 没回来 =
// TCP 半死（NAT 映射失效；服务端 ss 可见 Send-Q 积压十几小时不掉那种僵尸），
// 主动 close 换重连——等内核自己超时可能要几小时，期间帧全部黑洞
const RCCWS_PONG_STALE_MS = 70000;
// 稳定连接判定量（cws-client _stable 思路）：接满 10s 才算稳定，断开时据此
// 重置退避下标——闪断连续失败退避继续爬，稳定后的断开从 1s 重新起步
const RCCWS_STABLE_MS = 10000;
// 对齐服务端 cws config（turn_timeout=300s, ask_timeout=120s）：
// 一次 turn 可能含多次 ask 等待 + Claude 思考生成，远长于 30s。
// 2019-30s 实测服务端 turn 60~95s，超时改 360s 否则每次都伪超时。
const RCCWS_REQUEST_TIMEOUT_MS = 360000;
const RCCWS_MAX_HISTORY = 30;

function rcString(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

// 短会话 id：时间戳 base36 + 2 位随机（字母数字-）
function rcShortId(nowMs) {
  var t = Number(nowMs) || Date.now();
  var rand = Math.floor(Math.random() * 1296).toString(36);
  return t.toString(36) + rand;
}

// 压缩 ask.input 为一行摘要（对象/长文本均截断）
function rcSummarizeInput(input) {
  var text = '';
  if (input === undefined || input === null) return '';
  if (typeof input === 'string') text = input;
  else {
    try { text = JSON.stringify(input); } catch (e) { text = ''; }
  }
  text = rcString(text).replace(/\s+/g, ' ').trim();
  if (text.length > 80) text = text.slice(0, 77) + '...';
  return text;
}

// 归一化 ask 事件的 questions 结构（AskUserQuestion）
function rcNormalizeQuestions(questions) {
  if (!Array.isArray(questions)) return [];
  var out = [];
  for (var i = 0; i < questions.length; i++) {
    var q = questions[i] || {};
    if (typeof q !== 'object') continue;
    var options = [];
    var rawOptions = Array.isArray(q.options) ? q.options : [];
    for (var j = 0; j < rawOptions.length; j++) {
      var opt = rawOptions[j];
      if (typeof opt === 'string') { options.push({ label: opt, description: '' }); continue; }
      if (opt && typeof opt === 'object') {
        options.push({ label: rcString(opt.label), description: rcString(opt.description) });
      }
    }
    out.push({
      question: rcString(q.question),
      header: rcString(q.header),
      multiSelect: q.multiSelect === true,
      options: options
    });
  }
  return out;
}

// question 答复负载：answers 的 key 必须是问题原文而非 header（CLI 约定）
function rcBuildQuestionAnswers(questions, selections) {
  var answers = {};
  if (!Array.isArray(questions)) return answers;
  for (var i = 0; i < questions.length; i++) {
    var q = questions[i] || {};
    var key = rcString(q.question);
    if (!key) continue;
    var pick = Array.isArray(selections) ? selections[i] : selections;
    answers[key] = rcString(pick);
  }
  return answers;
}

// 解析 ws 帧文本；非法帧返回 null（防御性，调用方不必再 try）
function rcParseFrame(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    var frame = JSON.parse(raw);
    if (!frame || typeof frame !== 'object') return null;
    return frame;
  } catch (e) {
    return null;
  }
}

// 归一化 WS 地址：http(s):// 自动换 ws(s)://（从手机端/网页复制来的地址常带
// http 前缀），裸 host:port 补 /ws（cws 桥只在 /ws 升级），带路径的地址原样
// 保留（老服务器/反代场景不受影响）；归一化后仍非法返回 ''
function rcNormalizeWsUrl(url) {
  var u = rcString(url).trim();
  if (/^https?:\/\//i.test(u)) u = 'ws' + u.slice(4);
  if (!/^wss?:\/\//i.test(u)) return '';
  if (/^wss?:\/\/[^\/\s]+$/i.test(u)) u += '/ws';
  return u;
}

// ===== 本地消息分片持久化（参考 chaty.vue 的 meta+shard 模式）=====
// key 约定: rccws_msgs_<sessionId>_meta / rccws_msgs_<sessionId>_p<index>

function rcMsgMetaKey(sid) {
  return RCCWS_MSG_PREFIX + sid + '_meta';
}

function rcMsgShardKey(sid, index) {
  return RCCWS_MSG_PREFIX + sid + '_p' + index;
}

// 存前把中间态沉淀为终态：thinking/streaming/loading 无正文的丢，有正文的置 done
function rcNormalizeMsgForStore(m) {
  var t = rcString(m && m.text);
  var state = m && m.state;
  if ((state === 'thinking' || state === 'loading') && !t) return null;
  var out = {
    id: m && m.id ? m.id : '',
    role: m && m.role ? m.role : 'sys',
    text: t,
    state: (state === 'done' || state === 'error') ? state : 'done',
    meta: m && m.meta ? m.meta : '',
    time: m && m.time ? m.time : Date.now(),
    answered: m && m.answered === true,
    answeredLabel: m && m.answeredLabel ? m.answeredLabel : ''
  };
  if (m && m.kind) out.kind = m.kind;
  if (m && m.toolName) out.toolName = m.toolName;
  if (m && m.inputSummary) out.inputSummary = m.inputSummary;
  if (m && m.askId) out.askId = m.askId;
  if (m && Array.isArray(m.questions) && m.questions.length > 0) out.questions = m.questions;
  // 用户气泡附件（v2.0.52）：imgs 只存本地 file:// 路径串（base64 数据绝不
  // 落盘），atts 只存 {name}——重开会话缩略图/附件 chip 还原
  if (m && Array.isArray(m.imgs) && m.imgs.length > 0) {
    out.imgs = [];
    for (var ii = 0; ii < m.imgs.length && ii < 3; ii++) {
      if (typeof m.imgs[ii] === 'string' && m.imgs[ii].indexOf('file://') === 0) out.imgs.push(m.imgs[ii]);
    }
  }
  if (m && Array.isArray(m.atts) && m.atts.length > 0) {
    out.atts = [];
    for (var ai = 0; ai < m.atts.length && ai < 3; ai++) {
      if (m.atts[ai] && m.atts[ai].name) out.atts.push({ name: String(m.atts[ai].name) });
    }
  }
  return out;
}

function rcMsgShards(list) {
  var out = [];
  if (!Array.isArray(list)) return out;
  for (var i = 0; i < list.length; i += RCCWS_MSG_SHARD_SIZE) {
    out.push(list.slice(i, i + RCCWS_MSG_SHARD_SIZE));
  }
  return out;
}

function rcMsgNormalizeMeta(meta) {
  var m = meta || {};
  var ls = parseInt(m.latestShard, 10);
  // 不能写 `parseInt(...) || -1`：分片 0 是 falsy 会被当成「无历史」，
  // ≤200 条的会话（全在分片 0）本地记录就整个读不回来了
  return {
    version: 1,
    shardSize: RCCWS_MSG_SHARD_SIZE,
    latestShard: isNaN(ls) ? -1 : ls,
    totalMessages: parseInt(m.totalMessages, 10) || 0,
    updatedAt: m.updatedAt || 0
  };
}

// 读最近 N 个 shard（含更早回翻）：返回 {messages, startShard, endShard, latestShard, hasOlder}
function rcMsgReadWindow(dbase, sid, shardCount, endShardOverride) {
  var empty = { messages: [], startShard: 0, endShard: -1, latestShard: -1, hasOlder: false };
  if (!dbase || typeof dbase.read !== 'function') return empty;
  var meta;
  try { meta = rcMsgNormalizeMeta(dbase.read(rcMsgMetaKey(sid))); } catch (e) { meta = rcMsgNormalizeMeta(null); }
  if (meta.latestShard < 0) return empty;
  var end = endShardOverride === undefined || endShardOverride === null ? meta.latestShard : parseInt(endShardOverride, 10);
  if (isNaN(end) || end < 0) end = meta.latestShard;
  if (end > meta.latestShard) end = meta.latestShard;
  // 尾分片可能「名存实亡」：恰好装满一整片时 meta 曾把 latestShard 推进到
  // 下一个从未写入的分片（幻影尾），读它=空 → 误判无本地历史 → 每次切回都
  // 全量重拉。从尾部往前找最后一个真有内容的分片，latestShard 一并收缩
  // （只缩本地副本，不回写 meta——后台引擎可能正拿着旧值并行追加）
  while (end >= 0) {
    var tailShard;
    try { tailShard = dbase.read(rcMsgShardKey(sid, end)); } catch (e) { tailShard = null; }
    if (Array.isArray(tailShard) && tailShard.length) break;
    end -= 1;
  }
  if (end < 0) return empty;
  meta.latestShard = end;
  var count = parseInt(shardCount, 10);
  if (isNaN(count) || count <= 0) count = RCCWS_MSG_WINDOW_SHARDS;
  var start = Math.max(0, end - count + 1);
  var messages = [];
  for (var i = start; i <= end; i++) {
    try {
      var shard = dbase.read(rcMsgShardKey(sid, i)) || [];
      if (Array.isArray(shard)) messages = messages.concat(shard);
    } catch (e) {}
  }
  return {
    messages: messages,
    startShard: start,
    endShard: end,
    latestShard: meta.latestShard,
    totalMessages: meta.totalMessages,
    hasOlder: start > 0
  };
}

// 尾部权威定位：每次写入前从 meta + 分片实体重新推导尾部分片，绝不信任
// 调用方缓存的 shard 序号。热切换事故根因：页面（msgEndShard）、前台
// 记录器（live.shards）、后台引擎（自己的 live 实例）三写者各自缓存尾部，
// 切走再切回后缓存过期——过期 append 会把条目怼进已满的旧分片（超容）、
// meta.totalMessages 按旧视图回写（回退/错账）、同内容双 id 双录（重开
// 重复显示）。单线程同步写盘下「每次现读」即可保证追加永序，代价一次
// meta 读，可忽略。返回 {shard, len}（无历史 shard=-1）。
function rcMsgTailOf(dbase, sid) {
  var meta;
  try { meta = rcMsgNormalizeMeta(dbase.read(rcMsgMetaKey(sid))); } catch (e) { meta = rcMsgNormalizeMeta(null); }
  var end = meta.latestShard;
  // 幻影尾收缩（与 rcMsgReadWindow 同规则）：meta 指到的分片可能从未写入
  while (end >= 0) {
    var tailShard;
    try { tailShard = dbase.read(rcMsgShardKey(sid, end)); } catch (e) { tailShard = null; }
    if (Array.isArray(tailShard) && tailShard.length) break;
    end -= 1;
  }
  if (end < 0) return { shard: -1, len: 0 };
  var len = 0;
  try { var b = dbase.read(rcMsgShardKey(sid, end)); if (Array.isArray(b)) len = b.length; } catch (e) {}
  return { shard: end, len: len };
}

// 追加式落盘（本地为主力）：只把「新增」消息补进尾部分片，绝不重写/清掉
// 已有分片。写入量正比于新增条数而不是窗口大小，滚动保存不再卡顿。
// v2：尾部位置一律现读现推导（rcMsgTailOf），调用方传入的 tailShard 仅作
// 兼容参数不再采信；首块超容守卫——历史污染留下的 >200 条分片先原样封口
// 再开新片，分片恒界不变式从这里立起来。
// 返回 {shard, len} 为新的尾部位置。
// 清空某会话的全部本地分片（重建本地记录用）：分片置空、meta 归零后，
// rcMsgReadWindow 视为无历史，下次 history 全量重拉重存（修复被污染的本地盘）
function rcMsgClear(dbase, sid) {
  if (!dbase || typeof dbase.write !== 'function') return;
  var meta;
  try { meta = rcMsgNormalizeMeta(dbase.read(rcMsgMetaKey(sid))); } catch (e) { meta = rcMsgNormalizeMeta(null); }
  for (var i = 0; i <= meta.latestShard; i++) {
    try { dbase.write(rcMsgShardKey(sid, i), []); } catch (e) {}
  }
  try { dbase.write(rcMsgMetaKey(sid), {}); } catch (e) {}
}

function rcMsgAppend(dbase, sid, tailShard, messages) {
  var empty = { shard: tailShard || -1, len: 0 };
  if (!dbase || typeof dbase.write !== 'function') return empty;
  var list = Array.isArray(messages) ? messages : [];
  if (!list.length) return empty;
  // 尾部现读（不信任 tailShard——见 rcMsgTailOf 注释）
  var tail = rcMsgTailOf(dbase, sid);
  var shard = tail.shard < 0 ? 0 : tail.shard;
  var buf = [];
  if (tail.shard >= 0) {
    try {
      var b = dbase.read(rcMsgShardKey(sid, shard));
      if (Array.isArray(b)) buf = b;
    } catch (e) {}
  }
  // 历史污染守卫：旧 bug 留下的超容分片先原样封口，新条目从新片起写
  if (buf.length >= RCCWS_MSG_SHARD_SIZE) {
    try { dbase.write(rcMsgShardKey(sid, shard), buf); } catch (e) {}
    shard += 1;
    buf = [];
  }
  for (var i = 0; i < list.length; i++) {
    buf.push(list[i]);
    if (buf.length >= RCCWS_MSG_SHARD_SIZE) {
      try { dbase.write(rcMsgShardKey(sid, shard), buf); } catch (e) {}
      shard += 1;
      buf = [];
    }
  }
  // 恰好装满时 buf 已清空而 shard 已自增：真正的尾分片是前一片（有内容），
  // 不能把 latestShard 推进到从未写入的幻影片——否则读窗口看到空尾片，
  // 整个会话被当成「无本地历史」（200 条整的会话必踩：桥端 turnlog 上限也是 200）
  var tailIdx = buf.length ? shard : shard - 1;
  if (buf.length) {
    try { dbase.write(rcMsgShardKey(sid, shard), buf); } catch (e) {}
  }
  var meta;
  try { meta = rcMsgNormalizeMeta(dbase.read(rcMsgMetaKey(sid))); } catch (e) { meta = rcMsgNormalizeMeta(null); }
  meta.latestShard = Math.max(meta.latestShard, tailIdx);
  // 现读尾部推导，只涨不跌：过期视图的回写不会再把账算回去
  meta.totalMessages = Math.max(meta.totalMessages,
    tailIdx * RCCWS_MSG_SHARD_SIZE + (buf.length || RCCWS_MSG_SHARD_SIZE));
  meta.updatedAt = Date.now();
  try { dbase.write(rcMsgMetaKey(sid), meta); } catch (e) {}
  return { shard: tailIdx, len: buf.length };
}

// 尾部就地替换：流式块首存（防抖窗内半截文本）之后还会继续增长——delta 追加、
// cc_msg 权威全文、final 封口——纯追加模型下这些更新永远到不了盘上，切换会话
// 读回来就只剩首存时的半截。这里按 id 在尾部若干分片内找到旧条目就地换成最新
// 内容；没找到的（被挤出扫描窗的极旧脏块）原样返回，调用方按新条目追加，
// 载入端同 id 以后见为准。不写 meta：条数不变，latestShard/totalMessages 均不动。
function rcMsgReplaceByIds(dbase, sid, tailShard, entries) {
  var missed = [];
  if (!dbase || typeof dbase.write !== 'function' || !sid ||
      !Array.isArray(entries) || !entries.length) return missed;
  // 扫描窗从现读尾部起算（tailShard 参数仅兼容保留）：页面缓存的 msgEndShard
  // 落后于记录器/引擎的追加时，旧逻辑从过期位置往前扫，扫不到刚落的条目
  var shard = rcMsgTailOf(dbase, sid).shard;
  if (shard < 0) shard = 0;
  var pending = entries.slice(0);
  for (var s = shard; s >= 0 && s > shard - 3 && pending.length; s--) {
    var arr;
    try { arr = dbase.read(rcMsgShardKey(sid, s)); } catch (e) { arr = null; }
    if (!Array.isArray(arr) || !arr.length) continue;
    var hit = false;
    for (var i = 0; i < arr.length && pending.length; i++) {
      var old = arr[i];
      if (!old || !old.id) continue;
      for (var p = 0; p < pending.length; p++) {
        if (pending[p].id === old.id) {
          arr[i] = pending[p];
          pending.splice(p, 1);
          hit = true;
          break;
        }
      }
    }
    if (hit) {
      try { dbase.write(rcMsgShardKey(sid, s), arr); } catch (e) {}
    }
  }
  for (var m = 0; m < pending.length; m++) missed.push(pending[m]);
  return missed;
}

// ===== 实时记录器（QQ 模型核心）：连接期间所有会话的内容帧直接落本地仓 =====
// 页面看当前会话（渲染路径自己落盘），非当前会话由记录器记账；后台引擎独守
// （页面关了）时所有会话都由它记账。切换会话 = 读本地仓，零网络零补推。
const RCCWS_LOCAL_MID_KEY = 'rccws_local_mid'; // {sid: 最后已记消息 id} 水位表
const RCCWS_ASK_ANS_KEY = 'rccws_ask_ans';     // {askId: allow|deny|timeout} 提问答复

var rcLiveSeq = 0;

function rcReadLocalMid(dbase) {
  try {
    var m = dbase.read(RCCWS_LOCAL_MID_KEY);
    return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
  } catch (e) { return {}; }
}

function rcWriteLocalMid(dbase, map) {
  if (!dbase || !map) return;
  try { dbase.write(RCCWS_LOCAL_MID_KEY, map); } catch (e) {}
}

function rcReadAskAns(dbase) {
  try {
    var m = dbase.read(RCCWS_ASK_ANS_KEY);
    return (m && typeof m === 'object' && !Array.isArray(m)) ? m : {};
  } catch (e) { return {}; }
}

function rcWriteAskAns(dbase, askId, val) {
  if (!dbase || !askId || !val) return;
  try {
    var m = rcReadAskAns(dbase);
    m[askId] = val;
    var keys = Object.keys(m);
    if (keys.length > 200) {
      for (var i = 0; i < keys.length - 100; i++) delete m[keys[i]];
    }
    dbase.write(RCCWS_ASK_ANS_KEY, m);
  } catch (e) {}
}

function rcLiveNew() {
  // turns：每会话「本轮是否已录过 cc_msg」——final 封口去重的依据（见
  // rcLiveRecordFinal）。shards 尾部缓存已废弃（v2 尾部现读），留空壳兼容
  return { bufs: {}, shards: {}, timers: {}, mids: {}, asks: {}, wm: {}, turns: {} };
}

function rcLiveSeen(live, mid) {
  return !!(live && mid && live.mids[mid] === 1);
}

// 记水位（sid 最后已记消息 id）：sessions.list 实时对表用；防抖落盘。
// 顺带标记 mid 已见（当前会话渲染路径不进 rcLivePush，也走这里去重）
function rcLiveNoteMid(dbase, live, sid, mid) {
  if (!live || !sid || !mid) return;
  live.mids[mid] = 1;
  live.wm[sid] = String(mid);
  if (!live.wmTimer) {
    (function (l, d) {
      l.wmTimer = setTimeout(function () { l.wmTimer = null; rcWriteLocalMid(d, l.wm); }, 800);
    })(live, dbase);
  }
}

// 记一条成品消息（user_msg/cc_msg/tool_activity/final/ask）。
// mid/askId 去重：同一处内容的广播与后续 history 补推只落一次。
function rcLivePush(live, dbase, sid, role, fields) {
  if (!live || !sid || !role) return;
  var f = fields || {};
  var mid = f.mid ? String(f.mid) : '';
  if (mid && live.mids[mid]) return; // 同一 id 只落一次
  if (role === 'ask') {
    var askId = f.askId ? String(f.askId) : '';
    if (askId && live.asks[askId]) return;
    if (askId) live.asks[askId] = 1;
  }
  var entry = {
    id: mid || ('lv' + (++rcLiveSeq) + '_' + Date.now()),
    role: role,
    text: f.text || '',
    time: f.time || Date.now(),
    src: 'live' // 记录器补录标记：载入端接缝合并用来区分客户端半块与服务端全文
  };
  if (role === 'cc') { entry.state = f.state || 'done'; entry.meta = f.meta || ''; }
  if (role === 'ask') {
    entry.state = 'done';
    entry.kind = f.kind || 'permission';
    entry.toolName = f.toolName || '';
    entry.inputSummary = f.inputSummary || '';
    entry.questions = Array.isArray(f.questions) ? f.questions : [];
    entry.askId = f.askId || '';
    entry.answered = false;
    entry.answeredLabel = '';
  }
  var buf = live.bufs[sid] || (live.bufs[sid] = []);
  buf.push(entry);
  if (mid) rcLiveNoteMid(dbase, live, sid, mid);
  if (buf.length >= 24) { rcLiveFlush(live, dbase, sid); return entry; }
  if (!live.timers[sid]) {
    (function (l, s, d) {
      l.timers[s] = setTimeout(function () { l.timers[s] = null; rcLiveFlush(l, d, s); }, 600);
    })(live, sid, dbase);
  }
  return entry;
}

function rcLiveFlush(live, dbase, sid) {
  var buf = live.bufs[sid];
  if (!buf || !buf.length) return;
  live.bufs[sid] = [];
  if (live.timers[sid]) { clearTimeout(live.timers[sid]); live.timers[sid] = null; }
  if (!dbase) return;
  // v2：不再缓存/使用 live.shards——append 内部现读尾部，多写者乱序缓存
  // 是热切换重录事故的根因之一
  try { rcMsgAppend(dbase, sid, 0, buf); } catch (e) {}
}

function rcLiveFlushAll(live, dbase) {
  if (!live) return;
  for (var sid in live.bufs) {
    if (live.bufs[sid] && live.bufs[sid].length) rcLiveFlush(live, dbase, sid);
  }
  if (live.wmTimer) { clearTimeout(live.wmTimer); live.wmTimer = null; }
  if (live.wm && Object.keys(live.wm).length) rcWriteLocalMid(dbase, live.wm);
}

// 广播帧 → 记录器字段（页面非当前会话 / 后台引擎独守共用一份映射）
function rcLiveFrameFields(type, frame) {
  if (type === 'user_msg') {
    return { role: 'user', fields: { mid: rcString(frame.mid), text: rcString(frame.text) } };
  }
  if (type === 'cc_msg') {
    return { role: 'cc', fields: { mid: rcString(frame.mid), text: rcString(frame.text), state: 'done', meta: '' } };
  }
  if (type === 'tool_activity') {
    var brief = rcSummarizeInput(frame.brief);
    return { role: 'tool', fields: { mid: rcString(frame.mid),
      text: rcString(frame.tool) + (brief ? '：' + brief : '') } };
  }
  if (type === 'final') {
    return { role: 'cc', fields: { mid: rcString(frame.mid), text: rcString(frame.text), state: 'done', meta: '' } };
  }
  if (type === 'ask') {
    return { role: 'ask', fields: {
      askId: rcString(frame.ask_id),
      kind: rcString(frame.kind) || 'permission',
      toolName: rcString(frame.tool_name),
      inputSummary: rcSummarizeInput(frame.input),
      questions: rcNormalizeQuestions(frame.input && frame.input.questions)
    } };
  }
  return null;
}

// 答复类帧（不改内容、只改状态）：写答复映射。ask 卡片在仓里是静态的，
// 已答/超时状态由映射在载入时回放——挂起提问跨切换/跨重启仍可见可追溯
function rcLiveRecordAux(dbase, type, frame) {
  if (type === 'ask_replied') {
    rcWriteAskAns(dbase, rcString(frame.ask_id), rcString(frame.behavior) === 'allow' ? 'allow' : 'deny');
  } else if (type === 'error' && rcString(frame.code) === 'ask_timeout') {
    rcWriteAskAns(dbase, rcString(frame.ask_id), 'timeout');
  }
}

// 非当前会话的 history（连接时增量同步的回包）直接合进该会话本地仓：
// 文本对齐（与页面 onHistory 同规则：角色键 + 前缀容差 + cc 多拼一），
// 只补缺条，绝不重写已有分片。返回补了几条。
function rcStoreAlignMerge(dbase, live, sid, frame) {
  var list = (frame && Array.isArray(frame.messages)) ? frame.messages : [];
  if (!dbase || !sid || !list.length) return 0;
  // 先把防抖缓冲冲进仓再对齐：否则缓冲里同 mid 的帧会在之后定时器里再追加
  // 一遍（仓内重复）。此前这里漏了 dbase 参数，flush 一直是静默 no-op
  rcLiveFlush(live, dbase, sid);
  var win = rcMsgReadWindow(dbase, sid, 1);
  var local = win.messages || [];
  var roleOf = function (r) { return r === 'tool' ? 'tool' : (r === 'user' ? 'user' : 'cc'); };
  var keyOf = function (role, text) {
    return role === 'tool' ? rcString(text).split('：')[0].split(':')[0].trim() : rcString(text);
  };
  var baseLen = local.length;
  var p = 0;
  var appended = [];
  for (var i = 0; i < list.length; i++) {
    var item = list[i] || {};
    if (item.role === 'sys') continue;
    var text = rcString(item.text);
    if (!text) continue;
    var role = roleOf(item.role);
    var want = keyOf(role, text);
    var found = -1;
    for (var k = p; k < baseLen && k < p + 200; k++) {
      var mk = local[k];
      if (!mk || mk.role !== role) continue;
      if (keyOf(role, mk.text) === want) { found = k; break; }
      if (role === 'cc' && want.length >= 8) {
        var lt = rcString(mk.text);
        if (lt.length >= 8 && (lt.slice(0, want.length) === want || want.slice(0, lt.length) === lt)) { found = k; break; }
      }
    }
    if (found >= 0) { p = found + 1; continue; }
    if (role === 'cc') {
      var acc = '', cnt = 0, joined = -1;
      for (var k2 = p; k2 < baseLen && k2 < p + 200 && cnt < 6; k2++) {
        var mk2 = local[k2];
        if (!mk2 || mk2.role !== 'cc') continue;
        acc += rcString(mk2.text); cnt += 1;
        if (acc === text) { joined = k2; break; }
        if (acc.length >= text.length) break;
      }
      if (joined >= 0) { p = joined + 1; continue; }
    }
    var mid = rcString(item.id);
    if (mid && rcLiveSeen(live, mid)) continue;
    var e = { id: mid || ('hs' + Date.now() + '_' + i),
              role: role, text: text,
              time: Number(item.ts) ? Number(item.ts) * 1000 : Date.now() };
    if (role === 'cc') { e.state = 'done'; e.meta = ''; }
    appended.push(e);
    local.push(e);
  }
  if (appended.length) {
    // 尾部现读（tailShard 参数只是兼容壳）：不再回写 live.shards 缓存
    try { rcMsgAppend(dbase, sid, 0, appended); } catch (e2) {}
  }
  if (live && frame.last_mid) rcLiveNoteMid(dbase, live, sid, String(frame.last_mid));
  return appended.length;
}

// final 帧 meta（用量摘要，与页面 fmtUsage 同式；记录器侧自算，不依赖页面）
function rcFinalMetaFromFrame(frame) {
  var usage = frame && frame.usage && typeof frame.usage === 'object' ? frame.usage : null;
  var parts = [];
  if (usage && usage.output_tokens) parts.push('↑' + usage.output_tokens);
  if (usage && usage.reasoning_tokens) parts.push('●' + usage.reasoning_tokens);
  if (usage && usage.input_tokens) parts.push('↓' + usage.input_tokens);
  if (frame && frame.cost_usd) parts.push('$' + Number(frame.cost_usd).toFixed(4));
  return parts.join('  ');
}

// final 封口（v3：永不丢弃）。桥端 _handleResult 先把收尾正文 flush 成
// cc_msg 再发 final——final.mid == 收尾 cc_msg.mid（同 id），但 final.text
// = obj.result，经常 ⊋ cc_msg 各段并集（工具后的收尾正文可能只有 final 带）。
// v2「本轮录过 cc 就不录 final」直接把多出的正文丢了（切换后记录不完整
// 事故，80% 命中）。v3 规则：
// ① mid 已见（撞收尾 cc_msg）→ 把那条条目【就地升级】为全文：缓冲里改
//    文本；已冲盘走 rcMsgReplaceByIds 同 id 替换——同一位置补全，零重复
// ② mid 未见 → 照常 push 一条（gap 兜底：可能整轮只有 final 带正文）；
//    与分段的重复交给载入端子串包含合并吸收
// ③ 无正文 → 只抬水位
function rcLiveRecordFinal(dbase, live, sid, frame) {
  var text = rcString(frame.text);
  var fmid = rcString(frame.mid);
  live.turns[sid] = false; // 轮边界：后续 cc_msg 属于下一轮
  if (!text) {
    if (fmid) rcLiveNoteMid(dbase, live, sid, fmid);
    return;
  }
  var meta = rcFinalMetaFromFrame(frame);
  if (fmid && rcLiveSeen(live, fmid)) {
    var hit = false;
    var buf = live.bufs[sid];
    if (buf) {
      for (var i = buf.length - 1; i >= 0; i--) {
        if (buf[i] && buf[i].id === fmid) {
          buf[i].text = text; buf[i].state = 'done'; buf[i].meta = meta;
          hit = true; break;
        }
      }
    }
    if (!hit && dbase) {
      var missed = rcMsgReplaceByIds(dbase, sid, 0, [{
        id: fmid, role: 'cc', text: text, state: 'done', meta: meta, time: Date.now()
      }]);
      hit = missed.length === 0;
    }
    if (hit) return; // 就地升级成功：全文已落该位，不重复入列
  }
  rcLivePush(live, dbase, sid, 'cc', { mid: fmid, text: text, state: 'done', meta: meta });
}

// 统一入口：一条会话事件帧落仓（内容帧记账 / history 合并）
function rcLiveRecordFrame(dbase, live, sid, type, frame) {
  if (!live || !sid || !dbase) return;
  if (type === 'history') { rcStoreAlignMerge(dbase, live, sid, frame); return; }
  if (type === 'final') { rcLiveRecordFinal(dbase, live, sid, frame); return; }
  if (type === 'user_msg') live.turns[sid] = false; // 新轮开始：cc 记账重新起算
  var f = rcLiveFrameFields(type, frame);
  if (!f) return;
  var entry = rcLivePush(live, dbase, sid, f.role, f.fields);
  if (f.role === 'cc' && entry) live.turns[sid] = true;
}

const rccwsMixin = {
  data: function () {
    return {
      rcToken: '',
      rcWsUrl: '',
      rcWsConnected: false,
      rcWsState: 'idle', // idle | connecting | connected | reconnecting | auth_error | network_error | stopped
      rcStatusMessage: '',
      rcSessionId: '',
      rcSessionHistory: [],
      rcChannel: '',
      // 渠道 → 绑定模型的本地映射（'' = 机器默认渠道）：切换渠道时自动带上，
      // 也让「切换模型」优先用绑定值而非渠道配置的默认模型
      rcChannelModels: {},
      // 渠道 → 上游拉取到的模型列表缓存（channel.models），点行绑定
      rcModelLists: {},
      // UI 偏好：消息区左右内边距 / 工具行边框开关（默认 = 现有样式）
      rcUiPadX: 50,
      rcUiToolFrame: true,
      rcWs: null,
      rcGeneration: 0,
      rcManualStop: true,
      rcRetryIndex: 0,
      rcConnectTimer: null,
      rcReconnectTimer: null,
      rcPollTimer: null,
      rcPingTimer: null,
      rcEchoSeq: 0,
      rcPendingEcho: {},
      autoAllowPermissions: false,
      backgroundMode: false,
      _rcBgSyncActive: false,
      _rcBgMsgHandler: null,
      _rcBgStateHandler: null,
      $rccwsBridge: null,
      $rccwsFetch: null,
      $rccwsDbase: null
    };
  },

  methods: {
    initRccwsBridge: function (externalBridge) {
      var M = externalBridge || null;
      if (!M) { try { M = require('bridge'); } catch (e) {} }
      if (!M && typeof bridge !== 'undefined') M = bridge;
      if (M) {
        var actualM = M.default ? M.default : M;
        this.$rccwsBridge = actualM;
        this.$rccwsFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch : null;
        this.$rccwsDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                          : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase : null;
      }
    },

    loadRccwsSettings: function () {
      if (!this.$rccwsDbase) return;
      this.loadBackgroundMode();
      try {
        var saved = this.$rccwsDbase.read(RCCWS_DB_KEY);
        if (saved && typeof saved === 'object') {
          if (saved.token) this.rcToken = rcString(saved.token);
          if (saved.wsUrl) this.rcWsUrl = rcString(saved.wsUrl) || '';
          if (saved.currentSession) this.rcSessionId = rcString(saved.currentSession);
          if (Array.isArray(saved.history)) this.rcSessionHistory = saved.history.slice(0, RCCWS_MAX_HISTORY);
          if (saved.autoAllowPermissions === true) this.autoAllowPermissions = true;
          // 置顶会话列表（v2.0.53）：数组持久化，orderedSessionHistory 消费
          if (Array.isArray(saved.sessTopList)) this.rcSessTopList = saved.sessTopList.slice(0);
          if (saved.channel) this.rcChannel = rcString(saved.channel);
          if (saved.channelModels && typeof saved.channelModels === 'object' && !Array.isArray(saved.channelModels)) {
            this.rcChannelModels = saved.channelModels;
          }
          if (saved.channelModelLists && typeof saved.channelModelLists === 'object' && !Array.isArray(saved.channelModelLists)) {
            this.rcModelLists = saved.channelModelLists;
          }
          var uiPad = parseInt(saved.uiPadX, 10);
          if (!isNaN(uiPad)) this.rcUiPadX = Math.min(120, Math.max(16, uiPad));
          if (saved.uiToolFrame !== undefined) this.rcUiToolFrame = saved.uiToolFrame === true;
        }
      } catch (e) {}
      // 后台模式：页面只做同步，连接由 desktop 后台引擎持有
      if (this.backgroundMode) this._startBgSync();
    },

    // ===== 后台模式（前台页侧同步，参考 qqbot._startBgSync）=====
    saveBackgroundMode: function () {
      if (!this.$rccwsDbase) return;
      try { this.$rccwsDbase.write(RCCWS_BG_MODE_KEY, this.backgroundMode === true); } catch (e) {}
    },

    loadBackgroundMode: function () {
      if (!this.$rccwsDbase) return;
      try { this.backgroundMode = this.$rccwsDbase.read(RCCWS_BG_MODE_KEY) === true; } catch (e) {}
    },

    _startBgSync: function () {
      if (this._rcBgSyncActive) return;
      this._rcBgSyncActive = true;
      var self = this;
      this._rcBgMsgHandler = function (e) {
        var payload = e.data || e;
        if (payload && payload.type === 'frame' && payload.frame) self.handleRccwsFrame(payload.frame);
      };
      this._rcBgStateHandler = function (e) {
        var payload = e.data || e;
        if (payload) self._handleBgStateChange(payload);
      };
      if (typeof $falcon !== 'undefined') {
        $falcon.on('rccws_bg_msg', this._rcBgMsgHandler);
        $falcon.on('rccws_bg_state', this._rcBgStateHandler);
      }
      this._notifyBgEngine('fg_opened', {});
      // 连接在引擎手里也不影响对表：一次性增量同步（接管当前会话 + 补齐
      // 各会话水位之后的离线内容），之后靠转发帧实时记账，切换零网络
      if (this.rcSessionId) {
        this._rcLiveInit();
        this.rcSend('sessions.sync', { marks: this._rcMidMap(), attach: this.rcSessionId });
      }
    },

    _stopBgSync: function () {
      if (!this._rcBgSyncActive) return;
      this._rcBgSyncActive = false;
      if (typeof $falcon !== 'undefined') {
        if (this._rcBgMsgHandler) {
          try { $falcon.off('rccws_bg_msg', this._rcBgMsgHandler); } catch (e) {}
          this._rcBgMsgHandler = null;
        }
        if (this._rcBgStateHandler) {
          try { $falcon.off('rccws_bg_state', this._rcBgStateHandler); } catch (e) {}
          this._rcBgStateHandler = null;
        }
      }
      this._notifyBgEngine('fg_closed', {});
    },

    _notifyBgEngine: function (action, data) {
      if (typeof $falcon !== 'undefined') {
        $falcon.trigger('rccws_bg_command', { action: action, data: data || {} });
      }
    },

    _handleBgStateChange: function (payload) {
      if (payload.connected !== undefined) {
        // 后台模式也要走生命周期边沿：引擎连上/断开时触发前台钩子
        // （onRccwsConnected 里的对表/拉流水/轮询启动），否则后台已连上时
        // 打开页面永远不拉 kx.history、不起 sessions.list 轮询
        var was = this.rcWsConnected === true;
        var now = payload.connected === true;
        this.rcWsConnected = now;
        this.rcWsState = payload.state || (now ? 'connected' : 'reconnecting');
        if (!was && now) this.onRccwsConnected();
        else if (was && !now) {
          // 引擎断线：前台挂起的等待器（经引擎转发的 kx.chat/渠道操作）同样
          // 立即结算，不等伪超时
          this._rcReleaseWaiters('disconnected', '后台连接已断开');
          this.onRccwsDisconnected();
        }
      }
      if (payload.statusMessage !== undefined) this.rcStatusMessage = payload.statusMessage || '';
    },

    // ===== 实时记录器（页面侧）：非当前会话内容帧实时落仓 + 水位维护 =====
    _rcLiveInit: function () {
      if (this._rcLive) return;
      this._rcLive = rcLiveNew();
      this._rcLive.wm = rcReadLocalMid(this.$rccwsDbase);
    },
    _rcMidMap: function () {
      this._rcLiveInit();
      if (!this._rcLive.wm) this._rcLive.wm = {};
      return this._rcLive.wm;
    },
    _rcNoteMid: function (sid, mid) {
      if (!sid || !mid) return;
      this._rcLiveInit();
      rcLiveNoteMid(this.$rccwsDbase, this._rcLive, sid, String(mid));
    },

    saveRccwsSettings: function () {
      if (!this.$rccwsDbase) return;
      try {
        this.$rccwsDbase.write(RCCWS_DB_KEY, {
          token: this.rcToken,
          wsUrl: this.rcWsUrl,
          currentSession: this.rcSessionId,
          history: (this.rcSessionHistory || []).slice(0, RCCWS_MAX_HISTORY),
          autoAllowPermissions: this.autoAllowPermissions === true,
          sessTopList: (this.rcSessTopList || []).slice(0),
          channel: this.rcChannel || '',
          channelModels: this.rcChannelModels || {},
          channelModelLists: this.rcModelLists || {},
          uiPadX: this.rcUiPadX,
          uiToolFrame: this.rcUiToolFrame === true
        });
      } catch (e) {}
    },

    rcToast: function (msg) {
      try {
        var falcon = typeof $falcon === 'undefined' ? null : $falcon;
        if (falcon && typeof falcon.toast === 'function') falcon.toast(rcString(msg));
        else if (this.rcModal && typeof this.rcModal.toast === 'function') this.rcModal.toast({ message: rcString(msg) });
      } catch (e) {}
    },

    // ===== 连接管理 =====

    rcConnect: function () {
      // 地址归一化：http(s):// 换 ws(s)://、裸 host 补 /ws；归一化失败才报错
      var url = rcNormalizeWsUrl(this.rcWsUrl);
      if (!url) {
        this.rcWsState = 'stopped';
        this.rcStatusMessage = '地址必须以 ws:// 或 wss:// 开头';
        return;
      }
      if (!rcString(this.rcToken).trim()) {
        this.rcWsState = 'stopped';
        this.rcStatusMessage = '请先填写 token';
        return;
      }
      this.rcWsUrl = url;
      this.saveRccwsSettings();
      // 后台模式：连接由 desktop 后台引擎持有，把最新配置推给引擎去连
      if (this.backgroundMode) {
        this.rcWsState = 'connecting';
        this.rcStatusMessage = '';
        this._notifyBgEngine('connect', { wsUrl: url, rcToken: rcString(this.rcToken).trim() });
        return;
      }
      if (!this.$rccwsFetch || !this.$rccwsFetch.WebSocket) this.initRccwsBridge();
      if (!this.$rccwsFetch || !this.$rccwsFetch.WebSocket) {
        this.rcWsState = 'network_error';
        this.rcStatusMessage = 'WebSocket 组件不可用';
        return;
      }
      this.rcDisconnect(false);
      var fullUrl = url + (url.indexOf('?') > -1 ? '&' : '?') + 'token=' + encodeURIComponent(rcString(this.rcToken).trim());
      this.rcManualStop = false;
      this.rcWsState = this.rcRetryIndex > 0 ? 'reconnecting' : 'connecting';
      this.rcStatusMessage = '';
      var generation = ++this.rcGeneration;
      try {
        this.rcWs = new this.$rccwsFetch.WebSocket(fullUrl, [], { verifySSL: false });
        this.rcWsConnected = false;
        this.rcAttachWsEvents();
        var self = this;
        this.rcConnectTimer = setTimeout(function () {
          self.rcConnectTimer = null;
          if (generation !== self.rcGeneration || self.rcWsConnected) return;
          self.rcStatusMessage = '连接超时';
          self.rcDisconnect(false);
          self.rcScheduleReconnect();
        }, 10000);
      } catch (e) {
        this.rcWsState = 'network_error';
        this.rcStatusMessage = '无法创建连接';
        this.rcScheduleReconnect();
      }
    },

    rcAttachWsEvents: function () {
      if (!this.rcWs) return;
      var self = this;
      if (typeof this.rcWs.setEventCallback === 'function') {
        this.rcWs.setEventCallback(function (events) { self.rcConsumeWsEvents(events); });
        return;
      }
      // 旧版桥无 setEventCallback 时退回轮询（跟随 qqbot 惯例）
      this.rcPollTimer = setInterval(function () { self.rcPollWs(); }, 80);
    },

    rcConsumeWsEvents: function (events) {
      if (!this.rcWs) return;
      try {
        var list = events || [];
        for (var i = 0; i < list.length; i++) this.rcHandleWsEvent(list[i]);
        var st = this.rcWs.getReadyState();
        if (st === 1 && !this.rcWsConnected) this.rcMarkConnected();
        else if (st === 3 && this.rcWsConnected) { this.rcWsConnected = false; this.rcHandleClosed(); }
      } catch (e) {}
    },

    rcPollWs: function () {
      if (!this.rcWs) return;
      try {
        var events = this.rcWs.poll() || [];
        for (var i = 0; i < events.length; i++) this.rcHandleWsEvent(events[i]);
        var st = this.rcWs.getReadyState();
        if (st === 1 && !this.rcWsConnected) this.rcMarkConnected();
        else if (st === 3 && this.rcWsConnected) { this.rcWsConnected = false; this.rcHandleClosed(); }
      } catch (e) {}
    },

    rcMarkConnected: function () {
      if (this.rcConnectTimer) { clearTimeout(this.rcConnectTimer); this.rcConnectTimer = null; }
      this.rcWsConnected = true;
      this.rcWsState = 'connected';
      this.rcStatusMessage = '';
      // 看门狗基准：open 即视作收到 pong；稳定起点同时记录（断开时够 10s
      // 才重置退避下标，闪断连续失败让退避继续爬升——cws-client _stable）
      this._rcLastPongAt = Date.now();
      this._rcConnectedAt = Date.now();
      this.rcStartPing();
      this.onRccwsConnected();
    },

    rcHandleWsEvent: function (evt) {
      if (!evt) return;
      if (evt.type === 'open') { if (!this.rcWsConnected) this.rcMarkConnected(); return; }
      if (evt.type === 'error') {
        this.rcStatusMessage = 'WebSocket 握手或网络错误';
        return;
      }
      if (evt.type === 'close') {
        this.rcWsConnected = false;
        var code = Number(evt.code) || 0;
        if (code === 1008 || code === 4001 || code === 4003 || code === 401 || code === 403) {
          this.rcWsState = 'auth_error';
          this.rcStatusMessage = '服务端拒绝令牌';
          this.rcManualStop = true;
          this.rcDisconnect(false);
        } else {
          this.rcHandleClosed();
        }
        return;
      }
      if (evt.type === 'message' && evt.data) {
        var frame = rcParseFrame(evt.data);
        if (!frame) { console.log('[rccws] bad frame ignored'); return; }
        if (frame.post_type === 'pong') this._rcLastPongAt = Date.now();
        this.handleRccwsFrame(frame);
      }
    },

    rcHandleClosed: function () {
      if (this.rcManualStop) return;
      if (this.backgroundMode) return; // 后台模式：连接归引擎管，状态以引擎推送为准
      // 断开即结算在途等待器（cws-client 同款）：挂着的 echo 一律合成 error 帧
      // 走正常分发，kx.chat/渠道操作立刻收口，不再等 5-6 分钟伪超时；结果由
      // 重连后的 sessions.sync 增量 + kx.history 对账补回
      this._rcReleaseWaiters('disconnected', '连接已断开');
      // 稳定连接（>=10s）后的断开才重置退避下标
      if (this._rcConnectedAt && Date.now() - this._rcConnectedAt >= RCCWS_STABLE_MS) this.rcRetryIndex = 0;
      if (this.rcWsState !== 'auth_error') this.rcWsState = 'network_error';
      this.rcStopPing();
      // 断线生命周期回调：停轮询/卡西诚实收口（不封口流式块——重连后由
      // session_ready 的 turn_active 定夺，可能在服务端还在跑）
      this.onRccwsDisconnected();
      this.rcScheduleReconnect();
    },

    rcScheduleReconnect: function () {
      if (this.backgroundMode) return; // 后台模式由引擎负责重连
      if (this.rcManualStop || !this.rcWsUrl || this.rcReconnectTimer) return;
      var delay = RCCWS_RECONNECT_DELAYS[Math.min(this.rcRetryIndex, RCCWS_RECONNECT_DELAYS.length - 1)];
      this.rcRetryIndex += 1;
      this.rcWsState = 'reconnecting';
      this.rcStatusMessage = Math.round(delay / 1000) + 's 后重连';
      var generation = this.rcGeneration;
      var self = this;
      this.rcReconnectTimer = setTimeout(function () {
        self.rcReconnectTimer = null;
        if (generation !== self.rcGeneration || self.rcManualStop) return;
        self.rcConnect();
      }, delay);
    },

    rcDisconnect: function (manual) {
      // 后台模式：前台不持有 socket；手动断开 = 让后台引擎停连接
      if (this.backgroundMode && manual !== false) {
        this._notifyBgEngine('disconnect', {});
        return;
      }
      if (manual !== false) {
        this.rcManualStop = true;
        this.rcWsState = 'stopped';
        this.rcGeneration++;
      }
      // 旧 socket 的等待器随连接一起死：换连接重建（rcConnect 开头的拆线）或
      // 彻底断开，挂着的 echo 都不可能再等到回包
      this._rcReleaseWaiters('disconnected', manual !== false ? '已断开连接' : '连接已断开');
      if (this.rcConnectTimer) { clearTimeout(this.rcConnectTimer); this.rcConnectTimer = null; }
      if (this.rcReconnectTimer) { clearTimeout(this.rcReconnectTimer); this.rcReconnectTimer = null; }
      this.rcStopPing();
      if (this.rcPollTimer) { clearInterval(this.rcPollTimer); this.rcPollTimer = null; }
      // 先摘引用再 close：close 可能同步派发 close 事件（含看门狗主动拆线
      // 场景），rcConsumeWsEvents 以 rcWs 为空挡掉，钩子只走本路径一次
      var oldWs = this.rcWs;
      this.rcWs = null;
      this.rcWsConnected = false;
      if (oldWs) {
        try { oldWs.close(); } catch (e) {}
        try { if (typeof oldWs.destroy === 'function') oldWs.destroy(); } catch (e) {}
      }
      if (manual !== false) this.onRccwsDisconnected();
    },

    // ===== 心跳 =====

    rcStartPing: function () {
      this.rcStopPing();
      var self = this;
      this.rcPingTimer = setInterval(function () {
        if (!self.rcWsConnected) return;
        // 看门狗先于 ping：pong 断供超窗 = 半开连接，主动拆线换重连；僵尸
        // 必然是稳定连接，退避归零（马上 1s 重连）
        if (self._rcLastPongAt && Date.now() - self._rcLastPongAt > RCCWS_PONG_STALE_MS) {
          self.rcStatusMessage = '连接失去响应，重连中';
          self.rcRetryIndex = 0;
          self.rcDisconnect(false); // rcWs 置空后不会再有 close 事件，钩子显式补
          self.onRccwsDisconnected();
          self.rcScheduleReconnect();
          return;
        }
        self.rcSend('ping', {});
      }, RCCWS_PING_INTERVAL_MS);
    },

    rcStopPing: function () {
      if (this.rcPingTimer) { clearInterval(this.rcPingTimer); this.rcPingTimer = null; }
    },

    // ===== 帧收发（echo 关联）=====

    rcSend: function (action, params) {
      var frame = { action: action, params: params || {}, echo: '' };
      this.rcEchoSeq += 1;
      var echo = 'e' + this.rcEchoSeq;
      frame.echo = echo;
      if (this.backgroundMode) {
        // 后台模式：帧交给 desktop 后台引擎发送（下行帧由引擎转回前台）；
        // ping 由引擎心跳负责，前台不再发。引擎断连时转发=静默丢弃
        // （气泡挂着、桥端永远收不到），必须和直连路径一样诚实返回失败
        if (action === 'ping') return '';
        if (!this.rcWsConnected) return '';
        this._notifyBgEngine('ws_send', { data: frame });
      } else {
        if (!this.rcWs || !this.rcWsConnected) return '';
        try {
          this.rcWs.send(JSON.stringify(frame));
        } catch (e) {
          return '';
        }
      }
      if (action !== 'ping') {
        var self = this;
        this.rcPendingEcho[echo] = {
          action: action,
          timer: setTimeout(function () {
            delete self.rcPendingEcho[echo];
            self.onRccwsRequestTimeout(action, echo);
          }, RCCWS_REQUEST_TIMEOUT_MS)
        };
      }
      return echo;
    },

    // 断线释放全部 echo 等待器：每个挂起请求合成一条 {post_type:'error',
    // code:'disconnected'} 帧走 handleRccwsFrame 正常分发（kx 回合收口、
    // 渠道操作复位都在页面 onError 里按 code 分流）。在跑的 CC 轮不动——
    // REAP_ON_DETACH 关，服务端大概率还在跑，重连 session_ready 定夺
    _rcReleaseWaiters: function (code, message) {
      var keys = Object.keys(this.rcPendingEcho || {});
      if (!keys.length) return;
      for (var i = 0; i < keys.length; i++) this.rcClearPendingEcho(keys[i]);
      if (typeof this.handleRccwsFrame !== 'function') return;
      for (var j = 0; j < keys.length; j++) {
        try {
          this.handleRccwsFrame({ post_type: 'error', echo: keys[j], code: code, message: message });
        } catch (e) {}
      }
    },

    rcClearPendingEcho: function (echo) {
      var entry = this.rcPendingEcho[echo];
      if (entry) {
        if (entry.timer) clearTimeout(entry.timer);
        delete this.rcPendingEcho[echo];
      }
    },

    rcClearAllPending: function () {
      var keys = Object.keys(this.rcPendingEcho || {});
      for (var i = 0; i < keys.length; i++) this.rcClearPendingEcho(keys[i]);
    }
  }
};

// ============================================================================
// 2. 后台引擎 Mixin（给 desktop.vue 使用，参考 qqBgMixin）
// 前台页开启后台模式后：连接由桌面持有，页面关闭/合盖后 turn 继续跑，
// final / ask 事件转桌面通知；前台打开时帧全量转发、通知自动清除。
// ============================================================================
export const rccBgMixin = {
  data: function () {
    return {
      rcBgEnabled: false,
      rcBgConnected: false,
      rcBgState: 'idle',
      rcBgStatusMessage: '',
      rcBgConnectTimer: null,
      rcBgReconnectTimer: null,
      rcBgWsTimer: null,
      rcBgPingTimer: null,
      rcBgRetryIndex: 0,
      rcBgGeneration: 0,
      rcBgManualStop: false,
      rcBgUnread: 0,
      _rcFgActive: false,
      _rcBgPushBound: false,
      $rcBgShell: null
    };
  },
  beforeDestroy: function () {
    this.stopRccwsBackground();
    // 引擎销毁前把实时仓冲盘（防抖缓冲可能还有未落条目）+ 水位落盘
    try { rcLiveFlushAll(this._rcLiveRec, this.$rcBgDbase); } catch (e) {}
    if (typeof $falcon !== 'undefined' && this._rcBgCmdHandler) {
      try { $falcon.off('rccws_bg_command', this._rcBgCmdHandler); } catch (e) {}
      this._rcBgCmdHandler = null;
    }
  },
  methods: {
    initRccwsBackground: function (bridgeModule) {
      if (!bridgeModule) return;
      var actualM = bridgeModule.default ? bridgeModule.default : bridgeModule;
      this.$rcBgDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                      : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase : null;
      this.$rcBgFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch : null;
      this.$rcBgShell = actualM.Shell || null;
      if (!this.$rcBgDbase) return;
      try { this.rcBgEnabled = this.$rcBgDbase.read(RCCWS_BG_MODE_KEY) === true; } catch (e) {}
      if (this.rcBgEnabled) this.startRccwsBackground();
      if (typeof $falcon !== 'undefined') {
        var self = this;
        this._rcBgCmdHandler = function (e) { self.handleRccwsBgCommand(e); };
        $falcon.on('rccws_bg_command', this._rcBgCmdHandler);
      }
    },

    handleRccwsBgCommand: function (e) {
      var payload = e.data || e;
      if (!payload || !payload.action) return;
      var d = payload.data || {};
      if (payload.action === 'enable_bg') {
        this.rcBgEnabled = true;
        this._writeBgMode(true);
        this.startRccwsBackground();
      } else if (payload.action === 'disable_bg') {
        this.rcBgEnabled = false;
        this._writeBgMode(false);
        this.stopRccwsBackground();
      } else if (payload.action === 'connect') {
        this.rcBgEnabled = true;
        this._writeBgMode(true);
        // 前台把最新配置推过来（设置页可能刚改过地址/令牌）；有变化才落盘
        var config = {};
        try { config = this.$rcBgDbase.read(RCCWS_DB_KEY) || {}; } catch (err) {}
        var cfgChanged = false;
        if (d.wsUrl && config.wsUrl !== d.wsUrl) { config.wsUrl = d.wsUrl; cfgChanged = true; }
        if (d.rcToken !== undefined && config.token !== d.rcToken) { config.token = d.rcToken; cfgChanged = true; }
        if (cfgChanged) {
          try { this.$rcBgDbase.write(RCCWS_DB_KEY, config); } catch (err) {}
        }
        // 连接健康且配置没变就不重启：每次打开页面都重建连接会让桥端 takeover
        // 重放两轮（系统提示翻倍、未答复 ask 重发→重复通知）
        if (this.rcBgConnected && !cfgChanged) {
          this._pushRccwsStateToFg();
          return;
        }
        this.startRccwsBackground();
      } else if (payload.action === 'disconnect') {
        this.stopRccwsBackground();
      } else if (payload.action === 'ws_send') {
        if (this.rcBgWs && this.rcBgConnected && d.data) {
          try { this.rcBgWs.send(JSON.stringify(d.data)); } catch (err) {}
        } else if (d.data) {
          // 静默丢弃 = 前台以为发出去了（气泡挂着、桥端永远收不到、6 分钟后
          // 才伪超时）。原样回一条带 echo 的 error 帧走下行通道，页面立刻按
          // 发送失败处理；顺带把真实连接态推回去（页面镜像可能已失灵）
          this._pushRccwsStateToFg();
          if (typeof $falcon !== 'undefined') {
            $falcon.trigger('rccws_bg_msg', { type: 'frame', frame: {
              post_type: 'error', echo: rcString(d.data.echo),
              code: 'bg_disconnected', message: '后台连接未就绪，消息未发出'
            } });
          }
        }
      } else if (payload.action === 'fg_opened') {
        this._rcFgActive = true;
        // 会话状态所有权交给页面：丢掉引擎缓存，页面写盘后引擎下次从哪里读
        this._invalidateRccwsSessMem();
        this.clearRccwsDesktopMessages();
        this._pushRccwsStateToFg();
      } else if (payload.action === 'fg_closed') {
        this._rcFgActive = false;
        this._rcFgActiveSid = ''; // 前台关了：回到「所有会话事件都推」的后台模式
        // 页面退出前刚把它的 rcSessState 写进盘：失效缓存，独守时重读页面版本
        this._invalidateRccwsSessMem();
      } else if (payload.action === 'set_active') {
        // 前台正在查看的会话：该会话的帧只转发不推通知，其他会话照推
        this._rcFgActiveSid = rcString(d.sid);
      }
    },

    _writeBgMode: function (val) {
      if (!this.$rcBgDbase) return;
      try { this.$rcBgDbase.write(RCCWS_BG_MODE_KEY, val === true); } catch (e) {}
    },

    clearRccwsDesktopMessages: function () {
      this.rcBgUnread = 0;
      clearDesktopNotifications(this, 'rccws');
    },

    // ===== 每会话状态（会话列表「运行中 / 未读」标记，本地持久化）=====
    // chaty 的 chatList 同款思路：后台引擎独守时维护，前台页打开时读取展示
    _readRccwsSessState: function () {
      // ★ v2.0.88：进程内缓存。旧实现每帧都 $rcBgDbase.read()——Datas.read 虽然
      // 内存有缓存，但每次都要 BSON→JSValue 全量反序列化一份新对象；流式时
      // delta/thinking 每帧一次，后台挂机打游戏直接把设备拖到 1 帧甚至死机。
      // 缓存只在页面开/关、后台连接启停这几个边沿失效（见 _invalidateRccwsSessMem），
      // 与页面侧「rcSessState 内存态 + 去抖落盘」同构。
      if (this._rcSessMem) return this._rcSessMem;
      var st = {};
      try { st = this.$rcBgDbase.read(RCCWS_SESS_STATE_KEY) || {}; } catch (e) {}
      if (!st || typeof st !== 'object' || Array.isArray(st)) st = {};
      this._rcSessMem = st;
      return st;
    },
    _invalidateRccwsSessMem: function () {
      this._rcSessMem = null;
    },
    _writeRccwsSessState: function (st) {
      if (!this.$rcBgDbase) return;
      this._rcSessMem = st;
      try { this.$rcBgDbase.write(RCCWS_SESS_STATE_KEY, st); } catch (e) {}
    },
    _markRccwsSess: function (sid, patch, bumpUnread) {
      if (!sid) return;
      var st = this._readRccwsSessState();
      var e = st[sid];
      if (!e) { e = { running: false, unread: 0, lastText: '', lastTime: 0 }; st[sid] = e; }
      // 逐字段比较（不再 Object.assign 整份拷贝）：流式期这条路径每帧都走，
      // 只做基本类型比较，状态没变就直接返回——不读盘、不分配对象、不写盘。
      var ch = false;
      if (patch && patch.running !== undefined) {
        var run = patch.running === true;
        if (e.running !== run) { e.running = run; ch = true; }
      }
      if (patch && patch.lastText !== undefined) {
        var lt = patch.lastText;
        if (e.lastText !== lt) { e.lastText = lt; ch = true; }
        e.lastTime = Date.now();
      }
      if (patch && patch.remark !== undefined) {
        var rk = rcString(patch.remark);
        if (e.remark !== rk) { e.remark = rk; ch = true; }
      }
      if (bumpUnread) { e.unread = (parseInt(e.unread, 10) || 0) + 1; ch = true; }
      if (!ch) return;
      this._writeRccwsSessState(st);
    },

    _pushRccwsStateToFg: function () {
      if (!this._rcFgActive || typeof $falcon === 'undefined') return;
      $falcon.trigger('rccws_bg_state', {
        connected: this.rcBgConnected,
        state: this.rcBgState,
        statusMessage: this.rcBgStatusMessage
      });
    },

    startRccwsBackground: function () {
      if (!this.$rcBgFetch || !this.$rcBgDbase) {
        this.rcBgState = 'network_error';
        this.rcBgStatusMessage = '后台连接组件不可用';
        return;
      }
      this.stopRccwsBackground(false);
      this._invalidateRccwsSessMem(); // 新连接重新读一次盘上的会话状态

      var config = {};
      try { config = this.$rcBgDbase.read(RCCWS_DB_KEY) || {}; } catch (e) {}
      var url = rcNormalizeWsUrl(config.wsUrl);
      var token = rcString(config.token).trim();
      if (!url) {
        this.rcBgState = 'config_error';
        this.rcBgStatusMessage = '地址必须以 ws:// 或 wss:// 开头';
        this._pushRccwsStateToFg();
        return;
      }
      if (!this.$rcBgFetch.WebSocket) {
        this.rcBgState = 'network_error';
        this.rcBgStatusMessage = 'WebSocket 组件不可用';
        return;
      }
      url += (url.indexOf('?') > -1 ? '&' : '?') + 'token=' + encodeURIComponent(token);
      this.rcBgManualStop = false;
      this.rcBgState = this.rcBgRetryIndex > 0 ? 'reconnecting' : 'connecting';
      this.rcBgStatusMessage = '';
      var generation = ++this.rcBgGeneration;
      try {
        this.rcBgWs = new this.$rcBgFetch.WebSocket(url, [], { verifySSL: false });
        this.rcBgConnected = false;
        this._rcBgPushBound = false;
        this._resetRccwsBgLoopTimers();
        var self = this;
        this.rcBgConnectTimer = setTimeout(function () {
          self.rcBgConnectTimer = null;
          if (generation !== self.rcBgGeneration || self.rcBgConnected || self.rcBgManualStop) return;
          self.rcBgState = 'timeout';
          self.rcBgStatusMessage = '后台连接超时';
          self.stopRccwsBackground(false);
          self.scheduleRccwsBgReconnect();
        }, 10000);
        this._pushRccwsStateToFg();
      } catch (e) {
        this.rcBgState = 'network_error';
        this.rcBgStatusMessage = '后台连接创建失败';
        this.scheduleRccwsBgReconnect();
      }
    },

    _resetRccwsBgLoopTimers: function () {
      if (this.rcBgWsTimer) { clearInterval(this.rcBgWsTimer); this.rcBgWsTimer = null; }
      if (!this.rcBgWs) {
        this._rcBgPushBound = false;
        return;
      }
      // 原生推送可用则绑定事件回调，否则退回轮询（跟随 qqBgMixin）
      if (typeof this.rcBgWs.setEventCallback === 'function') {
        if (this._rcBgPushBound) return;
        var that = this;
        this.rcBgWs.setEventCallback(function (events) { that._consumeRccwsBgEvents(events); });
        this._rcBgPushBound = true;
        return;
      }
      var self = this;
      this.rcBgWsTimer = setInterval(function () { self.pollRccwsBg(); }, 400);
    },

    stopRccwsBackground: function (manual) {
      try { rcLiveFlushAll(this._rcLiveRec, this.$rcBgDbase); } catch (e) {}
      if (manual !== false) {
        this.rcBgManualStop = true;
        this.rcBgState = 'stopped';
        this.rcBgGeneration += 1;
      }
      if (this.rcBgConnectTimer) { clearTimeout(this.rcBgConnectTimer); this.rcBgConnectTimer = null; }
      if (this.rcBgReconnectTimer) { clearTimeout(this.rcBgReconnectTimer); this.rcBgReconnectTimer = null; }
      if (this.rcBgWsTimer) { clearInterval(this.rcBgWsTimer); this.rcBgWsTimer = null; }
      if (this.rcBgPingTimer) { clearInterval(this.rcBgPingTimer); this.rcBgPingTimer = null; }
      this._rcBgPushBound = false;
      // 先摘引用再 close（同前台 rcDisconnect）：close 同步派发的事件被
      // _consumeRccwsBgEvents 的 rcBgWs 判空挡掉，状态推送只走本路径一次
      var oldBgWs = this.rcBgWs;
      this.rcBgWs = null;
      this.rcBgConnected = false;
      if (oldBgWs) {
        try { oldBgWs.close(); } catch (e) {}
        try { if (typeof oldBgWs.destroy === 'function') oldBgWs.destroy(); } catch (e) {}
      }
      this._pushRccwsStateToFg();
    },

    scheduleRccwsBgReconnect: function () {
      if (!this.rcBgEnabled || this.rcBgManualStop || this.rcBgState === 'auth_error' || this.rcBgReconnectTimer) return;
      var delays = [1000, 2000, 5000, 10000, 30000];
      var delay = delays[Math.min(this.rcBgRetryIndex, delays.length - 1)];
      this.rcBgRetryIndex += 1;
      this.rcBgState = 'reconnecting';
      var generation = this.rcBgGeneration;
      var self = this;
      this.rcBgReconnectTimer = setTimeout(function () {
        self.rcBgReconnectTimer = null;
        if (generation !== self.rcBgGeneration || self.rcBgManualStop || !self.rcBgEnabled) return;
        self.startRccwsBackground();
      }, delay);
      this._pushRccwsStateToFg();
    },

    markRccwsBgConnected: function () {
      if (this.rcBgConnectTimer) { clearTimeout(this.rcBgConnectTimer); this.rcBgConnectTimer = null; }
      this.rcBgConnected = true;
      this.rcBgState = 'connected';
      this.rcBgStatusMessage = '';
      // 看门狗基准 + 稳定起点（断开时够 10s 才重置退避，同前台 rcMarkConnected）
      this._rcBgLastPongAt = Date.now();
      this._rcBgConnectedAt = Date.now();
      // 连接即一次性增量同步：各会话只补水位之后的内容（marks 从盘上水位表来），
      // attach 当前会话（接管 + 未答 ask 重发 + turn 状态）；之后广播实时记账
      var sid = '';
      try { sid = rcString((this.$rcBgDbase.read(RCCWS_DB_KEY) || {}).currentSession); } catch (e) {}
      if (this.rcBgWs) {
        try {
          if (!this._rcLiveRec) {
            this._rcLiveRec = rcLiveNew();
            this._rcLiveRec.wm = rcReadLocalMid(this.$rcBgDbase);
          }
          var params = { marks: this._rcLiveRec.wm || {} };
          if (sid) params.attach = sid;
          this.rcBgWs.send(JSON.stringify({ action: 'sessions.sync', params: params, echo: 'bg_sync' }));
        } catch (e) {}
      }
      // 心跳保活
      var self = this;
      // 卡西层钩子（rckxBgMixin）：连接即全量对表统一流水（kx.history）
      if (this.rckxBgOnConnected) { try { this.rckxBgOnConnected(); } catch (e) {} }
      // pen-sh 待投回执补投（引擎独守路径；页面路径在 onRccwsConnected 冲）
      try { this.penShFlushPending('bg'); } catch (e) {}
      if (this.rcBgPingTimer) clearInterval(this.rcBgPingTimer);
      this.rcBgPingTimer = setInterval(function () {
        if (!self.rcBgWs || !self.rcBgConnected) return;
        // 看门狗：pong 断供超窗 = 半开连接（后台独守最易中招——一挂几小时，
        // 桥端 final/ask 全黑洞），主动拆线换重连；僵尸必然是稳定连接，退避归零
        if (self._rcBgLastPongAt && Date.now() - self._rcBgLastPongAt > RCCWS_PONG_STALE_MS) {
          self.rcBgState = 'network_error';
          self.rcBgStatusMessage = '连接失去响应，重连中';
          self.rcBgRetryIndex = 0;
          self.stopRccwsBackground(false);
          self.scheduleRccwsBgReconnect();
          return;
        }
        try { self.rcBgWs.send(JSON.stringify({ action: 'ping', params: {}, echo: 'bg_ping' })); } catch (e) {}
      }, 25000);
      this._pushRccwsStateToFg();
    },

    pollRccwsBg: function () {
      if (!this.rcBgWs) return;
      var events = [];
      try { events = this.rcBgWs.poll() || []; } catch (e) { return; }
      this._consumeRccwsBgEvents(events);
    },

    _consumeRccwsBgEvents: function (events) {
      if (!this.rcBgWs) return;
      try {
        for (var i = 0; i < (events ? events.length : 0); i++) {
          this.handleRccwsBgEvent(events[i]);
        }
        var st = this.rcBgWs.getReadyState();
        if (st === 1 && !this.rcBgConnected) {
          this.markRccwsBgConnected();
        } else if (st === 3 && this.rcBgConnected) {
          this._rcBgNoteDisconnect();
        }
      } catch (e) {}
    },

    // 断开收口（轮询/事件两条路共用）：稳定连接够 10s 才重置退避下标
    _rcBgNoteDisconnect: function () {
      this.rcBgConnected = false;
      if (this._rcBgConnectedAt && Date.now() - this._rcBgConnectedAt >= RCCWS_STABLE_MS) this.rcBgRetryIndex = 0;
      this._pushRccwsStateToFg();
      this.scheduleRccwsBgReconnect();
    },

    handleRccwsBgEvent: function (evt) {
      if (!evt) return;
      if (evt.type === 'open') { if (!this.rcBgConnected) this.markRccwsBgConnected(); return; }
      if (evt.type === 'error') {
        this.rcBgState = 'network_error';
        this.rcBgStatusMessage = '后台 WebSocket 网络错误';
        return;
      }
      if (evt.type === 'close') {
        var code = Number(evt.code) || 0;
        if (code === 1008 || code === 4001 || code === 4003 || code === 401 || code === 403) {
          this.rcBgConnected = false;
          this.rcBgState = 'auth_error';
          this.rcBgStatusMessage = '服务端拒绝令牌';
          this.rcBgManualStop = true;
          this._pushRccwsStateToFg();
        } else {
          this._rcBgNoteDisconnect();
        }
        return;
      }
      if (evt.type === 'message' && evt.data) {
        var frame = rcParseFrame(evt.data);
        if (frame) this._handleRccwsBgFrame(frame);
      }
    },

    // 桌面通知（ask 含 ask_id 去重：重连 resume 时桥端会重发未答复的 ask，
    // 同一 ask_id 只提醒一次，否则每次网络抖动都重复弹「请求权限」）
    _notifyRccwsEvent: function (frame) {
      var type = rcString(frame.post_type);
      if (type === 'ask') {
        var askId = rcString(frame.ask_id);
        if (askId && this._rcSeenAsks && this._rcSeenAsks[askId]) return;
        if (askId) {
          if (!this._rcSeenAsks) this._rcSeenAsks = {};
          var seen = this._rcSeenAsks;
          seen[askId] = Date.now();
          var keys = Object.keys(seen);
          if (keys.length > 50) {
            keys.sort(function (a, b) { return seen[a] - seen[b]; });
            for (var dk = 0; dk < keys.length - 50; dk++) delete seen[keys[dk]];
          }
        }
        var isQuestion = rcString(frame.tool_name) === 'AskUserQuestion';
        pushDesktopNotification(this, {
          title: isQuestion ? '● Claude 在提问' : '● Claude 请求权限',
          desc: rcString(frame.tool_name) + ' 等待确认',
          avatarUrl: rcNotifyIcon(this),
          color: '#e0b04b',
          route: 'rccws',
          _mergeKey: 'rccws_' + rcString(frame.session_id)
        });
      } else if (type === 'final') {
        pushDesktopNotification(this, {
          title: '● Claude 任务完成',
          desc: rcString(frame.text).replace(/\s+/g, ' ').slice(0, 60) || '本轮已结束',
          avatarUrl: rcNotifyIcon(this),
          color: '#E39A6B',
          route: 'rccws',
          _mergeKey: 'rccws_' + rcString(frame.session_id)
        });
      }
    },

    _handleRccwsBgFrame: function (frame) {
      var type = rcString(frame.post_type);
      // 心跳应答：喂看门狗（前台开着转发时也无妨，页面自己不依赖它）
      if (type === 'pong') { this._rcBgLastPongAt = Date.now(); return; }
      // 前台开着：全量转发给页面（页面自己实时记账当前/非当前会话）；
      // 正在看的会话不推通知，但其他会话的完成/提问仍要推
      // （QQ 多会话：聊着 B，A 完成了也得提醒）
      if (this._rcFgActive) {
        if (typeof $falcon !== 'undefined') {
          $falcon.trigger('rccws_bg_msg', { type: 'frame', frame: frame });
        }
        var fgSid = rcString(frame.session_id);
        if ((type === 'final' || type === 'ask') && fgSid
            && fgSid !== rcString(this._rcFgActiveSid)) {
          this._notifyRccwsEvent(frame);
        }
        return;
      }
      // 后台独守：内容帧实时记账（所有会话——页面没开，没人渲染，
      // 记账是唯一记录；含增量同步的 history 回包直接合仓）+ 答复映射
      // 卡西帧（kx_log/kx_tool_call/kx_history…）整族转给卡西引擎层处理
      if (type.slice(0, 3) === 'kx_' && this.rckxBgFrame) {
        try { this.rckxBgFrame(frame); } catch (e) {}
        return;
      }
      var bgSid = rcString(frame.session_id);
      // 流式增量帧：内容零记录（正文由 cc_msg/final 权威封口），只把会话标成
      // 「运行中」。状态已缓存后这是纯内存比较，不碰记录器、不读盘、不分配——
      // 后台挂机打游戏时的高频帧就走到这里为止（v2.0.88）。
      if (type === 'delta' || type === 'thinking') {
        this._markRccwsSess(bgSid, { running: true });
        return;
      }
      if (this._rcLiveRec && bgSid && this.$rcBgDbase) {
        rcLiveRecordFrame(this.$rcBgDbase, this._rcLiveRec, bgSid, type, frame);
        rcLiveRecordAux(this.$rcBgDbase, type, frame);
      }
      // 任务完成 / 等待确认 → 桌面通知；同时维护会话状态标记
      if (type === 'tool_activity' || type === 'cc_msg') {
        this._markRccwsSess(bgSid, { running: true });
        return;
      }
      if (type === 'final') {
        // pen-sh 先行：下面的记账/通知一旦抛异常不能连累调试通道（1.22.14 页面
        // 关闭期间 final 死在半路、无 claim 无回发的根因）
        try { this.penShMaybeRun(frame, 'bg'); } catch (e0) {}
        this.rcBgUnread += 1;
        this._markRccwsSess(rcString(frame.session_id),
          { running: false, lastText: rcString(frame.text).replace(/\s+/g, ' ').slice(0, 60) || '本轮已结束' }, true);
        try { this._notifyRccwsEvent(frame); } catch (e2) {}
        // 设备侧盯梢（rckxBgMixin）：盯着的会话完成一轮 → 通知 + 唤醒卡西
        if (this.rckxBgWatchFire) { try { this.rckxBgWatchFire(rcString(frame.session_id)); } catch (e) {} }
      } else if (type === 'turn_aborted') {
        this._markRccwsSess(rcString(frame.session_id), { running: false });
      } else if (type === 'session_remark') {
        // 卡西/他端改备注：独守时也要记账，页面下次打开直接看到新名册
        this._markRccwsSess(rcString(frame.session_id), { remark: frame.remark });
      } else if (type === 'ask') {
        this.rcBgUnread += 1;
        this._markRccwsSess(rcString(frame.session_id), { running: true }, true);
        this._notifyRccwsEvent(frame);
      }
    }
  }
};

// ===== pen-sh：桥端 AI 远程调试通道（```pen 命令块协议）=====
// 桥端 AI 在 CC 会话回复里输出 ```pen 代码块，笔端收到 final 帧后自动解析、
// 以 root 执行并把输出作为普通用户消息发回同一会话（桥零改动，对桥就是
// 一次消息往返；网页/手机端只会看到一条普通消息）。普通 ```sh 块不触发。
// 页面开着走 page 路径（onFinal/非当前会话分支），后台独守走 bg 路径
// （引擎 final 分支）；mid 去重经 Dbase，双路径/重连重放不会重复执行。
// ★ 方法族必须共享进页面 mixin（v2.0.6 重写时只留在 rccBgMixin，页面
//   this.penShMaybeRun 是 undefined，被防御性 try/catch 吞成静默死路——
//   保护通道的 try/catch 反过来把回归藏住了）
const rcPenShMethods = {
    penShMaybeRun: function (frame, mode) {
      if (!frame || frame.is_error) return;
      var cmds = this.penShExtract(rcString(frame.text));
      if (!cmds.length) return;
      var sid = rcString(frame.session_id);
      if (!sid) return;
      var dbase = mode === 'bg' ? this.$rcBgDbase : this.$rccwsDbase;
      var shell = mode === 'bg' ? this.$rcBgShell : (this.$rccwsBridge && this.$rccwsBridge.Shell);
      if (!this.penShClaim(dbase, this.penShDedupKey(frame, sid))) {
        this.penShDbg(dbase, mode, sid, cmds.length, 'dup');
        return;
      }
      // ★ v2.0.65 修主人报「每次执行 shell 阻塞进程卡死」：Shell.exec 是同步
      // 调用，timeout 10 一包最多把 QuickJS 线程冻 4×10s——改 execAsync 逐条
      // 异步执行（jsapi 既有 promise 通道，settings/keyboard 同款），旧 .so
      // 没有 execAsync 时回退同步（保功能不保流畅）
      var self = this;
      var list = cmds.slice(0, 4);
      var finish = function (pairs) {
        var reply;
        try {
          reply = self.penShReply(pairs);
        } catch (eR) {
          // 回执拼装炸了也不能静默：至少把异常报回去
          reply = '[pen] 回执拼装异常：' + (eR && eR.message ? eR.message : eR) + '\n'
            + pairs.map(function (p) { return '$ ' + String(p.cmd).slice(0, 120) + '\n' + String(p.out).slice(0, 300); }).join('\n');
        }
        // 发送失败（socket 断口/引擎未连接）进待投队列，重连后 penShFlushPending
        // 补投——claim 已写所以不会重复执行，但回执必须至少送达一次
        // （20:58 断线竞态实测：final 到达与 socket 关闭同刻，回执被 rcSend
        // 丢弃、claim 又挡住重放，执行结果永久卡没）
        if (mode === 'bg') {
          var okBg = self.penShSendBg(sid, reply);
          if (!okBg) self.penShQueuePending(dbase, sid, reply);
          self.penShDbg(dbase, mode, sid, pairs.length, okBg ? 'bg_sent' : 'bg_queued');
        } else {
          var okPg = self.penShSendPage(sid, reply, sid === rcString(self.rcSessionId));
          if (!okPg) self.penShQueuePending(dbase, sid, reply);
          self.penShDbg(dbase, mode, sid, pairs.length, okPg ? 'page_sent' : 'page_queued');
        }
      };
      var runOne = function (i, pairs) {
        if (i >= list.length) { finish(pairs); return; }
        var cmd = list[i];
        self.penShExecAsync(shell, cmd).then(function (out) {
          runOne(i + 1, pairs.concat([{ cmd: cmd, out: out }]));
        }, function (err) {
          var msg = '[执行异常] ' + (err && err.message ? err.message : err);
          runOne(i + 1, pairs.concat([{ cmd: cmd, out: msg }]));
        });
      };
      runOne(0, []);
    },
    // 待投队列（Dbase 'rccws_pensh_pending'，cap 10）：断线期丢不掉的回执
    penShQueuePending: function (dbase, sid, text) {
      if (!dbase || !sid || !text) return;
      try {
        var arr = dbase.read('rccws_pensh_pending') || [];
        if (!Array.isArray(arr)) arr = [];
        arr.push({ sid: sid, text: text, ts: Date.now() });
        if (arr.length > 10) arr = arr.slice(-10);
        dbase.write('rccws_pensh_pending', arr);
      } catch (e) {}
    },
    // 重连补投：页面路径在非后台模式时才冲（后台模式由引擎 markRccwsBgConnected
    // 统一冲，两条路都冲会重复发同一条用户消息）
    penShFlushPending: function (mode) {
      if (mode !== 'bg' && this.backgroundMode) return;
      var dbase = mode === 'bg' ? this.$rcBgDbase : this.$rccwsDbase;
      if (!dbase) return;
      var arr = [];
      try { arr = dbase.read('rccws_pensh_pending') || []; } catch (e) {}
      if (!Array.isArray(arr) || !arr.length) return;
      var left = [];
      for (var i = 0; i < arr.length; i++) {
        var it = arr[i] || {};
        var ok = false;
        if (mode === 'bg') {
          ok = this.penShSendBg(rcString(it.sid), rcString(it.text));
        } else {
          ok = !!this.rcSend('send', { session_id: rcString(it.sid), text: rcString(it.text), stream: true });
        }
        if (!ok) left.push(it);
      }
      try { dbase.write('rccws_pensh_pending', left); } catch (e) {}
    },
    // pen-sh 调试台账（Dbase 'rccws_pensh_dbg' 滚动 40 条）：每笔执行记录
    // 模式/会话尾号/块数/去向，通道再出问题一条 cat 就能定位卡在哪一步
    penShDbg: function (dbase, mode, sid, n, outcome) {
      try {
        var arr = dbase ? (dbase.read('rccws_pensh_dbg') || []) : [];
        if (!Array.isArray(arr)) arr = [];
        arr.push({ ts: Date.now(), mode: mode, sid: String(sid).slice(-8), n: n, r: outcome });
        if (arr.length > 40) arr = arr.slice(-40);
        dbase.write('rccws_pensh_dbg', arr);
      } catch (e) {}
    },
    // 提取 ```pen 块（每块 = 一段 sh 脚本，整块交给 sh -c）
    penShExtract: function (text) {
      var cmds = [];
      var re = /```pen[ \t]*\r?\n([\s\S]*?)[ \t]*\r?\n?```/g;
      var m;
      while ((m = re.exec(text)) !== null) {
        var c = m[1].replace(/^\s+|\s+$/g, '');
        if (c) cmds.push(c);
        if (cmds.length >= 4) break;
      }
      return cmds;
    },
    // mid 优先；无 mid 用 sid+文本指纹（同一条 final 两种路径都认）
    penShDedupKey: function (frame, sid) {
      var mid = rcString(frame.mid);
      if (mid) return 'm:' + mid;
      var t = rcString(frame.text);
      var h = t.length;
      var head = t.slice(0, 80), tail = t.slice(-40);
      for (var i = 0; i < head.length; i++) h = (h * 31 + head.charCodeAt(i)) % 2147483647;
      for (var j = 0; j < tail.length; j++) h = (h * 31 + tail.charCodeAt(j)) % 2147483647;
      return 'h:' + sid + ':' + h;
    },
    // 声明执行权：已执行过返回 false（cap 60 条，淘汰最旧）
    penShClaim: function (dbase, key) {
      if (!key) return false;
      if (this._penShMem && this._penShMem[key]) return false;
      var seen = {};
      try { seen = dbase.read('rccws_pensh_done') || {}; } catch (e) {}
      if (seen && typeof seen === 'object' && seen[key]) return false;
      seen = (seen && typeof seen === 'object' && !Array.isArray(seen)) ? seen : {};
      seen[key] = Date.now();
      var keys = Object.keys(seen);
      if (keys.length > 60) {
        keys.sort(function (a, b) { return seen[a] - seen[b]; });
        for (var d = 0; d < keys.length - 60; d++) delete seen[keys[d]];
      }
      try { dbase.write('rccws_pensh_done', seen); } catch (e1) {}
      if (!this._penShMem) this._penShMem = {};
      this._penShMem[key] = 1;
      return true;
    },
    // Shell 兼容实例/构造器两种形态（构造失败退回原对象，不丢弃）
    penShShell: function (Sh) {
      if (!Sh) return null;
      if (typeof Sh === 'function') {
        var inst = null;
        try { inst = new Sh(); } catch (e) {}
        if (inst && typeof inst.exec === 'function') return inst;
      }
      return typeof Sh.exec === 'function' ? Sh : null;
    },
    // v2.0.75：命令包装——2>&1 收 stderr（此前失败命令的报错全走 stderr 被丢，
    // 复杂命令失败=「无输出」假象）、尾附 __PENRC=$? 退出码标记
    penShWrap: function (cmd) {
      return "timeout 10 sh -c '" + String(cmd).replace(/'/g, "'\\''") + "' 2>&1; echo __PENRC=$?";
    },
    // 回读解包：剥掉末尾标记行；退出码非 0 或输出为空时明确标注，永不让失败装成没事
    penShUnwrap: function (txt) {
      txt = rcString(txt).replace(/^\s+|\s+$/g, '');
      var rc = null;
      var m = txt.match(/\n?__PENRC=(\d+)\s*$/);
      if (m) {
        rc = m[1];
        txt = txt.slice(0, m.index).replace(/^\s+|\s+$/g, '');
      }
      if (rc !== null && rc !== '0') {
        var label = rc === '124' ? '（timeout 10 超时被杀）' : rc === '127' ? '（命令不存在）' : '';
        txt = (txt ? txt + '\n' : '') + '[失败·退出码 ' + rc + label + ']';
      } else if (!txt) {
        txt = '(无输出，退出码 0)';
      }
      return txt;
    },
    penShExec: function (Sh, cmd) {
      var sh = this.penShShell(Sh);
      if (!sh) return '[Shell 不可用]';
      try {
        // timeout 10 防 AI 误发阻塞命令卡死 JS（busybox 无 timeout 时快速报错，结果里可见）
        var out = sh.exec(this.penShWrap(cmd));
        var txt = out && typeof out === 'object' ? (out.output !== undefined ? out.output : out.data) : out;
        return this.penShUnwrap(txt);
      } catch (e) { return '[执行异常] ' + (e && e.message ? e.message : e); }
    },
    // v2.0.65：异步版——execAsync 走 jsapi 工作线程，JS 线程零阻塞；
    // 旧 .so 无 execAsync 时回退同步 exec（功能不丢）
    // v2.0.75：15s watchdog——execAsync 不回执（真机出现过）时 promise 永远 pending，
    // 整笔回执静默消失；到点强制落一句报错，用不了也至少回个信
    penShExecAsync: function (Sh, cmd) {
      var self = this;
      var sh = this.penShShell(Sh);
      if (!sh) return Promise.resolve('[Shell 不可用]');
      if (typeof sh.execAsync === 'function') {
        try {
          var settled = false;
          return new Promise(function (resolve) {
            var timer = setTimeout(function () {
              if (settled) return;
              settled = true;
              resolve('[执行超时] 15 秒 execAsync 未回执（命令可能仍在跑或通道挂了）');
            }, 15000);
            var done = function (txt) {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              resolve(txt);
            };
            try {
              sh.execAsync(self.penShWrap(cmd)).then(function (out) {
                var txt = out && typeof out === 'object' ? (out.output !== undefined ? out.output : out.data) : out;
                done(self.penShUnwrap(txt));
              }, function (err) {
                done('[执行异常] ' + (err && err.message ? err.message : err));
              });
            } catch (e1) {
              done('[执行异常] ' + (e1 && e1.message ? e1.message : e1));
            }
          });
        } catch (e0) {}
      }
      return Promise.resolve(this.penShExec(Sh, cmd));
    },
    penShTrim: function (s) {
      if (!s) return '(无输出)';
      if (s.length <= 1500) return s;
      return s.slice(0, 1000) + '\n…(输出截断)…\n' + s.slice(-400);
    },
    penShReply: function (pairs) {
      var lines = ['[pen] ' + pairs.length + ' 条命令已执行 · ' + new Date().toLocaleString()];
      for (var i = 0; i < pairs.length; i++) {
        var echo = pairs[i].cmd.length > 160 ? pairs[i].cmd.slice(0, 160) + '…' : pairs[i].cmd;
        lines.push('$ ' + echo);
        lines.push(this.penShTrim(pairs[i].out));
      }
      var text = lines.join('\n');
      if (text.length > 4000) text = text.slice(0, 3800) + '\n…(整包截断)';
      return text;
    },
    // 页面路径发送：当前会话按普通用户消息上屏 + rcSend（bg 模式 rcSend 自动转引擎）；
    // 非当前会话只发不渲染（回包 user_msg 帧由实时仓记账，切过去就能看到）
    penShSendPage: function (sid, text, isCurrent) {
      if (isCurrent && typeof this.pushMsg === 'function') {
        this.pushMsg('user', { text: text });
        this.turnRunning = true;
      }
      var ok = this.rcSend('send', { session_id: sid, text: text, stream: true });
      if (!ok && isCurrent && typeof this.pushSys === 'function') {
        this.turnRunning = false;
        this.pushSys('[pen] 结果发送失败：连接已断开，已排队待补投');
      }
      return !!ok;
    },
    // 引擎路径发送：后台独守时直接走引擎 WS；返回是否真发出去（false 由调用方入待投队列）
    penShSendBg: function (sid, text) {
      if (this.rcBgWs && this.rcBgConnected) {
        try {
          this.rcBgWs.send(JSON.stringify({ action: 'send', params: { session_id: sid, text: text, stream: true } }));
          return true;
        } catch (e) {}
      }
      return false;
    }
};

// pen-sh 方法族共享进页面（rccwsMixin）与后台引擎（rccBgMixin）——
// v2.0.6 回归教训：方法只挂 rccBgMixin 时页面调 this.penShMaybeRun 是 undefined，
// TypeError 被保护性 try/catch 吞掉，通道静默死亡
(function () {
  var targets = [rccwsMixin.methods, rccBgMixin.methods];
  for (var t = 0; t < targets.length; t++) {
    for (var pk in rcPenShMethods) targets[t][pk] = rcPenShMethods[pk];
  }
})();

export {
  rccwsMixin,
  rcString,
  rcShortId,
  rcSummarizeInput,
  rcNormalizeQuestions,
  rcBuildQuestionAnswers,
  rcParseFrame,
  rcNormalizeMsgForStore,
  rcMsgReadWindow,
  rcMsgAppend,
  rcMsgReplaceByIds,
  rcMsgClear,
  rcLiveNew,
  rcLiveSeen,
  rcLiveNoteMid,
  rcLivePush,
  rcLiveFlush,
  rcLiveFlushAll,
  rcLiveRecordFrame,
  rcLiveRecordAux,
  rcStoreAlignMerge,
  rcReadLocalMid,
  rcWriteLocalMid,
  rcReadAskAns,
  rcWriteAskAns,
  RCCWS_DB_KEY,
  RCCWS_BG_MODE_KEY,
  RCCWS_MAX_HISTORY,
  RCCWS_SESS_STATE_KEY,
  RCCWS_LOCAL_MID_KEY,
  RCCWS_ASK_ANS_KEY
};
