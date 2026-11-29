<template>
  <div class="page">
    <hole class="video-hole" />

    <div class="dark-overlay" v-if="isDarkMode && !showEndScreen" @click="onScreenTap"></div>

    <div class="loading-mask" v-if="loading">
      <div class="loading-content">
        <div class="loading-spinner"></div>
        <text class="loading-text">加载中...</text>
      </div>
    </div>

    <div class="error-mask" v-if="errorPopup">
      <div class="error-content">
        <text class="error-title">播放失败</text>
        <scroller class="error-scroller" show-scrollbar="true">
          <text class="error-text">{{ errorPopupText }}</text>
        </scroller>
        <div class="error-actions">
          <text class="error-btn" @click="closeErrorPopup">确定</text>
        </div>
      </div>
    </div>

    <div class="tap-area" v-if="!showEndScreen" @click="onScreenTap"></div>

    <div class="top-bar" v-if="showControls && !showEndScreen">
      <div class="top-left" @click="goBack">
        <div class="icon-wrapper">
          <image class="back-icon" :src="backIcon" resize="contain" />
        </div>
      </div>
      <div class="fm-brand-dot"></div>
      <text class="video-title" v-if="videoTitle">{{ videoTitle }}</text>
      <div class="top-right">
        <div class="jump-buttons">
          <div class="jump-btn" @click="jump(-60)"><text class="jump-text">-1m</text></div>
          <div class="jump-btn" @click="jump(-10)"><text class="jump-text">-10s</text></div>
          <div class="jump-btn" @click="jump(10)"><text class="jump-text">+10s</text></div>
          <div class="jump-btn" @click="jump(60)"><text class="jump-text">+1m</text></div>
        </div>
        <div class="action-btn" @click="toggleMuted">
          <text class="action-text" :style="{ color: videoMuted ? '#9DF2DA' : '#E6EEFC' }">静音</text>
        </div>
        <div class="action-btn" @click="toggleRotation">
          <text class="action-text" :style="{ color: videoRotate ? '#9DF2DA' : '#E6EEFC' }">旋转</text>
        </div>
        <div class="action-btn" @click="toggleScaleMode">
          <text class="action-text" :style="{ color: keepAspect ? '#9DF2DA' : '#E6EEFC' }">等比</text>
        </div>
        <div class="action-btn" @click="cyclePlaybackRate">
          <text class="action-text" style="color: #E6EEFC">{{ playbackRateLabel }}</text>
        </div>
      </div>
    </div>

    <div class="bottom-bar" v-if="showControls && !showEndScreen">
      <div class="play-btn" @click="togglePlay">
        <div class="icon-wrapper">
          <image class="play-icon-img" v-if="isPlaying" :src="playIconPlay" resize="contain" />
          <image class="play-icon-img" v-else :src="playIconPause" resize="contain" />
        </div>
      </div>
      <text class="time-current">{{ formatTime(currentDisplayTime) }}</text>
      <seekbar class="video-seekbar" :min="0" :max="totalDuration" :value="currentDisplayTime"
        active-color="#2BD4B0" background-color="rgba(157, 242, 218, 0.18)"
        :track-size="4" :handle-size="18" handle-color="#F7FAFF"
        @changing="onSeekChanging" @change="onSeekChange" />
      <text class="time-total">{{ formatTime(totalDuration) }}</text>
    </div>
  </div>
</template>

<script>
export default {
  data() {
    return {
      player: null, isPlaying: false, currentTime: 0, totalDuration: 1,
      loading: true, showControls: true, isDarkMode: false,
      isDragging: false, isSeeking: false, dragTime: 0,
      videoPath: '', playVideoPath: '', videoTitle: '',
      updateTimer: null, hideTimer: null,
      lastCheckTime: -1, stallCount: 0,
      playIconPlay: require('./src/res/video/bf.png'),
      playIconPause: require('./src/res/video/play.png'),
      backIcon: require('./src/res/video/back.png'),
      $page: {},
      videoMuted: true,
      videoRotate: true,
      keepAspect: true,
      playbackRates: [0.5, 1.0, 1.25, 1.5, 2.0],
      playbackRateIndex: 1,
      audioTrackUrl: '',
      errorPopup: false,
      errorPopupText: '',
      loadingTimeoutTimer: null,
      playStartTime: 0,
      hasReceivedFrame: false,
      errorCheckCount: 0,
    };
  },

  computed: {
    currentDisplayTime() { return (this.isDragging || this.isSeeking) ? this.dragTime : this.currentTime; },
    playbackRateLabel() {
      return this.playbackRates[this.playbackRateIndex].toFixed(2) + 'x';
    },
  },

  mounted() {
    this.videoPath = this.getVideoPath();
    this.playVideoPath = this.videoPath;
    this.videoTitle = this.getVideoTitle();
    this.preparePlaybackPath();
    var self = this;
    setTimeout(function() { self.initVideoPlayer(); }, 300);
  },

  beforeDestroy() { this.cleanup(); },

  methods: {
    getBridgeModule() {
      if (typeof bridge !== 'undefined') return bridge;
      try { return require('bridge'); } catch (e) {}
      return null;
    },

    getVideoPath() {
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions.path) return this.$page.loadOptions.path;
      if (this.$route && this.$route.query && this.$route.query.path) return decodeURIComponent(this.$route.query.path);
      return '/userdisk/My/a.mp4';
    },

    getVideoTitle() {
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions.title) return decodeURIComponent(this.$page.loadOptions.title);
      if (this.$route && this.$route.query && this.$route.query.title) return decodeURIComponent(this.$route.query.title);
      var path = this.videoPath || '';
      if (path) { var parts = path.split('/'); var fn = parts[parts.length - 1] || ''; var di = fn.lastIndexOf('.'); if (di > 0) fn = fn.substring(0, di); if (fn) return fn; }
      return '';
    },

    isLocalVideoPath(path) {
      if (!path || typeof path !== 'string') return true;
      var p = path.trim(); if (!p) return true;
      var m = p.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/); if (!m) return true;
      var scheme = (m[1] || '').toLowerCase();
      if (scheme === 'file') return true;
      if (scheme === 'http' || scheme === 'https' || scheme === 'rtsp' || scheme === 'rtmp') return false;
      return true;
    },

    shouldUseLocalProxy() {
      return !this.isLocalVideoPath(this.videoPath);
    },

    buildLocalProxyPath(path) {
      if (!path || typeof path !== 'string') return path;
      try {
        var M = this.getBridgeModule();
        if (!M || !M.Video || typeof M.Video.getProxyUrl !== 'function') return path;
        return M.Video.getProxyUrl(path);
      } catch (e) {}
      return path;
    },

    preparePlaybackPath() {
      // 分离组合URL中的音频轨
      this.splitCombinedUrl();
      if (!this.shouldUseLocalProxy()) return;
      this.playVideoPath = this.buildLocalProxyPath(this.videoPath);
    },

    splitCombinedUrl() {
      var sep = '|||';
      var idx = this.videoPath.indexOf(sep);
      if (idx >= 0) {
        var main = this.videoPath.substring(0, idx);
        var audio = this.videoPath.substring(idx + sep.length);
        this.videoPath = main;
        this.playVideoPath = main;
        this.audioTrackUrl = audio;
      }
    },

    showPlayError(msg) {
      this.loading = false;
      this.isPlaying = false;
      this.errorPopupText = msg || '视频播放失败';
      this.errorPopup = true;
      if (this.updateTimer) { clearInterval(this.updateTimer); this.updateTimer = null; }
      if (this.loadingTimeoutTimer) { clearTimeout(this.loadingTimeoutTimer); this.loadingTimeoutTimer = null; }
    },

    closeErrorPopup() {
      this.errorPopup = false;
      this.errorPopupText = '';
      this.goBack();
    },

    initVideoPlayer() {
      var vm = this.getBridgeModule();
      if (!vm || !vm.Video) {
        this.showPlayError('播放器模块未加载，无法播放视频');
        return;
      }

      this.player = vm.Video;
      this.playStartTime = Date.now();
      this.hasReceivedFrame = false;
      this.errorCheckCount = 0;

      // 设置独立音轨（DASH分离流）
      if (this.audioTrackUrl) {
        try { this.player.setAudioTrack(this.audioTrackUrl); } catch(e) {}
      }

      // s6: play(path, lx, ly, lw, lh) 逻辑横屏坐标，传 0 启用自动布局
      var ok = this.player.play(this.playVideoPath, 0, 0, 0, 0);
      if (!ok) {
        this.showPlayError('视频启动失败\n\n文件路径: ' + this.videoPath + '\n\n可能原因:\n• 文件不存在或路径错误\n• 视频格式不支持\n• 系统解码器未就绪');
        return;
      }

      this.isPlaying = true;
      this.loading = true;
      this.applyPlaybackRate();
      this.startUpdateTimer();
      this.scheduleHideControls();
      this.startLoadingTimeout();
    },

    startLoadingTimeout() {
      if (this.loadingTimeoutTimer) clearTimeout(this.loadingTimeoutTimer);
      var isNetwork = !this.isLocalVideoPath(this.videoPath);
      var timeoutMs = isNetwork ? 20000 : 10000;
      var self = this;
      this.loadingTimeoutTimer = setTimeout(function() {
        self.loadingTimeoutTimer = null;
        if (self.loading && !self.hasReceivedFrame) {
          var msg = '视频加载超时（' + Math.round(timeoutMs / 1000) + '秒无响应）\n\n文件: ' + self.videoPath;
          self.showPlayError(msg);
          try { self.player.stop(); } catch(e) {}
        }
      }, timeoutMs);
    },

    startUpdateTimer() {
      var self = this;
      if (this.updateTimer) clearInterval(this.updateTimer);
      this.updateTimer = setInterval(function() {
        if (self.isDragging || self.isSeeking || !self.player) return;

        try {
          self.errorCheckCount++;
          if (self.errorCheckCount % 4 === 0) {
            var stateInfo = null;
            try { stateInfo = self.player.getState(); } catch(e) {}
            if (stateInfo && stateInfo.error && stateInfo.error.length > 0) {
              self.showPlayError('视频播放出错\n\n' + stateInfo.error + '\n\n文件: ' + self.videoPath);
              try { self.player.stop(); } catch(e) {}
              return;
            }
          }

          var info = self.player.getInfo();
          if (!info) return;

          if (!self.hasReceivedFrame) {
            if ((info.position && info.position > 0) || (info.duration && info.duration > 0)) {
              self.hasReceivedFrame = true;
              self.loading = false;
              if (self.loadingTimeoutTimer) {
                clearTimeout(self.loadingTimeoutTimer);
                self.loadingTimeoutTimer = null;
              }
            } else {
              var elapsed = Date.now() - self.playStartTime;
              if (elapsed > 3000 && self.errorCheckCount % 2 === 0) {
                var earlyState = null;
                try { earlyState = self.player.getState(); } catch(e) {}
                if (earlyState && earlyState.error && earlyState.error.length > 0) {
                  self.showPlayError('视频无法播放\n\n' + earlyState.error + '\n\n文件: ' + self.videoPath);
                  try { self.player.stop(); } catch(e) {}
                  return;
                }
              }
              return;
            }
          }

          if (typeof info.position === 'number') {
            if (info.duration > 0 && info.position > 0
                && info.position === self.lastCheckTime) {
              if (info.position >= info.duration - 2000) {
                self.stallCount++;
                if (self.stallCount >= 4) {
                  self.isPlaying = false;
                  self.stallCount = 0;
                }
              }
            } else {
              self.stallCount = 0;
            }

            self.lastCheckTime = info.position;
            self.currentTime = info.position;
          }
          if (typeof info.duration === 'number' && info.duration > 0) {
            self.totalDuration = info.duration;
          }
        } catch(e) {}
      }, 500);
    },

    scheduleHideControls() {
      var self = this; if (this.hideTimer) clearTimeout(this.hideTimer);
      this.hideTimer = setTimeout(function() { if (!self.isDragging) self.showControls = false; }, 4000);
    },

    onScreenTap() {
      this.showControls = !this.showControls;
      if (this.showControls) this.scheduleHideControls();
    },

    goBack() {
      this.cleanup();
      if (this.$page && this.$page.finish) this.$page.finish();
      else if (this.$router) this.$router.back();
    },

    toggleMuted() {
      this.videoMuted = !this.videoMuted;
      if (this.player) {
        try { this.player.setMuted(this.videoMuted ? 1 : 0); } catch(e) {}
      }
      this.scheduleHideControls();
    },

    toggleRotation() {
      this.videoRotate = !this.videoRotate;
      if (this.player) {
        try { this.player.setRotate(this.videoRotate ? 1 : 0); } catch(e) {}
      }
      this.scheduleHideControls();
    },

    toggleScaleMode() {
      this.keepAspect = !this.keepAspect;
      if (this.player) {
        try { this.player.setScaleMode(this.keepAspect ? 1 : 0); } catch(e) {}
      }
      this.scheduleHideControls();
    },

    applyPlaybackRate() {
      if (!this.player || typeof this.player.setPlaybackRate !== 'function') return;
      try { this.player.setPlaybackRate(this.playbackRates[this.playbackRateIndex]); } catch (e) {}
    },

    cyclePlaybackRate() {
      this.playbackRateIndex++;
      if (this.playbackRateIndex >= this.playbackRates.length) this.playbackRateIndex = 0;
      this.applyPlaybackRate();
      this.scheduleHideControls();
    },

    togglePlay() {
      if (!this.player) return;
      if (this.isPlaying) { this.player.pause(); }
      else {
        if (this.currentTime >= this.totalDuration - 1000) { this.player.seek(0); this.currentTime = 0; }
        this.player.resume();
      }
      this.isPlaying = !this.isPlaying; this.scheduleHideControls();
    },

    jump(sec) {
      if (!this.player) return;
      var base = (this.isSeeking || this.isDragging) ? this.dragTime : this.currentTime;
      var target = base + sec * 1000;
      if (target < 0) target = 0; if (target > this.totalDuration) target = this.totalDuration;
      this.performSeek(target);
    },

    getEventValue(e) {
      if (typeof e === 'number') return e;
      if (e && typeof e.value === 'number') return e.value;
      if (e && e.detail && typeof e.detail.value === 'number') return e.detail.value;
      return -1;
    },

    onSeekChanging(e) {
      var val = this.getEventValue(e); if (val < 0) return;
      this.isDragging = true; this.isSeeking = true;
      if (this.hideTimer) clearTimeout(this.hideTimer); this.dragTime = val;
    },

    onSeekChange(e) {
      var val = this.getEventValue(e);
      if (val < 0) { this.isDragging = false; this.isSeeking = false; return; }
      this.performSeek(val);
    },

    performSeek(targetMs) {
      if (targetMs < 0) targetMs = 0;
      if (targetMs > this.totalDuration) targetMs = this.totalDuration;

      this.dragTime = targetMs;
      this.isDragging = false;
      this.isSeeking = true;
      this.currentTime = targetMs;
      this.stallCount = 0;
      this.lastCheckTime = -1;
      this.scheduleHideControls();

      if (this.seekDebounceTimer) clearTimeout(this.seekDebounceTimer);
      if (this.seekResumeTimer) clearTimeout(this.seekResumeTimer);
      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);

      var capturedTarget = targetMs;
      var self = this;

      this.seekDebounceTimer = setTimeout(function() {
        if (!self.player) return;
        try { self.player.seek(capturedTarget); } catch(e) {}
        self.seekResumeTimer = setTimeout(function() {
          if (!self.player) return;
          try { self.player.resume(); } catch(e) {}
          self.isPlaying = true;
        }, 200);
      }, 80);

      this.seekResetTimer = setTimeout(function() {
        self.isSeeking = false;
      }, 3000);
    },

    formatTime(ms) {
      var s = Math.floor((ms || 0) / 1000); var m = Math.floor(s / 60); s = s % 60;
      return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
    },

    cleanup() {
      if (this.updateTimer) clearInterval(this.updateTimer);
      if (this.hideTimer) clearTimeout(this.hideTimer);
      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);
      if (this.seekResumeTimer) clearTimeout(this.seekResumeTimer);
      if (this.seekDebounceTimer) clearTimeout(this.seekDebounceTimer);
      if (this.loadingTimeoutTimer) clearTimeout(this.loadingTimeoutTimer);
      if (this.player) { try { this.player.stop(); } catch(e) {} }
    },
  },
};
</script>

<style scoped>
.page { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #000000; }
.video-hole { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1; }

.dark-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0,0,0,0.5); z-index: 5; }
.loading-mask { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; z-index: 100; }
.loading-content { width: 120px; height: 90px; background-color: rgba(0,0,0,0.8); border-radius: 14px; justify-content: center; align-items: center; }
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}
.loading-spinner { width: 24px; height: 24px; border-width: 3px; border-style: solid; border-color: #F7FAFF; border-top-color: transparent; border-radius: 14px; animation: spin 0.8s linear infinite; }
.loading-text { color: #F7FAFF; font-size: 14px; margin-top: 10px; }
.error-mask { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; background-color: rgba(0,0,0,0.55); z-index: 120; padding-left: 18px; padding-right: 18px; }
.error-content { width: 100%; height: 60%; background-color: rgba(0,0,0,0.92); border-radius: 14px; padding: 14px; }
.error-title { color: #F7FAFF; font-size: 15px; font-weight: 600; margin-bottom: 10px; letter-spacing: 1px;}
.error-scroller { flex: 1; width: 100%; }
.error-text { color: rgba(255,255,255,0.85); font-size: 11px; line-height: 16px; }
.error-actions { height: 44px; flex-direction: row; justify-content: flex-end; align-items: center; margin-top: 10px; }
.error-btn { color: #FF8FC7; font-size: 14px; padding-left: 14px; padding-right: 14px; }
.tap-area { position: absolute; top: 60px; bottom: 60px; left: 0; right: 0; z-index: 6; }
.top-bar { position: absolute; top: 0; left: 0; right: 0; height: 60px; background-image: linear-gradient(to bottom, rgba(0,0,0,0.8), rgba(0,0,0,0)); flex-direction: row; align-items: center; justify-content: space-between; padding-top: 5px; z-index: 10; }
.top-left { width: 40px; height: 60px; flex-direction: row; justify-content: flex-start; align-items: center; padding-left: 14px; flex-shrink: 0; }
.icon-wrapper { width: 30px; height: 30px; justify-content: center; align-items: center; }
.back-icon { width: 18px; height: 18px; }
.video-title { color: #F7FAFF; font-size: 15px; flex: 1; text-align: left; lines: 1; text-overflow: ellipsis; margin-left: 8px; margin-right: 10px; font-weight: bold; letter-spacing: 1px;}
.top-right { flex-direction: row; align-items: center; height: 60px; padding-right: 18px; flex-shrink: 0; }
.jump-buttons { flex-direction: row; align-items: center; height: 60px; margin-right: 10px; }
.jump-btn { height: 60px; justify-content: center; align-items: center; background-color: transparent; margin-left: 3px; padding-left: 8px; padding-right: 8px; }
.jump-text { color: #F7FAFF; font-size: 12px; }
.action-btn { height: 60px; padding-left: 12px; padding-right: 12px; justify-content: center; align-items: center; }
.action-text { font-size: 14px; }
.bottom-bar { position: absolute; bottom: 0; left: 0; right: 0; height: 60px; background-image: linear-gradient(to top, rgba(0,0,0,0.8), rgba(0,0,0,0)); flex-direction: row; align-items: center; z-index: 10; padding-bottom: 10px; }
.play-btn { width: 55px; height: 50px; flex-direction: row; justify-content: flex-start; align-items: center; padding-left: 18px; margin-right: 0; }
.play-icon-img { width: 24px; height: 24px; }
.time-current { width: 42px; color: #dddddd; font-size: 12px; text-align: center; margin-left: 4px; margin-right: 6px; }
.time-total { width: 68px; color: #dddddd; font-size: 12px; text-align: center; margin-left: 5px; padding-right: 18px; }
.video-seekbar { flex: 1; height: 40px; }

/* ===== Ztai 视频播放器 v2 ===== */
.top-bar {
  background-image: linear-gradient(to bottom, rgba(7, 11, 20, 0.94) 0%, rgba(7, 11, 20, 0.55) 60%, rgba(7, 11, 20, 0) 100%);
}
.fm-brand-dot {
  width: 7px;
  height: 7px;
  border-radius: 4px;
  background-color: #2BD4B0;
  margin-left: 2px;
  margin-right: 2px;
}
.video-title { color: #E6EEFC; font-size: 14px; letter-spacing: 1px; }
.jump-btn {
  height: 30px;
  border-radius: 15px;
  margin-left: 5px;
  padding-left: 10px;
  padding-right: 10px;
  background-color: rgba(18, 26, 46, 0.72);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.20);
}
.jump-text { color: #9DF2DA; font-size: 11px; font-weight: bold; }
.action-btn {
  height: 30px;
  margin-left: 6px;
  padding-left: 12px;
  padding-right: 12px;
  border-radius: 15px;
  background-color: rgba(18, 26, 46, 0.72);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.20);
  justify-content: center;
  align-items: center;
}
.action-text { font-size: 11px; font-weight: bold; letter-spacing: 1px; }
.bottom-bar {
  background-image: linear-gradient(to top, rgba(7, 11, 20, 0.94) 0%, rgba(7, 11, 20, 0.55) 60%, rgba(7, 11, 20, 0) 100%);
}
.time-current { color: #A9B8D4; }
.time-total { color: #A9B8D4; }
.loading-content {
  width: 132px;
  height: 96px;
  border-radius: 18px;
  background-color: rgba(18, 26, 46, 0.94);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.16);
}
.loading-spinner { border-color: rgba(157, 242, 218, 0.85); border-top-color: transparent; }
.loading-text { color: #E6EEFC; font-size: 13px; letter-spacing: 1px; }
.error-content {
  border-radius: 18px;
  background-color: rgba(12, 18, 32, 0.94);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.12);
}
.error-title { color: #E6EEFC; }
.error-text { color: #A9B8D4; }
.error-btn { color: #9DF2DA; font-weight: bold; }
</style>
