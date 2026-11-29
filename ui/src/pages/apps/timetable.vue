<template>
  <div class="page">
    <!-- ===== 顶栏 ===== -->
    <div class="topbar">
      <text class="zt-brand-inline">Ztai</text>
      <div class="title-box">
        <text class="title">课程表</text>
        <text class="subtitle">{{ todayLabel }}</text>
      </div>
      <div class="top-actions">
        <div class="chip chip-ai" @click="openAiPanel"><text class="chip-txt">Ai 拍照填入</text></div>
        <div class="chip" @click="toggleDays"><text class="chip-txt">{{ data.days === 5 ? '切7天' : '切5天' }}</text></div>
        <div class="chip" @click="addPeriod"><text class="chip-txt">+节</text></div>
        <div class="chip" @click="removePeriod"><text class="chip-txt">-节</text></div>
        <div class="chip" @click="resetTimes"><text class="chip-txt">默认时间</text></div>
        <div class="chip chip-danger" @click="askClear"><text class="chip-txt">清空课表</text></div>
      </div>
    </div>

    <!-- ===== 下一节课（横屏超宽：单行细条，不占纵向空间） ===== -->
    <div class="hero">
      <div class="hero-row" v-if="status.next || status.ongoing">
        <text class="hero-tag">{{ status.ongoing ? '正在上' : '下一节' }}</text>
        <text class="hero-subject" :style="{ color: ttSubjectColor(status.ongoing ? status.ongoing.subject : status.next.subject) }">{{ status.ongoing ? status.ongoing.subject : status.next.subject }}</text>
        <text class="hero-time">{{ status.ongoing
          ? ttFmtTime(status.ongoing.startMin) + '-' + ttFmtTime(status.ongoing.endMin)
          : ttFmtTime(status.next.startMin) + '-' + ttFmtTime(status.next.endMin) }}</text>
        <text class="hero-count">{{ status.ongoing
          ? ('还剩 ' + status.ongoing.remain + ' 分')
          : (status.next.inMin <= 99 ? status.next.inMin + ' 分后上课' : ttFmtTime(status.next.startMin) + ' 上课') }}</text>
        <text class="hero-after" v-if="status.ongoing && status.next">· 下节 {{ status.next.subject }} {{ ttFmtTime(status.next.startMin) }}</text>
      </div>
      <text class="hero-empty" v-else>{{ hasAnyCourse ? (status.weekend ? '今天周末，没有课' : '今天课程结束') : '还没有课程：点格子添加，或用「Ai 拍照填入」' }}</text>
    </div>

    <!-- ===== 表格（竖向滚动 + 横向滚动嵌套） ===== -->
    <scroller class="grid-scroll">
      <scroller class="grid-hscroll" scroll-direction="horizontal" show-scrollbar="false">
      <div class="grid" :style="{ width: gridWidth + 'px' }">
        <!-- 表头 -->
        <div class="grid-row grid-head">
          <div class="cell cell-corner"><text class="corner-txt">节</text></div>
          <div v-for="di in data.days" :key="'h' + di" class="cell cell-day" :class="[di - 1 === todayIdx ? 'cell-day-today' : '']">
            <text class="day-txt" :class="[di - 1 === todayIdx ? 'day-txt-today' : '']">{{ TT_DAY_NAMES[di - 1] }}</text>
          </div>
        </div>
        <!-- 数据行 -->
        <div v-for="(row, pi) in data.grid" :key="'r' + pi" class="grid-row">
          <div class="cell cell-period" @click="editPeriodTime(pi)">
            <text class="period-no">{{ pi + 1 }}</text>
            <text class="period-time">{{ data.periods[pi].s }}</text>
          </div>
          <div v-for="(subject, di) in row" :key="'c' + pi + '-' + di"
               class="cell cell-subject" :class="[di === todayIdx ? 'cell-today-col' : '', pi === currentPeriodIdx ? 'cell-now-row' : '']"
               @click="editCell(pi, di)">
            <text v-if="subject" class="subject-txt" :style="{ color: ttSubjectColor(subject) }">{{ subject }}</text>
            <text v-else class="subject-empty">+</text>
          </div>
        </div>
      </div>
      </scroller>
    </scroller>

    <!-- 清空确认 -->
    <div v-if="showClearModal" class="modal-mask" @click="showClearModal = false">
      <div class="modal-card" @click.stop>
        <text class="modal-title">清空全部课程</text>
        <text class="modal-desc">将删除所有学科与自定义时间（不可恢复），确定吗？</text>
        <div class="modal-actions">
          <text class="modal-btn modal-cancel" @click="showClearModal = false">取消</text>
          <text class="modal-btn modal-ok" @click="doClear">清空</text>
        </div>
      </div>
    </div>

    <!-- Ai 拍照识别面板 -->
    <div v-if="aiPanel" class="ai-mask" @click="closeAiPanel">
      <div class="ai-card" @click.stop>
        <text class="ai-title">Ai 识别课程表</text>
        <text class="ai-desc">多张照片拍摄同一张课程表的不同部分，Ai 会合并识别（只提取科目和时间）。可反复从相册追加。</text>
        <div class="ai-thumbs">
          <div v-for="(img, i) in aiImages" :key="'ai' + i" class="ai-thumb-box">
            <image class="ai-thumb" :src="img.preview"></image>
            <div class="ai-thumb-x" @click="removeAiImage(i)"><text class="ai-thumb-x-txt">×</text></div>
          </div>
          <div class="ai-add" @click="pickFromGallery"><text class="ai-add-txt">+ 相册选图</text></div>
        </div>
        <text v-if="aiStatus" class="ai-status">{{ aiStatus }}</text>
        <div class="ai-actions">
          <text class="ai-btn ai-cancel" @click="closeAiPanel">关闭</text>
          <text class="ai-btn ai-go" @click="runAiRecognize">{{ aiBusy ? '识别中…' : '开始识别' }}</text>
        </div>
      </div>
    </div>

    <!-- 识别结果确认 -->
    <div v-if="showApplyModal" class="modal-mask" @click="showApplyModal = false">
      <div class="modal-card" @click.stop>
        <text class="modal-title">识别结果</text>
        <text class="modal-desc">识别到 {{ aiResult ? (aiResult.periods.length + ' 节 × ' + aiResult.days + ' 天') : '' }}课程表，填入会覆盖当前课表，之后可点格子微调。</text>
        <div class="modal-actions">
          <text class="modal-btn modal-cancel" @click="showApplyModal = false">取消</text>
          <text class="modal-btn modal-ok" @click="applyAiResult">填入</text>
        </div>
      </div>
    </div>

    <div v-if="toastText" class="toast"><text class="toast-txt">{{ toastText }}</text></div>
  </div>
</template>

<script>
import { openKeyboard } from '../../res/base.js';
import { aiAssisOneShot } from '../../res/other.js';
import {
  TT_DB_KEY, TT_DEFAULT_PERIODS, TT_DAY_NAMES,
  ttNormalize, ttMinutes, ttFmtTime, ttSubjectColor, ttComputeStatus, ttParseAiJson
} from '../../res/timetable.js';

export default {
  data() {
    return {
      TT_DAY_NAMES: TT_DAY_NAMES,
      data: { days: 5, periods: TT_DEFAULT_PERIODS.slice(), grid: [] },
      todayIdx: 0,
      currentPeriodIdx: -1,
      status: { weekend: false, ongoing: null, next: null },
      showClearModal: false,
      toastText: '',
      // Ai 拍照识别
      aiPanel: false,
      aiImages: [],
      aiBusy: false,
      aiStatus: '',
      aiResult: null,
      showApplyModal: false,
      Fetch: null,
      Dbase: null,
      shell: null
    };
  },
  computed: {
    todayLabel() {
      var now = new Date();
      return (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + TT_DAY_NAMES[this.todayIdx] + (this.status.weekend ? ' · 周末' : '');
    },
    gridWidth() {
      // 节次列 110 + 每天 128；7 天 1008 交给横向滚动（scroller 外层竖向，内层整体宽）
      return 110 + this.data.days * 128;
    },
    hasAnyCourse() {
      for (var i = 0; i < this.data.grid.length; i++) {
        var row = this.data.grid[i] || [];
        for (var j = 0; j < row.length; j++) {
          if (row[j]) return true;
        }
      }
      return false;
    }
  },
  mounted() {
    this.initBridge();
    this.load();
    this.refreshClock();
    var self = this;
    this._tick = setInterval(function () { self.refreshClock(); }, 30000);
  },
  beforeDestroy() {
    if (this._tick) clearInterval(this._tick);
    this.offGalleryHandler();
  },
  onShow() {
    this.refreshClock();
  },
  methods: {
    ttSubjectColor: ttSubjectColor,
    ttFmtTime: ttFmtTime,

    // ========== bridge（Fetch/Dbase/Shell，参照 assis.vue initBridge） ==========
    initBridge() {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          var actualM = M.default ? M.default : M;
          if (actualM.Fetch || M.Fetch) this.Fetch = actualM.Fetch || M.Fetch;
          // 存储句柄必须挂 $Dbase（load/save/doClear 都读它，对齐 RecordPanel/MemoPanel）；
          // 之前只赋了 this.Dbase，导致所有保存静默 no-op——识别结果填入后从不落盘
          this.$Dbase = actualM.Datas || actualM.Dbase || M.Datas || M.Dbase || actualM;
          this.Dbase = this.$Dbase;
          if (actualM.Shell || M.Shell) this.shell = actualM.Shell || M.Shell;
        }
      } catch (e) {}
    },

    // ========== Ai 拍照识别（多图合并一张课表） ==========
    openAiPanel() {
      this.aiPanel = true;
      this.aiStatus = this.aiImages.length ? '' : '先从相册选入课程表照片';
    },

    closeAiPanel() {
      if (this.aiBusy) { this.toast('识别中，稍等'); return; }
      this.aiPanel = false;
      this.aiStatus = '';
      this.offGalleryHandler();
    },

    offGalleryHandler() {
      if (this._galHandler) {
        try { $falcon.off('tools_gallery', this._galHandler); } catch (e) {}
        this._galHandler = null;
      }
    },

    pickFromGallery() {
      if (this.aiBusy) return;
      if (typeof $falcon === 'undefined') { this.toast('环境不支持'); return; }
      var self = this;
      // 处理器常驻注册：一次 navTo 选一张、返回后再点可继续追加（多图）
      if (!this._galHandler) {
        this._galHandler = function (e) {
          var p = '';
          if (typeof e.data === 'string') p = e.data;
          else if (e && e.data && typeof e.data === 'object') p = e.data.path || e.data.file || e.data.url || '';
          if (!p) return;
          self.addAiImage(p);
        };
        try { $falcon.on('tools_gallery', this._galHandler); } catch (e) {}
      }
      try { $falcon.navTo('tools_gallery', { from: 'apps_timetable' }); } catch (e) {}
    },

    addAiImage(localPath) {
      var path = String(localPath || '').replace(/^file:\/\//, '');
      if (!path) return;
      for (var i = 0; i < this.aiImages.length; i++) {
        if (this.aiImages[i].path === path) { this.toast('这张已选过'); return; }
      }
      if (this.aiImages.length >= 6) { this.toast('最多 6 张'); return; }
      this.aiImages.push({ path: path, preview: 'file://' + path });
      this.aiStatus = '已选 ' + this.aiImages.length + ' 张，选完点「开始识别」';
    },

    removeAiImage(i) {
      this.aiImages.splice(i, 1);
      this.aiStatus = this.aiImages.length ? ('已选 ' + this.aiImages.length + ' 张') : '';
    },

    // 图片 → data URL：ffmpeg 统一转码到 1280 宽（控制体积，画质优先——
    // 之前压到 960/q7 模型看不清小字，已撤销），失败回落原图
    imageToDataUrl(path, idx) {
      var self = this;
      var shell = this.shell;
      var shellExec = function (cmd) {
        if (!shell || !shell.exec) return '';
        try {
          var r = shell.exec(cmd);
          if (r && typeof r === 'object' && typeof r.output === 'string') return r.output.trim();
          if (typeof r === 'string') return r.trim();
        } catch (e) {}
        return '';
      };
      var toDataUrl = function (p) {
        var b64 = shellExec('base64 -w 0 "' + p + '"');
        if (!b64) return '';
        var ext = p.split('.').pop().toLowerCase();
        var mime = ext === 'png' ? 'image/png' : (ext === 'webp' ? 'image/webp' : 'image/jpeg');
        return 'data:' + mime + ';base64,' + b64;
      };
      if (shell && shell.exec) {
        var tmp = '/tmp/tt_ai_' + Date.now() + '_' + idx + '.jpg';
        shellExec('ffmpeg -y -i "' + path + '" -vf "scale=1280:-2" -q:v 5 "' + tmp + '" >/dev/null 2>&1');
        var small = toDataUrl(tmp);
        if (small) return small;
      }
      return toDataUrl(path);
    },

    async runAiRecognize() {
      if (this.aiBusy) return;
      if (!this.aiImages.length) { this.aiStatus = '先选至少 1 张照片'; return; }
      var self = this;
      this.aiBusy = true;
      this.aiStatus = '处理照片…';

      var content = [{
        type: 'text',
        text: '这些是同一份学校周课程表的照片，可能分多张拍摄（每张只是其中一部分）。请把它们合并成一张完整的周课程表，只提取每节课的科目名称和上下课时间，忽略教师、教室等其它信息。严格按下面 JSON 格式输出，不要输出 JSON 以外的任何内容：\n{"days":5,"periods":[{"s":"08:00","e":"08:45"},{"s":"08:55","e":"09:40"}],"grid":[["语文","数学","英语","物理","化学"],["数学","语文","物理","英语","体育"]]}\n要求：days 只能是 5、6 或 7（一周上几天课）；periods 按节次顺序列出每节的上、下课时间；grid[节次][星期] 是该天该节的科目，空堂用空字符串""；照片里看不清或没拍到的格子留空，不要编造。'
      }];
      var badImgs = 0;
      for (var i = 0; i < this.aiImages.length; i++) {
        var url = this.imageToDataUrl(this.aiImages[i].path, i);
        if (url) content.push({ type: 'image_url', image_url: { url: url } });
        else badImgs++;
      }
      if (badImgs === this.aiImages.length) {
        this.aiBusy = false;
        this.aiStatus = '照片读取失败，请重选';
        return;
      }

      this.aiStatus = 'Ai 识别中（约 10-30 秒）…';
      try {
        const r = await aiAssisOneShot([{ role: 'user', content: content }], { maxTokens: 2048, timeout: 180 }, { Fetch: this.Fetch, Dbase: this.Dbase });
        if (!r.ok) {
          var why = r.error === 'not_logged_in' ? '请先在「笔上 Ai」登录正太账号'
            : r.error === 'http_401' ? '登录已过期，去「笔上 Ai」重新登录'
            : r.error === 'http_402' ? '正太云余额不足或账号失效（402' + (r.detail ? '：' + r.detail : '') + '）'
            : r.error === 'network' ? '网络失败，重试一下'
            : r.error === 'no_fetch' ? '环境不支持'
            : '识别失败（' + r.error + (r.detail ? '：' + r.detail : '') + '）';
          self.aiBusy = false;
          self.aiStatus = why;
          return;
        }
        var parsed = ttParseAiJson(r.text);
        self.aiBusy = false;
        if (!parsed) {
          self.aiStatus = '没认出来：拍正一点、光线足一点再试';
          return;
        }
        self.aiResult = parsed;
        self.showApplyModal = true;
      } catch (e) {
        self.aiBusy = false;
        self.aiStatus = '识别异常，请重试';
      }
    },

    applyAiResult() {
      if (!this.aiResult) { this.showApplyModal = false; return; }
      this.data = this.aiResult;
      this.aiResult = null;
      this.showApplyModal = false;
      this.aiPanel = false;
      this.aiImages = [];
      this.aiStatus = '';
      this.offGalleryHandler();
      this.save();
      this.toast('已填入，点格子可微调');
    },

    toast(txt) {
      this.toastText = txt;
      if (this._toastTimer) clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => { this.toastText = ''; }, 1600);
    },

    load() {
      var raw = null;
      try {
        if (this.$Dbase && typeof this.$Dbase.read === 'function') raw = this.$Dbase.read(TT_DB_KEY);
      } catch (e) {}
      this.data = ttNormalize(raw);
      this._rawHadData = !!raw;
    },

    save() {
      try {
        if (this.$Dbase && typeof this.$Dbase.write === 'function') {
          this.$Dbase.write(TT_DB_KEY, this.data);
        }
      } catch (e) {}
      this.refreshClock();
    },

    refreshClock() {
      var now = new Date();
      this.todayIdx = (now.getDay() + 6) % 7;
      this.status = ttComputeStatus(this.data, now);
      this.currentPeriodIdx = -1;
      var cur = now.getHours() * 60 + now.getMinutes();
      for (var i = 0; i < this.data.periods.length; i++) {
        var s = ttMinutes(this.data.periods[i].s);
        var e = ttMinutes(this.data.periods[i].e);
        if (s >= 0 && e >= 0 && cur >= s && cur <= e) { this.currentPeriodIdx = i; break; }
      }
    },

    async editCell(pi, di) {
      var cur = this.data.grid[pi][di] || '';
      try {
        const v = await openKeyboard(cur, { loadOptions: { title: '第' + (pi + 1) + '节 ' + TT_DAY_NAMES[di] + '（留空清除）' } });
        if (v === null || v === undefined) return;
        var name = String(v).trim().slice(0, 10);
        this.data.grid[pi][di] = name;
        // 响应式兜底：整行替换，避免个别内核不追踪二维数组元素赋值
        var newRow = this.data.grid[pi].slice();
        this.data.grid.splice(pi, 1, newRow);
        this.save();
        this.toast(name ? '已设 ' + name : '已清除');
      } catch (e) {
        this.toast('输入取消');
      }
    },

    async editPeriodTime(pi) {
      var p = this.data.periods[pi];
      try {
        const v = await openKeyboard(p.s + '-' + p.e, { loadOptions: { title: '第' + (pi + 1) + '节时间 (如 08:00-08:45)' } });
        if (v === null || v === undefined) return;
        var m = String(v).match(/^(\d{1,2}:\d{2})\s*[-~到]\s*(\d{1,2}:\d{2})$/);
        if (!m || ttMinutes(m[1]) < 0 || ttMinutes(m[2]) < 0 || ttMinutes(m[2]) < ttMinutes(m[1])) {
          this.toast('格式：08:00-08:45');
          return;
        }
        this.data.periods.splice(pi, 1, { s: m[1], e: m[2] });
        this.save();
        this.toast('第' + (pi + 1) + '节 ' + m[1] + '-' + m[2]);
      } catch (e) {
        this.toast('输入取消');
      }
    },

    addPeriod() {
      if (this.data.periods.length >= 12) { this.toast('最多 12 节'); return; }
      var last = this.data.periods[this.data.periods.length - 1];
      var s = ttMinutes(last.e) >= 0 ? ttMinutes(last.e) + 15 : 480;
      this.data.periods.push({ s: ttFmtTime(s), e: ttFmtTime(s + 45) });
      var emptyRow = [];
      for (var d0 = 0; d0 < this.data.days; d0++) emptyRow.push('');
      this.data.grid.push(emptyRow);
      this.save();
      this.toast('加到第 ' + this.data.periods.length + ' 节');
    },

    removePeriod() {
      if (this.data.periods.length <= 1) { this.toast('至少留 1 节'); return; }
      this.data.periods.pop();
      this.data.grid.pop();
      this.save();
    },

    toggleDays() {
      var from = this.data.days;
      var to = from === 5 ? 7 : 5;
      // 扩列补空 / 缩列丢弃
      for (var i = 0; i < this.data.grid.length; i++) {
        var row = this.data.grid[i].slice(0, to);
        while (row.length < to) row.push('');
        this.data.grid.splice(i, 1, row);
      }
      this.data.days = to;
      this.save();
      this.toast(to + ' 天视图');
    },

    resetTimes() {
      for (var i = 0; i < this.data.periods.length; i++) {
        var def = TT_DEFAULT_PERIODS[i] || TT_DEFAULT_PERIODS[TT_DEFAULT_PERIODS.length - 1];
        this.data.periods.splice(i, 1, { s: def.s, e: def.e });
      }
      this.save();
      this.toast('作息已重置');
    },

    askClear() {
      this.showClearModal = true;
    },

    doClear() {
      this.showClearModal = false;
      var days = this.data.days;
      this.data = ttNormalize({ days: days });
      try {
        if (this.$Dbase && typeof this.$Dbase.write === 'function') this.$Dbase.write(TT_DB_KEY, null);
      } catch (e) {}
      this.toast('已清空');
    }
  }
};
</script>

<style scoped>
.page { flex: 1; background-color: #0B1020; background-image: linear-gradient(160deg, #0A1224 0%, #0C2030 55%, #123A45 100%); flex-direction: column; }

/* ===== 顶栏 ===== */
.topbar { flex-direction: row; align-items: center; justify-content: space-between; padding: 10px 20px 6px; }
.title-box { flex-direction: row; align-items: baseline; letter-spacing: 1px;}
.title { color: #f2f0fa; font-size: 22px; font-weight: bold; margin-right: 12px; letter-spacing: 1px;}
.subtitle { color: #8e8ea0; font-size: 13px; font-weight: bold; letter-spacing: 1px;}
.top-actions { flex-direction: row; align-items: center; }
.chip { background-color: #23232c; border-radius: 14px; padding: 6px 12px; margin-left: 8px; }
.chip:active { background-color: #32323e; }
.chip-txt { color: #cfcbe8; font-size: 12px; }
.chip-danger { background-color: #3a2028; }
.chip-danger:active { background-color: #4d2833; }
.chip-danger .chip-txt { color: #ff8a8a; }

/* ===== hero：单行细条（横屏纵向空间宝贵） ===== */
.hero { background-color: #1a1a22; border-radius: 14px; margin: 4px 20px 8px; padding: 8px 16px; height: 44px; justify-content: center; }
.hero-row { flex-direction: row; align-items: center; }
.hero-tag { color: #8e8ea0; font-size: 13px; margin-right: 10px; }
.hero-subject { font-size: 22px; font-weight: bold; margin-right: 14px; }
.hero-time { color: #dcd8f0; font-size: 14px; margin-right: 12px; }
.hero-count { color: #f5b50a; font-size: 13px; }
.hero-after { color: #6a6a7a; font-size: 12px; margin-left: 12px; }
.hero-empty { color: #8e8ea0; font-size: 14px; }

/* ===== 表格 ===== */
.grid-scroll { flex: 1; }
.grid { flex-direction: column; padding: 0 20px 8px; }
.grid-row { flex-direction: row; margin-bottom: 5px; }
.grid-head { margin-bottom: 4px; }
.cell { height: 42px; margin-right: 5px; border-radius: 14px; justify-content: center; align-items: center; }
.cell-corner { width: 96px; background-color: transparent; }
.corner-txt { color: #8e8ea0; font-size: 12px; }
.cell-day { flex: 1; background-color: #1a1a22; }
.day-txt { color: #9a96b0; font-size: 13px; }
.cell-day-today { background-color: #2c2350; }
.day-txt-today { color: #c4b5fd; font-weight: bold; }
.cell-period { width: 96px; background-color: #1a1a22; flex-direction: row; align-items: center; }
.period-no { color: #e8e6f4; font-size: 16px; font-weight: bold; margin-right: 6px; }
.period-time { color: #6a6a7a; font-size: 10px; }
.cell-subject { flex: 1; background-color: #17171f; }
.cell-subject:active { background-color: #26262f; }
.cell-today-col { background-color: #211d38; }
.cell-now-row { border-width: 1px; border-color: #f5b50a; }
.subject-txt { color: #F7FAFF; font-size: 13px; font-weight: bold; }
.subject-empty { color: #3a3a44; font-size: 15px; }

/* ===== 弹窗（遮罩用 rgba 背景：元素 opacity 会把卡片一起变透明） ===== */
.modal-mask { position: absolute; left: 0; right: 0; top: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.7); justify-content: center; align-items: center; }
.modal-card { width: 520px; background-color: #1e1e28; border-radius: 18px; padding: 20px 24px; }
.modal-title { color: #f2f0fa; font-size: 18px; font-weight: bold; margin-bottom: 10px; letter-spacing: 1px;}
.modal-desc { color: #9a96b0; font-size: 13px; margin-bottom: 18px; }
.modal-actions { flex-direction: row; justify-content: flex-end; }
.modal-btn { font-size: 14px; padding: 8px 20px; border-radius: 14px; margin-left: 10px; }
.modal-cancel { color: #9a96b0; background-color: #2a2a36; }
.modal-ok { color: #F7FAFF; background-color: #d04a4a; }

/* ===== Ai 识别面板 ===== */
.chip-ai { background-color: #2c2350; }
.chip-ai:active { background-color: #3a2f66; }
.chip-ai .chip-txt { color: #c4b5fd; }
.ai-mask { position: absolute; left: 0; right: 0; top: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.7); justify-content: center; align-items: center; }
.ai-card { width: 640px; background-color: #1e1e28; border-radius: 18px; padding: 22px 26px; }
.ai-title { color: #f2f0fa; font-size: 18px; font-weight: bold; margin-bottom: 8px; letter-spacing: 1px;}
.ai-desc { color: #9a96b0; font-size: 12px; margin-bottom: 14px; line-height: 18px; }
.ai-thumbs { flex-direction: row; flex-wrap: wrap; align-items: center; margin-bottom: 12px; }
.ai-thumb-box { width: 84px; height: 84px; margin: 0 10px 10px 0; }
.ai-thumb { width: 84px; height: 84px; border-radius: 14px; }
.ai-thumb-x { position: absolute; right: -7px; top: -7px; width: 26px; height: 26px; border-radius: 18px; background-color: #d04a4a; justify-content: center; align-items: center; }
.ai-thumb-x-txt { color: #F7FAFF; font-size: 14px; font-weight: bold; }
.ai-add { width: 84px; height: 84px; border-radius: 14px; border-width: 1px; border-color: #4a4a5a; justify-content: center; align-items: center; margin: 0 10px 10px 0; }
.ai-add:active { background-color: #2a2a36; }
.ai-add-txt { color: #9a96b0; font-size: 12px; }
.ai-status { color: #f5b50a; font-size: 13px; margin-bottom: 12px; }
.ai-actions { flex-direction: row; justify-content: flex-end; }
.ai-btn { font-size: 14px; padding: 8px 20px; border-radius: 14px; margin-left: 10px; }
.ai-cancel { color: #9a96b0; background-color: #2a2a36; }
.ai-go { color: #F7FAFF; background-color: #6d5ae0; }
.ai-go:active { background-color: #7d6af0; }

/* ===== toast ===== */
.toast { position: absolute; left: 0; right: 0; bottom: 60px; align-items: center; }
.toast-txt { color: #F7FAFF; background-color: #2c2c3a; font-size: 14px; padding: 10px 26px; border-radius: 18px; }

/* ===== Ztai timetable v2 ===== */
/* --- 品牌条（Ztai v2 统一顶栏） --- */
.zt-brand-inline { color: #9DF2DA; font-size: 12px; font-weight: bold; letter-spacing: 2px; margin-right: 10px; }
/* 页面底：深夜海军蓝 → 深海青 渐变 */
.page { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%); }
/* 顶栏 */
.topbar { border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.10); }
.title { color: #E6EEFC; letter-spacing: 2px; }
.subtitle { color: #8C9AB4; }
.chip { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 14px; }
.chip:active { background-color: #1B2745; }
.chip-txt { color: #A9B8D4; }
.chip-ai { background-color: rgba(124, 156, 245, 0.16); border-color: rgba(124, 156, 245, 0.34); }
.chip-ai:active { background-color: rgba(124, 156, 245, 0.26); }
.chip-danger { background-color: rgba(255, 107, 97, 0.12); border-color: rgba(255, 107, 97, 0.36); }
.chip-danger:active { background-color: rgba(255, 107, 97, 0.20); }
/* 下一节课 hero */
.hero { background-color: #121A2E; background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 16px; }
.hero-tag { color: #8C9AB4; }
.hero-subject { color: #9DF2DA; }
.hero-time { color: #A9B8D4; }
.hero-count { color: #FFB74D; }
.hero-after { color: #8C9AB4; }
.hero-empty { color: #8C9AB4; }
/* 课表网格 */
.corner-txt { color: #8C9AB4; }
.cell-day { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.08); border-radius: 14px; }
.day-txt { color: #A9B8D4; }
.cell-day-today { background-color: rgba(124, 156, 245, 0.16); border-color: rgba(124, 156, 245, 0.34); }
.day-txt-today { color: #A5B8FF; }
.cell-period { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.08); border-radius: 14px; }
.period-no { color: #E6EEFC; }
.period-time { color: #8C9AB4; }
.cell-subject { background-color: rgba(18, 26, 46, 0.72); border-width: 1px; border-color: rgba(157, 242, 218, 0.06); border-radius: 14px; }
.cell-subject:active { background-color: #1B2745; }
.cell-today-col { background-color: rgba(124, 156, 245, 0.08); }
.cell-now-row { border-width: 1px; border-color: #2BD4B0; }
.subject-txt { color: #E6EEFC; }
.subject-empty { color: #3A4A66; }
/* 弹窗 */
.modal-mask { background-color: rgba(4, 8, 20, 0.72); }
.modal-card { background-color: #121A2E; background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.modal-title { color: #E6EEFC; letter-spacing: 2px; }
.modal-desc { color: #8C9AB4; }
.modal-btn { border-radius: 14px; }
.modal-cancel { color: #8C9AB4; background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.modal-ok { color: #2A0B09; background-color: #FF6B61; }
/* AI 拍照面板 */
.ai-mask { background-color: rgba(4, 8, 20, 0.72); }
.ai-card { background-color: #121A2E; background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.ai-title { color: #E6EEFC; letter-spacing: 2px; }
.ai-desc { color: #8C9AB4; }
.ai-thumb { border-radius: 12px; }
.ai-thumb-x { background-color: #FF6B61; }
.ai-thumb-x-txt { color: #2A0B09; }
.ai-add { background-color: #16203A; border-width: 1px; border-color: rgba(157, 242, 218, 0.16); border-radius: 12px; }
.ai-add:active { background-color: #1B2745; }
.ai-add-txt { color: #8C9AB4; }
.ai-status { color: #FFB74D; }
.ai-btn { border-radius: 14px; }
.ai-cancel { color: #8C9AB4; background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); }
.ai-go { color: #06251F; background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); }
.ai-go:active { background-color: #24B99A; }
/* Toast */
.toast-txt { color: #E6EEFC; background-color: rgba(18, 26, 46, 0.96); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
/* 标题字号收口 */
.title { font-size: 20px; }
</style>
