<template>
  <div class="onion-page">
    <!-- 开屏动画层 -->
    <div v-if="showSplash" class="splash-screen" :class="{'splash-fade-out': splashFading}">
      <div class="splash-bg" :class="{'splash-bg-anim': splashBgAnimating}"></div>
      <div class="splash-icon-wrapper" :class="{'splash-icon-anim-opacity': splashAnimating}">
        <image class="splash-icon" :class="{'splash-icon-anim-scale': splashAnimating}" :src="require('./onion/onion_icon.png')" mode="aspectFit"></image>
      </div>
    </div>

    <!-- 主界面（始终渲染，被开屏层盖住，开屏层淡出时自然露出） -->
    <div class="main-layout">
      <!-- 左侧目录栏 -->
      <div class="sidebar">
        <div class="sidebar-header" @click="openCascader" @tap="openCascader">
          <template v-if="selectedPaths.length > 0">
            <text class="sidebar-title">{{ headerPathFirst }}</text>
            <image class="header-arrow" :src="require('./onion/xiala.png')" mode="aspectFit"></image>
            <text class="sidebar-title-last">{{ headerPathLast }}</text>
            <image class="header-arrow" :src="require('./onion/xiala.png')" mode="aspectFit"></image>
          </template>
          <template v-else>
            <text class="sidebar-title">教材切换</text>
            <image class="header-arrow" :src="require('./onion/xiala.png')" mode="aspectFit"></image>
          </template>
        </div>

        <scroller class="sidebar-video-list" show-scrollbar="false">
          <div v-if="selectedPaths.length === 0" class="sv-empty">
            <text class="sv-empty-txt">请先选择目录</text>
          </div>
          <div v-else-if="isLoading" class="sv-empty">
            <text class="sv-empty-txt">加载中...</text>
          </div>
          <div v-else-if="tipText" class="sv-empty">
            <text class="sv-empty-txt">{{ tipText }}</text>
          </div>
          <div v-else-if="videos.length === 0" class="sv-empty">
            <text class="sv-empty-txt">该目录暂无视频</text>
          </div>
          <div v-for="(v, vi) in videos" :key="v.path || vi" class="sv-item" :class="{'sv-item-active': selectedVideoPath === v.path}"
               @click="selectSidebarVideo(v)" @tap="selectSidebarVideo(v)">
            <text class="sv-txt" :class="{'sv-txt-active': selectedVideoPath === v.path}">{{ fullVideoName(v.name) }}</text>
          </div>
        </scroller>
      </div>

      <!-- 右侧视频区 -->
      <div class="content-area">
        <div class="content-header">
          <text class="zt-brand-inline">Ztai</text>
          <div class="search-box">
            <input class="search-input" type="text" placeholder="搜索视频..." :value="searchKeyword" @input="onSearchInput" />
          </div>
          <div class="auth-btn" @click="openAuthModal" @tap="openAuthModal">
            <text class="auth-btn-txt">订阅计划</text>
          </div>
        </div>

        <scroller ref="videoScroller" class="video-scroller" show-scrollbar="false" over-scroll="30" over-fling="30">
          <div class="vrow" v-for="(row, ri) in videoRows" :key="ri">
            <div class="vc" v-for="(v, ci) in row" :key="ci" :ref="videoRefKey(v)" :style="cardBoxStyle(ci)" @click="playVideo(v)" @tap="playVideo(v)">
              <div class="vi-box">
                <image class="vi" :src="previewUrl(v)" mode="aspectFill" :style="{ height: viHeight + 'px' }"></image>
                <div class="last-watched-badge" v-if="isLastWatched(v)">
                  <text class="badge-txt">上次学到</text>
                </div>
              </div>
              <div class="vb">
                <text class="vt">{{ formatVideoName(v.name) }}</text>
              </div>
            </div>
            <div v-if="row.length <= 2" class="vc vph" :style="cardBoxStyle(row.length)"></div>
            <div v-if="row.length <= 1" class="vc vph" :style="cardBoxStyle(row.length + 1)"></div>
          </div>
          
          <div v-if="videos.length === 0 && !isLoading" class="empty-box">
            <text class="empty-txt">暂无视频，请在左侧选择目录</text>
          </div>
        </scroller>
      </div>
    </div>

    <!-- 级联选择悬浮卡片 -->
    <div v-if="showCascader" class="modal-overlay" @click="closeCascader" @tap="closeCascader">
      <div class="cascader-card" @click.stop @tap.stop>
        <div class="cascader-cols">
          <!-- 学段列 (1) -->
          <scroller class="cascader-col" style="width:11.1%">
            <div class="cascader-item" v-for="(item, i) in optionsLevel0" :key="i" 
                 :class="{'item-active': tempSelected[0] === item.name}" 
                 @click="selectTempLevel(0, item.name)" @tap="selectTempLevel(0, item.name)">
              <text class="item-txt" :class="{'txt-active': tempSelected[0] === item.name}">{{ item.name }}</text>
            </div>
            <div v-if="optionsLevel0.length === 0" class="cascader-empty"><text class="c-empty-txt">加载中...</text></div>
          </scroller>
          
          <!-- 学科列 (1) -->
          <scroller class="cascader-col" style="width:11.1%">
            <div class="cascader-item" v-for="(item, i) in optionsLevel1" :key="i" 
                 :class="{'item-active': tempSelected[1] === item.name}" 
                 @click="selectTempLevel(1, item.name)" @tap="selectTempLevel(1, item.name)">
              <text class="item-txt" :class="{'txt-active': tempSelected[1] === item.name}">{{ item.name }}</text>
            </div>
            <div v-if="optionsLevel1.length === 0 && tempSelected[0]" class="cascader-empty"><text class="c-empty-txt">加载中...</text></div>
          </scroller>

          <!-- 版本列 (2) -->
          <scroller class="cascader-col" style="width:22.2%">
            <div class="cascader-item" v-for="(item, i) in optionsLevel2" :key="i" 
                 :class="{'item-active': tempSelected[2] === item.name}" 
                 @click="selectTempLevel(2, item.name)" @tap="selectTempLevel(2, item.name)">
              <text class="item-txt" :class="{'txt-active': tempSelected[2] === item.name}">{{ item.name }}</text>
            </div>
            <div v-if="optionsLevel2.length === 0 && tempSelected[1]" class="cascader-empty"><text class="c-empty-txt">加载中...</text></div>
          </scroller>

          <!-- 册数列 (5) -->
          <scroller class="cascader-col" style="width:55.6%">
            <div class="cascader-item" v-for="(item, i) in optionsLevel3" :key="i" 
                 :class="{'item-active': tempSelected[3] === item.name}" 
                 @click="selectTempLevel(3, item.name)" @tap="selectTempLevel(3, item.name)">
              <text class="item-txt" :class="{'txt-active': tempSelected[3] === item.name}">{{ item.name }}</text>
            </div>
            <div v-if="optionsLevel3.length === 0 && tempSelected[2]" class="cascader-empty"><text class="c-empty-txt">加载中...</text></div>
          </scroller>
        </div>
      </div>
    </div>


    <!-- 订阅计划/Token配置弹窗 -->
    <div v-if="showAuthModal" class="modal-overlay" @click="closeAuthModal" @tap="closeAuthModal">
      <div class="auth-modal" @click.stop @tap.stop>
        <div class="auth-modal-left">
          <image class="auth-qrcode" :src="require('./onion/url0.png')" mode="aspectFit"></image>
        </div>
        <div class="auth-modal-right">
          <div class="auth-status-box">
            <text class="auth-status-main">{{ subscriptionStatusText || '未配置激活码' }}</text>
            <text class="auth-status-sub" v-if="subscriptionExpireText">{{ subscriptionExpireText }}</text>
          </div>
          <div class="auth-input-box">
            <text class="auth-label">激活码</text>
            <div class="auth-input" @click="openTokenKeyboard" @tap="openTokenKeyboard">
              <text class="auth-input-txt" :class="{'auth-placeholder': !token}">{{ token ? maskToken(token) : '点击输入激活码' }}</text>
            </div>
          </div>
          <text class="auth-tip" v-if="authTipText">{{ authTipText }}</text>
          <div class="auth-actions">
            <div class="auth-btn-cancel" @click="closeAuthModal" @tap="closeAuthModal">
              <text class="auth-btn-txt-cancel">取消</text>
            </div>
            <div class="auth-btn-save" @click="activateAndSaveKey" @tap="activateAndSaveKey">
              <text class="auth-btn-txt-save">{{ isVerifying ? '激活中...' : '激活并保存' }}</text>
            </div>
          </div>
        </div>
      </div>
    </div>

  </div>
</template>

<script>
import { openKeyboard } from './onion/base.js';

var ONION_SERVER_URL = 'http://oni.tyc.plus';

export default {
  name: 'onion-browser',

  data() {
    return {
      bridge: null,
      Fetch: null,
      Dbase: null,
      shell: null,
      
      serverUrl: ONION_SERVER_URL,
      token: '',
      isValidated: false,
      deviceMac: '',
      remainingDays: 0,
      expiresAt: '',
      statusCode: '',
      statusMessage: '',
      isLoading: false,
      tipText: '',
      
      // 动画状态
      showSplash: true,
      splashAnimating: false,
      splashBgAnimating: false,
      splashFading: false,

      // 布局与弹窗状态
      showCascader: false,
      showAuthModal: false,
      authTipText: '',
      isVerifying: false,

      // 级联选择数据
      levels: ['学段', '学科', '版本', '册数'],
      selectedPaths: [],
      tempSelected: ['', '', '', ''],
      
      optionsLevel0: [],
      optionsLevel1: [],
      optionsLevel2: [],
      optionsLevel3: [],
      
      videos: [],
      videoUrl: '',
      
      screenWidth: 0,
      screenHeight: 0,
      screenRotation: 0,
      
      searchKeyword: '',
      selectedVideoPath: '',
      lastWatchedMap: {}
    };
  },

  computed: {
    headerPathFirst() {
      if (this.selectedPaths.length === 0) return '';
      return this.selectedPaths[0];
    },
    headerPathLast() {
      if (this.selectedPaths.length === 0) return '';
      var last = this.selectedPaths[this.selectedPaths.length - 1];
      if (last.length > 7) {
        return '…' + last.substring(last.length - 6);
      }
      return last;
    },
    filteredVideos() {
      if (!this.searchKeyword) return this.videos;
      var keyword = this.searchKeyword.toLowerCase();
      return this.videos.filter(function(v) {
        return v.name && v.name.toLowerCase().indexOf(keyword) !== -1;
      });
    },
    gridCols() {
      return 3;
    },
    viHeight() {
      var sw = parseInt(this.screenWidth, 10) || 0;
      if (sw <= 0) return 135;
      var cols = this.gridCols || 3;
      var sidebarWidth = 220;
      var contentPaddingLR = 40;
      var gap = 12;
      var contentW = sw - sidebarWidth - contentPaddingLR;
      if (contentW <= 0) return 135;
      var cardW = (contentW - gap * (cols - 1)) / cols;
      if (cardW <= 0) return 135;
      var h = Math.round(cardW * 9 / 16);
      if (!h || h < 80) return 135;
      return h;
    },
    videoRows() {
      var rows = [];
      var cols = this.gridCols; // 一排3个
      var vids = this.filteredVideos;
      for (var i = 0; i < vids.length; i += cols) {
        rows.push(vids.slice(i, i + cols));
      }
      return rows;
    },
    subscriptionStatusText() {
      if (!this.token) return '未输入激活码';
      return this.statusMessage || '扫描了解套餐信息';
    },
    subscriptionExpireText() {
      if (this.remainingDays > 0) {
        return '剩余 ' + this.remainingDays + ' 天' + (this.expiresAt ? '，到期时间 ' + this.expiresAt : '');
      }
      return this.expiresAt ? '到期时间 ' + this.expiresAt : '';
    }
  },

  created() {
    this.initBridge();
    this.refreshScreenSize();
  },

  mounted() {
    var self = this;
    
    // 启动开屏动画
    setTimeout(function() {
      self.splashBgAnimating = true; // 黑色遮罩逐渐隐藏，露出网格背景
      setTimeout(function() {
        self.splashAnimating = true; // 图标放大
        setTimeout(function() {
          self.splashFading = true; // 整个开屏层淡出
          setTimeout(function() {
            self.showSplash = false; // 移除开屏层
          }, 600); // 等待淡出结束
        }, 1000); // 图标停留时间
      }, 200); // 等待黑色遮罩隐藏 (由500ms缩短到200ms)
    }, 50);

    setTimeout(function() {
      self.initBridge();
      self.refreshScreenSize();
      setTimeout(function() {
        self.loadPreferences();
        self.loadAuthInfo();
        self.loadLevelOptions(0, '');
        if (self.selectedPaths.length > 0) {
          self.loadVideos();
        }
        if (self.token && self.serverUrl) {
          self.refreshActivationStatus(true);
        }
      }, 300);
    }, 100);
  },

  methods: {
    fullVideoName(name) {
      if (!name) return '';
      return String(name).replace(/\.[^/.]+$/, '');
    },
    formatVideoName(name) {
      if (!name) return '';
      // 先替换掉常见的视频后缀，加一层保险
      var cleanName = name.replace(/\.(mp4|webm|ogg|mov)$/i, '');
      
      // 再按"_"截取最后一段
      var parts = cleanName.split('_');
      var lastPart = parts[parts.length - 1] || '';
      
      // 兼容带有编码前缀的横线格式（如 "A0392-正文标题"）
      var dashParts = lastPart.split('-');
      lastPart = dashParts[dashParts.length - 1] || lastPart;

      // 兼容有点号但无下划线，或下划线后还有序号前缀的情况（如 "002.角度制与弧度制"）
      var dotParts = lastPart.split('.');
      return dotParts.length > 1 ? dotParts.pop() : lastPart;
    },

    videoRefKey(v) {
      var p = v && v.path ? String(v.path) : '';
      return 'videoNode_' + p.replace(/[^a-zA-Z0-9]/g, '_');
    },

    videoRefKeyByPath(path) {
      var p = path ? String(path) : '';
      return 'videoNode_' + p.replace(/[^a-zA-Z0-9]/g, '_');
    },

    scrollToLastWatchedIfAny() {
      var self = this;
      var key = self.selectedPaths.join('/');
      var lastPath = self.lastWatchedMap && self.lastWatchedMap[key] ? self.lastWatchedMap[key] : '';
      if (!lastPath) return;

      var run = function() {
        try {
          var refKey = self.videoRefKeyByPath(lastPath);
          var refs = self.$refs[refKey];
          var el = Array.isArray(refs) ? refs[0] : refs;
          if (!el) return;
          if (self.$page && self.$page.$dom && typeof self.$page.$dom.scrollToElement === 'function') {
            self.$page.$dom.scrollToElement(el, { offset: -20, animated: false });
          } else if (self.$refs.videoScroller && typeof self.$refs.videoScroller.scrollToElement === 'function') {
            self.$refs.videoScroller.scrollToElement(el, { animated: false });
          }
        } catch(e) {}
      };

      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function() { setTimeout(run, 60); });
      } else {
        setTimeout(run, 90);
      }
    },
    scrollToVideoByPath(path) {
      var self = this;
      if (!path) return;

      var run = function() {
        try {
          var refKey = self.videoRefKeyByPath(path);
          var refs = self.$refs[refKey];
          var el = Array.isArray(refs) ? refs[0] : refs;
          if (!el) return;
          if (self.$page && self.$page.$dom && typeof self.$page.$dom.scrollToElement === 'function') {
            self.$page.$dom.scrollToElement(el, { offset: -20, animated: true });
          } else if (self.$refs.videoScroller && typeof self.$refs.videoScroller.scrollToElement === 'function') {
            self.$refs.videoScroller.scrollToElement(el, { animated: true });
          }
        } catch(e) {}
      };

      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function() { setTimeout(run, 60); });
      } else {
        setTimeout(run, 90);
      }
    },
    selectSidebarVideo(video) {
      if (!video || !video.path) return;
      this.selectedVideoPath = video.path;
      if (this.searchKeyword) this.searchKeyword = '';
      this.scrollToVideoByPath(video.path);
    },
    onSearchInput(e) {
      this.searchKeyword = e.value || (e.target && e.target.value) || (e.detail && e.detail.value) || '';
    },
    initBridge() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridge = M;
          this.shell = M.Shell || (M.default && M.default.Shell) || M;
          if (M.Fetch) {
            // ★ 正太会员（2.0.90）：小说接口在 api.loliyc.com 门禁内，自动带 cookie
            this.Fetch = wrapSugarFetch(M.Fetch);
          }
          this.Dbase = M.Datas || M.Dbase || null;
        }
      } catch (e) {}
      this.ensureDeviceMac(true);
    },
    refreshScreenSize() {
      try {
        if (!this.shell || typeof this.shell.getScreenSize !== 'function') return;
        var s = this.shell.getScreenSize();
        if (!s) return;
        var w = parseInt(s.width, 10);
        var h = parseInt(s.height, 10);
        var r = parseInt(s.rotation, 10);
        if (!isNaN(w) && w > 0) this.screenWidth = w;
        if (!isNaN(h) && h > 0) this.screenHeight = h;
        if (!isNaN(r)) this.screenRotation = r;
      } catch (e) {}
    },

    loadPreferences() {
      if (!this.Dbase) return;
      try {
        var paths = this.Dbase.read('onion_last_paths');
        if (paths && Array.isArray(paths)) {
          this.selectedPaths = paths;
        }
        var watched = this.Dbase.read('onion_last_watched');
        if (watched && typeof watched === 'object') {
          this.lastWatchedMap = watched;
        }
      } catch(e) {}
    },

    savePreferences() {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('onion_last_paths', this.selectedPaths);
        this.Dbase.write('onion_last_watched', this.lastWatchedMap);
      } catch(e) {}
    },

    isLastWatched(v) {
      var key = this.selectedPaths.join('/');
      return this.lastWatchedMap[key] === v.path;
    },

    loadAuthInfo() {
      if (!this.Dbase) return;
      try {
        var c = this.Dbase.read('onion_credentials');
        if (c && c.token) this.token = c.token;
      } catch (e) {}
    },

    saveAuthInfo() {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('onion_credentials', { token: this.token });
      } catch (e) {}
    },

    resText(r) {
      if (r.text && typeof r.text === 'function') return r.text();
      return r.body || r._body || '';
    },

    maskToken(value) {
      var text = String(value || '');
      if (text.length <= 14) return text;
      return text.substring(0, 4) + '...' + text.substring(text.length - 4);
    },

    normalizeMac(value) {
      var text = String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (text.length !== 12) return text;
      return text.replace(/(.{2})(?=.)/g, '$1:');
    },

    ensureDeviceMac(isSilent) {
      var self = this;
      return new Promise(function(resolve) {
        try {
          if (self.deviceMac) {
            resolve(self.deviceMac);
            return;
          }
          if (!self.shell || typeof self.shell.getWlan0Address !== 'function') {
            if (!isSilent) self.authTipText = '当前设备暂不支持读取 MAC';
            resolve('');
            return;
          }
          var mac = self.normalizeMac(self.shell.getWlan0Address());
          self.deviceMac = mac;
          if (!mac && !isSilent) self.authTipText = '无法获取设备 MAC';
          resolve(mac);
        } catch (e) {
          if (!isSilent) self.authTipText = '读取设备 MAC 失败';
          resolve('');
        }
      });
    },

    applyStatus(data) {
      if (!data) {
        this.isValidated = false;
        this.remainingDays = 0;
        this.expiresAt = '';
        this.statusCode = '';
        this.statusMessage = '';
        return;
      }
      this.statusCode = data.status || '';
      this.statusMessage = data.message || '';
      this.remainingDays = parseInt(data.remaining_days, 10) || 0;
      this.expiresAt = data.expires_at || '';
      this.isValidated = !!(data.status === 'activated' && data.valid && data.mac_matched !== false);
    },

    fetchJson(url, options) {
      var p = this.Fetch.fetch(url, options || { method: 'GET', timeout: 10 });
      return p.then((res) => {
        var text = this.resText(res);
        var data = typeof text === 'string' ? JSON.parse(text) : text;
        return { res: res, data: data };
      });
    },

    async openTokenKeyboard() {
      var input = await openKeyboard(this.token || '');
      if (input === null) return;
      this.token = String(input || '').trim();
      this.applyStatus(null);
    },

    doLogout() {
      this.isValidated = false;
      this.selectedPaths = [];
      this.token = '';
      this.applyStatus(null);
      if (this.Dbase) {
        try {
          if (typeof this.Dbase.remove === 'function') {
            this.Dbase.remove('onion_credentials');
          } else {
            this.Dbase.write('onion_credentials', null);
          }
        } catch (e) {}
      }
    },

    openAuthModal() {
      this.showAuthModal = true;
      this.authTipText = '';
      this.ensureDeviceMac(true);
      if (this.token) this.refreshActivationStatus(true);
    },

    closeAuthModal() {
      this.showAuthModal = false;
    },

    refreshActivationStatus(isSilent) {
      if (!this.Fetch) {
        if (!isSilent) this.authTipText = '环境未准备好';
        return Promise.resolve(false);
      }
      if (!this.serverUrl || !this.token) {
        this.applyStatus(null);
        if (!isSilent) this.authTipText = '请输入激活码';
        return Promise.resolve(false);
      }

      return this.ensureDeviceMac(true).then((mac) => {
        this.isVerifying = true;
        if (!isSilent) this.authTipText = '查询状态中...';
        var url = this.serverUrl + '/api/token/check?key=' + encodeURIComponent(this.token);
        if (mac) url += '&mac=' + encodeURIComponent(mac);
        return this.fetchJson(url, { method: 'GET', timeout: 10 }).then(({ res, data }) => {
          this.isVerifying = false;
          if (res.ok) {
            this.applyStatus(data);
            if (!isSilent) this.authTipText = data && data.message ? data.message : '状态已更新';
            return !!this.isValidated;
          }
          if (!isSilent) this.authTipText = 'HTTP ' + res.status;
          return false;
        }).catch((err) => {
          this.isVerifying = false;
          if (!isSilent) this.authTipText = err.message || String(err);
          return false;
        });
      });
    },

    activateAndSaveKey() {
      if (!this.Fetch) {
        this.authTipText = '环境未准备好';
        return;
      }
      if (!this.serverUrl || !this.token) {
        this.authTipText = '请输入激活码';
        return;
      }

      this.ensureDeviceMac(false).then((mac) => {
        if (!mac) return;
        this.isVerifying = true;
        this.authTipText = '激活中...';
        this.fetchJson(this.serverUrl + '/api/token/activate', {
          method: 'POST',
          timeout: 10,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ key: this.token, mac: mac })
        }).then(({ res, data }) => {
          this.isVerifying = false;
          if (res.ok && data && data.success) {
            this.applyStatus(data);
            this.saveAuthInfo();
            this.authTipText = data.message || '激活成功';
          } else {
            var detail = data && (data.detail || data.message) ? (data.detail || data.message) : ('HTTP ' + res.status);
            this.applyStatus(data);
            this.authTipText = detail;
          }
        }).catch((err) => {
          this.isVerifying = false;
          this.authTipText = err.message || String(err);
        });
      });
    },

    openPurchaseLink() {
      var url = 'https://www.afdian.com/item/cf5e037e6cb911f1a58b52540025c377';
      this.authTipText = '购买链接：' + url;
    },

    ensureActivatedForPlayback() {
      if (!this.token) {
        this.showAuthModal = true;
        this.authTipText = '请输入激活码后再播放';
        return Promise.resolve(false);
      }
      return this.ensureDeviceMac(false).then((mac) => {
        if (!mac) {
          this.showAuthModal = true;
          return false;
        }
        return this.refreshActivationStatus(true).then((ok) => {
          if (!ok) {
            this.showAuthModal = true;
            this.authTipText = this.statusMessage || '当前激活码不可播放';
            return false;
          }
          return true;
        });
      });
    },

    verifyAndSaveToken() {
      this.activateAndSaveKey();
    },

    verifyToken(isSilent) {
      return this.refreshActivationStatus(isSilent);
    },

    // 级联选择器逻辑
    openCascader() {
      this.showCascader = true;
      // 初始化选中态为当前实际选中态
      for (var i = 0; i < 4; i++) {
        this.tempSelected.splice(i, 1, this.selectedPaths[i] || '');
      }
      if (this.optionsLevel0.length === 0) {
        this.loadLevelOptions(0, '');
      }
    },

    closeCascader() {
      this.showCascader = false;
    },

    selectTempLevel(levelIndex, name) {
      this.tempSelected.splice(levelIndex, 1, name);
      console.log('selectTempLevel - tempSelected after splice:', JSON.stringify(this.tempSelected));
      // 清空后续层级的选择和数据
      for (var i = levelIndex + 1; i < 4; i++) {
        this.tempSelected.splice(i, 1, '');
        if (i === 1) this.optionsLevel1 = [];
        if (i === 2) this.optionsLevel2 = [];
        if (i === 3) this.optionsLevel3 = [];
      }
      
      // 加载下一层级，最后一层直接确认
      if (levelIndex < 3) {
        var currentPath = this.tempSelected.slice(0, levelIndex + 1).join('/');
        console.log('selectTempLevel - currentPath for next level:', currentPath);
        this.loadLevelOptions(levelIndex + 1, currentPath);
      } else {
        this.confirmCascader();
      }
    },

    confirmCascader() {
      // 如果四级没有选全，给个提示
      if (!this.tempSelected[3]) {
        // 允许不选全，只要选了就行
      }
      // 过滤掉空选项
      this.selectedPaths = this.tempSelected.filter(Boolean);
      this.savePreferences();
      this.showCascader = false;
      this.loadVideos();
    },

    loadLevelOptions(levelIndex, parentPath) {
      console.log('loadLevelOptions - called with levelIndex:', levelIndex, 'parentPath:', parentPath);
      if (!this.Fetch) return;
      this.isLoading = true;
      
      var cleanPath = parentPath.replace(/^\/+|\/+$/g, '');
      var encodedPath = cleanPath ? cleanPath.split('/').map(function(s) { return encodeURIComponent(s); }).join('/') : '';
      var url = this.serverUrl + '/api/folders/' + encodedPath;
      console.log('loadLevelOptions - requesting URL:', url);
      
      var p = this.Fetch.fetch(url, { method: 'GET', timeout: 10 });
      p.then((res) => {
        this.isLoading = false;
        if (res.ok) {
          var text = this.resText(res);
          var data = typeof text === 'string' ? JSON.parse(text) : text;
          if (data && data.items) {
            var dirs = data.items.filter((item) => item.is_dir);
            if (levelIndex === 0) this.optionsLevel0 = dirs;
            if (levelIndex === 1) this.optionsLevel1 = dirs;
            if (levelIndex === 2) this.optionsLevel2 = dirs;
            if (levelIndex === 3) this.optionsLevel3 = dirs;
          }
        }
      }).catch((err) => {
        this.isLoading = false;
        this.tipText = err.message || String(err);
      });
    },

    loadVideos() {
      if (!this.Fetch) return;
      if (this.selectedPaths.length === 0) return;
      
      this.isLoading = true;
      this.tipText = '';
      this.videos = [];
      this.selectedVideoPath = '';
      
      var currentPath = this.selectedPaths.join('/');
      var cleanPath = currentPath.replace(/^\/+|\/+$/g, '');
      var encodedPath = cleanPath ? cleanPath.split('/').map(function(s) { return encodeURIComponent(s); }).join('/') : '';
      var url = this.serverUrl + '/api/folders/' + encodedPath;
      
      var p = this.Fetch.fetch(url, { method: 'GET', timeout: 10 });
      p.then((res) => {
        this.isLoading = false;
        if (res.ok) {
          var text = this.resText(res);
          var data = typeof text === 'string' ? JSON.parse(text) : text;
          if (data && data.items) {
            this.videos = data.items.filter((item) => !item.is_dir && item.name.match(/\.(mp4|webm|ogg|mov)$/i));
            var key = this.selectedPaths.join('/');
            var lastPath = this.lastWatchedMap && this.lastWatchedMap[key] ? this.lastWatchedMap[key] : '';
            if (lastPath) {
              this.selectedVideoPath = lastPath;
            } else if (this.videos.length > 0 && this.videos[0].path) {
              this.selectedVideoPath = this.videos[0].path;
            }
            this.scrollToLastWatchedIfAny();
          }
        } else {
          this.tipText = '加载失败: HTTP ' + res.status;
        }
      }).catch((err) => {
        this.isLoading = false;
        this.tipText = err.message || String(err);
      });
    },

    cardBoxStyle(index) {
      var cols = this.gridCols || 3;
      var lastIndex = cols - 1;
      var margin = index % cols !== lastIndex ? '12px' : '0px';
      return { marginRight: margin };
    },

    clearPlayerContext() {
      if (!this.Dbase) return;
      try {
        this.Dbase.write('bili_player_context', null);
      } catch (e) {}
    },

    openPlayerWithCallback(video, playUrl) {
      if (typeof $falcon === 'undefined' || !$falcon || typeof $falcon.navTo !== 'function') {
        this.tipText = '播放器未准备好 ($falcon undefined)';
        return;
      }
      var title = (video && video.name ? video.name : '').replace(/\.[^/.]+$/, '');
      this.clearPlayerContext();
      
      $falcon.navTo('tools_video', { path: playUrl, title: title });
    },

    previewUrl(video) {
      if (!video || !video.path) return 'https://img.icons8.com/color/96/video.png';
      var cleanPath = video.path.replace(/^\/+|\/+$/g, '');
      var encodedPath = cleanPath.split('/').map(function(s) { return encodeURIComponent(s); }).join('/');
      return this.serverUrl + '/api/preview/' + encodedPath;
    },

    playVideo(video) {
      if (!video || !video.path) {
        this.tipText = '视频信息不完整';
        return;
      }

      this.ensureActivatedForPlayback().then((ok) => {
        if (!ok) return;

        var currentPathKey = this.selectedPaths.join('/');
        this.lastWatchedMap = Object.assign({}, this.lastWatchedMap);
        this.lastWatchedMap[currentPathKey] = video.path;
        this.savePreferences();

        var cleanPath = video.path.replace(/^\/+|\/+$/g, '');
        var encodedPath = cleanPath.split('/').map(function(s) { return encodeURIComponent(s); }).join('/');
        var playUrl = this.serverUrl + '/api/video/' + encodedPath
          + '?key=' + encodeURIComponent(this.token)
          + '&mac=' + encodeURIComponent(this.deviceMac);

        this.openPlayerWithCallback(video, playUrl);
      });
    }
  }
};
</script>

<style scoped>
.onion-page {
  width: 100%;
  height: 100%;
  background-color: #f7f7f8;
  position: relative;
}

/* ========== 开屏动画 ========== */
.splash-screen {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: #121A2E;
  justify-content: center;
  align-items: center;
  z-index: 999;
  opacity: 1;
  transition-property: opacity;
  transition-duration: 800ms;
  transition-timing-function: cubic-bezier(0.25, 0.1, 0.25, 1);
}

.splash-fade-out {
  opacity: 0;
}

.splash-bg {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: #fcfcfc;
  /* 黑色遮罩遮挡效果，初始透明度为0，逐渐变到0.95 */
  opacity: 0;
  transition-property: opacity;
  transition-duration: 400ms;
  transition-timing-function: cubic-bezier(0.25, 0.1, 0.25, 1);
}

.splash-bg-anim {
  opacity: 0.95;
}

.splash-icon-wrapper {
  opacity: 0;
  width: 200px;
  height: 200px;
  justify-content: center;
  align-items: center;
  transition-property: opacity;
  transition-duration: 600ms;
  transition-timing-function: cubic-bezier(0.25, 0.1, 0.25, 1);
}

.splash-icon-anim-opacity {
  opacity: 1;
}

.splash-icon {
  width: 120px;
  height: 120px;
  transform: scale(0.8);
  transition-property: transform;
  transition-duration: 600ms;
  transition-timing-function: cubic-bezier(0.25, 0.1, 0.25, 1);
}

.splash-icon-anim-scale {
  transform: scale(1.15);
}

/* ========== 主界面布局 ========== */
.main-layout {
  width: 100%;
  height: 100%;
  flex-direction: row;
}

/* ========== 左侧目录栏 ========== */
.sidebar {
  width: 220px;
  height: 100%;
  background-color: #F7FAFF;
  border-right-width: 1px;
  border-right-color: rgba(0, 0, 0, 0.05);
  padding: 20px 16px;
  /* 阴影效果 */
  box-shadow: 2px 0 8px rgba(0,0,0,0.02);
}

.sidebar-header {
  flex-direction: row;
  align-items: center;
  margin-bottom: 24px;
}

.sidebar-title {
  font-size: 14px;
  font-weight: bold;
  color: #333333;
  lines: 1;
  text-overflow: ellipsis;
  white-space: nowrap; letter-spacing: 1px;}

.sidebar-title-last {
  font-size: 14px;
  font-weight: bold;
  color: #333333;
  flex: 1;
  text-align: left;
  lines: 1;
  text-overflow: ellipsis;
  white-space: nowrap; letter-spacing: 1px;}

.header-arrow {
  width: 16px;
  height: 16px;
  margin: 0 4px;
}

.sidebar-spacer {
  flex: 1;
}

.sidebar-video-list {
  flex: 1;
  width: 100%;
  padding-right: 6px;
}

.sv-empty {
  padding: 8px 0;
}

.sv-empty-txt {
  font-size: 12px;
  color: #999999;
}

.sv-item {
  padding: 8px 10px;
  border-radius: 10px;
  margin-bottom: 6px;
}

.sv-item:active {
  opacity: 0.8;
}

.sv-item-active {
  background-color: rgba(10, 132, 255, 0.12);
}

.sv-txt {
  font-size: 12px;
  color: #333333;
  lines: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sv-txt-active {
  color: #2BD4B0;
  font-weight: bold;
}

.sidebar-status {
  margin-top: 20px;
}

.status-txt {
  font-size: 12px;
  color: #888888;
}

.status-error {
  font-size: 12px;
  color: #ff4d4f;
}

/* ========== 右侧内容区 ========== */
.content-area {
  flex: 1;
  height: 100%;
  padding: 16px 20px 0;
  background-color: #fcfcfc;
}

.content-header {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  height: 32px;
}

.search-box {
  flex: 1;
  height: 30px;
  background-color: #f0f0f0;
  border-radius: 18px;
  padding: 0 16px;
  margin-right: 16px;
  justify-content: center;
}

.search-input {
  flex: 1;
  height: 30px;
  font-size: 13px;
  color: #333333;
  background-color: transparent;
  border-width: 0;
  outline: none;
}

.auth-btn {
  background-color: rgba(10, 132, 255, 0.1);
  padding: 6px 14px;
  border-radius: 18px;
}

.auth-btn:active {
  opacity: 0.7;
}

.auth-btn-txt {
  font-size: 13px;
  color: #2BD4B0;
  font-weight: bold;
}

.video-scroller {
  flex: 1;
  width: 100%;
}

/* 视频卡片行 */
.vrow {
  flex-direction: row;
  margin-bottom: 16px;
}

.vc {
  flex: 1;
  background-color: #F7FAFF;
  border-radius: 10px;
  border-width: 1px;
  border-color: rgba(0, 0, 0, 0.45);
  box-shadow: 0 0 8px rgba(0,0,0,0.1);
  overflow: hidden;
}

.vc:active {
  opacity: 0.8;
  transform: scale(0.98);
}

.vph {
  background-color: transparent;
  border-width: 0;
  box-shadow: none;
}

.vi {
  width: 100%;
  height: 135px;
  background-color: #f0f0f0;
}

.vi-box {
  position: relative;
}

.vb {
  padding: 12px 10px;
}

.vt {
  font-size: 13px;
  color: #333333;
  lines: 1;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 18px;
}

.empty-box {
  width: 100%;
  height: 200px;
  justify-content: center;
  align-items: center;
}

.empty-txt {
  font-size: 14px;
  color: #999999;
}

.last-watched-badge {
  position: absolute;
  top: 0;
  right: 0;
  background-color: #e91e63;
  padding: 4px 6px;
  border-bottom-left-radius: 6px;
  border-top-right-radius: 6px;
  z-index: 10;
}

.badge-txt {
  color: #F7FAFF;
  font-size: 10px;
  font-weight: bold;
}

/* ========== 级联选择弹窗 ========== */
.modal-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(4, 8, 20, 0.4);
  justify-content: center;
  align-items: center;
  z-index: 1000;
}

.cascader-card {
  width: 100%;
  height: 80%;
  background-color: #F7FAFF;
  border-radius: 0px;
  box-shadow: 0 8px 30px rgba(0,0,0,0.15);
  overflow: hidden;
}

.cascader-cols {
  flex: 1;
  flex-direction: row;
  padding-left: 20px;
  padding-right: 20px;
}

.cascader-col {
  border-right-width: 0px;
  background-color: #fafafa;
}

.cascader-item {
  padding: 14px 8px;
}

.cascader-item:active {
  background-color: #f0f0f0;
}

.item-active {
  background-color: #F7FAFF;
}

.item-txt {
  font-size: 14px;
  color: #666666;
  text-align: center;
}

.txt-active {
  color: #2BD4B0;
  font-weight: bold;
}

.cascader-empty {
  padding: 20px;
  align-items: center;
}

.c-empty-txt {
  font-size: 12px;
  color: #aaaaaa;
}



.btn-confirm {
  background-color: #2BD4B0;
  padding: 8px 24px;
  border-radius: 20px;
}

.btn-confirm:active {
  opacity: 0.8;
}

.btn-confirm-txt {
  font-size: 14px;
  color: #F7FAFF;
  font-weight: bold;
}

/* ========== 订阅配置弹窗 ========== */
.auth-modal {
  width: 500px;
  background-color: #F7FAFF;
  border-radius: 18px;
  padding: 24px;
  flex-direction: row;
  align-items: flex-start;
}

.auth-modal-left {
  flex: 1;
  padding-right: 20px;
  border-right-width: 1px;
  border-right-color: #eeeeee;
  justify-content: center;
  align-items: center;
}

.auth-qrcode {
  width: 180px;
  height: 180px;
}

.auth-modal-right {
  flex: 1.2;
  padding-left: 20px;
  justify-content: center;
}

.auth-status-box {
  width: 100%;
  background-color: #f7f9fc;
  border-radius: 14px;
  padding: 12px;
  margin-bottom: 12px;
}

.auth-status-main {
  font-size: 14px;
  color: #1f1f1f;
  font-weight: bold;
}

.auth-status-sub {
  font-size: 12px;
  color: #666666;
  margin-top: 4px;
}

.auth-input-box {
  width: 100%;
  margin-bottom: 12px;
}

.auth-label {
  font-size: 12px;
  color: #666666;
  margin-bottom: 8px;
}

.auth-input {
  width: 100%;
  height: 44px;
  background-color: #f5f5f5;
  border-radius: 10px;
  justify-content: center;
  padding: 0 12px;
}

.auth-input:active {
  background-color: #ebebeb;
}

.auth-input-txt {
  font-size: 14px;
  color: #333333;
}

.auth-placeholder {
  color: #999999;
}

.auth-tip {
  width: 100%;
  font-size: 12px;
  color: #ff4d4f;
  margin-bottom: 16px;
}

.auth-actions {
  flex-direction: row;
  width: 100%;
  justify-content: space-between;
  margin-top: 10px;
}

.auth-btn-cancel {
  flex: 1;
  height: 40px;
  background-color: #f0f0f0;
  border-radius: 20px;
  justify-content: center;
  align-items: center;
  margin-right: 10px;
}

.auth-btn-cancel:active {
  opacity: 0.7;
}

.auth-btn-txt-cancel {
  font-size: 14px;
  color: #666666;
}

.auth-btn-save {
  flex: 1;
  height: 40px;
  background-color: #2BD4B0;
  border-radius: 20px;
  justify-content: center;
  align-items: center;
  margin-left: 10px;
}

.auth-btn-save:active {
  opacity: 0.7;
}

.auth-btn-txt-save {
  font-size: 14px;
  color: #F7FAFF;
  font-weight: bold;
}


/* ===== Ztai onion v2 ===== */
/* --- 品牌条（Ztai v2 统一顶栏） --- */
.zt-brand-inline { color: #9DF2DA; font-size: 12px; font-weight: bold; letter-spacing: 2px; margin-right: 10px; }
/* 页面底：深夜海军蓝 → 深海青 渐变（原浅色主题整体转深色玻璃风） */
.onion-page { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%); }
.splash-screen { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 100%); }
.splash-bg { background-color: #0B1C2A; }
/* 左侧教材栏 */
.sidebar { background-color: #0A1224; border-right-width: 1px; border-right-color: rgba(157, 242, 218, 0.10); }
.sidebar-header { border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.08); }
.sidebar-title { color: #E6EEFC; }
.sidebar-title-last { color: #9DF2DA; }
.sv-empty-txt { color: #8C9AB4; }
.sv-item { border-radius: 12px; }
.sv-item:active { background-color: #121A2E; }
.sv-item-active { background-color: rgba(43, 212, 176, 0.14); }
.sv-txt { color: #A9B8D4; }
.sv-txt-active { color: #9DF2DA; }
.status-txt { color: #8C9AB4; }
.status-error { color: #FF6B61; }
/* 右侧内容区 */
.content-area { background-color: transparent; }
.search-box { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 16px; }
.search-input { color: #E6EEFC; }
.auth-btn { background-color: rgba(124, 156, 245, 0.16); border-width: 1px; border-color: rgba(124, 156, 245, 0.34); }
.auth-btn:active { background-color: rgba(124, 156, 245, 0.26); }
.auth-btn-txt { color: #A5B8FF; }
/* 视频卡片 */
.vc { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.vph { background-color: transparent; border-width: 0; }
.vi { background-color: #16203A; }
.vt { color: #E6EEFC; }
.empty-txt { color: #8C9AB4; }
.last-watched-badge { background-color: #FF6B61; border-bottom-left-radius: 8px; border-top-right-radius: 8px; }
.badge-txt { color: #2A0B09; }
/* 目录选择弹窗 */
.modal-overlay { background-color: rgba(4, 8, 20, 0.72); }
.cascader-card { background-color: #0A1224; background-image: linear-gradient(150deg, #0A1730 0%, #0C2030 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.cascader-col { background-color: transparent; }
.cascader-item:active { background-color: #121A2E; }
.item-active { background-color: #16203A; }
.item-txt { color: #A9B8D4; }
.txt-active { color: #9DF2DA; }
.c-empty-txt { color: #8C9AB4; }
.btn-confirm { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-radius: 20px; }
.btn-confirm-txt { color: #06251F; }
/* 订阅 / 授权弹窗 */
.auth-modal { background-color: #121A2E; background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.auth-modal-left { border-right-width: 1px; border-right-color: rgba(157, 242, 218, 0.10); }
.auth-status-box { background-color: #16203A; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.auth-status-main { color: #E6EEFC; }
.auth-status-sub { color: #8C9AB4; }
.auth-label { color: #8C9AB4; }
.auth-input { background-color: #0E1626; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 12px; }
.auth-input:active { background-color: #16203A; }
.auth-input-txt { color: #E6EEFC; }
.auth-placeholder { color: #5E6E8C; }
.auth-tip { color: #FF6B61; }
.auth-btn-cancel { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 20px; }
.auth-btn-txt-cancel { color: #8C9AB4; }
.auth-btn-save { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-radius: 20px; }
.auth-btn-txt-save { color: #06251F; }
/* 标题字距收口 */
.sidebar-title { letter-spacing: 1px; }
</style>
