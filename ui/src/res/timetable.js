// 课程表共享逻辑：timetable.vue（编辑/展示）与 desktop.vue（日期旁「下一节课」）
// 共用同一份 Dbase 数据（TT_DB_KEY），保证桌面徽标与 app 内完全一致。
// 笔端约束：颜色一律纯色（linear-gradient/文字 rgba 不可靠，见 memory）。

export const TT_DB_KEY = 'timetable_data_v1';

// 默认作息（8 节，初中常见时段；节次时间可逐节点改）
export const TT_DEFAULT_PERIODS = [
  { s: '08:00', e: '08:45' },
  { s: '08:55', e: '09:40' },
  { s: '10:00', e: '10:45' },
  { s: '10:55', e: '11:40' },
  { s: '14:00', e: '14:45' },
  { s: '14:55', e: '15:40' },
  { s: '16:00', e: '16:45' },
  { s: '16:55', e: '17:40' }
];

export const TT_DAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

// 学科配色：按名字散列到固定色，同一学科永远同色（纯色底 + 白字）
var TT_PALETTE = ['#6d8cff', '#ff8a5c', '#5cba6d', '#e0699e', '#9b7cff', '#e6b422', '#4db6c5', '#c96a5a', '#8ab04b', '#d98cc0'];

export function ttSubjectColor(name) {
  if (!name) return '#3a3a44';
  var h = 0;
  var s = String(name);
  for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return TT_PALETTE[h % TT_PALETTE.length];
}

// '08:05' → 485；非法 → -1
export function ttMinutes(hhmm) {
  if (typeof hhmm !== 'string') return -1;
  var m = hhmm.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return -1;
  var h = Number(m[1]);
  var mi = Number(m[2]);
  if (h > 24 || mi > 59) return -1;
  return h * 60 + mi;
}

// '08:00' ↔ 480
export function ttFmtTime(min) {
  var h = Math.floor(min / 60);
  var m = min % 60;
  return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}

// 读入容错：无数据给默认作息；有数据信任用户设定的节数/天数，
// 只修单条时间字段与 grid 裁齐（用户删节后不能被补回去）
export function ttNormalize(raw) {
  var d = raw;
  if (!d || typeof d !== 'object') d = {};
  var days = Number(d.days);
  if (!(days === 5 || days === 6 || days === 7)) days = 5;
  var hadPeriods = Array.isArray(d.periods);
  var periods = hadPeriods ? d.periods.slice(0, 12) : [];
  if (!hadPeriods) periods = TT_DEFAULT_PERIODS.slice();
  for (var i = 0; i < periods.length; i++) {
    var p = periods[i];
    var def = TT_DEFAULT_PERIODS[i] || TT_DEFAULT_PERIODS[TT_DEFAULT_PERIODS.length - 1];
    var s = ttMinutes(p && p.s) >= 0 ? p.s : def.s;
    var e = ttMinutes(p && p.e) >= 0 ? p.e : def.e;
    periods[i] = { s: s, e: e };
  }
  var grid = Array.isArray(d.grid) ? d.grid : [];
  for (var pi = 0; pi < periods.length; pi++) {
    var row = Array.isArray(grid[pi]) ? grid[pi].slice() : [];
    for (var di = 0; di < days; di++) {
      if (typeof row[di] !== 'string') row[di] = '';
      row[di] = row[di].slice(0, 10).trim();
    }
    grid[pi] = row.slice(0, days);
  }
  return { days: days, periods: periods, grid: grid };
}

export function ttIsDefault(raw) {
  return !raw || typeof raw !== 'object';
}

// 核心：给定时刻算「正在上 / 下一节」。
// 返回 { weekend, ongoing: {subject, endMin, remain} | null,
//        next: {subject, startMin, endMin, inMin} | null }
export function ttComputeStatus(data, now) {
  var st = { weekend: false, ongoing: null, next: null };
  if (!data || !data.periods || !data.grid) return st;
  var dayIdx = (now.getDay() + 6) % 7; // 周一=0
  if (dayIdx >= data.days) { st.weekend = true; return st; }
  var cur = now.getHours() * 60 + now.getMinutes();
  var periods = data.periods;
  var row = data.grid;
  for (var i = 0; i < periods.length; i++) {
    var s = ttMinutes(periods[i].s);
    var e = ttMinutes(periods[i].e);
    if (s < 0 || e < 0 || e < s) continue;
    var subject = row[i] ? (row[i][dayIdx] || '') : '';
    if (!subject) continue;
    if (cur >= s && cur <= e) {
      st.ongoing = { subject: subject, startMin: s, endMin: e, remain: e - cur };
      // 下一节可能就在本轮循环后面，继续找
    } else if (s > cur) {
      st.next = { subject: subject, startMin: s, endMin: e, inMin: s - cur };
      break; // 最早开始的下一节
    }
  }
  return st;
}

// 桌面徽标文案：短、一行、无课时返回 ''（不占位）
// 下节·语文 12分 / 下节·语文 10:00 / 已放学 / 周末
export function ttDesktopText(data, now) {
  if (ttIsDefault(data)) return '';
  var st = ttComputeStatus(ttNormalize(data), now);
  if (st.weekend) return '周末';
  if (st.next) {
    var tail = st.next.inMin <= 99 ? (st.next.inMin + '分') : ttFmtTime(st.next.startMin);
    return '下节 ' + st.next.subject + ' ' + tail;
  }
  return '已放学';
}

// 解析 Ai 识别回包：容忍 ```json 围栏、前后闲话、单引号外的花括号截取。
// 返回 ttNormalize 过的 {days, periods, grid}，失败返回 null。
// periods/grid 尽量保留 Ai 读数（含空格的科目名），坏字段修默认。
export function ttParseAiJson(text) {
  if (typeof text !== 'string' || !text) return null;
  var s = text.replace(/```json/gi, '```').replace(/```/g, '');
  var lo = s.indexOf('{');
  var hi = s.lastIndexOf('}');
  if (lo < 0 || hi <= lo) return null;
  var obj = null;
  try { obj = JSON.parse(s.slice(lo, hi + 1)); } catch (e) { return null; }
  if (!obj || typeof obj !== 'object') return null;

  // days：5/6/7；非法则按 grid 最宽行推断，再不行默认 5
  var days = Number(obj.days);
  if (!(days === 5 || days === 6 || days === 7)) {
    days = 5;
    if (Array.isArray(obj.grid)) {
      var widest = 0;
      for (var w = 0; w < obj.grid.length; w++) {
        if (Array.isArray(obj.grid[w])) widest = Math.max(widest, obj.grid[w].length);
      }
      if (widest >= 7) days = 7;
      else if (widest === 6) days = 6;
    }
  }

  // periods：Ai 给的每节时间逐条校验，坏条目修默认作息
  var periods = Array.isArray(obj.periods) ? obj.periods.slice(0, 12) : [];
  if (!periods.length) return null;
  for (var i = 0; i < periods.length; i++) {
    var p = periods[i] || {};
    var ps = (p.s !== undefined ? p.s : p.start);
    var pe = (p.e !== undefined ? p.e : p.end);
    var def = TT_DEFAULT_PERIODS[i] || TT_DEFAULT_PERIODS[TT_DEFAULT_PERIODS.length - 1];
    periods[i] = {
      s: ttMinutes(ps) >= 0 ? String(ps) : def.s,
      e: ttMinutes(pe) >= 0 ? String(pe) : def.e
    };
  }

  // grid：二维化 + 裁齐 days + 科目名清洗（10 字内）
  var grid = [];
  var src = Array.isArray(obj.grid) ? obj.grid : [];
  for (var pi = 0; pi < periods.length; pi++) {
    var row = Array.isArray(src[pi]) ? src[pi] : [];
    var out = [];
    for (var di = 0; di < days; di++) {
      var cell = row[di];
      out.push(typeof cell === 'string' ? cell.trim().slice(0, 10) : (cell === undefined || cell === null ? '' : String(cell).trim().slice(0, 10)));
    }
    grid.push(out);
  }
  // 全空表视为识别失败
  var any = false;
  for (var a = 0; a < grid.length && !any; a++) {
    for (var b = 0; b < grid[a].length; b++) {
      if (grid[a][b]) { any = true; break; }
    }
  }
  if (!any) return null;
  return ttNormalize({ days: days, periods: periods, grid: grid });
}
