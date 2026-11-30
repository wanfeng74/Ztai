<template>
  <div class="tb-page" :class="isMounted ? 'tb-page-on' : 'tb-page-off'">
    <!-- ============ 页面壳（Ztai 设计系统） ============ -->
    <ZPage class="tb-shell" title="工具箱" subtitle="TOOLBOX">
      <div class="tb-body">
        <!-- 概览指标：设备 / 网络 / 存储，点胶囊可直接下钻对应面板 -->
        <div class="tb-ov">
          <text class="tb-ov-label">概览</text>
          <div
            v-for="chip in chips"
            :key="chip.key"
            class="tb-chip"
            :class="chip.on ? 'tb-chip-on' : ''"
            @click="openPanel(chip.idx)"
          >
            <text class="tb-chip-label">{{ chip.label }}</text>
            <text class="tb-chip-value" :class="chip.on ? 'tb-chip-value-on' : 'tb-chip-value-off'">{{ chip.value }}</text>
            <text class="tb-chip-arrow">›</text>
          </div>
          <div class="tb-ov-spacer"></div>
          <div class="tb-sync" @click="refreshMetrics(true)">
            <text class="tb-sync-txt" :class="metricsBusy ? 'tb-sync-busy' : ''">{{ metricsBusy ? '同步中' : '刷新概览' }}</text>
          </div>
        </div>

        <!-- 工具卡片网格：2 行 × 4 列 -->
        <div class="tb-grid">
          <div class="tb-row" v-for="(row, rowIndex) in cardRows" :key="'row' + rowIndex">
            <div
              v-for="card in row"
              :key="card.key"
              class="tb-cell"
              @touchstart="onCardDown(card.idx)"
              @touchend="onCardUp"
              @touchcancel="onCardUp"
              @click="openPanel(card.idx)"
            >
              <ZCard class="tb-card" pad="sm" :glow="pressedIndex === card.idx" :accent="recentIndex === card.idx">
                <div class="tb-ico" :style="{ backgroundColor: card.bg, borderColor: card.bd }">
                  <text class="tb-ico-txt" :style="{ color: card.fg }">{{ card.glyph }}</text>
                </div>
                <div class="tb-card-body">
                  <text class="tb-card-title">{{ card.title }}</text>
                  <text class="tb-card-sub">{{ card.sub }}</text>
                </div>
              </ZCard>
            </div>
          </div>
        </div>

        <!-- 底部提示 -->
        <div class="tb-foot">
          <text class="tb-foot-text">{{ footHint }}</text>
          <text class="tb-foot-dim">{{ footRight }}</text>
        </div>
      </div>
    </ZPage>

    <!-- ============ 功能面板全屏分区（子组件契约不变：只保留 active prop） ============ -->
    <div
      v-if="openedPanel >= 0"
      class="tb-overlay"
      :class="overlayOn ? 'tb-overlay-on' : 'tb-overlay-off'"
    >
      <div class="tb-overlay-inner">
        <tool-panel v-if="openedPanel === 0" :active="panelActive" />
        <record-panel v-if="openedPanel === 1" ref="recordPanel" :active="panelActive" :bridge="bridgeMod" />
        <memo-panel v-if="openedPanel === 2" ref="memoPanel" :active="panelActive" :bridge="bridgeMod" />
        <calendar-panel v-if="openedPanel === 3" :active="panelActive" />
        <div v-if="openedPanel === 4" :class="['tb-weather', panelActive ? 'tb-anim-on' : 'tb-anim-base']">
          <weather-info :active="panelActive" />
        </div>
        <time-panel v-if="openedPanel === 5" :active="panelActive" />
        <wifi-panel v-if="openedPanel === 6" :active="panelActive" />
        <bluetooth-panel v-if="openedPanel === 7" :active="panelActive" />
        <device-panel v-if="openedPanel === 8" :active="panelActive" />
      </div>
      <text class="tb-overlay-tag">工具箱 · {{ panelLabel(openedPanel) }}</text>
      <div v-if="openedPanel === 1 || openedPanel === 2" class="tb-action" @click="panelAction">
        <text class="tb-action-txt">{{ actionLabel }}</text>
      </div>
      <div class="tb-close" @click="closePanel">
        <text class="tb-close-txt">关闭 ×</text>
      </div>
    </div>
  </div>
</template>

<script>
import ZPage from '../../../ztai/ZPage.vue';
import ZCard from '../../../ztai/ZCard.vue';
import ToolPanel from './ToolPanel.vue';
import WeatherInfo from './WeatherInfo.vue';
import RecordPanel from './RecordPanel.vue';
import MemoPanel from './MemoPanel.vue';
import CalendarPanel from './CalendarPanel.vue';
import TimePanel from './TimePanel.vue';
import WifiPanel from './WifiPanel.vue';
import BluetoothPanel from './BluetoothPanel.vue';
import DevicePanel from './DevicePanel.vue';

// 面板索引与旧 slider 的 0..8 保持一致（state 兼容 tyc/toolbox_page_state）
var PANEL_LABELS = ['工具', '录音', '备忘', '日历', '天气', '时间', '网络', '蓝牙', '设备'];

// 卡片色值全部取自 ui/src/ztai/theme.less 色板（rgba 为同色板的透明度变体）
var TOOL_CARDS = [
  { key: 'tools', idx: 0, glyph: '工', title: '工具', sub: '相册挂载 · 资源均衡', fg: '#9DF2DA', bg: 'rgba(157, 242, 218, 0.14)', bd: 'rgba(157, 242, 218, 0.42)' },
  { key: 'record', idx: 1, glyph: '录', title: '录音', sub: '录音 · 回放 · 删除', fg: '#FF6B61', bg: 'rgba(255, 107, 97, 0.14)', bd: 'rgba(255, 107, 97, 0.38)' },
  { key: 'memo', idx: 2, glyph: '备', title: '备忘', sub: '快捷备忘 · 编辑', fg: '#7C9CF5', bg: 'rgba(124, 156, 245, 0.14)', bd: 'rgba(124, 156, 245, 0.40)' },
  { key: 'calendar', idx: 3, glyph: '历', title: '日历', sub: '月历 · 节假日', fg: '#3FD98B', bg: 'rgba(63, 217, 139, 0.14)', bd: 'rgba(63, 217, 139, 0.38)' },
  { key: 'weather', idx: 4, glyph: '天', title: '天气', sub: '实时 · 24 小时', fg: '#5CE0C4', bg: 'rgba(92, 224, 196, 0.14)', bd: 'rgba(92, 224, 196, 0.38)' },
  { key: 'time', idx: 5, glyph: '时', title: '时间', sub: '时钟 · 秒表', fg: '#A5B8FF', bg: 'rgba(165, 184, 255, 0.14)', bd: 'rgba(165, 184, 255, 0.38)' },
  { key: 'wifi', idx: 6, glyph: '网', title: '网络', sub: 'WLAN 扫描 · 连接', fg: '#2BD4B0', bg: 'rgba(43, 212, 176, 0.14)', bd: 'rgba(43, 212, 176, 0.38)' },
  { key: 'bluetooth', idx: 7, glyph: '牙', title: '蓝牙', sub: '蓝牙质量 · 状态', fg: '#FFB74D', bg: 'rgba(255, 183, 77, 0.14)', bd: 'rgba(255, 183, 77, 0.38)' }
];

// 把同步 C++ 调用推入下一 tick，避免阻塞首帧渲染（与各 panel 内一致的写法）
function tick(fn) {
  return new Promise(function (resolve) {
    setTimeout(function () {
      resolve(fn());
    }, 0);
  });
}

export default {
  name: 'index',
  components: {
    ZPage,
    ZCard,
    ToolPanel,
    WeatherInfo,
    RecordPanel,
    MemoPanel,
    CalendarPanel,
    TimePanel,
    WifiPanel,
    BluetoothPanel,
    DevicePanel
  },
  data() {
    return {
      isMounted: false,
      showHint: true,
      // 最近打开过的面板索引（沿用旧 slider 的 activeIndex 语义，持久化到 Dbase）
      activeIndex: -1,
      // 当前是否打开面板弹层：-1 = 只显示卡片网格
      openedPanel: -1,
      panelActive: false,
      actionLabel: '',
      bridgeMod: null,
      overlayOn: false,
      pressedIndex: -1,
      metricsBusy: false,
      metrics: {
        battery: '—',
        wifi: '—',
        wifiOn: false,
        storage: '—'
      },
      cardRows: [TOOL_CARDS.slice(0, 4), TOOL_CARDS.slice(4, 8)]
    };
  },
  computed: {
    recentIndex() {
      return this.activeIndex;
    },
    chips() {
      return [
        { key: 'device', label: '设备', value: this.metrics.battery, idx: 8, on: this.metrics.battery !== '—' },
        { key: 'wifi', label: '网络', value: this.metrics.wifi, idx: 6, on: this.metrics.wifiOn },
        { key: 'store', label: '存储', value: this.metrics.storage, idx: 8, on: this.metrics.storage !== '—' }
      ];
    },
    footHint() {
      return this.showHint ? '点击卡片或概览胶囊打开 · 右上角关闭' : '点击卡片打开工具面板';
    },
    footRight() {
      var idx = this.activeIndex;
      if (typeof idx === 'number' && idx >= 0 && idx < PANEL_LABELS.length) {
        return '上次 · ' + PANEL_LABELS[idx];
      }
      return 'ZTAI · TOOLBOX';
    }
  },
  created() {
    this.initDbase();
    this.loadState();
  },
  mounted() {
    var self = this;
    this.onShow();
    setTimeout(function () {
      self.isMounted = true;
    }, 100);
  },
  beforeDestroy() {
    this.clearOpenTimers();
  },
  methods: {
    // ============ bridge / 持久化（沿用原页面逻辑） ============
    initDbase() {
      if (this.$Dbase && this.$Shell) return;
      try {
        var M = null;
        if (typeof bridge !== 'undefined') M = bridge;
        if (!M) { try { M = require('bridge'); } catch (e) {} }
        if (M) {
          var actualM = M.default ? M.default : M;
          this.$Dbase = actualM.Datas || actualM.Dbase || actualM;
          this.$Shell = actualM.Shell || M.Shell || (M.default && M.default.Shell) || null;
          this.bridgeMod = actualM;
        }
      } catch (e) {}
    },
    loadState() {
      if (!this.$Dbase) return;
      try {
        var saved = this.$Dbase.read('tyc/toolbox_page_state');
        if (saved && typeof saved === 'object') {
          if (typeof saved.activeIndex === 'number' && saved.activeIndex >= 0 && saved.activeIndex < PANEL_LABELS.length) {
            this.activeIndex = saved.activeIndex;
          }
          if (typeof saved.showHint === 'boolean') this.showHint = saved.showHint;
        }
      } catch (e) {}
    },
    saveState() {
      if (!this.$Dbase) return;
      try {
        this.$Dbase.write('tyc/toolbox_page_state', {
          activeIndex: this.activeIndex,
          showHint: this.showHint
        });
      } catch (e) {}
    },

    // ============ 卡片 / 弹层交互 ============
    panelLabel(index) {
      if (typeof index === 'number' && index >= 0 && index < PANEL_LABELS.length) return PANEL_LABELS[index];
      return '';
    },
    onCardDown(index) {
      this.pressedIndex = index;
    },
    onCardUp() {
      this.pressedIndex = -1;
    },
    clearOpenTimers() {
      if (this._openTimer) { clearTimeout(this._openTimer); this._openTimer = null; }
      if (this._activeTimer) { clearTimeout(this._activeTimer); this._activeTimer = null; }
      if (this._closeTimer) { clearTimeout(this._closeTimer); this._closeTimer = null; }
    },
    openPanel(index) {
      if (typeof index !== 'number' || index < 0 || index >= PANEL_LABELS.length) return;
      if (this.openedPanel === index) return;
      var self = this;
      this.clearOpenTimers();
      this.openedPanel = index;
      this.activeIndex = index;
      this.panelActive = false;
      this.overlayOn = false;
      this.pressedIndex = -1;
      this.showHint = false;
      this.saveState();
      // 先以 active=false 挂载面板，再翻 true，触发子面板 watch(active) 拉数据 / 启定时器
      this._openTimer = setTimeout(function () {
        if (self.openedPanel !== index) return;
        self.overlayOn = true;
        self._activeTimer = setTimeout(function () {
          if (self.openedPanel === index) {
            self.panelActive = true;
            self.refreshActionLabel();
          }
        }, 40);
      }, 20);
    },
    panelAction() {
      var self = this;
      try {
        if (this.openedPanel === 2 && this.$refs.memoPanel && typeof this.$refs.memoPanel.addMemo === 'function') {
          this.$refs.memoPanel.addMemo();
        } else if (this.openedPanel === 1 && this.$refs.recordPanel && typeof this.$refs.recordPanel.toggleRecord === 'function') {
          this.$refs.recordPanel.toggleRecord();
          setTimeout(function () { self.refreshActionLabel(); }, 300);
        }
      } catch (e) {}
    },
    refreshActionLabel() {
      var rec = this.$refs.recordPanel;
      this.actionLabel = this.openedPanel === 2 ? '+ 新建备忘'
        : (rec && rec.isRecording ? '■ 停止录音' : '● 开始录音');
    },
    closePanel() {
      var self = this;
      this.clearOpenTimers();
      this.panelActive = false;
      this.overlayOn = false;
      this.pressedIndex = -1;
      // 面板先以 active=false 收尾（停止子面板内的时钟/计时器），淡出后再卸载
      this._closeTimer = setTimeout(function () {
        self._closeTimer = null;
        if (!self.panelActive) self.openedPanel = -1;
      }, 170);
    },

    // ============ 概览指标（沿用 panel 内同款 bridge 调用，轻量只读） ============
    onShow() {
      this.initDbase();
      this.refreshMetrics();
    },
    refreshMetrics(force) {
      var self = this;
      if (this.metricsBusy) return;
      var now = Date.now();
      // mounted 与框架 onShow 可能前后脚触发，800ms 内只取一次；手动刷新（force）不受限
      if (!force && this._metricsAt && now - this._metricsAt < 800) return;
      this._metricsAt = now;
      this.initDbase();
      var shell = this.$Shell;
      if (!shell) return;
      this.metricsBusy = true;
      var pending = 3;
      var finish = function () {
        pending -= 1;
        if (pending <= 0) self.metricsBusy = false;
      };

      // 存储占用
      tick(function () {
        try {
          if (typeof shell.getStorageInfo !== 'function') return null;
          return shell.getStorageInfo();
        } catch (e) {
          return null;
        }
      }).then(function (st) {
        if (st && typeof st === 'object') {
          var p = parseFloat(st.percent);
          if (!isNaN(p) && p >= 0) {
            self.metrics.storage = Math.round(Math.min(100, p)) + '%';
          }
        }
        finish();
      }).catch(finish);

      // WLAN 当前 SSID
      tick(function () {
        try {
          if (typeof shell.wifiStatus !== 'function') return null;
          return shell.wifiStatus();
        } catch (e) {
          return null;
        }
      }).then(function (res) {
        var out = '';
        if (typeof res === 'string') {
          out = res;
        } else if (res && typeof res === 'object' && res.code === 0) {
          out = String(res.output || '');
        }
        var ssid = '';
        var lines = out.split('\n');
        for (var i = 0; i < lines.length; i++) {
          var line = String(lines[i] || '').trim();
          if (line.indexOf('ssid=') === 0) {
            ssid = line.substring(5);
            break;
          }
        }
        if (ssid) {
          self.metrics.wifi = ssid.length > 12 ? ssid.slice(0, 12) + '…' : ssid;
          self.metrics.wifiOn = true;
        } else {
          self.metrics.wifi = '未连接';
          self.metrics.wifiOn = false;
        }
        finish();
      }).catch(finish);

      // 电量
      this.readBattery().then(function (b) {
        if (b && typeof b.level === 'number' && b.level >= 0) {
          self.metrics.battery = Math.round(Math.min(100, b.level)) + '%';
        }
        finish();
      }).catch(finish);
    },
    readBattery() {
      var shell = this.$Shell;
      if (!shell || typeof shell.getBatteryInfoAsync !== 'function') return Promise.resolve(null);
      return new Promise(function (resolve) {
        var settled = false;
        var timer = setTimeout(function () {
          if (settled) return;
          settled = true;
          resolve(null);
        }, 1500);
        var done = function (r) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(r || null);
        };
        try {
          var p = shell.getBatteryInfoAsync();
          if (p && typeof p.then === 'function') {
            p.then(done, function () { done(null); });
          } else {
            done(p);
          }
        } catch (e) {
          done(null);
        }
      });
    }
  }
};
</script>

<style scoped>
/* 色值 / 圆角全部取自 ui/src/ztai/theme.less，不引入任何图片资源 */
.tb-page {
  width: 100%;
  height: 100%;
  position: relative;
  flex-direction: column;
  background-color: #070B14;
  transition-property: opacity;
  transition-duration: 600ms;
  transition-timing-function: ease-in-out;
}
.tb-page-off { opacity: 0; }
.tb-page-on { opacity: 1; }
.tb-shell {
  flex: 1;
}

/* ============ 主内容 ============ */
.tb-body {
  flex: 1;
  flex-direction: column;
  padding: 7px 12px 5px 12px;
}

/* 概览指标行 */
.tb-ov {
  height: 27px;
  flex-direction: row;
  align-items: center;
  margin-bottom: 6px;
}
.tb-ov-label {
  color: #5E6E8C;
  font-size: 10px;
  letter-spacing: 2px;
  margin-right: 10px;
}
.tb-chip {
  height: 27px;
  flex-direction: row;
  align-items: center;
  padding-left: 10px;
  padding-right: 8px;
  margin-right: 8px;
  border-radius: 14px;
  background-color: rgba(18, 26, 46, 0.9);
  border-width: 1px;
  border-color: #2A3B5C;
}
.tb-chip-on {
  border-color: rgba(157, 242, 218, 0.34);
  background-color: rgba(27, 39, 69, 0.92);
}
.tb-chip-label {
  color: #8C9AB4;
  font-size: 10px;
  letter-spacing: 1px;
  margin-right: 6px;
}
.tb-chip-value {
  font-size: 11px;
  font-weight: bold;
  letter-spacing: 1px;
  lines: 1;
}
.tb-chip-value-on { color: #9DF2DA; }
.tb-chip-value-off { color: #5E6E8C; }
.tb-chip-arrow {
  color: #5E6E8C;
  font-size: 11px;
  margin-left: 5px;
}
.tb-ov-spacer { flex: 1; }
.tb-sync {
  height: 23px;
  padding-left: 10px;
  padding-right: 10px;
  border-radius: 12px;
  justify-content: center;
  align-items: center;
  border-width: 1px;
  border-color: rgba(122, 156, 245, 0.28);
  background-color: rgba(40, 48, 94, 0.55);
}
.tb-sync-txt {
  color: #A5B8FF;
  font-size: 10px;
  letter-spacing: 1px;
}
.tb-sync-busy { color: #5E6E8C; }

/* 卡片网格（flex 两行 × 四列，无 grid） */
.tb-grid {
  flex: 1;
  flex-direction: column;
}
.tb-row {
  flex: 1;
  flex-direction: row;
}
.tb-cell {
  flex: 1;
  margin: 4px;
}
.tb-card {
  flex: 1;
  flex-direction: row;
  align-items: center;
}
.tb-ico {
  width: 34px;
  height: 34px;
  border-radius: 11px;
  border-width: 1px;
  justify-content: center;
  align-items: center;
  margin-right: 9px;
}
.tb-ico-txt {
  font-size: 17px;
  font-weight: bold;
  letter-spacing: 1px;
}
.tb-card-body {
  flex: 1;
  flex-direction: column;
  justify-content: center;
}
.tb-card-title {
  color: #E6EEFC;
  font-size: 14px;
  font-weight: bold;
  letter-spacing: 1px;
  lines: 1;
  margin-bottom: 3px;
}
.tb-card-sub {
  color: #8C9AB4;
  font-size: 10px;
  letter-spacing: 0.5px;
  lines: 1;
  text-overflow: ellipsis;
}

/* 底部提示 */
.tb-foot {
  height: 14px;
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  padding-left: 2px;
  padding-right: 2px;
}
.tb-foot-text {
  color: #5E6E8C;
  font-size: 10px;
  letter-spacing: 1px;
}
.tb-foot-dim {
  color: #33415C;
  font-size: 10px;
  letter-spacing: 1px;
}

/* ============ 功能面板全屏分区 ============ */
.tb-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 300;
  background-color: #070B14;
}
.tb-overlay-off { opacity: 0; }
.tb-overlay-on {
  opacity: 1;
  transition-property: opacity;
  transition-duration: 200ms;
}
.tb-overlay-inner {
  width: 100%;
  flex: 1;
  flex-direction: column;
}
.tb-overlay-tag {
  position: absolute;
  top: 8px;
  left: 16px;
  z-index: 320;
  color: #5E6E8C;
  font-size: 10px;
  letter-spacing: 2px;
}
.tb-close {
  position: absolute;
  top: 6px;
  right: 14px;
  z-index: 320;
  height: 26px;
  padding-left: 12px;
  padding-right: 12px;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  border-radius: 13px;
  background-color: rgba(18, 26, 46, 0.94);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.38);
}
.tb-close-txt {
  color: #9DF2DA;
  font-size: 11px;
  font-weight: bold;
  letter-spacing: 1px;
}

/* 天气面板外壳（原页面同样用 anim 包裹 WeatherInfo） */
.tb-weather {
  width: 100%;
  height: 100%;
  flex-direction: column;
}
.tb-anim-base {
  opacity: 0;
  transform: translateY(16px);
  transition-property: opacity, transform;
  transition-duration: 400ms;
  transition-timing-function: cubic-bezier(0.2, 0.8, 0.2, 1);
}
.tb-anim-on {
  opacity: 1;
  transform: translateY(0);
}

.tb-action {
  position: absolute;
  top: 6px;
  right: 96px;
  z-index: 320;
  height: 26px;
  padding-left: 12px;
  padding-right: 12px;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  border-radius: 13px;
  background-color: #2BD4B0;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.7);
}
.tb-action-txt { color: #06251F; font-size: 11px; font-weight: bold; letter-spacing: 1px; }
</style>
