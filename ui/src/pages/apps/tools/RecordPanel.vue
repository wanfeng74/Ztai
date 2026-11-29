<template>
  <div class="page-wrapper">
    <div class="rec-split">
      <!-- 左：录音列表 -->
      <div class="rec-left">
        <scroller class="rec-list" show-scrollbar="false" over-scroll="20" over-fling="20">
          <div v-if="recordItems.length === 0" class="empty-box-vertical">
            <text class="empty-title">还没有录音</text>
            <text class="empty-desc">点右侧圆钮开始录音</text>
          </div>
          <div v-for="(item, index) in recordItems" :key="item.id" class="rec-item" @click="playRecord(item)">
            <div class="rec-dot" :class="{ 'rec-dot-on': playingRecordId === item.id }"></div>
            <div class="rec-main">
              <text class="rec-name">{{ item.name }}</text>
              <text class="rec-meta">{{ formatDuration(item.durationMs) }} · {{ item.createdAt }}</text>
            </div>
            <text class="rec-act" @click.stop="playRecord(item)">{{ playingRecordId === item.id ? '停止' : '播放' }}</text>
            <text class="rec-act rec-act-danger" @click.stop="removeRecord(index)">删除</text>
          </div>
        </scroller>
      </div>

      <!-- 右：录音控制 -->
      <div class="rec-right">
        <div class="rec-mic" :class="isRecording ? 'rec-mic-on' : ''" @click="toggleRecord">
          <text class="rec-mic-txt">{{ isRecording ? '■' : '●' }}</text>
        </div>
        <text class="rec-state">{{ isRecording ? ('录音中 ' + formatDuration(recordingElapsedMs)) : '点击开始录音' }}</text>
        <text class="rec-sub">{{ recordItems.length }} 条录音 · /userdisk/loli/tyc</text>
      </div>
    </div>
  </div>
</template>

<script>
var STORAGE_KEY = 'tyc/record_panel_state';
var LEGACY_KEY = 'tyc/index_toolbox_panel_state';

export default {
  name: 'RecordPanel',
  props: {
    active: {
      type: Boolean,
      default: false
    },
    // 页面作用域传入的 bridge（组件可能被打进共享 chunk，那里 require('bridge') 不可用）
    bridge: {
      type: Object,
      default: null
    }
  },
  data() {
    return {
      recordItems: [],
      isRecording: false,
      recordingFilePath: '',
      recordingStartTime: 0,
      recordingElapsedMs: 0,
      playingRecordId: null,
      tickTimer: null
    };
  },
  created() {
    this.initDbase();
    this.loadState();
    if (this.active) this.startTickTimer();
  },
  watch: {
    active(newVal) {
      if (newVal) this.startTickTimer();
      else this.stopTickTimer();
    }
  },
  beforeDestroy() {
    this.stopTickTimer();
  },
  methods: {
    startTickTimer() {
      if (this.tickTimer) return;
      this.tickTimer = setInterval(this.handleTick, 200); // 50ms→200ms：20fps 驱动整组件重渲在弱 ARM 上太贵，秒级精度 200ms 足够
    },
    stopTickTimer() {
      if (this.tickTimer) { clearInterval(this.tickTimer); this.tickTimer = null; }
    },
    initDbase() {
      try {
        var M = this.bridge || (typeof bridge !== 'undefined' ? bridge : null);
        if (!M) { try { M = require('bridge'); } catch(e) {} }
        if (M) {
          var actualM = M.default ? M.default : M;
          this.$Dbase = actualM.Datas || actualM.Dbase || actualM;
        }
      } catch (e) {}
    },
    loadState() {
      if (!this.$Dbase) return;
      try {
        var saved = this.$Dbase.read(STORAGE_KEY);
        if (!saved) {
          saved = this.$Dbase.read(LEGACY_KEY);
        }
        if (saved && typeof saved === 'object') {
          if (Array.isArray(saved.recordItems)) this.recordItems = saved.recordItems;
        }
      } catch (e) {}
    },
    saveState() {
      if (!this.$Dbase) return;
      try {
        this.$Dbase.write(STORAGE_KEY, {
          recordItems: this.recordItems
        });
      } catch (e) {}
    },
    getVideoModule() {
      var b = this.bridge || (typeof bridge !== 'undefined' ? bridge : null);
      b = b ? (b.default ? b.default : b) : null;
      if (b && b.Video) return b.Video;
      try {
        var M = require('bridge');
        M = M ? (M.default ? M.default : M) : null;
        if (M && M.Video) return M.Video;
      } catch (e) {}
      return null;
    },
    toast(message) {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.toast === 'function') {
        $falcon.toast(String(message || ''));
      }
    },
    handleTick() {
      if (this.isRecording) {
        this.recordingElapsedMs = Date.now() - this.recordingStartTime;
      }
      if (this.playingRecordId) {
        var video = this.getVideoModule();
        if (video && typeof video.isAudioPlaying === 'function') {
          try {
            if (!video.isAudioPlaying()) this.playingRecordId = null;
          } catch (e) {
            this.playingRecordId = null;
          }
        }
      }
    },
    async toggleRecord() {
      if (this.isRecording) {
        this.stopRecording();
      } else {
        this.startRecording();
      }
    },
    startRecording() {
      var video = this.getVideoModule();
      if (!video || typeof video.startRecord !== 'function') {
        this.toast('录音模块不可用');
        return;
      }

      // 确保录音目录存在（旧工具箱页由上级 Shell 建，新面板需自带）
      try {
        var Sh = (typeof bridge !== 'undefined' && bridge && (bridge.Shell || (bridge.default && bridge.default.Shell))) || null;
        if (!Sh) { try { var MB = require('bridge'); Sh = MB && (MB.Shell || (MB.default && MB.default.Shell)); } catch (e0) {} }
        if (Sh && typeof Sh.exec === 'function') Sh.exec('mkdir -p /userdisk/loli/tyc');
      } catch (e1) {}

      var now = Date.now();
      var filePath = '/userdisk/loli/tyc/rec_' + now + '.wav';
      var ok = false;

      try {
        ok = video.startRecord({
          file: filePath,
          rate: 16000,
          channels: 2,
          format: 's16'
        });
      } catch (e) {
        this.toast(e && e.message ? e.message : '开始录音失败');
        return;
      }

      if (ok) {
        this.isRecording = true;
        this.recordingStartTime = Date.now();
        this.recordingElapsedMs = 0;
        this.recordingFilePath = filePath;
        this.toast('开始录音');
      } else {
        this.toast('开始录音失败');
      }
    },
    stopRecording() {
      var video = this.getVideoModule();
      if (!video || typeof video.stopRecord !== 'function') {
        this.toast('录音模块不可用');
        return;
      }

      try {
        video.stopRecord();
      } catch (e) {
        this.toast(e && e.message ? e.message : '停止录音失败');
        return;
      }

      this.isRecording = false;
      var durationMs = Date.now() - this.recordingStartTime;
      if (!this.recordingFilePath) {
        this.toast('录音文件不存在');
        return;
      }

      var now = new Date();
      this.recordItems.unshift({
        id: Date.now(),
        name: '录音 ' + this.formatDateTimeShort(now),
        path: this.recordingFilePath,
        durationMs: durationMs,
        createdAt: this.formatDateTime(now)
      });
      this.recordingElapsedMs = 0;
      this.recordingStartTime = 0;
      this.recordingFilePath = '';
      this.saveState();
      this.toast('录音已保存');
    },
    playRecord(item) {
      var video = this.getVideoModule();
      if (!video || typeof video.playAudio !== 'function') {
        this.toast('播放模块不可用');
        return;
      }

      if (this.playingRecordId === item.id) {
        try {
          if (typeof video.stopAudio === 'function') video.stopAudio();
        } catch (e) {}
        this.playingRecordId = null;
      } else {
        try {
          if (typeof video.stopAudio === 'function') video.stopAudio();
          video.playAudio(item.path);
        } catch (e) {
          this.toast(e && e.message ? e.message : '播放失败');
          return;
        }
        this.playingRecordId = item.id;
      }
    },
    removeRecord(index) {
      this.recordItems.splice(index, 1);
      this.saveState();
    },
    formatDateKey(date) {
      return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    },
    formatDateTime(date) {
      return this.formatDateKey(date) + ' ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
    },
    formatDateTimeShort(date) {
      return (date.getMonth() + 1) + '-' + date.getDate() + ' ' + String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
    },
    formatDuration(ms, withFraction) {
      var totalMs = Math.max(0, parseInt(ms || 0, 10));
      var totalSeconds = Math.floor(totalMs / 1000);
      var hours = Math.floor(totalSeconds / 3600);
      var minutes = Math.floor((totalSeconds % 3600) / 60);
      var seconds = totalSeconds % 60;
      var centiseconds = Math.floor((totalMs % 1000) / 10);
      var head = String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
      if (withFraction) return head + '.' + String(centiseconds).padStart(2, '0');
      return head;
    }
  }
};
</script>

<style scoped>
.page-wrapper {
  width: 100%;
  height: 100%;
  position: relative;
}
.rec-split {
  width: 100%;
  height: 100%;
  flex-direction: row;
  padding-top: 34px;
  padding-bottom: 10px;
}
.rec-left {
  width: 600px;
  height: 100%;
  padding-left: 14px;
  padding-right: 8px;
}
.rec-list {
  width: 100%;
  height: 100%;
}
.empty-box-vertical {
  width: 100%;
  padding-top: 46px;
  align-items: center;
}
.empty-title { color: #8C9AB4; font-size: 15px; font-weight: bold; letter-spacing: 1px; }
.empty-desc { color: #33415C; font-size: 12px; margin-top: 6px; }

.rec-item {
  flex-direction: row;
  align-items: center;
  padding: 9px 12px;
  border-radius: 14px;
  margin-bottom: 4px;
  background-color: rgba(18, 26, 46, 0.72);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.08);
}
.rec-item:active { background-color: rgba(157, 242, 218, 0.08); }
.rec-dot {
  width: 9px;
  height: 9px;
  border-radius: 5px;
  background-color: #33415C;
  margin-right: 10px;
}
.rec-dot-on { background-color: #2BD4B0; }
.rec-main { flex: 1; }
.rec-name { color: #E6EEFC; font-size: 13px; font-weight: bold; letter-spacing: 1px; lines: 1; text-overflow: ellipsis; }
.rec-meta { color: #5E6E8C; font-size: 10px; margin-top: 2px; }
.rec-act { color: #9DF2DA; font-size: 11px; font-weight: bold; margin-left: 12px; }
.rec-act-danger { color: #FF8F88; }

.rec-right {
  flex: 1;
  height: 100%;
  align-items: center;
  justify-content: center;
  border-left-width: 1px;
  border-left-color: rgba(157, 242, 218, 0.10);
}
.rec-mic {
  width: 84px;
  height: 84px;
  border-radius: 42px;
  background-color: #14233F;
  border-width: 2px;
  border-color: rgba(157, 242, 218, 0.45);
  align-items: center;
  justify-content: center;
}
.rec-mic-on {
  background-color: #2BD4B0;
  background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%);
  border-color: rgba(157, 242, 218, 0.9);
}
.rec-mic-txt { color: #9DF2DA; font-size: 34px; font-weight: bold; }
.rec-mic-on .rec-mic-txt { color: #06251F; }
.rec-state { color: #E6EEFC; font-size: 11px; font-weight: bold; margin-top: 10px; letter-spacing: 1px; }
.rec-sub { color: #33415C; font-size: 9px; margin-top: 4px; }
</style>
