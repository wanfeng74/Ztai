// rckx.js — 卡西端侧层（kx 协议，2026-10-06 与本机 cws-client / 桥端 kxTurn 契约对齐）
// 协议形态（桥端 bridge.js kxAgent）：
//   上行 {action:'kx.chat', params:{agent:true, text, trigger?, tools, system?}, echo}
//        {action:'kx.tool_result', params:{key, result}}   —— 端侧工具回执
//        {action:'kx.log', params:{entries}}               —— 端侧流水上报
//        {action:'kx.history', params:{}}                  —— 全量流水拉取
//   下行 kx_reply{ok,error,content,steps,echo,kx_eid,think_tokens} / kx_step{echo,...}
//        kx_tool_call{key,name,arguments,echo} / kx_log{entries}（全连接广播）
//        kx_history{entries,echo} / kx_logged{count,echo}
// 流水条目 {eid, ts, role: user|kx|trigger|tool|sys, text, prompt?, tok?}，eid 幂等：
// 端侧 'p'+ts36+'x'+n36，桥端 's'+hex，自己上报的会广播回来，靠 eid 去重。
// 组织方式跟随 rccws.js：页面 mixin（rckxMixin，rccws.vue 混入）+ 桌面引擎
// mixin（rckxBgMixin，desktop.vue 混入）+ 纯函数工具。连接复用 rccwsMixin 的
// rcSend（后台模式自动走引擎转发），本层不碰 socket。

import { pushDesktopNotification } from './res/base.js';
import { rcMsgReadWindow } from './rccws.js';

var RCKX_LOG_KEY = 'rckx_log';        // 统一流水本地仓（与桥端 kxlog.jsonl 同构）
var RCKX_LOG_MAX = 120;               // 本地保留条数（桥端 300，笔端屏小内存紧）
var RCKX_MEMOS_KEY = 'rckx_memos';    // 设备级备忘（卡西 memo_* 工具读写）
var RCKX_MEMOS_MAX = 100;
var RCKX_ALARMS_KEY = 'rckx_alarms';  // 持久闹钟（daily 到点滚动到明天，进程重启恢复）
var RCKX_WATCHES_KEY = 'rckx_watches';// 设备侧盯梢表 {sid:{note,once,at}}
var RCKX_READ_TS_KEY = 'rckx_read_ts';// 「卡」角标水位：最后看到流水的时刻
var RCKX_BUSY_STALE_MS = 300000;      // 回合硬上限（对齐客户端 300s；rcSend 兜底 360s）
var RCKX_CLAIM_WAIT_MS = 800;         // 闹钟触发：等前台认领的窗口
var RCKX_ALARM_TICK_MS = 15000;

var RCKX_ROLES = { user: 1, kx: 1, trigger: 1, tool: 1, sys: 1 };
var rckxSeq = 0;

function rckxString(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
}

// 端侧 eid：'p'+ts36+'x'+n36（与手表端同款；桥端 's' 前缀不冲突）
function rckxEid() {
  rckxSeq = (rckxSeq + 1) % 1296;
  return 'p' + Date.now().toString(36) + 'x' + rckxSeq.toString(36);
}

// 载入流水：坏条目跳过，按 ts 排序，超量裁头（保留最新）
function rckxLoadLog(dbase) {
  var out = [];
  if (!dbase || typeof dbase.read !== 'function') return out;
  try {
    var list = dbase.read(RCKX_LOG_KEY);
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length; i++) {
      var e = rckxNormEntry(list[i]);
      if (e) out.push(e);
    }
  } catch (err) {}
  out.sort(function (a, b) { return a.ts - b.ts; });
  return out.slice(-RCKX_LOG_MAX);
}

// 单条归一化：role/text 校验（与服务端 kxLogAppend 同规则），ts 缺省补 now
function rckxNormEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  var role = rckxString(raw.role);
  var text = rckxString(raw.text);
  if (!RCKX_ROLES[role] || !text) return null;
  var e = {
    eid: rckxString(raw.eid).slice(0, 40) || rckxEid(),
    ts: Number(raw.ts) || Date.now(),
    role: role,
    text: text.slice(0, 2000)
  };
  if (raw.prompt) e.prompt = rckxString(raw.prompt).slice(0, 2000);
  if (raw.tok != null) e.tok = Math.max(0, Math.round(Number(raw.tok) || 0));
  return e;
}

// 合并流水（eid 幂等）：incoming 并入 list，ts 排序，超量裁头。
// 返回 {list, added} —— added 是真正新进的条目（角标 / 通知 / 滚动用）
function rckxMergeEntries(list, incoming) {
  var seen = {};
  var base = Array.isArray(list) ? list : [];
  for (var i = 0; i < base.length; i++) {
    if (base[i] && base[i].eid) seen[base[i].eid] = 1;
  }
  var added = [];
  for (var j = 0; j < (incoming ? incoming.length : 0); j++) {
    var e = rckxNormEntry(incoming[j]);
    if (!e || seen[e.eid]) continue;
    seen[e.eid] = 1;
    base.push(e);
    added.push(e);
  }
  base.sort(function (a, b) { return a.ts - b.ts; });
  if (base.length > RCKX_LOG_MAX) base = base.slice(-RCKX_LOG_MAX);
  return { list: base, added: added };
}

function rckxSaveLog(dbase, list) {
  if (!dbase || typeof dbase.write !== 'function' || !Array.isArray(list)) return;
  // 剥掉渲染层挂上来的 __ 前缀缓存键（mdBlocksOf 的 __mdRef/__mdBlocks），
  // 只落协议字段——仓里保持与桥端 kxlog.jsonl 同构
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var e = list[i];
    if (!e) continue;
    var c = { eid: e.eid, ts: e.ts, role: e.role, text: e.text };
    if (e.prompt) c.prompt = e.prompt;
    if (e.tok != null) c.tok = e.tok;
    out.push(c);
  }
  try { dbase.write(RCKX_LOG_KEY, out); } catch (err) {}
}

// ===== 备忘（设备级，卡西 memo_* 工具读写）=====
function rckxMemosRead(dbase) {
  if (!dbase || typeof dbase.read !== 'function') return [];
  try {
    var m = dbase.read(RCKX_MEMOS_KEY);
    return Array.isArray(m) ? m : [];
  } catch (e) { return []; }
}

function rckxMemosWrite(dbase, list) {
  if (!dbase || typeof dbase.write !== 'function') return;
  try { dbase.write(RCKX_MEMOS_KEY, (list || []).slice(-RCKX_MEMOS_MAX)); } catch (e) {}
}

function rckxMemoAdd(dbase, text) {
  var t = rckxString(text).trim();
  if (!t) return { ok: false, error: '内容为空' };
  var list = rckxMemosRead(dbase);
  list.push({ id: 'm' + Date.now().toString(36) + (rckxSeq % 36).toString(36), text: t.slice(0, 200), done: false, at: Date.now() });
  rckxMemosWrite(dbase, list);
  return { ok: true, brief: '已记' };
}

// ===== 闹钟（持久）与盯梢表 =====
function rckxAlarmsRead(dbase) {
  if (!dbase || typeof dbase.read !== 'function') return [];
  try {
    var a = dbase.read(RCKX_ALARMS_KEY);
    return Array.isArray(a) ? a : [];
  } catch (e) { return []; }
}

function rckxAlarmsWrite(dbase, list) {
  if (!dbase || typeof dbase.write !== 'function') return;
  try { dbase.write(RCKX_ALARMS_KEY, list || []); } catch (e) {}
}

function rckxWatchesRead(dbase) {
  if (!dbase || typeof dbase.read !== 'function') return {};
  try {
    var w = dbase.read(RCKX_WATCHES_KEY);
    return (w && typeof w === 'object' && !Array.isArray(w)) ? w : {};
  } catch (e) { return {}; }
}

function rckxWatchesWrite(dbase, map) {
  if (!dbase || typeof dbase.write !== 'function') return;
  try { dbase.write(RCKX_WATCHES_KEY, map || {}); } catch (e) {}
}

// 'HH:MM'（容错 'HH:MM:SS' / 'H:M'）→ 今天（已过则明天）该时刻的毫秒时间戳
function rckxNextAt(hhmm) {
  var m = rckxString(hhmm).trim().match(/^(\d{1,2})[:：点](\d{1,2})/);
  if (!m) return 0;
  var h = parseInt(m[1], 10), min = parseInt(m[2], 10);
  if (isNaN(h) || isNaN(min) || h > 23 || min > 59) return 0;
  var d = new Date();
  d.setHours(h, min, 0, 0);
  if (d.getTime() <= Date.now()) d.setTime(d.getTime() + 86400000);
  return d.getTime();
}

function rckxFmtHHMM(ts) {
  var d = new Date(Number(ts) || Date.now());
  var p = function (n) { return (n < 10 ? '0' : '') + n; };
  return p(d.getHours()) + ':' + p(d.getMinutes());
}

// 系统提示词里的当前时间（中文星期，对齐手表端）
function rckxNowText() {
  var d = new Date();
  var weeks = ['日', '一', '二', '三', '四', '五', '六'];
  var p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate())
    + ' 星期' + weeks[d.getDay()] + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

// ===== 端侧设备工具表（随 kx.chat 上报，模型点名时桥端回传 kx_tool_call）=====
// 与服务端工具（session_*/channels_*/memory_*）命名错开；笔端没有的能力
// （亮屏/震动）不提供，绝不报有名无实的工具。
var RCKX_TOOLS = [
  { name: 'list_sessions', description: '列出这台笔上记得的编程会话（本地记录：标题、是否运行中、最近一条）', parameters: { type: 'object', properties: {}, required: [] } },
  { name: 'read_session', description: '读某会话本地记录的最近几条消息（离线可读，不用连桥）', parameters: { type: 'object', properties: { session_id: { type: 'string' }, limit: { type: 'number', description: '最近 N 条（1-20，默认 8）' } }, required: ['session_id'] } },
  { name: 'open_session', description: '在这台笔上打开某会话页面（屏幕给主人看）', parameters: { type: 'object', properties: { session_id: { type: 'string' } }, required: ['session_id'] } },
  { name: 'send_to_session', description: '向某编程会话发一条消息并开始一轮（回复异步推送，之后用 read_session 查）', parameters: { type: 'object', properties: { session_id: { type: 'string' }, text: { type: 'string' } }, required: ['session_id', 'text'] } },
  { name: 'stop_session', description: '停某会话当前这一轮', parameters: { type: 'object', properties: { session_id: { type: 'string' } }, required: ['session_id'] } },
  { name: 'watch_session', description: '设备侧盯梢：该会话完成一轮时笔会通知主人并自动唤醒你查看（once=true 睁一次就撤）', parameters: { type: 'object', properties: { session_id: { type: 'string' }, note: { type: 'string', description: '盯什么、什么算完（≤80字）' }, once: { type: 'boolean', description: '完成一次即撤（默认 true）' } }, required: ['session_id'] } },
  { name: 'notify', description: '在笔的桌面推一条通知（标题 + 内容）', parameters: { type: 'object', properties: { title: { type: 'string' }, text: { type: 'string' } }, required: ['title'] } },
  { name: 'set_timer', description: '设一个倒计时（minutes 或 seconds 二选一），到点唤醒你去执行 instruction', parameters: { type: 'object', properties: { minutes: { type: 'number' }, seconds: { type: 'number' }, label: { type: 'string', description: '计时名（≤20字）' }, instruction: { type: 'string', description: '到点后要做的事（≤120字）' } }, required: [] } },
  { name: 'set_alarm', description: '设一个闹钟（time 为 HH:MM，24 小时制；daily=true 每天重复）', parameters: { type: 'object', properties: { time: { type: 'string' }, label: { type: 'string', description: '闹钟名（≤20字）' }, daily: { type: 'boolean' }, instruction: { type: 'string', description: '到点后要做的事（≤120字）' } }, required: ['time'] } },
  { name: 'cancel_alarm', description: '取消一个未响的闹钟（id 从设置闹钟的回执里来）', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'memo_add', description: '给主人记一条备忘（待办/提醒，设备级，跨连接保留）', parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
  { name: 'memo_list', description: '列出未完成的备忘', parameters: { type: 'object', properties: {}, required: [] } },
  { name: 'memo_done', description: '把一条备忘标记完成', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } }
];

// 引擎独守时（页面关了）自己发起的回合只带引擎执行得了的工具子集：
// 会话类要页面 UI（open_session 打不开），不提供
var RCKX_BG_TOOLS = [];
for (var ti = 0; ti < RCKX_TOOLS.length; ti++) {
  var tn = RCKX_TOOLS[ti].name;
  if (tn === 'notify' || tn === 'set_timer' || tn === 'set_alarm' || tn === 'cancel_alarm'
      || tn === 'memo_add' || tn === 'memo_list' || tn === 'memo_done') {
    RCKX_BG_TOOLS.push(RCKX_TOOLS[ti]);
  }
}

// ============================================================================
// 1. 页面 Mixin（rccws.vue 混入）：卡西视图 + 流水 + 端侧工具执行
// ============================================================================
export const rckxMixin = {
  data: function () {
    return {
      kxViewActive: false,   // 左栏「卡」视图开关（false = CC 会话视图）
      kxLog: [],             // 统一流水（渲染源，含离线本地条目）
      kxBusy: false,         // 一回合进行中（思考态气泡）
      kxBusyStart: 0,
      kxBusyStep: '',        // 桥端 kx_step 的当前工具名
      kxNow: 0,              // 1s 心跳（elapsed 展示 + 回合卡死自检）
      kxUnread: 0,           // 「卡」角标：不在卡视图时新进的 kx/sys 条数
      kxWaitEcho: '',        // 当前回合关联号（kx_reply / error / 断线释放用）
      kxTriggerQueue: []     // 忙时到达的触发（闹钟/盯梢），闲下来补发
    };
  },

  methods: {
    // 页面装配（loadRccwsSettings 之后调一次）
    initKaxi: function () {
      var self = this;
      this.kxLog = rckxLoadLog(this.$rccwsDbase);
      this.kxUnread = this.kxCountUnread();
      // pushDesktopNotification 认的 dbase 键名清单里有 $rcBgDbase：页面上下文
      // 没有它（那是引擎的），把页面的存储句柄别名过去，页面也能推桌面通知
      if (!this.$rcBgDbase && this.$rccwsDbase) this.$rcBgDbase = this.$rccwsDbase;
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.on === 'function') {
        // 引擎的闹钟/计时到点：页面开着就由页面发（页面有全量工具表和 UI），
        // 认领后引擎不再自己发（见 rckxBgMixin._rckxFire）
        this._kxAlarmHandler = function (e) {
          var p = (e && e.data !== undefined ? e.data : e) || {};
          if (!p.token) return;
          try { $falcon.trigger('rckx_alarm_claim', { token: p.token }); } catch (err) {}
          self.kxTurn(self.kxTriggerPrompt(p), { trigger: self.kxTriggerLabel(p) });
        };
        $falcon.on('rckx_alarm_fired', this._kxAlarmHandler);
        // 引擎执行 set_timer/set_alarm 后的回执（kxEngineTool 在等它）
        this._kxEngineResultHandler = function (e) {
          var p = (e && e.data !== undefined ? e.data : e) || {};
          var wait = self._kxEngineWaits && self._kxEngineWaits[p.tag];
          if (!wait) return;
          clearTimeout(wait.timer);
          delete self._kxEngineWaits[p.tag];
          wait.resolve(p.result && typeof p.result === 'object' ? p.result : { ok: false, error: '引擎回执格式错误' });
        };
        $falcon.on('rckx_bg_tool_result', this._kxEngineResultHandler);
      }
    },

    kxStopKaxi: function () {
      if (typeof $falcon !== 'undefined') {
        if (this._kxAlarmHandler) {
          try { $falcon.off('rckx_alarm_fired', this._kxAlarmHandler); } catch (e) {}
          this._kxAlarmHandler = null;
        }
        if (this._kxEngineResultHandler) {
          try { $falcon.off('rckx_bg_tool_result', this._kxEngineResultHandler); } catch (e) {}
          this._kxEngineResultHandler = null;
        }
      }
      this.kxStopTicker();
    },

    // 触发（闹钟/计时/盯梢）的展示文本（流水 role:trigger 的 text）与实际指令
    kxTriggerLabel: function (p) {
      var label = rckxString(p.label) || '提醒';
      if (p.kind === 'watch') return '✅ ' + label + ' 完成';
      return '⏰ ' + (p.daily ? '每日闹钟「' : '闹钟「') + label + '」到点了';
    },
    kxTriggerPrompt: function (p) {
      var label = rckxString(p.label) || '提醒';
      var inst = rckxString(p.instruction);
      if (p.kind === 'watch') {
        return '［会话完成触发］编程会话「' + label + '」刚完成一轮任务'
          + (rckxString(p.note) ? '（盯梢要点：' + rckxString(p.note) + '）' : '')
          + '。用 session_read 查结果：有结论就向主人汇报，没完就简报一句进展。';
      }
      return '［定时触发］' + (p.daily ? '每日闹钟' : '闹钟/计时') + '「' + label + '」到点了。'
        + (inst || '按之前主人的嘱咐处理；没有具体嘱咐就提醒主人时间到了。');
    },

    // ===== 系统提示词（身份 + 时间 + 会话概况 + 备忘，笔端措辞）=====
    kxSystem: function () {
      var lines = [
        '你是卡西，主人的智能体管家，住在一台词典笔里，替主人看着并调度桥上的编程会话（Claude Code），也管主人的闹钟和备忘。',
        '当前时间：' + rckxNowText() + '。'
      ];
      var sess = this.kxSessionsSummary();
      lines.push(sess || '当前笔上没有记得的会话。');
      var memos = [];
      var all = rckxMemosRead(this.$rccwsDbase);
      for (var i = 0; i < all.length; i++) {
        if (all[i] && !all[i].done && all[i].text) memos.push('- ' + all[i].text + ' id=' + all[i].id);
      }
      lines.push(memos.length ? '主人未完成的备忘：\n' + memos.slice(-10).join('\n') : '主人没有待办备忘。');
      lines.push('笔屏很小：回复极简，一两句话说完；要动作用工具，别啰嗦。');
      return lines.join('\n');
    },

    // 会话概况（本地口径：历史清单 + 运行/最近条），供系统提示词
    kxSessionsSummary: function () {
      var ids = this.rcSessionHistory || [];
      if (!ids.length) return '';
      var st = this.rcSessState || {};
      var out = [];
      for (var i = 0; i < ids.length && out.length < 8; i++) {
        var sid = ids[i];
        var e = st[sid] || {};
        var title = rckxString(e.remark) || rckxString(e.title) || sid;
        out.push('- ' + title + (e.running ? '（运行中）' : '') + (rckxString(e.lastText) ? '：' + rckxString(e.lastText) : '') + ' id=' + sid);
      }
      return '主人的会话（最近在前）：\n' + out.join('\n');
    },

    // ===== 一回合（kx.chat 代理形态）=====
    kxTurn: function (text, opts) {
      var t = rckxString(text).trim();
      if (!t) return false;
      var o = opts || {};
      if (this.kxBusy) {
        // 触发类可排队（闹钟不该丢）；普通发言直接拒（客户端同款语义）
        if (o.trigger) {
          this.kxTriggerQueue = this.kxTriggerQueue.concat([{ text: t, trigger: o.trigger }]);
          return true;
        }
        this.rcToast('卡西还在回上一条，稍等');
        return false;
      }
      var echo = this.rcSend('kx.chat', {
        agent: true,
        text: t,
        trigger: o.trigger || undefined,
        tools: RCKX_TOOLS,
        system: this.kxSystem()
      });
      if (!echo) {
        // 没连上（客户端同款）：本地留痕，别让主人的话凭空消失
        this.kxPushLocal({ role: o.trigger ? 'trigger' : 'user', text: o.trigger || t, prompt: o.trigger ? t : undefined });
        this.kxPushLocal({ role: 'sys', text: '卡西没连上桥，这句先记在本地' });
        return false;
      }
      this.kxWaitEcho = echo;
      this.kxBusy = true;
      this.kxBusyStart = Date.now();
      this.kxBusyStep = '';
      this.kxNow = Date.now();
      this.kxStartTicker();
      return true;
    },

    kxStartTicker: function () {
      if (this._kxTicker) return;
      var self = this;
      this._kxTicker = setInterval(function () {
        self.kxNow = Date.now();
        // 回合卡死自检：kx_step 会清 rcSend 的兜底定时器，靠这里兜 300s
        if (self.kxBusy && self.kxBusyStart && self.kxNow - self.kxBusyStart > RCKX_BUSY_STALE_MS) {
          self.kxEndTurn(false, '超时（' + Math.round(RCKX_BUSY_STALE_MS / 1000) + 's 无响应）');
        }
      }, 1000);
    },
    kxStopTicker: function () {
      if (this._kxTicker) { clearInterval(this._kxTicker); this._kxTicker = null; }
    },

    kxEndTurn: function (ok, note) {
      if (!this.kxBusy) return;
      this.kxBusy = false;
      this.kxBusyStep = '';
      this.kxWaitEcho = '';
      this.kxStopTicker();
      if (!ok && note) this.rcToast('卡西：' + note);
      // 排队的触发补发（此刻已不忙，kxTurn 直接发）
      var q = this.kxTriggerQueue;
      this.kxTriggerQueue = [];
      for (var i = 0; i < q.length; i++) {
        this.kxTurn(q[i].text, { trigger: q[i].trigger });
      }
    },

    // ===== 帧入口（handleRccwsFrame 分发过来；后台模式经引擎转发同样到达）=====
    onKxFrame: function (frame) {
      var type = rckxString(frame.post_type);
      if (type === 'kx_log') this.onKxLog(frame);
      else if (type === 'kx_history') this.onKxHistory(frame);
      else if (type === 'kx_reply') this.onKxReply(frame);
      else if (type === 'kx_step') this.onKxStep(frame);
      else if (type === 'kx_tool_call') this.onKxToolCall(frame);
      // kx_logged 只回执条数，无事可做（echo 由通用路径清）
    },

    onKxLog: function (frame) {
      var r = rckxMergeEntries(this.kxLog, frame.entries);
      this.kxLog = r.list;
      rckxSaveLog(this.$rccwsDbase, r.list);
      if (!r.added.length) return;
      if (!this.kxViewActive) this.kxBumpUnread(r.added);
      this.kxScrollBottom();
    },

    onKxHistory: function (frame) {
      var remote = Array.isArray(frame.entries) ? frame.entries : [];
      var remoteEids = {};
      for (var i = 0; i < remote.length; i++) {
        var re = remote[i];
        if (re && re.eid) remoteEids[re.eid] = 1;
      }
      var r = rckxMergeEntries(this.kxLog, remote);
      this.kxLog = r.list;
      rckxSaveLog(this.$rccwsDbase, r.list);
      // 桥端重启会丢流水：本地有而桥没有的补报上去（kx.log ≤20 条/帧）
      var back = [];
      for (var j = 0; j < r.list.length; j++) {
        if (!remoteEids[r.list[j].eid]) back.push(r.list[j]);
      }
      for (var k = 0; k < back.length; k += 20) {
        this.rcSend('kx.log', { entries: back.slice(k, k + 20) });
      }
      if (!this.kxViewActive) this.kxBumpUnread(r.added);
      this.kxScrollBottom();
    },

    onKxReply: function (frame) {
      if (rckxString(frame.echo) !== this.kxWaitEcho) return;
      if (frame.ok === true) this.kxEndTurn(true);
      else this.kxEndTurn(false, rckxString(frame.error) || '出错了');
      // 正文/出错行都由桥端写进流水广播回来（kx_log），这里不重复入列
    },

    onKxStep: function (frame) {
      if (!this.kxBusy) return;
      this.kxBusyStep = rckxString(frame.name);
      this.kxNow = Date.now();
    },

    // 端侧工具执行（桥端模型点名 → kx_tool_call → 这里本地跑 → kx.tool_result）
    onKxToolCall: function (frame) {
      var self = this;
      var key = rckxString(frame.key);
      if (!key) return;
      var name = rckxString(frame.name);
      var args = (frame.arguments && typeof frame.arguments === 'object') ? frame.arguments : {};
      var p;
      try { p = this.kxExecTool(name, args); } catch (e) {
        p = Promise.resolve({ ok: false, error: String((e && e.message) || e).slice(0, 200) });
      }
      Promise.resolve(p).then(function (result) {
        self.rcSend('kx.tool_result', { key: key, result: result && typeof result === 'object' ? result : { ok: false, error: '端侧回执格式错误' } });
      }, function (err) {
        self.rcSend('kx.tool_result', { key: key, result: { ok: false, error: String((err && err.message) || err).slice(0, 200) } });
      });
    },

    kxExecTool: function (name, a) {
      var dbase = this.$rccwsDbase;
      var sid = rckxString(a.session_id);
      switch (name) {
        case 'list_sessions': {
          var ids = this.rcSessionHistory || [];
          var st = this.rcSessState || {};
          var out = [];
          for (var i = 0; i < ids.length; i++) {
            var e = st[ids[i]] || {};
            out.push({ id: ids[i], title: rckxString(e.remark) || rckxString(e.title) || ids[i], remark: rckxString(e.remark), running: e.running === true, last_text: rckxString(e.lastText) });
          }
          return { ok: true, brief: out.length + ' 个', sessions: out };
        }
        case 'read_session': {
          if (!sid) return { ok: false, error: '缺 session_id' };
          var win;
          try { win = rcMsgReadWindow(dbase, sid, 1); } catch (e) { win = null; }
          var msgs = (win && win.messages) || [];
          var limit = Math.min(20, Math.max(1, parseInt(a.limit, 10) || 8));
          var tail = [];
          for (var j = Math.max(0, msgs.length - limit); j < msgs.length; j++) {
            var m = msgs[j] || {};
            if (!m.text) continue;
            tail.push({ role: m.role === 'user' ? 'user' : (m.role === 'tool' ? 'tool' : 'cc'), text: rckxString(m.text).slice(0, 400) });
          }
          if (!tail.length) return { ok: false, error: '本地无该会话记录' };
          var se = (this.rcSessState || {})[sid] || {};
          return { ok: true, brief: '最近 ' + tail.length + ' 条', title: rckxString(se.title) || sid, messages: tail };
        }
        case 'open_session': {
          if (!sid) return { ok: false, error: '缺 session_id' };
          if ((this.rcSessionHistory || []).indexOf(sid) < 0) return { ok: false, error: 'unknown_session' };
          // 本地秒开（不要求在线）：复用 onPickSession 的清场与装载步骤，
          // 掉线时也能看本地记录；在线则顺带 resume 接管
          this.kxViewActive = false;
          this._rcResendText = '';
          this.saveLocalMessages();
          this.streamingMsg = null;
          this.turnRunning = false;
          this.rcSessionId = sid;
          this.rememberSession(sid);
          this._notifyBgEngine('set_active', { sid: sid });
          this.markSessRead(sid);
          this.msgs = [];
          this.askMap = {};
          this.selChoices = [];
          this.msgHasOlder = false;
          this.msgStartShard = 0;
          this.msgEndShard = -1;
          if (!this.loadLocalMessages(sid) && this.rcWsConnected) {
            this.rcLoadingSession = true;
            this.rcSend('new_session', { session_id: sid, resume: true, permission_mode: this.permModeParam(), channel: this.rcChannel || undefined, model: this.channelBoundModel(this.rcChannel) || undefined });
          }
          this.scrollBottom();
          return { ok: true, brief: '已在笔上打开' };
        }
        case 'send_to_session': {
          if (!sid || !rckxString(a.text).trim()) return { ok: false, error: '缺 session_id/text' };
          if (!this.rcWsConnected) return { ok: false, error: '桥未连接' };
          var echo = this.rcSend('send', { session_id: sid, text: rckxString(a.text), stream: true, permission_mode: this.permModeParam() });
          if (!echo) return { ok: false, error: '发送失败（连接断开）' };
          return { ok: true, brief: '已发出', note: '回复异步推送，稍后用 read_session 查看' };
        }
        case 'stop_session': {
          if (!sid) return { ok: false, error: '缺 session_id' };
          if (!this.rcWsConnected) return { ok: false, error: '桥未连接' };
          this.rcSend('stop', { session_id: sid });
          return { ok: true, brief: '已请求停止' };
        }
        case 'watch_session': {
          if (!sid) return { ok: false, error: '缺 session_id' };
          var wmap = rckxWatchesRead(dbase);
          wmap[sid] = { note: rckxString(a.note).slice(0, 80), once: a.once !== false, at: Date.now() };
          rckxWatchesWrite(dbase, wmap);
          return { ok: true, brief: '已挂设备侧盯梢（完成时通知主人并唤醒你）' };
        }
        case 'notify': {
          this.kxNotify(rckxString(a.title) || '卡西', rckxString(a.text));
          return { ok: true, brief: '已通知' };
        }
        case 'set_timer': {
          var mins = Number(a.minutes) || 0;
          var secs = Number(a.seconds) || 0;
          var ms = Math.round(mins * 60000 + secs * 1000);
          if (!(ms >= 5000)) return { ok: false, error: '时长太短（至少 5 秒）' };
          return this.kxEngineTool(name, {
            at: Date.now() + ms,
            label: rckxString(a.label) || '计时',
            instruction: rckxString(a.instruction)
          });
        }
        case 'set_alarm': {
          var at = rckxNextAt(a.time);
          if (!at) return { ok: false, error: '时间格式应为 HH:MM' };
          return this.kxEngineTool(name, {
            at: at,
            label: rckxString(a.label) || '闹钟',
            daily: a.daily === true,
            instruction: rckxString(a.instruction)
          });
        }
        case 'cancel_alarm': return this.kxEngineTool(name, { id: rckxString(a.id) });
        case 'memo_add': return rckxMemoAdd(dbase, a.text);
        case 'memo_list': {
          var pend = [];
          var list = rckxMemosRead(dbase);
          for (var k = 0; k < list.length; k++) {
            if (list[k] && !list[k].done) pend.push(list[k]);
          }
          return { ok: true, brief: pend.length + ' 条', memos: pend };
        }
        case 'memo_done': {
          var mid = rckxString(a.id);
          var l2 = rckxMemosRead(dbase);
          var hit = false;
          for (var n = 0; n < l2.length; n++) {
            if (l2[n] && l2[n].id === mid) { l2[n].done = true; hit = true; break; }
          }
          if (!hit) return { ok: false, error: '无该备忘' };
          rckxMemosWrite(dbase, l2);
          return { ok: true, brief: '已完成' };
        }
        default:
          return { ok: false, error: 'unknown_tool: ' + name };
      }
    },

    // 闹钟/计时类：真正的定时器都在桌面引擎手里（页面关了也要能响），经全局
    // 总线交给 rckxBgMixin 执行、rckx_bg_tool_result 回执；引擎不在就直说
    kxEngineTool: function (name, data) {
      if (typeof $falcon === 'undefined' || !$falcon || typeof $falcon.trigger !== 'function') {
        return Promise.resolve({ ok: false, error: '桌面引擎不在，定时不生效' });
      }
      var self = this;
      return new Promise(function (resolve) {
        var tag = 'et' + (++rckxSeq);
        self._kxEngineWaits = self._kxEngineWaits || {};
        self._kxEngineWaits[tag] = { resolve: resolve, timer: setTimeout(function () {
          var wait = self._kxEngineWaits ? self._kxEngineWaits[tag] : null;
          if (wait) { clearTimeout(wait.timer); delete self._kxEngineWaits[tag]; }
          resolve({ ok: false, error: '引擎无应答' });
        }, 2500) };
        $falcon.trigger('rckx_bg_tool', { tag: tag, name: name, data: data });
      });
    },

    // 桌面通知（页面上下文：$rcBgDbase 已在 initKaxi 别名好）
    kxNotify: function (title, text) {
      try {
        pushDesktopNotification(this, {
          title: '● ' + title,
          desc: rckxString(text).replace(/\s+/g, ' ').slice(0, 60),
          color: '#b084d9',
          route: 'rccws',
          _mergeKey: 'rckx'
        });
      } catch (e) {}
    },

    // 本地入流水（离线留痕）：直接进仓 + 尝试上报（没连上就等 kx.history 对表补）
    kxPushLocal: function (entry) {
      var e = rckxNormEntry(entry);
      if (!e) return;
      var r = rckxMergeEntries(this.kxLog, [e]);
      this.kxLog = r.list;
      rckxSaveLog(this.$rccwsDbase, r.list);
      this.rcSend('kx.log', { entries: [e] });
      if (!this.kxViewActive) this.kxBumpUnread(r.added);
      this.kxScrollBottom();
    },

    // ===== 角标 =====
    kxCountUnread: function () {
      var ts = 0;
      try { ts = Number(this.$rccwsDbase.read(RCKX_READ_TS_KEY)) || 0; } catch (e) {}
      var n = 0;
      var list = this.kxLog;
      for (var i = list.length - 1; i >= 0; i--) {
        var e = list[i];
        if (!e || e.ts <= ts) break;
        if (e.role === 'kx' || e.role === 'sys' || e.role === 'trigger') n += 1;
      }
      return n;
    },
    kxBumpUnread: function (added) {
      var n = 0;
      for (var i = 0; i < added.length; i++) {
        var r = added[i] && added[i].role;
        if (r === 'kx' || r === 'sys' || r === 'trigger') n += 1;
      }
      if (n) this.kxUnread = (parseInt(this.kxUnread, 10) || 0) + n;
    },
    kxMarkRead: function () {
      this.kxUnread = 0;
      try { this.$rccwsDbase.write(RCKX_READ_TS_KEY, Date.now()); } catch (e) {}
    },

    // ===== 连接生命周期钩子（onRccwsConnected / onRccwsDisconnected / 超时调）=====
    kxOnConnected: function () {
      this.rcSend('kx.history', {}); // 全量对表（merge 在 onKxHistory；本地多出的回传补报）
    },
    kxOnDisconnected: function () {
      // 断线不等于失败：桥端轮还在跑的话，结果会进流水，重连 kx.history 就能看到
      if (this.kxBusy) this.kxEndTurn(false, '连接断开，回复若已完成会稍后出现在流水里');
    },
    kxOnRequestTimeout: function (echo) {
      if (echo && echo !== this.kxWaitEcho) return;
      if (this.kxBusy) this.kxEndTurn(false, '请求超时');
    },

    // ===== 视图与滚动（rccws.vue 调）=====
    kxScrollBottom: function () {
      var self = this;
      if (!this.kxViewActive) return;
      if (this._kxScrollTimer) { clearTimeout(this._kxScrollTimer); this._kxScrollTimer = null; }
      this.$nextTick(function () {
        if (self._kxScrollTimer) { clearTimeout(self._kxScrollTimer); self._kxScrollTimer = null; }
        self._kxScrollTimer = setTimeout(function () {
          self._kxScrollTimer = null;
          try {
            var el = self.$refs.kxBottomAnchor;
            if (el) self.$page.$dom.scrollToElement(el, { offset: -12 });
          } catch (e) {}
        }, 50);
      });
    },
    kxBusyText: function () {
      if (!this.kxBusy) return '';
      var s = Math.max(0, Math.round(((this.kxNow || Date.now()) - this.kxBusyStart) / 1000));
      var t = '思考中 ' + s + 's';
      if (this.kxBusyStep) t += ' · ' + this.kxBusyStep;
      return t;
    },

    // 盯梢触发：final 帧到达（本会话 onFinal / 他会话 syncSessStateFromFrame）时调
    kxWatchFire: function (sid) {
      if (!sid) return;
      var dbase = this.$rccwsDbase;
      var wmap = rckxWatchesRead(dbase);
      var w = wmap[sid];
      if (!w) return;
      if (w.once !== false) { // 先摘牌再发，final 广播两路（页面+引擎转发）不会双发
        delete wmap[sid];
        rckxWatchesWrite(dbase, wmap);
      }
      var e = (this.rcSessState || {})[sid] || {};
      var title = rckxString(e.remark) || rckxString(e.title) || sid;
      this.kxNotify(title + ' 完成', w.note || '盯梢的会话完成了一轮');
      this.kxTurn(this.kxTriggerPrompt({ kind: 'watch', label: title, note: w.note }), { trigger: this.kxTriggerLabel({ kind: 'watch', label: title }) });
    }
  }
};

// ============================================================================
// 2. 桌面引擎 Mixin（desktop.vue 混入，紧挨 rccBgMixin）
//    职责：① 闹钟/计时的真定时器（页面关了也响）② 引擎独守时的 kx 流水记账、
//    端侧工具执行（子集）、独立回合 ③ 到点触发的「前台优先、引擎兜底」分发
// ============================================================================
export const rckxBgMixin = {
  data: function () {
    return {
      _rckxTimers: {},      // 计时器（进程内存活，重启即失——不持久，闹钟才持久）
      _rckxAlarmTicker: null,
      _rckxFireClaims: {},  // token → true（前台认领标记）
      _rckxEchoSeq: 0
    };
  },
  beforeDestroy: function () {
    if (this._rckxAlarmTicker) { clearInterval(this._rckxAlarmTicker); this._rckxAlarmTicker = null; }
    var ts = this._rckxTimers || {};
    for (var k in ts) { if (ts[k] && ts[k].timer) clearTimeout(ts[k].timer); }
    if (typeof $falcon !== 'undefined') {
      if (this._rckxBgToolHandler) { try { $falcon.off('rckx_bg_tool', this._rckxBgToolHandler); } catch (e) {} }
      if (this._rckxClaimHandler) { try { $falcon.off('rckx_alarm_claim', this._rckxClaimHandler); } catch (e) {} }
    }
  },
  methods: {
    // desktop.vue 装配：initRccwsBackground(M) 之后紧跟一句 initRckxBackground()
    initRckxBackground: function () {
      var self = this;
      if (!this.$rcBgDbase) return;
      if (typeof $falcon !== 'undefined') {
        this._rckxBgToolHandler = function (e) { self.handleRckxBgTool(e); };
        $falcon.on('rckx_bg_tool', this._rckxBgToolHandler);
        this._rckxClaimHandler = function (e) {
          var p = (e && e.data !== undefined ? e.data : e) || {};
          if (p.token) self._rckxFireClaims[p.token] = true;
        };
        $falcon.on('rckx_alarm_claim', this._rckxClaimHandler);
      }
      if (this._rckxAlarmTicker) clearInterval(this._rckxAlarmTicker);
      this._rckxAlarmTicker = setInterval(function () { self.rckxAlarmTick(); }, RCKX_ALARM_TICK_MS);
      this.rckxAlarmTick();
      this._rckxFireClaims = {};
    },

    // ---- 闹钟/计时（页面的 set_timer/set_alarm 经 rckx_bg_tool 到这里）----
    handleRckxBgTool: function (e) {
      var p = (e && e.data !== undefined ? e.data : e) || {};
      var d = p.data || {};
      var res = this.rckxBgExecTool(p.name, d);
      // 回执走回页面的等待 promise（kxEngineTool 2500ms 超时）
      if (p.tag && typeof $falcon !== 'undefined') {
        $falcon.trigger('rckx_bg_tool_result', { tag: p.tag, result: res });
      }
    },

    rckxBgExecTool: function (name, d) {
      var dbase = this.$rcBgDbase;
      if (!dbase) return { ok: false, error: '引擎存储不可用' };
      if (name === 'set_timer' || name === 'set_alarm') {
        var at = Number(d.at) || 0;
        if (!at || at < Date.now()) return { ok: false, error: '时间无效' };
        var alarms = rckxAlarmsRead(dbase);
        // 计时也进闹钟表（统一到点扫描）；区别：计时一次性、闹钟可 daily 滚动
        var id = 'a' + Date.now().toString(36) + ((rckxSeq = (rckxSeq + 1) % 36)).toString(36);
        alarms.push({ id: id, at: at, label: rckxString(d.label) || '提醒', daily: name === 'set_alarm' && d.daily === true, instruction: rckxString(d.instruction) });
        rckxAlarmsWrite(dbase, alarms);
        return { ok: true, brief: (name === 'set_alarm' ? '闹钟已设 ' : '计时已设 ') + rckxFmtHHMM(at), id: id };
      }
      if (name === 'cancel_alarm') {
        var list = rckxAlarmsRead(dbase);
        var next = [];
        var hit = false;
        for (var i = 0; i < list.length; i++) {
          if (list[i] && list[i].id === rckxString(d.id)) { hit = true; continue; }
          next.push(list[i]);
        }
        if (!hit) return { ok: false, error: '无该闹钟' };
        rckxAlarmsWrite(dbase, next);
        return { ok: true, brief: '已取消' };
      }
      if (name === 'notify') {
        this.rckxBgNotify(rckxString(d.title) || '卡西', rckxString(d.text));
        return { ok: true, brief: '已通知' };
      }
      if (name === 'memo_add') return rckxMemoAdd(dbase, d.text);
      if (name === 'memo_list') {
        var pend = [];
        var ms = rckxMemosRead(dbase);
        for (var j = 0; j < ms.length; j++) { if (ms[j] && !ms[j].done) pend.push(ms[j]); }
        return { ok: true, brief: pend.length + ' 条', memos: pend };
      }
      if (name === 'memo_done') {
        var mid = rckxString(d.id);
        var l = rckxMemosRead(dbase);
        var done = false;
        for (var n = 0; n < l.length; n++) { if (l[n] && l[n].id === mid) { l[n].done = true; done = true; break; } }
        if (!done) return { ok: false, error: '无该备忘' };
        rckxMemosWrite(dbase, l);
        return { ok: true, brief: '已完成' };
      }
      return { ok: false, error: '引擎不支持该工具（页面未打开时只有设备子集）' };
    },

    rckxAlarmTick: function () {
      var dbase = this.$rcBgDbase;
      if (!dbase) return;
      var alarms = rckxAlarmsRead(dbase);
      if (!alarms.length) return;
      var now = Date.now();
      var rest = [];
      for (var i = 0; i < alarms.length; i++) {
        var a = alarms[i];
        if (!a || !a.at) continue;
        if (Number(a.at) > now) { rest.push(a); continue; }
        // 到点：daily 滚到明天同一时刻，一次性直接出表
        if (a.daily) rest.push({ id: a.id, at: Number(a.at) + 86400000, label: a.label, daily: true, instruction: a.instruction });
        this._rckxFire({ kind: 'alarm', label: a.label || '闹钟', instruction: a.instruction, daily: a.daily === true });
      }
      rckxAlarmsWrite(dbase, rest);
    },

    // 到点分发：先广播给前台（页面有全量工具表），800ms 没人认领再自己发；
    // 引擎也没连接就通知兜底 + 本地留痕，主人打开就能看到
    _rckxFire: function (p) {
      var self = this;
      p.token = 'ft' + Date.now().toString(36) + ((rckxSeq = (rckxSeq + 1) % 1296)).toString(36);
      try {
        if (typeof $falcon !== 'undefined' && typeof $falcon.trigger === 'function') {
          $falcon.trigger('rckx_alarm_fired', p);
        }
      } catch (e) {}
      setTimeout(function () {
        if (self._rckxFireClaims[p.token]) return;
        if (self.rcBgWs && self.rcBgConnected) {
          self.rckxBgKxTurn(self._rckxTriggerPrompt(p), self._rckxTriggerLabel(p));
        } else {
          self.rckxBgNotify(p.label || '提醒', p.instruction || '到点了');
          var r = rckxMergeEntries(rckxLoadLog(self.$rcBgDbase), [{ role: 'sys', text: '⏰ ' + (p.label || '提醒') + ' 到点了（当时未连接，未能唤醒卡西）' }]);
          rckxSaveLog(self.$rcBgDbase, r.list);
        }
      }, RCKX_CLAIM_WAIT_MS);
    },

    _rckxTriggerLabel: function (p) {
      var label = rckxString(p.label) || '提醒';
      return '⏰ ' + (p.daily ? '每日闹钟「' : '闹钟「') + label + '」到点了';
    },
    _rckxTriggerPrompt: function (p) {
      var label = rckxString(p.label) || '提醒';
      return '［定时触发］' + (p.daily ? '每日闹钟' : '闹钟/计时') + '「' + label + '」到点了。'
        + (rckxString(p.instruction) || '按之前主人的嘱咐处理；没有具体嘱咐就提醒主人时间到了。');
    },

    // 引擎独守时自己发起的卡西回合（子集工具表；回复经 kx_log 流水回来）
    rckxBgKxTurn: function (text, trigger) {
      if (!this.rcBgWs || !this.rcBgConnected) return;
      this._rckxEchoSeq += 1;
      var frame = {
        action: 'kx.chat',
        params: {
          agent: true,
          text: text,
          tools: RCKX_BG_TOOLS,
          system: '你是卡西，主人的智能体管家，住在一台词典笔里。当前时间：' + rckxNowText() + '。笔屏很小：回复极简，要动作用工具。'
        },
        echo: 'kxg' + this._rckxEchoSeq
      };
      try { this.rcBgWs.send(JSON.stringify(frame)); } catch (e) {}
    },

    // ---- 引擎侧 kx 帧（rccBgMixin._handleRccwsBgFrame 在「独守」路径转来）----
    rckxBgFrame: function (frame) {
      var type = rckxString(frame.post_type);
      var dbase = this.$rcBgDbase;
      if (!dbase) return;
      if (type === 'kx_log') {
        var r = rckxMergeEntries(rckxLoadLog(dbase), frame.entries);
        rckxSaveLog(dbase, r.list);
        // 主人没开页面时卡西回了话：桌面通知（mergeKey 合并，别刷屏）
        for (var i = 0; i < r.added.length; i++) {
          if (r.added[i].role === 'kx') {
            this.rckxBgNotify('卡西', rckxString(r.added[i].text).replace(/\s+/g, ' ').slice(0, 60));
            break;
          }
        }
      } else if (type === 'kx_history') {
        var remote = Array.isArray(frame.entries) ? frame.entries : [];
        var eids = {};
        for (var j = 0; j < remote.length; j++) { if (remote[j] && remote[j].eid) eids[remote[j].eid] = 1; }
        var r2 = rckxMergeEntries(rckxLoadLog(dbase), remote);
        rckxSaveLog(dbase, r2.list);
        var back = [];
        for (var k = 0; k < r2.list.length; k++) { if (!eids[r2.list[k].eid]) back.push(r2.list[k]); }
        for (var m = 0; m < back.length; m += 20) {
          this._rckxBgSend({ action: 'kx.log', params: { entries: back.slice(m, m + 20) }, echo: 'kxlg' + (++this._rckxEchoSeq) });
        }
      } else if (type === 'kx_tool_call') {
        var key = rckxString(frame.key);
        if (!key) return;
        var res = this.rckxBgExecTool(rckxString(frame.name), (frame.arguments && typeof frame.arguments === 'object') ? frame.arguments : {});
        this._rckxBgSend({ action: 'kx.tool_result', params: { key: key, result: res } });
      }
      // kx_reply/kx_step/kx_logged：引擎发起的回合只关心结果入流水（kx_log 已覆盖）
    },

    _rckxBgSend: function (frame) {
      if (!this.rcBgWs || !this.rcBgConnected) return;
      try { this.rcBgWs.send(JSON.stringify(frame)); } catch (e) {}
    },

    // 引擎连接建立钩子（rccBgMixin.markRccwsBgConnected 调）：全量对表流水
    rckxBgOnConnected: function () {
      this._rckxBgSend({ action: 'kx.history', params: {}, echo: 'kxh' + (++this._rckxEchoSeq) });
    },

    rckxBgNotify: function (title, text) {
      try {
        pushDesktopNotification(this, {
          title: '● ' + title,
          desc: rckxString(text).replace(/\s+/g, ' ').slice(0, 60),
          avatarUrl: (typeof this.rcIconUrl === 'string') ? this.rcIconUrl : '',
          color: '#b084d9',
          route: 'rccws',
          _mergeKey: 'rckx'
        });
      } catch (e) {}
    },

    // 引擎独守时盯梢触发（rccBgMixin final 分支调）
    rckxBgWatchFire: function (sid) {
      if (!sid || !this.$rcBgDbase) return;
      var wmap = rckxWatchesRead(this.$rcBgDbase);
      var w = wmap[sid];
      if (!w) return;
      if (w.once !== false) {
        delete wmap[sid];
        rckxWatchesWrite(this.$rcBgDbase, wmap);
      }
      this.rckxBgNotify(sid + ' 完成', w.note || '盯梢的会话完成了一轮');
      if (this.rcBgWs && this.rcBgConnected) {
        this.rckxBgKxTurn('［会话完成触发］编程会话「' + sid + '」刚完成一轮任务'
          + (rckxString(w.note) ? '（盯梢要点：' + rckxString(w.note) + '）' : '')
          + '。用 session_read 查结果：有结论就向主人汇报，没完就简报一句进展。', '✅ ' + sid + ' 完成');
      }
    }
  }
};

export {
  rckxString,
  rckxEid,
  rckxNormEntry,
  rckxMergeEntries,
  rckxLoadLog,
  rckxSaveLog,
  rckxMemosRead,
  rckxMemosWrite,
  rckxAlarmsRead,
  rckxAlarmsWrite,
  rckxWatchesRead,
  rckxWatchesWrite,
  rckxNextAt,
  rckxNowText,
  RCKX_TOOLS,
  RCKX_LOG_KEY,
  RCKX_MEMOS_KEY,
  RCKX_ALARMS_KEY,
  RCKX_WATCHES_KEY
};
