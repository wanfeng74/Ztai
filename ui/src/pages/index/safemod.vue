<template>
  <div class="wrapper">
    <div v-if="showStartupCover" class="startup-cover" :style="{ opacity: startupCoverOpacity }">
      <image class="startup-icon" :src="require('./src/res/desktop/settings1.png')" :style="{ transform: 'scale(' + startupIconScale + ')' }"></image>
      <text class="startup-text">{{ startupStatusText }}</text>
    </div>
    <image v-if="desktopImageBgEnabled && desktopImageBgSrc" class="desktop-image-bg" :src="desktopImageBgSrc" resize="cover" />
    <div v-if="desktopImageBgEnabled && desktopImageBgSrc" class="desktop-image-bg-overlay"></div>
    <!-- 顶部状态条：时间左上 / 品牌中 / 下一节课右上 -->
    <div class="safe-top-bar">
      <div class="safe-time-box">
        <text class="safe-time">{{ time }}</text>
        <text class="safe-date">{{ date }}</text>
      </div>
      <div class="safe-brand">
        <div class="safe-brand-dot"></div>
        <text class="safe-brand-txt">安全模式</text>
      </div>
      <text v-if="nextClassText" class="safe-next-class" @click="openApp('timetable')">{{ nextClassText }}</text>
    </div>

    <!-- 单页：播控卡片 + 应用横排 -->
    <scroller class="apps-h-scroller" scroll-direction="horizontal" show-scrollbar="false" over-scroll="160" over-fling="160">
      <div class="h-app-list">
        <!-- 播控卡片（替代版本卡） -->
        <div class="media-mini-card">
          <image class="media-mini-cover" :src="nowPlaying.cover || 'https://img.icons8.com/color/96/music-record.png'" resize="cover" />
          <div class="media-mini-info">
            <text class="media-mini-title">{{ nowPlaying.title || '听你想听的音乐' }}</text>
            <text class="media-mini-subtitle">{{ nowPlaying.singer_text || '桌面播控' }}</text>
            <div class="media-mini-progress-track">
              <div class="media-mini-progress-bar" :style="{ width: mediaMiniProgress + '%' }"></div>
            </div>
            <div class="media-mini-time-row">
              <text class="media-mini-time">{{ formatMs(currentDisplayAudioTime) }}</text>
              <text class="media-mini-time">{{ formatMs(normalizedAudioDuration) }}</text>
            </div>
            <div class="media-mini-controls">
              <image class="media-mini-btn" :src="require('./src/res/svg/front.png')" mode="aspectFit" @click="playPrev" />
              <image class="media-mini-play" :src="audioPlaying ? require('./src/res/svg/zt.png') : require('./src/res/svg/bf.png')" mode="aspectFit" @click="togglePlayPause" />
              <image class="media-mini-btn media-mini-btn-next" :src="require('./src/res/svg/front.png')" mode="aspectFit" @click="playNext" />
              <text class="media-mini-text" @click="openQueueDrawer">列表</text>
              <text class="media-mini-text" @click="openPlaylistDrawer">歌单</text>
            </div>
          </div>
        </div>
        <div class="h-app-item" @click="openApp('timetable')"><image class="app-icon" :src="require('./src/res/desktop/timetable1.png')" /><text class="app-label">课程表</text></div>
        <div class="h-app-item" @click="openApp('assis')"><image class="app-icon" :src="require('./src/res/desktop/assis0.png')" /><text class="app-label">笔上 Ai</text></div>
        <div class="h-app-item" @click="openApp('tools')"><image class="app-icon" :src="require('./src/res/desktop/tools0.png')" /><text class="app-label">工具箱</text></div>
      </div>
    </scroller>

    <div v-if="showQueue" class="queue-overlay" :class="{'queue-overlay-show': drawerVisible}" @click="closeQueueDrawer">
        <div class="queue-drawer" :class="{'queue-drawer-show': drawerVisible}" @click.stop="">
          <div class="queue-header">
            <text class="queue-title">播放队列 ({{ playQueue.length }})</text>
            <div class="queue-header-actions">
              <text class="queue-clear" @click="clearDesktopQueue">清空</text>
            </div>
          </div>
          <scroller ref="queueScroller" class="queue-scroll">
            <div v-if="playQueue.length === 0" class="empty-state"><text class="empty-txt">队列为空，请去音乐 App 添加</text></div>
            <div
              v-for="(qs, qi) in playQueue.slice(0, displayQueueLimit)"
              :key="'q' + qi"
              :ref="queueItemRef(qi)"
              class="queue-item"
              :class="{ 'queue-item-active': qi === playQueueIdx }"
              @click="jumpToQueue(qi)"
            >
              <div class="queue-item-main">
                <text class="queue-item-txt" :style="qi === playQueueIdx ? { color: '#5CE0C4', fontWeight: 'bold' } : {}">{{ qs.title || '未知歌曲' }}</text>
                <text class="queue-item-sub">{{ qs.singer_text || '未知歌手' }}</text>
              </div>
              <div class="queue-remove-btn" @click.stop="removeDesktopQueueItem(qi)">
                <text class="queue-remove-txt">移除</text>
              </div>
            </div>
          </scroller>
        </div>
      </div>
      <div v-if="showPlaylistDrawer" class="pl-overlay" :class="{'pl-overlay-show': playlistDrawerVisible}" @click="closePlaylistDrawer">
        <div class="pl-drawer" :class="{'pl-drawer-show': playlistDrawerVisible}" @click.stop="">
          <!-- 歌单列表视图 -->
          <div v-if="playlistViewMode === 'list'" class="pl-view">
            <div class="pl-header">
              <text class="pl-title">本地歌单 ({{ playlists.length }})</text>
              <div class="pl-header-actions">
                <text class="pl-create" @click="createPlaylistByInput">新建</text>
              </div>
            </div>
            <scroller class="pl-scroll">
              <div v-if="playlists.length === 0" class="pl-empty"><text class="pl-empty-txt">暂无歌单，点右上角「新建」</text></div>
              <div v-for="(pl, pi) in playlists" :key="'pl' + pi" class="pl-item" @click="openPlaylistDetail(pl.id)">
                <div class="pl-item-main">
                  <text class="pl-item-name">{{ pl.name || '未命名歌单' }}</text>
                  <text class="pl-item-sub">{{ totalPlaylistSongs(pl) }} 首歌曲</text>
                </div>
                <div class="pl-item-actions">
                  <text class="pl-mng-btn" @click.stop="managePlaylist(pl.id)">管理</text>
                </div>
              </div>
            </scroller>
          </div>
          <!-- 歌单详情视图 -->
          <div v-else class="pl-view">
            <div class="pl-header">
              <text class="pl-back" @click="closePlaylistDetail">‹ 返回</text>
              <text class="pl-title pl-title-detail">{{ activePlaylistName }}</text>
              <div class="pl-header-actions">
                <text class="pl-create" @click="playPlaylist(activePlaylistId, 0)">播放全部</text>
              </div>
            </div>
            <scroller class="pl-scroll">
              <div v-if="activePlaylistSongs.length === 0" class="pl-empty"><text class="pl-empty-txt">暂无歌曲，去音乐 App 添加</text></div>
              <div v-for="(s, si) in activePlaylistSongs" :key="'s' + si" class="pl-song" @click="playPlaylistSong(activePlaylistId, si)">
                <div class="pl-song-main">
                  <text class="pl-song-title">{{ s.title || '未知歌曲' }}</text>
                  <text class="pl-song-sub">{{ s.singer_text || '未知歌手' }} · {{ formatMs(s.duration_ms || s.duration || 0) }}</text>
                </div>
                <div class="pl-song-actions">
                  <text class="pl-song-move" @click.stop="movePlaylistSong(si, -1)">上移</text>
                  <text class="pl-song-move" @click.stop="movePlaylistSong(si, 1)">下移</text>
                  <text class="pl-song-remove" @click.stop="removePlaylistSong(si)">移除</text>
                </div>
              </div>
            </scroller>
          </div>
        </div>
      </div>

    <!-- 歌单管理弹窗 -->
    <div v-if="showPlaylistManageDialog" class="update-popup-overlay" @click="closePlaylistManageDialog">
      <div class="update-popup-card" @click.stop="">
        <text class="popup-title">管理歌单</text>
        <text class="popup-desc">{{ playlistManageTargetName }}</text>
        <div class="popup-actions">
          <text class="popup-btn btn-later" @click="renamePlaylistByInput">重命名</text>
          <text class="popup-btn btn-now" @click="askDeletePlaylist">删除</text>
        </div>
      </div>
    </div>

    <!-- 删除歌单确认弹窗 -->
    <div v-if="showPlaylistDeleteDialog" class="update-popup-overlay" @click="cancelDeletePlaylist">
      <div class="update-popup-card" @click.stop="">
        <text class="popup-title">删除歌单</text>
        <text class="popup-desc">确定删除「{{ playlistManageTargetName }}」？删除后不可恢复。</text>
        <div class="popup-actions">
          <text class="popup-btn btn-later" @click="cancelDeletePlaylist">取消</text>
          <text class="popup-btn btn-now" @click="doDeletePlaylist">删除</text>
        </div>
      </div>
    </div>

    <div v-if="showUpdatePopup" class="update-popup-overlay update-popup-overlay-topmost">
      <div class="update-popup-card">
        <text class="popup-title">发现新版本 v{{ latestVersion }}</text>
        <text class="popup-desc">新版本已自动下载完成，是否立即重启软件以完成更新？</text>
        <div class="popup-actions">
          <text class="popup-btn btn-now" @click="installNow">立即重启</text>
        </div>
      </div>
    </div>

    <!-- 悬浮小球被删除 -->



  </div>
</template>

<script>
import { musicMixin } from '../../res/music.js';
import { qqBgMixin } from '../../res/qqbot.js';
import { chatyBgMixin } from '../../res/chaty.js';
import { rccBgMixin } from '../../rccws.js';
import { otherMixin } from '../../res/other.js';
import { playlistMixin } from '../../res/playlist.js';
import {
  clearDesktopActivity,
  markDesktopActivity,
  readDesktopActivity,
  writeDesktopRuntimeStatus
} from '../../res/activity-status.js';
import { APP_VERSION2_URL, AUTH_GET_URL, AUTH_LOGIN_URL, createAppDownloadUrl, openKeyboard } from '../../res/base.js';
import { nowVersion, isCvi, isRka } from '../../res/version.js';
import { TT_DB_KEY, ttNormalize, ttDesktopText } from '../../res/timetable.js';

// Dbase.appendLog 是同步落盘（ensure_directory + fopen/fwrite/fclose），排查启动耗时才打开
const DESKTOP_TRACE = false;

export default {
  name: 'safemod',
  mixins: [musicMixin, qqBgMixin, chatyBgMixin, rccBgMixin, otherMixin, playlistMixin],
  
  data() {
    return {
      appVersion: nowVersion || 'V1.2.0',
      // rccws 通知头像：.js 模块里 require png 打包器不解析（rccws.js 里
      // 曾静默失败 → 桌面消息橙色色块 / 灵动岛设置图标），页面注入给 mixin
      rcIconUrl: require('./src/res/desktop/yuanchengkongzhi.icon.png'),
      desktopMessages: [],
      time: '12:00', 
      date: '10 月 24 日 星期四', 
      timer: null,
      Shell: null,
      desktopLyricOffsetSeconds: 2,
      desktopImageBgEnabled: false,
      desktopImageBgPath: '',
      enableShell: false,
      enableFoods: false,
      // ★ 常驻 Chaty 引擎持有者：退出桌面页不停引擎（原生 Stop 只置 enabled=false
      //   但引擎线程仍活着，重进 Start 会 join 死锁 -> 系统死机），保持常驻
      keepChatyEngineAlive: true,

      latestVersion: '',
      nextClassText: '',
      updateStep: 'idle',
      updateProgress: 0,
      dlHandle: null,
      dlPollTimer: null,
      dlShellPid: '',
      downloadSavedPath: '',
      showUpdatePopup: false,
      showStartupCover: true,
      startupCoverOpacity: 1,
      startupIconScale: 0.5,
      startupStatusText: '正在启动...',
      startupScaleTimer: null,
      startupCheckTimer: null,
      startupFadeTimer: null,

      coverClickCount: 0,
      lockDesktop: false,
      showLockDialog: false,
      showBetaDialog: false,
      displayQueueLimit: 20,
      drawerVisible: false,
      showPlaylistDrawer: false,
      playlistDrawerVisible: false,
      playlistViewMode: 'list',
      activePlaylistId: '',
      showPlaylistManageDialog: false,
      showPlaylistDeleteDialog: false,
      playlistManageTargetId: '',
      desktopStatusMonitorTimer: null,
      lastDesktopRuntimeStatusStr: '',

      isAudioDragging: false,
      dragAudioTime: 0,

      globalNotificationVisible: false,
      globalNotificationClosing: false,
      globalNotificationExpanded: false,
      globalNotificationExpandAnimating: false,
      globalNotificationData: {},

      showControlPanel: false,
      controlPanelAnimClass: '',
      desktopTraceStartAt: 0,
      desktopTraceLastAt: 0,
      desktopTraceSeq: 0,
      desktopTraceBuffer: [],
      desktopLogFilePath: '',

      // ===== 正太云账户系统（自 settings.vue 迁移，进入桌面自动验证登录）=====
      isLoggedIn: false,
      loginRefreshLoading: false,
      userInfo: {
        id: '',
        chaty_id: '',
        nick: '',
        avatar: '',
        money: 0,
        point: 0,
        power: 0,
        powerText: '普通用户',
        cookie: '',
        pw: '' // 保存密码用于自动刷新 cookie
      },
      lastAuthVerifyAt: 0 // 自动验证节流时间戳（30s 内不重复请求）
    }
  },

  computed: {
    currentDisplayAudioTime() {
      var time = this.isAudioDragging ? this.dragAudioTime : this.audioPosition;
      var duration = this.normalizedAudioDuration;
      if (duration > 0 && time > duration) return duration;
      return time;
    },
    normalizedAudioDuration() {
      if (typeof this.normalizeDurationToMs === 'function') {
        return this.normalizeDurationToMs(this.audioDuration);
      }
      return this.audioDuration || 0;
    },
    shortNotificationText() {
      var desc = this.globalNotificationData.desc || '';
      var title = this.globalNotificationData.title || '';
      var route = this.globalNotificationData.route || '';
      if (route === 'bilibili' || title.indexOf('哔哩') !== -1 || route === 'assis' || title.indexOf('AI ') === 0) {
        return desc || title || '应用通知';
      }
      if (desc.indexOf('群') !== -1 || desc.indexOf('@') !== -1) {
        return title + ' 收到一条群聊@';
      } else if (desc.indexOf('私信') !== -1 || desc.indexOf('好友') !== -1) {
        return title + ' 收到一条私信';
      } else {
        return title + ' 收到一条新消息';
      }
    },
    // ★ 修复1：用 mixin 的实际连接状态判断，而不是硬编码
    qqBgRunning() {
      // 必须后台模式开启 + 实际连接成功 + 桌面有QQ相关消息
      return this.qqBgEnabled === true && this.qqBgConnected === true;
    },
    chatyBgRunning() {
      return this.chatyBgEnabled === true && this.chatyBgConnected === true;
    },
    // CC 远程后台引擎在跑：桌面时钟旁挂图标，点击直达
    rccwsBgRunning() {
      return this.rcBgEnabled === true && this.rcBgConnected === true;
    },
    blurredBgImage() {
      var cover = this.nowPlaying.cover || 'https://images.unsplash.com/photo-1614613535308-eb5fbd3d2c17?q=80&w=1000&auto=format&fit=crop';
      return 'https://api.loliyc.com/blur?radius=200&url=' + encodeURIComponent(cover);
    },

    mediaMiniProgress() {
      var dur = this.normalizedAudioDuration || 0;
      if (!dur) return 0;
      var pct = (this.currentDisplayAudioTime || 0) / dur * 100;
      return pct < 0 ? 0 : (pct > 100 ? 100 : pct);
    },


    desktopImageBgSrc() {
      var p = String(this.desktopImageBgPath || '').trim();
      if (!p) return '';
      if (/^https?:\/\//i.test(p)) return p;
      if (/^file:\/\//i.test(p)) return p;
      return 'file://' + p;
    },
    activePlaylistSongs() {
      var pl = this.playlistById(this.activePlaylistId);
      return pl && Array.isArray(pl.songs) ? pl.songs : [];
    },
    activePlaylistName() {
      var pl = this.playlistById(this.activePlaylistId);
      return pl ? (pl.name || '未命名歌单') : '';
    },
    playlistManageTargetName() {
      var pl = this.playlistById(this.playlistManageTargetId);
      return pl ? (pl.name || '未命名歌单') : '';
    }
  },

  watch: {
    // 监听移除，接管显示隐藏
  },

  created() {
    this.updateTime();
    this.timer = setInterval(this.updateTime, 1000);
  },

  mounted() {
    this.resetDesktopTraceSession('desktop mounted');
    this.$nextTick(() => {
      this.logDesktopTrace('mounted_next_tick');
      var M = null;
      try { M = require('bridge'); } catch(e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge;
      this.logDesktopTrace('bridge_resolved', 'hasBridge=' + (!!M));

      var self = this;
      this.startStartupSequence(function() {
        self.logDesktopTrace('startup_sequence_done');
        setTimeout(function() {
          self.logDesktopTrace('initDesktop_call_begin');
          self.initDesktop(M);
          self.logDesktopTrace('initDesktop_call_end');
          setTimeout(function() {
            self.logDesktopTrace('runStartupVersionFlow_call_begin');
            self.runStartupVersionFlow();
            self.logDesktopTrace('runStartupVersionFlow_call_end');
          }, 30);
        }, 30);
      });
    });
  },
  
    beforeDestroy() {
    if (this.timer) clearInterval(this.timer);
    if (this.updateTimer) clearInterval(this.updateTimer);
    if (this.audioInfoTimer) clearInterval(this.audioInfoTimer);
    this.stopDlPoll();
    this.clearStartupTimers();
    this.stopDesktopStatusMonitor();
    
    if (typeof $falcon !== 'undefined') {
      if (this._musicCommandBound) $falcon.off('music_command', this._musicCommandBound);
    }

    writeDesktopRuntimeStatus(this, null);
  },
  
  methods: {
    getEventValue(e) {
      if (typeof e === 'number') return e;
      if (e && typeof e.value === 'number') return e.value;
      if (e && e.detail && typeof e.detail.value === 'number') return e.detail.value;
      return -1;
    },
    onAudioSeekChanging(e) {
      var val = this.getEventValue(e); if (val < 0) return;
      this.isAudioDragging = true;
      this.dragAudioTime = val;
    },
    onAudioSeekChange(e) {
      var val = this.getEventValue(e);
      this.isAudioDragging = false;
      if (val < 0) return;
      if (this.$videoPlayer && typeof this.$videoPlayer.seekAudio === 'function') {
        try { this.$videoPlayer.seekAudio(val); } catch(err) {}
      }
      this.audioPosition = val;
    },
    getIslandIcon(data) {
      if (!data) return require('./src/res/desktop/settings1.png');
      var avatarUrl = typeof data.avatarUrl === 'string' ? data.avatarUrl.trim() : '';
      var iconUrl = typeof data.icon === 'string' ? data.icon.trim() : '';
      var route = typeof data.route === 'string' ? data.route.trim() : '';
      if (avatarUrl) return avatarUrl;
      if (/^(https?:\/\/|file:\/\/|data:image\/)/i.test(iconUrl)) return iconUrl;
      if (route === 'chaty') return require('./src/res/desktop/chaty1.png');
      if (route === 'qq') return require('./src/res/desktop/qq2.png');
      // rccws1.png 实为 QQ 企鹅图（复制错的历史文件）：CC 远程用本 App 图标
      if (route === 'rccws') return require('./src/res/desktop/yuanchengkongzhi.icon.png');
      if (route === 'bilibili') return require('./src/res/desktop/bili5.png');
      return require('./src/res/desktop/settings1.png');
    },
    onShow() {
      this.logDesktopTrace('page_on_show');
      clearDesktopActivity(this);
      // 课程表改完回桌面立即刷新「下一节课」徽标（不等分钟翻转）
      if (typeof this.refreshNextClass === 'function') {
        this._ttMinuteKey = null;
        this.refreshNextClass(new Date());
      }
      // safemod 不持有 Chaty 引擎（initDesktop 不再 init），无需回场重绑
      if (typeof this.restoreState === 'function') {
        this.restoreState();
      }
      this.syncDesktopRuntimeStatus();
      this.loadEnableShell();
      // ★ 回到桌面自动同步登录态并验证（cookie 过期会自动刷新）
      this.syncLoginState();
      this.verifyLogin();
    },
    onHide() {
      // 远程 PTY 已全程由原生引擎管理（remote_pty_* 不再进 JS），熄屏无需 JS 侧清理
    },
    resetDesktopTraceSession(reason) {
      var now = Date.now();
      this.desktopTraceStartAt = now;
      this.desktopTraceLastAt = now;
      this.desktopTraceSeq = 0;
      this.desktopTraceBuffer = [];
      this.logDesktopTrace('session_start', reason || '');
    },
    flushDesktopTraceBuffer() {
      if (!this.$Dbase || typeof this.$Dbase.appendLog !== 'function') return;
      if (!Array.isArray(this.desktopTraceBuffer) || this.desktopTraceBuffer.length === 0) return;
      while (this.desktopTraceBuffer.length > 0) {
        var line = this.desktopTraceBuffer.shift();
        try {
          var filePath = this.$Dbase.appendLog('desktop', line);
          if (filePath) this.desktopLogFilePath = String(filePath);
        } catch (e) {
          this.desktopTraceBuffer.unshift(line);
          break;
        }
      }
    },
    logDesktopTrace(step, detail) {
      if (!DESKTOP_TRACE) return;
      try {
        var now = Date.now();
        if (!this.desktopTraceStartAt) this.desktopTraceStartAt = now;
        var delta = this.desktopTraceLastAt ? (now - this.desktopTraceLastAt) : 0;
        var total = now - this.desktopTraceStartAt;
        this.desktopTraceLastAt = now;
        this.desktopTraceSeq = (this.desktopTraceSeq || 0) + 1;
        var line = '#' + this.desktopTraceSeq + ' +' + delta + 'ms total=' + total + 'ms ' + String(step || 'unknown');
        if (detail) line += ' | ' + String(detail);
        if (!Array.isArray(this.desktopTraceBuffer)) this.desktopTraceBuffer = [];
        this.desktopTraceBuffer.push(line);
        if (this.desktopTraceBuffer.length > 400) this.desktopTraceBuffer.shift();
        this.flushDesktopTraceBuffer();
      } catch (e) {}
    },
    clearStartupTimers() {
      if (this.startupScaleTimer) {
        clearTimeout(this.startupScaleTimer);
        this.startupScaleTimer = null;
      }
      if (this.startupCheckTimer) {
        clearTimeout(this.startupCheckTimer);
        this.startupCheckTimer = null;
      }
      if (this.startupFadeTimer) {
        clearInterval(this.startupFadeTimer);
        this.startupFadeTimer = null;
      }
    },

    startStartupSequence(onDone) {
      var self = this;
      this.logDesktopTrace('startup_sequence_begin');
      this.clearStartupTimers();
      this.showStartupCover = true;
      this.startupCoverOpacity = 1;
      this.startupIconScale = 0.5;
      this.startupStatusText = '正在启动...';

      this.startupScaleTimer = setTimeout(function() {
        self.startupIconScale = 1;
        self.logDesktopTrace('startup_icon_scaled');
      }, 350);

      this.startupCheckTimer = setTimeout(function() {
        self.logDesktopTrace('startup_cover_fade_begin');
        self.fadeStartupCover(function() {
          self.logDesktopTrace('startup_cover_fade_end');
          if (typeof onDone === 'function') onDone();
        });
      }, 1150);
    },

    runStartupVersionFlow() {
      this.logDesktopTrace('startup_version_flow_begin');
      this.checkPendingUpdate({
        onLatest: function() {},
        onError: function() {},
        onUpdateFound: function() {},
        onReady: function() {}
      });
    },

    fadeStartupCover(onDone) {
      if (!this.showStartupCover) {
        if (typeof onDone === 'function') onDone();
        return;
      }
      var self = this;
      if (this.startupFadeTimer) clearInterval(this.startupFadeTimer);
      this.startupFadeTimer = setInterval(function() {
        self.startupCoverOpacity -= 0.05;
        if (self.startupCoverOpacity <= 0) {
          self.startupCoverOpacity = 0;
          clearInterval(self.startupFadeTimer);
          self.startupFadeTimer = null;
          self.showStartupCover = false;
          if (typeof onDone === 'function') onDone();
        }
      }, 30);
    },

    handleStartupUpdateFound() {
      this.startupStatusText = '正在下载更新...';
    },

    handleStartupUpdateReady() {
      this.startupStatusText = '更新已就绪';
    },

    updateTime() {
      var now = new Date();
      // 分钟位没变就不赋值：time/date 是响应式的，每秒无条件赋值会让
      // 2000+ 行的桌面模板整页 diff 一秒一次（弱设备上持续底噪卡顿）
      var timeText = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      var minuteKey = now.getHours() * 60 + now.getMinutes();
      if (this._lastMinuteKey === minuteKey) return;
      this._lastMinuteKey = minuteKey;
      this.time = timeText;
      var weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
      this.date = (now.getMonth() + 1) + '月' + now.getDate() + '日 ' + weekDays[now.getDay()];
      // 课程表徽标：时钟每秒跑，徽标分钟级才变——按分钟节流，读库也只在分钟翻转时做
      this.refreshNextClass(now);
    },

    /** 桌面「下一节课」徽标（与课程表 app 共享 Dbase 数据） */
    refreshNextClass(now) {
      var raw = null;
      try {
        if (this.$Dbase && typeof this.$Dbase.read === 'function') raw = this.$Dbase.read(TT_DB_KEY);
      } catch (e) {}
      if (!raw || typeof raw !== 'object') { this.nextClassText = ''; return; }
      try {
        this.nextClassText = ttDesktopText(ttNormalize(raw), now || new Date());
      } catch (e) { this.nextClassText = ''; }
    },




    queueItemRef(index) {
      return 'queueItem' + index;
    },

    openQueueDrawer() {
      this.showQueue = true;
      this.displayQueueLimit = 20;
      let self = this;
      setTimeout(() => {
        self.drawerVisible = true;
        setTimeout(() => {
          self.displayQueueLimit = 9999;
          self.scrollQueueToCurrent();
        }, 350);
      }, 30);
    },

    closeQueueDrawer() {
      this.drawerVisible = false;
      let self = this;
      setTimeout(() => {
        self.showQueue = false;
      }, 300);
    },

    // ===== 本地歌单抽屉 =====
    openPlaylistDrawer() {
      this.loadPlaylists();
      this.playlistViewMode = 'list';
      this.showPlaylistDrawer = true;
      let self = this;
      setTimeout(() => {
        self.playlistDrawerVisible = true;
      }, 30);
    },

    closePlaylistDrawer() {
      this.playlistDrawerVisible = false;
      let self = this;
      setTimeout(() => {
        self.showPlaylistDrawer = false;
      }, 300);
    },

    async createPlaylistByInput() {
      var input = await openKeyboard('新建歌单');
      var name = String(input || '').trim();
      if (!name) return;
      var id = this.createPlaylist(name);
      this.playlistViewMode = 'detail';
      this.activePlaylistId = id;
    },

    openPlaylistDetail(plId) {
      if (!plId) return;
      this.activePlaylistId = plId;
      this.playlistViewMode = 'detail';
    },

    closePlaylistDetail() {
      this.playlistViewMode = 'list';
      this.activePlaylistId = '';
    },

    movePlaylistSong(index, dir) {
      var to = index + dir;
      var total = this.activePlaylistSongs.length;
      if (to < 0 || to >= total) return;
      this.moveSongInPlaylist(this.activePlaylistId, index, to);
    },

    removePlaylistSong(index) {
      this.removeSongFromPlaylist(this.activePlaylistId, index);
    },

    managePlaylist(plId) {
      if (!plId) return;
      this.playlistManageTargetId = plId;
      this.showPlaylistManageDialog = true;
    },

    closePlaylistManageDialog() {
      this.showPlaylistManageDialog = false;
      this.playlistManageTargetId = '';
    },

    async renamePlaylistByInput() {
      var pl = this.playlistById(this.playlistManageTargetId);
      if (!pl) return;
      var input = await openKeyboard(pl.name || '');
      var name = String(input || '').trim();
      if (!name) return;
      this.renamePlaylist(this.playlistManageTargetId, name);
      this.showPlaylistManageDialog = false;
      this.playlistManageTargetId = '';
    },

    askDeletePlaylist() {
      this.showPlaylistManageDialog = false;
      this.showPlaylistDeleteDialog = true;
    },

    cancelDeletePlaylist() {
      this.showPlaylistDeleteDialog = false;
    },

    doDeletePlaylist() {
      var plId = this.playlistManageTargetId;
      this.deletePlaylist(plId);
      if (this.activePlaylistId === plId) {
        this.playlistViewMode = 'list';
        this.activePlaylistId = '';
      }
      this.showPlaylistDeleteDialog = false;
      this.playlistManageTargetId = '';
    },

    scrollQueueToCurrent() {
      if (this.playQueueIdx < 0) return;
      var self = this;
      var run = function() {
        try {
          var scroller = self.$refs.queueScroller;
          var refs = self.$refs[self.queueItemRef(self.playQueueIdx)];
          var el = Array.isArray(refs) ? refs[0] : refs;
          if (scroller && el && scroller.scrollToElement) {
            scroller.scrollToElement(el, { animated: true });
          } else if (self.$page && self.$page.$dom && self.$page.$dom.scrollToElement && el) {
            self.$page.$dom.scrollToElement(el, { offset: -60 });
          }
        } catch (e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function() {
          setTimeout(run, 30);
          setTimeout(run, 90);
        });
      } else {
        setTimeout(run, 60);
      }
    },

    clearDesktopQueue() {
      this.clearQueue();
    },

    removeDesktopQueueItem(index) {
      this.removeQueueItem(index);
    },

    openApp(type, payload) {
      if (['browser', 'shell'].indexOf(type) !== -1) {
        if (type === 'shell' && this.enableShell) {
          // pass
        } else {
          this.showBetaDialog = true;
          return;
        }
      }
      markDesktopActivity(this, type);
      var routes = { 
        'qq': 'apps_qqbot', 'claude': 'apps_chats', 'chaty': 'apps_chaty', 
        'camera': 'tools_camera', 
        'browser': 'apps_webui', 'assis': 'apps_assis',
        'gallery': 'tools_gallery', 'settings': 'tools_settings',
        'tools': 'apps_tools', 'onion': 'apps_onion',
        'rccws': 'apps_rccws', 'foods': 'apps_foods', 'timetable': 'apps_timetable'
      };
      if (routes[type] && typeof $falcon !== 'undefined') {
        if (type === 'qq' && this.clearQQDesktopMessages) {
          this.clearQQDesktopMessages();
        }
        if (type === 'chaty' && this.clearChatyDesktopMessages) {
          this.clearChatyDesktopMessages();
        }
        if (type === 'rccws' && this.clearRccwsDesktopMessages) {
          this.clearRccwsDesktopMessages();
        }
        var navPayload = { from: 'desktop' };
        if (payload && payload._aiChatId) navPayload.chatId = String(payload._aiChatId);
        $falcon.navTo(routes[type], navPayload);
      }
    },

    // ==========================================
    // 正太云账户系统（自 settings.vue 迁移，进入桌面自动验证登录）
    // ==========================================

    /** 点击桌面账户状态条：跳转设置页（settings 内可登录/退出） */
    openAccountPage() {
      this.openApp('settings');
    },

    /** 从本地数据库同步登录态（settings 登录/退出后回桌面即时刷新状态） */
    syncLoginState() {
      if (!this.$Dbase || typeof this.$Dbase.read !== 'function') return;
      try {
        var saved = this.$Dbase.read('sys_login_session');
        if (saved && saved.id && saved.cookie) {
          if (!this.isLoggedIn || this.userInfo.id !== saved.id) {
            this.userInfo = Object.assign({}, this.userInfo, saved);
          }
          this.isLoggedIn = true;
        } else {
          this.isLoggedIn = false;
        }
        // ★ 登录/退出后同步 chaty 登录账号（cookie 变化则更新 wsToken 并重连）
        if (typeof this.refreshChatyBgCookie === 'function') {
          this.refreshChatyBgCookie();
        }
      } catch (e) {}
    },

    /** 从本地数据库恢复登录态并自动验证 */
    loadSavedLogin() {
      if (!this.$Dbase || typeof this.$Dbase.read !== 'function') return;
      try {
        var saved = this.$Dbase.read('sys_login_session');
        if (saved && saved.id && saved.cookie) {
          this.userInfo = Object.assign({}, this.userInfo, saved);
          this.isLoggedIn = true;
          this.logDesktopTrace('login', '已恢复登录: ' + saved.id);
          // 恢复后静默验证登录态（cookie 过期会自动刷新）
          var self = this;
          setTimeout(function() { self.verifyLogin(); }, 800);
        } else if (saved && saved.id && saved.pw) {
          this.userInfo = Object.assign({}, this.userInfo, saved);
          this.logDesktopTrace('login', '检测到本地账号密码，正在恢复登录...');
          var self2 = this;
          setTimeout(async function() {
            var r = await self2.refreshCookieBySavedLogin();
            self2.loginRefreshLoading = false;
            if (r && r.ok) self2.fetchUserInfo(true);
          }, 800);
        }
      } catch (e) {}
    },

    /** 自动验证登录：每次回到桌面都拉取最新用户信息，避免显示旧缓存；cookie 过期内部自动刷新 */
    verifyLogin() {
      if (!this.isLoggedIn || !this.userInfo.cookie) return;
      this.fetchUserInfo();
    },

    /** 保存登录态到本地数据库 */
    saveLoginSession() {
      if (!this.$Dbase || typeof this.$Dbase.write !== 'function') return;
      try {
        this.$Dbase.write('sys_login_session', {
          id: this.userInfo.id,
          chaty_id: this.userInfo.chaty_id,
          nick: this.userInfo.nick,
          avatar: this.userInfo.avatar,
          money: this.userInfo.money,
          point: this.userInfo.point,
          power: this.userInfo.power,
          powerText: this.userInfo.powerText,
          cookie: this.userInfo.cookie,
          pw: this.userInfo.pw
        });
      } catch (e) {}
    },

    /** 清除本地登录态 */
    clearLoginSession() {
      if (!this.$Dbase || typeof this.$Dbase.write !== 'function') return;
      try {
        this.$Dbase.write('sys_login_session', null);
      } catch (e) {}
    },

    /** 退出登录：清除登录态与账户信息（cookie 过期且无法刷新时调用） */
    executeLogout() {
      this.isLoggedIn = false;
      this.userInfo = {
        id: '', nick: '', avatar: '',
        money: 0, point: 0, power: 0,
        powerText: '普通用户', cookie: '', pw: ''
      };
      this.clearLoginSession();
      this.logDesktopTrace('login', '已退出登录');
    },

    /** 使用本地保存的账号密码刷新 cookie
     *  返回 { ok, cookie, reason, msg }：reason='auth'=服务器明确拒绝（才允许自动退出登录）；
     *  'network'=网络异常/响应不可读/桥不可用；'nocred'=本地无保存凭证；'busy'=已在刷新中
     */
    async refreshCookieBySavedLogin() {
      if (this.loginRefreshLoading) return { ok: false, reason: 'busy' };
      if (!this.$Fetch || typeof this.$Fetch.fetch !== 'function') return { ok: false, reason: 'network' };

      var session = null;
      if (this.$Dbase && typeof this.$Dbase.read === 'function') {
        try { session = this.$Dbase.read('sys_login_session'); } catch (e) {}
      }

      var savedId = '';
      var savedPw = '';

      if (session && session.id && session.pw) {
        savedId = String(session.id || '');
        savedPw = String(session.pw || '');
      } else if (this.userInfo.id && this.userInfo.pw) {
        savedId = String(this.userInfo.id || '');
        savedPw = String(this.userInfo.pw || '');
      }

      if (!savedId || !savedPw) {
        this.logDesktopTrace('login', '本地未找到可用账号密码，无法自动刷新登录');
        return { ok: false, reason: 'nocred' };
      }

      var account = savedId.replace('@qq.com', '').trim();
      if (!account) return { ok: false, reason: 'nocred' };

      this.loginRefreshLoading = true;
      this.logDesktopTrace('login', '检测到登录过期，正在自动刷新 cookie...');

      try {
        var res = await this.$Fetch.fetch(
          AUTH_LOGIN_URL,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: account, pw: savedPw }),
            timeout: 15,
            verifySSL: false
          }
        );

        var data = null;
        try { data = res.json(); } catch (e) {
          try { data = JSON.parse(res.text()); } catch (e2) {}
        }

        if (data && data.code === 1 && data.cookie) {
          this.userInfo.id = savedId;
          if (data.chaty_id) this.userInfo.chaty_id = data.chaty_id;
          this.userInfo.pw = savedPw;
          this.userInfo.cookie = data.cookie;
          this.isLoggedIn = true;
          this.saveLoginSession();
          this.logDesktopTrace('login', 'cookie 已自动刷新');
          return { ok: true, cookie: data.cookie };
        }

        if (data) {
          // 服务器有响应且明确拒绝 → 真正的登录失败
          this.loginRefreshLoading = false;
          this.logDesktopTrace('login', '自动刷新 cookie 失败: ' + ((data && data.msg) || '账号或密码错误'));
          return { ok: false, reason: 'auth', msg: (data && data.msg) || '账号或密码错误' };
        }

        // 有响应但读不出内容（网关错误页等）→ 视为网络问题，不算登录失败
        this.loginRefreshLoading = false;
        this.logDesktopTrace('login', '自动刷新 cookie 响应异常（无法解析服务器返回），保留登录状态');
        return { ok: false, reason: 'network' };
      } catch (e) {
        this.loginRefreshLoading = false;
        this.logDesktopTrace('login', '自动刷新 cookie 异常: ' + (e && e.message ? e.message : e));
        return { ok: false, reason: 'network' };
      }
    },

    /** 拉取用户信息；cookie 过期时自动刷新并重试 */
    async fetchUserInfo(retriedAfterRefresh) {
      if (!this.$Fetch || typeof this.$Fetch.fetch !== 'function' || !this.userInfo.cookie) return;

      this.logDesktopTrace('login', '正在获取用户信息...');

      this.$Fetch.fetch(
        AUTH_GET_URL,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cookie: this.userInfo.cookie }),
          timeout: 10,
          verifySSL: false
        }
      ).then(async res => {
        var result = null;
        try { result = res.json(); } catch (e) {
          try { result = JSON.parse(res.text()); } catch (e2) {}
        }

        if (result && result.code === 1 && result.data) {
          var d = result.data;

          this.userInfo.nick = d.nick || this.userInfo.nick;
          // 对外展示/续登一律用 chaty号；d.id 是手机号，不写进会话（避免泄露）
          if (d.chaty_id) {
            this.userInfo.chaty_id = String(d.chaty_id);
            this.userInfo.id = String(d.chaty_id);
          }
          this.userInfo.money = d.money !== undefined ? d.money : this.userInfo.money;
          this.userInfo.point = d.point !== undefined ? d.point : this.userInfo.point;
          this.userInfo.power = d.power !== undefined ? d.power : this.userInfo.power;
          this.userInfo.powerText = ['普通用户', '管理员'][parseInt(this.userInfo.power)] || '普通用户';

          // 头像只认 auth 返回的（自定义或随机兜底），不再拼 QQ 头像
          if (d.avatar) {
            this.userInfo.avatar = d.avatar;
          }

          this.saveLoginSession();
          this.loginRefreshLoading = false;
        } else if (result && result.code === 0) {
          // 凭证失效（新 API 返回"请登录"/"登录已过期"等）→ 用本地账号密码自动刷新
          if (retriedAfterRefresh) {
            this.loginRefreshLoading = false;
            this.logDesktopTrace('login', 'cookie 刷新后仍获取失败，请重新登录');
            return;
          }

          var r = await this.refreshCookieBySavedLogin();
          this.loginRefreshLoading = false;
          if (r && r.ok) {
            this.fetchUserInfo(true);
            return;
          }

          if (r && r.reason === 'auth') {
            // 只有服务器明确拒绝凭证（账号或密码错误等）才自动退出登录
            this.logDesktopTrace('login', '登录凭证已被服务器拒绝（' + (r.msg || '账号或密码错误') + '），自动退出登录');
            this.executeLogout();
            return;
          }

          // 网络异常 / 无本地凭证 / 刷新进行中：不退出，保留登录态等待下次重试
          this.logDesktopTrace('login', '自动刷新登录未完成（网络问题或缺少本地凭证），保留登录状态');
        } else {
          this.loginRefreshLoading = false;
        }
      }).catch(err => {
        this.loginRefreshLoading = false;
        this.logDesktopTrace('login', '用户信息请求异常: ' + err);
      });
    },

    // ★ 修复：移除 qqBgRunning 的硬编码赋值
    initDesktop(M) {
      this.logDesktopTrace('initDesktop_begin');
      if (this.initBridge) {
        this.logDesktopTrace('initBridge_begin');
        this.initBridge(M);
        this.logDesktopTrace('initBridge_end');
      }
      this.flushDesktopTraceBuffer();
      this.logDesktopTrace('loadDesktopLyricOffsetSeconds_begin');
      this.loadDesktopLyricOffsetSeconds();
      this.logDesktopTrace('loadDesktopLyricOffsetSeconds_end');
      this.logDesktopTrace('loadDesktopImageBackground_begin');
      this.loadDesktopImageBackground();
      this.logDesktopTrace('loadDesktopImageBackground_end');
      this.loadEnableShell();
      // ★ 进入桌面自动恢复登录态并验证（cookie 过期会自动刷新）
      this.loadSavedLogin();
      this.logDesktopTrace('loadSavedLogin_end');
      if (typeof $falcon !== 'undefined') {
        var self = this;
        this._musicCommandBound = function(e) { self.handleMusicCommand(e); };

        $falcon.on('music_command', this._musicCommandBound);
        this.logDesktopTrace('falcon_handlers_bound');
      }

      if (M) {
        var actualM = M.default ? M.default : M;
        if (actualM.Shell) this.Shell = actualM.Shell;
        else if (M.Shell) this.Shell = M.Shell;
      }

      // safemod 受限桌面：不启动 QQ/Chaty/CC远程 后台引擎（即使配置里开着）
      if (this.initOther) {
        this.logDesktopTrace('initOther_begin');
        this.initOther(M);
        this.logDesktopTrace('initOther_end');
      }
      this.logDesktopTrace('startDesktopStatusMonitor_begin');
      this.startDesktopStatusMonitor();
      this.logDesktopTrace('startDesktopStatusMonitor_end');
      this.logDesktopTrace('initDesktop_finish');
    },

    startDesktopStatusMonitor() {
      this.stopDesktopStatusMonitor();
      this.syncDesktopRuntimeStatus();
      var self = this;
      this.desktopStatusMonitorTimer = setInterval(function () {
        self.syncDesktopRuntimeStatus();
      }, 3000);
    },

    stopDesktopStatusMonitor() {
      if (this.desktopStatusMonitorTimer) {
        clearInterval(this.desktopStatusMonitorTimer);
        this.desktopStatusMonitorTimer = null;
      }
    },

    readDesktopPlayerState() {
      if (!this.$Dbase || typeof this.$Dbase.read !== 'function') return null;
      try {
        var state = this.$Dbase.read('desktop_player_state');
        return state && typeof state === 'object' ? state : null;
      } catch (e) {
        return null;
      }
    },

    buildDesktopRuntimeStatus() {
      var activity = readDesktopActivity(this);
      var playerState = this.readDesktopPlayerState();
      var now = Date.now();
      var activeStatus = activity && activity.active !== false ? activity : null;
      var hasBgMusic = !!(playerState && playerState.playing && playerState.nowPlaying);

      if (activeStatus && parseInt(activeStatus.priority, 10) >= 100) {
        return {
          status: activeStatus.label || '',
          scene: activeStatus.scene || '',
          source: 'activity',
          priority: parseInt(activeStatus.priority, 10) || 0,
          pageKey: activeStatus.pageKey || '',
          updatedAt: now
        };
      }

      if (hasBgMusic) {
        var song = playerState.nowPlaying || {};
        return {
          status: '听歌ing',
          scene: 'music',
          source: 'background_music',
          priority: 80,
          pageKey: '',
          songTitle: song.title || '',
          songArtist: song.singer_text || '',
          updatedAt: now
        };
      }

      if (activeStatus && parseInt(activeStatus.priority, 10) > 0) {
        return {
          status: activeStatus.label || '',
          scene: activeStatus.scene || '',
          source: 'activity',
          priority: parseInt(activeStatus.priority, 10) || 0,
          pageKey: activeStatus.pageKey || '',
          updatedAt: now
        };
      }

      return {
        status: '摸鱼ing',
        scene: 'idle',
        source: 'idle',
        priority: 10,
        pageKey: '',
        updatedAt: now
      };
    },

    syncDesktopRuntimeStatus() {
      var runtime = this.buildDesktopRuntimeStatus() || {};
      // updatedAt 每次都变，不能进比较键，否则去重永远不生效
      var nextStr = JSON.stringify([
        runtime.status, runtime.scene, runtime.source, runtime.priority,
        runtime.pageKey, runtime.songTitle, runtime.songArtist
      ]);
      if (nextStr === this.lastDesktopRuntimeStatusStr) return;
      this.lastDesktopRuntimeStatusStr = nextStr;
      writeDesktopRuntimeStatus(this, runtime);
    },

    loadDesktopLyricOffsetSeconds() {
      var offset = 2;
      if (this.$Dbase) {
        try {
          var configs = this.$Dbase.read('sys_adaptation_configs');
          if (configs && typeof configs === 'object' && configs.desktopLyricOffsetSeconds !== undefined) {
            var n = parseFloat(String(configs.desktopLyricOffsetSeconds));
            if (!isNaN(n)) offset = n;
          }
        } catch(e) {}
      }
      this.desktopLyricOffsetSeconds = offset;
      this.logDesktopTrace('desktop_lyric_offset_loaded', 'offset=' + offset);
    },

    loadDesktopImageBackground() {
      var enabled = false;
      var path = '';
      if (this.$Dbase) {
        try {
          var configs = this.$Dbase.read('sys_adaptation_configs');
          if (configs && typeof configs === 'object') {
            enabled = !!configs.useDesktopImageBackground;
            path = String(configs.desktopBackgroundImagePath || '').replace(/^file:\/\//, '');
          }
        } catch(e) {}
      }
      this.desktopImageBgEnabled = enabled;
      this.desktopImageBgPath = path;
      this.logDesktopTrace('desktop_image_background_loaded', 'enabled=' + enabled + ', path=' + (path ? 'set' : 'empty'));
    },

    loadEnableShell() {
      var enabled = false;
      var foodsEnabled = false;
      if (this.$Dbase) {
        try {
          var configs = this.$Dbase.read('sys_adaptation_configs');
          if (configs && typeof configs === 'object') {
            enabled = !!configs.enableShell;
            foodsEnabled = !!configs.enableFoods;
          }
        } catch(e) {}
      }
      this.enableShell = enabled;
      this.enableFoods = foodsEnabled;
      this.logDesktopTrace('enable_shell_loaded', 'enabled=' + enabled);
    },

    startAudioInfoPolling() {
      this.stopAudioInfoPolling();
      var lastPosition = 0; var lastPlayingState = true;
      var self = this;
      this.audioInfoTimer = setInterval(function() {
        if (!self.$videoPlayer) return;
        var info = null; var isPlaying = false;
        try { info = self.$videoPlayer.getAudioInfo(); isPlaying = self.$videoPlayer.isAudioPlaying(); } catch (e) { return; }
        if (info) {
          if (!self.isAudioDragging) {
            self.audioPosition = info.position || 0;
          }
          if (info.duration && info.duration > 0) self.audioDuration = self.normalizeDurationToMs(info.duration);
          if (self.parsedLyrics.length > 0 && self.audioPosition > 0) {
            var lyricPos = self.audioPosition;
            var offsetMs = (typeof self.desktopLyricOffsetSeconds === 'number' ? self.desktopLyricOffsetSeconds : parseFloat(String(self.desktopLyricOffsetSeconds))) * 1000;
            if (!isNaN(offsetMs) && offsetMs !== 0) lyricPos = lyricPos - offsetMs;
            var idx = -1;
            for (var li = 0; li < self.parsedLyrics.length; li++) {
              if (self.parsedLyrics[li].time > lyricPos) { idx = li - 1; break; }
            }
            if (idx === -1) idx = self.parsedLyrics.length - 1;
            if (idx < 0) idx = 0;
            self.currentLyricIndex = idx;
          }
        }
        if (isPlaying) {
          self.audioPlaying = true; self.audioPaused = false;
          if (self.audioPosition > 0) lastPosition = self.audioPosition;
          lastPlayingState = true;
        } else {
          if (!self.audioPaused && (self.audioPlaying || lastPlayingState)) {
            var shouldAutoNext = false;
            if (self.audioPosition <= 500 && lastPosition > 3000) shouldAutoNext = true;
            if (self.normalizedAudioDuration > 0 && self.audioPosition > 0) {
              var durationMs = self.normalizedAudioDuration;
              if (self.audioPosition >= durationMs - 2000) shouldAutoNext = true;
            }
            if (lastPlayingState && lastPosition > 10000) shouldAutoNext = true;
            
            if (shouldAutoNext) {
              self.audioPlaying = false; lastPosition = 0; lastPlayingState = false;
              self.stopAudioInfoPolling(); self.handleAutoNext();
            } else { 
              self.audioPlaying = false; lastPlayingState = false; 
            }
          }
        }
        self.syncStateToDbase();
      }, 500);
    },


    checkPendingUpdate(hooks) {
      hooks = hooks || {};
      this.logDesktopTrace('checkPendingUpdate_begin');
      if (this.$Dbase && this.Shell) {
        try {
          var pending = this.$Dbase.read('desktop_pending_update');
          if (pending && pending.path) {
            this.downloadSavedPath = pending.path;
            this.$Dbase.write('desktop_pending_update', null);
            this.startupStatusText = '正在安装更新...';
            this.logDesktopTrace('checkPendingUpdate_pending_install', this.downloadSavedPath);
            this.startInstall();
            return true;
          }
        } catch(e) {}
      }
      this.logDesktopTrace('checkPendingUpdate_checkUpdate');
      this.checkUpdate(true, hooks);
      return false;
    },

    isNewerVersion(latest, current) {
      var a = latest.replace(/[^\d.]/g, '').split('.');
      var b = current.replace(/[^\d.]/g, '').split('.');
      var len = Math.max(a.length, b.length);
      for (var i = 0; i < len; i++) {
        var numA = parseInt(a[i] || 0, 10);
        var numB = parseInt(b[i] || 0, 10);
        if (numA > numB) return true;
        if (numA < numB) return false;
      }
      return false;
    },

    checkUpdate(isSilent, hooks) {
      hooks = hooks || {};
      this.logDesktopTrace('checkUpdate_begin', 'silent=' + (!!isSilent));
      if (!this.$Fetch) {
        this.logDesktopTrace('checkUpdate_no_fetch');
        if (!isSilent && typeof $falcon !== 'undefined') $falcon.toast('网络模块未就绪');
        if (typeof hooks.onError === 'function') hooks.onError();
        return;
      }
      this.updateStep = 'checking';
      var self = this;
      
      this.$Fetch.fetch(APP_VERSION2_URL, { method: 'GET', timeout: 5000 })
        .then(function(res) {
          self.logDesktopTrace('checkUpdate_fetch_resolved', 'ok=' + (!!(res && res.ok)));
          if (res && res.ok) {
            var jsonStr = res.body || res.data;
            if (!jsonStr && typeof res.text === 'function') jsonStr = res.text();
            var json = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
            var latestVer = json ? (isCvi ? json.version_cvi : (isRka ? json.version_rka : json.version)) : null;
            if (json && latestVer) {
              if (self.isNewerVersion(latestVer, self.appVersion)) {
                self.latestVersion = latestVer;
                self.logDesktopTrace('checkUpdate_update_found', 'version=' + latestVer);
                try {
                  if (self.Shell && self.Shell.exec) {
                    self.Shell.exec('miniapp_cli uninstall 800999911110001');
                    self.Shell.exec('miniapp_cli uninstall 800999911110002');
                  }
                } catch(e) {}
                if (typeof hooks.onUpdateFound === 'function') hooks.onUpdateFound(json.version);
                self.startDownload(hooks);
              } else {
                self.updateStep = 'idle';
                self.logDesktopTrace('checkUpdate_latest', 'version=' + json.version);
                if (typeof hooks.onLatest === 'function') hooks.onLatest(json.version);
                if (!isSilent && typeof $falcon !== 'undefined') $falcon.toast('已经是最新版本');
              }
            } else {
              self.updateStep = 'idle';
              self.logDesktopTrace('checkUpdate_invalid_payload');
              if (typeof hooks.onError === 'function') hooks.onError();
            }
          } else {
            self.updateStep = 'idle';
            self.logDesktopTrace('checkUpdate_not_ok');
            if (typeof hooks.onError === 'function') hooks.onError();
          }
        })
        .catch(function(err) {
          self.updateStep = 'idle';
          self.logDesktopTrace('checkUpdate_error', err && err.message ? err.message : 'unknown');
          if (typeof hooks.onError === 'function') hooks.onError();
        });
    },

    startDownload(hooks) {
      hooks = hooks || {};
      if (!this.$Fetch || !this.$Fetch.downloadFile) {
        if (!this.Shell) {
          this.updateStep = 'idle';
          if (typeof hooks.onError === 'function') hooks.onError();
          return;
        }
        this.updateStep = 'downloading';
        this.updateProgress = 0;
        var fileName = (isCvi ? 'cvi_v' : (isRka ? 'rka_v' : 'loli_v')) + this.latestVersion + '.amr';
        var downloadUrl = createAppDownloadUrl(fileName);
        this.downloadSavedPath = '/userdisk/Favorite/' + fileName;
        var self = this;
        this.updateTimer = setInterval(function() { if (self.updateProgress < 95) self.updateProgress += 2; }, 100);
        var cmd = 'curl -k -L "' + downloadUrl + '" -o "' + this.downloadSavedPath + '"';
        setTimeout(async function() {
          try {
            if (typeof self.Shell.execAsync === 'function') {
              await self.Shell.execAsync(cmd);
              clearInterval(self.updateTimer);
              self.updateProgress = 100;
              var check = await self.Shell.execAsync('ls -l "' + self.downloadSavedPath + '"');
              var out = (typeof check === 'object' ? check.output : check) || "";
              if (out.indexOf(fileName) !== -1) {
                self.updateStep = 'ready';
                self.showUpdatePopup = true;
                if (typeof hooks.onReady === 'function') hooks.onReady();
              }
              else {
                self.updateStep = 'idle';
                if (typeof hooks.onError === 'function') hooks.onError();
              }
            } else {
              try { self.Shell.exec('rm -f "' + self.downloadSavedPath + '"'); } catch (e2) {}
              var pidRes = self.Shell.exec('sh -c \'curl -k -L "' + self.escapeShellDoubleQuoted(downloadUrl) + '" -o "' + self.escapeShellDoubleQuoted(self.downloadSavedPath) + '" >/dev/null 2>&1 & echo $!\'');
              var pid = ((typeof pidRes === 'object' ? pidRes.output : pidRes) || "").trim();
              if (!pid) throw new Error('no pid');
              self.startShellDlPoll(pid, fileName, hooks);
            }
          } catch(e) {
            self.updateStep = 'idle';
            if (typeof hooks.onError === 'function') hooks.onError();
          }
        }, 500);
        return;
      }
      this.updateStep = 'downloading';
      this.updateProgress = 0;
      var fileName = (isCvi ? 'cvi_v' : (isRka ? 'rka_v' : 'loli_v')) + this.latestVersion + '.amr';
      var downloadUrl = createAppDownloadUrl(fileName);
      this.downloadSavedPath = '/userdisk/Favorite/' + fileName;
      var self = this;
      this.dlHandle = this.$Fetch.downloadFile(downloadUrl, this.downloadSavedPath, { timeout: 600 });
      this.startDlPoll(fileName, hooks);
    },

    startDlPoll(fileName, hooks) {
      hooks = hooks || {};
      var self = this;
      self.stopDlPoll();
      self.dlPollTimer = setInterval(function() {
        if (!self.dlHandle) { self.stopDlPoll(); return; }
        var events = self.dlHandle.poll();
        var done = false, hasErr = false;
        for (var i = 0; i < events.length; i++) {
          var e = events[i];
          if (e.type === 'progress') {
            if (e.total > 0) {
              self.updateProgress = Math.round((e.downloaded / e.total) * 100);
            }
          } else if (e.type === 'done') {
            done = true;
          } else if (e.type === 'error') {
            done = true; hasErr = true;
          }
        }
        if (self.dlHandle.isFinished()) done = true;
        if (done) {
          self.stopDlPoll();
          if (!hasErr) {
            self.updateProgress = 100;
            self.updateStep = 'ready';
            self.showUpdatePopup = true;
            if (typeof hooks.onReady === 'function') hooks.onReady();
          } else {
            self.updateStep = 'idle';
            if (typeof hooks.onError === 'function') hooks.onError();
          }
          if (self.dlHandle) { try { self.dlHandle.destroy(); } catch(e) {} self.dlHandle = null; }
        }
      }, 200);
    },

    stopDlPoll() {
      if (this.dlPollTimer) { clearInterval(this.dlPollTimer); this.dlPollTimer = null; }
      this.dlShellPid = '';
    },
    startShellDlPoll(pid, fileName, hooks) {
      hooks = hooks || {};
      var self = this;
      self.stopDlPoll();
      self.dlShellPid = String(pid || '');
      self.dlPollTimer = setInterval(function() {
        if (!self.dlShellPid) {
          self.stopDlPoll();
          return;
        }
        var running = '0';
        try {
          running = ((typeof self.Shell.exec === 'function'
            ? self.Shell.exec('sh -c "kill -0 ' + self.dlShellPid + ' 2>/dev/null && echo 1 || echo 0"')
            : '0'));
          running = (typeof running === 'object' ? running.output : running) || '0';
          running = String(running).trim();
        } catch (e) {}
        if (running === '1') return;

        self.stopDlPoll();
        clearInterval(self.updateTimer);
        self.updateProgress = 100;
        try {
          var check = self.Shell.exec('ls -l "' + self.downloadSavedPath + '"');
          var out = (typeof check === 'object' ? check.output : check) || "";
          if (out.indexOf(fileName) !== -1) {
            self.updateStep = 'ready';
            self.showUpdatePopup = true;
            if (typeof hooks.onReady === 'function') hooks.onReady();
          }
          else {
            self.updateStep = 'idle';
            if (typeof hooks.onError === 'function') hooks.onError();
          }
        } catch (e2) {
          self.updateStep = 'idle';
          if (typeof hooks.onError === 'function') hooks.onError();
        }
      }, 500);
    },

    installNow() { this.showUpdatePopup = false; this.startInstall(); },
    startInstall() {
      if (!this.Shell) return;
      try {
        if (typeof this.Shell.execAsync === 'function') {
          this.Shell.execAsync('miniapp_cli install "' + this.downloadSavedPath + '" && rm -f "' + this.downloadSavedPath + '"');
        } else {
          this.Shell.exec('sh -c \'miniapp_cli install "' + this.downloadSavedPath + '" && rm -f "' + this.downloadSavedPath + '"\' > /dev/null 2>&1 &');
        }
      } catch (e) {}
    },
    loadDesktopMessages() {
      if (!this.$Dbase) return;
      try {
        var saved = this.$Dbase.read('ob_desktop_messages');
        if (Array.isArray(saved)) {
          this.desktopMessages = this.healDesktopMessageIcons(saved);
        }
      } catch (e) {}
      this.logDesktopTrace('desktop_messages_loaded', 'count=' + ((this.desktopMessages && this.desktopMessages.length) || 0));
    },
    // 旧版本推送没带 avatarUrl（rccws.js 里 .js 模块 require png 失败成空串，
    // 消息卡退化成 color 色块）：载入时按 route 补上本 App 图标并回写，
    // 不用等下一次推送才治好
    healDesktopMessageIcons(list) {
      var icon = this.rcIconUrl;
      var healed = false;
      var out = [];
      for (var i = 0; i < list.length; i++) {
        var m = list[i] || {};
        if (m.route === 'rccws' && !(typeof m.avatarUrl === 'string' && m.avatarUrl) && icon) {
          out.push(Object.assign({}, m, { avatarUrl: icon }));
          healed = true;
        } else {
          out.push(m);
        }
      }
      if (healed) {
        try { this.$Dbase.write('ob_desktop_messages', out); } catch (e) {}
      }
      return out;
    },










    escapeShellDoubleQuoted(text) {
      return String(text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    },

  }
}
</script>

<style scoped>
.wrapper { background-color: #000000; width: 100%; height: 100%; position: relative; }

/* ===== safemod 单页布局 ===== */
.safe-top-bar { position: absolute; top: 10px; left: 0; right: 0; height: 26px; flex-direction: row; justify-content: space-between; align-items: center; padding: 0 28px; z-index: 50; }
.safe-time-box { flex-direction: row; align-items: center; }
.safe-time { color: rgba(255, 255, 255, 0.9); font-size: 16px; font-weight: 500; }
.safe-date { color: rgba(255, 255, 255, 0.45); font-size: 12px; margin-left: 8px; }
.safe-next-class { color: rgba(255, 255, 255, 0.65); font-size: 12px; lines: 1; text-overflow: ellipsis; }
.safe-next-class:active { opacity: 0.5; }

.media-mini-card { width: 400px; height: 220px; margin-right: 50px; background-color: rgba(124, 58, 237, 0.28); border-radius: 24px; padding: 24px; flex-direction: row; align-items: center; border-width: 1px; border-color: rgba(196, 181, 253, 0.25); }
.media-mini-cover { width: 152px; height: 152px; border-radius: 18px; margin-right: 22px; background-color: rgba(255, 255, 255, 0.08); }
.media-mini-info { flex: 1; flex-direction: column; justify-content: center; }
.media-mini-title { color: #F7FAFF; font-size: 19px; font-weight: bold; lines: 1; text-overflow: ellipsis; margin-bottom: 6px; letter-spacing: 1px;}
.media-mini-subtitle { color: rgba(255, 255, 255, 0.55); font-size: 13px; lines: 1; text-overflow: ellipsis; margin-bottom: 14px; font-weight: bold; letter-spacing: 1px;}
.media-mini-progress-track { width: 100%; height: 4px; background-color: rgba(255, 255, 255, 0.15); border-radius: 8px; overflow: hidden; margin-bottom: 4px; }
.media-mini-progress-bar { height: 4px; background-color: #5CE0C4; border-radius: 8px; }
.media-mini-time-row { width: 100%; flex-direction: row; justify-content: space-between; margin-bottom: 10px; }
.media-mini-time { color: rgba(255, 255, 255, 0.45); font-size: 10px; }
.media-mini-controls { width: 100%; flex-direction: row; align-items: center; }
.media-mini-btn { width: 32px; height: 32px; margin-right: 18px; }
.media-mini-btn-next { margin-right: 18px; }
.media-mini-play { width: 44px; height: 44px; margin-right: 22px; }
.media-mini-btn:active, .media-mini-play:active { opacity: 0.5; }
.media-mini-text { color: rgba(255, 255, 255, 0.75); font-size: 14px; margin-right: 12px; padding: 5px 10px; border-radius: 10px; background-color: rgba(255, 255, 255, 0.1); }
.media-mini-text:active { opacity: 0.5; }
.startup-cover { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #1c1c1e; z-index: 1000; justify-content: center; align-items: center; flex-direction: column; }
.startup-icon { width: 80px; height: 80px; transition-property: transform; transition-duration: 300ms; transition-timing-function: cubic-bezier(0.175, 0.885, 0.32, 1.275); }
.startup-text { color: rgba(255, 255, 255, 0.7); font-size: 14px; margin-top: 18px; }
.desktop-image-bg { position: absolute; left: 0; right: 0; bottom: 0; top: 0; }
.desktop-image-bg-overlay { position: absolute; left: 0; right: 0; bottom: 0; top: 0; background-color: rgba(0, 0, 0, 0.35); }
.desktop-slider { width: 100%; height: 100%; z-index: 1; }
.page { width: 100%; height: 100%; justify-content: center; align-items: center; }

.apps-h-scroller { width: 100%; height: 100%; flex-direction: row; }
.h-app-list { flex-direction: row; align-items: center; height: 100%; padding: 0 30px; }
.calculator-card { width: 200px; height: 200px; margin-right: 50px; background-color: #7C9CF5; border-radius: 24px; padding: 4px; }
.calculator-inner { flex: 1; justify-content: center; align-items: flex-start; padding: 24px; }
.sys-title { color: #F7FAFF; font-size: 24px; font-weight: bold; letter-spacing: 1px;}
.sys-title-row { flex-direction: row; align-items: center; margin-bottom: 8px; letter-spacing: 1px;}
.pro-badge { background-color: #ffe9b0; border-radius: 18px; padding: 2px 10px; margin-left: 10px; }
.pro-badge-txt { color: #4a1d96; font-size: 13px; font-weight: bold; }
.sys-version { color: rgba(255, 255, 255, 0.7); font-size: 12px; margin-bottom: 24px; }
.btn-update { background-color: rgba(255, 255, 255, 0.2); padding: 8px 20px; border-radius: 18px; border-width: 1px; border-color: rgba(255, 255, 255, 0.5); }
.btn-update:active { opacity: 0.6; }
.btn-update-txt { color: #F7FAFF; font-size: 13px; font-weight: bold; }
.update-progress-box { width: 100%; align-items: flex-start; }
.progress-txt { color: #F7FAFF; font-size: 12px; margin-bottom: 6px; font-weight: bold; }
.progress-track { width: 100%; height: 6px; background-color: rgba(0,0,0,0.3); border-radius: 8px; overflow: hidden; }
/* ★ :active 的 transform 不进 transition（同 MemoPanel 透明卡死根因，shorthand 同罪） */
.h-app-item { width: 140px; height: 180px; justify-content: center; align-items: center; margin-right: 16px; }
.h-app-item:active { opacity: 0.8; transform: scale(0.92); }
.app-icon { width: 120px; height: 120px; margin-bottom: 12px; border-radius: 18px; object-fit: cover; }
.app-label { color: #e2e8f0; font-size: 14px; font-weight: bold;}

.screen2-container { flex-direction: row; width: 100%; height: 100%; padding: 0; }
.messages-section { flex: 1; margin: 0; padding-top: 20px; margin-left: 30px; }
.msg-list { flex: 1; }
.msg-item { flex-direction: row; align-items: center; padding: 16px; background-color: #F7FAFF; border-radius: 20px; margin-bottom: 12px; }
.msg-item:active { opacity: 0.7; }
.msg-icon-box { width: 44px; height: 44px; border-radius: 22px; justify-content: center; align-items: center; margin-right: 16px; }
.msg-icon-txt { font-size: 20px; }
.msg-content { flex: 1; }
.msg-title-row { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 4px; letter-spacing: 1px;}
.msg-title { color: #1e293b; font-size: 16px; font-weight: bold; letter-spacing: 1px;}
.msg-time { color: #94a3b8; font-size: 12px; }
.msg-desc { color: #64748b; font-size: 13px; lines: 1; text-overflow: ellipsis; }
.msg-avatar { width: 44px; height: 44px; border-radius: 22px; margin-right: 16px; background-color: #e5e5e7; }
.msg-count-dot { min-width: 22px; height: 22px; border-radius: 14px; background-color: #636366; justify-content: center; align-items: center; padding-left: 6px; padding-right: 6px; margin-left: 8px; }
.msg-count-txt { color: #F7FAFF; font-size: 11px; font-weight: bold; }

.clock-section { flex: 1; justify-content: center; align-items: center; margin-right: 30px; }
.clock-widget { align-items: flex-end; width: 100%; }
.time-text { color: #e9d5ff; font-size: 96px; font-weight: 200; line-height: 100px; text-shadow: 0 0 20px rgba(139, 92, 246, 0.4); text-align: right; }
.date-row { flex-direction: row; align-items: center; justify-content: flex-end; margin-top: 10px; }
.qq-status-icon { width: 22px; height: 22px; border-radius: 10px; margin-right: 10px; }
.qq-status-icon:active { opacity: 0.6; }
.date-text { color: #64748b; font-size: 22px; letter-spacing: 1px; text-align: right; }
.next-class-text { color: #c4b5fd; font-size: 22px; margin-left: 14px; text-align: right; font-weight: bold; }
.account-status-row { flex-direction: row; align-items: center; justify-content: flex-end; margin-top: 14px; }
.account-status-avatar { width: 28px; height: 28px; border-radius: 18px; margin-right: 8px; }
.account-status-avatar-fallback { background-color: rgba(139, 92, 246, 0.35); align-items: center; justify-content: center; }
.account-status-avatar-txt { color: #e9d5ff; font-size: 14px; font-weight: 600; }
.account-status-name { color: #94a3b8; font-size: 20px; margin-right: 10px; }
.account-status-money { color: #fbbf24; font-size: 18px; }

.media-card { width: 100%; height: 100%; background-color: #0a0a0a; position: relative; overflow: hidden; border-radius: 18px; }
.bg-image { position: absolute; top: 0; left: 0; right: 0; bottom: 0; }
.bg-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.2); }
.media-content { flex: 1; flex-direction: row; padding: 30px 40px; }
.media-left { flex: 1.2; flex-direction: column; justify-content: space-between; border-right-width: 1px; border-right-color: rgba(255, 255, 255, 0.1); padding-right: 32px; }
.info-area { flex-direction: row; align-items: center; }
.cover { width: 80px; height: 80px; border-radius: 18px; margin-right: 20px; background-color: #121A2E; }
.song-title { color: #f8fafc; font-size: 22px; font-weight: bold; lines: 1; text-overflow: ellipsis; letter-spacing: 1px;}
.song-subtitle { color: #64748b; font-size: 14px; margin-top: 6px; lines: 1; text-overflow: ellipsis; font-weight: bold; letter-spacing: 1px;}
.progress-area { margin-top: 10px; }
.audio-seekbar { width: 100%; height: 30px; margin-bottom: -6px; }
.progress-bar { height: 6px; background-color: rgba(255, 255, 255, 0.1); border-radius: 8px; }
.progress-current { height: 6px; background-color: #5CE0C4; border-radius: 8px; }
.time-text-box { flex-direction: row; justify-content: space-between; margin-top: 8px; }
.time-text-small { color: #475569; font-size: 12px; }
.control-area { flex-direction: row; justify-content: space-between; align-items: center; }
.btn-text-group { flex-direction: column; align-items: center; }
.btn-text { color: #94a3b8; font-size: 16px; }
.btn-speed { font-size: 12px; color: #64748b; margin-top: 4px; }
.btn-icon { width: 40px; height: 40px; justify-content: center; align-items: center; }
.btn-icon-img { width: 28px; height: 28px; opacity: 0.8; }
.btn-icon-img-next { transform: rotate(180deg); }
.btn-play { width: 56px; height: 56px; justify-content: center; align-items: center; opacity: 0.8; }
.btn-play-icon { width: 42px; height: 42px; }
.btn-text:active, .btn-play:active, .btn-icon:active { opacity: 0.5; }

.media-right { flex: 1; padding: 0 20px; justify-content: center; align-items: center; }
.lyric-mask { width: 100%; height: 180px; overflow: hidden; position: relative; }
.empty-lyric { justify-content: center; align-items: center; }
.lyric-wrapper { width: 100%; position: absolute; top: 72px; transition-property: transform; transition-duration: 0.4s; transition-timing-function: ease-in-out; }
.lyric-line { width: 100%; height: 36px; line-height: 36px; text-align: center; color: rgba(255, 255, 255, 0.3); font-size: 15px; lines: 1; text-overflow: ellipsis; transition-property: color, font-size; transition-duration: 0.3s; }
.lyric-active { color: #f8fafc; font-size: 19px; font-weight: bold; text-shadow: 0 0 15px rgba(56, 189, 248, 0.4); }

.queue-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0,0,0,0); justify-content: center; align-items: center; transition-property: background-color; transition-duration: 0.3s; }
.queue-overlay-show { background-color: rgba(0,0,0,0.6); }
.queue-drawer { position: absolute; right: 0; top: 0; bottom: 0; width: 360px; height: 100%; background-color: #10141c; padding: 18px 16px 14px; border-left-width: 1px; border-left-color: rgba(255,255,255,0.08); transform: translateX(360px); transition-property: transform; transition-duration: 0.3s; transition-timing-function: ease-out; }
.queue-drawer-show { transform: translateX(0); }
.queue-header { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 14px; border-bottom-width: 1px; border-bottom-color: rgba(255,255,255,0.08); padding-bottom: 12px; }
.queue-title { color: #f8fafc; font-size: 15px; font-weight: bold; letter-spacing: 1px;}
.queue-header-actions { flex-direction: row; align-items: center; }
.queue-clear { color: #94a3b8; font-size: 12px; padding: 6px 10px; }
.queue-scroll { flex: 1; }
.queue-item { flex-direction: row; align-items: center; padding: 12px; border-radius: 18px; margin-bottom: 8px; background-color: rgba(255,255,255,0.04); border-width: 1px; border-color: transparent; }
.queue-item-active { background-color: rgba(56,189,248,0.12); border-color: rgba(56,189,248,0.24); }
.queue-item:active { background-color: #1C1C22; }
.queue-item-main { flex: 1; min-width: 0px; }
.queue-item-txt { color: #dbeafe; font-size: 14px; lines: 1; text-overflow: ellipsis; }
.queue-item-sub { color: #64748b; font-size: 11px; margin-top: 4px; lines: 1; text-overflow: ellipsis; }
.queue-remove-btn { height: 30px; min-width: 48px; padding: 0 12px; border-radius: 18px; justify-content: center; align-items: center; background-color: rgba(255,255,255,0.07); margin-left: 12px; }
.queue-remove-txt { color: #f8fafc; font-size: 11px; }
.empty-state { align-items: center; justify-content: center; padding-top: 40px; }
.empty-txt { color: #64748b; font-size: 12px; }

.update-popup-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.7); justify-content: center; align-items: center; z-index: 999; }
.update-popup-overlay-topmost { z-index: 1100; }
.update-popup-card { width: 320px; background-color: #1c1c1e; border-radius: 20px; padding: 24px; align-items: center; border: 1px solid rgba(255, 255, 255, 0.1); }
.popup-title { color: #F7FAFF; font-size: 18px; font-weight: bold; margin-bottom: 12px; letter-spacing: 1px;}
.popup-desc { color: #8C9AB4; font-size: 14px; text-align: center; margin-bottom: 24px; line-height: 20px; }
.popup-actions { flex-direction: row; width: 100%; justify-content: space-between; }
.popup-btn { flex: 1; text-align: center; padding: 12px 0; border-radius: 14px; font-size: 14px; font-weight: bold; }
.btn-later { background-color: #2c2c2e; color: #F7FAFF; margin-right: 10px; }
.btn-later:active { background-color: #3a3a3c; }
.btn-now { background-color: #3FD98B; color: #F7FAFF; margin-left: 0; }
.chaty-popup-modal { position: absolute; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%; justify-content: flex-start; align-items: center; }
.chaty-popup-stage { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1; width: 100%; height: 100%; justify-content: flex-start; align-items: center; flex-direction: column; padding-top: 18px; }

@keyframes popupOverlayFadeIn {
  0% { opacity: 0; }
  100% { opacity: 1; }
}
@keyframes popupOverlayFadeOut {
  0% { opacity: 1; }
  100% { opacity: 0; }
}
.chaty-popup-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 0; width: 100%; height: 100%; background-color: rgba(4, 8, 20, 0.4); animation-name: popupOverlayFadeIn; animation-duration: 300ms; animation-timing-function: ease-out; animation-fill-mode: both; }
.chaty-popup-overlay-closing { animation-name: popupOverlayFadeOut; animation-duration: 300ms; animation-timing-function: ease-in; animation-fill-mode: both; }

@keyframes popupCardDropIn {
  0% { transform: translateY(-50px); }
  100% { transform: translateY(0); }
}
@keyframes popupCardDropOut {
  0% { transform: translateY(0); }
  100% { transform: translateY(-100%); }
}
.chaty-popup-card { position: relative; z-index: 1; overflow: hidden; background-color: rgba(8, 8, 10, 0.96); border-width: 1px; border-color: rgba(255,255,255,0.09); box-shadow: 0 18px 40px rgba(0,0,0,0.48); animation-name: popupCardDropIn; animation-duration: 400ms; animation-timing-function: ease-out; animation-fill-mode: both; transition-property: width, height, border-radius, padding; transition-duration: 300ms; transition-timing-function: ease-in-out; }
.chaty-popup-card-expanded { width: 430px; height: 160px; border-radius: 34px; padding: 18px 20px 16px; }
.chaty-popup-card-compact { width: 240px; height: 48px; border-radius: 26px; padding: 8px 16px 8px 8px; }

@keyframes contentFadeIn {
  0% { opacity: 0; }
  100% { opacity: 1; }
}

.chaty-popup-compact { flex-direction: row; align-items: center; width: 100%; height: 32px; animation-name: contentFadeIn; animation-duration: 300ms; animation-fill-mode: both; }
.chaty-popup-compact-icon { width: 32px; height: 32px; border-radius: 18px; margin-right: 10px; }
.chaty-popup-compact-text { color: #F7FAFF; font-size: 14px; font-weight: bold; lines: 1; text-overflow: ellipsis; flex: 1; }

.chaty-popup-expanded { flex-direction: column; width: 100%; height: 126px; animation-name: contentFadeIn; animation-duration: 400ms; animation-fill-mode: both; }

.chaty-popup-card-closing { animation-name: popupCardDropOut; animation-duration: 300ms; animation-timing-function: ease-in; animation-fill-mode: both; }
.chaty-popup-head { flex-direction: row; align-items: center; margin-bottom: 10px; }
.chaty-popup-icon { width: 34px; height: 34px; border-radius: 18px; margin-right: 10px; }
.chaty-popup-app { color: #f5f5f7; font-size: 15px; font-weight: bold; opacity: 0.92; }
.chaty-popup-title { color: #F7FAFF; font-size: 18px; font-weight: bold; margin-bottom: 8px; lines: 1; text-overflow: ellipsis; letter-spacing: 1px;}
.chaty-popup-desc { color: rgba(255,255,255,0.68); font-size: 13px; line-height: 18px; margin-bottom: 14px; }
.chaty-popup-actions { flex-direction: row; justify-content: space-between; width: 100%; }
.chaty-popup-btn { flex: 1; text-align: center; padding: 10px 0; border-radius: 18px; font-size: 13px; font-weight: bold; }
.chaty-popup-btn-secondary { color: rgba(255,255,255,0.82); background-color: rgba(255,255,255,0.08); margin-right: 10px; }
.chaty-popup-btn-primary { color: #F7FAFF; background-color: rgba(255,255,255,0.16); }



.cp-modal { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1050; }
.cp-overlay { width: 100%; height: 100%; background-color: rgba(4, 8, 20, 0.6); justify-content: flex-start; align-items: center; }
.cp-panel { width: 90%; max-width: 800px; height: 360px; background-color: rgba(28, 28, 30, 0.85); border-radius: 32px; margin-top: 40px; padding: 24px; border-width: 1px; border-color: rgba(255,255,255,0.1); backdrop-filter: blur(20px); overflow: hidden; }

.panel-enter { transform: translateY(-40px); opacity: 0; animation-name: cpEnter; animation-duration: 0.3s; animation-timing-function: cubic-bezier(0.2, 0.8, 0.2, 1); animation-fill-mode: forwards; }
.panel-leave { animation-name: cpLeave; animation-duration: 0.3s; animation-timing-function: ease-in; animation-fill-mode: forwards; }

@keyframes cpEnter {
  0% { transform: translateY(-40px); opacity: 0; }
  100% { transform: translateY(0); opacity: 1; }
}
@keyframes cpLeave {
  0% { transform: translateY(0); opacity: 1; }
  100% { transform: translateY(-40px); opacity: 0; }
}

.cp-content { flex-direction: row; width: 100%; height: 100%; }
.cp-left { flex: 1.2; margin-right: 20px; border-right-width: 1px; border-right-color: rgba(255,255,255,0.1); padding-right: 20px; }
.cp-right { flex: 1; }
.cp-section-title { color: #F7FAFF; font-size: 16px; font-weight: bold; margin-bottom: 16px; margin-left: 8px; letter-spacing: 1px;}

.cp-msg-list { flex: 1; }
.cp-empty-msg { align-items: center; justify-content: center; margin-top: 40px; }
.cp-empty-txt { color: rgba(255,255,255,0.4); font-size: 14px; }
.cp-msg-item { flex-direction: row; align-items: center; padding: 12px; background-color: rgba(255,255,255,0.05); border-radius: 18px; margin-bottom: 10px; }
.cp-msg-item:active { background-color: rgba(255,255,255,0.1); }
.cp-msg-icon-box { width: 36px; height: 36px; border-radius: 18px; justify-content: center; align-items: center; margin-right: 12px; }
.cp-msg-icon-txt { font-size: 16px; }
.cp-msg-avatar { width: 36px; height: 36px; border-radius: 18px; margin-right: 12px; background-color: rgba(255,255,255,0.1); }
.cp-msg-content { flex: 1; }
.cp-msg-title-row { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 2px; letter-spacing: 1px;}
.cp-msg-title { color: #F7FAFF; font-size: 14px; font-weight: bold; letter-spacing: 1px;}
.cp-msg-time { color: rgba(255,255,255,0.5); font-size: 11px; }
.cp-msg-desc { color: rgba(255,255,255,0.6); font-size: 12px; lines: 1; text-overflow: ellipsis; }
.cp-msg-count-dot { min-width: 18px; height: 18px; border-radius: 14px; background-color: #2BD4B0; justify-content: center; align-items: center; padding: 0 4px; margin-left: 8px; }
.cp-msg-count-txt { color: #F7FAFF; font-size: 10px; font-weight: bold; }

.cp-grid { flex-direction: row; flex-wrap: wrap; justify-content: space-between; }
/* ★ :active 属性不进 transition（伪类回滚+同帧重渲染=透明卡死，MemoPanel .memo-act-btn 同根因） */
.cp-btn { width: 47%; height: 100px; background-color: rgba(255,255,255,0.05); border-radius: 24px; justify-content: center; align-items: center; margin-bottom: 16px; }
.cp-btn:active { background-color: rgba(255,255,255,0.1); transform: scale(0.95); }
.cp-btn-active { background-color: rgba(10, 132, 255, 0.15); border-width: 1px; border-color: rgba(10, 132, 255, 0.3); }
.cp-btn-icon { width: 32px; height: 32px; margin-bottom: 8px; opacity: 0.9; }
.cp-btn-txt { color: #F7FAFF; font-size: 14px; font-weight: 600; }

/* ===== 本地歌单抽屉 ===== */
.pl-overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0,0,0,0); justify-content: center; align-items: center; transition-property: background-color; transition-duration: 0.3s; }
.pl-overlay-show { background-color: rgba(0,0,0,0.6); }
.pl-drawer { position: absolute; right: 0; top: 0; bottom: 0; width: 360px; height: 100%; background-color: #10141c; padding: 18px 16px 14px; border-left-width: 1px; border-left-color: rgba(255,255,255,0.08); transform: translateX(360px); transition-property: transform; transition-duration: 0.3s; transition-timing-function: ease-out; }
.pl-drawer-show { transform: translateX(0); }
.pl-view { flex: 1; height: 100%; }
.pl-header { flex-direction: row; justify-content: space-between; align-items: center; margin-bottom: 14px; border-bottom-width: 1px; border-bottom-color: rgba(255,255,255,0.08); padding-bottom: 12px; }
.pl-title { color: #f8fafc; font-size: 15px; font-weight: bold; letter-spacing: 1px;}
.pl-title-detail { flex: 1; text-align: center; letter-spacing: 1px;}
.pl-header-actions { flex-direction: row; align-items: center; }
.pl-back { color: #94a3b8; font-size: 13px; padding: 6px 10px; }
.pl-create { color: #5CE0C4; font-size: 12px; padding: 6px 10px; }
.pl-back:active, .pl-create:active, .pl-mng-btn:active { opacity: 0.6; }
.pl-scroll { flex: 1; }
.pl-empty { align-items: center; justify-content: center; padding-top: 40px; }
.pl-empty-txt { color: #64748b; font-size: 12px; }
.pl-item { flex-direction: row; align-items: center; padding: 12px; border-radius: 18px; margin-bottom: 8px; background-color: rgba(255,255,255,0.04); }
.pl-item:active { background-color: #1C1C22; }
.pl-item-main { flex: 1; min-width: 0px; }
.pl-item-name { color: #dbeafe; font-size: 14px; lines: 1; text-overflow: ellipsis; }
.pl-item-sub { color: #64748b; font-size: 11px; margin-top: 4px; }
.pl-item-actions { flex-direction: row; align-items: center; }
.pl-mng-btn { height: 30px; min-width: 48px; padding: 0 12px; border-radius: 18px; justify-content: center; align-items: center; background-color: rgba(255,255,255,0.07); margin-left: 12px; color: #f8fafc; font-size: 11px; }
.pl-song { flex-direction: row; align-items: center; padding: 12px; border-radius: 18px; margin-bottom: 8px; background-color: rgba(255,255,255,0.04); }
.pl-song:active { background-color: #1C1C22; }
.pl-song-main { flex: 1; min-width: 0px; }
.pl-song-title { color: #dbeafe; font-size: 14px; lines: 1; text-overflow: ellipsis; font-weight: bold; letter-spacing: 1px;}
.pl-song-sub { color: #64748b; font-size: 11px; margin-top: 4px; lines: 1; text-overflow: ellipsis; }
.pl-song-actions { flex-direction: row; align-items: center; }
.pl-song-move { height: 26px; min-width: 40px; padding: 0 8px; border-radius: 18px; justify-content: center; align-items: center; background-color: rgba(255,255,255,0.06); margin-left: 6px; color: #94a3b8; font-size: 10px; }
.pl-song-remove { height: 26px; min-width: 44px; padding: 0 10px; border-radius: 18px; justify-content: center; align-items: center; background-color: rgba(255, 59, 48, 0.16); margin-left: 6px; color: #FF6B61; font-size: 10px; }
.pl-song-move:active, .pl-song-remove:active { opacity: 0.6; }

/* ===== Ztai 安全模式 v2 ===== */
.wrapper {
  background-color: #070B14;
  background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%);
}
.safe-top-bar {
  top: 8px;
  left: 12px;
  right: 12px;
  height: 32px;
  padding-left: 16px;
  padding-right: 16px;
  border-radius: 16px;
  background-color: rgba(7, 11, 20, 0.55);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.safe-time { color: #E6EEFC; font-size: 15px; font-weight: bold; letter-spacing: 1px; }
.safe-date { color: #8C9AB4; font-size: 11px; }
.safe-brand { flex-direction: row; align-items: center; }
.safe-brand-dot {
  width: 7px;
  height: 7px;
  border-radius: 4px;
  background-color: #2BD4B0;
  margin-right: 8px;
}
.safe-brand-txt { color: #9DF2DA; font-size: 11px; font-weight: bold; letter-spacing: 2px; }
.safe-next-class { color: #A9B8D4; font-size: 11px; }
.media-mini-card {
  border-radius: 20px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.12);
  background-color: rgba(18, 26, 46, 0.72);
  background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%);
}
.media-mini-cover {
  border-radius: 16px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.12);
  background-color: rgba(7, 11, 20, 0.4);
}
.media-mini-title { color: #E6EEFC; font-size: 18px; }
.media-mini-subtitle { color: #8C9AB4; font-size: 12px; }
.media-mini-progress-track { background-color: rgba(157, 242, 218, 0.12); }
.media-mini-progress-bar {
  background-color: #2BD4B0;
  background-image: linear-gradient(90deg, #2BD4B0 0%, #9DF2DA 100%);
}
.media-mini-time { color: #5E6E8C; }
.media-mini-text {
  color: #9DF2DA;
  font-size: 12px;
  font-weight: bold;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.32);
  background-color: rgba(7, 11, 20, 0.4);
}
.app-icon {
  border-radius: 18px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.app-label { color: #E6EEFC; font-size: 13px; letter-spacing: 1px; }
.startup-cover {
  background-color: #070B14;
  background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%);
}
.startup-text { color: #8C9AB4; letter-spacing: 1px; }
.queue-drawer {
  background-color: rgba(10, 18, 36, 0.97);
  border-left-width: 1px;
  border-left-color: rgba(157, 242, 218, 0.10);
}
.queue-header { border-bottom-color: rgba(157, 242, 218, 0.10); }
.queue-title { color: #E6EEFC; }
.queue-clear { color: #9DF2DA; }
.queue-item {
  border-radius: 16px;
  background-color: rgba(18, 26, 46, 0.82);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.08);
}
.queue-item-active {
  background-color: rgba(43, 212, 176, 0.14);
  border-color: rgba(43, 212, 176, 0.40);
}
.queue-item-txt { color: #E6EEFC; }
.queue-item-sub { color: #8C9AB4; }
.queue-remove-btn {
  border-radius: 14px;
  background-color: rgba(255, 107, 97, 0.14);
  border-width: 1px;
  border-color: rgba(255, 107, 97, 0.40);
}
.queue-remove-txt { color: #FFB0AA; }
.empty-txt { color: #8C9AB4; }
.pl-drawer {
  background-color: rgba(10, 18, 36, 0.97);
  border-left-width: 1px;
  border-left-color: rgba(157, 242, 218, 0.10);
}
.pl-header { border-bottom-color: rgba(157, 242, 218, 0.10); }
.pl-title { color: #E6EEFC; }
.pl-create { color: #9DF2DA; font-weight: bold; }
.pl-back { color: #A9B8D4; }
.pl-item {
  border-radius: 16px;
  background-color: rgba(18, 26, 46, 0.82);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.08);
}
.pl-item-name { color: #E6EEFC; }
.pl-item-sub { color: #8C9AB4; }
.pl-mng-btn {
  border-radius: 14px;
  background-color: rgba(18, 26, 46, 0.9);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.20);
  color: #9DF2DA;
}
.pl-empty-txt { color: #8C9AB4; }
.pl-song {
  border-radius: 16px;
  background-color: rgba(18, 26, 46, 0.82);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.08);
}
.pl-song-title { color: #E6EEFC; }
.pl-song-sub { color: #8C9AB4; }
.pl-song-move {
  border-radius: 14px;
  background-color: rgba(18, 26, 46, 0.9);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.16);
  color: #A9B8D4;
}
.pl-song-remove {
  border-radius: 14px;
  background-color: rgba(255, 107, 97, 0.14);
  border-width: 1px;
  border-color: rgba(255, 107, 97, 0.40);
  color: #FFB0AA;
}
.update-popup-overlay { background-color: rgba(4, 8, 20, 0.76); }
.update-popup-card {
  border-radius: 20px;
  background-color: rgba(18, 26, 46, 0.98);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.12);
}
.popup-title { color: #E6EEFC; }
.popup-desc { color: #8C9AB4; }
.btn-later {
  border-radius: 16px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.32);
  background-color: rgba(7, 11, 20, 0.4);
  color: #9DF2DA;
}
.btn-now {
  border-radius: 16px;
  background-color: #2BD4B0;
  background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.7);
  color: #06251F;
}
</style>
