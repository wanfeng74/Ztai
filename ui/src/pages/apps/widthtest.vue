<template>
  <div class="wrapper">
    <div class="header">
      <div class="hdr-btn" @click="goBack"><text class="hdr-btn-txt">← 返回</text></div>
      <text class="hdr-title">宽度计算实验场</text>
      <div class="hdr-btn" @click="measureAll"><text class="hdr-btn-txt">重新测量</text></div>
    </div>

    <div class="body">
      <!-- 列1：基础数据 + 单位校准 -->
      <scroller class="col">
        <text class="sec-title">① 来源原始值</text>
        <text class="kv">weex设计: {{ fmt(env.deviceWidth) }} x {{ fmt(env.deviceHeight) }}</text>
        <text class="kv">env.scale: {{ fmt(env.scale) }}  dpr: {{ fmt(env.dpr) }}</text>
        <text class="kv">物理Shell: {{ fmt(phys.w) }} x {{ fmt(phys.h) }} rot={{ fmt(phys.rotation) }}</text>
        <text class="kv">视口实测(根): {{ fmt(rootRect.width) }}</text>
        <text class="kv hl">物理−视口偏差: {{ fmt(unitOffset) }}</text>
        <text class="kv" v-if="!shellAvail">（Shell 不可用，物理行无效）</text>

        <text class="sec-title mt10">② 单位校准（声明 vs 实测）</text>
        <text class="kv">测试盒声明 {{ testW }}px → 实测 {{ fmt(testBoxW) }}</text>
        <text class="kv" :class="testDeviation === 0 || testDeviation === '0' ? 'hl' : 'warn'">偏差: {{ fmt(testDeviation) }}px</text>
        <text class="kv">偏差=0 → getComponentRect 是设计坐标</text>
        <div class="row mt6">
          <div class="act-btn" @click="setTestW(50)"><text class="act-txt">50</text></div>
          <div class="act-btn" @click="setTestW(100)"><text class="act-txt">100</text></div>
          <div class="act-btn" @click="setTestW(200)"><text class="act-txt">200</text></div>
          <div class="act-btn" @click="setTestW(300)"><text class="act-txt">300</text></div>
        </div>
      </scroller>

      <!-- 列2：keyboard.vue 字符宽度验证 -->
      <scroller class="col">
        <text class="sec-title">③ keyboard 字符宽度验证</text>
        <text class="kv">kb.screenWidth: {{ fmt(kbLayout.screenWidth) }}{{ kbLayout.compact ? ' (compact)' : '' }}</text>
        <text class="kv">leftWidth: {{ fmt(kbLayout.leftWidth) }} → styleLeftWidth: {{ fmt(kbLayout.styleLeftWidth) }}</text>
        <text class="kv">测量行20×'0' 实测: {{ fmt(kbLineW) }}</text>
        <text class="kv">display-inner 实测: {{ fmt(kbInnerW) }}（预期 {{ fmt(kbLayout.styleLeftWidth - 20) }}）</text>
        <text class="sec-title mt10">charWidth 两种算法</text>
        <text class="kv">直除法(行宽/20): {{ fmt(charWidthDirect) }}</text>
        <text class="kv hl">比值法(keyboard现用): {{ fmt(charWidthRatio) }}</text>
        <text class="kv">列数 直除: {{ fmt(columnsDirect) }} / 比值: {{ fmt(columnsRatio) }}</text>
        <text class="kv hl">{{ kbVerdict }}</text>
      </scroller>

      <!-- 列3：bilis 内嵌播放器宽度验证 -->
      <scroller class="col">
        <text class="sec-title">④ bilis 内嵌播放器宽度</text>
        <text class="kv">bilis.screenWidth(物理): {{ fmt(phys.w) }}</text>
        <text class="kv">A. 全屏: {{ fmt(propFull) }}</text>
        <text class="kv">B. w−280(朴素): {{ fmt(naiveLeft) }}</text>
        <text class="kv">C. 比例式(−280/936×w): {{ fmt(propLeft) }}</text>
        <text class="kv">D. 实测dt-left模拟: {{ fmt(dtLeftW) }}</text>
        <text class="kv">误差 B: {{ fmt(naiveErr) }}  C: {{ fmt(propErr) }}</text>
        <text class="kv hl">{{ biliVerdict }}</text>
        <text class="kv dim">物理−视口={{ fmt(unitOffset) }} → B 恒大同样数值</text>
      </scroller>
    </div>

    <!-- 底部：真实布局模拟（供测量） -->
    <div class="mocks">
      <div class="mock-kb" :style="{ width: kbLayout.styleLeftWidth + 'px' }">
        <text class="mock-label">KB模拟 宽={{ kbLayout.styleLeftWidth }}px</text>
        <div class="kb-screen">
          <div ref="kbInner" class="kb-inner"><text class="mock-label2">display-inner</text></div>
        </div>
      </div>
      <div class="mock-bili">
        <text class="mock-label">B站详情行模拟（左flex:1 / 右280px 固定）</text>
        <div class="dt-row">
          <div ref="dtLeftProbe" class="dt-left"><text class="mock-label2">dt-left</text></div>
          <div class="dt-right"><text class="mock-label2">右栏280</text></div>
        </div>
      </div>
    </div>

    <!-- 隐藏测量元素 -->
    <div ref="rootProbe" class="probe-root"></div>
    <div ref="testBox" class="probe-box" :style="{ width: testW + 'px' }"></div>
    <text ref="measureLine" class="probe-line">00000000000000000000</text>
  </div>
</template>

<script>
const MONO_CHARS = 20;

export default {
  name: 'widthtest',
  data() {
    return {
      env: { deviceWidth: 0, deviceHeight: 0, scale: 0, dpr: 0 },
      phys: { w: 0, h: 0, rotation: -1 },
      shellAvail: false,
      rootRect: { width: 0, height: 0 },
      testW: 100,
      testBoxW: 0,
      kbLineW: 0,
      kbInnerW: 0,
      dtLeftW: 0
    };
  },
  computed: {
    // 复刻 keyboard_core.js calculateKeyboardLayout
    kbLayout() {
      var width = Math.max(1, Number(this.phys.w) || 960);
      var left = Math.round(width * 0.38);
      left = Math.max(220, Math.min(380, left));
      if (left >= width - 240) left = Math.max(180, width - 240);
      var scale = 960 / width;
      return {
        screenWidth: width,
        leftWidth: left,
        styleLeftWidth: Math.round(left * scale),
        compact: width < 760
      };
    },
    testDeviation() {
      if (!this.testBoxW) return '-';
      return Math.round((this.testBoxW - this.testW) * 10) / 10;
    },
    unitOffset() {
      if (!this.phys.w || !this.rootRect.width) return '-';
      return Math.round((this.phys.w - this.rootRect.width) * 10) / 10;
    },
    charWidthDirect() {
      if (!this.kbLineW) return 0;
      return Math.round(this.kbLineW / MONO_CHARS * 100) / 100;
    },
    // 复刻 keyboard.vue measureCharWidth：(行宽/容器宽)×容器设计宽/20
    charWidthRatio() {
      if (!this.kbLineW || !this.kbInnerW) return 0;
      var innerDesignW = Math.max(1, this.kbLayout.styleLeftWidth - 20);
      return Math.round(this.kbLineW / this.kbInnerW * innerDesignW / MONO_CHARS * 100) / 100;
    },
    columnsDirect() {
      return Math.max(8, Math.floor((this.kbLayout.styleLeftWidth - 32) / (this.charWidthDirect || 12.8)));
    },
    columnsRatio() {
      return Math.max(8, Math.floor((this.kbLayout.styleLeftWidth - 32) / (this.charWidthRatio || 12.8)));
    },
    kbVerdict() {
      if (!this.charWidthDirect || !this.charWidthRatio) return '待测量…';
      var d = Math.abs(this.charWidthDirect - this.charWidthRatio);
      if (d < 0.05) return '判定: 一致 → 比值法有效，坐标=设计px';
      return '判定: 差 ' + Math.round(d * 100) / 100 + 'px → 需排查';
    },
    propFull() { return this.phys.w || '-'; },
    naiveLeft() {
      if (!this.phys.w) return '-';
      return this.phys.w - 280;
    },
    propLeft() {
      if (!this.phys.w) return '-';
      return this.phys.w - Math.round(this.phys.w * 280 / 936);
    },
    naiveErr() {
      if (!this.dtLeftW || !this.phys.w) return '-';
      return Math.round((this.phys.w - 280 - this.dtLeftW) * 10) / 10;
    },
    propErr() {
      if (!this.dtLeftW || !this.phys.w) return '-';
      var p = this.phys.w - Math.round(this.phys.w * 280 / 936);
      return Math.round((p - this.dtLeftW) * 10) / 10;
    },
    biliVerdict() {
      if (!this.dtLeftW || !this.phys.w) return '待测量…';
      var en = Math.abs(Number(this.naiveErr) || 0);
      var ep = Math.abs(Number(this.propErr) || 0);
      if (en < 1 && ep < 1) return '判定: 两式≈实测（此机物理=视口）';
      if (ep < en) return '判定: 比例式更准，但实测(embedLeftWidth)仍最可靠';
      return '判定: w−280 更准（异常，注意排查）';
    }
  },
  mounted() {
    this.initShell();
    this.initEnv();
    var self = this;
    setTimeout(function () { self.measureAll(); }, 300);
  },
  methods: {
    initShell() {
      try {
        var M = null;
        try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M && M.Shell && typeof M.Shell.getScreenSize === 'function') {
          this.shell = M.Shell;
          this.shellAvail = true;
        }
      } catch (e) { this.shellAvail = false; }
    },
    initEnv() {
      try {
        if (typeof weex !== 'undefined' && weex.config && weex.config.env) {
          var e = weex.config.env;
          this.env = {
            deviceWidth: Number(e.deviceWidth) || 0,
            deviceHeight: Number(e.deviceHeight) || 0,
            scale: Number(e.scale) || 0,
            dpr: Number(e.devicePixelRatio || e.dpr) || 0
          };
        }
      } catch (e) {}
    },
    measureAll() {
      this.readPhys();
      this.measureRects();
    },
    readPhys() {
      if (!this.shellAvail) return;
      try {
        var size = this.shell.getScreenSize();
        if (size && size.width && size.height) {
          var w = Number(size.width) || 0;
          var h = Number(size.height) || 0;
          var r = Number(size.rotation) || 0;
          if ((r === 90 || r === 270) && w < h) { var t = w; w = h; h = t; }
          this.phys = { w: Math.max(w, h), h: Math.min(w, h), rotation: r };
        }
      } catch (e) {}
    },
    measureRects() {
      var self = this;
      try {
        var dom = (typeof weex !== 'undefined') ? weex.requireModule('dom') : null;
        if (!dom || !dom.getComponentRect) return;
        var grab = function (ref, cb) {
          if (!self.$refs[ref]) return;
          dom.getComponentRect(self.$refs[ref], function (res) {
            if (res && res.result && res.size) cb(res.size);
          });
        };
        grab('rootProbe', function (s) { self.rootRect = { width: Math.round(s.width * 10) / 10, height: Math.round(s.height * 10) / 10 }; });
        grab('testBox', function (s) { self.testBoxW = Math.round(s.width * 10) / 10; });
        grab('measureLine', function (s) { self.kbLineW = Math.round(s.width * 100) / 100; });
        grab('kbInner', function (s) { self.kbInnerW = Math.round(s.width * 10) / 10; });
        grab('dtLeftProbe', function (s) { self.dtLeftW = Math.round(s.width * 10) / 10; });
      } catch (e) {}
    },
    setTestW(w) { this.testW = w; var self = this; setTimeout(function () { self.measureRects(); }, 120); },
    fmt(v) {
      if (v === '-' || v === null || v === undefined) return '-';
      return String(v);
    },
    goBack() {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
        $falcon.navTo('desktop', { from: 'apps_widthtest' });
      }
    }
  }
};
</script>

<style lang="less" scoped>
.wrapper { background-color: #0d0f13; width: 100%; height: 100%; }
.header { height: 40px; flex-direction: row; align-items: center; padding-left: 10px; padding-right: 10px; border-bottom-width: 1px; border-bottom-color: #1B2745; }
.hdr-title { flex: 1; color: #EEF4FF; font-size: 16px; font-weight: 600; text-align: center; letter-spacing: 1px;}
.hdr-btn { padding: 5px 10px; }
.hdr-btn-txt { color: #6ea8ff; font-size: 13px; }
.body { flex: 1; flex-direction: row; }
.col { flex: 1; padding: 8px; }
.sec-title { color: #8C9AB4; font-size: 12px; font-weight: 600; margin-bottom: 4px; letter-spacing: 1px;}
.mt10 { margin-top: 10px; }
.mt6 { margin-top: 6px; }
.kv { color: #d6dae1; font-size: 12px; line-height: 18px; }
.hl { color: #6dd58c; }
.warn { color: #f2b8b5; }
.dim { color: #6b7280; font-size: 11px; }
.row { flex-direction: row; }
.act-btn { width: 52px; height: 26px; background-color: #22304F; border-radius: 10px; justify-content: center; align-items: center; margin-right: 6px; }
.act-txt { color: #EEF4FF; font-size: 12px; }

.mocks { height: 118px; border-top-width: 1px; border-top-color: #1B2745; padding: 6px 10px; flex-direction: column; }
.mock-kb { height: 56px; flex-direction: column; }
.mock-bili { flex: 1; flex-direction: column; }
.mock-label { color: #6b7280; font-size: 10px; }
.mock-label2 { color: #F7FAFF; font-size: 11px; }
.kb-screen { flex: 1; margin: 2px 10px 6px 10px; background-color: #000000; border-radius: 10px; }
.kb-inner { padding: 2px 6px; flex-direction: column; min-height: 100%; justify-content: center; }
.dt-row { flex: 1; flex-direction: row; margin-top: 2px; }
.dt-left { flex: 1; background-color: #2BD4B0; justify-content: center; align-items: center; }
.dt-right { width: 280px; background-color: #7a3ff2; justify-content: center; align-items: center; }

.probe-root { position: absolute; top: 0px; left: 0px; width: 100%; height: 8px; opacity: 0; }
.probe-box { position: absolute; top: 8px; left: 0px; height: 6px; opacity: 0; background-color: #ff0000; }
.probe-line { position: absolute; top: 0px; left: 0px; font-size: 16px; font-family: monospace; opacity: 0; }

/* ===== Ztai 宽度测试 v2 ===== */
.wrapper {
  background-color: #070B14;
  background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%);
}
.header {
  height: 42px;
  padding-left: 14px;
  padding-right: 14px;
  background-color: rgba(10, 18, 36, 0.72);
  border-bottom-width: 1px;
  border-bottom-color: rgba(157, 242, 218, 0.12);
}
.hdr-title {
  color: #E6EEFC;
  font-size: 15px;
  font-weight: bold;
  letter-spacing: 2px;
}
.hdr-btn {
  height: 26px;
  padding-left: 12px;
  padding-right: 12px;
  border-radius: 13px;
  justify-content: center;
  align-items: center;
  background-color: rgba(18, 26, 46, 0.86);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.32);
}
.hdr-btn-txt { color: #9DF2DA; font-size: 12px; font-weight: bold; letter-spacing: 1px; }
.body { padding: 2px; }
.col {
  margin: 6px;
  padding: 12px;
  border-radius: 16px;
  background-color: rgba(18, 26, 46, 0.82);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.sec-title {
  color: #9DF2DA;
  font-size: 11px;
  font-weight: bold;
  letter-spacing: 1px;
  margin-bottom: 6px;
}
.kv { color: #A9B8D4; font-size: 11px; line-height: 18px; }
.hl { color: #2BD4B0; }
.warn { color: #FF6B61; }
.dim { color: #5E6E8C; }
.act-btn {
  height: 24px;
  border-radius: 12px;
  background-color: rgba(43, 212, 176, 0.12);
  border-width: 1px;
  border-color: rgba(43, 212, 176, 0.38);
}
.act-txt { color: #9DF2DA; font-size: 11px; font-weight: bold; }
.mocks {
  height: 120px;
  background-color: rgba(10, 18, 36, 0.72);
  border-top-width: 1px;
  border-top-color: rgba(157, 242, 218, 0.10);
}
.mock-label { color: #8C9AB4; font-size: 10px; }
.mock-label2 { color: #E6EEFC; font-size: 10px; }
.kb-screen {
  background-color: #070B14;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.18);
  border-radius: 10px;
}
.dt-left { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); }
.dt-right { background-color: #28305E; border-width: 1px; border-color: rgba(165, 184, 255, 0.38); }
</style>
