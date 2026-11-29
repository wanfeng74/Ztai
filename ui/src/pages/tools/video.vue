<template>
  <div class="page" :style="playerPageStyle">
    <hole v-if="renderHole" class="video-hole" />

    <div class="danmaku-layer" v-if="!embedded && danmakuOn && hasDanmaku && !showEndScreen && !isDarkMode">
      <text
        v-for="dm in activeDanmakus"
        :key="dm._id"
        class="danmaku-item"
        :style="{
          top: dm._top + 'px',
          left: dm._left + 'px',
          color: dm.color || '#F7FAFF',
          fontSize: dm._fontSize + 'px',
          opacity: dm._opacity
        }"
      >{{ dm.text }}</text>
    </div>

    <!-- ★ 播放结束推荐画面 -->
    <div class="end-screen" v-if="showEndScreen">
      <scroller class="end-scroller" scroll-direction="horizontal" show-scrollbar="false">
        <div class="end-cols">
          <div v-for="(col, ci) in relatedCols" :key="ci" class="end-col">
            <div v-for="(rv, ri) in col" :key="ri" class="end-card" @click="onRelatedClick(rv)">
              <image class="end-cover" :src="rv.cover" resize="cover" mode="aspectFill"></image>
              <div class="end-meta">
                <text class="end-card-title">{{ rv.title }}</text>
                <text class="end-card-author">{{ rv.author }}</text>
              </div>
            </div>
          </div>
        </div>
      </scroller>
      <div class="end-bottom">
        <text class="end-txt-dim" @click="goBack">退出</text>
        <text class="end-txt-white" @click="replayVideo">重播</text>
      </div>
    </div>

    <div class="dark-overlay" v-if="!embedded && isDarkMode && !showEndScreen && !errorPopup && !showPagePicker" @click="onScreenTap"></div>

    <!-- ★ 内嵌模式（bilis 详情页）不在这里渲染：组件内部子树会被 .ov 弹窗遮罩盖住
         （X7 组件根内联 z-index 不参与页面根层叠），加载层由宿主页面根渲染（z 12500） -->
    <div class="loading-mask" v-if="loading && !embedded">
      <div class="loading-content">
        <div class="loading-spinner"></div>
        <text class="loading-text">加载中...</text>
      </div>
    </div>

    <!-- ★ 内嵌模式同理：报错层由宿主页面根渲染（z 12600），否则被详情卡片盖在下面 -->
    <div class="error-mask" v-if="errorPopup && !embedded" @click.stop="eatEvent" @tap.stop="eatEvent">
      <div class="error-content" @click.stop="eatEvent" @tap.stop="eatEvent">
        <text class="error-title">系统播放器启动失败</text>
        <scroller class="error-scroller" show-scrollbar="true">
          <text class="error-text">{{ errorPopupText }}</text>
          <div style="height: 30px;"></div>
        </scroller>
        <div class="error-actions">
          <div class="error-btn-wrap" @click.stop="copyErrorLog" @tap.stop="copyErrorLog">
            <text class="error-btn" style="pointer-events: none;">复制日志</text>
          </div>
          <div class="error-btn-wrap" @click.stop="closeErrorPopup" @tap.stop="closeErrorPopup">
            <text class="error-btn" style="pointer-events: none;">确定</text>
          </div>
        </div>
      </div>
    </div>

    <div class="page-picker-mask" v-if="!embedded && showPagePicker" @click="togglePagePicker">
      <div class="page-picker-content" @click.stop="eatEvent">
        <text class="page-picker-title">选择分P</text>
        <scroller class="page-picker-scroller" show-scrollbar="true">
          <div
            v-for="(page, idx) in videoPages"
            :key="idx"
            :class="['page-picker-item', idx === currentPageIndex ? 'page-picker-item-on' : '']"
            @click="switchToPage(idx)"
          >
            <text class="page-picker-item-text">P{{ page.page || (idx + 1) }}: {{ page.title || '未命名' }}</text>
          </div>
        </scroller>
        <div class="page-picker-close" @click="togglePagePicker">
          <text class="page-picker-close-text">关闭</text>
        </div>
      </div>
    </div>

    <!-- ★ 双指缩放/漫游手势层（独立页）：changedTouches 挂 event 本体（e.touches 常
         undefined）；手势后 600ms 内的补发 click 被 onScreenTap 守卫吞掉不切控制栏 -->
    <div class="tap-area" v-if="!embedded && !showEndScreen && !errorPopup && !showPagePicker"
         @touchstart="onPlayerTouchStart" @touchmove="onPlayerTouchMove"
         @touchend="onPlayerTouchEnd" @touchcancel="onPlayerTouchCancel" @click="onScreenTap"></div>

    <div class="top-bar" v-if="!embedded && showControls && !showEndScreen && !errorPopup">
      <div class="top-left" v-if="!embedded" @click="goBack">
        <div class="icon-wrapper">
          <image class="back-icon" :src="backIcon" resize="contain" />
        </div>
      </div>
      <div class="vd-brand-dot"></div>
      <text class="video-title" v-if="videoTitle">{{ videoTitle }}</text>
      <div class="top-right">
        <div class="jump-buttons">
          <div class="jump-btn" @click="jump(-600)"><text class="jump-text">-10m</text></div>
          <div class="jump-btn" @click="jump(-60)"><text class="jump-text">-1m</text></div>
          <div class="jump-btn" @click="jump(-10)"><text class="jump-text">-10s</text></div>
          <div class="jump-btn" @click="jump(10)"><text class="jump-text">+10s</text></div>
          <div class="jump-btn" @click="jump(60)"><text class="jump-text">+1m</text></div>
          <div class="jump-btn" @click="jump(600)"><text class="jump-text">+10m</text></div>
        </div>
        <div class="action-btn" v-if="videoPages.length > 1" @click="togglePagePicker">
          <text class="action-text" :style="{ color: showPagePicker ? '#9DF2DA' : '#E6EEFC' }">P{{ currentPageIndex + 1 }}</text>
        </div>
        <div class="action-btn" v-if="hasDanmaku" @click="toggleDanmaku">
          <text class="action-text" :style="{ color: danmakuOn ? '#9DF2DA' : '#E6EEFC' }">弹幕</text>
        </div>
        <div class="action-btn" @click="toggleLoop">
          <text class="action-text" :style="{ color: isLooping ? '#9DF2DA' : '#E6EEFC' }">循环</text>
        </div>
        <div class="action-btn" @click="toggleNightMode">
          <text class="action-text" :style="{ color: isDarkMode ? '#9DF2DA' : '#E6EEFC' }">夜间</text>
        </div>
        <div class="action-btn" @click="toggleRotation">
          <text class="action-text" :style="{ color: rotationEnabled ? '#9DF2DA' : '#E6EEFC' }">旋转</text>
        </div>
        <div class="action-btn" @click="cyclePlaybackRate">
          <text class="action-text" :style="{ color: '#E6EEFC' }">{{ playbackRateLabel }}</text>
        </div>
      </div>
    </div>

    <div class="danmaku-badge" v-if="!embedded && !showControls && !showEndScreen && !errorPopup && danmakuOn && hasDanmaku">
      <text class="danmaku-badge-txt">弹 {{ danmakuCount }}</text>
    </div>

    <div class="bottom-bar" v-if="!embedded && showControls && !showEndScreen && !errorPopup">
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
import { isCvi } from '@/res/version.js';
import { BILI_API_URL, lmRequest, lmStreamToLegacy, lmV2Has, probeLmV2, wrapSugarFetch } from '@/res/base.js';

// ★ 视频双指缩放（自 LoliAPP v2.0.31 混合版移植：dst=∩屏幕跟手长大+越屏部分裁源）：
//   全部状态走非响应式 _vz*——视频面在 native KMS 层，缩放经 player.setRect/setCrop
//   直达，页面上没有任何依赖缩放值的节点，零响应式写=零重渲染
const VZ_SCALE_MAX = 4;
const VZ_SCALE_MIN = 1;
const VZ_SNAP_SCALE = 1.05;  // 松手低于此值回弹 1x（与相册一致）
const VZ_APPLY_MS = 33;      // setRect+setCrop 节流：~30fps 前导+尾随冲刷（跟手；输出死区挡住无变化下发）

export default {
  // ★ 支持被 bilis 收藏页详情弹窗内嵌（tools_video 路由独立用法不带 props，行为不变）
  props: {
    loadOptions: { type: Object, default: null },  // { path, title, autoNext? } 优先于 $page.loadOptions/$route.query
    embedded: { type: [Boolean, String], default: false },  // 内嵌模式：铺满父容器、不 closeSelfPage/goBack
    // ★ 宿主页面（bilis 详情弹窗）传入的 native 视频面屏幕矩形 { top, left, width, height }（逻辑横屏坐标）
    inlineRect: { type: Object, default: null },
    // ★ X7 平台限制：弹窗/scroller 内嵌的 hole 无法穿透页面根渲染层，native KMS 视频面只通过
    //    “页面根持有的 hole”暴露。因此内嵌时由宿主页面根自持 hole，本组件不再渲染自己的 hole；
    //    独立 tools_video 全屏页保持默认渲染自己的 hole，行为不变。
    renderHole: { type: Boolean, default: true }
  },
  watch: {
    // ★ 内嵌模式换源（连播 auto_next）：新 loadOptions 到达后重新初始化播放器
    loadOptions(newVal, oldVal) {
      if (!this.embedded) return;
      if (!newVal || newVal === oldVal) return;
      this.reloadFromLoadOptions();
    },
    // ★ 内嵌模式宿主矩形变化（半屏↔全屏切换 / 左栏宽度复测）：重算基础矩形并即时挪面。
    //   1.21.26 及此前全屏切换根本不重算——native 面板停留在半屏基础矩形（宿主只放大了
    //   web 层 hole，KMS 面不跟 CSS 走），缩放锚点也停在旧矩形。这里用与捏合同一条
    //   setRect 通道（2.0.28 起真机验证过的 overlay 类型化接口）把新基础矩形下发；
    //   未初始化/旧 .so 时 vzApplyRect 自行 no-op，行为同旧版。
    //   字段比对门控：宿主 computed 每次重算都换新对象，数值未变时（如依赖链重评估）
    //   绝不能误触发缩放归零。
    inlineRect: {
      handler(newVal, oldVal) {
        if (!this.embedded) return;
        var a = newVal || {}, b = oldVal || {};
        if (Number(a.top) === Number(b.top) && Number(a.left) === Number(b.left) &&
            Number(a.width) === Number(b.width) && Number(a.height) === Number(b.height) &&
            Number(a.physicalScale) === Number(b.physicalScale)) return;
        this.getScreenSize();   // videoTop/Left/W/H + nativeVideo*（锚点）随新矩形刷新
        this.vzResetZoom(true); // 基础矩形变了：缩放态归零（同换源语义），在播时经 setRect 挪面
      }
    }
  },
  data() {
    return {
      player: null, isPlaying: false, currentTime: 0, totalDuration: 1,
      loading: true, showControls: true, isDarkMode: false, isLooping: false,
      isDragging: false, isSeeking: false, dragTime: 0,
      videoPath: '', playVideoPath: '', videoTitle: '',
      updateTimer: null, hideTimer: null, seekResetTimer: null,
      lastCheckTime: -1, stallCount: 0,
      lastSeekAt: 0, lastSeekTarget: 0, seekResumeTimer: null,
      playIconPlay: require('./src/res/video/bf.png'),
      playIconPause: require('./src/res/video/play.png'),
      backIcon: require('./src/res/video/back.png'),
      $page: {},
      screenWidth: 936, screenHeight: 280,
      screenRotation: 0, screenXOffset: 0, screenYOffset: 0,
      videoTop: 50, videoLeft: 0, videoWidth: 936, videoHeight: 180,
      nativeVideoX: 0, nativeVideoY: 0, nativeVideoWidth: 936, nativeVideoHeight: 280,
      nativePhysicalScale: 1,   // 样式→物理坐标比例（966 设备视口 936≠物理 966 时 >1），由宿主 inlineRect.physicalScale 提供
      topBarPadding: 20, bottomBarPadding: 20,
      isP5Mode: false, useSystemVideoPlayer: false,
      systemPlayerLaunched: false, systemPlayerHiddenOnce: false,
      isBiliMode: false,
      autoNext: '',            // 连续播放模式：'' | 'seq' | 'random'
      danmakuOn: true, danmakuList: [], activeDanmakus: [],
      danmakuTimer: null, danmakuNextIdx: 0, danmakuIdCounter: 0,
      danmakuTrackCount: 6, danmakuTracks: [],
      danmakuSpeed: 1.8, danmakuFontSize: 16, danmakuCharWidth: 12,
      danmakuTrackHeight: 22, danmakuTopMargin: 6,
      danmakuAreaWidth: 936, danmakuAreaHeight: 120, danmakuGap: 40,
      relatedVideos: [], showEndScreen: false, videoEnded: false,
      seekDebounceTimer: null,
      seekInFlight: false,
      positionZeroCount: 0,
      errorPopup: false,
      errorPopupText: '',
      rotationEnabled: false,
      playbackRates: [1.0, 1.5, 2.0, 3.0, 5.0, 0.5],
      playbackRateIndex: 0,
      videoValidationGeneration: 0,
      playerPageDestroyed: false,

      // ★ 新增：播放启动检测相关
      loadingTimeoutTimer: null,    // 加载超时定时器
      initPlayerTimer: null,        // ★ initVideoPlayer 延迟定时器句柄（必须可取消：组件在半初始化窗口内被卸载时，
                                    //   若让它在 destroy 后继续触发，Video.play() 会变成无属主孤儿原生会话）
      playStartTime: 0,             // play() 调用时间戳
      hasReceivedFrame: false,      // 是否收到过有效播放数据
      errorCheckCount: 0,           // 启动阶段错误检查计数

      // ★ 新增：分P视频支持
      videoPages: [],               // 分P列表 [{cid, page, title, url}, ...]
      currentPageIndex: 0,          // 当前分P索引
      showPagePicker: false,        // 是否显示分P选择器
      // ★ 分P切换辅助
      pageSwitching: false,         // 分P地址获取中
      ctxBvid: '',                  // 所属视频 bvid（拉取分P地址用）
      danmakuCid: 0,                // 当前弹幕所属 cid（用于判断切P后是否重拉弹幕）
      ctxRetryUsed: false,          // 播放器 context 未就绪时的一次性重试标记
      danmakuFetchBvid: '',         // 弹幕兜底拉取去重标记
      danmakuFirstSpawnLogged: false, // 首条弹幕生成日志（诊断用，只打一次）
    };
  },

  computed: {
    // ★ 内嵌模式：宿主 bilis 在页面根层用 shell（zIndex 11000）把本组件整体抬到 root hole(10000)/弹窗遮罩(9999)之上；
    //    本组件 .page 铺满 shell（absolute 四角对齐），顶/底控制栏在 .page 内层叠（zIndex 10），因此可见。
    //    独立全屏页（非内嵌）返回空对象，完全沿用原 CSS，行为不变。
    playerPageStyle() {
      if (!this.embedded) return {};
      return {
        position: 'absolute',
        top: '0px', left: '0px', right: '0px', bottom: '0px',
        backgroundColor: 'transparent'
      };
    },
    currentDisplayTime() { return (this.isDragging || this.isSeeking) ? this.dragTime : this.currentTime; },
    danmakuCount() { return this.danmakuList.length; },
    hasDanmaku() { return this.danmakuList.length > 0; },
    playbackRateLabel() {
      return this.playbackRates[this.playbackRateIndex].toFixed(1) + 'x';
    },
    relatedCols() {
      var cols = [];
      for (var i = 0; i < this.relatedVideos.length; i += 2) {
        var col = [this.relatedVideos[i]];
        if (i + 1 < this.relatedVideos.length) col.push(this.relatedVideos[i + 1]);
        cols.push(col);
      }
      return cols;
    }
  },

  mounted() {
    if (isCvi && !this.embedded) {
      var opt = (this.$page && this.$page.loadOptions) ? this.$page.loadOptions : {};
      var path = opt.path || '';
      var title = opt.title || '';
      var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
      if (falcon && typeof falcon.navTo === 'function') {
        try {
          falcon.navTo('tools_fmpeg', { path: path, title: title });
          if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
        } catch (e) {}
      }
      return;
    }

    this.videoPath = this.getVideoPath();
    this.playVideoPath = this.videoPath;
    this.videoTitle = this.getVideoTitle();
    this._vzScale = 1; this._vzTx = 0; this._vzTy = 0; this._vzTouches = {};  // 手势态（非响应式）
    this._vzFrameW = 0; this._vzFrameH = 0;                                   // 整帧尺寸（懒取）
    this.loadAdaptationSetting();
    this.loadPlayerContext();
    this.applyRuntimePlayerOptions();
    this.validateLocalVideoAndStart();
  },

  beforeDestroy() {
    this.playerPageDestroyed = true;
    // ★ Vue2 内部销毁标志：任何残留在事件队列里的定时器回调（300/50/80ms 窗口）
    //   触发时都会先看到此标志，不会再碰原生单例 Video
    this._isDestroyed = true;
    this.videoValidationGeneration++;
    // v1.21.78 引擎 owns 的 B 站合集后台听在播时，stop/release 都要让路——
    //   release 会拆掉整个原生单例 Video（含音频），退出页面即哑巴。
    var engineBg = this.engineBiliBgActive();
    this.cleanup(engineBg);
    try { console.warn('[bili-video] player destroy, release native surface'); } catch (e) {}
    // ★ 修复 bili 关闭黑屏：原生 stop() 只释放 GStreamer pipeline，不清理 native 视频面；
    //   release() 才会清理视频面/代理/媒体键，避免 root hole 消失后 native 面残留黑屏
    if (!engineBg && this.player && this.player.release) {
      try { this.player.release(); } catch(e) {}
    }
    this.player = null;
  },

  methods: {
    eatEvent() {},

    toBool(val) {
      if (val === true) return true;
      if (val === false) return false;
      if (typeof val === 'number') return val === 1;
      if (typeof val !== 'string') return false;
      var v = val.trim().toLowerCase();
      return v === '1' || v === 'true' || v === 'yes' || v === 'on';
    },

    applyRuntimePlayerOptions() {
      var opt = null;
      if (this.loadOptions) opt = this.loadOptions;
      else if (this.$page && this.$page.loadOptions) opt = this.$page.loadOptions;
      else if (this.$route && this.$route.query) opt = this.$route.query;
      if (!opt) return;
      var forceInternal = this.toBool(opt.internal || opt.forceInternal || opt.force_internal);
      var forceSystem = this.toBool(opt.system || opt.useSystem || opt.useSystemPlayer || opt.forceSystem || opt.force_system);
      if (forceInternal) this.useSystemVideoPlayer = false;
      else if (forceSystem) this.useSystemVideoPlayer = true;
      if (opt.autoNext === 'seq' || opt.autoNext === 'random') this.autoNext = opt.autoNext;
      else this.autoNext = '';
      // ★ 内嵌模式强制走内部播放器（系统播放器会离开本容器，不可用）
      if (this.embedded) this.useSystemVideoPlayer = false;
    },

    // ★ 内嵌模式换源：清理旧播放器后按新 loadOptions 重新初始化
    reloadFromLoadOptions() {
      this.playerPageDestroyed = false;
      this.videoValidationGeneration++;
      this.cleanup();
      this.loading = true;
      this.isPlaying = false;
      this.currentTime = 0;
      this.totalDuration = 1;
      this.showEndScreen = false;
      this.videoEnded = false;
      this.showControls = true;
      this.errorPopup = false;
      this.errorPopupText = '';
      this.showPagePicker = false;
      this.pageSwitching = false;
      this.videoPages = [];
      this.currentPageIndex = 0;
      this.ctxBvid = '';
      this.danmakuCid = 0;
      this.ctxRetryUsed = false;
      this.danmakuFetchBvid = '';
      this.positionZeroCount = 0;
      this.lastCheckTime = -1;
      this.stallCount = 0;
      this.hasReceivedFrame = false;
      this.errorCheckCount = 0;
      this.autoNext = '';
      this.videoPath = this.getVideoPath();
      this.playVideoPath = this.videoPath;
      this.videoTitle = this.getVideoTitle();
      this.isBiliMode = false;
      this.relatedVideos = [];
      this.danmakuList = [];
      this.resetDanmakuState();
      this.applyRuntimePlayerOptions();
      this.loadPlayerContext();
      this.validateLocalVideoAndStart();
    },

    loadAdaptationSetting() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          var Dbase = M.Datas || M.Dbase;
          if (Dbase && typeof Dbase.read === 'function') {
            var configs = Dbase.read('sys_adaptation_configs');
            if (configs && typeof configs === 'object') {
              this.useSystemVideoPlayer = !!configs.useSystemVideoPlayer;
            }
          }
        }
      } catch(e) {}
    },

    loadPlayerContext() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (!M) return;
        var Dbase = M.Datas || M.Dbase;
        if (!Dbase || typeof Dbase.read !== 'function') return;
        var ctx = Dbase.read('bili_player_context');
        if (!ctx || typeof ctx !== 'object') {
          // ★ 宿主写入与内嵌组件挂载可能存在时序差：context 未就绪时延迟重试一次
          if (!this.ctxRetryUsed) {
            this.ctxRetryUsed = true;
            var selfCtx = this;
            setTimeout(function () { selfCtx.loadPlayerContext(); }, 300);
          } else {
            this.ctxRetryUsed = false;
            this.isBiliMode = false;
            try { console.warn('[bili-dm] context missing after retry'); } catch (e) {}
          }
          return;
        }
        try { Dbase.write('bili_player_context', null); } catch(e) {}
        this.ctxRetryUsed = false;
        this.isBiliMode = true;
        this.ctxBvid = ctx.bvid || '';
        if (Array.isArray(ctx.danmakus) && ctx.danmakus.length > 0) {
          var sorted = [];
          for (var i = 0; i < ctx.danmakus.length; i++) {
            var dm = ctx.danmakus[i];
            if (dm && dm.text) {
              var txt = String(dm.text); if (txt.length > 40) txt = txt.substring(0, 40);
              sorted.push({ text: txt, time: parseFloat(dm.time) || 0, color: dm.color || '#F7FAFF', mode: parseInt(dm.mode) || 1 });
            }
          }
          sorted.sort(function(a, b) { return a.time - b.time; });
          this.danmakuList = sorted;
        }
        if (Array.isArray(ctx.related) && ctx.related.length > 0) this.relatedVideos = ctx.related;

        // ★ 新增：读取分P视频列表
        if (Array.isArray(ctx.pages) && ctx.pages.length > 1) {
          this.videoPages = ctx.pages;
          this.currentPageIndex = parseInt(ctx.currentPageIndex) || 0;
          if (this.currentPageIndex < 0 || this.currentPageIndex >= this.videoPages.length) {
            this.currentPageIndex = 0;
          }
        }
        // 指定分P开播：从该P开播（url 由 bilis 端随 context 带入），并拉取该P弹幕
        if (this.videoPages.length > 0) {
          var cp = this.currentPageIndex;
          var curPg = this.videoPages[cp] || this.videoPages[0];
          this.danmakuCid = parseInt(curPg.cid) || 0;
          if (cp > 0 && curPg && curPg.url) {
            this.videoPath = curPg.url;
            this.playVideoPath = curPg.url;
            this.fetchPageDanmaku(this.danmakuCid);
          }
        }
        // ★ 弹幕兜底：context 未带弹幕时按 bvid 自行拉取，避免宿主偶发为空导致全程无弹幕
        if (this.danmakuList.length === 0 && this.ctxBvid) {
          try { console.warn('[bili-dm] context danmaku empty, fallback fetch bvid=' + this.ctxBvid); } catch (e) {}
          this.fetchContextDanmaku(this.ctxBvid);
        } else {
          try { console.warn('[bili-dm] context danmaku loaded, count=' + this.danmakuList.length); } catch (e) {}
        }
      } catch(e) {}
    },

    // ★ 按 bvid 从后端拉取弹幕（context 弹幕为空时的兜底）
    fetchContextDanmaku(bvid) {
      var self = this;
      if (!bvid || this.danmakuFetchBvid === bvid) return;
      this.danmakuFetchBvid = bvid;
      var M = this.getBridgeModule();
      var Fetch = (M && M.Fetch && typeof M.Fetch.fetch === 'function') ? M.Fetch : null;
      if (!Fetch) return;
      Fetch = wrapSugarFetch(Fetch, function (gate) { try { self.memberGateHit(gate); } catch (e) {} });
      Fetch.fetch(this.getBiliApiBase() + '/bili/video/danmaku/' + bvid, { method: 'GET', timeout: 8 })
        .then(function (res) {
          var text = '';
          try { text = self.bridgeFetchText(res); } catch (e) {}
          var list = [];
          try {
            var d = JSON.parse(text);
            if (d && d.code === 1 && d.data && Array.isArray(d.data.danmakus)) list = d.data.danmakus;
          } catch (e) {}
          if (self.danmakuList.length > 0) return;
          var sorted = [];
          for (var i = 0; i < list.length; i++) {
            var dm = list[i];
            if (dm && dm.text) {
              var txt = String(dm.text); if (txt.length > 40) txt = txt.substring(0, 40);
              sorted.push({ text: txt, time: parseFloat(dm.time) || 0, color: dm.color || '#F7FAFF', mode: parseInt(dm.mode) || 1 });
            }
          }
          sorted.sort(function (a, b) { return a.time - b.time; });
          self.danmakuList = sorted;
          self.resetDanmakuState();
          if (self.hasDanmaku) self.startDanmakuEngine();
          try { console.warn('[bili-dm] fallback fetched, count=' + sorted.length); } catch (e) {}
        }).catch(function () {
          try { console.warn('[bili-dm] fallback fetch failed'); } catch (e) {}
        });
    },

    isLocalVideoPath(path) {
      if (!path || typeof path !== 'string') return true;
      var p = path.trim(); if (!p) return true;
      var m = p.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/); if (!m) return true;
      var scheme = (m[1] || '').toLowerCase();
      if (scheme === 'file') return true;
      if (scheme === 'http' || scheme === 'https' || scheme === 'rtsp' || scheme === 'rtmp' || scheme === 'mms') return false;
      return true;
    },

    startSelectedVideoPlayer() {
      this.preparePlaybackPath();
      if (this.useSystemVideoPlayer) {
        this.loading = false;
        this.showControls = false;
        var self = this;
        setTimeout(function() { self.openSystemVideoPlayer(); }, 50);
        return;
      }
      this.getScreenSize();
      this.scheduleInitVideoPlayer(300);
    },

    // ★ 统一调度 initVideoPlayer：句柄留存 + 触发时销毁守卫。
    //   重复调用会先清掉上一个未触发的定时器（换源/重载不会产生两个原生 play()）。
    scheduleInitVideoPlayer(delayMs) {
      var self = this;
      if (this.initPlayerTimer) { clearTimeout(this.initPlayerTimer); this.initPlayerTimer = null; }
      this.initPlayerTimer = setTimeout(function() {
        self.initPlayerTimer = null;
        // ★ 双重销毁守卫：组件标志位 + 组件实例已销毁（宿主弹窗卸载本组件后，
        //   残留定时器仍会触发，绝不能在此时创建原生会话）
        if (self.playerPageDestroyed || self._isDestroyed) return;
        self.initVideoPlayer();
      }, delayMs);
    },

    validateLocalVideoAndStart() {
      var generation = ++this.videoValidationGeneration;
      var expectedPath = this.videoPath;
      if (!this.isLocalVideoPath(expectedPath)) {
        this.startSelectedVideoPlayer();
        return;
      }
      var path = String(expectedPath || '').replace(/^file:\/\//i, '');
      var shell = null;
      try {
        if (typeof bridge !== 'undefined' && bridge.Shell) shell = bridge.Shell;
        else { var bm = require('bridge'); if (bm && bm.Shell) shell = bm.Shell; }
      } catch (e) {}
      if (!shell || typeof shell.getFileSizeAsync !== 'function') {
        this.startSelectedVideoPlayer();
        return;
      }
      var self = this;
      Promise.resolve(shell.getFileSizeAsync(path)).then(function(sizeValue) {
        if (self.playerPageDestroyed || generation !== self.videoValidationGeneration || self.videoPath !== expectedPath) return;
        var size = Number(sizeValue);
        if (size > 0) {
          self.startSelectedVideoPlayer();
          return;
        }
        self.loading = false;
        self.errorPopupText = (size === 0 ? '视频文件为空，可能下载失败或尚未完成。' : '视频文件不存在。') +
          '\n\n文件路径: ' + expectedPath + '\n\n请返回本地视频列表删除后重新下载。';
        self.errorPopup = true;
        self.emitControlState();
      }).catch(function() {
        if (self.playerPageDestroyed || generation !== self.videoValidationGeneration || self.videoPath !== expectedPath) return;
        self.startSelectedVideoPlayer();
      });
    },

    closeSelfPage() {
      // ★ 内嵌模式：不关页面（由 bilis 详情弹窗负责关闭/换源）
      if (this.embedded) return;
      if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
      else if (this.$router && typeof this.$router.back === 'function') this.$router.back();
    },

    openSystemVideoPlayer() {
      if (this.isLocalVideoPath(this.videoPath)) {
        try {
          var shell = null;
          if (typeof bridge !== 'undefined' && bridge.Shell) shell = bridge.Shell;
          else { try { var bm = require('bridge'); if (bm && bm.Shell) shell = bm.Shell; } catch(e) {} }
          if (shell && typeof shell.openSystemVideo === 'function') {
            var ok = false; var detail = ''; var targetUrl = '';
            try {
              var r = shell.openSystemVideo(this.videoPath, this.videoTitle || '');
              if (r && typeof r === 'object' && typeof r.ok !== 'undefined') ok = !!r.ok; else ok = !!r;
              if (r && typeof r === 'object') { if (r.url) detail += 'URL: ' + String(r.url) + '\n'; if (r.error) detail += 'ERROR: ' + String(r.error) + '\n'; if (r.url) targetUrl = String(r.url); }
              else if (typeof r !== 'undefined') detail = String(r);
            } catch(e2) { ok = false; }
            if (ok) {
              var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
              if (!falcon || typeof falcon.navTo !== 'function') { this.errorPopupText = '无法打开官方播放器：falcon.navTo 不可用'; this.errorPopup = true; this.emitControlState(); }
              else {
                this.systemPlayerLaunched = true;
                try { falcon.navTo('falcon://8001661999525016/index', { url: targetUrl || this.videoPath, title: this.videoTitle || '' }); var self = this; setTimeout(function () { self.closeSelfPage(); }, 200); return; }
                catch(e3) { this.errorPopupText = '打开官方播放器异常：' + String(e3 && e3.message ? e3.message : e3); this.errorPopup = true; this.emitControlState(); }
              }
            }
            if (!ok) { this.errorPopupText = (detail && detail.trim && detail.trim()) ? detail : '启动系统播放器失败'; if (this.errorPopupText.length > 10000) this.errorPopupText = this.errorPopupText.substring(0, 10000); this.errorPopup = true; this.emitControlState(); }
          }
        } catch(e) {}
        this.useSystemVideoPlayer = false; this.showControls = true; this.loading = true;
        this.getScreenSize(); var self = this;
        self.scheduleInitVideoPlayer(50); return;
      }
      var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
      if (!falcon || typeof falcon.navTo !== 'function') { this.closeSelfPage(); return; }
      this.systemPlayerLaunched = true;
      try { falcon.navTo('falcon://8001661999525016/index', { url: this.playVideoPath || this.videoPath, title: this.videoTitle || '' }); this.closeSelfPage(); } catch(e) { this.closeSelfPage(); }
    },

    closeErrorPopup() {
      this.errorPopup = false;
      this.errorPopupText = '';
      // ★ 内嵌模式必须广播：宿主控制栏/弹幕层按 errorPopup 让路（showPlayError 同理），
      //   不发这帧宿主会一直藏着控制栏
      this.emitControlState();
      // ★ 关闭错误弹窗后返回上一页（内嵌模式 no-op，详情弹窗自带关闭）
      this.goBack();
    },

    copyErrorLog() {
      try {
        var M = this.getBridgeModule();
        if (!M) return;
        var Dbase = M.Datas || M.Dbase;
        if (Dbase && typeof Dbase.read === 'function' && typeof Dbase.write === 'function') {
          var text = String(this.errorPopupText || '');
          if (!text) return;
          var arr = Dbase.read('tools_clipboard_history');
          if (!Array.isArray(arr)) arr = [];
          var idx = arr.indexOf(text);
          if (idx >= 0) arr.splice(idx, 1);
          arr.unshift(text);
          if (arr.length > 50) arr = arr.slice(0, 50);
          Dbase.write('tools_clipboard_history', arr);
          
          var modal = null;
          try { modal = weex.requireModule('modal'); } catch(e) {}
          if (modal && modal.toast) {
            modal.toast({ message: '日志已复制到剪贴板历史', duration: 2 });
          }
        }
      } catch(e) {}
    },

    getScreenSize() {
      try {
        var shell = null;
        if (typeof bridge !== 'undefined' && bridge.Shell) shell = bridge.Shell;
        else { try { var bm = require('bridge'); if (bm && bm.Shell) shell = bm.Shell; } catch(e) {} }
        if (shell && shell.getScreenSize) {
          var size = shell.getScreenSize();
          if (size && size.width && size.height) {
            var w = Number(size.width) || 0; var h = Number(size.height) || 0;
            this.screenWidth = Math.max(w, h); this.screenHeight = Math.min(w, h);
            var rotation = Number(size.rotation);
            this.screenRotation = (rotation === 90 || rotation === 180 || rotation === 270) ? rotation : 0;
            var xo = Number(size.xoffset);
            var yo = Number(size.yoffset);
            this.screenXOffset = (isFinite(xo) && xo >= 0 && xo < 10000) ? Math.floor(xo) : 0;
            this.screenYOffset = (isFinite(yo) && yo >= 0 && yo < 10000) ? Math.floor(yo) : 0;
          }
        }
      } catch(e) {}
      this.calculateLayout();
    },

    calculateLayout() {
      // ★ 内嵌模式：native 视频面 = 宿主 root hole 的屏幕矩形（详情弹窗左半屏），由 bilis 传入 inlineRect
      //    保证视频面与 root hole 严格对齐（避免各自按 44% 推算产生错位）。
      if (this.embedded) {
        var ew = Number(this.screenWidth) || 0;
        var eh = Number(this.screenHeight) || 0;
        if (!ew) ew = 936; if (!eh) eh = 280;
        var r = this.inlineRect || {};
        var rTop = Number(r.top), rLeft = Number(r.left), rW = Number(r.width), rH = Number(r.height);
        var rScale = Number(r.physicalScale);
        this.nativePhysicalScale = (isFinite(rScale) && rScale >= 0.5 && rScale <= 4) ? rScale : 1;
        this.videoTop = (isFinite(rTop) && rTop >= 0) ? Math.floor(rTop) : 0;
        this.videoLeft = (isFinite(rLeft) && rLeft >= 0) ? Math.floor(rLeft) : 0;
        this.videoWidth = (isFinite(rW) && rW > 0) ? Math.floor(rW) : Math.max(1, Math.floor(ew - 280));
        this.videoHeight = (isFinite(rH) && rH > 0) ? Math.floor(rH) : eh;
        this.topBarPadding = Math.floor(this.videoWidth * 0.02);
        this.bottomBarPadding = this.topBarPadding;
        this.danmakuAreaWidth = this.videoWidth;
        this.danmakuAreaHeight = Math.floor(this.videoHeight * 0.45);
        this.danmakuTrackCount = Math.max(Math.floor((this.danmakuAreaHeight - this.danmakuTopMargin) / this.danmakuTrackHeight), 3);
        // 内嵌必须经过旋转/偏移映射，否则视频面画到错误的物理位置（如屏幕角落）
        this.calculateNativeVideoRect();
        return;
      }
      if (this.isP5Mode) { this.videoTop = 0; this.videoLeft = 20; this.videoWidth = 800; this.videoHeight = 248; }
      else {
        var is960 = (Math.abs(this.screenWidth - 960) < 10 && Math.abs(this.screenHeight - 266) < 10);
        if (is960) { this.videoTop = 108; this.videoLeft = 244; this.videoHeight = 266; this.videoWidth = 472; }
        else { this.videoTop = 0; this.videoLeft = 0; this.videoWidth = this.screenWidth; this.videoHeight = this.screenHeight; }
      }
      this.topBarPadding = Math.floor(this.videoWidth * 0.02);
      this.bottomBarPadding = this.topBarPadding;
      this.danmakuAreaWidth = this.videoWidth;
      this.danmakuAreaHeight = Math.floor(this.videoHeight * 0.45);
      this.danmakuTrackCount = Math.max(Math.floor((this.danmakuAreaHeight - this.danmakuTopMargin) / this.danmakuTrackHeight), 3);
      // ★ 独立全屏页：native 坐标与 videoTop/videoLeft/videoHeight/videoWidth 保持一致（行为不变）
      this.nativeVideoX = this.videoTop;
      this.nativeVideoY = this.videoLeft;
      this.nativeVideoWidth = this.videoHeight;
      this.nativeVideoHeight = this.videoWidth;
    },

    // ★ 内嵌模式：逻辑横屏坐标 → native 视频面物理坐标（含 270° 硬件旋转与 cfg 偏移）。
    //    宿主传入的 videoTop/Left/Width/Height 是样式单位，native 视频面吃物理像素，
    //    先按 nativePhysicalScale（物理宽/视口宽）放大再映射，否则 966/936 设备宽高各按比例小一截。
    calculateNativeVideoRect() {
      var scale = Number(this.nativePhysicalScale);
      if (!isFinite(scale) || scale <= 0) scale = 1;
      var top = Math.round((Number(this.videoTop) || 0) * scale);
      var left = Math.round((Number(this.videoLeft) || 0) * scale);
      var width = Math.max(1, Math.round((Number(this.videoWidth) || 1) * scale));
      var height = Math.max(1, Math.round((Number(this.videoHeight) || 1) * scale));
      var rotation = Number(this.screenRotation) || 0;
      var xoffset = Number(this.screenXOffset) || 0;
      var yoffset = Number(this.screenYOffset) || 0;
      if (rotation === 270) {
        this.nativeVideoX = yoffset + top;
        this.nativeVideoY = xoffset + Math.max(0, this.screenWidth - left - width);
        this.nativeVideoWidth = height;
        this.nativeVideoHeight = width;
      } else if (rotation === 90) {
        this.nativeVideoX = yoffset + Math.max(0, this.screenHeight - top - height);
        this.nativeVideoY = xoffset + left;
        this.nativeVideoWidth = height;
        this.nativeVideoHeight = width;
      } else if (rotation === 180) {
        this.nativeVideoX = xoffset + Math.max(0, this.screenWidth - left - width);
        this.nativeVideoY = yoffset + Math.max(0, this.screenHeight - top - height);
        this.nativeVideoWidth = width;
        this.nativeVideoHeight = height;
      } else {
        this.nativeVideoX = xoffset + left;
        this.nativeVideoY = yoffset + top;
        this.nativeVideoWidth = width;
        this.nativeVideoHeight = height;
      }
    },

    getVideoPath() {
      if (this.loadOptions && this.loadOptions.path) return this.loadOptions.path;
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions.path) return this.$page.loadOptions.path;
      if (this.$route && this.$route.query && this.$route.query.path) return decodeURIComponent(this.$route.query.path);
      return '/userdisk/My/a.mp4';
    },

    getVideoTitle() {
      if (this.loadOptions && this.loadOptions.title) return decodeURIComponent(this.loadOptions.title);
      if (this.$page && this.$page.loadOptions && this.$page.loadOptions.title) return decodeURIComponent(this.$page.loadOptions.title);
      if (this.$route && this.$route.query && this.$route.query.title) return decodeURIComponent(this.$route.query.title);
      var path = this.videoPath || '';
      if (path) { var parts = path.split('/'); var fn = parts[parts.length - 1] || ''; var di = fn.lastIndexOf('.'); if (di > 0) fn = fn.substring(0, di); if (fn) return fn; }
      return '';
    },

    getBridgeModule() {
      if (typeof bridge !== 'undefined') return bridge;
      try { return require('bridge'); } catch (e) {}
      return null;
    },

    isProxyPath(path) {
      if (!path || typeof path !== 'string') return false;
      return path.indexOf('/__video_proxy__/') >= 0 && path.indexOf('127.0.0.1:') >= 0;
    },

    isBiliVideoUrl(path) {
      if (!path || typeof path !== 'string') return false;
      var url = path.toLowerCase();
      return url.indexOf('bilibili.com') >= 0
        || url.indexOf('bilivideo.com') >= 0
        || url.indexOf('akamaized.net') >= 0
        || url.indexOf('mountaintoys.cn') >= 0
        || url.indexOf('hdslb.com') >= 0
        || url.indexOf('os=mcdn') >= 0
        || url.indexOf('bvc=vod') >= 0;
    },

    shouldUseLocalProxy() {
      return !this.isLocalVideoPath(this.videoPath) && !this.isProxyPath(this.videoPath);
    },

    buildLocalProxyPath(path) {
      if (!path || typeof path !== 'string') return path;
      try {
        var M = this.getBridgeModule();
        if (!M || !M.Video || typeof M.Video.getProxyUrl !== 'function') return path;
        var isBiliVideo = this.isBiliVideoUrl(path);
        if (isBiliVideo) {
          return M.Video.getProxyUrl(
            path,
            'https://www.bilibili.com',
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
            'https://www.bilibili.com'
          );
        }
        return M.Video.getProxyUrl(path);
      } catch (e) {}
      return path;
    },

    preparePlaybackPath() {
      this.playVideoPath = this.videoPath;
      if (!this.shouldUseLocalProxy()) return;
      this.playVideoPath = this.buildLocalProxyPath(this.videoPath);
},

    getRotateFlag() {
      if (this.isP5Mode) return false;
      return !this.rotationEnabled;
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
      this.emitControlState();
    },

    restartPlayerWithState(targetMs, shouldResume) {
      var self = this;
      if (this.updateTimer) { clearInterval(this.updateTimer); this.updateTimer = null; }
      if (this.loadingTimeoutTimer) { clearTimeout(this.loadingTimeoutTimer); this.loadingTimeoutTimer = null; }
      if (this.player) {
        try { this.player.stop(); } catch (e) {}
        this.player = null;
      }
      this.loading = true;
      this.showEndScreen = false;
      this.videoEnded = false;
      this.positionZeroCount = 0;
      this.lastCheckTime = -1;
      this.stallCount = 0;
      this.hasReceivedFrame = false;
      this.errorCheckCount = 0;
      if (typeof targetMs === 'number' && targetMs > 0) this.seekDanmakuTo(targetMs);

      // ★ 拆成两个平级定时器（原嵌套：80ms 后 init、再 250ms 后 seek/暂停，总时序保持 80/330ms 不变）；
      //   init 走可取消调度（rotation 连点/快速关闭时不会产生孤儿 play()），seek 段补销毁守卫。
      self.scheduleInitVideoPlayer(80);
      setTimeout(function () {
        if (self.playerPageDestroyed) return;
        if (!self.player) return;
        if (typeof targetMs === 'number' && targetMs > 0) {
          try { self.player.seek(targetMs); } catch (e) {}
          self.currentTime = targetMs;
        }
        if (!shouldResume) {
          try { self.player.pause(); } catch (e) {}
          self.isPlaying = false;
        }
      }, 330);
    },

    toggleRotation() {
      var targetMs = this.currentDisplayTime;
      var shouldResume = this.isPlaying;
      this.rotationEnabled = !this.rotationEnabled;
      this.scheduleHideControls();
      if (!this.player) return;
      this.restartPlayerWithState(targetMs, shouldResume);
    },

    // ★ 内嵌模式：供宿主页面（bilis.vue）轮询/事件同步的控制栏状态快照
    getControlState() {
      return {
        isPlaying: this.isPlaying,
        currentTime: this.currentTime,
        totalDuration: this.totalDuration,
        currentDisplayTime: this.currentDisplayTime,
        isLooping: this.isLooping,
        danmakuOn: this.danmakuOn,
        hasDanmaku: this.hasDanmaku,
        danmakuCount: this.danmakuList.length,
        isDarkMode: this.isDarkMode,
        rotationEnabled: this.rotationEnabled,
        playbackRateLabel: this.playbackRateLabel,
        videoTitle: this.videoTitle,
        videoPages: this.videoPages,
        currentPageIndex: this.currentPageIndex,
        loading: this.loading,
        errorPopup: this.errorPopup,
        errorPopupText: this.errorPopupText,
        showEndScreen: this.showEndScreen,
        videoEnded: this.videoEnded
      };
    },

    // ★ 内嵌模式：向宿主页面广播控制栏状态（供 bilis.vue 刷新控制栏）
    emitControlState() {
      if (!this.embedded) return;
      try { this.$emit('video-state', this.getControlState()); } catch (e) {}
    },

    // ★ 显示播放错误弹窗
    showPlayError(msg) {
      this.loading = false;
      this.isPlaying = false;
      this.errorPopupText = msg || '视频播放失败';
      this.errorPopup = true;
      // 停止所有定时器
      if (this.updateTimer) { clearInterval(this.updateTimer); this.updateTimer = null; }
      if (this.loadingTimeoutTimer) { clearTimeout(this.loadingTimeoutTimer); this.loadingTimeoutTimer = null; }
      // ★ 定时器停了 500ms 广播也就停了——宿主（bilis 内嵌）靠 video-state 才知道 errorPopup，
      //   必须在此主动发一帧，否则报错弹窗被宿主 z12000 控制栏压在下面看不见
      this.emitControlState();
    },

    // ★ 通过 C++ getState 接口检查管线错误
    checkPipelineState() {
      if (!this.player) return null;
      try {
        if (typeof this.player.getState === 'function') {
          return this.player.getState();
        }
      } catch(e) {}
      return null;
    },

    initVideoPlayer() {
      // ★ 销毁守卫：组件已卸载（或宿主弹窗已关闭）时绝不再碰原生单例 Video，
      //   防止孤儿原生会话持有 KMS 视频面（设备重启/卡死根因）
      if (this.playerPageDestroyed || this._isDestroyed) return;
      var vm = null;
      vm = this.getBridgeModule();

      if (!vm || !vm.Video) {
        // ★ 播放器模块不存在
        this.showPlayError('播放器模块未加载，无法播放视频');
        return;
      }

      this.player = vm.Video;
      this._vzFrameW = 0; this._vzFrameH = 0; this._vzLastRectKey = null; this._vzLastCropKey = null;  // 新源整帧未知懒取；死区台账随新管线作废
      this.vzResetZoom(false);  // 新管线按基础矩形 play：缩放态必须归零（换源/旋转重启共用本入口）
      this.playStartTime = Date.now();
      this.hasReceivedFrame = false;
      this.errorCheckCount = 0;
      this._blankRestartCount = 0;   // ★ 息屏连播：新管线归零息屏期静默重启台账
      this._btSwapCount = 0;   // ★ 蓝牙热插拔：连上蓝牙自动切输出的重启台账（限 3 次防枚举抖动死循环）
      // ★ 首帧冻结看门狗台账（1.21.38/1.21.40）：随新管线归零
      this._sfLastPos = -1;
      this._sfFreezeCount = 0;
      this._sfActCount = 0;
var ok;
      // ★ 内嵌模式：nativeVideo* 已经 calculateNativeVideoRect 完成 270° 旋转/偏移映射；
      //    独立全屏页：nativeVideo* 与 videoTop/videoLeft/videoHeight/videoWidth 一致，行为不变
      if (this.isP5Mode)
        ok = this.player.play(this.playVideoPath, this.nativeVideoX, this.nativeVideoY, this.nativeVideoWidth, this.nativeVideoHeight, false);
      else
        ok = this.player.play(this.playVideoPath, this.nativeVideoX, this.nativeVideoY, this.nativeVideoWidth, this.nativeVideoHeight, this.getRotateFlag());
      try { console.warn('[bili-video] play ok=' + !!ok + ' rect=' + this.nativeVideoX + ',' + this.nativeVideoY + ',' + this.nativeVideoWidth + ',' + this.nativeVideoHeight + ' rotate=' + this.getRotateFlag()); } catch (e) {}
if (!ok) {
// ★ play() 直接返回 false，立即弹窗
        this.showPlayError('视频启动失败\n\n文件路径: ' + this.videoPath + '\n\n可能原因:\n• 文件不存在或路径错误\n• 视频格式不支持\n• 系统解码器未就绪');
        return;
      }

      this.isPlaying = true;
      this.loading = true;  // ★ 保持 loading 状态，等确认播放正常后再关闭
      this.applyPlaybackRate();
      this.startUpdateTimer();
      this.scheduleHideControls();
      if (this.hasDanmaku) this.startDanmakuEngine();

      // ★ 启动加载超时检测
      this.startLoadingTimeout();
    },

    // ★ 加载超时检测：网络视频 20 秒，本地视频 10 秒
    startLoadingTimeout() {
      if (this.loadingTimeoutTimer) clearTimeout(this.loadingTimeoutTimer);

      var isNetwork = !this.isLocalVideoPath(this.videoPath);
      var timeoutMs = isNetwork ? 20000 : 10000;

      var self = this;
      this.loadingTimeoutTimer = setTimeout(function() {
        self.loadingTimeoutTimer = null;

        // 如果此时仍在 loading 且从未收到有效帧
        if (self.loading && !self.hasReceivedFrame) {
          // 再查一次管线状态
          var stateInfo = self.checkPipelineState();
var detail = '';
          if (stateInfo && stateInfo.hasError) {
            detail = stateInfo.error || '管线错误';
          }

          var msg = '视频加载超时（' + Math.round(timeoutMs / 1000) + '秒无响应）\n\n文件: ' + self.videoPath;
          if (detail) msg += '\n\n错误信息: ' + detail;
          else msg += '\n\n可能原因:\n• 视频编码格式不支持\n• 文件已损坏\n• 网络连接异常';

          self.showPlayError(msg);
          // 清理管线
          try { self.player.stop(); } catch(e) {}
        }
      }, timeoutMs);
    },

    startUpdateTimer() {
      var self = this;
      if (this.updateTimer) clearInterval(this.updateTimer);
      this.updateTimer = setInterval(function() {
        if (self.isDragging || self.isSeeking || !self.player) return;
        if (self.seekInFlight) return;

        try {
          // ★ 每隔一段时间检查管线错误状态
          self.errorCheckCount++;
          if (self.errorCheckCount % 4 === 0) {  // 每 2 秒检查一次
            var stateInfo = self.checkPipelineState();
            if (stateInfo && stateInfo.hasError) {
              // ★ 息屏连播：息屏中管线报错（如运行中被 VOP DISABLE 打死）不弹错——
              //   屏是黑的弹窗也看不见还断了连播；改静默整管线重启（play 会再判
              //   息屏走纯音频），台账限 3 次防死循环。亮屏时报错走原路弹窗。
              if (typeof self.player.screenBlanked === 'function' && self.player.screenBlanked() && (self._blankRestartCount || 0) < 3) {
                self._blankRestartCount = (self._blankRestartCount || 0) + 1;
                self.restartPlayerWithState(self.currentDisplayTime, true);
                return;
              }
              // ★ 蓝牙热插拔：管线音频设备=蓝牙而当前 sink 已不是（断开把 alsasink
              //   打死）——属预期不弹错（弹了用户也只会看到莫名报错），静默整管线重启
              //   到当前设备并暂停=自动暂停语义，限 3 次防抖动死循环。
              var btPipeDev = null, btSinkDev = null;
              try {
                var btEI = self.player.getInfo();
                if (btEI) { btPipeDev = btEI.audio_device; btSinkDev = btEI.sink_device; }
              } catch (btE) {}
              if (btPipeDev && btPipeDev.indexOf('bluealsa') >= 0
                  && btSinkDev && btSinkDev.indexOf('bluealsa') < 0
                  && (self._btSwapCount || 0) < 3) {
                self._btSwapCount = (self._btSwapCount || 0) + 1;
                self.isPlaying = false;
                self.restartPlayerWithState(self.currentDisplayTime, false);
                self.emitControlState();
                return;
              }
              var errMsg = stateInfo.error || '未知播放错误';
              self.showPlayError('视频播放出错\n\n' + errMsg + '\n\n文件: ' + self.videoPath);
              try { self.player.stop(); } catch(e) {}
              return;
            }
          }

          var info = self.player.getInfo();
          if (!info) return;

          // ★ 息屏连播唤醒恢复：息屏期管线是纯音频面（kmssink 在 VOP DISABLE 下无法
          //   preroll，起管线时 native 自动换 fakesink）；亮屏后整管线重启补回视频面，
          //   保进度保播放态（与旋转重启同款已验证路径）。二次确认防亮屏瞬断误触发。
          if (info.audio_only && typeof self.player.screenBlanked === 'function' && !self.player.screenBlanked()) {
            if (!self._wakeRecoverArmed) {
              self._wakeRecoverArmed = true;
              setTimeout(function () {
                self._wakeRecoverArmed = false;
                if (self.playerPageDestroyed || self._isDestroyed || !self.player) return;
                try {
                  if (self.player.screenBlanked()) return;            // 又息屏了：继续纯音频
                  var cur = self.player.getInfo();
                  if (!cur || !cur.audio_only) return;                 // 已被其它路径换过管线
                } catch (e) { return; }
                self._blankRestartCount = 0;
                self.restartPlayerWithState(self.currentDisplayTime, self.isPlaying);
              }, 400);
            }
          }

          // ★ 蓝牙热插拔：管线的音频设备是 play() 时烘焙的，连上/断开蓝牙当前 sink
          //   会变而管线不变（alsasink 指着旧设备）。连上→保进度保播放态整管线重启
          //   自动切换；断开→自动暂停。播放键恢复走 togglePlay 死设备检测重启。
          //   限 3 次防 bluealsa 枚举抖动死循环，新管线归零。
          if (info.audio_device && info.sink_device && info.audio_device !== info.sink_device) {
            var pipeWasBt = info.audio_device.indexOf('bluealsa') >= 0;
            var sinkIsBt = info.sink_device.indexOf('bluealsa') >= 0;
            if (self.isPlaying && sinkIsBt && !pipeWasBt && (self._btSwapCount || 0) < 3) {
              self._btSwapCount = (self._btSwapCount || 0) + 1;
              self.restartPlayerWithState(self.currentDisplayTime, true);
              return;
            }
            if (self.isPlaying && pipeWasBt && !sinkIsBt) {
              try { self.player.pause(); } catch (eBt1) {}
              self.isPlaying = false;
              self.emitControlState();
              return;
            }
            if (!self.isPlaying && pipeWasBt && !sinkIsBt && (self._btSwapCount || 0) < 3) {
              self._btSwapCount = (self._btSwapCount || 0) + 1;
              self.restartPlayerWithState(self.currentDisplayTime, false);
              return;
            }
          }

          // ★ 收到有效播放数据后，关闭 loading 并取消超时
          if (!self.hasReceivedFrame) {
            // position > 0 或 duration > 0 表示管线已经开始工作
            if ((info.position && info.position > 0) || (info.duration && info.duration > 0)) {
              self.hasReceivedFrame = true;
              self.loading = false;
if (self.loadingTimeoutTimer) {
                clearTimeout(self.loadingTimeoutTimer);
                self.loadingTimeoutTimer = null;
              }
            } else {
              // ★ 仍在等待中，检查管线是否已经出错
              // 如果 play 已经超过 3 秒但 getState 显示 null/error，提前报错
              var elapsed = Date.now() - self.playStartTime;
              if (elapsed > 3000 && self.errorCheckCount % 2 === 0) {
                var earlyState = self.checkPipelineState();
                if (earlyState && earlyState.hasError) {
var earlyErr = earlyState.error || '管线启动失败';
                  self.showPlayError('视频无法播放\n\n' + earlyErr + '\n\n文件: ' + self.videoPath);
                  try { self.player.stop(); } catch(e) {}
                  return;
                }
                // ★ 如果管线状态是 null（已崩溃），也报错
                if (earlyState && earlyState.state === 'null') {
self.showPlayError('视频播放管线已停止\n\n文件: ' + self.videoPath + '\n\n可能原因: 视频格式不支持或文件损坏');
                  try { self.player.stop(); } catch(e) {}
                  return;
                }
              }
              return;  // 还在等 loading，不更新进度条
            }
          }

          // ★ position=0 保护
          if (info.position === 0 && self.currentTime > 5000) {
            self.positionZeroCount++;
            if (self.positionZeroCount < 8) return;
          } else {
            self.positionZeroCount = 0;
          }

          if (typeof info.position === 'number') {
            // ★ 播放结束检测
            if (info.duration > 0 && info.position > 0
                && info.position === self.lastCheckTime) {
              if (info.position >= info.duration - 2000) {
                self.stallCount++;
                if (self.stallCount >= 4) {
                  if (self.isLooping) {
                    self.player.seek(0);
                    self.player.resume();
                    self.currentTime = 0;
                    self.stallCount = 0;
                    self.resetDanmakuState();
                  } else {
                    self.stallCount = 0;
                    // ★ 一次性门（1.21.35）：EOS 后 position 恒冻结，不挡会每 2s 重入 onVideoEnd
                    //   → 内嵌推荐连播会被重复 auto_next 连跳多集；
                    //   videoEnded 在所有新源/重播/seek 路径已复位，天然当门用
                    if (!self.videoEnded) {
                      self.videoEnded = true;
                      self.isPlaying = false;
                      self.onVideoEnd();
                    }
                  }
                }
              }
            } else {
              self.stallCount = 0;
            }

            self.lastCheckTime = info.position;
            self.currentTime = info.position;

            // ★ 首帧冻结看门狗（1.21.38/1.21.40 四档升级）：换源连播后旧管线 stop 的
            //   异步尾帧/EOS 可能把新管线拍停在 preroll——画面定格第一帧、position 恒不涨、
            //   结束检测管不到（离尾部远）、也不报错（管线自认正常，主人实测无报错面板）。
            //   1.21.38 的 resume 推不动这种卡死；主人手动解法=拖进度条（=seek flush 重启
            //   管线，画面闪一下即恢复）⟹ 升级阶梯：resume×2 → seek(0) flush → 整管线重启
            //   （restartPlayerWithState(0,true)，与分P切换/旋转同款已验证路径）。
            //   条件：应播(isPlaying)且已过 loading 且已见帧，position 连续 3 拍(1.5s)钉死在
            //   开头 2s 内（远离末尾，不与结束 stall 检测重叠）。用户暂停(isPlaying=false)/
            //   初始缓冲(hasReceivedFrame=false)不触发；正常播放中网络抖动时 resume/seek 幂等无害。
            if (self.isPlaying && !self.loading && self.hasReceivedFrame) {
              var sfFrozen = (info.position === self._sfLastPos)
                && info.position < 2000
                && (info.duration <= 0 || info.position < info.duration - 2500);
              if (sfFrozen) {
                self._sfFreezeCount++;
                if (self._sfFreezeCount >= 3) {
                  self._sfFreezeCount = 0;
                  var act = self._sfActCount;
                  if (act < 4) self._sfActCount = act + 1;
                  try { console.warn('[bili-video] startup freeze, escalate act=' + (act + 1) + ' pos=' + info.position); } catch (e) {}
                  if (act === 0 || act === 1) {
                    try { self.player.resume(); } catch (e) {}
                  } else if (act === 2) {
                    try { self.player.seek(0); self.player.resume(); self.resetDanmakuState(); } catch (e) {}
                  } else if (act === 3) {
                    self._sfActCount = 4;  // 终档只来一次；重启后 hasReceivedFrame 归零天然退出检测
                    self.restartPlayerWithState(0, true);
                  }
                  // act===4：四档都救不动（源本身有问题）→ 不再折腾，交给加载超时/错误检测
                }
              } else {
                self._sfFreezeCount = 0;
              }
              self._sfLastPos = info.position;
            }
          }
          if (typeof info.duration === 'number' && info.duration > 0) {
            self.totalDuration = info.duration;
          }
        } catch(e) {}
        // ★ 内嵌模式：每 tick 向宿主广播控制栏状态（进度实时刷新）
        if (self.embedded) { try { self.$emit('video-state', self.getControlState()); } catch (e) {} }
      }, 500);
    },

    onVideoEnd() {
      // ★ 连续播放：自然播完后自动退出本页并通知 bilis 跳下一个视频
      if (this.autoNext === 'seq' || this.autoNext === 'random') {
        this.triggerAutoNext();
        return;
      }
      // ★ 内嵌模式（1.21.35）：把结束事件上抛宿主——bilis 推荐连播的触发源。
      //   此前只有队列连播(seq/random)才发 auto_next，普通播放结束事件根本到不了
      //   bilis，推荐连播无从触发（1.21.34 主人报「连播不生效」根因）。
      //   自带结束屏在组件内会被宿主 .ov 遮罩盖住不可见不可点，内嵌下不再展示：
      //   宿主吃掉事件=换源连播，不吃（连播关/无候选）=停在末帧，按 ▶ 即重播
      if (this.embedded) {
        var falconE = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
        if (falconE && typeof falconE.emit === 'function') {
          try { falconE.emit('tools_video', { action: 'auto_next', mode: '', bvid: this.ctxBvid || '', pageIndex: Number(this.currentPageIndex) || 0 }); } catch (e) {}
        }
        this.emitControlState();
        return;
      }
      if (this.isBiliMode && this.relatedVideos.length > 0) { this.showEndScreen = true; this.showControls = false; }
      this.emitControlState();
    },

    // ★ 连续播放：emit auto_next → 清理播放器 → 关闭本页（bilis 端 consumeAutoNext 负责取下一个）
    triggerAutoNext() {
      var mode = this.autoNext;
      this.autoNext = '';  // 防重复触发
      this.videoEnded = true;
      var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
      if (falcon && typeof falcon.emit === 'function') {
        try { falcon.emit('tools_video', { action: 'auto_next', mode: mode, bvid: this.ctxBvid || '', pageIndex: Number(this.currentPageIndex) || 0 }); } catch (e) {}
      }
      this.cleanup();
      var self = this;
      setTimeout(function () { self.closeSelfPage(); }, 30);
    },

    onRelatedClick(rv) {
      if (!rv || !rv.bvid) return; this.showEndScreen = false;
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          var Dbase = M.Datas || M.Dbase;
          if (Dbase && typeof Dbase.write === 'function') {
            Dbase.write('bili_pending_related', { bvid: rv.bvid, title: rv.title || '', author: rv.author || '', cover: rv.cover || '', play: rv.play || 0 });
          }
        }
      } catch(e) {}
      var falcon = this.$falcon || (typeof $falcon !== 'undefined' ? $falcon : null);
      if (falcon && typeof falcon.emit === 'function') {
        falcon.emit('tools_video', { action: 'play_related', bvid: rv.bvid, title: rv.title || '', author: rv.author || '', cover: rv.cover || '', play: rv.play || 0 });
      }
      this.cleanup();
      var self = this;
      setTimeout(function () { self.closeSelfPage(); }, 30);
    },

    replayVideo() {
      this.showEndScreen = false; this.videoEnded = false;
      if (this.player) { this.player.seek(0); this.player.resume(); this.isPlaying = true; this.currentTime = 0; this.resetDanmakuState(); this.scheduleHideControls(); }
    },

    scheduleHideControls() {
      var self = this; if (this.hideTimer) clearTimeout(this.hideTimer);
      this.hideTimer = setTimeout(function() { if (!self.isDragging) self.showControls = false; }, 4000);
    },

    onScreenTap() {
      if (this.showEndScreen) return;
      if (this._vzHasMoved) { this._vzHasMoved = false; return; }  // 手势后的残留 click 不切控制栏
      if (this._vzSuppressUntil && Date.now() < this._vzSuppressUntil) return;
      this.showControls = !this.showControls;
      if (this.showControls) this.scheduleHideControls();
    },

    // ===== 视频双指缩放/漫游手势引擎（自 LoliAPP v2.0.31 移植，真机定案形态） =====
    // 事件读取铁律同 extractKeyboardTouchPoint：列表挂 event 本体、changedTouches 优先
    // （e.touches 常 undefined）、坐标 pageX→screenX→clientX；跨帧触点池 _vzTouches
    // （identifier=内核 TRACKING_ID）。放大态(>1.001)单指漫游+边界钳制（缩放矩形恒罩住
    // 基础视口）；松手 <1.05 回弹 1x；2→1 指无缝 rebase；手势后 600ms 压 onScreenTap。

    vzReadPoint(t) {
      const x = Number(t.pageX !== undefined ? t.pageX : (t.screenX !== undefined ? t.screenX : (t.clientX !== undefined ? t.clientX : t.x)));
      const y = Number(t.pageY !== undefined ? t.pageY : (t.screenY !== undefined ? t.screenY : (t.clientY !== undefined ? t.clientY : t.y)));
      return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
    },

    vzEventList(event, preferChanged) {
      const src = event || {};
      const primary = preferChanged ? 'changedTouches' : 'touches';
      const secondary = preferChanged ? 'touches' : 'changedTouches';
      const sources = [src, src.data, src.detail, src.detail && src.detail.data];
      for (let i = 0; i < sources.length; i++) {
        const s = sources[i];
        if (!s) continue;
        const list = s[primary] || s[secondary];
        if (list && list.length) return list;
      }
      return null;
    },

    vzTouchId(t, i) {
      if (t.identifier != null) return t.identifier;
      if (t.id != null) return t.id;
      return i;
    },

    vzPoolUpdate(event) {
      if (!this._vzTouches) this._vzTouches = {};
      const list = this.vzEventList(event, false) || [];
      for (let i = 0; i < list.length; i++) {
        this._vzTouches[this.vzTouchId(list[i], i)] = this.vzReadPoint(list[i]);
      }
    },

    vzPoolRemove(event) {
      if (!this._vzTouches) this._vzTouches = {};
      const src = event || {};
      const sources = [src, src.data, src.detail, src.detail && src.detail.data];
      let changed = null;
      let touches = null;
      for (let i = 0; i < sources.length; i++) {
        const s = sources[i];
        if (!s) continue;
        if (!changed && s.changedTouches && s.changedTouches.length) changed = s.changedTouches;
        if (!touches && s.touches && s.touches.length) touches = s.touches;
        if (changed && touches) break;
      }
      if (changed) {
        for (let i = 0; i < changed.length; i++) {
          delete this._vzTouches[this.vzTouchId(changed[i], i)];
        }
      } else if (touches) {
        // 只带 touches 的 end = 仍按住的手指：整池替换防僵尸触点
        const pool = {};
        for (let i = 0; i < touches.length; i++) {
          pool[this.vzTouchId(touches[i], i)] = this.vzReadPoint(touches[i]);
        }
        this._vzTouches = pool;
      }
    },

    vzPoolPoints() {
      const pool = this._vzTouches || {};
      return Object.keys(pool).map(k => pool[k]);
    },

    vzDist(a, b) {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      return Math.sqrt(dx * dx + dy * dy);
    },

    // 逻辑横屏矩形 → native 面板矩形。内嵌=★锚定基础矩形仿射外推★：nativeVideo*
    // （play() 实际下发的矩形，真机显示正确）与 videoTop/Left/Width/Height（样式单位）
    // 构成一对锚点，缩放矩形沿同一映射外推——旋转/偏移/样式→物理比例（含两轴物理
    // 比例不等的屏）全部吸收进锚点标定，不再复算第二套公式。1.21.26 教训：复算
    // physPerCss×旋转的旁路映射与基础矩形坐标系不一致（屏边界也按 266 算），首捏
    // 即坐标漂移+裁剪窗口错位；锚点法在 L1=L0 时恒等还原基础矩形，结构上不可能漂移。
    // 独立页照旧直接转置（LoliAPP v2.0.31 真机验证路线）。
    vzLogicalToNative(top, left, width, height) {
      if (this.embedded) {
        const bw = Math.max(1, Number(this.videoWidth) || 1);   // 基础逻辑宽（样式单位）
        const bh = Math.max(1, Number(this.videoHeight) || 1);  // 基础逻辑高
        const bTop = Number(this.videoTop) || 0;
        const bLeft = Number(this.videoLeft) || 0;
        const nx = Number(this.nativeVideoX) || 0;              // 基础 native 矩形（锚点）
        const ny = Number(this.nativeVideoY) || 0;
        const nw = Math.max(1, Number(this.nativeVideoWidth) || 1);
        const nh = Math.max(1, Number(this.nativeVideoHeight) || 1);
        const rotation = Number(this.screenRotation) || 0;
        if (rotation === 270) {
          // 转置+镜面：panel_x∝top（正向）、panel_y∝left+width（反向）、w∝height、h∝width
          const kx = nw / bh, ky = nh / bw;
          return { x: nx + (top - bTop) * kx,
                   y: ny - ((left + width) - (bLeft + bw)) * ky,
                   w: Math.max(1, Math.round(height * kx)),
                   h: Math.max(1, Math.round(width * ky)) };
        }
        if (rotation === 90) {
          // 转置：panel_x∝top+height（反向）、panel_y∝left（正向）
          const kx = nw / bh, ky = nh / bw;
          return { x: nx - ((top + height) - (bTop + bh)) * kx,
                   y: ny + (left - bLeft) * ky,
                   w: Math.max(1, Math.round(height * kx)),
                   h: Math.max(1, Math.round(width * ky)) };
        }
        if (rotation === 180) {
          const kx = nw / bw, ky = nh / bh;
          return { x: nx - ((left + width) - (bLeft + bw)) * kx,
                   y: ny - ((top + height) - (bTop + bh)) * ky,
                   w: Math.max(1, Math.round(width * kx)),
                   h: Math.max(1, Math.round(height * ky)) };
        }
        const kx0 = nw / bw, ky0 = nh / bh;
        return { x: nx + (left - bLeft) * kx0,
                 y: ny + (top - bTop) * ky0,
                 w: Math.max(1, Math.round(width * kx0)),
                 h: Math.max(1, Math.round(height * ky0)) };
      }
      // 独立全屏页：native 面在 480x960 raw portrait 空间，逻辑→物理=转置+x 镜面
      // （同 calculateNativeVideoRect 的 270° 分支；LoliAPP v2.0.29 定案：无镜面则漫游 x 反向）
      return { x: top, y: this.screenWidth - left - width, w: height, h: width };
    },

    // 漫游钳制（★1.21.33 盖基座行程=1.21.30 语义回归，native 空间逐轴精确钳）：
    // 内容左上每轴 ∈ [H.hi−C, H.lo]——只需盖住 s=1 基座 H（C=H·s ⟹ 区间非空恒成立），
    // 允许内容缘越出屏幕（黑边露出=可见段随漫游变=caps 重协商=边缘慢半拍——主人 1.21.32
    // 实测定性「上下只能滚动一点点，还不如之前慢半拍那个版本好用」：行程优先于边缘顺滑，
    // 1.21.30 的边缘小卡顿是可接受代价）。★1.21.32「盖住基座∧不出屏」区间在内容尺寸≈屏
    // 尺寸（竖屏 2x：531×944 vs 屏 480×960）时行程趋零=矫枉过正；★1.21.31 钉锚更是死轴
    // （横屏帧 y 轴任何倍率装得下=恒零行程）。native 空间钳后经各模式 css→native 雅可比回投
    // （转置模式两轴交叉、方向含镜面），对基础洞不居屏/两轴物理比例不等天然正确。
    vzClampXY(tx, ty, s) {
      s = s || this._vzScale;
      if (s <= 1.001) return { x: 0, y: 0 };
      const bw = Math.max(1, Number(this.videoWidth) || 1);
      const bh = Math.max(1, Number(this.videoHeight) || 1);
      // 帧未知先同步懒取一次（捏合开始前管线早已在播、caps 已协商）——否则首拍按洞尺寸兜底
      // 钳、第二拍才按真帧收边=捏合中途画面跳一下（内嵌贴屏底洞 tuck 位移可达百余 px）
      if (!this._vzFrameW && this.player && typeof this.player.getFrameSize === 'function') {
        try {
          const fs = this.player.getFrameSize();
          if (fs && fs.w > 0 && fs.h > 0) { this._vzFrameW = fs.w; this._vzFrameH = fs.h; }
        } catch (e) {}
      }
      const fw = this._vzFrameW || bw, fh = this._vzFrameH || bh;   // 取不到：洞尺寸兜底
      // 与 vzApplyRect 同源：缩放洞（保亚像素）→ 内容 native 矩形（native 空间帧恒 (fw,fh)
      // 直配 r.w/h，转置只存在于 css↔native 映射层）。基座 H=s=1 帧适配矩形（窄轴信箱），
      // 内容 C=H·s（s≥1 ⟹ 每轴 C≥H，区间非空恒成立）：
      const w = bw * s, h = bh * s;
      const left0 = (Number(this.videoLeft) || 0) + (bw - w) / 2;
      const top0 = (Number(this.videoTop) || 0) + (bh - h) / 2;
      const g0 = this.vzLogicalToNative(Number(this.videoTop) || 0, Number(this.videoLeft) || 0, bw, bh);
      const sg0 = Math.min(g0.w / fw, g0.h / fh);
      const hw = fw * sg0, hh2 = fh * sg0;             // s=1 内容尺寸（横屏帧 y 轴信箱 ~150px）
      const Hx = g0.x + (g0.w - hw) / 2, Hy = g0.y + (g0.h - hh2) / 2;
      const r0 = this.vzLogicalToNative(top0, left0, w, h);
      const sg = Math.min(r0.w / fw, r0.h / fh);
      const cw = fw * sg, ch = fh * sg;                // 内容 native 尺寸（=hw·s/hh2·s，与当前位置同 σ）
      const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      // ★1.21.33 盖基座行程（1.21.30 语义）：每轴 lo ∈ [H.hi−C, H.lo]，行程全长 = C−H =
      //   H·(s−1)（区间端点=内容缘贴基座缘）；允许内容越屏（黑边露出=1.21.30 的边缘
      //   慢半拍，主人定性行程优先）。★1.21.32 的「∧不出屏」夹逼在 C≈S 时行程趋零——撤。
      const r = this.vzLogicalToNative(top0 + ty, left0 + tx, w, h);
      const cx = r.x + (r.w - cw) / 2, cy = r.y + (r.h - ch) / 2;
      const dxn = cl(cx, Hx + hw - cw, Hx) - cx;
      const dyn = cl(cy, Hy + hh2 - ch, Hy) - cy;
      if (!dxn && !dyn) return { x: tx, y: ty };
      // native 位移回投 css（各模式 css→native 雅可比；独立页=转置 ny∝−left、nx∝+top）
      let tx2 = tx, ty2 = ty;
      if (this.embedded) {
        const rot = Number(this.screenRotation) || 0;
        const kx = Math.max(1e-6, (Number(this.nativeVideoWidth) || 1) / bh);
        const ky = Math.max(1e-6, (Number(this.nativeVideoHeight) || 1) / bw);
        if (rot === 90)      { tx2 += dyn / ky; ty2 -= dxn / kx; }
        else if (rot === 270){ tx2 -= dyn / ky; ty2 += dxn / kx; }
        else if (rot === 180){ tx2 -= dxn / kx; ty2 -= dyn / ky; }
        else                 { tx2 += dxn / kx; ty2 += dyn / ky; }
      } else {
        tx2 -= dyn; ty2 += dxn;
      }
      return { x: tx2, y: ty2 };
    },

    // 面板空间屏幕边界（render-rectangle 坐标系）=CRTC 480x960（pen 探针
    // /sys/class/drm/card0-DSI-1/modes 定案；is960 布局的 108/244/266/472 实为面板
    // 空间数字——108+266=374>266 逻辑屏高，只在 480 宽 CRTC 下自洽）。
    // 内嵌与独立页共用同一个 kmssink/CRTC，边界同源——cfg.json 的 960x266 是逻辑
    // 屏参数，直接拿来当面板边界会成 266 宽的假屏（1.21.26 坐标异常根因之二）。
    vzScreenBoundsNative() {
      return { x: 0, y: 0, w: 480, h: 960 };
    },

    // 把当前缩放态下发到 native（★1.21.29 内容等比法）：dst = 内容矩形 ∩ 屏幕、
    // crop = 可见段的等比原像——crop 与 dst 同源一个等比 σ，宽高比恒等。
    // ★ 1.21.28 真机实锤（plane 探针 15:41 基准）：管线 kmssink force-aspect-ratio=true
    //   会对 render-rectangle 里的源做二次宽高比适配——play 下发洞 266x673+107+287、
    //   竖屏 360x640 帧，实显 crtc 265x471+107+388 = σ=0.739 信箱适配，四位全中。
    //   旧算法 crop 按缩放洞逐轴独立取分数（各向异性），洞≠帧比例时 crop 比例≠dst 比例，
    //   驱动二次适配按 min 轴收敛：画面几乎不长大、内容被裁——真机表现即「被裁剪为
    //   画面原大小」。（LoliAPP 独立页 v2.0.31 之所以通过：洞 266x472≈0.563 与竖屏帧
    //   同比例，错配从不显形；内嵌横条洞 0.395 对竖屏帧 0.5625 必炸。）
    // 新法：内容矩形 = 整帧等比适配进缩放洞（居中，σ=min(r.w/fw, r.h/fh)），放大率
    //   恒等于 s；可见 = 内容∩屏；crop = 可见在 σ 映射下的原像（可见⊆内容 ⟹ 原像⊆
    //   整帧，免钳制）；dst 与 crop 比例恒等 ⟹ 驱动零再适配、零信箱残留。s=1 时
    //   dst=基础内容适配矩形，与 play() 基准（驱动信箱后）视觉一致。
    // 旧 .so 无 setCrop 静默禁用；setRect 缺失时退化为纯裁剪（dst 恒定）。
    // ★ LoliAPP v2.0.28 教训存档：kmssink render-rectangle 是 GstValueArray of gint，
    //   vararg 裸写=marshal 错配→VOP 死机；native 侧必须走类型化 overlay 接口。
    vzApplyRect(force) {
      if (this.playerPageDestroyed || !this.player) return;
      if (typeof this.player.setCrop !== 'function') return;
      if (!this._vzFrameW) {
        // 整帧尺寸未取到（caps 未协商/新换源）：懒取一次，失败等下次手势再试
        try {
          if (typeof this.player.getFrameSize !== 'function') return;
          const fs = this.player.getFrameSize();
          if (fs && fs.w > 0 && fs.h > 0) { this._vzFrameW = fs.w; this._vzFrameH = fs.h; }
          else return;
        } catch (e) { return; }
      }
      const now = Date.now();
      if (!force && this._vzAppliedAt && now - this._vzAppliedAt < VZ_APPLY_MS) {
        this.vzScheduleApply();
        return;
      }
      this._vzAppliedAt = now;
      if (this._vzApplyTimer) { clearTimeout(this._vzApplyTimer); this._vzApplyTimer = null; }
      const bw = Math.max(1, Number(this.videoWidth) || 1);
      const bh = Math.max(1, Number(this.videoHeight) || 1);
      const s = this._vzScale;
      // ★1.21.31 全程保亚像素（与 vzClampXY 同源）：left/top/w/h 的取整余量会漏进可见段
      //   与 crop 窗口尺寸（±1px 摆动=caps 重协商）；取整只发生在最终输出 vx/vy 与 L/T。
      const w = bw * s, h = bh * s;
      const left = (Number(this.videoLeft) || 0) + (bw - w) / 2 + this._vzTx;
      const top = (Number(this.videoTop) || 0) + (bh - h) / 2 + this._vzTy;
      const r = this.vzLogicalToNative(top, left, w, h);   // 缩放大矩形（面板空间，含镜面）
      const sb = this.vzScreenBoundsNative();
      const fw = this._vzFrameW, fh = this._vzFrameH;
      if (!sb || sb.w <= 0 || sb.h <= 0 || r.w <= 0 || r.h <= 0) return;
      // 内容矩形 = 整帧等比适配进缩放洞（居中，保留亚像素——取整会让 crop 比例漂移）
      const sg = Math.min(r.w / fw, r.h / fh);           // 等比 σ：面板px/帧px
      const cx = r.x + (r.w - fw * sg) / 2;
      const cy = r.y + (r.h - fh * sg) / 2;
      // dst = 内容 ∩ 屏幕（漫游钳制保证基础视口恒在内容内，交集非空；信箱黑边天然不进 dst）。
      // ★1.21.31 可见段先按亚像素精确求出再取整 dst——旧法两边各自 max(sb, round(·))，
      //   内侧边的取整余量被吃进尺寸，dst 宽高随亚像素滑动 ±1 摆动。
      const exL = Math.max(sb.x, cx), exR = Math.min(sb.x + sb.w, cx + fw * sg);
      const exT = Math.max(sb.y, cy), exB = Math.min(sb.y + sb.h, cy + fh * sg);
      if (exR - exL < 1 || exB - exT < 1) return;
      const vx = Math.round(exL), vy = Math.round(exT);
      // ★1.21.32 dst 尺寸=跨度取整（同 winW/winH 手法）：两边各自取整相减会让尺寸随亚像素
      //   位置 ±1 摆动（整幅在屏内滑时每拍 setRect 尺寸翻动）；跨度恒定 ⟹ 漫游中 rect 尺寸
      //   纹丝不动，只有位置在走。
      const vw = Math.round(exR - exL), vh = Math.round(exB - exT);
      // crop = 可见段在 σ 映射下的原像。★1.21.31 窗口尺寸先取整定死（winW/winH 由亚像素
      //   可见段长一次算出），位置边距吸收全部舍入。★1.21.33 盖基座行程下内容缘可越屏：
      //   越屏段可见段长随漫游逐拍变=winW/winH 变=caps 重协商（1.21.30 的边缘慢半拍，主人
      //   已定性接受换行程）；整幅在屏内的滑段 winW/winH 仍恒定（舍入余量全落 L/T 位置，
      //   不再额外制造 ±1px 尺寸抖动）。旧法 L/R、T/B 四边各自 round 的 ±1 落尺寸问题
      //   在恒定段仍由本手法消除。两轴同除一个 σ ⟹ 与 dst 比例恒等（±0.5px 级取整差）。
      const winW = Math.round((exR - exL) / sg), winH = Math.round((exB - exT) / sg);
      const L = Math.max(0, Math.min(fw - winW, Math.round((vx - cx) / sg)));
      const T = Math.max(0, Math.min(fh - winH, Math.round((vy - cy) / sg)));
      const R = fw - winW - L;
      const B = fh - winH - T;
      // 输出死区（★1.21.31 拆分 rect/crop 两本账）：整幅可见态漫游 crop 恒 0、只挪面——
      // 不再每拍重发相同 setCrop（g_object_set 同值照样 notify，videocrop 可能白白重算）；
      // rect 与 crop 各自与上次成功值比对，哪边没变就不触哪边。1.21.30 的八元组总死区
      // 在「rect 变+crop 不变」时会把没变的 setCrop 也带上=每次漫游都惊动一次管线。
      const rectKey = vx + ',' + vy + ',' + vw + ',' + vh;
      const cropKey = L + ',' + T + ',' + R + ',' + B;
      if (rectKey === this._vzLastRectKey && cropKey === this._vzLastCropKey) return;
      try {
        if (rectKey !== this._vzLastRectKey) {
          if (typeof this.player.setRect === 'function') this.player.setRect(vx, vy, vw, vh);
          this._vzLastRectKey = rectKey;
        }
        if (cropKey !== this._vzLastCropKey) {
          this.player.setCrop(L, T, R, B);
          this._vzLastCropKey = cropKey;
        }
      } catch (e) {}
    },

    vzScheduleApply() {
      if (this._vzApplyTimer) return;
      const self = this;
      this._vzApplyTimer = setTimeout(function () {
        self._vzApplyTimer = null;
        self.vzApplyRect(true);
      }, VZ_APPLY_MS);
    },

    vzResetZoom(forceApply) {
      this._vzScale = 1;
      this._vzTx = 0;
      this._vzTy = 0;
      this._vzTouches = {};
      this._vzPinch = null;
      this._vzSingle = null;
      this._vzHasMoved = false;
      if (forceApply) this.vzApplyRect(true);
    },

    onPlayerTouchStart(event) {
      this.vzPoolUpdate(event);
      const pts = this.vzPoolPoints();
      if (pts.length >= 2) {
        // ★1.21.30 中点锚定：记下捏合中点在缩放洞内的归一位置，捏合时该内容点钉在手指下
        //   （旧法恒围洞中心放大=手指捏哪儿画面都往中心跑=「不跟手」；捏合中的平移同样跟手）
        const bw = Math.max(1, Number(this.videoWidth) || 1);
        const bh = Math.max(1, Number(this.videoHeight) || 1);
        const s0 = this._vzScale || 1;
        const mx0 = (pts[0].x + pts[1].x) / 2;
        const my0 = (pts[0].y + pts[1].y) / 2;
        const l0 = (Number(this.videoLeft) || 0) + (bw - bw * s0) / 2 + (this._vzTx || 0);
        const t0 = (Number(this.videoTop) || 0) + (bh - bh * s0) / 2 + (this._vzTy || 0);
        this._vzPinch = {
          dist: Math.max(this.vzDist(pts[0], pts[1]), 10),
          scale: s0,
          ux: Math.max(0, Math.min(1, (mx0 - l0) / (bw * s0))),
          uy: Math.max(0, Math.min(1, (my0 - t0) / (bh * s0))),
          raw: null, sm: null,
        };
        this._vzSingle = null;
        this._vzHasMoved = true;  // 双指落下即手势，抬起后补发的 click 不切控制栏
      } else if (pts.length === 1) {
        this._vzSingle = { x: pts[0].x, y: pts[0].y };
        this._vzStartTx = this._vzTx || 0;
        this._vzStartTy = this._vzTy || 0;
        this._vzHasMoved = false;
      }
    },

    onPlayerTouchMove(event) {
      this.vzPoolUpdate(event);
      const pts = this.vzPoolPoints();
      if (this._vzPinch) {
        if (pts.length < 2) return;
        const p = this._vzPinch;
        const dist = this.vzDist(pts[0], pts[1]);
        const raw = Math.max(VZ_SCALE_MIN, Math.min((p.scale * dist) / p.dist, VZ_SCALE_MAX));
        p.raw = raw;
        // ★1.21.30 EMA 平滑 + 0.02 级量化：真机 hyn_ts 整数坐标，双指各 ±1px 噪声经距离比放大
        //   成 ±1-2% 尺度抖动（dist~150px 时 1px≈0.7%），1:1 传导=画面来回微缩放=「抽搐」
        p.sm = p.sm == null ? raw : p.sm + (raw - p.sm) * 0.45;
        let s = Math.round(p.sm * 50) / 50;
        if (s < VZ_SCALE_MIN) s = VZ_SCALE_MIN;
        if (s > VZ_SCALE_MAX) s = VZ_SCALE_MAX;
        this._vzScale = s;
        // 中点锚定：起始中点下的内容点保持在当前中点下（量化后 s 不变时 tx 只随中点走=平滑漫游）
        const bw = Math.max(1, Number(this.videoWidth) || 1);
        const bh = Math.max(1, Number(this.videoHeight) || 1);
        const mx = (pts[0].x + pts[1].x) / 2;
        const my = (pts[0].y + pts[1].y) / 2;
        const c = this.vzClampXY(
          mx - p.ux * bw * s - (Number(this.videoLeft) || 0) - (bw - bw * s) / 2,
          my - p.uy * bh * s - (Number(this.videoTop) || 0) - (bh - bh * s) / 2,
          s);
        this._vzTx = c.x;
        this._vzTy = c.y;
        this._vzHasMoved = true;
        this.vzApplyRect(false);
      } else if (pts.length === 1 && this._vzSingle) {
        const dx = pts[0].x - this._vzSingle.x;
        const dy = pts[0].y - this._vzSingle.y;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) this._vzHasMoved = true;
        if ((this._vzScale || 1) > 1.001) {
          const c = this.vzClampXY(this._vzStartTx + dx, this._vzStartTy + dy);
          this._vzTx = c.x;
          this._vzTy = c.y;
          this.vzApplyRect(false);
        }
      }
    },

    onPlayerTouchEnd(event) {
      const wasMoved = !!this._vzHasMoved;  // 回弹路径 vzResetZoom 会先清 _vzHasMoved，先存住
      this.vzPoolRemove(event);
      const pts = this.vzPoolPoints();
      if (pts.length === 0) {
        if (this._vzPinch) {
          // EMA 只用于过程帧：抬手对齐真值收口（≤1 拍滞后不吃进最终态）
          if (this._vzPinch.raw != null) {
            this._vzScale = Math.round(this._vzPinch.raw * 100) / 100;
          }
          this._vzPinch = null;
          if ((this._vzScale || 1) < VZ_SNAP_SCALE) {
            this.vzResetZoom(true);  // 捏回接近原大：回弹 1x 并下发基础矩形
          } else {
            const c = this.vzClampXY(this._vzTx || 0, this._vzTy || 0);
            this._vzTx = c.x;
            this._vzTy = c.y;
            this.vzApplyRect(true);
          }
        } else if ((this._vzScale || 1) > 1.001) {
          const c = this.vzClampXY(this._vzTx || 0, this._vzTy || 0);
          this._vzTx = c.x;
          this._vzTy = c.y;
          this.vzApplyRect(true);
        }
        this._vzSingle = null;
        if (wasMoved || this._vzHasMoved) this._vzSuppressUntil = Date.now() + 600;
      } else if (pts.length === 1 && this._vzPinch) {
        // 双指抬剩一根：无缝接续单指漫游（重定基准防跳变）
        this._vzPinch = null;
        this._vzSingle = { x: pts[0].x, y: pts[0].y };
        this._vzStartTx = this._vzTx || 0;
        this._vzStartTy = this._vzTy || 0;
      }
    },

    onPlayerTouchCancel() {
      this._vzTouches = {};
      this._vzPinch = null;
      this._vzSingle = null;
      this._vzHasMoved = true;
      this._vzSuppressUntil = Date.now() + 600;
      if ((this._vzScale || 1) > 1.001) {
        const c = this.vzClampXY(this._vzTx || 0, this._vzTy || 0);
        this._vzTx = c.x;
        this._vzTy = c.y;
        this.vzApplyRect(true);
      }
    },

    // ★ 内嵌模式宿主点击前问询（bilis .bili-ctrl-tap 的 click 转发链）：手势后的残留
    //   click 吃掉不切控制栏。返回 true=吞掉。语义同 onScreenTap 的两道守卫。
    shouldSuppressHostTap() {
      if (this._vzHasMoved) { this._vzHasMoved = false; return true; }
      if (this._vzSuppressUntil && Date.now() < this._vzSuppressUntil) return true;
      return false;
    },

    goBack() {
      // ★ 内嵌模式：返回键不动作（详情弹窗自带关闭按钮）
      if (this.embedded) return;
      this.cleanup();
      if (this.$page && this.$page.finish) this.$page.finish();
      else if (this.$router) this.$router.back();
    },

    toggleNightMode() { this.isDarkMode = !this.isDarkMode; this.emitControlState(); },
    toggleLoop() { this.isLooping = !this.isLooping; this.emitControlState(); },
    toggleDanmaku() { this.danmakuOn = !this.danmakuOn; if (!this.danmakuOn) this.activeDanmakus = []; this.emitControlState(); },

    togglePagePicker() {
      this.showPagePicker = !this.showPagePicker;
      if (this.showPagePicker) this.scheduleHideControls();
      this.emitControlState();
    },

    switchToPage(idx) {
      if (idx === this.currentPageIndex) { this.showPagePicker = false; return; }
      if (idx < 0 || idx >= this.videoPages.length) return;

      var targetPage = this.videoPages[idx];
      if (!targetPage) { this.showPagePicker = false; return; }
      this.showPagePicker = false;
      this.emitControlState();

      if (targetPage.url) {
        this.applyPageSwitch(idx, targetPage);
      } else {
        this.fetchPageVideoUrl(idx, targetPage);
      }
    },

    // ★ 实际应用分P切换（地址已就绪）
    applyPageSwitch(idx, targetPage) {
      this.currentPageIndex = idx;
      this.videoPath = targetPage.url;
      this.playVideoPath = targetPage.url;

      // 更新标题
      if (targetPage.title) {
        var baseTitle = this.videoTitle.split(' - ')[0];
        this.videoTitle = baseTitle + ' - ' + targetPage.title;
      }

      // 重置播放状态
      this.currentTime = 0;
      this.totalDuration = 1;
      this.videoEnded = false;
      this.resetDanmakuState();

      // 重新准备播放路径
      this.preparePlaybackPath();

      // 重启播放器
      this.restartPlayerWithState(0, true);

      // 弹幕：目标P的 cid 与当前弹幕不一致时，按 cid 重新拉取该P弹幕
      var cid = parseInt(targetPage.cid) || 0;
      if (cid && cid !== this.danmakuCid) {
        this.danmakuCid = cid;
        this.fetchPageDanmaku(cid);
      }
    },

    // ★ 分P地址不存在时，向后端按 page_index 拉取播放地址
    fetchPageVideoUrl(idx, targetPage) {
      var self = this;
      var M = this.getBridgeModule();
      var Fetch = (M && M.Fetch && typeof M.Fetch.fetch === 'function') ? M.Fetch : null;
      if (!Fetch || !this.ctxBvid) { this.notifyPageSwitchError(); return; }
      Fetch = wrapSugarFetch(Fetch, function (gate) { try { self.memberGateHit(gate); } catch (e) {} });
      if (this.pageSwitching) return;
      this.pageSwitching = true;
      var body = { bvid: this.ctxBvid, page_index: idx, force_quality: 16 };
      // v2 可用走 /lm/v2（探测带 60s 缓存），否则旧端点；v2 结果同样重包成旧信封
      probeLmV2().then(function (v2ok) {
        var pageReq = (v2ok && lmV2Has('stream'))
          ? lmRequest('/video/bilibili/stream/' + self.ctxBvid, { query: { qn: 16, page_index: idx } })
              .then(function (d) {
                return { ok: true, status: 200, text: function () { return JSON.stringify({ code: 1, data: lmStreamToLegacy(d) }); } };
              })
              .catch(function (err) {
                return { ok: true, status: 200, text: function () { return JSON.stringify({ code: 0, error: (err && err.message) || 'v2 请求失败' }); } };
              })
          : Fetch.fetch(self.getBiliApiBase() + '/bili/video/url', {
              method: 'POST',
              timeout: 15,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body)
            });
        pageReq.then(function (res) {
          self.pageSwitching = false;
          var url = '';
          try {
            var d = JSON.parse(self.bridgeFetchText(res));
            if (d && d.code === 1 && d.data && d.data.play_url) url = d.data.play_url;
          } catch (e) {}
          if (!url) { self.notifyPageSwitchError(); return; }
          targetPage.url = url;
          self.applyPageSwitch(idx, targetPage);
        }).catch(function () {
          self.pageSwitching = false;
          self.notifyPageSwitchError();
        });
      });
    },

    // ★ 按 cid 直连拉取该分P弹幕（xml 接口，匿名可用）
    fetchPageDanmaku(cid) {
      var self = this;
      var M = this.getBridgeModule();
      var Fetch = (M && M.Fetch && typeof M.Fetch.fetch === 'function') ? M.Fetch : null;
      this.danmakuList = [];
      this.resetDanmakuState();
      if (!Fetch || !cid) return;
      Fetch.fetch('https://comment.bilibili.com/' + cid + '.xml', { method: 'GET', timeout: 8 })
        .then(function (res) {
          var xml = '';
          try { xml = self.bridgeFetchText(res); } catch (e) {}
          var list = self.parseDanmakuXml(xml);
          if (list.length > 0) {
            list.sort(function (a, b) { return a.time - b.time; });
            self.danmakuList = list;
          }
          self.resetDanmakuState();
        }).catch(function () {
          self.resetDanmakuState();
        });
    },

    // ★ 解析 comment.bilibili.com 弹幕 xml
    parseDanmakuXml(xml) {
      var list = [];
      if (!xml || typeof xml !== 'string') return list;
      var re = /<d\s+p="([^"]*)"\s*>([\s\S]*?)<\/d>/g;
      var m;
      while ((m = re.exec(xml)) !== null) {
        try {
          var attr = (m[1] || '').split(',');
          var text = String(m[2] || '')
            .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
          if (!text) continue;
          var time = parseFloat(attr[0]) || 0;
          var mode = parseInt(attr[1]) || 1;
          var colorDec = parseInt(attr[3]) || 16777215;
          var color = '#' + ('000000' + (colorDec & 0xFFFFFF).toString(16)).slice(-6);
          if (text.length > 40) text = text.substring(0, 40);
          list.push({ text: text, time: time, color: color, mode: mode });
        } catch (e) {}
      }
      return list;
    },

    getBiliApiBase() {
      if (BILI_API_URL) return BILI_API_URL;
      return 'https://api.loliyc.com';
    },

    bridgeFetchText(r) {
      if (!r) return '';
      if (typeof r.data === 'object' && r.data !== null) return JSON.stringify(r.data);
      if (typeof r.text === 'function') return r.text();
      return r.text || r.body || r._body || r.data || '';
    },

    notifyPageSwitchError() {
      try {
        var modal = weex.requireModule('modal');
        if (modal && modal.toast) modal.toast({ message: '分P地址获取失败，请重试', duration: 2 });
      } catch (e) {}
    },

    memberGateHit(err) {
      var code = err && typeof err === 'object' ? err.code : 0;
      var msg = '';
      if (code === 40100 || code === 40101) {
        msg = '请先登录正太云（设置 → 账号登录）';
      } else if (code === 40300 || code === 40301) {
        msg = (err && err.message) ? String(err.message) : '该功能需要会员';
      }
      if (!msg) return false;
      try {
        var modal = weex.requireModule('modal');
        if (modal && modal.toast) modal.toast({ message: msg, duration: 2 });
      } catch (e) {}
      return true;
    },

    togglePlay() {
      if (!this.player) return;
      if (this.showEndScreen) { this.replayVideo(); return; }
      // ★ 蓝牙热插拔：管线音频设备已消失（蓝牙断开过）时直接 resume 会撞死设备报错，
      //   改整管线重启保进度恢复播放（play 会按当前 sink 起管线）。
      try {
        var btPI = this.player.getInfo();
        if (btPI && btPI.audio_device && btPI.audio_device.indexOf('bluealsa') >= 0
            && btPI.sink_device && btPI.sink_device.indexOf('bluealsa') < 0) {
          this._btSwapCount = 0;
          this.restartPlayerWithState(this.currentDisplayTime, true);
          this.isPlaying = true; this.scheduleHideControls(); this.emitControlState();
          return;
        }
      } catch (eBt) {}
      if (this.isPlaying) { this.player.pause(); }
      else {
        if (this.videoEnded || this.currentTime >= this.totalDuration - 1000) { this.player.seek(0); this.resetDanmakuState(); this.videoEnded = false; }
        this.player.resume();
      }
      this.isPlaying = !this.isPlaying; this.scheduleHideControls();
      this.emitControlState();
    },

    jump(sec) {
      if (!this.player) return;
      if (this.showEndScreen) { this.replayVideo(); return; }
      var base = (this.isSeeking || this.isDragging) ? this.dragTime : this.currentTime;
      var target = base + sec * 1000;
      if (target < 0) target = 0; if (target > this.totalDuration) target = this.totalDuration;
      this.performSeek(target);
      this.emitControlState();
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
      this.videoEnded = false;
      this.showEndScreen = false;
      this.stallCount = 0;
      this.lastCheckTime = -1;
      this.positionZeroCount = 0;
      this.lastSeekAt = Date.now();
      this.lastSeekTarget = targetMs;
      this.seekDanmakuTo(targetMs);
      this.scheduleHideControls();
      this.emitControlState();

      if (this.seekDebounceTimer) clearTimeout(this.seekDebounceTimer);
      if (this.seekResumeTimer) clearTimeout(this.seekResumeTimer);
      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);

      var capturedTarget = targetMs;
      var self = this;

      this.seekDebounceTimer = setTimeout(function() {
        if (!self.player) return;
        self.seekInFlight = true;
        try { self.player.seek(capturedTarget); } catch(e) {}
        self.seekResumeTimer = setTimeout(function() {
          if (!self.player) return;
          try { self.player.resume(); } catch(e) {}
          self.isPlaying = true;
          self.seekInFlight = false;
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

    // ========== 弹幕引擎 ==========
    startDanmakuEngine() {
      if (this.danmakuList.length === 0) return; this.resetDanmakuState();
      try { console.warn('[bili-dm] engine start, count=' + this.danmakuList.length); } catch (e) {}
      var self = this; if (this.danmakuTimer) clearInterval(this.danmakuTimer);
      // 50ms（20fps）：低功耗设备上 30fps 的整层重渲染会拖垮主线程，20fps 观感足够且省 CPU
      this.danmakuTimer = setInterval(function() { self.tickDanmaku(); }, 50);
    },
    resetDanmakuState() { this.danmakuNextIdx = 0; this.activeDanmakus = []; this.initTracks(); },
    initTracks() { this.danmakuTracks = []; for (var i = 0; i < this.danmakuTrackCount; i++) this.danmakuTracks.push({ lastRight: -9999, lastSpeed: 0 }); },
    seekDanmakuTo(timeMs) {
      this.activeDanmakus = []; this.initTracks();
      var timeSec = timeMs / 1000; var lo = 0, hi = this.danmakuList.length;
      while (lo < hi) { var mid = (lo + hi) >> 1; if (this.danmakuList[mid].time < timeSec) lo = mid + 1; else hi = mid; }
      this.danmakuNextIdx = lo;
    },
    measureText(text) { var w = 0; for (var i = 0; i < text.length; i++) w += (text.charCodeAt(i) > 0x7F) ? this.danmakuCharWidth : (this.danmakuCharWidth * 0.55); return Math.ceil(w); },
    findScrollTrack(tw, sp) { var aW = this.danmakuAreaWidth; for (var i = 0; i < this.danmakuTrackCount; i++) { if (this.danmakuTracks[i].lastRight <= aW - this.danmakuGap) return i; } return -1; },
    findFixedTrack(fromTop) {
      var used = {}; for (var i = 0; i < this.activeDanmakus.length; i++) { var d = this.activeDanmakus[i]; if (d._mode === 4 || d._mode === 5) used[d._trackIdx] = true; }
      for (var j = 0; j < this.danmakuTrackCount; j++) { var idx = fromTop ? j : (this.danmakuTrackCount - 1 - j); if (!used[idx]) return idx; } return -1;
    },
    tickDanmaku() {
      if (!this.danmakuOn || !this.isPlaying || this.showEndScreen) return;
      var timeSec = this.currentTime / 1000; var spawned = 0;
      while (this.danmakuNextIdx < this.danmakuList.length && spawned < 4) {
        var dm = this.danmakuList[this.danmakuNextIdx];
        if (dm.time > timeSec + 0.3) break; if (dm.time < timeSec - 0.8) { this.danmakuNextIdx++; continue; }
        if (!this.danmakuFirstSpawnLogged) {
          this.danmakuFirstSpawnLogged = true;
          try { console.warn('[bili-dm] first spawn at ' + Math.round(timeSec * 1000) + 'ms, t=' + dm.time); } catch (e) {}
        }
        this.spawnDanmaku(dm); this.danmakuNextIdx++; spawned++;
      }
      // 原地更新（splice/push 保持数组引用不变）：
      // 1) 避免每 tick 重建数组导致弹幕层全量 v-for 重排；
      // 2) bilis.vue 内嵌弹幕直接共享本数组引用，位置变化经响应式自动同步，无需定时拷贝。
      for (var i = this.activeDanmakus.length - 1; i >= 0; i--) {
        var d = this.activeDanmakus[i];
        if (d._mode === 1 || d._mode === 6) { d._left -= d._speed; if (d._left < -(d._textWidth + 10)) { this.activeDanmakus.splice(i, 1); continue; } }
        else { d._lifeMs += 50; if (d._lifeMs > 4000) { this.activeDanmakus.splice(i, 1); continue; } if (d._lifeMs > 3200) d._opacity = Math.max(0, 1.0 - (d._lifeMs - 3200) / 800); }
      }
      this.updateTrackPositions();
    },
    updateTrackPositions() {
      for (var i = 0; i < this.danmakuTrackCount; i++) { this.danmakuTracks[i].lastRight = -9999; this.danmakuTracks[i].lastSpeed = 0; }
      for (var j = 0; j < this.activeDanmakus.length; j++) {
        var d = this.activeDanmakus[j]; if (d._mode !== 1 && d._mode !== 6) continue;
        var ti = d._trackIdx; if (ti < 0 || ti >= this.danmakuTrackCount) continue;
        var right = d._left + d._textWidth;
        if (right > this.danmakuTracks[ti].lastRight) { this.danmakuTracks[ti].lastRight = right; this.danmakuTracks[ti].lastSpeed = d._speed; }
      }
    },
    spawnDanmaku(dm) {
      var mode = dm.mode || 1; var text = dm.text; var tw = this.measureText(text);
      // tick 50ms：速度按 50/33 补偿，保持与原 33ms 引擎相同的像素/秒
      var aW = this.danmakuAreaWidth; var sp = (this.danmakuSpeed + (tw > 200 ? 0.3 : 0)) * (50 / 33); var ti = -1;
      if (mode === 4 || mode === 5) ti = this.findFixedTrack(mode === 5); else ti = this.findScrollTrack(tw, sp);
      if (ti < 0) return; this.danmakuIdCounter++;
      var entry = { _id: this.danmakuIdCounter, text: text, color: dm.color || '#F7FAFF', _fontSize: this.danmakuFontSize, _mode: mode, _speed: sp, _textWidth: tw, _trackIdx: ti, _top: this.danmakuTopMargin + ti * this.danmakuTrackHeight, _left: (mode === 4 || mode === 5) ? Math.max(0, Math.floor((aW - tw) / 2)) : aW + 5, _opacity: 1, _lifeMs: 0 };
      if (mode === 1 || mode === 6) { this.danmakuTracks[ti].lastRight = aW + 5 + tw; this.danmakuTracks[ti].lastSpeed = sp; }
      this.activeDanmakus.push(entry);
    },

    // v1.21.78 引擎 owns 的 B 站后台听在播（desktop_player_state 有 bili 非 pageOwn 活动态）
    engineBiliBgActive() {
      try {
        var M = require('bridge');
        var db = (M && (M.Datas || M.Dbase)) || M;
        if (!db || typeof db.read !== 'function') return false;
        var st = db.read('desktop_player_state');
        var np = st && st.nowPlaying;
        return !!(np && np.platform === 'bili' && !np.pageOwn && (st.playing || st.paused));
      } catch (e) { return false; }
    },
    cleanup(keepNativeAudio) {
      if (this.initPlayerTimer) { clearTimeout(this.initPlayerTimer); this.initPlayerTimer = null; }  // ★ 取消未触发的原生初始化
      if (this.updateTimer) clearInterval(this.updateTimer);
      if (this.hideTimer) clearTimeout(this.hideTimer);
      if (this.seekResetTimer) clearTimeout(this.seekResetTimer);
      if (this.seekResumeTimer) clearTimeout(this.seekResumeTimer);
      if (this.seekDebounceTimer) clearTimeout(this.seekDebounceTimer);
      if (this.loadingTimeoutTimer) clearTimeout(this.loadingTimeoutTimer);  // ★ 新增
      if (this.danmakuTimer) clearInterval(this.danmakuTimer);
      if (this._vzApplyTimer) { clearTimeout(this._vzApplyTimer); this._vzApplyTimer = null; }  // 缩放节流尾随冲刷句柄
      if (this.player && !keepNativeAudio) { try { this.player.stop(); } catch(e) {} }
    }
  },

  onShow() { if (this.useSystemVideoPlayer && this.systemPlayerLaunched && this.systemPlayerHiddenOnce) this.goBack(); },
  onHide() { if (this.useSystemVideoPlayer && this.systemPlayerLaunched) this.systemPlayerHiddenOnce = true; }
};
</script>

<style scoped>
.page { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: #000000; }
.video-hole { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 1; }

.danmaku-layer { position: absolute; top: 0; left: 0; right: 0; bottom: 0; z-index: 4; overflow: hidden; }
.danmaku-item { position: absolute; font-weight: bold; lines: 1; text-overflow: clip; }
.danmaku-badge { position: absolute; top: 8px; right: 12px; background-color: rgba(0,0,0,0.5); border-radius: 14px; padding: 2px 8px; z-index: 8; }
.danmaku-badge-txt { color: #FF8FC7; font-size: 10px; }

/* ★ 结束画面 */
.end-screen {
  position: absolute;
  top: 0; left: 0; right: 0; bottom: 0;
  background-color: rgba(15, 15, 15, 0.9);
  z-index: 20;
}

/* ★ 单个横向 scroller 占 80% */
.end-scroller {
  flex: 4;
  padding-left: 16px;
  padding-top: 6px;
  height: 90%;
}

/* ★ 横向排列的列 */
.end-cols {
  flex-direction: row;
}

/* ★ 每列纵向堆叠2张卡片，间距紧凑 */
.end-col {
  flex-direction: column;
  margin-right: 10px;
}

/* ★ 横版卡片 */
.end-card {
  flex-direction: row;
  align-items: center;
  margin-bottom: 10px;
  height: 45%; /* 防止10px间距导致超过显示区域 */
}
.end-cover {
  width: 150px;
  height: 100%;
  border-radius: 8px;
  background-color: rgba(255,255,255,0.06);
  flex-shrink: 0;
}
.end-meta {
  width: 180px;
  padding-left: 12px;
  justify-content: center;
}
.end-card-title {
  color: #F7FAFF;
  font-size: 14px;
  font-weight: 500;
  lines: 2;
  text-overflow: ellipsis;
  margin-bottom: 2px; letter-spacing: 1px;}
.end-card-author {
  color: rgba(255,255,255,0.4);
  font-size: 12px;
  lines: 1;
  text-overflow: ellipsis;
}

/* ★ 底部 20%，靠左排列 */
.end-bottom {
  flex: 1;
  flex-direction: row;
  justify-content: flex-start;
  align-items: center;
  padding-left: 20px;
}
.end-txt-dim {
  color: rgba(255,255,255,0.4);
  font-size: 14px;
  margin-right: 28px;
}
.end-txt-white {
  color: #F7FAFF;
  font-size: 14px;
  font-weight: 600;
}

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
.error-content { width: 100%; height: 75%; background-color: rgba(0,0,0,0.92); border-radius: 14px; padding: 14px; }
.error-title { color: #F7FAFF; font-size: 15px; font-weight: 600; margin-bottom: 10px; letter-spacing: 1px;}
.error-scroller { flex: 1; width: 100%; }
.error-text { color: rgba(255,255,255,0.85); font-size: 11px; line-height: 16px; lines: 0; font-family: monospace; }
.error-actions { height: 44px; flex-direction: row; justify-content: flex-end; align-items: center; margin-top: 10px; }
.error-btn-wrap { min-width: 84px; height: 36px; justify-content: center; align-items: center; padding-left: 10px; padding-right: 10px; margin-left: 8px; border-radius: 10px; background-color: rgba(255,255,255,0.06); pointer-events: auto; }
.error-btn { color: #FF8FC7; font-size: 14px; padding-left: 14px; padding-right: 14px; pointer-events: none; }

.page-picker-mask { position: absolute; top: 0; left: 0; right: 0; bottom: 0; justify-content: center; align-items: center; background-color: rgba(0,0,0,0.6); z-index: 115; padding-left: 20px; padding-right: 20px; }
.page-picker-content { width: 100%; max-height: 70%; background-color: rgba(0,0,0,0.95); border-radius: 14px; padding: 16px; }
.page-picker-title { color: #F7FAFF; font-size: 16px; font-weight: 600; margin-bottom: 12px; text-align: center; letter-spacing: 1px;}
.page-picker-scroller { flex: 1; width: 100%; max-height: 400px; }
.page-picker-item { width: 100%; padding: 12px; margin-bottom: 8px; background-color: rgba(255,255,255,0.1); border-radius: 10px; }
.page-picker-item.active { background-color: rgba(255,102,153,0.3); }
.page-picker-item-text { color: #F7FAFF; font-size: 14px; lines: 1; text-overflow: ellipsis; }
.page-picker-close { width: 100%; height: 44px; justify-content: center; align-items: center; margin-top: 12px; }
.page-picker-close-text { color: #FF8FC7; font-size: 15px; font-weight: 500; }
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

/* ===== Ztai 播放器 v2 ===== */
.top-bar {
  background-image: linear-gradient(to bottom, rgba(7, 11, 20, 0.94) 0%, rgba(7, 11, 20, 0.55) 60%, rgba(7, 11, 20, 0) 100%);
}
.vd-brand-dot {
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
.danmaku-badge {
  border-radius: 9px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.24);
  background-color: rgba(7, 11, 20, 0.68);
}
.danmaku-badge-txt { color: #9DF2DA; }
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
.error-btn-wrap {
  border-radius: 12px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.20);
  background-color: rgba(18, 26, 46, 0.82);
}
.error-btn { color: #9DF2DA; font-weight: bold; }
.page-picker-content {
  border-radius: 18px;
  background-color: rgba(12, 18, 32, 0.96);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.12);
}
.page-picker-title { color: #E6EEFC; letter-spacing: 1px; }
.page-picker-item {
  border-radius: 12px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
  background-color: rgba(18, 26, 46, 0.82);
}
.page-picker-item-on {
  border-color: rgba(43, 212, 176, 0.45);
  background-color: rgba(43, 212, 176, 0.16);
}
.page-picker-item-text { color: #E6EEFC; font-size: 13px; }
.page-picker-close { border-top-width: 1px; border-top-color: rgba(157, 242, 218, 0.10); }
.page-picker-close-text { color: #9DF2DA; font-weight: bold; letter-spacing: 1px; }
.end-screen {
  background-color: rgba(7, 11, 20, 0.94);
  background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 60%, #10343F 100%);
}
.end-cover { border-radius: 12px; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); }
.end-card-title { color: #E6EEFC; }
.end-card-author { color: #8C9AB4; }
.end-txt-dim { color: #8C9AB4; }
.end-txt-white { color: #9DF2DA; font-weight: bold; letter-spacing: 1px; }
</style>
