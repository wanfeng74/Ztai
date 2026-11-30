<template>
  <div class="app">
    <!-- 左侧：对话列表 -->
    <div class="sidebar" v-if="!sideCollapsed">
      <!-- ===== Ztai v2 品牌条 ===== -->
      <div class="zt-brandbar">
        <text class="zt-brand">Ztai</text>
        <div class="zt-brand-sp"></div>
        <text class="zt-brand-page">AI 酒馆</text>
      </div>
      <div class="side-header">
        <div style="flex-direction: row; align-items: center;">
          <div class="hdr-btn hdr-btn-accent" @click="openSettingsModal" style="margin-left: 0; margin-right: 6px;">
            <text class="hdr-btn-t hdr-btn-t-accent">设</text>
          </div>
          <div class="hdr-btn hdr-btn-ter" @click="showPresetPanel = true" style="margin-left: 0; margin-right: 6px;">
            <text class="hdr-btn-t">预</text>
          </div>
        </div>
        <div class="side-btns">
          <div class="hdr-btn" @click="createNewChat">
            <text class="hdr-btn-t">+</text>
          </div>
          <div class="hdr-btn" @click="sideCollapsed = true">
            <text class="hdr-btn-t"><</text>
          </div>
        </div>
      </div>

      <!-- 模型选择器 -->
      <div class="model-section">
        <div class="model-cur" @click="showModelPanel = !showModelPanel">
          <div class="model-dot"></div>
          <text class="model-cur-t">{{ currentModelName }}</text>
          <text class="model-arr">{{ showModelPanel ? '▲' : '▼' }}</text>
        </div>
        <div v-if="showModelPanel" class="model-list-wrap">
          <scroller class="model-list-scroll">
            <div v-if="modelLoading" class="model-loading">
              <text class="model-loading-t">扫描节点...</text>
            </div>
            <div v-for="(m, mIdx) in modelList" :key="'mdl-'+mIdx"
                 :class="['mdl-item', m.id === model ? 'mdl-active' : '']"
                 @click="selectModel(m)">
              <text :class="['mdl-name', m.id === model ? 'text-accent' : '']">{{ m.name || m.id }}</text>
            </div>
            <div v-if="!modelLoading && modelList.length === 0" class="model-loading">
              <text class="model-loading-t">无可用模型</text>
            </div>
          </scroller>
          <div class="mdl-refresh" @click="fetchModels">
            <text class="mdl-refresh-t">刷新节点</text>
          </div>
        </div>
      </div>

      <scroller class="side-scroll">
        <div v-for="(chat, ci) in chatList" :key="'cl-'+chat.id"
             :class="['cl-item', isCurrentChat(chat) ? 'cl-active' : '']">
          <div class="cl-body" @click="switchChat(chat)">
            <div class="cl-row1">
              <text :class="['cl-name', isCurrentChat(chat) ? 'text-accent' : '']">{{ chat.name }}</text>
              <text class="cl-time">{{ fmtRelative(chat.lastTime) }}</text>
            </div>
            <text class="cl-preview">{{ chat.lastMsg || '...' }}</text>
            <text v-if="isSessionRunning(chat.id)" class="cl-run">● 生成中</text>
          </div>
          <div class="cl-del" @click="deleteChat(chat)">
            <text class="cl-del-t" style="pointer-events: none;">×</text>
          </div>
        </div>
        <div v-if="chatList.length === 0" class="side-empty">
          <text class="side-empty-t">暂无时间线</text>
        </div>
      </scroller>
    </div>

    <!-- 中间：聊天主区 -->
    <div class="chat-zone">
      <div class="chat-main">
        <scroller class="msg-scroll" ref="msgScroll">
          <div v-if="messages.length === 0" class="welcome">
            <text class="welcome-t1">AI 酒馆</text>
            <text class="welcome-t2">准备好开启新的故事了吗？</text>
          </div>

          <div class="msg-list">
            <div v-for="item in messageViews" :key="item.key"
                 :ref="'msgNode'+item.index"
                 :class="['msg-row', item.role === 'user' ? 'msg-row-r' : 'msg-row-l']">
              <div :class="['msg-bbl', item.role === 'user' ? 'bbl-u' : 'bbl-a', selectedMsgIndex === item.index ? 'bbl-sel' : '']"
                   @click="onMsgTap(item.index)">
                <div v-if="item.reasoning" class="msg-think">
                  <template v-if="reasoningDisplayEnabled">
                    <text class="msg-think-label">思考</text>
                    <text class="msg-think-t">{{ item.reasoning }}</text>
                  </template>
                  <template v-else>
                    <text class="msg-think-summary">{{ item.reasoningSummary }}</text>
                  </template>
                </div>
                <template v-for="(p, pi) in item.parsedParts">
                  <text v-if="p.type === 'text'" :key="'pt'+pi" :class="['msg-txt', item.role === 'user' ? 'txt-u' : 'txt-a']">{{ p.text }}</text>
                  <image v-else-if="p.type === 'image'" :key="'pi'+pi" class="msg-img" :src="p.src" resize="cover"></image>
                </template>
              </div>
            </div>

            <div v-if="isLoading && !streamHasContent" class="typing-row">
              <text class="typing-t">正在编织命运的纺线...</text>
            </div>
          </div>
          <div ref="bottomAnchor" style="height:2px;"></div>
        </scroller>
      </div>

      <!-- 输入栏 -->
      <div class="input-bar-wrap">
        <div class="img-preview-bar" v-if="pendingImages.length > 0">
          <div v-for="(img, ii) in pendingImages" :key="'pimg-'+ii" class="img-preview-item">
            <image class="img-preview-thumb" :src="img"></image>
            <div class="img-preview-del" @click="removePendingImage(ii)">
              <text class="img-preview-del-t">×</text>
            </div>
          </div>
        </div>
        <div class="input-bar">
          <div class="ibtn" @click="scrollToBottom(true)">
            <text class="ibtn-t">置底</text>
          </div>
          <div class="inp-field" @click="openKeyboard('input')">
            <text class="inp-ph" v-if="!inputText">{{ editingIndex !== null ? '正在重写命运...' : '输入你的行动或对话...' }}</text>
            <text class="inp-val" v-if="inputText">{{ inputText }}</text>
          </div>
          <div class="inp-btns">
            <div class="ibtn" @click="openGallery">
              <text class="ibtn-t">图片</text>
            </div>
            <div class="ibtn" @click="clearInput" v-if="inputText || pendingImages.length > 0">
              <text class="ibtn-t">清空</text>
            </div>
            <div class="ibtn" @click="regenerate" v-if="canRegenerate && !isLoading">
              <text class="ibtn-t regen-t">重抽</text>
            </div>
            <div class="ibtn" @click="stopStream" v-if="isLoading">
              <text class="ibtn-t stop-t">打断</text>
            </div>
            <div :class="['send-btn', canSend ? 'send-on' : '']" @click="sendMessage">
              <text :class="['send-t', canSend ? 'send-t-on' : '']">发送</text>
            </div>
          </div>
        </div>
      </div>

      <!-- 侧边栏展开悬浮按钮 -->
      <div v-if="sideCollapsed" class="side-expand-hit" @click="sideCollapsed = false">
        <div class="side-expand-btn">
          <text class="hdr-btn-t">=</text>
        </div>
      </div>
    </div>

    <!-- 右侧：操作面板 -->
    <div class="ops">
      <scroller class="ops-scroll">
        <div class="ops-section" v-if="selectedMsgIndex === null">
          <text class="ops-sec-title">记忆锚点</text>
          <scroller class="nav-scroll">
            <div v-for="item in messageViews" :key="'nav-'+item.index"
                 :class="['nav-item', selectedMsgIndex === item.index ? 'nav-active' : '']"
                 @click="scrollToMsg(item.index)">
              <div :class="['nav-dot', item.role === 'user' ? 'nav-dot-u' : 'nav-dot-a']"></div>
              <text class="nav-text">{{ item.displayText.slice(0, 15) || '...' }}</text>
            </div>
          </scroller>
        </div>

        <div class="ops-section" v-if="selectedMsgIndex !== null && selectedMessageView">
          <text class="ops-sec-title">节点操作 #{{ selectedMsgIndex }}</text>
          <div class="ops-sel-preview">
            <text class="ops-sel-role">{{ selectedMessageView.role === 'user' ? '你' : 'AI' }}</text>
            <text class="ops-sel-text">{{ selectedMessageView.displayText.slice(0, 40) }}...</text>
          </div>
          <div class="ops-action-btns">
            <div class="ops-abtn" @click="copyMessage">
              <text class="ops-abtn-t">复制</text>
            </div>
            <div class="ops-abtn" @click="editMessage(selectedMsgIndex)">
              <text class="ops-abtn-t">编辑</text>
            </div>
            <div class="ops-abtn ops-abtn-red" @click="deleteMessage(selectedMsgIndex)">
              <text class="ops-abtn-t-red">抹除</text>
            </div>
          </div>
          <div class="ops-fork-btn" @click="saveAsPreset(selectedMsgIndex)">
            <text class="ops-fork-t">★ 截止到此消息保存为预设</text>
          </div>
          <div class="ops-fork-btn" @click="forkChatAtSelected">
            <text class="ops-fork-t">⑂ 截到此处创建副本</text>
          </div>
          <div class="ops-cancel" @click="selectedMsgIndex = null">
            <text class="ops-cancel-t">取消选中</text>
          </div>
        </div>
      </scroller>
    </div>

    <!-- 核心设置悬浮卡片 -->
    <div class="modal-mask" v-if="showSettings">
      <div class="modal-card">
        <text class="modal-title">核心设置</text>
        <scroller class="modal-body">
          <text class="modal-label">正太云账号</text>
          <div class="modal-input" @click="gotoSettingsLogin">
            <text class="modal-input-t" v-if="cloudLoggedIn">{{ cloudNick || '已登录' }} · 余额 {{ cloudMoney }} 砂糖 · 点击管理</text>
            <text class="modal-input-t" v-else style="color: #ffb3c0;">未登录 · 点击去设置页登录</text>
          </div>

          <text class="modal-label">云端同步（stc.loliyc.com）</text>
          <div style="flex-direction: row;">
            <div class="modal-input" style="flex: 1; margin-right: 8px;" @click="manualSync">
              <text class="modal-input-t" v-if="cloudSyncState === 'syncing'">同步中...</text>
              <text class="modal-input-t" v-else-if="cloudSyncText">{{ cloudSyncText }}</text>
              <text class="modal-input-t" v-else>未同步</text>
            </div>
            <div class="modal-input" style="width: 88px;" @click="manualSync">
              <text class="modal-input-t" :style="{ color: cloudSyncState === 'offline' || cloudSyncState === 'error' ? '#ffb3c0' : '#9DF2DA' }">立即同步</text>
            </div>
          </div>

          <div style="flex-direction: row; margin-top: 12px;">
            <div style="flex: 1; margin-right: 10px;">
              <text class="modal-label">总消息保留数</text>
              <div class="modal-input" @click="openKeyboard('totalRetention')">
                <text class="modal-input-t">{{ totalRetention }}</text>
              </div>
            </div>
            <div style="flex: 1;">
              <text class="modal-label">思维链保持数</text>
              <div class="modal-input" @click="openKeyboard('cotRetention')">
                <text class="modal-input-t">{{ cotRetention }}</text>
              </div>
            </div>
          </div>
          <div class="settings-toggle-row" @click="toggleReasoningDisplay">
            <div class="settings-toggle-copy">
              <text class="settings-toggle-title">显示思维链</text>
              <text class="settings-toggle-desc">{{ reasoningDisplayEnabled ? '已开启，显示当前思维链内容' : '已关闭，仅显示 Thinking 摘要' }}</text>
            </div>
            <div :class="['toggle', reasoningDisplayEnabled ? 'toggle-on' : 'toggle-off']">
              <div :class="['toggle-thumb', reasoningDisplayEnabled ? 'toggle-thumb-on' : '']"></div>
            </div>
          </div>
          <div class="settings-toggle-row" @click="toggleNormalizeThinkTags">
            <div class="settings-toggle-copy">
              <text class="settings-toggle-title">思维链标签归一</text>
              <text class="settings-toggle-desc">{{ normalizeThinkTagsEnabled ? '已开启，非标准思维链标签自动转为标准 think 标签' : '已关闭，按模型原文保留思维链标签' }}</text>
            </div>
            <div :class="['toggle', normalizeThinkTagsEnabled ? 'toggle-on' : 'toggle-off']">
              <div :class="['toggle-thumb', normalizeThinkTagsEnabled ? 'toggle-thumb-on' : '']"></div>
            </div>
          </div>
          <text class="modal-hint" style="text-align: left; color: #8C9AB4;">-1 表示不限制。保持数仅限最近 n 条保留思维链。归一不影响正文，只统一思维链包裹标签。</text>

          <text class="modal-label" style="margin-top: 14px;">数据迁移</text>
          <div class="modal-input" @click="importFromMediaApp">
            <text class="modal-input-t">从 LoliMedia（媒体端）一键导入会话 / 配置 / 预设</text>
          </div>
          <text v-if="importStatus" class="modal-hint" style="text-align: left;">{{ importStatus }}</text>
        </scroller>
        <div class="modal-footer">
          <div class="modal-btn modal-btn-solid" @click="showSettings = false">
            <text class="modal-btn-t modal-btn-t-solid">完 成</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 预设选择悬浮卡片 -->
    <div class="modal-mask" v-if="showPresetPanel">
      <div class="modal-card">
        <text class="modal-title">预设上下文</text>
        <scroller class="modal-body">
          <div :class="['mdl-item', currentPresetName === '' ? 'mdl-active' : '']"
               style="height: 40px;"
               @click="selectPreset('')">
            <text :class="['mdl-name', currentPresetName === '' ? 'text-accent' : '']">（空）</text>
          </div>
          <div v-for="(p, pi) in presets" :key="'pre-'+pi"
               :class="['mdl-item', currentPresetName === p.name ? 'mdl-active' : '']"
               style="height: 40px; flex-direction: row; align-items: center; justify-content: space-between;">
            <div style="flex: 1; height: 40px; justify-content: center;" @click="selectPreset(p.name)">
              <text :class="['mdl-name', currentPresetName === p.name ? 'text-accent' : '']">{{ p.name }}</text>
            </div>
            <div class="cl-del" @click="deletePreset(pi)">
              <text class="cl-del-t" style="pointer-events: none;">×</text>
            </div>
          </div>
          <div v-if="presets.length === 0" style="padding: 20px; align-items: center;">
            <text style="color: #8C9AB4; font-size: 12px;">暂无预设，选中消息后可保存</text>
          </div>
        </scroller>
        <div class="modal-footer">
          <div class="modal-btn" @click="showPresetPanel = false">
            <text class="modal-btn-t">关 闭</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 启动动画罩子（与小说/漫画页一致：图标 scale 弹出 + 整层淡出） -->
    <div v-if="bootCover" class="boot-cover" :style="{ opacity: bootCoverOpacity }">
      <image class="boot-icon" :src="require('../../res/desktop/ai5.png')" :style="{ transform: 'scale(' + bootIconScale + ')' }"></image>
    </div>
  </div>
</template>

<script>
import {
  STC_API_BASE_URL, STC_USER_INFO_URL, STC_SYNC_STATE_URL, STC_SYNC_PUSH_URL,
  AUTH_LOGIN_URL, LOGIN_SESSION_KEY,
  createChatImageUrl, openKeyboard, registerChunkBridge
} from '../../res/base.js';
import { clearDesktopActivity, markDesktopActivity } from '../../res/activity-status.js';

export default {
  onShow: function() {
    markDesktopActivity(this, 'apps_chats');
    try { this.onCloudPageShown(); } catch (e) {}
  },
  onHide: function() {
    try { this.flushCloudSync(); } catch (e) {}
    clearDesktopActivity(this, 'apps_chats');
  },
  onUnload: function() {
    try { this.flushCloudSync(); } catch (e) {}
    clearDesktopActivity(this, 'apps_chats');
    this.cleanupGallerySelection();
  },
  data: function() {
    return {
      bridge: null,
      Fetch: null,
      Dbase: null,
      shell: null,

      // 系统配置（云端模式：对话走 stc 网关，密钥 = 设置页登录的正太云 cookie）
      totalRetention: -1,
      cotRetention: -1,
      reasoningDisplayEnabled: true,
      normalizeThinkTagsEnabled: true,
      model: 'deepseek',
      showSettings: false,

      // 云端账号与同步状态
      cloudLoggedIn: false,
      cloudNick: '',
      cloudMoney: '',
      cloudSyncState: 'idle', // idle | syncing | offline | error
      cloudSyncText: '',

      messages: [],
      messageStore: {},
      chatList: [],
      currentChatId: '',
      chatCounter: 0,
      inputText: '',
      pendingImages: [],
      isLoading: false,
      // 千问式后台生成：生成任务按会话 id 挂在 sessionRuns，切会话只是换视图，
      // 任务继续往自己会话的 messageStore[sid] 写（streamAssistantIndex 是当前会话视图镜像）
      sessionRuns: {},
      importStatus: '',
      streamAssistantIndex: null,
      streamCleanupTimer: null,
      pendingStreamHandles: [],
      saveTimer: null,
      sideCollapsed: false,
      editingIndex: null,
      selectedMsgIndex: null,
      _galleryHandler: null,
      _lastGalleryClick: 0,

      // 同步簿记（随 ai_chat_history 落盘）：rev/游标/脏块/待删墓碑
      syncRevs: {},        // '<kind>:<id>' -> 本地已知 rev
      syncCursor: 0,       // 服务端 doc_rev 游标
      dirtyPieces: {},     // '<kind>:<id>' -> true（待推）
      pendingDeletes: {},  // '<kind>:<id>' -> true（待删墓碑）
      _stashPull: {},      // sid -> {piece|tombstone}：生成中会话挂账的远端变更
      _pushTimer: null,
      _pullInFlight: false,
      _didPullOnce: false,
      _lastShowPullAt: 0,
      _originApi: null,
      _authRetryBusy: false,

      showModelPanel: false,
      modelList: [],
      modelLoading: false,
      reasoningSummaryNowSec: Math.floor(Date.now() / 1000),
      reasoningSummaryTimer: null,

      // 预设系统
      presets: [], // [{ name: '', messages: [] }]
      currentPresetName: '',
      showPresetPanel: false,

      // 启动动画罩子
      bootCover: true,
      bootCoverOpacity: 1,
      bootIconScale: 0.5,
      _bootFadeTimer: null
    }
  },

  computed: {
    canSend: function() {
      var hasContent = this.inputText.trim().length > 0 || this.pendingImages.length > 0;
      return hasContent && !this.isLoading;
    },
    canRegenerate: function() {
      if (this.isLoading) return false;
      for (var i = this.messages.length - 1; i >= 0; i--) {
        if (this.messages[i] && this.messages[i].role === 'user') return true;
      }
      return false;
    },
    currentModelName: function() {
      for (var i = 0; i < this.modelList.length; i++) {
        if (this.modelList[i].id === this.model) return this.modelList[i].name || this.modelList[i].id;
      }
      return this.model || '未选择';
    },
    streamHasContent: function() {
      if (this.streamAssistantIndex === null) return false;
      var m = this.messages[this.streamAssistantIndex];
      return !!(m && ((m.content && m.content.length > 0) || (m.reasoning && m.reasoning.length > 0)));
    },
    messageViews: function() {
      var list = [];
      for (var i = 0; i < this.messages.length; i++) {
        var msg = this.messages[i];
        var renderableContent = this.getRenderableContent(msg);
        var reasoning = this.getMessageReasoning(msg);
        list.push({
          key: 'm-' + i + '-' + this.getContentLen(msg),
          index: i,
          role: msg && msg.role === 'user' ? 'user' : 'assistant',
          reasoning: reasoning,
          reasoningSummary: (reasoning && !this.reasoningDisplayEnabled) ? this.buildReasoningSummary(reasoning, msg, i) : '',
          parsedParts: this.parseContent(renderableContent),
          displayText: this.buildDisplayTextFromRenderable(renderableContent)
        });
      }
      return list;
    },
    selectedMessageView: function() {
      if (this.selectedMsgIndex === null) return null;
      return this.messageViews[this.selectedMsgIndex] || null;
    },
    shouldRunReasoningSummaryTimer: function() {
      return !this.reasoningDisplayEnabled
        && this.isLoading
        && this.streamAssistantIndex !== null
        && !!this.messages[this.streamAssistantIndex];
    }
  },

  watch: {
    shouldRunReasoningSummaryTimer: function() {
      this.updateReasoningSummaryTimer();
    }
  },

  mounted: function() {
    var self = this;
    // 启动动画尽早跑（不等 bridge 初始化）
    setTimeout(function() { self.bootIconScale = 1; }, 350);
    setTimeout(function() {
      self._bootFadeTimer = setInterval(function() {
        self.bootCoverOpacity -= 0.05;
        if (self.bootCoverOpacity <= 0) {
          clearInterval(self._bootFadeTimer);
          self._bootFadeTimer = null;
          self.bootCover = false;
        }
      }, 30);
    }, 700);
    this.updateReasoningSummaryTimer();
    setTimeout(function() { self.initBridge(); }, 600);
  },

  beforeDestroy: function() {
    clearDesktopActivity(this, 'apps_chats');
    this.cleanupGallerySelection();
    if (this._bootFadeTimer) { clearInterval(this._bootFadeTimer); this._bootFadeTimer = null; }
    try { this.stopAllRuns(); } catch(e) {}
    this.stopReasoningSummaryTimer();
    if (this.streamCleanupTimer) { clearInterval(this.streamCleanupTimer); this.streamCleanupTimer = null; }
  },

  methods: {
    // ========== 初始化 ==========
    updateReasoningSummaryTimer: function() {
      if (this.shouldRunReasoningSummaryTimer) {
        if (this.reasoningSummaryTimer) return;
        var self = this;
        this.reasoningSummaryNowSec = Math.floor(Date.now() / 1000);
        this.reasoningSummaryTimer = setInterval(function() {
          self.reasoningSummaryNowSec = Math.floor(Date.now() / 1000);
        }, 1000);
        return;
      }
      this.stopReasoningSummaryTimer();
    },

    stopReasoningSummaryTimer: function() {
      if (this.reasoningSummaryTimer) {
        clearInterval(this.reasoningSummaryTimer);
        this.reasoningSummaryTimer = null;
      }
    },

    initBridge: function() {
      try {
        var M = null;
        try { M = require('bridge'); } catch(e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.bridge = M;
          registerChunkBridge(M); // 页面作用域桥接注入共享模块（裸调 openKeyboard 的偏好读取依赖它）
          if (M.Fetch) {
            this.Fetch = M.Fetch;
          }
          if (M.Datas) { this.Dbase = M.Datas; }
          else if (M.Dbase) { this.Dbase = M.Dbase; }
          if (M.Shell) { this.shell = M.Shell; }
        }
      } catch (e) {}
      this.loadData();
      this.initCloud();
      this.fetchModels();
    },

    openSettingsModal: function() {
      this.showSettings = true;
      this.refreshCloudAccount();
    },

    gotoSettingsLogin: function() {
      this.showSettings = false;
      try {
        if (typeof $falcon !== 'undefined' && $falcon && $falcon.navTo) {
          $falcon.navTo('tools_settings', {});
        }
      } catch (e) {}
    },

    // ========== 模型管理 ==========
    fetchModels: function() {
      if (!this.Fetch) return;
      this.modelLoading = true;
      var self = this;
      // stc 网关 /v1/models 免鉴权，无需 cookie
      var p = this.Fetch.fetch(STC_API_BASE_URL + '/models', {
        method: 'GET', timeout: 15, verifySSL: false
      });
      p.then(function(res) {
        self.modelLoading = false;
        if (res.ok) {
          var text = '';
          try { text = res.text ? res.text() : res.body || res._body || ''; } catch(e) { text = ''; }
          try {
            var data = JSON.parse(text);
            var list = [];
            if (data.data && Array.isArray(data.data)) {
              for (var i = 0; i < data.data.length; i++) {
                var item = data.data[i];
                list.push({ id: item.id || '', name: item.id || '' });
              }
            }
            if (list.length > 0) {
              self.modelList = list;
              var found = false;
              for (var j = 0; j < list.length; j++) {
                if (list[j].id === self.model) { found = true; break; }
              }
              if (!found) {
                self.model = list[0].id;
              }
              self.scheduleSave();
            }
          } catch(e) {}
        }
      }).catch(function() {
        self.modelLoading = false;
      });
    },

    selectModel: function(m) {
      if (!m || !m.id) return;
      this.model = m.id;
      this.showModelPanel = false;
      this.scheduleSave();
      this.markDirtyConfig();
    },

    toggleReasoningDisplay: function() {
      this.reasoningDisplayEnabled = !this.reasoningDisplayEnabled;
      this.scheduleSave();
      this.markDirtyConfig();
    },

    toggleNormalizeThinkTags: function() {
      this.normalizeThinkTagsEnabled = !this.normalizeThinkTagsEnabled;
      this.scheduleSave();
      this.markDirtyConfig();
    },

    // ========== 键盘与图库 (带模式隔离的安全软键盘) ==========
    openKeyboard: async function(mode) {
      var self = this;
      if (this.isLoading && this.editingIndex === null) return;

      var initText = '';
      if (mode === 'edit' && self.editingIndex !== null) {
        initText = self.getDisplayText(self.messages[self.editingIndex]);
      } else if (mode === 'totalRetention') {
        initText = String(self.totalRetention);
      } else if (mode === 'cotRetention') {
        initText = String(self.cotRetention);
      } else if (mode === 'presetName') {
        initText = '新预设';
      } else {
        mode = 'input';
        initText = self.inputText;
      }

      var input = await openKeyboard(initText);
      if (input === null) return;

      if (mode === 'edit') {
        self.applyEdit(input);
      } else if (mode === 'presetName') {
        self.applyPresetSave(input);
      } else if (mode === 'totalRetention') {
        var val = parseInt(input.trim());
        if (!isNaN(val)) {
          self.totalRetention = val;
          self.scheduleSave();
          self.markDirtyConfig();
        }
      } else if (mode === 'cotRetention') {
        var val2 = parseInt(input.trim());
        if (!isNaN(val2)) {
          self.cotRetention = val2;
          self.scheduleSave();
          self.markDirtyConfig();
        }
      } else {
        self.inputText = input;
      }
    },

    // 本地相册页选图（主体自带 tools_gallery，$falcon 事件回传）
    cleanupGallerySelection: function() {
      if (typeof $falcon !== 'undefined' && this._galleryHandler) {
        try { $falcon.off('tools_gallery', this._galleryHandler); } catch (e) {}
      }
      this._galleryHandler = null;
    },

    openGallery: function() {
      var self = this;
      if (this.isLoading && this.editingIndex === null) return;
      if (typeof $falcon === 'undefined') return;

      var now = Date.now();
      if (this._lastGalleryClick && (now - this._lastGalleryClick < 1000)) return;
      this._lastGalleryClick = now;

      try {
        this.cleanupGallerySelection();
        this._galleryHandler = function(e) {
          self.cleanupGallerySelection();
          var p = '';
          if (typeof e.data === 'string') p = e.data;
          else if (e && typeof e.data === 'object') {
            p = e.data.path || e.data.file || e.data.url || '';
          }
          if (!p) return;
          self.uploadImageToPending(p);
        };
        $falcon.on('tools_gallery', this._galleryHandler);
        $falcon.navTo('tools_gallery', { from: 'apps_chats' });
      } catch(e) {
        this.cleanupGallerySelection();
      }
    },

    uploadImageToPending: function(localPath) {
      var self = this;
      var path = String(localPath || '').replace(/^file:\/\//, '');
      if (!path) return;

      if (this.shell && this.shell.exec) {
        try {
          var cmd = 'base64 -w 0 "' + path + '"';
          var r = this.shell.exec(cmd);
          var base64Data = '';
          if (r && typeof r === 'object' && typeof r.output === 'string') {
            base64Data = r.output.trim();
          } else if (r && typeof r === 'string') {
            base64Data = r.trim();
          }
          if (base64Data && base64Data.length > 0) {
            var ext = path.split('.').pop().toLowerCase();
            var mime = 'image/jpeg';
            if (ext === 'png') mime = 'image/png';
            else if (ext === 'gif') mime = 'image/gif';
            else if (ext === 'webp') mime = 'image/webp';
            var base64Url = 'data:' + mime + ';base64,' + base64Data;
            self.pendingImages.push(base64Url);
            return;
          }
        } catch(e) {}
      }
      self.pendingImages.push('file://' + path);
    },

    removePendingImage: function(index) {
      this.pendingImages.splice(index, 1);
    },

    // ========== 消息操作 ==========
    onMsgTap: function(index) {
      this.selectedMsgIndex = (this.selectedMsgIndex === index) ? null : index;
    },

    copyMessage: function() {
      if (this.selectedMsgIndex === null || !this.messages[this.selectedMsgIndex]) return;
      var text = this.getDisplayText(this.messages[this.selectedMsgIndex]);
      try {
        if (this.Dbase) {
          var arr = [];
          var r = this.Dbase.read('tools_clipboard_history');
          if (Array.isArray(r)) arr = r;
          var idx = arr.indexOf(text);
          if (idx >= 0) arr.splice(idx, 1);
          arr.unshift(text);
          if (arr.length > 50) arr = arr.slice(0, 50);
          this.Dbase.write('tools_clipboard_history', arr);
        }
      } catch(e) {}
      this.selectedMsgIndex = null;
    },

    editMessage: function(index) {
      if (this.isLoading) return;
      if (!this.messages[index]) return;
      this.editingIndex = index;
      this.selectedMsgIndex = null;
      this.openKeyboard('edit'); // 传入 edit 模式，不再污染 inputText
    },

    applyEdit: function(newContent) {
      if (this.editingIndex === null) return;
      if (!newContent || !newContent.trim()) {
        this.editingIndex = null;
        return;
      }
      var index = this.editingIndex;
      this.messages[index].content = newContent.trim();
      if (this.messages[index].role === 'assistant') {
        this.messages[index].reasoning = '';
        this.messages[index]._thinkingStartedAt = 0;
        this.messages[index]._thinkingEndedAt = 0;
      }
      if (this.messages[index].role === 'user') {
        this.messages.splice(index + 1);
        this.maybeRenameChat(newContent);
      }
      // 强制刷新
      this.messages = this.messages.slice();
      this.messageStore[this.currentChatId] = this.messages;
      this.editingIndex = null;
      this.scheduleSave();
      this.markDirtyChat(this.currentChatId);
      this.markDirtyConfig();
    },

    deleteMessage: function(index) {
      if (this.isLoading) return;
      if (!this.messages[index]) return;
      this.messages.splice(index, 1);
      this.messages = this.messages.slice();
      this.messageStore[this.currentChatId] = this.messages;
      this.selectedMsgIndex = null;
      var lastMsg = '';
      for (var i = this.messages.length - 1; i >= 0; i--) {
        if (this.messages[i] && (this.messages[i].content || this.messages[i].reasoning)) {
          lastMsg = this.getDisplayText(this.messages[i]);
          break;
        }
      }
      this.touchChat(this.currentChatId, lastMsg);
      this.scheduleSave();
      this.markDirtyChat(this.currentChatId);
    },

    // ========== 截到此处创建副本 ==========
    forkChatAtSelected: function() {
      if (this.selectedMsgIndex === null) return;
      var cutIndex = this.selectedMsgIndex;

      var forkedMessages = [];
      for (var i = 0; i <= cutIndex; i++) {
        var original = this.messages[i];
        if (!original) continue;
        var contentCopy;
        if (typeof original.content === 'string') {
          contentCopy = original.content;
        } else if (Array.isArray(original.content)) {
          contentCopy = JSON.parse(JSON.stringify(original.content));
        } else {
          contentCopy = original.content;
        }
        forkedMessages.push({
          role: original.role,
          content: contentCopy,
          reasoning: original.reasoning || '',
          _thinkingStartedAt: original._thinkingStartedAt || 0,
          _thinkingEndedAt: original._thinkingEndedAt || 0
        });
      }
      if (forkedMessages.length === 0) return;

      var newId = String(Date.now()) + '_' + String(++this.chatCounter);
      var forkName = '分支';
      for (var j = 0; j < forkedMessages.length; j++) {
        if (forkedMessages[j].role === 'user') {
          var t = this.getDisplayText(forkedMessages[j]);
          if (t.length > 12) t = t.slice(0, 12) + '...';
          if (t) forkName = '⑂ ' + t;
          break;
        }
      }

      var lastPreview = this.getDisplayText(forkedMessages[forkedMessages.length - 1]);
      if (lastPreview.length > 30) lastPreview = lastPreview.slice(0, 30);

      this.messageStore[newId] = forkedMessages;
      this.chatList.unshift({
        id: newId,
        name: forkName,
        lastMsg: lastPreview,
        lastTime: Math.floor(Date.now() / 1000)
      });

      this.currentChatId = newId;
      this.messages = this.messageStore[newId];
      this.selectedMsgIndex = null;
      this.pendingImages = [];

      this.chatList = this.chatList.slice();
      this.scheduleSave();
      this.markDirtyChat(newId);
      this.markDirtyConfig();
      this.scrollToBottom(true);
    },

    saveAsPreset: function(index) {
      if (index === null || !this.messages[index]) return;
      this.editingIndex = index;
      this.openKeyboard('presetName');
    },

    applyPresetSave: function(name) {
      if (!name || !name.trim()) return;
      var index = this.editingIndex;
      if (index === null || !this.messages[index]) return;
      
      var presetMessages = [];
      for (var i = 0; i <= index; i++) {
        var original = this.messages[i];
        if (!original) continue;
        var contentCopy;
        if (typeof original.content === 'string') {
          contentCopy = original.content;
        } else if (Array.isArray(original.content)) {
          contentCopy = JSON.parse(JSON.stringify(original.content));
        } else {
          contentCopy = original.content;
        }
        presetMessages.push({
          role: original.role,
          content: contentCopy,
          reasoning: original.reasoning || '',
          _thinkingStartedAt: original._thinkingStartedAt || 0,
          _thinkingEndedAt: original._thinkingEndedAt || 0
        });
      }

      // 检查是否已存在同名预设
      var found = -1;
      for (var j = 0; j < this.presets.length; j++) {
        if (this.presets[j].name === name) { found = j; break; }
      }
      if (found >= 0) {
        this.presets[found].messages = presetMessages;
      } else {
        this.presets.push({ name: name, messages: presetMessages });
      }
      
      this.editingIndex = null;
      this.selectedMsgIndex = null;
      this.scheduleSave();
      this.markDirtyPreset();
    },

    selectPreset: function(name) {
      this.currentPresetName = name || '';
      this.showPresetPanel = false;
      this.scheduleSave();
      this.markDirtyPreset();
    },

    deletePreset: function(index) {
      if (typeof index !== 'number' || !this.presets[index]) return;
      var p = this.presets[index];
      if (p && p.name === this.currentPresetName) {
        this.currentPresetName = '';
      }
      this.presets.splice(index, 1);
      this.presets = JSON.parse(JSON.stringify(this.presets)); // 彻底破坏并重建对象，强制触发所有监听器
      this.scheduleSave();
      this.markDirtyPreset();
    },

    // ========== 对话管理 ==========
    createNewChat: function() {
      var id = String(Date.now()) + '_' + String(++this.chatCounter);
      var name = '新对话 ' + this.chatCounter;
      this.chatList.unshift({ id: id, name: name, lastMsg: '', lastTime: Math.floor(Date.now() / 1000) });
      this.chatList = JSON.parse(JSON.stringify(this.chatList));
      this.currentChatId = id;
      if (!this.messageStore[id]) this.messageStore[id] = [];
      this.messages = this.messageStore[id];
      this.inputText = '';
      this.pendingImages = [];
      this.selectedMsgIndex = null;
      this.syncRunView(); // 其它会话的生成继续在后台跑
      this.scheduleSave();
      this.markDirtyConfig();
    },

    switchChat: function(chat) {
      if (!chat) return;
      // 不再掐断生成：切走后原会话的 run 继续往它自己的 messageStore[sid] 写
      this.currentChatId = String(chat.id);
      if (!this.messageStore[this.currentChatId]) this.messageStore[this.currentChatId] = [];
      this.messages = this.messageStore[this.currentChatId];
      this.selectedMsgIndex = null;
      this.pendingImages = [];
      this.syncRunView();
      this.scheduleSave();
    },

    deleteChat: function(chat) {
      if (!chat) return;
      var sid = String(chat.id);
      var index = -1;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) { index = i; break; }
      }
      if (index === -1) return;

      // 删会话先停它的后台生成
      this.stopRun(sid);

      // 移除对话
      this.chatList.splice(index, 1);
      this.chatList = JSON.parse(JSON.stringify(this.chatList));

      // 清理消息
      if (this.messageStore[sid]) {
        delete this.messageStore[sid];
      }

      // 自动切换
      if (String(this.currentChatId) === sid) {
        if (this.chatList.length > 0) {
          this.currentChatId = String(this.chatList[0].id);
          if (!this.messageStore[this.currentChatId]) this.messageStore[this.currentChatId] = [];
          this.messages = this.messageStore[this.currentChatId];
          this.syncRunView();
        } else {
          this.createNewChat();
        }
      }
      this.selectedMsgIndex = null;
      this.scheduleSave();
      this.markChatDeleted(sid);
    },

    isCurrentChat: function(chat) {
      return chat && String(chat.id) === String(this.currentChatId);
    },

    touchChat: function(id, lastMsg) {
      var sid = String(id);
      var found = -1;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) { found = i; break; }
      }
      var time = Math.floor(Date.now() / 1000);
      if (found >= 0) {
        var c = this.chatList[found];
        if (lastMsg) c.lastMsg = String(lastMsg).slice(0, 30);
        c.lastTime = time;
        if (found > 0) { this.chatList.splice(found, 1); this.chatList.unshift(c); }
      } else {
        this.chatList.unshift({ id: sid, name: '对话', lastMsg: (lastMsg || '').slice(0, 30), lastTime: time });
      }
      this.chatList = this.chatList.slice();
      this.scheduleSave();
      this.markDirtyConfig();
    },

    maybeRenameChat: function(text) {
      var sid = String(this.currentChatId);
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid) {
          var name = this.chatList[i].name || '';
          if (name.indexOf('对话') === 0 || name.indexOf('新对话') === 0) {
            var t = (text || '').trim();
            if (t.length > 14) t = t.slice(0, 14) + '...';
            if (t.length > 0) this.chatList[i].name = t;
          }
          break;
        }
      }
    },

    // ========== 输入与发送 ==========
    clearInput: function() {
      this.inputText = '';
      this.pendingImages = [];
      this.editingIndex = null;
    },

    quickSend: function(q) {
      this.inputText = q;
      this.sendMessage();
    },

    buildAssistantMessage: function(content, reasoning) {
      return {
        role: 'assistant',
        content: content || '',
        reasoning: reasoning || '',
        _thinkingStartedAt: 0,
        _thinkingEndedAt: 0
      };
    },

    normalizeReasoningText: function(value) {
      if (value === undefined || value === null) return '';
      if (typeof value === 'string') return value;
      if (Array.isArray(value)) {
        var texts = [];
        for (var i = 0; i < value.length; i++) {
          var item = value[i];
          if (typeof item === 'string') texts.push(item);
          else if (item && typeof item.text === 'string') texts.push(item.text);
          else if (item && typeof item.content === 'string') texts.push(item.content);
          else if (item && typeof item.value === 'string') texts.push(item.value);
          else if (item && item.text && typeof item.text.value === 'string') texts.push(item.text.value);
        }
        return texts.join('');
      }
      if (value && typeof value.text === 'string') return value.text;
      if (value && value.text && typeof value.text.value === 'string') return value.text.value;
      if (value && typeof value.content === 'string') return value.content;
      if (value && typeof value.value === 'string') return value.value;
      return String(value);
    },

    extractReasoningDelta: function(delta) {
      if (!delta) return '';
      if (typeof delta.reasoning_content === 'string') return delta.reasoning_content;
      if (Array.isArray(delta.reasoning_content)) return this.normalizeReasoningText(delta.reasoning_content);
      if (typeof delta.reasoning === 'string') return delta.reasoning;
      if (Array.isArray(delta.reasoning)) return this.normalizeReasoningText(delta.reasoning);
      if (delta.reasoning && typeof delta.reasoning.text === 'string') return delta.reasoning.text;
      if (delta.reasoning && delta.reasoning.text && typeof delta.reasoning.text.value === 'string') return delta.reasoning.text.value;
      if (Array.isArray(delta.content)) {
        var texts = [];
        for (var i = 0; i < delta.content.length; i++) {
          var item = delta.content[i];
          if (item && (item.type === 'reasoning' || item.type === 'reasoning_content' || item.type === 'reasoning_text')) {
            texts.push(this.normalizeReasoningText(item.text || item.content || item.value || item.delta || item.summary || item));
          }
        }
        return texts.join('');
      }
      return '';
    },

    extractContentDelta: function(delta) {
      if (!delta) return '';
      if (typeof delta.content === 'string') return delta.content;
      if (Array.isArray(delta.content)) {
        var texts = [];
        for (var i = 0; i < delta.content.length; i++) {
          var item = delta.content[i];
          if (!item) continue;
          if (!item.type || item.type === 'text' || item.type === 'output_text' || item.type === 'input_text') {
            texts.push(this.normalizeReasoningText(item.text || item.content || item.value || item.delta || item));
          }
        }
        return texts.join('');
      }
      if (typeof delta.text === 'string') return delta.text;
      if (delta.text && typeof delta.text.value === 'string') return delta.text.value;
      return '';
    },

    extractMessageParts: function(message) {
      var content = '';
      var reasoning = '';
      if (!message) return { content: '', reasoning: '' };

      if (Array.isArray(message.content)) {
        for (var i = 0; i < message.content.length; i++) {
          var item = message.content[i];
          if (!item) continue;
          if (item.type === 'reasoning' || item.type === 'reasoning_content' || item.type === 'reasoning_text') {
            reasoning += this.normalizeReasoningText(item.text || item.content || item.value || item.delta || item.summary || item);
          } else if (item.type === 'text' || item.type === 'output_text' || item.type === 'input_text' || !item.type) {
            content += this.normalizeReasoningText(item.text || item.content || item.value || item.delta || item);
          }
        }
      } else {
        content = this.normalizeReasoningText(message.content);
      }

      if (!reasoning) reasoning = this.normalizeReasoningText(message.reasoning_content || message.reasoning);
      return { content: content, reasoning: reasoning };
    },

    extractResponseParts: function(data) {
      if (!data) return { content: '', reasoning: '' };

      if (typeof data.type === 'string') {
        if (data.type === 'response.output_text.delta') {
          return { content: this.normalizeReasoningText(data.delta || data.text || ''), reasoning: '' };
        }
        if (data.type === 'response.reasoning.delta' || data.type === 'response.reasoning_text.delta') {
          return { content: '', reasoning: this.normalizeReasoningText(data.delta || data.text || data.summary || '') };
        }
        if ((data.type === 'response.output_item.added' || data.type === 'response.output_item.done') && data.item) {
          return this.extractMessageParts(data.item);
        }
        if (data.type === 'response.completed' && data.response && Array.isArray(data.response.output)) {
          var completedContent = '';
          var completedReasoning = '';
          for (var i = 0; i < data.response.output.length; i++) {
            var outputItem = data.response.output[i];
            var outputParts = this.extractMessageParts(outputItem);
            completedContent += outputParts.content;
            completedReasoning += outputParts.reasoning;
          }
          return { content: completedContent, reasoning: completedReasoning };
        }
      }

      var c = data.choices && data.choices[0] ? data.choices[0] : null;
      if (c) {
        if (c.delta) {
          return {
            content: this.extractContentDelta(c.delta),
            reasoning: this.extractReasoningDelta(c.delta)
          };
        }
        if (c.message) return this.extractMessageParts(c.message);
        if (typeof c.text === 'string') return { content: c.text, reasoning: '' };
      }

      if (data.delta) {
        return {
          content: this.extractContentDelta(data.delta),
          reasoning: this.extractReasoningDelta(data.delta)
        };
      }
      if (data.message) return this.extractMessageParts(data.message);
      return { content: '', reasoning: '' };
    },

    // 部分模型把思维链包在 <思维链> 或 <thinking> 里（非标准），
    // 开关打开时统一转成标准 <think> 再走解析，渲染/存库/上下文重建只有一条路
    normalizeThinkTags: function(text) {
      if (!this.normalizeThinkTagsEnabled) return text;
      var s = String(text || '');
      if (!s) return s;
      s = s.replace(/<\s*思维链\s*>/g, '<think>');
      s = s.replace(/<\s*\/\s*思维链\s*>/g, '</think>');
      s = s.replace(/<\s*thinking\s*>/gi, '<think>');
      s = s.replace(/<\s*\/\s*thinking\s*>/gi, '</think>');
      return s;
    },

    splitThinkFromText: function(text) {
      var s = String(text || '');
      if (!s) return { content: '', reasoning: '' };
      var lower = s.toLowerCase();
      var content = '';
      var reasoning = '';
      var pos = 0;
      // 同时识别 <think>...</think> 与 <thinking>...</thinking>（取先出现的一种）；
      // 归一开关打开时 <思维链> 也按思维链标记识别（历史消息里可能存着未转换的原文）
      while (pos < s.length) {
        var openIdx = lower.indexOf('<think>', pos);
        var openLen = 7;
        var closeTag = '</think>';
        var openIdx2 = lower.indexOf('<thinking>', pos);
        if (openIdx2 !== -1 && (openIdx === -1 || openIdx2 < openIdx)) {
          openIdx = openIdx2;
          openLen = 10;
          closeTag = '</thinking>';
        }
        if (this.normalizeThinkTagsEnabled) {
          var openIdx3 = lower.indexOf('<思维链>', pos);
          if (openIdx3 !== -1 && (openIdx === -1 || openIdx3 < openIdx)) {
            openIdx = openIdx3;
            openLen = '<思维链>'.length;
            closeTag = '</思维链>';
          }
        }
        if (openIdx === -1) {
          content += s.slice(pos);
          break;
        }
        content += s.slice(pos, openIdx);
        pos = openIdx + openLen;
        var closeIdx = lower.indexOf(closeTag, pos);
        if (closeIdx === -1) {
          reasoning += s.slice(pos);
          break;
        }
        reasoning += s.slice(pos, closeIdx);
        pos = closeIdx + closeTag.length;
      }
      return { content: content, reasoning: reasoning };
    },

    mergeReasoningText: function(primary, fallback) {
      var a = this.normalizeReasoningText(primary);
      var b = this.normalizeReasoningText(fallback);
      if (!a) return b;
      if (!b) return a;
      if (a === b) return a;
      if (a.indexOf(b) >= 0) return a;
      if (b.indexOf(a) >= 0) return b;
      return a + '\n' + b;
    },

    getMessageReasoning: function(msg) {
      if (!msg) return '';
      var split = (typeof msg.content === 'string') ? this.splitThinkFromText(msg.content) : { content: '', reasoning: '' };
      return this.mergeReasoningText(msg.reasoning, split.reasoning).trim();
    },

    getRenderableContent: function(msg) {
      if (!msg) return '';
      if (Array.isArray(msg.content)) return msg.content;
      if (typeof msg.content === 'string') return this.splitThinkFromText(msg.content).content;
      return msg.content || '';
    },

    buildApiMessage: function(msg, includeReasoning) {
      if (!msg) return null;
      var content = this.getRenderableContent(msg);
      if (msg.role === 'assistant' && includeReasoning) {
        var reasoning = this.getMessageReasoning(msg);
        if (typeof content === 'string') {
          // 解析时已把 </think> 之后的内容（含原有换行）原样保留在 content 里，
          // 重组时直接拼接，不再额外插入换行，避免上下文里思维链与正文之间出现预期外的空行
          if (reasoning) content = '<think>' + reasoning + '</think>' + content;
        }
      }
      return { role: msg.role, content: content };
    },

    estimateReasoningTokens: function(reasoning) {
      var text = String(reasoning || '').replace(/\s+/g, '');
      if (!text) return 0;
      var cjkChars = (text.match(/[\u3400-\u9fff]/g) || []).length;
      var otherChars = text.length - cjkChars;
      return Math.max(1, Math.round(cjkChars + otherChars / 4));
    },

    formatThinkingTokens: function(count) {
      var num = Math.max(0, Number(count) || 0);
      if (num >= 1000) {
        var kilo = Math.round((num / 1000) * 10) / 10;
        return kilo + 'k tokens';
      }
      return num + ' tokens';
    },

    formatThinkingDuration: function(sec) {
      var total = Math.max(0, Math.floor(Number(sec) || 0));
      var h = Math.floor(total / 3600);
      var m = Math.floor((total % 3600) / 60);
      var s = total % 60;
      if (h > 0) return h + 'h ' + m + 'm ' + s + 's';
      if (m > 0) return m + 'm ' + s + 's';
      return s + 's';
    },

    buildReasoningSummary: function(reasoning, msg, index) {
      if (!reasoning) return '';
      var isStreamingCurrent = !!(this.isLoading && this.streamAssistantIndex === index);
      var startAt = Number(msg._thinkingStartedAt || 0);
      var endAt = Number(msg._thinkingEndedAt || 0);
      if (!endAt && isStreamingCurrent) endAt = this.reasoningSummaryNowSec;
      if (!endAt && startAt) endAt = startAt;
      var durationSec = startAt && endAt ? Math.max(0, endAt - startAt) : 0;
      var tokenText = this.formatThinkingTokens(this.estimateReasoningTokens(reasoning));
      return 'Thinking · ' + this.formatThinkingDuration(durationSec) + ' · ' + tokenText;
    },

    getReasoningSummary: function(msg, index) {
      return this.buildReasoningSummary(this.getMessageReasoning(msg), msg, index);
    },

    buildUserContent: function(text, images) {
      var hasText = text && text.trim().length > 0;
      var hasImages = images && images.length > 0;
      if (hasText && !hasImages) return text.trim();
      var parts = [];
      if (hasText) parts.push({ type: 'text', text: text.trim() });
      if (hasImages) {
        for (var i = 0; i < images.length; i++) {
          parts.push({ type: 'image_url', image_url: { url: images[i] } });
        }
      }
      if (!hasText && hasImages) parts.unshift({ type: 'text', text: '请描述这张图片' });
      return parts;
    },

    sendMessage: function() {
      if (!this.Fetch || !this.canSend) return;
      this.ensureState();
      var self = this;

      if (!self.readCloudCookie()) {
        self.messages.push({ role: 'assistant', content: '【系统提示】请先点击左上角「设」，登录正太云账号后再对话（与设置页账号通用）。' });
        self.scrollToBottom(true);
        return;
      }

      var text = self.inputText.trim();
      var images = self.pendingImages.slice();
      var content = self.buildUserContent(text, images);

      self.inputText = '';
      self.pendingImages = [];
      self.messages.push({ role: 'user', content: content });
      self.isLoading = true;

      var displayText = text || (images.length > 0 ? '[图片]' : '');
      self.touchChat(self.currentChatId, displayText);
      self.maybeRenameChat(displayText);
      self.scheduleSave();
      self.markDirtyChat(self.currentChatId);
      self.scrollToBottom(true);

      var api = [];
      for (var i = 0; i < self.messages.length; i++) {
        var apiMsg = self.buildApiMessage(self.messages[i], true);
        if (apiMsg) api.push(apiMsg);
      }
      self.doRequest(api);
    },

    regenerate: function() {
      if (!this.canRegenerate || !this.Fetch) return;
      if (this.isLoading) this.stopStream();
      this.ensureState();
      
      if (!this.readCloudCookie()) {
        this.messages.push({ role: 'assistant', content: '【系统提示】请先点击左上角「设」，登录正太云账号后再对话（与设置页账号通用）。' });
        this.scrollToBottom(true);
        return;
      }

      var last = -1;
      for (var i = this.messages.length - 1; i >= 0; i--) {
        if (this.messages[i] && this.messages[i].role === 'user') { last = i; break; }
      }
      if (last < 0) return;
      this.messages = this.messages.slice(0, last + 1);
      this.messageStore[this.currentChatId] = this.messages;
      this.isLoading = true;
      this.scheduleSave();
      var api = [];
      for (var j = 0; j < this.messages.length; j++) {
        var apiMsg = this.buildApiMessage(this.messages[j], true);
        if (apiMsg) api.push(apiMsg);
      }
      this.doRequest(api);
    },

    // ========== 网络请求 ==========
    doRequest: function(apiMessages, isAuthRetry) {
      var self = this;
      // 记住本次原始消息序列：流式 401 自动续登后原样重发要用
      self._originApi = apiMessages;

      // 1. 处理总消息保留数 (不计入预设)
      var filtered = apiMessages;
      if (self.totalRetention > 0 && apiMessages.length > self.totalRetention) {
        filtered = apiMessages.slice(-self.totalRetention);
      }

      // 2. 注入预设上下文 (始终保留在最前面，不计入消息数限制)
      if (self.currentPresetName) {
        var p = null;
        for (var i = 0; i < self.presets.length; i++) {
          if (self.presets[i].name === self.currentPresetName) { p = self.presets[i]; break; }
        }
        if (p && Array.isArray(p.messages)) {
          filtered = p.messages.concat(filtered);
        }
      }

      // 3. 处理思维链保持数 (包括预设在内的所有消息)
      if (self.cotRetention >= 0) {
        var cotLimit = self.cotRetention;
        var startCleaningIdx = filtered.length - cotLimit - 1;
        var newFiltered = [];
        for (var j = 0; j < filtered.length; j++) {
          var msg = filtered[j];
          var keepReasoning = !(j <= startCleaningIdx);
          var newMsg = self.buildApiMessage(msg, keepReasoning);
          if (!newMsg) continue;
          if (j <= startCleaningIdx && typeof newMsg.content === 'string') {
            newMsg.content = self.splitThinkFromText(newMsg.content).content;
          }
          newFiltered.push(newMsg);
        }
        filtered = newFiltered;
      }

      var hasVision = false;
      for (var k = 0; k < filtered.length; k++) {
        if (Array.isArray(filtered[k].content)) { hasVision = true; break; }
      }
      var body = { model: self.model, messages: filtered, stream: true };
      if (hasVision) body.max_tokens = 4096;

      if (self.Fetch.fetchStream) {
        self.startStream(filtered, body);
        return;
      }

      body.stream = false;
      // 捕获本次请求所属的会话与消息数组：等待期间用户可能切走
      var reqSid = String(self.currentChatId || '');
      var reqList = self.messages;
      var p = self.Fetch.fetch(STC_API_BASE_URL + '/chat/completions', {
        method: 'POST', timeout: 120, verifySSL: false,
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + self.readCloudCookie() },
        body: JSON.stringify(body)
      });
      p.then(function(res) {
        if (res.ok) {
          var text = '';
          try { text = res.text ? res.text() : res.body || res._body || ''; } catch(e) { text = ''; }
          try {
            var data = JSON.parse(text);
            var parts = self.extractResponseParts(data);
            if (parts.content || parts.reasoning || (data.choices && data.choices.length > 0)) {
              var split = self.splitThinkFromText(self.normalizeThinkTags(parts.content));
              var reasoning = self.mergeReasoningText(parts.reasoning, split.reasoning);
              var content = split.content;
              var assistantMsg = self.buildAssistantMessage(content, reasoning);
              if (reasoning) {
                assistantMsg._thinkingStartedAt = Math.floor(Date.now() / 1000);
                assistantMsg._thinkingEndedAt = assistantMsg._thinkingStartedAt;
              }
              reqList.push(assistantMsg);
              self.touchChat(reqSid, content || '[思考完成]');
            } else {
              reqList.push({ role: 'assistant', content: '[返回格式异常]' });
            }
          } catch(e) {
            reqList.push({ role: 'assistant', content: '[解析失败]' });
          }
        } else if (res.status === 402) {
          reqList.push({ role: 'assistant', content: '【余额不足】砂糖余额不够本次对话，请到「设置」页充值后重试。' });
        } else if ((res.status === 401 || res.status === 403) && !isAuthRetry) {
          self.reloginQuiet().then(function(ok) {
            if (ok) {
              self.doRequest(self._originApi, true);
            } else {
              reqList.push({ role: 'assistant', content: '【登录过期】自动续登失败，请到「设置」页重新登录后重发。' });
              self.messageStore[reqSid] = reqList;
              self.syncRunView();
              self.scheduleSave();
            }
          });
          return;
        } else {
          reqList.push({ role: 'assistant', content: '[HTTP ' + res.status + ']' });
        }
        self.messageStore[reqSid] = reqList;
        self.syncRunView();
        self.scheduleSave();
        self.markDirtyChat(reqSid);
        if (String(self.currentChatId) === reqSid) self.scrollToBottom();
      }).catch(function(err) {
        reqList.push({ role: 'assistant', content: '[网络错误: ' + (err.message || String(err)) + ']' });
        self.messageStore[reqSid] = reqList;
        self.syncRunView();
        self.scheduleSave();
        self.markDirtyChat(reqSid);
      });
    },

    // ========== 流式处理（按会话的 run，支持切会话后台继续生成） ==========
    isSessionRunning: function(sid) {
      return !!(this.sessionRuns && this.sessionRuns[String(sid)]);
    },
    runFor: function(sid) {
      return (this.sessionRuns && this.sessionRuns[String(sid)]) || null;
    },
    _bumpSessionRuns: function() {
      this.sessionRuns = Object.assign({}, this.sessionRuns);
    },
    // isLoading / streamAssistantIndex 只是「当前会话」的视图镜像，切会话后重算
    syncRunView: function() {
      var run = this.runFor(this.currentChatId);
      this.isLoading = !!run;
      this.streamAssistantIndex = run ? run.assistantIndex : null;
    },
    stopRun: function(sid) {
      var run = this.runFor(sid);
      if (!run) return;
      if (run.timer) { clearInterval(run.timer); run.timer = null; }
      if (run.handle) {
        try { run.handle.abort(); } catch(e) {}
        this.enqueueStreamHandleForDestroy(run.handle);
        run.handle = null;
      }
      var m = run.list[run.assistantIndex];
      if (m) m._thinkingEndedAt = Math.floor(Date.now() / 1000);
      delete this.sessionRuns[String(sid)];
      this._bumpSessionRuns();
      this.messageStore[String(sid)] = run.list;
      this.scheduleSave();
      this.markDirtyChat(sid);
      this.applyStashedPullFor(sid);
      this.syncRunView();
    },
    stopAllRuns: function() {
      var sids = [];
      for (var k in this.sessionRuns) sids.push(k);
      for (var i = 0; i < sids.length; i++) this.stopRun(sids[i]);
      this.syncRunView();
    },
    // 停掉「当前会话」的生成（停止按钮 / 重新生成用）
    stopStream: function() {
      this.stopRun(this.currentChatId);
    },

    // 流式 401/403：拆掉本次 run（摘掉空气泡占位），静默续登后原样重发一次
    retryRunAfterRelogin: function(run) {
      run.authRetried = true;
      var self = this;
      var originApi = run.originApi || null;

      if (run.timer) { clearInterval(run.timer); run.timer = null; }
      if (run.handle) {
        try { run.handle.abort && run.handle.abort(); } catch (e) {}
        this.enqueueStreamHandleForDestroy(run.handle);
        run.handle = null;
      }
      if (this.sessionRuns[run.sid] === run) {
        delete this.sessionRuns[run.sid];
        this._bumpSessionRuns();
      }
      var m = run.list[run.assistantIndex];
      if (m && !m.content && !m.reasoning) run.list.splice(run.assistantIndex, 1);
      this.messageStore[run.sid] = run.list;
      this.syncRunView();

      // 连续 401 冷却：防止服务端持续拒绝时的重发风暴
      if (this._lastAuthRetryAt && Date.now() - this._lastAuthRetryAt < 10000) {
        this.pushRunAuthFailed(run.list, run.sid);
        return;
      }
      this._lastAuthRetryAt = Date.now();

      this.reloginQuiet().then(function(ok) {
        if (ok && originApi) {
          self.doRequest(originApi, true);
        } else {
          self.pushRunAuthFailed(run.list, run.sid);
        }
      });
    },

    pushRunAuthFailed: function(list, sid) {
      list.push({ role: 'assistant', content: '【登录过期】自动续登失败，请到「设置」页重新登录后重发。' });
      this.messageStore[sid] = list;
      this.syncRunView();
      this.scheduleSave();
    },

    startStream: function(apiMessages, body) {
      if (!this.Fetch || !this.Fetch.fetchStream) return;
      var sid = String(this.currentChatId || '');
      if (!sid) return;
      if (this.sessionRuns[sid]) return; // 该会话已在生成
      var list = this.messageStore[sid];
      if (!Array.isArray(list)) list = this.messageStore[sid] = [];
      // this.messages 现在是 list 同引用；用户切走后 this.messages 换成别的会话，
      // 但 run.list 仍指向本会话数据，生成不受影响
      var assistantMsg = this.buildAssistantMessage('', '');
      assistantMsg._thinkingStartedAt = Math.floor(Date.now() / 1000);
      list.push(assistantMsg);
      var run = {
        sid: sid,
        list: list,
        assistantIndex: list.length - 1,
        rawText: '',
        buffer: '',
        status: 0,
        handle: null,
        timer: null
      };
      this.sessionRuns[sid] = run;
      this._bumpSessionRuns();
      this.syncRunView();

      run.originApi = this._originApi || apiMessages; // 401 续登重发时用
      run.handle = this.Fetch.fetchStream(STC_API_BASE_URL + '/chat/completions', {
        method: 'POST', timeout: 120, verifySSL: false,
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + this.readCloudCookie() },
        body: JSON.stringify(body)
      });
      var self = this;
      // 100ms 轮询：30ms 在弱设备上会把下游每 chunk 的重渲染/滚动开销放大
      // 3 倍多，肉眼对流畅度无感知差异
      run.timer = setInterval(function() { self.pollRun(run); }, 100);
    },

    pollRun: function(run) {
      if (!run || !run.handle) return;
      if (this.sessionRuns[run.sid] !== run) return; // 已被停掉/替换
      try {
        var events = run.handle.poll();
        if (events && events.length > 0) {
          for (var i = 0; i < events.length; i++) {
            var evt = events[i];
            if (evt.type === 'header') {
              run.status = evt.status || 0;
              if ((run.status === 401 || run.status === 403) && !run.authRetried) {
                this.retryRunAfterRelogin(run);
                return;
              }
            }
            else if (evt.type === 'data') { this.consumeRunChunk(run, evt.data || ''); }
            else if (evt.type === 'error') { this.endRunError(run, evt.data || 'error'); return; }
            else if (evt.type === 'done') { this.endRun(run); return; }
          }
        } else if (run.handle.isFinished && run.handle.isFinished()) {
          this.endRun(run);
        }
      } catch(e) { this.endRunError(run, e.message || String(e)); }
    },

    consumeRunChunk: function(run, chunk) {
      if (!chunk) return;
      run.buffer += chunk;
      var lines = run.buffer.split(/\r?\n/);
      run.buffer = lines.pop();
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (!line) continue;
        if (line.indexOf('data:') === 0) {
          var payload = line.slice(5).trim();
          if (payload === '[DONE]') { this.endRun(run); return; }
          try {
            var data = JSON.parse(payload);
            if (data.type === 'response.completed' || data.type === 'response.output_item.done' || data.type === 'response.output_item.added') continue;
            var parts = this.extractResponseParts(data);
            if (parts.reasoning) this.appendRunReasoning(run, parts.reasoning);
            if (parts.content) this.appendRunText(run, parts.content);
          } catch(e) {}
        }
      }
    },

    appendRunText: function(run, text) {
      var m = run.list[run.assistantIndex];
      if (!m) return;
      run.rawText += text;
      // 每次对累计全文做归一再拆分：标签被 chunk 切开也能在全文层面识别
      var split = this.splitThinkFromText(this.normalizeThinkTags(run.rawText));
      m.content = split.content;
      if (split.reasoning) {
        m.reasoning = this.mergeReasoningText(m.reasoning, split.reasoning);
      }
      this.scheduleSave();
      this.markDirtyChat(run.sid);
      if (String(this.currentChatId) === run.sid) this.scrollToBottom();
    },

    appendRunReasoning: function(run, text) {
      var m = run.list[run.assistantIndex];
      if (!m || !text) return;
      // 流式增量直接续写（不能用 mergeReasoningText：它的兜底会补 '\n'，
      // deepseek 这类按 reasoning_content 逐 token 推流的模型会变成一行一个 token）。
      // 仅对上游重复推送完整思维链（新文本包含累计文本）做替换去重。
      var acc = m.reasoning || '';
      if (!acc || acc.indexOf(text) < 0) {
        if (text.indexOf(acc) === 0 && text.length > acc.length) m.reasoning = text;
        else m.reasoning = acc + text;
      }
      this.scheduleSave();
      this.markDirtyChat(run.sid);
      if (String(this.currentChatId) === run.sid) this.scrollToBottom();
    },

    _finishRun: function(run) {
      if (run.timer) { clearInterval(run.timer); run.timer = null; }
      if (run.handle) { this.enqueueStreamHandleForDestroy(run.handle); run.handle = null; }
      if (this.sessionRuns[run.sid] === run) {
        delete this.sessionRuns[run.sid];
        this._bumpSessionRuns();
      }
      this.messageStore[run.sid] = run.list;
      this.scheduleSave();
      this.markDirtyChat(run.sid);
      this.applyStashedPullFor(run.sid);
      this.syncRunView();
    },

    endRun: function(run) {
      var m = run.list[run.assistantIndex];
      if (run.status === 402 && m && !m.content) {
        m.content = '【余额不足】砂糖余额不够本次对话，请到「设置」页充值后重试。';
      } else if (run.status >= 400 && m && !m.content) {
        m.content = '[HTTP ' + run.status + ']';
      }
      if (m) {
        m._thinkingEndedAt = Math.floor(Date.now() / 1000);
      }
      if (m && (m.content || m.reasoning)) {
        this.touchChat(run.sid, this.getDisplayText(m) || '[思考完成]');
      }
      this._finishRun(run);
    },

    endRunError: function(run, err) {
      var m = run.list[run.assistantIndex];
      if (m) {
        m._thinkingEndedAt = Math.floor(Date.now() / 1000);
      }
      if (m && !m.content) {
        m.content = '[错误: ' + (err || '未知') + ']';
      }
      this._finishRun(run);
    },

    enqueueStreamHandleForDestroy: function(handle) {
      if (!handle) return;
      try {
        if (handle.isFinished && handle.isFinished()) {
          try { handle.destroy && handle.destroy(); } catch(e) {}
          return;
        }
      } catch(e) {}

      var id = '';
      try { id = String(handle._sessionId || ''); } catch(e) { id = ''; }
      for (var i = 0; i < this.pendingStreamHandles.length; i++) {
        if (this.pendingStreamHandles[i] && this.pendingStreamHandles[i].id === id && id) return;
      }
      this.pendingStreamHandles.push({ id: id, handle: handle, addedAt: Date.now() });
      this.scheduleStreamHandleCleanup();
    },

    scheduleStreamHandleCleanup: function() {
      var self = this;
      if (self.streamCleanupTimer) return;
      self.streamCleanupTimer = setInterval(function() {
        if (!self.pendingStreamHandles || self.pendingStreamHandles.length === 0) {
          clearInterval(self.streamCleanupTimer);
          self.streamCleanupTimer = null;
          return;
        }

        var keep = [];
        for (var i = 0; i < self.pendingStreamHandles.length; i++) {
          var item = self.pendingStreamHandles[i];
          if (!item || !item.handle) continue;

          var finished = false;
          try { finished = item.handle.isFinished && item.handle.isFinished(); } catch(e) { finished = true; }
          if (finished) {
            try { item.handle.destroy && item.handle.destroy(); } catch(e) {}
            continue;
          }
          keep.push(item);
        }
        self.pendingStreamHandles = keep;
      }, 200);
    },

    // ========== 滚动 ==========
    scrollToMsg: function(index) {
      this.selectedMsgIndex = index;
      var self = this;
      var run = function() {
        try {
          var refs = self.$refs['msgNode' + index];
          var el = Array.isArray(refs) ? refs[0] : refs;
          if (el) {
            self.$page.$dom.scrollToElement(el, { offset: -10 });
          }
        } catch(e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function() { setTimeout(run, 30); });
      } else {
        setTimeout(run, 60);
      }
    },

    scrollToBottom: function(force) {
      var self = this;
      if (force !== true) {
        // 流式期间每个 chunk 都会调这里，非强制路径每次做 2 次
        // getComponentRect 原生桥往返 + 布局。节流为首沿立即 + 300ms 尾沿，
        // 最后一次仍会滚到底
        if (this._scrollThrottleTimer) { this._scrollPending = true; return; }
        this._scrollThrottleTimer = setTimeout(function () {
          self._scrollThrottleTimer = null;
          if (self._scrollPending) { self._scrollPending = false; self.scrollToBottom(); }
        }, 300);
      }
      var run = function() {
        try {
          var anchor = self.$refs.bottomAnchor;
          if (!anchor) return;
          
          if (force === true) {
            self.$page.$dom.scrollToElement(anchor, { offset: 0 });
            return;
          }
          
          if (self.$page && self.$page.$dom && self.$page.$dom.getComponentRect) {
            var scrollerRef = self.$refs.msgScroll;
            self.$page.$dom.getComponentRect(scrollerRef, function(scrollRect) {
              if (!scrollRect || !scrollRect.size) {
                self.$page.$dom.scrollToElement(anchor, { offset: 0 });
                return;
              }
              self.$page.$dom.getComponentRect(anchor, function(anchorRect) {
                if (!anchorRect || !anchorRect.size) {
                  self.$page.$dom.scrollToElement(anchor, { offset: 0 });
                  return;
                }
                var dist = anchorRect.size.top - scrollRect.size.bottom;
                if (dist > 150) {
                  // User scrolled up, do not auto scroll
                } else {
                  self.$page.$dom.scrollToElement(anchor, { offset: 0 });
                }
              });
            });
          } else {
            self.$page.$dom.scrollToElement(anchor, { offset: 0 });
          }
        } catch(e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function() { setTimeout(run, 50); });
      } else {
        setTimeout(run, 80);
      }
    },

    // ========== 工具方法 ==========
    fmtRelative: function(ts) {
      if (!ts) return '';
      var now = Math.floor(Date.now() / 1000);
      var d = now - ts;
      if (d < 60) return '刚刚';
      if (d < 3600) return Math.floor(d / 60) + '分前';
      if (d < 86400) return Math.floor(d / 3600) + '时前';
      var dt = new Date(ts * 1000);
      return (dt.getMonth() + 1) + '/' + dt.getDate();
    },

    getContentLen: function(msg) {
      if (!msg) return 0;
      var len = 0;
      if (msg.content) {
        if (typeof msg.content === 'string') len += msg.content.length;
        else len += JSON.stringify(msg.content).length;
      }
      if (msg.reasoning) len += String(msg.reasoning).length;
      return len;
    },

    buildDisplayTextFromRenderable: function(c) {
      if (!c) return '';
      if (typeof c === 'string') return c;
      if (Array.isArray(c)) {
        var texts = [];
        for (var i = 0; i < c.length; i++) {
          if (c[i] && c[i].type === 'text' && c[i].text) {
            texts.push(c[i].text);
          } else if (c[i] && c[i].type === 'image_url') {
            texts.push('[图片]');
          }
        }
        return texts.join(' ');
      }
      return String(c);
    },

    getDisplayText: function(msg) {
      if (!msg) return '';
      return this.buildDisplayTextFromRenderable(this.getRenderableContent(msg));
    },

    isImageUrl: function(u) {
      if (!u || typeof u !== 'string') return false;
      if (/^https?:\/\/.+\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(u)) return true;
      if (/^file:\/\/.+\.(png|jpe?g|gif|webp|bmp)$/i.test(u)) return true;
      return false;
    },

    parseContent: function(content) {
      if (!content) return [{ type: 'text', text: '' }];
      if (Array.isArray(content)) {
        var parts = [];
        for (var i = 0; i < content.length; i++) {
          var item = content[i];
          if (item.type === 'text' && item.text) {
            parts.push({ type: 'text', text: item.text });
          } else if (item.type === 'image_url' && item.image_url && item.image_url.url) {
            parts.push({ type: 'image', src: item.image_url.url });
          }
        }
        if (parts.length === 0) parts.push({ type: 'text', text: '' });
        return parts;
      }
      var s = String(content);
      if (!s) return [{ type: 'text', text: '' }];
      
      var result = [];
      // 1. 匹配 <image>内容</image> 标签
      // 2. 匹配普通的 http/https 链接
      var re = /(<image>([\s\S]*?)<\/image>)|(https?:\/\/[^\s]+)/g;
      var last = 0;
      var m;
      while ((m = re.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) {
          result.push({ type: 'text', text: s.slice(last, idx) });
        }
        
        if (m[1]) {
          // 匹配到了 <image> 标签
          var tagContent = m[2] || '';
          var imgSrc = createChatImageUrl(tagContent);
          result.push({ type: 'image', src: imgSrc });
        } else if (m[3]) {
          // 匹配到了普通 URL
          var url = m[3];
          if (this.isImageUrl(url)) {
            result.push({ type: 'image', src: url });
          } else {
            result.push({ type: 'text', text: url });
          }
        }
        last = idx + m[0].length;
      }
      if (last < s.length) result.push({ type: 'text', text: s.slice(last) });
      if (result.length === 0) result.push({ type: 'text', text: s });
      return result;
    },

    // ========== 云端账号与同步（stc 网关 · 分块 LWW） ==========
    readLoginSession: function() {
      if (!this.Dbase) return null;
      try {
        var s = this.Dbase.read(LOGIN_SESSION_KEY);
        if (s && typeof s === 'object') return s;
      } catch (e) {}
      return null;
    },

    readCloudCookie: function() {
      var s = this.readLoginSession();
      if (s && s.cookie) return String(s.cookie).trim();
      return '';
    },

    // 登录过期时用保存的 pw 静默续登，回写 sys_login_session（设置页同源）
    reloginQuiet: function() {
      var self = this;
      if (this._authRetryBusy || !this.Fetch) return Promise.resolve(false);
      var sess = this.readLoginSession();
      if (!sess || !sess.id || !sess.pw) return Promise.resolve(false);
      var account = String(sess.id).replace('@qq.com', '').trim();
      if (!account) return Promise.resolve(false);
      this._authRetryBusy = true;
      return this.Fetch.fetch(AUTH_LOGIN_URL, {
        method: 'POST', timeout: 15, verifySSL: false,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: account, pw: String(sess.pw) })
      }).then(function(res) {
        self._authRetryBusy = false;
        var data = null;
        try { data = res.json(); } catch (e) { try { data = JSON.parse(res.text()); } catch (e2) {} }
        if (data && data.code === 1 && data.cookie) {
          sess.cookie = data.cookie;
          try { self.Dbase.write(LOGIN_SESSION_KEY, sess); } catch (e3) {}
          self.cloudLoggedIn = true;
          return true;
        }
        return false;
      }).catch(function() {
        self._authRetryBusy = false;
        return false;
      });
    },

    refreshCloudAccount: function() {
      var self = this;
      var ck = this.readCloudCookie();
      this.cloudLoggedIn = !!ck;
      if (!ck || !this.Fetch) return;
      this.Fetch.fetch(STC_USER_INFO_URL, {
        method: 'GET', timeout: 15, verifySSL: false,
        headers: { 'Authorization': 'Bearer ' + ck }
      }).then(function(res) {
        if (!res.ok) return;
        var data = null;
        try { data = res.json(); } catch (e) { try { data = JSON.parse(res.text()); } catch (e2) {} }
        if (data && data.code === 1 && data.data) {
          self.cloudNick = data.data.name || data.data.id || '';
          var money = Number(data.data.money);
          self.cloudMoney = isNaN(money) ? String(data.data.money) : String(Math.round(money * 100) / 100);
        }
      }).catch(function() {});
    },

    initCloud: function() {
      var ck = this.readCloudCookie();
      this.cloudLoggedIn = !!ck;
      if (!ck) return;
      this.refreshCloudAccount();
      this.pull();
    },

    onCloudPageShown: function() {
      var ck = this.readCloudCookie();
      var was = this.cloudLoggedIn;
      this.cloudLoggedIn = !!ck;
      if (!ck) return;
      if (!was) this.refreshCloudAccount();
      if (!this._didPullOnce || Date.now() - this._lastShowPullAt > 60000) this.pull();
    },

    flushCloudSync: function() {
      if (this._pushTimer) { clearTimeout(this._pushTimer); this._pushTimer = null; }
      this.pushDirty();
    },

    manualSync: function() {
      this.cloudSyncState = 'syncing';
      this.cloudSyncText = '同步中...';
      this.refreshCloudAccount();
      this.pushDirty(true);
    },

    fmtSyncTime: function() {
      var d = new Date();
      var h = String(d.getHours()); if (h.length < 2) h = '0' + h;
      var m = String(d.getMinutes()); if (m.length < 2) m = '0' + m;
      return h + ':' + m;
    },

    // ---- 脏块标记 ----
    markDirtyChat: function(sid) {
      if (!sid) return;
      this.dirtyPieces['chat:' + sid] = true;
      this.schedulePush();
    },
    markDirtyPreset: function() {
      this.dirtyPieces['preset:main'] = true;
      this.schedulePush();
    },
    markDirtyConfig: function() {
      this.dirtyPieces['config:main'] = true;
      this.schedulePush();
    },
    markChatDeleted: function(sid) {
      var key = 'chat:' + sid;
      delete this.dirtyPieces[key];
      delete this.syncRevs[key];
      this.pendingDeletes[key] = true;
      this.markDirtyConfig(); // chatList 变更
    },
    markAllDirty: function() {
      for (var sid in this.messageStore) {
        this.dirtyPieces['chat:' + sid] = true;
      }
      this.dirtyPieces['preset:main'] = true;
      this.markDirtyConfig();
    },

    schedulePush: function() {
      var self = this;
      if (self._pushTimer) clearTimeout(self._pushTimer);
      self._pushTimer = setTimeout(function() {
        self._pushTimer = null;
        self.pushDirty();
      }, 1500);
    },

    // 同步副本剥离 base64 图片（本地全量保留，云端不带图省流量）
    stripImagesForSync: function(list) {
      if (!Array.isArray(list)) return [];
      var out = [];
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (!m || typeof m !== 'object') continue;
        var c = m.content;
        if (Array.isArray(c)) {
          var parts = [];
          var dropped = 0;
          for (var j = 0; j < c.length; j++) {
            var part = c[j];
            if (part && part.type === 'image_url' && part.image_url
                && typeof part.image_url.url === 'string'
                && part.image_url.url.indexOf('data:') === 0) {
              dropped++;
              continue;
            }
            parts.push(part);
          }
          if (parts.length === 0) parts.push({ type: 'text', text: dropped > 0 ? '[图片]' : '' });
          out.push({ role: m.role, content: parts, reasoning: m.reasoning || '' });
          continue;
        }
        out.push({ role: m.role, content: c, reasoning: m.reasoning || '' });
      }
      return out;
    },

    // 超限时砍最旧 1/4 消息直至塞得下（服务端硬限 4MB/块）
    fitPiece: function(piece) {
      var LIMIT = 3.8 * 1024 * 1024;
      if (JSON.stringify(piece).length <= LIMIT) return piece;
      if (piece.kind !== 'chat') return null;
      var msgs = piece.data.messages;
      while (msgs.length > 1) {
        msgs = msgs.slice(Math.floor(msgs.length / 4));
        piece.data.messages = msgs;
        if (JSON.stringify(piece).length <= LIMIT) return piece;
      }
      return null;
    },

    buildSyncPiece: function(kind, id) {
      try {
        if (kind === 'chat') {
          var list = this.messageStore[id];
          if (!Array.isArray(list) || list.length === 0) return null; // 空会话不上云
          return this.fitPiece({
            kind: 'chat', id: String(id), rev: Date.now(),
            data: { messages: this.stripImagesForSync(list) }
          });
        }
        if (kind === 'preset') {
          var presets = [];
          for (var i = 0; i < this.presets.length; i++) {
            presets.push({ name: this.presets[i].name, messages: this.stripImagesForSync(this.presets[i].messages) });
          }
          return { kind: 'preset', id: 'main', rev: Date.now(), data: { presets: presets, currentPresetName: this.currentPresetName } };
        }
        if (kind === 'config') {
          return { kind: 'config', id: 'main', rev: Date.now(), data: {
            chatList: this.chatList,
            currentChatId: this.currentChatId,
            chatCounter: this.chatCounter,
            model: this.model,
            totalRetention: this.totalRetention,
            cotRetention: this.cotRetention,
            reasoningDisplayEnabled: this.reasoningDisplayEnabled,
            normalizeThinkTagsEnabled: this.normalizeThinkTagsEnabled
          } };
        }
      } catch (e) { return null; }
      return null;
    },

    pushDirty: function(manual) {
      var self = this;
      if (!this.Fetch) return;
      var ck = this.readCloudCookie();
      if (!ck) {
        if (manual) { this.cloudSyncState = 'offline'; this.cloudSyncText = '未登录，无法同步'; }
        return;
      }
      var pieceKeys = [];
      for (var k in this.dirtyPieces) { if (this.dirtyPieces[k]) pieceKeys.push(k); }
      var delKeys = [];
      for (var dk in this.pendingDeletes) { if (this.pendingDeletes[dk]) delKeys.push(dk); }
      if (pieceKeys.length === 0 && delKeys.length === 0) {
        if (manual) this.pull();
        return;
      }

      var pieces = [];
      var skippedRuns = 0;
      for (var i = 0; i < pieceKeys.length; i++) {
        var key = pieceKeys[i];
        var ci = key.indexOf(':');
        var kind = key.slice(0, ci), id = key.slice(ci + 1);
        if (kind === 'chat' && this.sessionRuns[id]) { skippedRuns++; continue; } // 生成完再推
        var piece = this.buildSyncPiece(kind, id);
        if (!piece) { delete this.dirtyPieces[key]; continue; }
        pieces.push(piece);
      }
      if (pieces.length === 0 && delKeys.length === 0) {
        if (manual) this.pull();
        return;
      }
      var deletes = [];
      for (var j = 0; j < delKeys.length; j++) {
        var dkey = delKeys[j];
        var di = dkey.indexOf(':');
        deletes.push({ kind: dkey.slice(0, di), id: dkey.slice(di + 1), rev: Date.now() });
      }

      this.cloudSyncState = 'syncing';
      this.Fetch.fetch(STC_SYNC_PUSH_URL, {
        method: 'POST', timeout: 30, verifySSL: false,
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + ck },
        body: JSON.stringify({ pieces: pieces, deletes: deletes })
      }).then(function(res) {
        var data = null;
        try { data = res.json(); } catch (e) { try { data = JSON.parse(res.text()); } catch (e2) {} }
        if (res.ok && data && data.code === 1 && data.data) {
          var rd = data.data;
          var rej = {};
          var rl = rd.rejected || [];
          for (var x = 0; x < rl.length; x++) rej[rl[x].kind + ':' + rl[x].id] = rl[x];
          for (var y = 0; y < pieces.length; y++) {
            var pk = pieces[y].kind + ':' + pieces[y].id;
            var r = rej[pk];
            if (!r) {
              self.syncRevs[pk] = pieces[y].rev;
              delete self.dirtyPieces[pk];
            } else if (r.reason === 'stale') {
              delete self.dirtyPieces[pk]; // 服务端有更新，拉回来对齐
              self.pull();
            } else if (r.reason === 'deleted_newer') {
              delete self.dirtyPieces[pk];
              if (pieces[y].kind === 'chat' && !self.sessionRuns[pieces[y].id]) {
                self.applyLocalChatDelete(pieces[y].id); // 云端已判死，本地同步删除
              }
            } else {
              delete self.dirtyPieces[pk]; // piece_too_large 等：放弃该块，避免死循环
            }
          }
          for (var z = 0; z < deletes.length; z++) {
            delete self.pendingDeletes[deletes[z].kind + ':' + deletes[z].id];
          }
          if (rd.doc_rev) self.syncCursor = Math.max(self.syncCursor, Number(rd.doc_rev) || 0);
          self.cloudSyncState = 'idle';
          self.cloudSyncText = self.fmtSyncTime() + (skippedRuns > 0 ? ' 已同步（' + skippedRuns + ' 个生成中会话稍后推）' : ' 已同步');
          self.scheduleSave();
          if (manual) self.pull();
        } else if ((res.status === 401 || res.status === 403) && !manual) {
          self.reloginQuiet().then(function(ok) {
            if (!ok) { self.cloudSyncState = 'offline'; self.cloudSyncText = '登录过期'; }
          });
        } else if (res.status === 401 || res.status === 403) {
          self.cloudSyncState = 'offline';
          self.cloudSyncText = '登录过期，请到设置页重新登录';
        } else {
          self.cloudSyncState = 'error';
          self.cloudSyncText = '同步失败 (' + (res.status || 'err') + ')';
        }
      }).catch(function() {
        self.cloudSyncState = 'offline';
        self.cloudSyncText = '网络不可达';
      });
    },

    pull: function(isAuthRetry) {
      var self = this;
      if (!this.Fetch || this._pullInFlight) return;
      var ck = this.readCloudCookie();
      if (!ck) return;
      this._pullInFlight = true;
      this.Fetch.fetch(STC_SYNC_STATE_URL + '?since=' + (this.syncCursor || 0), {
        method: 'GET', timeout: 20, verifySSL: false,
        headers: { 'Authorization': 'Bearer ' + ck }
      }).then(function(res) {
        self._pullInFlight = false;
        var data = null;
        try { data = res.json(); } catch (e) { try { data = JSON.parse(res.text()); } catch (e2) {} }
        if (res.ok && data && data.code === 1 && data.data) {
          self.applyPulled(data.data);
          self._didPullOnce = true;
          self._lastShowPullAt = Date.now();
        } else if ((res.status === 401 || res.status === 403) && !isAuthRetry) {
          self.reloginQuiet().then(function(ok) { if (ok) self.pull(true); });
        }
      }).catch(function() {
        self._pullInFlight = false;
      });
    },

    applyLocalChatDelete: function(sid) {
      sid = String(sid);
      if (this.messageStore[sid]) delete this.messageStore[sid];
      var keep = [];
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) !== sid) keep.push(this.chatList[i]);
      }
      this.chatList = keep;
      if (String(this.currentChatId) === sid) {
        if (this.chatList.length > 0) {
          this.currentChatId = String(this.chatList[0].id);
          if (!this.messageStore[this.currentChatId]) this.messageStore[this.currentChatId] = [];
          this.messages = this.messageStore[this.currentChatId];
        } else {
          this.createNewChat();
        }
      }
    },

    // 把服务端拉回的文档合并进本地（逐块比 rev，生成中的会话先挂账）
    applyPulled: function(d) {
      var self = this;
      var changed = false;
      var pieces = (d && d.pieces) || {};
      var tombs = (d && d.tombstones) || {};

      var cm = pieces.chat || {};
      for (var sid in cm) {
        var p = cm[sid];
        var key = 'chat:' + sid;
        var serverRev = Number(p && p.rev) || 0;
        if (serverRev <= (this.syncRevs[key] || 0)) continue;
        if (this.sessionRuns[sid]) {
          if (!this._stashPull) this._stashPull = {};
          this._stashPull[sid] = { piece: p };
          continue;
        }
        this.syncRevs[key] = serverRev;
        this.messageStore[sid] = (p && p.data && Array.isArray(p.data.messages)) ? p.data.messages : [];
        var entry = null;
        for (var i = 0; i < this.chatList.length; i++) {
          if (String(this.chatList[i].id) === String(sid)) { entry = this.chatList[i]; break; }
        }
        var msgs = this.messageStore[sid];
        var lastMsg = '';
        for (var li = msgs.length - 1; li >= 0; li--) {
          if (msgs[li] && (msgs[li].content || msgs[li].reasoning)) { lastMsg = this.getDisplayText(msgs[li]); break; }
        }
        if (entry) {
          entry.lastMsg = String(lastMsg).slice(0, 30);
          entry.lastTime = Math.floor(Date.now() / 1000);
        } else {
          this.chatList.unshift({ id: String(sid), name: '同步会话', lastMsg: String(lastMsg).slice(0, 30), lastTime: Math.floor(Date.now() / 1000) });
        }
        if (String(this.currentChatId) === String(sid)) this.messages = this.messageStore[sid];
        changed = true;
      }

      var presetPiece = pieces.preset && pieces.preset.main;
      if (presetPiece && (Number(presetPiece.rev) || 0) > (this.syncRevs['preset:main'] || 0)) {
        this.syncRevs['preset:main'] = Number(presetPiece.rev) || 0;
        var pd = presetPiece.data || {};
        if (Array.isArray(pd.presets)) {
          this.presets = JSON.parse(JSON.stringify(pd.presets));
        }
        if (typeof pd.currentPresetName === 'string') this.currentPresetName = pd.currentPresetName;
        changed = true;
      }

      var configPiece = pieces.config && pieces.config.main;
      if (configPiece && (Number(configPiece.rev) || 0) > (this.syncRevs['config:main'] || 0)) {
        this.syncRevs['config:main'] = Number(configPiece.rev) || 0;
        this.applyPulledConfig(configPiece.data || {});
        changed = true;
      }

      for (var tk in tombs) {
        if (tk.indexOf('chat:') !== 0) continue;
        var tid = tk.slice(5);
        if (this.sessionRuns[tid]) {
          if (!this._stashPull) this._stashPull = {};
          this._stashPull[tid] = { tombstone: Number(tombs[tk]) || 0 };
          continue;
        }
        this.applyLocalChatDelete(tid);
        this.syncRevs[tk] = Number(tombs[tk]) || 0;
        changed = true;
      }

      if (d && d.doc_rev) this.syncCursor = Math.max(this.syncCursor, Number(d.doc_rev) || 0);
      if (changed) {
        this.chatList = this.chatList.slice();
        this.ensureState();
        this.syncRunView();
        this.scheduleSave();
      }
    },

    applyPulledConfig: function(c) {
      // chatList 并集合并：服务端顺序在前，本地独有的会话不丢
      if (Array.isArray(c.chatList)) {
        var merged = [];
        var seen = {};
        var src = c.chatList;
        for (var i = 0; i < src.length; i++) {
          if (src[i] && src[i].id !== undefined) {
            merged.push(src[i]);
            seen[String(src[i].id)] = true;
          }
        }
        for (var j = 0; j < this.chatList.length; j++) {
          if (!seen[String(this.chatList[j].id)]) merged.push(this.chatList[j]);
        }
        this.chatList = merged;
      }
      if (typeof c.chatCounter === 'number') this.chatCounter = Math.max(this.chatCounter, c.chatCounter);
      if (typeof c.model === 'string' && c.model) this.model = c.model;
      if (typeof c.totalRetention === 'number') this.totalRetention = c.totalRetention;
      if (typeof c.cotRetention === 'number') this.cotRetention = c.cotRetention;
      if (typeof c.reasoningDisplayEnabled === 'boolean') this.reasoningDisplayEnabled = c.reasoningDisplayEnabled;
      if (typeof c.normalizeThinkTagsEnabled === 'boolean') this.normalizeThinkTagsEnabled = c.normalizeThinkTagsEnabled;
      if (typeof c.currentChatId === 'string' && c.currentChatId) this.currentChatId = c.currentChatId;
    },

    // 生成中的会话：回合收尾时补采纳挂账的远端变更
    applyStashedPullFor: function(sid) {
      var st = this._stashPull && this._stashPull[sid];
      if (!st) return;
      delete this._stashPull[sid];
      if (st.tombstone) {
        this.applyLocalChatDelete(sid);
        this.syncRevs['chat:' + sid] = st.tombstone;
        this.scheduleSave();
        return;
      }
      // 远端比本地新的话，本地这轮生成结果先推上去再覆盖：直接以本地为准，
      // 把远端 rev 记低一档不采纳（下一轮推送会把本地内容带上去）
      this.markDirtyChat(sid);
    },

    // ========== 数据持久化 ==========
    loadData: function() {
      if (!this.Dbase) { this.ensureState(); return; }
      try {
        var s = this.Dbase.read('ai_chat_history');
        if (s) {
          if (Array.isArray(s.chatList)) this.chatList = s.chatList;
          if (s.messageStore && typeof s.messageStore === 'object') this.messageStore = s.messageStore;
          if (s.currentChatId) this.currentChatId = s.currentChatId;
          if (typeof s.chatCounter === 'number') this.chatCounter = s.chatCounter;
          if (s.model) this.model = s.model;
          if (typeof s.sideCollapsed === 'boolean') this.sideCollapsed = s.sideCollapsed;
          if (typeof s.totalRetention === 'number') this.totalRetention = s.totalRetention;
          if (typeof s.cotRetention === 'number') this.cotRetention = s.cotRetention;
          if (typeof s.reasoningDisplayEnabled === 'boolean') this.reasoningDisplayEnabled = s.reasoningDisplayEnabled;
          if (typeof s.normalizeThinkTagsEnabled === 'boolean') this.normalizeThinkTagsEnabled = s.normalizeThinkTagsEnabled;

          if (Array.isArray(s.presets)) this.presets = s.presets;
          if (typeof s.currentPresetName === 'string') this.currentPresetName = s.currentPresetName;

          // 云端同步簿记（rev/游标/脏块/待删）
          if (s.syncRevs && typeof s.syncRevs === 'object') this.syncRevs = s.syncRevs;
          if (typeof s.syncCursor === 'number') this.syncCursor = s.syncCursor;
          if (s.dirtyPieces && typeof s.dirtyPieces === 'object') this.dirtyPieces = s.dirtyPieces;
          if (s.pendingDeletes && typeof s.pendingDeletes === 'object') this.pendingDeletes = s.pendingDeletes;

          // 兼容旧版数据
          if (Array.isArray(s.messages) && (!s.chatList || s.chatList.length === 0)) {
            var id = String(Date.now()) + '_1';
            this.chatList = [{ id: id, name: '对话 1', lastMsg: '', lastTime: 0 }];
            this.messageStore = {};
            this.messageStore[id] = s.messages;
            this.currentChatId = id;
            this.chatCounter = 1;
          }
        }
      } catch(e) {}
      this.ensureState();
    },

    saveData: function() {
      if (!this.Dbase) return;
      if (this.currentChatId) {
        this.messageStore[this.currentChatId] = this.messages;
      }
      try {
        this.Dbase.write('ai_chat_history', {
          chatList: this.chatList,
          messageStore: this.messageStore,
          currentChatId: this.currentChatId,
          chatCounter: this.chatCounter,
          model: this.model,
          sideCollapsed: this.sideCollapsed,
          totalRetention: this.totalRetention,
          cotRetention: this.cotRetention,
          reasoningDisplayEnabled: this.reasoningDisplayEnabled,
          normalizeThinkTagsEnabled: this.normalizeThinkTagsEnabled,
          presets: this.presets,
          currentPresetName: this.currentPresetName,
          syncRevs: this.syncRevs,
          syncCursor: this.syncCursor,
          dirtyPieces: this.dirtyPieces,
          pendingDeletes: this.pendingDeletes
        });
      } catch(e) {}
    },

    scheduleSave: function() {
      var self = this;
      if (self.saveTimer) clearTimeout(self.saveTimer);
      self.saveTimer = setTimeout(function() { self.saveData(); }, 300);
    },

    // 一键从 LoliMedia（媒体端）拷贝完整记录：两边酒馆同键同构（ai_chat_history），
    // 媒体端数据独立在 /userdisk/mdio/datas/，主体在 /userdisk/loli/datas/，
    // 直接 Shell cat 媒体端的 .db 文件（内容为 JSON 文本），解析后整库换入再落盘
    importFromMediaApp: function() {
      var shell = this.shell || (this.bridge && this.bridge.Shell) || null;
      if (!shell || !shell.exec) {
        this.importStatus = 'Shell 不可用，无法读取媒体端数据';
        return;
      }
      this.importStatus = '正在读取媒体端数据...';
      var res = '';
      try { res = shell.exec('cat "/userdisk/mdio/datas/ai_chat_history.db" 2>/dev/null'); } catch (e) {}
      var text = String((res && typeof res === 'object' ? (res.output !== undefined ? res.output : res.data) : res) || '').trim();
      if (!text || text.charAt(0) !== '{') {
        this.importStatus = '媒体端没有酒馆记录（或读取失败）';
        return;
      }
      var s = null;
      try { s = JSON.parse(text); } catch (e2) {}
      if (!s || typeof s !== 'object' || !Array.isArray(s.chatList) || !s.messageStore) {
        this.importStatus = '媒体端数据解析失败';
        return;
      }
      // 换库前停掉所有在跑的生成，避免 run 还握着旧数组引用
      this.stopAllRuns();
      this.chatList = s.chatList;
      this.messageStore = s.messageStore;
      this.currentChatId = s.currentChatId || (this.chatList.length > 0 ? String(this.chatList[0].id) : '');
      this.chatCounter = typeof s.chatCounter === 'number' ? s.chatCounter : this.chatList.length;
      if (typeof s.model === 'string' && s.model) this.model = s.model;
      if (typeof s.totalRetention === 'number') this.totalRetention = s.totalRetention;
      if (typeof s.cotRetention === 'number') this.cotRetention = s.cotRetention;
      if (typeof s.reasoningDisplayEnabled === 'boolean') this.reasoningDisplayEnabled = s.reasoningDisplayEnabled;
      if (typeof s.normalizeThinkTagsEnabled === 'boolean') this.normalizeThinkTagsEnabled = s.normalizeThinkTagsEnabled;
      if (Array.isArray(s.presets)) this.presets = s.presets;
      if (typeof s.currentPresetName === 'string') this.currentPresetName = s.currentPresetName;
      this.inputText = '';
      this.pendingImages = [];
      this.selectedMsgIndex = null;
      this.ensureState();
      this.syncRunView();
      this.scrollToBottom(true);
      this.scheduleSave();
      var msgCount = 0;
      for (var k in this.messageStore) {
        if (Array.isArray(this.messageStore[k])) msgCount += this.messageStore[k].length;
      }
      this.importStatus = '已导入 ' + this.chatList.length + ' 个会话 · ' + msgCount + ' 条消息 · '
        + (this.presets || []).length + ' 个预设（云端模式：已登录则稍后自动上云）';
      // 换库内容全部标脏，让同步引擎把导入结果推上云
      this.syncRevs = {};
      this.pendingDeletes = {};
      this.markAllDirty();
    },

    ensureState: function() {
      if (!this.messageStore || typeof this.messageStore !== 'object') this.messageStore = {};
      if (!Array.isArray(this.chatList)) this.chatList = [];
      if (!this.currentChatId && this.chatList.length > 0) this.currentChatId = this.chatList[0].id;
      if (!this.currentChatId) { this.createNewChat(); return; }
      if (!this.messageStore[this.currentChatId]) this.messageStore[this.currentChatId] = [];
      this.messages = this.messageStore[this.currentChatId];
    }
  }
}
</script>
<style scoped>
/* =========================================
   AI 酒馆 · doge 统一设计语言（与小说/漫画页一致）
   深色双表面：#070B14 底 / #121A2E 卡 / #1B2745 三级
   强调：#0E5A4E 底 + #9DF2DA 字；正文 #E6EEFC；次要 #8C9AB4
   危险：#7a0f1c 底 + #FFD9E6 字
   Weex 约束：只用单类名选择器、样式写长手、lines 是 CSS 属性
   ========================================= */
.app {
  flex: 1;
  height: 100%;
  background-color: #070B14;
  flex-direction: row;
}

.text-accent {
  color: #9DF2DA;
  font-weight: bold;
}

/* ===== 左侧边栏 ===== */
.sidebar {
  width: 20%;
  height: 100%;
  background-color: #070B14;
  flex-direction: column;
}

.side-header {
  height: 42px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 10px;
  padding-right: 8px;
  flex-shrink: 0;
}

.side-btns {
  flex-direction: row;
}

.hdr-btn {
  width: 32px;
  height: 32px;
  border-radius: 14px;
  background-color: #121A2E;
  justify-content: center;
  align-items: center;
  margin-left: 6px;
}

.hdr-btn:active {
  opacity: 0.6;
}

.hdr-btn-accent {
  background-color: #0E5A4E;
}

.hdr-btn-ter {
  background-color: #1B2745;
}

.hdr-btn-t {
  color: #E6EEFC;
  font-size: 16px;
}

.hdr-btn-t-accent {
  color: #9DF2DA;
  font-weight: bold;
}

/* ===== 模型选择器（左侧栏内） ===== */
.model-section {
  padding-left: 8px;
  padding-right: 8px;
  padding-top: 4px;
  padding-bottom: 8px;
  flex-shrink: 0;
}

.model-cur {
  height: 34px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  background-color: #121A2E;
  border-radius: 14px;
  padding-left: 10px;
  padding-right: 10px;
}

.model-cur:active {
  opacity: 0.6;
}

.model-dot {
  width: 6px;
  height: 6px;
  border-radius: 8px;
  background-color: #0E5A4E;
  margin-right: 6px;
  flex-shrink: 0;
}

.model-cur-t {
  color: #E6EEFC;
  font-size: 11px;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
}

.model-arr {
  color: #8C9AB4;
  font-size: 9px;
  margin-left: 4px;
}

.model-list-wrap {
  margin-top: 6px;
  background-color: #121A2E;
  border-radius: 14px;
  overflow: hidden;
}

.model-list-scroll {
  max-height: 100px;
}

.model-loading {
  height: 28px;
  justify-content: center;
  align-items: center;
}

.model-loading-t {
  color: #8C9AB4;
  font-size: 10px;
}

.mdl-item {
  height: 32px;
  padding-left: 10px;
  padding-right: 10px;
  justify-content: center;
  border-radius: 10px;
}

.mdl-item:active {
  opacity: 0.6;
}

.mdl-active {
  background-color: #1B2745;
}

.mdl-name {
  color: #8C9AB4;
  font-size: 11px;
  lines: 1;
  text-overflow: ellipsis;
}

.mdl-refresh {
  height: 30px;
  justify-content: center;
  align-items: center;
}

.mdl-refresh:active {
  opacity: 0.6;
}

.mdl-refresh-t {
  color: #9DF2DA;
  font-size: 10px;
  font-weight: bold;
}

/* ===== 对话列表 ===== */
.side-scroll {
  flex: 1;
}

.cl-item {
  flex-direction: row;
  align-items: center;
  padding-top: 9px;
  padding-bottom: 9px;
  padding-left: 10px;
  padding-right: 8px;
  border-radius: 14px;
  margin-left: 6px;
  margin-right: 6px;
  margin-bottom: 2px;
}

.cl-item:active {
  opacity: 0.6;
}

.cl-active {
  background-color: #121A2E;
}

.cl-body {
  flex: 1;
  flex-direction: column;
}

.cl-row1 {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
}

.cl-name {
  color: #E6EEFC;
  font-size: 12px;
  font-weight: 500;
  flex: 1;
  lines: 1;
  text-overflow: ellipsis;
}

.cl-time {
  color: #8C9AB4;
  font-size: 9px;
  margin-left: 4px;
}

.cl-preview {
  color: #8C9AB4;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
}

.cl-run {
  color: #9DF2DA;
  font-size: 10px;
  margin-top: 2px;
}

.cl-del {
  width: 30px;
  height: 30px;
  border-radius: 14px;
  justify-content: center;
  align-items: center;
  margin-left: 4px;
  background-color: #1B2745;
}

.cl-del:active {
  background-color: #7a0f1c;
}

.cl-del-t {
  color: #8C9AB4;
  font-size: 14px;
}

.side-empty {
  justify-content: center;
  align-items: center;
  padding-top: 40px;
}

.side-empty-t {
  color: #8C9AB4;
  font-size: 11px;
}

/* ===== 中间聊天区 ===== */
.chat-zone {
  flex: 1;
  height: 100%;
  flex-direction: column;
  background-color: #070B14;
  position: relative;
}

.side-expand-hit {
  position: absolute;
  top: 12px;
  left: 12px;
  width: 44px;
  height: 44px;
  z-index: 999;
}

.side-expand-btn {
  width: 34px;
  height: 34px;
  border-radius: 14px;
  background-color: #121A2E;
  justify-content: center;
  align-items: center;
}

/* ===== 消息主体 ===== */
.chat-main {
  flex: 1;
  flex-direction: column;
  position: relative;
}

.msg-scroll {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
}

/* 欢迎页 */
.welcome {
  height: 180px;
  justify-content: center;
  align-items: center;
}

.welcome-t1 {
  color: #9DF2DA;
  font-size: 21px;
  font-weight: bold;
  margin-bottom: 6px;
  letter-spacing: 2px;
}

.welcome-t2 {
  color: #8C9AB4;
  font-size: 13px;
  margin-bottom: 16px;
}

/* 消息列表 */
.msg-list {
  padding-top: 10px;
  padding-bottom: 10px;
  padding-left: 12px;
  padding-right: 12px;
}

.msg-row {
  flex-direction: row;
  margin-bottom: 12px;
  align-items: flex-start;
}

.msg-row-r {
  justify-content: flex-end;
}

.msg-row-l {
  justify-content: flex-start;
}

/* 气泡：用户 = 强调底+浅蓝字；AI = 卡面底+左侧强调条 */
.msg-bbl {
  padding-top: 8px;
  padding-bottom: 8px;
  padding-left: 12px;
  padding-right: 12px;
  border-radius: 10px;
  border-width: 1px;
  border-color: transparent;
  flex-shrink: 1;
}

.bbl-u {
  background-color: #0E5A4E;
  border-top-left-radius: 15px;
  border-top-right-radius: 6px;
  border-bottom-right-radius: 15px;
  border-bottom-left-radius: 15px;
}

.bbl-a {
  background-color: #121A2E;
  border-left-width: 3px;
  border-left-color: #0E5A4E;
  border-top-left-radius: 0px;
  border-top-right-radius: 12px;
  border-bottom-right-radius: 12px;
  border-bottom-left-radius: 0px;
}

.bbl-sel {
  border-color: #9DF2DA;
  border-width: 1px;
  border-left-width: 3px;
}

.msg-txt {
  font-size: 15px;
  line-height: 23px;
}

.txt-u {
  color: #9DF2DA;
}

.txt-a {
  color: #E6EEFC;
}

.msg-think {
  background-color: #1B2745;
  border-left-width: 2px;
  border-left-color: #0E5A4E;
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 6px;
  padding-bottom: 6px;
  margin-top: 4px;
  margin-bottom: 8px;
  border-radius: 10px;
}

.msg-think-label {
  color: #8C9AB4;
  font-size: 12px;
  font-weight: bold;
  margin-bottom: 4px;
}

.msg-think-t {
  color: #8C9AB4;
  font-size: 13px;
  font-style: italic;
  line-height: 19px;
}

.msg-think-summary {
  color: #8C9AB4;
  font-size: 13px;
  line-height: 18px;
}

.msg-img {
  width: 180px;
  height: 180px;
  border-radius: 14px;
  margin-top: 6px;
  background-color: #1B2745;
}

/* 打字指示器 */
.typing-row {
  padding-left: 42px;
  padding-top: 4px;
}

.typing-t {
  color: #9DF2DA;
  font-size: 12px;
}

/* ===== 输入栏 ===== */
.input-bar-wrap {
  flex-shrink: 0;
  flex-direction: column;
  background-color: #070B14;
}

/* 图片预览条 */
.img-preview-bar {
  flex-direction: row;
  padding-left: 12px;
  padding-right: 12px;
  padding-top: 8px;
  padding-bottom: 2px;
}

.img-preview-item {
  width: 44px;
  height: 44px;
  margin-right: 8px;
  border-radius: 14px;
  overflow: hidden;
  position: relative;
}

.img-preview-thumb {
  width: 44px;
  height: 44px;
  border-radius: 14px;
  background-color: #1B2745;
}

.img-preview-del {
  position: absolute;
  top: -2px;
  right: -2px;
  width: 16px;
  height: 16px;
  border-radius: 10px;
  background-color: #7a0f1c;
  justify-content: center;
  align-items: center;
}

.img-preview-del-t {
  color: #FFD9E6;
  font-size: 11px;
  font-weight: bold;
}

/* 输入栏主体 */
.input-bar {
  height: 48px;
  flex-direction: row;
  align-items: center;
  padding-left: 12px;
  padding-right: 12px;
  flex-shrink: 0;
}

.inp-field {
  flex: 1;
  height: 34px;
  background-color: #121A2E;
  border-radius: 18px;
  padding-left: 14px;
  padding-right: 14px;
  justify-content: center;
  margin-right: 8px;
}

.inp-field:active {
  opacity: 0.6;
}

.inp-ph {
  color: #8C9AB4;
  font-size: 13px;
}

.inp-val {
  color: #E6EEFC;
  font-size: 13px;
  lines: 1;
  text-overflow: ellipsis;
}

.inp-btns {
  flex-direction: row;
}

.ibtn {
  height: 30px;
  padding-left: 10px;
  padding-right: 10px;
  background-color: transparent;
  border-radius: 14px;
  justify-content: center;
  align-items: center;
  margin-right: 4px;
}

.ibtn:active {
  opacity: 0.6;
}

.ibtn-t {
  color: #8C9AB4;
  font-size: 12px;
  font-weight: bold;
}

.regen-t {
  color: #9DF2DA;
}

.stop-t {
  color: #FFD9E6;
}

.send-btn {
  height: 32px;
  padding-left: 16px;
  padding-right: 16px;
  background-color: #1B2745;
  border-radius: 18px;
  justify-content: center;
  align-items: center;
}

.send-btn:active {
  opacity: 0.6;
}

.send-on {
  background-color: #0E5A4E;
}

.send-t {
  color: #8C9AB4;
  font-size: 13px;
  font-weight: bold;
}

.send-t-on {
  color: #9DF2DA;
}

/* ===== 右侧操作面板 ===== */
.ops {
  width: 180px;
  height: 100%;
  background-color: #070B14;
  flex-direction: column;
}

.ops-scroll {
  flex: 1;
  height: 100%;
}

.ops-section {
  flex: 1;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  padding-left: 10px;
  padding-right: 10px;
  padding-top: 8px;
  padding-bottom: 8px;
}

.ops-sec-title {
  color: #8C9AB4;
  font-size: 10px;
  font-weight: bold;
  margin-bottom: 6px;
  letter-spacing: 1px;
}

/* 消息导航 */
.nav-scroll {
  flex: 1;
  height: 100%;
  min-height: 0;
}

.nav-item {
  flex-direction: row;
  align-items: center;
  padding-top: 6px;
  padding-bottom: 6px;
  padding-left: 8px;
  padding-right: 8px;
  border-radius: 14px;
  margin-bottom: 2px;
}

.nav-item:active {
  opacity: 0.6;
}

.nav-active {
  background-color: #121A2E;
}

.nav-dot {
  width: 5px;
  height: 5px;
  border-radius: 8px;
  margin-right: 8px;
  flex-shrink: 0;
}

.nav-dot-u {
  background-color: #8C9AB4;
}

.nav-dot-a {
  background-color: #0E5A4E;
}

.nav-text {
  color: #8C9AB4;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
  flex: 1;
}

/* 消息操作面板 */
.ops-sel-preview {
  margin-bottom: 8px;
  background-color: #121A2E;
  padding-top: 8px;
  padding-bottom: 8px;
  padding-left: 10px;
  padding-right: 10px;
  border-radius: 14px;
}

.ops-sel-role {
  color: #9DF2DA;
  font-size: 10px;
  font-weight: bold;
  margin-bottom: 4px;
}

.ops-sel-text {
  color: #8C9AB4;
  font-size: 10px;
  line-height: 14px;
  lines: 3;
  text-overflow: ellipsis;
}

.ops-action-btns {
  flex-direction: row;
  margin-bottom: 6px;
}

.ops-abtn {
  flex: 1;
  height: 30px;
  background-color: #121A2E;
  border-radius: 14px;
  justify-content: center;
  align-items: center;
  margin-right: 4px;
}

.ops-abtn:active {
  opacity: 0.6;
}

.ops-abtn-t {
  color: #E6EEFC;
  font-size: 11px;
  font-weight: bold;
}

.ops-abtn-red {
  margin-right: 0;
}

.ops-abtn-t-red {
  color: #FFD9E6;
  font-size: 11px;
  font-weight: bold;
}

/* 存预设 / 分叉副本按钮 */
.ops-fork-btn {
  height: 32px;
  flex-direction: row;
  justify-content: center;
  align-items: center;
  background-color: #121A2E;
  border-radius: 14px;
  margin-bottom: 6px;
}

.ops-fork-btn:active {
  opacity: 0.6;
}

.ops-fork-t {
  color: #9DF2DA;
  font-size: 10px;
  font-weight: bold;
  letter-spacing: 0.5px;
}

/* 取消选中 */
.ops-cancel {
  height: 28px;
  justify-content: center;
  align-items: center;
  border-radius: 14px;
  background-color: #1B2745;
}

.ops-cancel:active {
  opacity: 0.6;
}

.ops-cancel-t {
  color: #8C9AB4;
  font-size: 10px;
}

/* ===== 设置卡片弹窗 ===== */
.modal-mask {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(4, 8, 20, 0.6);
  justify-content: center;
  align-items: center;
}

.modal-card {
  display: flex;
  width: 320px;
  height: 80%;
  max-height: 80%;
  background-color: #121A2E;
  border-radius: 18px;
  padding-top: 20px;
  padding-bottom: 20px;
  padding-left: 20px;
  padding-right: 20px;
  flex-direction: column;
}

.modal-title {
  flex-shrink: 0;
  color: #E6EEFC;
  font-size: 16px;
  font-weight: bold;
  margin-bottom: 12px;
  text-align: center; letter-spacing: 1px;}

.modal-body {
  flex: 1;
  min-height: 0;
  margin-bottom: 16px;
}

.modal-label {
  color: #8C9AB4;
  font-size: 12px;
  margin-bottom: 8px;
}

.modal-input {
  height: 40px;
  background-color: #1B2745;
  border-radius: 14px;
  padding-left: 12px;
  padding-right: 12px;
  justify-content: center;
}

.modal-input:active {
  opacity: 0.6;
}

.modal-input-t {
  color: #E6EEFC;
  font-size: 14px;
  lines: 1;
  text-overflow: ellipsis;
}

.settings-toggle-row {
  margin-top: 14px;
  min-height: 46px;
  padding-left: 12px;
  padding-right: 12px;
  padding-top: 10px;
  padding-bottom: 10px;
  border-radius: 14px;
  background-color: #1B2745;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}

.settings-toggle-copy {
  flex: 1;
  padding-right: 12px;
}

.settings-toggle-title {
  color: #E6EEFC;
  font-size: 14px;
  font-weight: bold;
  margin-bottom: 4px; letter-spacing: 1px;}

.settings-toggle-desc {
  color: #8C9AB4;
  font-size: 12px;
  line-height: 17px;
}

.toggle {
  width: 36px;
  height: 20px;
  border-radius: 14px;
  padding-left: 2px;
  padding-right: 2px;
  justify-content: center;
}

.toggle-on {
  background-color: #0E5A4E;
}

.toggle-off {
  background-color: #121A2E;
}

.toggle-thumb {
  width: 16px;
  height: 16px;
  border-radius: 10px;
  background-color: #9DF2DA;
}

.toggle-thumb-on {
  margin-left: 16px;
}

.modal-hint {
  color: #8C9AB4;
  font-size: 11px;
  margin-top: 8px;
  text-align: right;
}

.modal-footer {
  flex-direction: row;
  justify-content: center;
  flex-shrink: 0;
}

.modal-btn {
  height: 38px;
  width: 130px;
  background-color: #0E5A4E;
  border-radius: 19px;
  justify-content: center;
  align-items: center;
}

.modal-btn:active {
  opacity: 0.6;
}

.modal-btn-t {
  color: #9DF2DA;
  font-size: 14px;
  font-weight: bold;
}

/* ===== 启动动画罩子 ===== */
.boot-cover {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: #070B14;
  z-index: 9999;
  justify-content: center;
  align-items: center;
}

.boot-icon {
  width: 87px;
  height: 87px;
  transition-property: transform;
  transition-duration: 300ms;
  transition-timing-function: cubic-bezier(0.175, 0.885, 0.32, 1.275);
}

/* ===== Ztai chats v2 ===== */
/* --- 品牌条（Ztai v2 统一顶栏） --- */
.zt-brandbar { height: 18px; flex-direction: row; align-items: center; padding-left: 10px; padding-right: 10px; flex-shrink: 0; background-color: rgba(10, 18, 36, 0.72); border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.10); }
.zt-brand { color: #9DF2DA; font-size: 12px; font-weight: bold; letter-spacing: 2px; }
.zt-brand-sp { flex: 1; }
.zt-brand-page { color: #8C9AB4; font-size: 10px; letter-spacing: 1px; }
/* 页面底：深夜海军蓝 → 深海青 渐变 */
.app { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%); }
.sidebar { background-color: #0A1224; background-image: linear-gradient(180deg, #0A1224 0%, #070B14 100%); border-right-width: 1px; border-right-color: rgba(157, 242, 218, 0.10); }
.side-header { border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.08); }
.hdr-btn { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 12px; }
.hdr-btn-accent { background-color: rgba(43, 212, 176, 0.16); border-color: rgba(43, 212, 176, 0.38); }
.hdr-btn-ter { background-color: rgba(124, 156, 245, 0.14); border-color: rgba(124, 156, 245, 0.32); }
.hdr-btn-t-accent { color: #9DF2DA; }
.model-cur { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 12px; }
.model-cur-t { color: #A9B8D4; }
.mdl-active { background-color: #1B2745; }
.mdl-name { color: #8C9AB4; }
.mdl-refresh-t { color: #9DF2DA; }
.cl-item { border-radius: 14px; }
.cl-active { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); }
.cl-name { color: #E6EEFC; }
.cl-time { color: #8C9AB4; }
.cl-preview { color: #8C9AB4; }
.cl-run { color: #2BD4B0; }
.cl-del-t { color: #FF6B61; }
.side-empty-t { color: #8C9AB4; }
/* 聊天主区 */
.chat-zone { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0A1626 60%, #0C2030 100%); }
.welcome-t1 { color: #9DF2DA; letter-spacing: 2px; }
.welcome-t2 { color: #8C9AB4; }
.bbl-u { background-color: #0E5A4E; background-image: linear-gradient(135deg, #11685A 0%, #0E5A4E 100%); border-color: rgba(157, 242, 218, 0.22); }
.bbl-a { background-color: #121A2E; border-width: 1px; border-left-width: 3px; border-color: rgba(157, 242, 218, 0.10); border-left-color: #2BD4B0; }
.bbl-sel { border-color: #9DF2DA; border-left-color: #9DF2DA; }
.txt-a { color: #E6EEFC; }
.txt-u { color: #CFF7EA; }
.msg-think { background-color: #16203A; border-left-color: #2BD4B0; border-radius: 12px; }
.msg-think-label { color: #8C9AB4; }
.msg-think-t { color: #8C9AB4; }
.msg-think-summary { color: #8C9AB4; }
.msg-img { background-color: #16203A; }
.typing-t { color: #8C9AB4; }
/* 输入区 */
.input-bar-wrap { background-color: #070B14; border-top-width: 1px; border-top-color: rgba(157, 242, 218, 0.08); }
.inp-field { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.inp-ph { color: #5E6E8C; }
.inp-val { color: #E6EEFC; }
.ibtn-t { color: #8C9AB4; }
.regen-t { color: #A5B8FF; }
.stop-t { color: #FF6B61; }
.send-btn { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); }
.send-on { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-color: rgba(157, 242, 218, 0.72); }
.send-t { color: #8C9AB4; }
.send-t-on { color: #06251F; }
/* 右侧操作面板 */
.ops { background-color: #0A1224; border-left-width: 1px; border-left-color: rgba(157, 242, 218, 0.10); }
.ops-sec-title { color: #8C9AB4; letter-spacing: 2px; }
.nav-item { border-radius: 12px; }
.nav-active { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); }
.nav-text { color: #A9B8D4; }
.ops-sel-preview { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.ops-sel-role { color: #2BD4B0; }
.ops-sel-text { color: #8C9AB4; }
.ops-abtn { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 12px; }
.ops-abtn-t { color: #E6EEFC; }
.ops-abtn-t-red { color: #FF6B61; }
.ops-fork-btn { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 12px; }
.ops-fork-t { color: #9DF2DA; }
.ops-cancel { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); }
.ops-cancel-t { color: #8C9AB4; }
/* 弹窗 / 输入 */
.modal-mask { background-color: rgba(4, 8, 20, 0.72); }
.modal-card { background-color: #121A2E; background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.modal-title { color: #E6EEFC; letter-spacing: 2px; }
.modal-label { color: #8C9AB4; }
.modal-hint { color: #8C9AB4; }
.modal-input { background-color: #0E1626; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 12px; }
.modal-input-t { color: #E6EEFC; }
.settings-toggle-row { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.settings-toggle-title { color: #E6EEFC; }
.settings-toggle-desc { color: #8C9AB4; }
.toggle-on { background-color: #2BD4B0; }
.toggle-off { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.14); }
.toggle-thumb { background-color: #9DF2DA; }
.modal-btn { background-color: #0E5A4E; border-width: 1px; border-color: rgba(157, 242, 218, 0.35); }
.modal-btn-t { color: #9DF2DA; }
.img-preview-del { background-color: #FF6B61; }
.img-preview-del-t { color: #2A0B09; }
.boot-cover { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 100%); }
/* 补充：删除按钮危险色 + 标题字号 */
.cl-del:active { background-color: rgba(255, 107, 97, 0.20); }
.welcome-t1 { font-size: 19px; }
/* 主确认键：亮薄荷渐变 + 深色字（新增 modal-btn-solid / modal-btn-t-solid） */
.modal-btn-solid { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.72); }
.modal-btn-t-solid { color: #06251F; font-weight: bold; }
</style>
