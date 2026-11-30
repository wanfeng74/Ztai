<template>
  <div class="app">
    <div class="reader-page-shell" :style="pageBrightnessStyle">

    <div v-if="readerInitError" class="reader-init-error">
      <text class="reader-init-title">文件组件未就绪</text>
      <text class="reader-init-desc">请稍后重试，当前文件尚未读取</text>
      <div class="reader-init-retry" @click="retryReaderLoad"><text class="reader-init-retry-text">重试</text></div>
    </div>

    <!-- ===== 默认隐藏的覆盖控制栏 ===== -->
    <div v-if="false && controlsVisible"
      :class="['panel-shell', handMode === 'left' ? 'panel-left' : handMode === 'full' ? 'panel-full' : 'panel-right']">
      <scroller class="panel"
        show-scrollbar="false" over-scroll="30" over-fling="30">
        <div class="panel-content">
      <!-- 书籍信息 -->
      <div class="p-header">
        <div class="panel-title-row">
          <text class="panel-kicker">阅读设置</text>
          <div class="p-close" @click="hideControls"><text class="p-bt">收起</text></div>
        </div>
        <text class="p-title">{{ bookTitle }}</text>
        <div class="reader-meta-row">
          <div class="reader-meta-pill">
            <text class="reader-meta-text">{{ fileSize }}</text>
          </div>
          <div class="reader-meta-pill reader-meta-pill-active">
            <text class="reader-meta-text reader-meta-text-active">{{ progressPercent }}%</text>
          </div>
        </div>
        <div class="prog-bg">
          <div class="prog-fill" :style="{width: progressPercent + '%'}"></div>
        </div>
        <text class="prog-info">{{ fileSize }}  ·  {{ progressPercent }}%  ·  分页{{ paginationProgress }}%</text>
      </div>

      <div class="sep"></div>

      <text class="group-title">翻页</text>

      <!-- 翻页控制 -->
      <div class="p-row p-nav-row">
        <div class="p-btn nav-btn" @click="prevPage"><text class="p-bt">◀</text></div>
        <text class="p-val" style="flex:1">{{ currentPage }}/{{ totalPages }}</text>
        <div class="p-btn nav-btn" @click="nextPage"><text class="p-bt">▶</text></div>
      </div>

      <div class="sep"></div>

          <text class="group-title">更多模式</text>
          <div class="hand-switch">
            <div :class="['hand-btn', handMode === 'left' ? 'hand-btn-active' : '']" @click="confirmHandModeChange('left')">
              <text :class="['hand-text', handMode === 'left' ? 'hand-text-active' : '']">左手模式</text>
            </div>
            <div :class="['hand-btn', handMode === 'full' ? 'hand-btn-active' : '']" @click="confirmHandModeChange('full')">
              <text :class="['hand-text', handMode === 'full' ? 'hand-text-active' : '']">全屏模式</text>
            </div>
            <div :class="['hand-btn', handMode === 'right' ? 'hand-btn-active' : '']" @click="confirmHandModeChange('right')">
              <text :class="['hand-text', handMode === 'right' ? 'hand-text-active' : '']">右手模式</text>
            </div>
          </div>

      <div class="sep"></div>

      <text class="group-title">目录</text>
      <div v-if="chapterIndex.length === 0" class="chapter-empty">
        <text class="chapter-empty-text">未找到章节目录</text>
      </div>
      <div v-else class="chapter-list">
        <div class="chapter-item" v-for="(chapter, idx) in chapterIndex" :key="idx" @click="jumpToChapter(chapter)">
          <text class="chapter-title">{{ chapter.title }}</text>
          <text class="chapter-page">P{{ chapter.page || '?' }}</text>
        </div>
      </div>

      <!-- 跳转 -->
      <div class="p-row mt6">
        <div class="p-inp" @click="openJumpKeyboard">
          <text class="p-inp-text" :class="[jumpInput ? 'p-inp-has' : 'p-inp-placeholder']">{{ jumpInput || '页码' }}</text>
        </div>
        <div class="p-btn primary" @click="jumpToPage">
          <text class="p-bt">GO</text>
        </div>
      </div>

      <div class="p-reading-modes mt6">
        <div class="toggle-row">
          <div class="toggle-copy">
            <text class="toggle-title">滑动翻页</text>
            <text class="toggle-desc">左右滑动切换上一页或下一页</text>
          </div>
          <div class="toggle-switch" :class="[swipePagingEnabled ? 'toggle-switch-on' : '']" @click="toggleSwipePaging">
            <div class="toggle-thumb" :class="[swipePagingEnabled ? 'toggle-thumb-on' : '']"></div>
          </div>
        </div>
        <div class="toggle-row toggle-row-last">
          <div class="toggle-copy">
            <text class="toggle-title">自动翻页</text>
            <text class="toggle-desc">按设定速度自动切换到下一页</text>
          </div>
          <div class="toggle-switch" :class="[autoPageEnabled ? 'toggle-switch-on' : '']" @click="toggleAutoPage">
            <div class="toggle-thumb" :class="[autoPageEnabled ? 'toggle-thumb-on' : '']"></div>
          </div>
        </div>
        <div class="auto-speed-card">
          <div class="p-row">
            <text class="toggle-title">翻页速度</text>
            <text class="auto-speed-value">{{ autoPageSpeedLabel }}</text>
          </div>
          <seekbar class="reader-speed-seekbar" :min="0" :max="4" :value="autoPageSpeedIndex"
            active-color="#45E39B" background-color="#1B2745" :track-size="3" :handle-size="14" handle-color="#F7FAFF"
            @changing="onAutoSpeedChanging" @change="onAutoSpeedChange" />
          <div class="speed-marks">
            <text class="speed-mark" v-for="seconds in [2, 3, 4, 5, 6]" :key="seconds">{{ seconds }}秒</text>
          </div>
        </div>
      </div>

      <div class="sep"></div>

      <text class="group-title">排版</text>

      <!-- 字号设置 -->
      <div class="p-row">
        <text class="p-label">字号</text>
        <div class="p-btn sq" @click="changeFontSize(-1)"><text class="p-bt">A-</text></div>
        <text class="p-val">{{ fontSize }}</text>
        <div class="p-btn sq" @click="changeFontSize(1)"><text class="p-bt">A+</text></div>
      </div>

      <!-- 行距设置 -->
      <div class="p-row mt6">
        <text class="p-label">行距</text>
        <div class="p-btn sq" @click="changeLineHeight(-2)"><text class="p-bt">-</text></div>
        <text class="p-val">{{ lineHeight }}</text>
        <div class="p-btn sq" @click="changeLineHeight(2)"><text class="p-bt">+</text></div>
      </div>

      <div class="p-brightness mt6">
        <text class="group-title group-title-compact">亮度</text>
        <div class="p-row">
          <text class="p-label">亮度</text>
          <text class="p-val bright-val">{{ playbackBrightnessLabel }}</text>
        </div>
        <seekbar class="reader-brightness-seekbar" :min="20" :max="100" :value="Math.round(pageBrightness * 100)"
          active-color="#45E39B" background-color="#222222" :track-size="3" :handle-size="14" handle-color="#F7FAFF"
          @changing="onBrightnessChanging" @change="onBrightnessChange" />
      </div>

      <div class="flex1"></div>

      <!-- 底部返回 -->
      <div class="p-back" @click="goBack">
        <text class="p-bt">← 返回系统</text>
      </div>
        </div>
      </scroller>
    </div>

    <!-- ===== 右侧阅读区 (固定宽 766px) ===== -->
    <div :class="[
      'reader',
      handMode === 'left' ? 'reader-left' : handMode === 'full' ? 'reader-full' : 'reader-right',
      controlsVisible
        ? (handMode === 'left'
            ? 'reader-block-left'
            : handMode === 'full'
              ? 'reader-block-full'
              : 'reader-block-right')
        : ''
    ]">
      
      <!-- 内容区：绝对锁定高度，纯 div，干掉所有 scroller -->
      <div class="r-content"
        :class="[handMode === 'left' ? 'r-content-left' : handMode === 'full' ? 'r-content-full' : 'r-content-right']"
        @touchstart="onReaderTouchStart"
        @touchmove="onReaderTouchMove"
        @touchend="onReaderTouchEnd">
        <div class="reading-stage" :class="[handMode === 'left' ? 'reading-stage-left' : handMode === 'full' ? 'reading-stage-full' : 'reading-stage-right']" :style="pageStageStyle">
          <!-- 核心：每一行独立渲染，强行锁死高度和单行显示，绝不越界 -->
          <text 
            class="r-line"
            v-for="(line, index) in currentLines" 
            :key="index"
            :style="{
              fontSize: fontSize + 'px', 
              height: lineHeight + 'px', 
              lineHeight: lineHeight + 'px'
            }"
          >{{ line }}</text>
        </div>
        <div v-if="!controlsVisible" :class="['reader-hint', handMode === 'left' ? 'reader-hint-left' : handMode === 'full' ? 'reader-hint-full' : 'reader-hint-right']">
          <text class="reader-hint-text">{{ currentPage }}/{{ totalPages }} · {{ progressPercent }}%</text>
        </div>
        <div v-if="!paginationReady" :class="['pagination-badge', handMode === 'left' ? 'pagination-badge-left' : handMode === 'full' ? 'pagination-badge-full' : 'pagination-badge-right']">
          <text class="pagination-badge-text">正在分页 {{ paginationProgress }}%</text>
          <text class="pagination-badge-subtext">已耗时 {{ paginationElapsedLabel }}</text>
          <text class="pagination-badge-subtext">预计 {{ paginationEstimateLabel }}</text>
        </div>
      </div>

    </div>

    <div v-if="controlsVisible && !handModeConfirmVisible" class="controls-close-mask" @click="hideControls"></div>

    <div v-if="controlsVisible"
      :class="['panel-shell', handMode === 'left' ? 'panel-left' : handMode === 'full' ? 'panel-full' : 'panel-right']">
      <scroller class="panel" show-scrollbar="false" over-scroll="30" over-fling="30">
        <div class="panel-content">
          <div class="p-header">
            <div class="panel-title-row">
              <text class="panel-kicker">阅读设置</text>
              <div class="p-close" :style="!fileEditable ? { opacity: '0.35' } : {}" @click="editCurrentPage"><text class="p-bt">编辑本页</text></div>
              <div class="p-close" @click="hideControls"><text class="p-bt">收起</text></div>
            </div>
            <text class="p-title">{{ bookTitle }}</text>
            <div class="reader-meta-row">
              <div class="reader-meta-pill">
                <text class="reader-meta-text">{{ fileSize }}</text>
              </div>
              <div class="reader-meta-pill reader-meta-pill-active">
                <text class="reader-meta-text reader-meta-text-active">{{ progressPercent }}%</text>
              </div>
            </div>
            <div class="prog-bg">
              <div class="prog-fill" :style="{width: progressPercent + '%'}"></div>
            </div>
            <text class="prog-info">{{ fileSize }} · {{ progressPercent }}% · 分页{{ paginationProgress }}%</text>
          </div>

          <div class="sep"></div>

          <div class="controls-menu-tabs">
            <div :class="['controls-menu-tab', controlsMenu === 'settings' ? 'controls-menu-tab-active' : '']" @click="controlsMenu = 'settings'">
              <text :class="['controls-menu-tab-text', controlsMenu === 'settings' ? 'controls-menu-tab-text-active' : '']">设置</text>
            </div>
            <div :class="['controls-menu-tab', controlsMenu === 'toc' ? 'controls-menu-tab-active' : '']" @click="controlsMenu = 'toc'">
              <text :class="['controls-menu-tab-text', controlsMenu === 'toc' ? 'controls-menu-tab-text-active' : '']">目录</text>
            </div>
          </div>

          <div v-if="controlsMenu === 'settings'">
            <text class="group-title">翻页</text>
            <div class="p-row p-nav-row">
              <div class="p-btn nav-btn" @click="prevPage"><text class="p-bt">◀</text></div>
              <text class="p-val" style="flex:1">{{ currentPage }}/{{ totalPages }}</text>
              <div class="p-btn nav-btn" @click="nextPage"><text class="p-bt">▶</text></div>
            </div>

            <div class="sep"></div>

            <text class="group-title">单手模式</text>
            <div class="hand-switch">
              <div :class="['hand-btn', handMode === 'left' ? 'hand-btn-active' : '']" @click="confirmHandModeChange('left')">
                <text :class="['hand-text', handMode === 'left' ? 'hand-text-active' : '']">左手模式</text>
              </div>
              <div :class="['hand-btn', handMode === 'full' ? 'hand-btn-active' : '']" @click="confirmHandModeChange('full')">
                <text :class="['hand-text', handMode === 'full' ? 'hand-text-active' : '']">双手模式</text>
              </div>
              <div :class="['hand-btn', handMode === 'right' ? 'hand-btn-active' : '']" @click="confirmHandModeChange('right')">
                <text :class="['hand-text', handMode === 'right' ? 'hand-text-active' : '']">右手模式</text>
              </div>
            </div>

            <div class="p-row mt6">
              <div class="p-inp" @click="openJumpKeyboard">
                <text class="p-inp-text" :class="[jumpInput ? 'p-inp-has' : 'p-inp-placeholder']">{{ jumpInput || '页码' }}</text>
              </div>
              <div class="p-btn primary" @click="jumpToPage">
                <text class="p-bt">GO</text>
              </div>
            </div>

            <div class="p-reading-modes mt6">
              <div class="toggle-row">
                <div class="toggle-copy">
                  <text class="toggle-title">滑动翻页</text>
                  <text class="toggle-desc">开启后支持左右滑动切换章节</text>
                </div>
                <div class="toggle-switch" :class="[swipePagingEnabled ? 'toggle-switch-on' : '']" @click="toggleSwipePaging">
                  <div class="toggle-thumb" :class="[swipePagingEnabled ? 'toggle-thumb-on' : '']"></div>
                </div>
              </div>
              <div class="toggle-row toggle-row-last">
                <div class="toggle-copy">
                  <text class="toggle-title">自动翻页</text>
                  <text class="toggle-desc">开启后按设定间隔自动翻页</text>
                </div>
                <div class="toggle-switch" :class="[autoPageEnabled ? 'toggle-switch-on' : '']" @click="toggleAutoPage">
                  <div class="toggle-thumb" :class="[autoPageEnabled ? 'toggle-thumb-on' : '']"></div>
                </div>
              </div>
              <div class="auto-speed-card">
                <div class="p-row">
                  <text class="toggle-title">翻页时延</text>
                  <text class="auto-speed-value">{{ autoPageSpeedLabel }}</text>
                </div>
                <seekbar class="reader-speed-seekbar" :min="0" :max="4" :value="autoPageSpeedIndex"
                  active-color="#45E39B" background-color="#1B2745" :track-size="3" :handle-size="14" handle-color="#F7FAFF"
                  @changing="onAutoSpeedChanging" @change="onAutoSpeedChange" />
                <div class="speed-marks">
                  <text class="speed-mark" v-for="seconds in [2, 3, 4, 5, 6]" :key="seconds">{{ seconds }}秒</text>
                </div>
              </div>
            </div>

            <div class="sep"></div>

            <text class="group-title">排版</text>
            <div class="p-row">
              <text class="p-label">字号</text>
              <div class="p-btn sq" @click="changeFontSize(-1)"><text class="p-bt">A-</text></div>
              <text class="p-val">{{ fontSize }}</text>
              <div class="p-btn sq" @click="changeFontSize(1)"><text class="p-bt">A+</text></div>
            </div>

            <div class="p-row mt6">
              <text class="p-label">行距</text>
              <div class="p-btn sq" @click="changeLineHeight(-2)"><text class="p-bt">-</text></div>
              <text class="p-val">{{ lineHeight }}</text>
              <div class="p-btn sq" @click="changeLineHeight(2)"><text class="p-bt">+</text></div>
            </div>

            <div class="p-brightness mt6">
              <text class="group-title group-title-compact">亮度</text>
              <div class="p-row">
                <text class="p-label">亮度</text>
                <text class="p-val bright-val">{{ playbackBrightnessLabel }}</text>
              </div>
              <seekbar class="reader-brightness-seekbar" :min="20" :max="100" :value="Math.round(pageBrightness * 100)"
                active-color="#45E39B" background-color="#222222" :track-size="3" :handle-size="14" handle-color="#F7FAFF"
                @changing="onBrightnessChanging" @change="onBrightnessChange" />
            </div>

            <div class="p-back" @click="goBack">
              <text class="p-bt">← 返回系统</text>
            </div>
          </div>

          <div v-else>
            <text class="group-title">目录</text>
            <div class="current-chapter-card">
              <text class="current-chapter-title">{{ currentChapterTitle || '未命名章节' }}</text>
              <text class="current-chapter-page">第 {{ currentPage }} / {{ totalPages }} 页</text>
            </div>

            <div class="sep"></div>

            <text class="group-title">章节搜索</text>
            <div class="chapter-search-row">
              <div class="chapter-search-input" @click="openChapterSearchKeyboard">
                <text :class="['chapter-search-text', chapterSearchQuery ? 'chapter-search-text-active' : '']">{{ chapterSearchQuery || '输入章节名搜索' }}</text>
              </div>
              <div class="chapter-search-clear" @click="clearChapterSearch">
                  <text class="chapter-search-clear-text">清空</text>
              </div>
            </div>

            <div class="sep"></div>

            <text class="group-title">{{ chapterSearchQuery ? '搜索结果' : '全部章节' }}</text>
            <text class="chapter-list-hint">{{ chapterSearchQuery ? ('共 ' + chapterMenuItems.length + ' 个搜索结果') : ('共 ' + chapterMenuItems.length + ' 个章节') }}</text>
            <div v-if="chapterMenuItems.length === 0" class="chapter-empty">
              <text class="chapter-empty-text">暂无匹配的章节</text>
            </div>
            <div v-else class="chapter-list">
              <div :class="['chapter-item', chapter._active ? 'chapter-item-active' : '']" v-for="chapter in chapterMenuItems" :key="chapter._originIndex" @click="jumpToChapter(chapter)">
                <text :class="['chapter-title', chapter._active ? 'chapter-title-active' : '']">{{ chapter.title }}</text>
                <text :class="['chapter-page', chapter._active ? 'chapter-page-active' : '']">P{{ chapter.page || '?' }}</text>
              </div>
            </div>
          </div>
        </div>
      </scroller>
    </div>

    <div v-if="handModeConfirmVisible" class="reader-confirm-mask">
      <div class="reader-confirm-card">
        <text class="reader-confirm-title">切换单手模式确认</text>
        <text class="reader-confirm-message">{{ handModeConfirmMessage }}</text>
        <div class="reader-confirm-actions">
          <div class="reader-confirm-btn reader-confirm-cancel" @click="cancelHandModeChange">
            <text class="reader-confirm-btn-text">取消</text>
          </div>
          <div class="reader-confirm-btn reader-confirm-ok" @click="applyPendingHandMode">
            <text class="reader-confirm-ok-text">确定</text>
          </div>
        </div>
      </div>
    </div>

    </div>
  </div>
</template>

<script>
import { openKeyboard } from '../../res/base.js';
import {
  PAGE_BRIGHTNESS_KEYS,
  brightnessToPercent,
  readPlaybackSettings,
  readScopedBrightness,
  writeScopedBrightness
} from '../../res/playbackSettings.js';

const READER_INTERACTION_SETTINGS_KEY = 'novel_reader_interaction_settings';
const READER_CACHE_KEY = 'novel_reader_pagination_cache';
const AUTO_PAGE_SPEEDS = [2, 3, 4, 5, 6];
const SWIPE_THRESHOLD = 48;
const SWIPE_VERTICAL_LIMIT = 72;
const UP_SWIPE_THRESHOLD = 36;
const DOWN_SWIPE_THRESHOLD = 34;
const PAGE_LEAVE_MS = 120;
const PAGE_ENTER_MS = 180;
const AUTO_PAGE_DEFAULT_SECONDS = 4;
const PAGINATION_CHUNK_CHARS = 900000;
const PAGINATION_FIRST_CHUNK_CHARS = 48000;
const PAGINATION_NEXT_DELAY_MS = 1;
const PAGINATION_CACHE_SAVE_INTERVAL_MS = 15000;
const PAGINATION_LOCAL_CACHE_CHAR_LIMIT = 700000;
const LEGACY_CACHE_READ_CHAR_LIMIT = 700000;
const CHAPTER_SCAN_LINES_PER_CHUNK = 1800;
const READER_LOAD_DELAY_MS = 80;
const INITIAL_PAGES = 8;
const SETTINGS_REVEAL_THRESHOLD = 54;
const SETTINGS_EDGE_TRIGGER = 120;
const LAYOUT_WIDTHS = {
  left: 560,
  right: 560,
  full: 0
};

function readEventPoint(event, fallbackX, fallbackY) {
  const data = (event && event.data) || event || {};
  const touches = data.changedTouches || data.touches ||
    (event && event.changedTouches) || (event && event.touches);
  const touch = touches && touches.length ? touches[0] : null;
  const source = touch || data;
  const x = Number(source.x == null ? source.pageX : source.x);
  const y = Number(source.y == null ? source.pageY : source.y);
  return {
    x: Number.isFinite(x) ? x : fallbackX,
    y: Number.isFinite(y) ? y : fallbackY
  };
}

function readRotationMode() {
  try {
    const theme = $falcon && $falcon.env && $falcon.env.custom && $falcon.env.custom.theme;
    const value = String(theme || '');
    if (value.indexOf('270') >= 0) return 'rot270';
    if (value.indexOf('90') >= 0) return 'rot90';
  } catch (e) {}
  return 'normal';
}

function mapTouchDeltaByRotation(deltaX, deltaY, rotationMode) {
  if (rotationMode === 'rot270') {
    return { visualDeltaX: deltaY, visualDeltaY: -deltaX };
  }
  if (rotationMode === 'rot90') {
    return { visualDeltaX: -deltaY, visualDeltaY: deltaX };
  }
  return { visualDeltaX: deltaX, visualDeltaY: deltaY };
}

function hashCacheKey(value) {
  let text = String(value || '');
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return (hash >>> 0).toString(36);
}

function normalizeInteractionSettings(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  let seconds = parseInt(data.autoPageSeconds, 10);
  if (AUTO_PAGE_SPEEDS.indexOf(seconds) < 0) seconds = AUTO_PAGE_DEFAULT_SECONDS;
  const mode = data.handMode === 'left' || data.handMode === 'right' || data.handMode === 'full'
    ? data.handMode
    : 'right';
  return {
    swipePagingEnabled: data.swipePagingEnabled !== false,
    autoPageEnabled: data.autoPageEnabled === true,
    autoPageSeconds: seconds,
    handMode: mode
  };
}

function detectChapterCandidate(line, prevLine, nextLine) {
  const s = String(line || '').trim();
  const prev = String(prevLine || '').trim();
  const next = String(nextLine || '').trim();
  if (!s || s.length > 40) return null;

  let zh = s.match(/^第\s*([0-9０-９\u4e00-\u9fa5\u5341\u767e\u5343\u4e07\u96f6\u3007\u4e24]+)\s*([\u7ae0\u8282\u5377\u56de\u90e8\u96c6\u7bc7])[\s：:._-]*(.{0,24})$/);
  if (zh) return { title: s, family: 'zh-' + zh[2], marker: zh[1] };

  let en = s.match(/^(chapter|Chapter|CHAPTER)\s+([0-9IVXLC]+)\b[\s:：._-]*(.{0,24})$/);
  if (en) return { title: s, family: 'chapter', marker: en[2] };

  const specialStandalone = /^(序章|楔子|引子|终章|尾声|后记|番外|番外篇|完结感言)$/;
  if (specialStandalone.test(s) && !prev && !next) return { title: s, family: 'special', marker: s };

  return null;
}

function isDenseChapterCandidate(candidate, familyCounts, totalCandidates) {
  if (!candidate) return false;
  const familyCount = familyCounts[candidate.family] || 0;
  if (candidate.family === 'special') return totalCandidates >= 3;
  return familyCount >= 3 || (totalCandidates <= 4 && familyCount >= 2);
}

export default {
  disableGlobalBrightnessOverlay: true,
  data() {
    return {
      filesBridge: null,
      modal: null,
      Dbase: null,

      // 书籍元数据
      filePath: '',
      bookTitle: '加载中...',
      routeBookTitle: '',
      returnPath: '',
      fileSize: '0 KB',
      fullContent: '',
      fileVersion: '',
      fileHadBom: false,
      fileNewlineStyle: 'lf',
      fileEditable: true,
      editPending: false,
      pendingReaderOptions: null,
      readerInitAttempts: 0,
      readerInitError: false,
      readerInitTimer: null,
      readerLoadGeneration: 0,
      
      // 分页引擎数据
      pages: [],          // 存放所有页的数据，二维数组： pages[页码][行数组]
      pageOffsets: [],
      currentLines: [],   // 当前页要显示的行数组
      chapterIndex: [],
      paginationReady: false,
      paginationProgress: 0,
      readerCacheMeta: null,
      paginationTimer: null,
      paginationNoticeTimer: null,
      paginationNoticeShown: false,
      paginationStartedAt: 0,
      paginationElapsedSeconds: 0,
      paginationClockTimer: null,
      paginationCacheSaveTimer: null,
      readerLoadTimer: null,
      chapterScanTimer: null,
      chapterScanToken: 0,
      chapterScanLines: null,
      chapterScanIndex: 0,
      chapterScanOffset: 0,
      chapterScanCandidates: [],
      chapterScanFamilyCounts: {},
      paginationLastCacheSaveAt: 0,
      paginationLastCachedPageCount: 0,
      paginationLastRenderedPageCount: 0,
      paginationLastChapterRefreshPageCount: 0,
      paginationCursor: 0,
      paginationLineBuffer: [],
      paginationToken: 0,
      
      // 阅读状态
      currentPage: 1,
      totalPages: 1,
      jumpInput: '1',
      
      // 排版参数
      fontSize: 16,
      lineHeight: 28,
      
      // 布局常量 (右侧阅读区实际可用尺寸)
      contentWidth: 560,  // 单侧阅读槽正文宽度，放宽一点，阅读更自然
      contentHeight: 224, // 隐藏控制栏时使用完整阅读高度，避免首屏被顶底栏压扁

      currentTime: '00:00',
      timeTimer: null,
      lastLoadedPath: '',
      progressSaveTimer: null,
      playbackSettings: { absoluteVolume: false, volume: 1.0, brightness: 1.0 },
      pageBrightness: 1.0,
      swipePagingEnabled: true,
      autoPageEnabled: false,
      autoPageSeconds: AUTO_PAGE_DEFAULT_SECONDS,
      autoPageTimer: null,
      controlsVisible: false,
      controlsMenu: 'settings',
      chapterSearchQuery: '',
      gestureLockMode: 'reader',
      handMode: 'right',
      pendingHandMode: '',
      handModeConfirmVisible: false,
      rotationMode: 'normal',
      pageTransitionOffset: 0,
      pageTransitionOpacity: 1,
      pageTransitionDuration: 0,
      isPageAnimating: false,
      touchStartX: 0,
      touchStartY: 0,
      touchLastX: 0,
      touchLastY: 0,
      touchTracking: false,
      touchMoved: false,
      controlsTouchStartX: 0,
      controlsTouchStartY: 0,
      controlsTouchLastX: 0,
      controlsTouchLastY: 0,
      controlsTouchTracking: false
    };
  },

  computed: {
    progressPercent() {
      if (this.totalPages <= 1) return 0;
      return Math.round((this.currentPage / this.totalPages) * 100);
    },
    playbackBrightnessLabel() {
      return brightnessToPercent(this.pageBrightness) + '%';
    },
    autoPageSpeedIndex() {
      let idx = AUTO_PAGE_SPEEDS.indexOf(this.autoPageSeconds);
      return idx >= 0 ? idx : AUTO_PAGE_SPEEDS.indexOf(AUTO_PAGE_DEFAULT_SECONDS);
    },
    autoPageSpeedLabel() {
      return this.autoPageSeconds + '秒/页';
    },
    currentChapterIndex() {
      if (!this.chapterIndex || !this.chapterIndex.length) return -1;
      let idx = 0;
      for (let i = 0; i < this.chapterIndex.length; i++) {
        let chapter = this.chapterIndex[i];
        if ((chapter.page || 1) <= this.currentPage) idx = i;
        else break;
      }
      return idx;
    },
    handModeConfirmMessage() {
      const label = this.handModeLabel(this.pendingHandMode);
      return '\u786e\u5b9a\u5207\u6362\u5230' + label + '\uff1f\u5207\u6362\u540e\u4f1a\u8c03\u6574\u9605\u8bfb\u5e03\u5c40\u5e76\u91cd\u65b0\u5206\u9875\u3002';
    },
    currentChapterTitle() {
      if (this.currentChapterIndex < 0) return '';
      let chapter = this.chapterIndex[this.currentChapterIndex];
      return chapter && chapter.title ? chapter.title : '';
    },
    chapterMenuItems() {
      if (!this.chapterIndex || !this.chapterIndex.length) return [];
      let keyword = String(this.chapterSearchQuery || '').trim().toLowerCase();
      if (keyword) {
        return this.chapterIndex
          .map((chapter, idx) => ({
            ...chapter,
            _originIndex: idx,
            _active: idx === this.currentChapterIndex
          }))
          .filter(chapter => String(chapter.title || '').toLowerCase().indexOf(keyword) >= 0)
          .slice(0, 80);
      }
      let active = this.currentChapterIndex < 0 ? 0 : this.currentChapterIndex;
      let start = Math.max(0, active - 20);
      let end = Math.min(this.chapterIndex.length, active + 28);
      return this.chapterIndex.slice(start, end).map((chapter, offset) => ({
        ...chapter,
        _originIndex: start + offset,
        _active: start + offset === active
      }));
    },
    paginationEstimateSeconds() {
      if (this.paginationReady) return this.paginationElapsedSeconds || 0;
      if (this.paginationProgress < 3 || this.paginationElapsedSeconds <= 0) return 0;
      return Math.max(this.paginationElapsedSeconds, Math.round((this.paginationElapsedSeconds / this.paginationProgress) * 100));
    },
    paginationElapsedLabel() {
      return this.formatDuration(this.paginationElapsedSeconds);
    },
    paginationEstimateLabel() {
      return this.paginationEstimateSeconds > 0 ? this.formatDuration(this.paginationEstimateSeconds) : '--:--';
    },
    pageBrightnessStyle() {
      return {
        opacity: this.pageBrightness
      };
    },
    pageStageStyle() {
      const base = {
        width: this.contentWidth + 'px',
        height: this.contentHeight + 'px',
        transform: `translateX(${this.pageTransitionOffset}px)`,
        opacity: this.pageTransitionOpacity,
        transitionProperty: 'transform,opacity',
        transitionDuration: this.pageTransitionDuration + 'ms',
        transitionTimingFunction: 'ease-out'
      };
      if (this.handMode === 'left') {
        base.alignSelf = 'flex-start';
        base.marginLeft = '16px';
        base.marginRight = '0px';
      } else if (this.handMode === 'right') {
        base.alignSelf = 'flex-end';
        base.marginLeft = '0px';
        base.marginRight = '16px';
      } else {
        base.alignSelf = 'stretch';
        base.marginLeft = '0px';
        base.marginRight = '0px';
      }
      return base;
    }
  },

  mounted() {
    try { this.modal = weex.requireModule('modal'); } catch(e) {}
    this.updateTime();
    this.timeTimer = setInterval(this.updateTime, 60000); // 每分钟更新时间

    setTimeout(() => {
      this.rotationMode = readRotationMode();
      this.initBridge();
      this.queueReaderLoad(this.$page && (this.$page.options || this.$page.loadOptions));
    }, 200);
  },
  onNewOptions(options) {
    this.queueReaderLoad(options);
  },

  destroyed() {
    if (this.timeTimer) clearInterval(this.timeTimer);
    if (this.progressSaveTimer) clearTimeout(this.progressSaveTimer);
    if (this.autoPageTimer) clearTimeout(this.autoPageTimer);
    if (this.paginationTimer) clearTimeout(this.paginationTimer);
    if (this.paginationNoticeTimer) clearTimeout(this.paginationNoticeTimer);
    if (this.paginationCacheSaveTimer) clearTimeout(this.paginationCacheSaveTimer);
    if (this.readerLoadTimer) clearTimeout(this.readerLoadTimer);
    if (this.readerInitTimer) clearTimeout(this.readerInitTimer);
    this.readerLoadGeneration += 1;
    if (this.chapterScanTimer) clearTimeout(this.chapterScanTimer);
    if (this.paginationClockTimer) clearInterval(this.paginationClockTimer);
  },

  methods: {
    toast(msg) {
      if (this.modal && this.modal.toast) this.modal.toast({ message: String(msg), duration: 1 });
    },
    
    updateTime() {
      let d = new Date();
      let h = d.getHours() < 10 ? '0' + d.getHours() : d.getHours();
      let m = d.getMinutes() < 10 ? '0' + d.getMinutes() : d.getMinutes();
      this.currentTime = `${h}:${m}`;
    },

    formatDuration(seconds) {
      let total = Math.max(0, parseInt(seconds, 10) || 0);
      let mins = Math.floor(total / 60);
      let secs = total % 60;
      let mm = mins < 10 ? '0' + mins : String(mins);
      let ss = secs < 10 ? '0' + secs : String(secs);
      return `${mm}:${ss}`;
    },

    beginPaginationClock() {
      if (!this.paginationStartedAt) this.paginationStartedAt = Date.now();
      this.paginationElapsedSeconds = Math.max(0, Math.floor((Date.now() - this.paginationStartedAt) / 1000));
      if (this.paginationClockTimer) clearInterval(this.paginationClockTimer);
      this.paginationClockTimer = setInterval(() => {
        this.paginationElapsedSeconds = Math.max(0, Math.floor((Date.now() - this.paginationStartedAt) / 1000));
      }, 1000);
    },

    stopPaginationClock() {
      if (this.paginationClockTimer) clearInterval(this.paginationClockTimer);
      this.paginationClockTimer = null;
    },

    getReaderViewportWidth() {
      let w = 0;
      let h = 0;
      try {
        w = Number($falcon && $falcon.env && $falcon.env.deviceWidth);
        h = Number($falcon && $falcon.env && $falcon.env.deviceHeight);
      } catch (e) {}
      let longSide = Math.max(w || 0, h || 0);
      return longSide || 1210;
    },

    calcContentWidthForMode(mode) {
      let viewportWidth = this.getReaderViewportWidth();
      let shellPadding = 48;
      if (mode === 'full') {
        return Math.max(360, viewportWidth - shellPadding);
      }
      return Math.min(LAYOUT_WIDTHS[mode] || LAYOUT_WIDTHS.right, Math.max(360, viewportWidth - 120));
    },

    // ================= 初始化与文件读取 =================
    initBridge() {
      try {
        let B = null;
        try { B = require('bridge'); } catch(e){}
        if (!B && typeof bridge !== 'undefined') B = bridge;
        if (B) {
          if (B.Files) {
            try { this.filesBridge = new B.Files(); } catch(e) { this.filesBridge = B.Files; }
          } else {
            this.filesBridge = B;
          }
          if (B.Datas) {
            this.Dbase = B.Datas;
          } else if (B.Dbase) {
            this.Dbase = B.Dbase;
          }
        }
      } catch(e) {}
      this.loadPlaybackSettings();
    },

    queueReaderLoad(options) {
      this.pendingReaderOptions = options || this.pendingReaderOptions || null;
      this.readerInitAttempts = 0;
      this.readerInitError = false;
      this.readerLoadGeneration += 1;
      this.tryReaderLoad(this.readerLoadGeneration);
    },

    tryReaderLoad(generation) {
      if (generation !== this.readerLoadGeneration) return;
      if (!this.filesBridge || typeof this.filesBridge.readFile !== 'function') this.initBridge();
      if (this.filesBridge && typeof this.filesBridge.readFile === 'function') {
        this.readerInitAttempts = 0;
        this.readerInitError = false;
        this.loadBookFromParams(this.pendingReaderOptions);
        return;
      }
      this.readerInitAttempts += 1;
      if (this.readerInitAttempts >= 20) {
        this.bookTitle = '文件组件未就绪';
        this.readerInitError = true;
        this.toast('文件组件未就绪，请返回后重试');
        return;
      }
      var self = this;
      if (this.readerInitTimer) clearTimeout(this.readerInitTimer);
      this.readerInitTimer = setTimeout(function () {
        self.readerInitTimer = null;
        self.tryReaderLoad(generation);
      }, READER_LOAD_DELAY_MS);
    },

    retryReaderLoad() {
      this.readerInitError = false;
      this.initBridge();
      this.queueReaderLoad(this.pendingReaderOptions);
    },

    loadPlaybackSettings() {
      this.playbackSettings = readPlaybackSettings(this.Dbase);
      this.pageBrightness = readScopedBrightness(this.Dbase, PAGE_BRIGHTNESS_KEYS.reader, this.playbackSettings.brightness);
      this.loadInteractionSettings();
    },

    loadInteractionSettings() {
      let settings = null;
      try {
        if (this.Dbase) settings = this.Dbase.read(READER_INTERACTION_SETTINGS_KEY);
      } catch (e) {}
      if (!settings) {
        try {
          if (typeof localStorage !== 'undefined') {
            let saved = localStorage.getItem(READER_INTERACTION_SETTINGS_KEY);
            if (saved) settings = JSON.parse(saved);
          }
        } catch (e) {}
      }
      let normalized = normalizeInteractionSettings(settings);
      this.swipePagingEnabled = true;
      this.autoPageEnabled = normalized.autoPageEnabled;
      this.autoPageSeconds = normalized.autoPageSeconds;
      this.applyHandModeLayout(normalized.handMode, false);
      this.syncAutoPageTimer();
    },

    saveInteractionSettings() {
      let payload = normalizeInteractionSettings({
        swipePagingEnabled: this.swipePagingEnabled,
        autoPageEnabled: this.autoPageEnabled,
        autoPageSeconds: this.autoPageSeconds,
        handMode: this.handMode
      });
      try {
        if (this.Dbase) this.Dbase.write(READER_INTERACTION_SETTINGS_KEY, payload);
      } catch (e) {}
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(READER_INTERACTION_SETTINGS_KEY, JSON.stringify(payload));
        }
      } catch (e) {}
    },

    loadBookFromParams(options) {
      let opt = options || (this.$page && (this.$page.options || this.$page.loadOptions));
      let path = '';
      let title = '';
      let returnPath = '';
      if (opt && typeof opt === 'object') path = opt.path || opt.filePath || '';
      if (opt && typeof opt === 'object') {
        title = opt.title || '';
        returnPath = opt.initialPath || opt.returnPath || '';
      }
      
      if (!path && weex && weex.config && weex.config.bundleUrl) {
        let m = String(weex.config.bundleUrl).match(/[?&]path=([^&#]+)/);
        if (m) path = m[1];
      }
      if (!title && weex && weex.config && weex.config.bundleUrl) {
        let m = String(weex.config.bundleUrl).match(/[?&]title=([^&#]+)/);
        if (m) title = m[1];
      }
      if (!returnPath && weex && weex.config && weex.config.bundleUrl) {
        let m = String(weex.config.bundleUrl).match(/[?&](?:initialPath|returnPath)=([^&#]+)/);
        if (m) returnPath = m[1];
      }

      if (path) {
        try { this.filePath = decodeURIComponent(String(path).replace(/\+/g, '%20')); }
        catch(e) { this.filePath = String(path); }
      }
      if (title) {
        try { this.routeBookTitle = decodeURIComponent(String(title).replace(/\+/g, '%20')); }
        catch(e) { this.routeBookTitle = String(title); }
      } else {
        this.routeBookTitle = '';
      }
      if (returnPath) {
        try { this.returnPath = decodeURIComponent(String(returnPath).replace(/\+/g, '%20')); }
        catch(e) { this.returnPath = String(returnPath); }
      } else {
        this.returnPath = '';
      }

      if (!this.filePath) { this.bookTitle = '未指定文件'; return; }
      if (this.routeBookTitle) this.bookTitle = this.routeBookTitle;
      if (this.filePath !== this.lastLoadedPath) this.loadBook();
    },

    loadBook() {
      if (!this.filesBridge || !this.filesBridge.readFile) {
        this.toast('文件读取组件不可用'); return;
      }
      try {
        let r = this.filesBridge.readFile(this.filePath);
        if (r.code === 0) {
          this.resetPaginationState();
          let rawContent = String(r.content || '');
          this.fileVersion = String(r.version || '');
          this.fileHadBom = rawContent.charCodeAt(0) === 0xFEFF;
          if (this.fileHadBom) rawContent = rawContent.substring(1);
          this.fileNewlineStyle = rawContent.indexOf('\r\n') >= 0 ? 'crlf' : 'lf';
          let binaryControls = rawContent.match(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g) || [];
          this.fileEditable = rawContent.indexOf('\u0000') < 0 && binaryControls.length <= Math.max(2, Math.floor(rawContent.length * 0.01));
          this.fullContent = rawContent.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
          this.bookTitle = this.routeBookTitle || this.filePath.split(/[\/]/).pop() || '未命名';
          let bytes = Number(r.size) || this.fullContent.length * 2;
          this.fileSize = bytes < 1048576 ? (bytes/1024).toFixed(1) + ' KB' : (bytes/1048576).toFixed(1) + ' MB';
          this.lastLoadedPath = this.filePath;

          this.loadProgress();
          this.chapterIndex = [];
          if (!this.restorePaginationCache()) this.startPagination(false);
          this.scheduleChapterExtraction();
        } else {
          this.toast('读取失败: ' + r.msg);
        }
      } catch(e) {
        this.toast('系统异常');
      }
    },

    // ================= 分阶段分页 + 目录/缓存 =================
    resetPaginationState() {
      this.pages = [];
      this.pageOffsets = [];
      this.currentLines = [];
      this.chapterIndex = [];
      this.paginationReady = false;
      this.paginationProgress = 0;
      this.readerCacheMeta = null;
      this.paginationNoticeShown = false;
      this.paginationStartedAt = 0;
      this.paginationElapsedSeconds = 0;
      this.paginationCursor = 0;
      this.paginationLineBuffer = [];
      this.totalPages = 1;
      if (this.paginationTimer) clearTimeout(this.paginationTimer);
      this.paginationTimer = null;
      if (this.paginationNoticeTimer) clearTimeout(this.paginationNoticeTimer);
      this.paginationNoticeTimer = null;
      if (this.paginationCacheSaveTimer) clearTimeout(this.paginationCacheSaveTimer);
      this.paginationCacheSaveTimer = null;
      if (this.chapterScanTimer) clearTimeout(this.chapterScanTimer);
      this.chapterScanTimer = null;
      this.chapterScanToken += 1;
      this.chapterScanLines = null;
      this.chapterScanIndex = 0;
      this.chapterScanOffset = 0;
      this.chapterScanCandidates = [];
      this.chapterScanFamilyCounts = {};
      this.paginationLastCacheSaveAt = 0;
      this.paginationLastCachedPageCount = 0;
      this.paginationLastRenderedPageCount = 0;
      this.paginationLastChapterRefreshPageCount = 0;
      this.stopPaginationClock();
      this.paginationToken += 1;
    },

    notifyPaginationWaiting(message) {
      if (this.paginationNoticeShown) return;
      this.paginationNoticeShown = true;
      if (this.paginationNoticeTimer) clearTimeout(this.paginationNoticeTimer);
      this.paginationNoticeTimer = setTimeout(() => {
        this.paginationNoticeTimer = null;
        this.toast(message || '正在排版，请稍候');
      }, 180);
    },

    makeCacheMeta() {
      return {
        ver: 5,
        path: this.filePath,
        size: this.fullContent.length,
        sig: this.fullContent.substr(0, 120),
        fs: this.fontSize,
        lh: this.lineHeight,
        cw: this.contentWidth,
        ch: this.contentHeight
      };
    },

    cacheKey(meta) {
      return [meta.ver, meta.path, meta.size, meta.fs, meta.lh, meta.cw, meta.ch, meta.sig].join('|');
    },

    cacheStorageKey(key) {
      return 'nr_cache_' + hashCacheKey(key);
    },

    restorePaginationCache() {
      let meta = this.makeCacheMeta();
      let key = this.cacheKey(meta);
      let storageKey = this.cacheStorageKey(key);
      let cached = null;
      let shouldMigrateCache = false;
      try { if (this.Dbase) cached = this.Dbase.read(storageKey); } catch(e) {}
      if (!cached) {
        try {
          if (typeof localStorage !== 'undefined') cached = JSON.parse(localStorage.getItem(storageKey) || 'null');
        } catch(e) {}
      }
      if (!cached) {
        try {
          if (typeof localStorage !== 'undefined') {
            cached = JSON.parse(localStorage.getItem('nr_cache_' + key) || 'null');
            if (cached) shouldMigrateCache = true;
          }
        } catch(e) {}
      }
      if (!cached && this.fullContent.length <= LEGACY_CACHE_READ_CHAR_LIMIT) {
        try {
          if (this.Dbase) {
            let all = this.Dbase.read(READER_CACHE_KEY);
            cached = all && all[key];
            if (cached) shouldMigrateCache = true;
          }
        } catch(e) {}
      }
      if (!cached || !cached.meta || cached.meta.ver !== meta.ver || !cached.pageOffsets) return false;
      this.pages = Array.isArray(cached.pages) ? cached.pages : [];
      this.pageOffsets = Array.isArray(cached.pageOffsets) ? cached.pageOffsets : [];
      this.chapterIndex = cached.chapterIndex || this.chapterIndex;
      this.paginationCursor = Math.max(0, parseInt(cached.cursor, 10) || 0);
      this.paginationLineBuffer = Array.isArray(cached.lineBuffer) ? cached.lineBuffer : [];
      this.paginationReady = cached.ready === true;
      this.paginationProgress = this.paginationReady ? 100 : Math.max(0, Math.min(99, parseInt(cached.progress, 10) || 0));
      this.paginationStartedAt = parseInt(cached.startedAt, 10) || 0;
      this.totalPages = this.paginationReady ? (this.pageOffsets.length || this.pages.length || 1) : (this.pages.length || this.pageOffsets.length || 1);
      if (!this.paginationReady) {
        this.totalPages = Math.max(this.pages.length, this.pageOffsets.length) + ((this.paginationCursor < this.fullContent.length || this.paginationLineBuffer.length) ? 1 : 0);
        if (this.totalPages < 1) this.totalPages = 1;
      }
      if (this.currentPage > this.totalPages) this.currentPage = this.totalPages;
      this.readerCacheMeta = meta;
      this.paginationLastCacheSaveAt = Date.now();
      this.paginationLastCachedPageCount = this.pages.length;
      this.paginationLastRenderedPageCount = this.pages.length;
      this.paginationLastChapterRefreshPageCount = this.pages.length;
      this.refreshChapterPages();
      this.renderPage();
      if (shouldMigrateCache) this.savePaginationCache(true);
      if (!this.paginationReady && this.paginationCursor < this.fullContent.length) {
        this.beginPaginationClock();
        this.notifyPaginationWaiting('\u5df2\u6062\u590d\u4e0a\u6b21\u5206\u9875\u8fdb\u5ea6\uff0c\u7ee7\u7eed\u5904\u7406\u4e2d');
        this.paginationTimer = setTimeout(() => this.paginateChunk(this.paginationToken, 0), PAGINATION_NEXT_DELAY_MS);
      } else if (this.paginationReady) {
        this.stopPaginationClock();
      }
      return true;
    },

    schedulePaginationCacheSave(force) {
      if (this.paginationCacheSaveTimer) clearTimeout(this.paginationCacheSaveTimer);
      this.paginationCacheSaveTimer = setTimeout(() => {
        this.paginationCacheSaveTimer = null;
        this.savePaginationCache(force === true);
      }, force === true ? 1 : 80);
    },

    savePaginationCache(force) {
      let now = Date.now();
      if (force !== true && !this.paginationReady) {
        let smallFirstSave = !this.paginationLastCacheSaveAt && this.pages.length > 0 && this.pages.length <= INITIAL_PAGES * 3;
        let intervalReady = this.paginationLastCacheSaveAt && now - this.paginationLastCacheSaveAt >= PAGINATION_CACHE_SAVE_INTERVAL_MS;
        if (!smallFirstSave && !intervalReady) return;
      }
      let meta = this.makeCacheMeta();
      let key = this.cacheKey(meta);
      let storageKey = this.cacheStorageKey(key);
      let shouldStorePageText = !this.paginationReady && this.pages.length <= INITIAL_PAGES * 3;
      let payload = {
        pages: shouldStorePageText ? this.pages : [],
        pageOffsets: this.pageOffsets,
        chapterIndex: this.chapterIndex,
        meta: meta,
        cursor: this.paginationCursor,
        lineBuffer: shouldStorePageText ? this.paginationLineBuffer : [],
        ready: this.paginationReady,
        progress: this.paginationProgress,
        offsetOnly: !shouldStorePageText,
        startedAt: this.paginationStartedAt,
        savedAt: now
      };
      try {
        if (this.Dbase) this.Dbase.write(storageKey, payload);
      } catch(e) {}
      try {
        if (typeof localStorage !== 'undefined' && this.fullContent.length <= PAGINATION_LOCAL_CACHE_CHAR_LIMIT) {
          localStorage.setItem(storageKey, JSON.stringify(payload));
        }
      } catch(e) {}
      this.paginationLastCacheSaveAt = Date.now();
      this.paginationLastCachedPageCount = this.pages.length;
    },

    extractChapters(content) {
      let result = [];
      let lines = String(content || '').split('\n');
      let candidates = [];
      let familyCounts = {};
      let offset = 0;
      for (let i = 0; i < lines.length; i++) {
        let raw = lines[i] || '';
        let title = raw.trim();
        let prev = i > 0 ? lines[i - 1] : '';
        let next = i + 1 < lines.length ? lines[i + 1] : '';
        let candidate = detectChapterCandidate(title, prev, next);
        if (candidate) {
          candidate.lineStart = i;
          candidate.charStart = offset;
          candidates.push(candidate);
          familyCounts[candidate.family] = (familyCounts[candidate.family] || 0) + 1;
        }
        offset += raw.length + 1;
      }
      for (let i = 0; i < candidates.length; i++) {
        let item = candidates[i];
        if (isDenseChapterCandidate(item, familyCounts, candidates.length)) {
          result.push({ title: item.title.substr(0, 36), lineStart: item.lineStart, charStart: item.charStart, page: 0 });
        }
        if (result.length >= 800) break;
      }
      return result;
    },

    scheduleChapterExtraction() {
      if (!this.fullContent) return;
      if (this.chapterScanTimer) clearTimeout(this.chapterScanTimer);
      const token = ++this.chapterScanToken;
      this.chapterScanLines = String(this.fullContent || '').split('\n');
      this.chapterScanIndex = 0;
      this.chapterScanOffset = 0;
      this.chapterScanCandidates = [];
      this.chapterScanFamilyCounts = {};
      this.chapterScanTimer = setTimeout(() => this.extractChaptersChunk(token), 1);
    },

    extractChaptersChunk(token) {
      if (token !== this.chapterScanToken || !this.chapterScanLines) return;
      let lines = this.chapterScanLines;
      let end = Math.min(lines.length, this.chapterScanIndex + CHAPTER_SCAN_LINES_PER_CHUNK);
      for (let i = this.chapterScanIndex; i < end; i++) {
        let raw = lines[i] || '';
        let title = raw.trim();
        let prev = i > 0 ? lines[i - 1] : '';
        let next = i + 1 < lines.length ? lines[i + 1] : '';
        let candidate = detectChapterCandidate(title, prev, next);
        if (candidate) {
          candidate.lineStart = i;
          candidate.charStart = this.chapterScanOffset;
          this.chapterScanCandidates.push(candidate);
          this.chapterScanFamilyCounts[candidate.family] = (this.chapterScanFamilyCounts[candidate.family] || 0) + 1;
        }
        this.chapterScanOffset += raw.length + 1;
      }
      this.chapterScanIndex = end;
      if (this.chapterScanIndex < lines.length) {
        this.chapterScanTimer = setTimeout(() => this.extractChaptersChunk(token), 1);
        return;
      }
      let result = [];
      for (let i = 0; i < this.chapterScanCandidates.length; i++) {
        let item = this.chapterScanCandidates[i];
        if (isDenseChapterCandidate(item, this.chapterScanFamilyCounts, this.chapterScanCandidates.length)) {
          result.push({ title: item.title.substr(0, 36), lineStart: item.lineStart, charStart: item.charStart, page: 0 });
        }
        if (result.length >= 800) break;
      }
      this.chapterIndex = result;
      this.refreshChapterPages();
      this.savePaginationCache(false);
      this.chapterScanTimer = null;
      this.chapterScanLines = null;
      this.chapterScanCandidates = [];
      this.chapterScanFamilyCounts = {};
    },

    startPagination(forceFromCurrent) {
      if (!this.fullContent) return;
      if (this.paginationTimer) clearTimeout(this.paginationTimer);
      this.paginationStartedAt = Date.now();
      this.paginationElapsedSeconds = 0;
      this.beginPaginationClock();
      this.notifyPaginationWaiting('正在排版，请稍候');
      this.paginationToken += 1;
      this.pages = [];
      this.pageOffsets = [];
      this.paginationCursor = 0;
      this.paginationLineBuffer = [];
      this.paginationReady = false;
      this.paginationProgress = 0;
      this.totalPages = 1;
      this.paginateChunk(this.paginationToken, forceFromCurrent ? Math.max(INITIAL_PAGES, this.currentPage + 1) : Math.max(INITIAL_PAGES, this.currentPage + 1));
    },

    paginateChunk(token, minPagesBeforeYield) {
      if (token !== this.paginationToken) return;
      let charsPerLine = Math.max(1, Math.floor(this.contentWidth / this.fontSize));
      let linesPerPage = Math.max(1, Math.floor(this.contentHeight / this.lineHeight));
      let startCursor = this.paginationCursor;
      let content = this.fullContent || '';
      let contentLength = content.length;
      let pages = this.pages || [];
      let pageOffsets = this.pageOffsets || [];
      let lineBuffer = this.paginationLineBuffer || [];
      let minPages = Math.max(0, parseInt(minPagesBeforeYield, 10) || 0);
      let chunkChars = minPages > 0 ? PAGINATION_FIRST_CHUNK_CHARS : PAGINATION_CHUNK_CHARS;
      let limit = Math.min(contentLength, startCursor + chunkChars);

      const pushLine = (line, charOffset) => {
        if (lineBuffer.length === 0) pageOffsets.push(charOffset);
        lineBuffer.push(line);
        if (lineBuffer.length >= linesPerPage) {
          pages.push(lineBuffer);
          lineBuffer = [];
        }
      };

      while ((this.paginationCursor < limit || pages.length < minPages) && this.paginationCursor < contentLength) {
        let lineStart = this.paginationCursor;
        let nextNewline = content.indexOf('\n', this.paginationCursor);
        if (nextNewline < 0) nextNewline = contentLength;
        let paragraph = content.substring(this.paginationCursor, nextNewline);
        this.paginationCursor = nextNewline + (nextNewline < contentLength ? 1 : 0);
        if (!paragraph) {
          pushLine('', lineStart);
        } else {
          let pos = 0;
          let paragraphLength = paragraph.length;
          while (pos < paragraphLength) {
            pushLine(paragraph.substr(pos, charsPerLine), lineStart + pos);
            pos += charsPerLine;
          }
        }
        if (this.paginationCursor - startCursor >= chunkChars && pages.length >= minPages) break;
      }

      this.pages = pages;
      this.pageOffsets = pageOffsets;
      this.paginationLineBuffer = lineBuffer;
      if (pages.length > 0 || lineBuffer.length > 0) {
        this.totalPages = pages.length + (this.paginationCursor < contentLength || lineBuffer.length ? 1 : 0);
        if (this.totalPages < 1) this.totalPages = 1;
        if (this.currentPage > this.totalPages) this.currentPage = this.totalPages;
        if (minPages > 0 || !this.currentLines || this.currentLines.length === 0) {
          this.refreshChapterPages();
          this.paginationLastChapterRefreshPageCount = pages.length;
          this.renderPage();
          this.paginationLastRenderedPageCount = pages.length;
        }
      }
      this.paginationProgress = contentLength ? Math.min(99, Math.round((this.paginationCursor / contentLength) * 100)) : 100;
      this.savePaginationCache(false);
      if (this.paginationCursor < contentLength) {
        if (!this.paginationNoticeShown && this.paginationProgress >= 3) {
          this.notifyPaginationWaiting('\u6b63\u5728\u5206\u9875\uff0c\u8bf7\u7a0d\u5019');
        }
        this.paginationTimer = setTimeout(() => this.paginateChunk(token, 0), PAGINATION_NEXT_DELAY_MS);
      } else {
        if (lineBuffer.length > 0 || pages.length === 0) {
          if (lineBuffer.length === 0) lineBuffer = [''];
          pages.push(lineBuffer);
          lineBuffer = [];
          this.pages = pages;
          this.pageOffsets = pageOffsets;
          this.paginationLineBuffer = lineBuffer;
        }
        this.totalPages = pages.length || 1;
        if (this.currentPage > this.totalPages) this.currentPage = this.totalPages;
        this.paginationReady = true;
        this.paginationProgress = 100;
        if (this.paginationNoticeTimer) clearTimeout(this.paginationNoticeTimer);
        this.paginationNoticeTimer = null;
        this.stopPaginationClock();
        this.paginationElapsedSeconds = Math.max(0, Math.floor((Date.now() - this.paginationStartedAt) / 1000));
        this.refreshChapterPages();
        this.paginationLastChapterRefreshPageCount = pages.length;
        this.renderPage();
        this.paginationLastRenderedPageCount = pages.length;
        this.savePaginationCache(true);
      }
    },

    pushPaginatedLine(line, charOffset, linesPerPage) {
      if (this.paginationLineBuffer.length === 0) this.pageOffsets.push(charOffset);
      this.paginationLineBuffer.push(line);
      if (this.paginationLineBuffer.length >= linesPerPage) {
        this.pages.push(this.paginationLineBuffer);
        this.paginationLineBuffer = [];
      }
    },

    buildLinesFromOffset(startOffset, endOffset) {
      let content = this.fullContent || '';
      let safeStart = Math.max(0, Math.min(content.length, parseInt(startOffset, 10) || 0));
      let safeEnd = Math.max(safeStart, Math.min(content.length, parseInt(endOffset, 10) || content.length));
      let segment = content.substring(safeStart, safeEnd);
      if (!segment) return [''];
      let charsPerLine = Math.max(1, Math.floor(this.contentWidth / this.fontSize));
      let rawLines = segment.split('\n');
      let result = [];
      for (let i = 0; i < rawLines.length; i++) {
        let paragraph = rawLines[i];
        if (!paragraph) {
          result.push('');
        } else {
          let pos = 0;
          while (pos < paragraph.length) {
            result.push(paragraph.substr(pos, charsPerLine));
            pos += charsPerLine;
          }
        }
      }
      if (result.length && result[result.length - 1] === '' && safeEnd < content.length) result.pop();
      return result.length ? result : [''];
    },

    getPageLines(pageNumber) {
      let pageIndex = Math.max(0, (parseInt(pageNumber, 10) || 1) - 1);
      if (this.pages && this.pages[pageIndex]) return this.pages[pageIndex];
      if (this.pageOffsets && this.pageOffsets.length) {
        let startOffset = this.pageOffsets[pageIndex];
        if (typeof startOffset === 'number') {
          let endOffset = this.pageOffsets[pageIndex + 1];
          if (typeof endOffset !== 'number') endOffset = this.fullContent.length;
          return this.buildLinesFromOffset(startOffset, endOffset);
        }
      }
      return this.paginationLineBuffer || [];
    },

    refreshChapterPages() {
      if (!this.chapterIndex || !this.chapterIndex.length || !this.pageOffsets.length) return;
      for (let i = 0; i < this.chapterIndex.length; i++) {
        this.chapterIndex[i].page = this.findPageByOffset(this.chapterIndex[i].charStart);
      }
    },

    findPageByOffset(offset) {
      let target = Math.max(0, parseInt(offset, 10) || 0);
      let offsets = this.pageOffsets || [];
      if (!offsets.length) return 1;
      let low = 0;
      let high = offsets.length - 1;
      let answer = 0;
      while (low <= high) {
        let mid = (low + high) >> 1;
        if (offsets[mid] <= target) {
          answer = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }
      return answer + 1;
    },

    renderPage() {
      this.currentLines = this.getPageLines(this.currentPage);
      this.jumpInput = String(this.currentPage);
      this.scheduleSaveProgress();
      this.syncAutoPageTimer();
    },

    // ================= 翻页与设置操作 =================
    prevPage() {
      this.goToAdjacentPage(-1, 'button');
    },
    
    nextPage() {
      this.goToAdjacentPage(1, 'button');
    },

    async editCurrentPage() {
      if (this.editPending) return;
      if (!this.fileEditable) { this.toast('检测到二进制内容，仅支持阅读'); return; }
      if (!this.filesBridge || typeof this.filesBridge.fsAction !== 'function') { this.toast('文件写入组件不可用'); return; }
      var pageIndex = Math.max(0, this.currentPage - 1);
      var start = Number(this.pageOffsets[pageIndex]);
      if (!Number.isFinite(start)) start = 0;
      var end = pageIndex + 1 < this.pageOffsets.length ? Number(this.pageOffsets[pageIndex + 1]) : this.fullContent.length;
      if (!Number.isFinite(end) || end < start) end = this.fullContent.length;
      var original = this.fullContent.substring(start, end);
      this.editPending = true;
      try {
        var edited = await openKeyboard(original, { loadOptions: { editorMode: 'reader_page' } });
        if (edited === null || edited === original) return;
        edited = String(edited);
        var nextContent = this.fullContent.substring(0, start) + edited + this.fullContent.substring(end);
        var diskContent = this.fileNewlineStyle === 'crlf' ? nextContent.replace(/\n/g, '\r\n') : nextContent;
        if (this.fileHadBom) diskContent = '\uFEFF' + diskContent;
        var result = this.filesBridge.fsAction({
          cmd: 'write_atomic',
          path: this.filePath,
          data: diskContent,
          expectedVersion: this.fileVersion
        });
        if (!result || Number(result.code) !== 0) {
          if (result && Number(result.code) === 3) this.toast('文件已在外部变化，请重新打开后再编辑');
          else this.toast('保存失败，原文件未修改');
          return;
        }
        this.fullContent = nextContent;
        this.fileVersion = String(result.version || '');
        var bytes = Number(result.size) || diskContent.length;
        this.fileSize = bytes < 1048576 ? (bytes / 1024).toFixed(1) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB';
        this.currentPage = Math.max(1, this.findPageByOffset(start));
        this.startPagination(true);
        this.scheduleChapterExtraction();
        this.toast('本页已保存');
      } catch (e) {
        this.toast('保存失败，原文件未修改');
      } finally {
        this.editPending = false;
      }
    },

    async openJumpKeyboard() {
      const input = await openKeyboard(this.jumpInput || '', { loadOptions: { inputMode: 'number', placeholder: '输入页码' } });
      if (input !== null) this.jumpInput = input;
    },

    async openChapterSearchKeyboard() {
      const input = await openKeyboard(this.chapterSearchQuery || '');
      if (input !== null) this.chapterSearchQuery = String(input || '').trim();
    },

    clearChapterSearch() {
      this.chapterSearchQuery = '';
    },
    
    jumpToPage() {
      let p = parseInt(this.jumpInput);
      if (isNaN(p) || p < 1 || p > this.totalPages) {
        this.toast(`页码需在 1~${this.totalPages} 之间`); return;
      }
      if (p === this.currentPage) return;
      this.goToPage(p, p > this.currentPage ? 1 : -1, 'jump');
      this.hideControls();
    },

    jumpToChapter(chapter) {
      if (!chapter) return;
      let p = chapter.page || this.findPageByOffset(chapter.charStart || 0);
      if (p > this.totalPages) p = this.totalPages;
      if (p < 1) p = 1;
      if (!this.paginationReady && p >= this.totalPages) this.toast('正在排版，请稍后再试');
      this.goToPage(p, p > this.currentPage ? 1 : -1, 'chapter');
      this.hideControls();
    },

    // 调整字号与行距，必须重排版，并尽量保持阅读进度
    changeFontSize(delta) {
      let newSize = Math.max(12, Math.min(26, this.fontSize + delta));
      if (newSize === this.fontSize) return;
      
      let pct = this.currentPage / this.totalPages; // 记录当前进度百分比
      this.fontSize = newSize;
      this.currentPage = Math.max(1, Math.round(this.totalPages * pct));
      this.startPagination(true);
    },

    changeLineHeight(delta) {
      let newHeight = Math.max(20, Math.min(46, this.lineHeight + delta));
      if (newHeight === this.lineHeight) return;

      let pct = this.currentPage / this.totalPages;
      this.lineHeight = newHeight;
      this.currentPage = Math.max(1, Math.round(this.totalPages * pct));
      this.startPagination(true);
    },

    applyHandModeLayout(mode, repaginate) {
      const normalized = mode === 'left' || mode === 'right' || mode === 'full' ? mode : 'right';
      const nextWidth = this.calcContentWidthForMode(normalized);
      const changed = this.handMode !== normalized || this.contentWidth !== nextWidth;
      this.handMode = normalized;
      this.contentWidth = nextWidth;
      if (repaginate && changed && this.fullContent) {
        this.startPagination(true);
      }
    },

    setHandMode(mode) {
      this.applyHandModeLayout(mode, true);
      this.saveInteractionSettings();
      this.saveProgress();
    },

    handModeLabel(mode) {
      if (mode === 'left') return '左手模式';
      if (mode === 'full') return '双手模式';
      return '右手模式';
    },

    isConfirmResult(result) {
      if (result === true || typeof result === 'undefined') return true;
      let value = result;
      if (result && typeof result === 'object') {
        value = result.result;
        if (value === undefined) value = result.data;
        if (value === undefined) value = result.button;
        if (value === undefined) value = result.value;
      }
      let text = String(value);
      return text === '确定' || text === '确认' || text === 'OK' || text === 'ok' || text === 'true' || text === '1';
    },

    confirmHandModeChange(mode) {
      const normalized = mode === 'left' || mode === 'right' || mode === 'full' ? mode : 'right';
      this.pendingHandMode = normalized;
      this.handModeConfirmVisible = true;
      this.controlsVisible = true;
      this.gestureLockMode = 'controls';
    },

    cancelHandModeChange() {
      this.handModeConfirmVisible = false;
      this.pendingHandMode = '';
    },

    applyPendingHandMode() {
      const normalized = this.pendingHandMode === 'left' || this.pendingHandMode === 'right' || this.pendingHandMode === 'full'
        ? this.pendingHandMode
        : '';
      this.handModeConfirmVisible = false;
      this.pendingHandMode = '';
      if (normalized) this.setHandMode(normalized);
    },

    showControls(menu) {
      if (menu === 'settings' || menu === 'toc') this.controlsMenu = menu;
      this.controlsVisible = true;
      this.gestureLockMode = 'controls';
      this.syncAutoPageTimer();
    },

    hideControls() {
      if (this.handModeConfirmVisible) return;
      this.controlsVisible = false;
      this.gestureLockMode = 'reader';
      this.syncAutoPageTimer();
    },

    scheduleSaveProgress() {
      if (this.progressSaveTimer) clearTimeout(this.progressSaveTimer);
      this.progressSaveTimer = setTimeout(() => {
        this.saveProgress();
      }, 300);
    },

    // ================= 进度存储 =================
    saveProgress() {
      try {
        if (this.Dbase && this.filePath) {
          let all = this.Dbase.read('novel_reader_progress');
          if (!all || typeof all !== 'object') all = {};
          all[this.filePath] = { p: this.currentPage, fs: this.fontSize, lh: this.lineHeight, handMode: this.handMode };
          this.Dbase.write('novel_reader_progress', all);
        }
      } catch(e) {}
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('nr_prog_' + this.filePath, JSON.stringify({
            p: this.currentPage, fs: this.fontSize, lh: this.lineHeight
            , handMode: this.handMode
          }));
        }
      } catch(e) {}
    },

    loadProgress() {
      try {
        if (this.Dbase && this.filePath) {
          let all = this.Dbase.read('novel_reader_progress');
          if (all && typeof all === 'object' && all[this.filePath]) {
            let o = all[this.filePath];
            if (o.fs) this.fontSize = o.fs;
            if (o.lh) this.lineHeight = o.lh;
            if (o.p && o.p > 0) this.currentPage = o.p;
            if (o.handMode === 'left' || o.handMode === 'right' || o.handMode === 'full') this.applyHandModeLayout(o.handMode, false);
            return;
          }
        }
      } catch(e) {}
      try {
        if (typeof localStorage !== 'undefined') {
          let d = localStorage.getItem('nr_prog_' + this.filePath);
          if (d) {
            let o = JSON.parse(d);
            if (o.fs) this.fontSize = o.fs;
            if (o.lh) this.lineHeight = o.lh;
            if (o.p && o.p > 0) this.currentPage = o.p;
            if (o.handMode === 'left' || o.handMode === 'right' || o.handMode === 'full') this.applyHandModeLayout(o.handMode, false);
          }
        }
      } catch(e) {}
    },

    getEventValue(e) {
      if (typeof e === 'number') return e;
      if (e && typeof e.value === 'number') return e.value;
      if (e && e.detail && typeof e.detail.value === 'number') return e.detail.value;
      if (e && typeof e.value === 'string') return parseFloat(e.value);
      if (e && e.detail && typeof e.detail.value === 'string') return parseFloat(e.detail.value);
      if (typeof e === 'string') return parseFloat(e);
      return Math.round(this.pageBrightness * 100);
    },

    updateBrightness(e) {
      let n = this.getEventValue(e);
      if (n < 20) n = 20;
      if (n > 100) n = 100;
      this.pageBrightness = n / 100;
      writeScopedBrightness(this.Dbase, PAGE_BRIGHTNESS_KEYS.reader, this.pageBrightness);
    },

    onBrightnessChanging(e) {
      this.updateBrightness(e);
    },

    onBrightnessChange(e) {
      this.updateBrightness(e);
    },

    toggleSwipePaging() {
      this.swipePagingEnabled = !this.swipePagingEnabled;
      this.saveInteractionSettings();
      this.toast(this.swipePagingEnabled ? '已开启滑动翻页' : '已关闭滑动翻页');
    },

    toggleAutoPage() {
      this.autoPageEnabled = !this.autoPageEnabled;
      this.saveInteractionSettings();
      this.syncAutoPageTimer();
      this.toast(this.autoPageEnabled ? `已开启自动翻页 ${this.autoPageSeconds}秒/页` : '已关闭自动翻页');
    },

    onAutoSpeedChanging(e) {
      this.updateAutoPageSpeed(e, false);
    },

    onAutoSpeedChange(e) {
      this.updateAutoPageSpeed(e, true);
    },

    updateAutoPageSpeed(e, showToast) {
      let idx = Math.round(this.getEventValue(e));
      if (idx < 0) idx = 0;
      if (idx >= AUTO_PAGE_SPEEDS.length) idx = AUTO_PAGE_SPEEDS.length - 1;
      let seconds = AUTO_PAGE_SPEEDS[idx];
      if (seconds === this.autoPageSeconds) return;
      this.autoPageSeconds = seconds;
      this.saveInteractionSettings();
      this.syncAutoPageTimer();
      if (showToast) this.toast(`自动翻页间隔 ${seconds}秒/页`);
    },

    syncAutoPageTimer() {
      if (this.autoPageTimer) {
        clearTimeout(this.autoPageTimer);
        this.autoPageTimer = null;
      }
      if (!this.autoPageEnabled) return;
      if (this.controlsVisible) return;
      if (this.totalPages <= 1) return;
      if (this.currentPage >= this.totalPages) return;
      this.autoPageTimer = setTimeout(() => {
        this.autoPageTimer = null;
        this.goToAdjacentPage(1, 'auto');
      }, this.autoPageSeconds * 1000);
    },

    goToAdjacentPage(delta, source) {
      if (!this.paginationReady && delta > 0 && this.currentPage + delta >= this.totalPages) {
        if (source !== 'auto') this.toast('正在排版，稍后再试');
        return;
      }
      let target = this.currentPage + delta;
      if (target < 1) {
        if (source !== 'auto') this.toast('已是第一页');
        return;
      }
      if (target > this.totalPages) {
        if (source === 'auto') {
          this.autoPageEnabled = false;
          this.saveInteractionSettings();
          this.toast('已是最后一页，自动翻页已停止');
          this.syncAutoPageTimer();
          return;
        }
        this.toast('已是最后一页');
        return;
      }
      this.goToPage(target, delta > 0 ? 1 : -1, source);
    },

    goToPage(targetPage, direction, source) {
      if (targetPage < 1 || targetPage > this.totalPages) return;
      if (targetPage === this.currentPage) return;
      if (this.isPageAnimating) return;
      this.animatePageTurn(targetPage, direction, source);
    },

    animatePageTurn(targetPage, direction) {
      const leaveOffset = direction > 0 ? -44 : 44;
      const enterOffset = direction > 0 ? 44 : -44;
      this.isPageAnimating = true;
      this.pageTransitionDuration = PAGE_LEAVE_MS;
      this.pageTransitionOffset = leaveOffset;
      this.pageTransitionOpacity = 0.16;
      setTimeout(() => {
        this.currentPage = targetPage;
        this.renderPage();
        this.pageTransitionDuration = 0;
        this.pageTransitionOffset = enterOffset;
        this.pageTransitionOpacity = 0.16;
        const runEnter = () => {
          setTimeout(() => {
            this.pageTransitionDuration = PAGE_ENTER_MS;
            this.pageTransitionOffset = 0;
            this.pageTransitionOpacity = 1;
            setTimeout(() => {
              this.pageTransitionDuration = 0;
              this.pageTransitionOffset = 0;
              this.pageTransitionOpacity = 1;
              this.isPageAnimating = false;
            }, PAGE_ENTER_MS);
          }, 16);
        };
        if (this.$nextTick) this.$nextTick(runEnter);
        else runEnter();
      }, PAGE_LEAVE_MS);
    },

    swallowTouch() {},

    isVisualUpSwipe(visualDeltaX, visualDeltaY) {
      return visualDeltaY < -UP_SWIPE_THRESHOLD &&
        Math.abs(visualDeltaY) >= Math.max(16, Math.abs(visualDeltaX) * 0.55);
    },

    isVisualDownSwipe(visualDeltaX, visualDeltaY) {
      return visualDeltaY > DOWN_SWIPE_THRESHOLD &&
        Math.abs(visualDeltaY) >= Math.max(16, Math.abs(visualDeltaX) * 0.55);
    },

    isSettingsRevealSwipe(visualDeltaX, visualDeltaY) {
      if (visualDeltaX >= -SETTINGS_REVEAL_THRESHOLD) return false;
      if (Math.abs(visualDeltaY) > Math.max(SWIPE_VERTICAL_LIMIT, Math.abs(visualDeltaX) * 0.75)) return false;
      let width = 0;
      try { width = Number($falcon && $falcon.env && $falcon.env.deviceWidth); } catch (e) {}
      if (!width || !Number.isFinite(width)) width = 720;
      return this.touchStartX >= (width - SETTINGS_EDGE_TRIGGER);
    },

    onReaderTap() {
    },

    onReaderTouchStart(event) {
      if (this.controlsVisible || this.gestureLockMode === 'controls') return;
      let point = readEventPoint(event, 0, 0);
      this.touchTracking = true;
      this.touchMoved = false;
      this.touchStartX = point.x;
      this.touchStartY = point.y;
      this.touchLastX = point.x;
      this.touchLastY = point.y;
    },

    onReaderTouchMove(event) {
      if (!this.touchTracking) return;
      let point = readEventPoint(event, this.touchLastX, this.touchLastY);
      this.touchLastX = point.x;
      this.touchLastY = point.y;
      let deltaX = point.x - this.touchStartX;
      let deltaY = point.y - this.touchStartY;
      if (Math.abs(deltaX) > 6 || Math.abs(deltaY) > 6) {
        this.touchMoved = true;
      }
    },

    onReaderTouchEnd(event) {
      if (!this.touchTracking) return;
      let point = readEventPoint(event, this.touchLastX, this.touchLastY);
      let deltaX = point.x - this.touchStartX;
      let deltaY = point.y - this.touchStartY;
      let mapped = mapTouchDeltaByRotation(deltaX, deltaY, this.rotationMode);
      let visualDeltaX = mapped.visualDeltaX;
      let visualDeltaY = mapped.visualDeltaY;
      this.touchTracking = false;
      if (!this.touchMoved) return;
      if (this.isSettingsRevealSwipe(visualDeltaX, visualDeltaY)) {
        this.showControls('settings');
        return;
      }
      if (this.controlsVisible) return;
      if (!this.swipePagingEnabled || this.isPageAnimating) return;
      if (Math.abs(visualDeltaX) < SWIPE_THRESHOLD) return;
      if (Math.abs(visualDeltaY) > SWIPE_VERTICAL_LIMIT && Math.abs(visualDeltaY) > Math.abs(visualDeltaX) * 0.8) return;
      if (visualDeltaX < 0) this.goToAdjacentPage(1, 'swipe');
      else this.goToAdjacentPage(-1, 'swipe');
    },

    onControlsTouchStart(event) {
      let point = readEventPoint(event, 0, 0);
      this.controlsTouchTracking = true;
      this.controlsTouchStartX = point.x;
      this.controlsTouchStartY = point.y;
      this.controlsTouchLastX = point.x;
      this.controlsTouchLastY = point.y;
    },

    onControlsTouchMove(event) {
      if (!this.controlsTouchTracking) return;
      let point = readEventPoint(event, this.controlsTouchLastX, this.controlsTouchLastY);
      this.controlsTouchLastX = point.x;
      this.controlsTouchLastY = point.y;
    },

    onControlsTouchEnd(event) {
      if (!this.controlsTouchTracking) return;
      let point = readEventPoint(event, this.controlsTouchLastX, this.controlsTouchLastY);
      let deltaX = point.x - this.controlsTouchStartX;
      let deltaY = point.y - this.controlsTouchStartY;
      let mapped = mapTouchDeltaByRotation(deltaX, deltaY, this.rotationMode);
      this.controlsTouchTracking = false;
      if (this.isVisualDownSwipe(mapped.visualDeltaX, mapped.visualDeltaY) || this.isVisualDownSwipe(deltaX, deltaY)) this.hideControls();
    },

    goBack() {
      let parentPath = '/';
      try {
        let parts = String(this.filePath || '').split('/');
        parts.pop();
        parentPath = parts.join('/') || '/';
      } catch (e) {}
      if (this.returnPath) parentPath = this.returnPath;
      try {
        if (this.Dbase && parentPath) this.Dbase.write('files_last_path', parentPath);
      } catch (e) {}
      try {
        if (typeof $falcon !== 'undefined' && typeof $falcon.navBack === 'function') {
          let res = $falcon.navBack();
          if (res !== false) return;
        }
      } catch (e) {}
      try {
        if (this.$page && typeof this.$page.finish === 'function') {
          this.$page.finish();
          return;
        }
      } catch (e) {}
      this.toast('返回不可用');
    }
  }
};
</script>

<style scoped>
/* ================= 全局 ================= */
.app {
  width: 100%;
  height: 100%;
  background-color: #0c0c0c;
}
.reader-page-shell {
  width: 100%;
  height: 100%;
  background-color: #0c0c0c;
  position: relative;
  overflow: hidden;
}

/* ================= 左侧面板 ================= */
.controls-close-mask {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  width: 100%;
  height: 100%;
  background-color: rgba(0,0,0,0.02);
  z-index: 35;
}
.panel-shell {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 214px;
  height: 100%;
  z-index: 40;
}
.panel {
  width: 214px;
  height: 100%;
  background-color: #0c0c0c;
  border-width: 1px;
  border-color: #121A2E;
  flex-direction: column;
}
.panel-left { left: 0; }
.panel-right { right: 0; }
.panel-full {
  right: 12px;
}
.panel-content {
  min-height: 100%;
  padding: 8px;
  padding-bottom: 14px;
  flex-direction: column;
}

.reader-confirm-mask {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  bottom: 0;
  width: 100%;
  height: 100%;
  background-color: rgba(0,0,0,0.58);
  z-index: 90;
  justify-content: center;
  align-items: center;
}
.reader-confirm-card {
  width: 272px;
  padding: 14px;
  border-radius: 18px;
  background-color: #121212;
  border-width: 1px;
  border-color: #2a2a2a;
  flex-direction: column;
}
.reader-confirm-title {
  color: #f7f8fb;
  font-size: 15px;
  font-weight: 700;
  margin-bottom: 8px; letter-spacing: 1px;}
.reader-confirm-message {
  color: #aeb8c8;
  font-size: 11px;
  line-height: 18px;
  margin-bottom: 14px;
}
.reader-confirm-actions {
  flex-direction: row;
  justify-content: flex-end;
  align-items: center;
}
.reader-confirm-btn {
  min-width: 74px;
  height: 32px;
  border-radius: 14px;
  justify-content: center;
  align-items: center;
  margin-left: 8px;
}
.reader-confirm-cancel {
  background-color: #202020;
  border-width: 1px;
  border-color: #303030;
}
.reader-confirm-ok {
  background-color: #00c96b;
}
.reader-confirm-btn-text {
  color: #d9e0ea;
  font-size: 12px;
  font-weight: 600;
}
.reader-confirm-ok-text {
  color: #03140b;
  font-size: 12px;
  font-weight: 700;
}

/* 信息头部 */
.p-header {
  margin-bottom: 4px;
}
.panel-title-row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 3px; letter-spacing: 1px;}
.p-close {
  width: 44px;
  height: 22px;
  border-radius: 10px;
  background-color: #111A2E;
  justify-content: center;
  align-items: center;
}
.panel-kicker {
  color: #7f8a9d;
  font-size: 9px;
  margin-bottom: 2px;
}
.p-title {
  color: #f7f8fb;
  font-size: 13px;
  font-weight: 600;
  lines: 1;
  text-overflow: ellipsis;
  margin-bottom: 6px; letter-spacing: 1px;}
.reader-meta-row {
  flex-direction: row;
  margin-bottom: 6px;
}
.reader-meta-pill {
  height: 18px;
  padding-left: 6px;
  padding-right: 6px;
  border-radius: 14px;
  background-color: #141414;
  justify-content: center;
  margin-right: 4px;
}
.reader-meta-pill-active {
  background-color: #111A2E;
}
.reader-meta-text {
  color: #a7b0c0;
  font-size: 9px;
}
.reader-meta-text-active {
  color: #7CE8CF;
}
.prog-bg {
  height: 4px;
  background-color: #111A2E;
  border-radius: 8px;
  margin-bottom: 4px;
}
.prog-fill {
  height: 4px;
  background-color: #78d4b6;
  border-radius: 8px;
}
.prog-info {
  color: #7f8a9d;
  font-size: 9px;
}

/* 分隔线 */
.sep {
  height: 1px;
  background-color: #121A2E;
  margin-top: 6px;
  margin-bottom: 6px;
}

/* 行内布局 */
.p-row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}
.p-nav-row {
  margin-top: 1px;
}
.mt6 { margin-top: 6px; }
.flex1 { flex: 1; }
.group-title {
  color: #7f8a9d;
  font-size: 9px;
  margin-bottom: 6px; font-weight: bold; letter-spacing: 1px;}
.controls-menu-tabs {
  flex-direction: row;
  background-color: #0B1020;
  border-radius: 14px;
  padding: 4px;
  border-width: 1px;
  border-color: #16203A;
  margin-bottom: 8px;
}
.controls-menu-tab {
  flex: 1;
  height: 28px;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
}
.controls-menu-tab-active {
  background-color: rgba(0,230,118,0.18);
}
.controls-menu-tab-text {
  color: #8a93a3;
  font-size: 10px;
  font-weight: 600;
}
.controls-menu-tab-text-active {
  color: #7CE8CF;
}
.group-title-compact {
  margin-bottom: 4px; letter-spacing: 1px;}
.p-reading-modes {
  margin-top: 6px;
  padding: 8px;
  border-radius: 14px;
  background-color: #0B1020;
  border-width: 1px;
  border-color: #16203A;
}
.toggle-row {
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
}
.toggle-row-last {
  margin-top: 8px;
}
.toggle-copy {
  flex: 1;
  padding-right: 8px;
}
.toggle-title {
  color: #eef2f7;
  font-size: 10px;
  font-weight: 600; letter-spacing: 1px;}
.toggle-desc {
  color: #7f8a9d;
  font-size: 8px;
  margin-top: 2px;
}
.toggle-switch {
  width: 38px;
  height: 22px;
  border-radius: 14px;
  background-color: #1c1c1c;
  border-width: 1px;
  border-color: #2b2b2b;
  padding-left: 2px;
  padding-right: 2px;
  justify-content: center;
}
.toggle-switch:active {
  background-color: #252525;
}
.toggle-switch-on {
  background-color: rgba(0, 230, 118, 0.24);
  border-color: rgba(0, 230, 118, 0.42);
}
.toggle-thumb {
  width: 16px;
  height: 16px;
  border-radius: 10px;
  background-color: #8b919c;
  transform: translateX(0px);
  transition-property: transform,background-color;
  transition-duration: 180ms;
}
.toggle-thumb-on {
  background-color: #45E39B;
  transform: translateX(16px);
}
.auto-speed-card {
  margin-top: 10px;
  padding-top: 8px;
  border-top-width: 1px;
  border-top-color: #1c1c1c;
}
.auto-speed-value {
  color: #7CE8CF;
  font-size: 10px;
  font-weight: 600;
}
.reader-speed-seekbar {
  width: 100%;
  height: 22px;
  margin-top: 4px;
}
.speed-marks {
  flex-direction: row;
  justify-content: space-between;
  margin-top: 4px;
}
.speed-mark {
  color: #636d7d;
  font-size: 8px;
}
.hand-switch {
  flex-direction: row;
  background-color: #0B1020;
  border-radius: 14px;
  padding: 4px;
  border-width: 1px;
  border-color: #16203A;
}
.hand-btn {
  flex: 1;
  height: 28px;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
}
.hand-btn-active { background-color: rgba(0,230,118,0.18); }
.hand-text { color: #8a93a3; font-size: 10px; font-weight: 600; }
.hand-text-active { color: #7CE8CF; }
.chapter-empty {
  height: 32px;
  border-radius: 10px;
  background-color: #0B1020;
  justify-content: center;
  align-items: center;
}
.current-chapter-card {
  padding: 8px;
  border-radius: 14px;
  background-color: #0B1020;
  border-width: 1px;
  border-color: #16203A;
}
.current-chapter-title {
  color: #eef2f7;
  font-size: 11px;
  font-weight: 600;
  lines: 2; letter-spacing: 1px;}
.current-chapter-page {
  color: #78d4b6;
  font-size: 9px;
  margin-top: 4px;
}
.chapter-empty-text { color: #697386; font-size: 10px; }
.chapter-list {
  flex-direction: column;
}
.chapter-list-hint {
  color: #5f6a7c;
  font-size: 8px;
  margin-top: -2px;
  margin-bottom: 5px;
}
.chapter-list-scroller {
  height: 178px;
  background-color: #0f0f0f;
  border-radius: 10px;
  border-width: 1px;
  border-color: #16203A;
}
.chapter-search-row {
  flex-direction: row;
  align-items: center;
}
.chapter-search-input {
  flex: 1;
  height: 26px;
  border-radius: 10px;
  background-color: #0B1020;
  border-width: 1px;
  border-color: #1f1f1f;
  padding-left: 8px;
  padding-right: 8px;
  justify-content: center;
}
.chapter-search-text {
  color: #697386;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis;
}
.chapter-search-text-active {
  color: #eef2f7;
}
.chapter-search-clear {
  width: 40px;
  height: 26px;
  margin-left: 6px;
  border-radius: 10px;
  background-color: #111A2E;
  border-width: 1px;
  border-color: #1B2745;
  justify-content: center;
  align-items: center;
}
.chapter-search-clear-text {
  color: #7CE8CF;
  font-size: 10px;
  font-weight: 600;
}
.chapter-item {
  height: 28px;
  flex-direction: row;
  align-items: center;
  border-bottom-width: 1px;
  border-bottom-color: #111A2E;
}
.chapter-item-active {
  background-color: rgba(0,230,118,0.10);
}
.chapter-title {
  flex: 1;
  color: #d8dde7;
  font-size: 10px;
  lines: 1;
  text-overflow: ellipsis; font-weight: bold; letter-spacing: 1px;}
.chapter-title-active {
  color: #7CE8CF;
  font-weight: 600; letter-spacing: 1px;}
.chapter-page {
  width: 38px;
  color: #78d4b6;
  font-size: 9px;
  text-align: right;
}
.chapter-page-active {
  color: #b8f5de;
}

/* 控件 */
.p-btn {
  width: 34px;
  height: 24px;
  background-color: #111A2E;
  border-width: 1px;
  border-color: #1B2745;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
}
.p-btn:active { background-color: #2d2d2d; }
.nav-btn { background-color: #161616; }
.sq { width: 26px; }
.primary { width: 40px; background-color: #16203A; border-color: #2f2f2f; }

.p-bt { color: #eef2f7; font-size: 10px; font-weight: 600; }

.p-val {
  color: #7CE8CF;
  font-size: 11px;
  font-weight: 600;
  text-align: center;
  width: 36px;
}
.p-label { color: #9aa4b5; font-size: 10px; width: 30px; }
.p-brightness {
  margin-top: 6px;
  padding: 8px;
  border-radius: 14px;
  background-color: #0B1020;
  border-width: 1px;
  border-color: #16203A;
}
.bright-val { width: 48px; text-align: right; }
.reader-brightness-seekbar { width: 100%; height: 20px; margin-top: 2px; }

/* 输入框 */
.p-inp {
  flex: 1;
  height: 24px;
  background-color: #121212;
  border-width: 1px;
  border-color: #1B2745;
  border-radius: 10px;
  padding: 0 6px;
  margin-right: 4px;
  flex-direction: row;
  justify-content: center;
  align-items: center;
}
.p-inp-text { font-size: 11px; }
.p-inp-has { color: #f7f8fb; }
.p-inp-placeholder { color: #636d7d; }

/* 返回按钮 */
.p-back {
  height: 28px;
  background-color: #111A2E;
  border-width: 1px;
  border-color: #1B2745;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
}
.p-back:active { background-color: #2d2d2d; border-color: #333333; }

/* ================= 右侧阅读区 ================= */
.reader {
  width: 100%;
  height: 100%;
  background-color: #0c0c0c;
  flex-direction: column;
  position: relative;
  z-index: 1;
}
.reader-block-left {
  padding-left: 214px;
}
.reader-block-right {
  padding-right: 214px;
}
.reader-block-full {
  padding-right: 226px;
}

/* 顶栏 (26px) */
.r-top {
  height: 26px;
  background-color: #111;
  border-bottom-width: 1px;
  border-bottom-color: #121A2E;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
}
.r-top-title { color: #555; font-size: 11px; font-weight: bold; letter-spacing: 1px;}
.r-top-status {
  flex-direction: row;
  align-items: center;
}
.r-top-progress {
  color: #666;
  font-size: 10px;
  margin-right: 10px;
}
.r-top-time { color: #45E39B; font-size: 11px; font-weight: 600; }

/* 🌟 内容区 (严格禁止滚动，固定尺寸) 🌟 */
.r-content {
  flex: 1;
  position: relative;
  background-color: #0c0c0c;
  padding-top: 10px;
  padding-bottom: 10px;
  padding-left: 24px;
  padding-right: 24px;
  overflow: hidden; 
}
.r-content-left { align-items: flex-start; justify-content: center; }
.r-content-right { align-items: flex-end; justify-content: center; }
.r-content-full { align-items: center; justify-content: center; }
.reading-stage {
  width: 560px;
  height: 224px;
}
.reading-stage-left { margin-left: 34px; }
.reading-stage-right { margin-right: 34px; }
.reading-stage-full { margin-left: 0; margin-right: 0; }
.reader-hint {
  position: absolute;
  bottom: 8px;
  width: 138px;
  height: 24px;
  border-radius: 14px;
  background-color: rgba(18,18,18,0.84);
  justify-content: center;
  align-items: center;
}
.reader-hint-left { left: 34px; }
.reader-hint-right { right: 34px; }
.reader-hint-full {
  left: 50%;
  transform: translateX(-69px);
}
.reader-hint-text { color: #667080; font-size: 10px; }
.pagination-badge {
  position: absolute;
  top: 10px;
  width: 126px;
  min-height: 48px;
  border-radius: 14px;
  background-color: rgba(0,230,118,0.14);
  justify-content: center;
  align-items: center;
  padding-top: 6px;
  padding-bottom: 6px;
}
.pagination-badge-left { left: 34px; }
.pagination-badge-right { right: 34px; }
.pagination-badge-full {
  left: 50%;
  transform: translateX(-63px);
}
.pagination-badge-text { color: #7CE8CF; font-size: 9px; }
.pagination-badge-subtext {
  color: #c9f7e4;
  font-size: 8px;
  margin-top: 1px;
}
.reader-init-error {
  position: absolute;
  left: 0;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 500;
  background-color: #101114;
  justify-content: center;
  align-items: center;
}
.reader-init-title { color: #EEF4FF; font-size: 18px; font-weight: bold; letter-spacing: 1px;}
.reader-init-desc { color: #8b93a1; font-size: 11px; margin-top: 8px; }
.reader-init-retry {
  width: 92px;
  height: 34px;
  margin-top: 18px;
  border-radius: 10px;
  background-color: #00b86b;
  justify-content: center;
  align-items: center;
}
.reader-init-retry-text { color: #F7FAFF; font-size: 13px; }
/* 🌟 单行文本 (绝对防换行、防溢出) 🌟 */
.r-line {
  color: #d0d0d0;
  lines: 1; /* Weex 专属截断属性，等同于 web 的 white-space: nowrap */
  text-overflow: clip; /* 不显示省略号，直接切断 */
  z-index: 1;
}

/* 底栏 (28px) */
.r-bot {
  height: 36px;
  background-color: #0a0a0a;
  border-top-width: 1px;
  border-top-color: #121A2E;
  flex-direction: row;
  align-items: center;
  padding: 0 16px;
}
.r-nbtn {
  height: 22px;
  padding: 0 12px;
  background-color: #111A2E;
  border-radius: 8px;
  justify-content: center;
  align-items: center;
}
.r-nbtn:active { background-color: #333; }
.r-nt { color: #888; font-size: 11px; }
.r-nbtn-large {
  height: 30px;
  min-width: 94px;
  padding: 0 18px;
  border-radius: 10px;
}
.r-nt-large {
  font-size: 12px;
  color: #b2b7c0;
}

.r-pg {
  flex: 1;
  color: #555;
  font-size: 11px;
  text-align: center;
}

/* ===== Ztai 阅读器 v2 ===== */
.app {
  background-color: #070B14;
  background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%);
}
.reader-page-shell {
  background-color: #070B14;
  background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%);
}
.reader { background-color: rgba(7, 11, 20, 0); }
.r-content { background-color: rgba(7, 11, 20, 0); }
.r-line { color: #E6EEFC; }
.panel {
  background-color: rgba(10, 18, 36, 0.96);
  background-image: linear-gradient(160deg, #0A1224 0%, #0B1C2A 100%);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.panel-kicker { color: #5E6E8C; letter-spacing: 2px; }
.p-title { color: #E6EEFC; font-size: 14px; }
.p-close {
  border-radius: 11px;
  background-color: rgba(18, 26, 46, 0.92);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.30);
}
.reader-meta-pill {
  border-radius: 10px;
  background-color: rgba(18, 26, 46, 0.92);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.reader-meta-pill-active {
  background-color: rgba(43, 212, 176, 0.14);
  border-color: rgba(43, 212, 176, 0.40);
}
.reader-meta-text { color: #8C9AB4; }
.reader-meta-text-active { color: #9DF2DA; font-weight: bold; }
.prog-bg { height: 5px; border-radius: 3px; background-color: rgba(157, 242, 218, 0.12); }
.prog-fill {
  height: 5px;
  border-radius: 3px;
  background-color: #2BD4B0;
  background-image: linear-gradient(90deg, #2BD4B0 0%, #9DF2DA 100%);
}
.prog-info { color: #5E6E8C; }
.sep { background-color: rgba(157, 242, 218, 0.10); }
.group-title { color: #8C9AB4; font-size: 9px; letter-spacing: 2px; }
.controls-menu-tabs {
  background-color: rgba(18, 26, 46, 0.82);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.controls-menu-tab-active { background-color: rgba(43, 212, 176, 0.18); }
.controls-menu-tab-text { color: #8C9AB4; }
.controls-menu-tab-text-active { color: #9DF2DA; }
.p-reading-modes {
  background-color: rgba(18, 26, 46, 0.72);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.toggle-title { color: #E6EEFC; }
.toggle-desc { color: #8C9AB4; }
.toggle-switch {
  background-color: rgba(7, 11, 20, 0.6);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.16);
}
.toggle-switch-on {
  background-color: rgba(43, 212, 176, 0.24);
  border-color: rgba(43, 212, 176, 0.45);
}
.toggle-thumb { background-color: #8C9AB4; }
.toggle-thumb-on { background-color: #2BD4B0; }
.auto-speed-card { border-top-color: rgba(157, 242, 218, 0.10); }
.auto-speed-value { color: #9DF2DA; font-weight: bold; }
.speed-mark { color: #5E6E8C; }
.hand-switch {
  background-color: rgba(18, 26, 46, 0.82);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.hand-btn-active { background-color: rgba(43, 212, 176, 0.18); }
.hand-text { color: #8C9AB4; }
.hand-text-active { color: #9DF2DA; }
.current-chapter-card {
  border-radius: 14px;
  background-color: rgba(18, 26, 46, 0.82);
  background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.current-chapter-title { color: #E6EEFC; }
.current-chapter-page { color: #9DF2DA; }
.chapter-empty {
  border-radius: 12px;
  background-color: rgba(18, 26, 46, 0.82);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.08);
}
.chapter-empty-text { color: #8C9AB4; }
.chapter-list-hint { color: #5E6E8C; }
.chapter-item { border-bottom-color: rgba(157, 242, 218, 0.08); }
.chapter-item-active { background-color: rgba(43, 212, 176, 0.14); }
.chapter-title { color: #C7D3E6; }
.chapter-title-active { color: #9DF2DA; font-weight: bold; }
.chapter-page { color: #8C9AB4; }
.chapter-page-active { color: #CFF7EA; }
.chapter-search-input {
  border-radius: 12px;
  background-color: rgba(7, 11, 20, 0.55);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.18);
}
.chapter-search-text { color: #5E6E8C; }
.chapter-search-text-active { color: #E6EEFC; }
.chapter-search-clear {
  border-radius: 12px;
  background-color: rgba(18, 26, 46, 0.92);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.30);
}
.chapter-search-clear-text { color: #9DF2DA; }
.p-btn {
  border-radius: 10px;
  background-color: rgba(18, 26, 46, 0.92);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.16);
}
.nav-btn { background-color: rgba(7, 11, 20, 0.55); }
.primary {
  background-color: #0E5A4E;
  border-color: rgba(157, 242, 218, 0.45);
}
.p-bt { color: #E6EEFC; }
.p-val { color: #9DF2DA; font-weight: bold; }
.p-label { color: #8C9AB4; }
.p-brightness {
  border-radius: 14px;
  background-color: rgba(18, 26, 46, 0.72);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.p-inp {
  border-radius: 12px;
  background-color: rgba(7, 11, 20, 0.55);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.18);
}
.p-inp-has { color: #E6EEFC; }
.p-inp-placeholder { color: #5E6E8C; }
.p-back {
  height: 30px;
  border-radius: 15px;
  background-color: rgba(18, 26, 46, 0.92);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.32);
}
.reader-hint {
  border-radius: 12px;
  background-color: rgba(7, 11, 20, 0.72);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.reader-hint-text { color: #8C9AB4; }
.pagination-badge {
  border-radius: 14px;
  background-color: rgba(43, 212, 176, 0.14);
  border-width: 1px;
  border-color: rgba(43, 212, 176, 0.38);
}
.pagination-badge-text { color: #9DF2DA; font-weight: bold; }
.pagination-badge-subtext { color: #CFF7EA; }
.reader-confirm-mask { background-color: rgba(4, 8, 20, 0.76); }
.reader-confirm-card {
  border-radius: 18px;
  background-color: rgba(18, 26, 46, 0.98);
  background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.14);
}
.reader-confirm-title { color: #E6EEFC; }
.reader-confirm-message { color: #A9B8D4; }
.reader-confirm-btn { border-radius: 14px; }
.reader-confirm-cancel {
  background-color: rgba(7, 11, 20, 0.4);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.30);
}
.reader-confirm-ok {
  background-color: #2BD4B0;
  background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%);
}
.reader-confirm-btn-text { color: #9DF2DA; }
.reader-confirm-ok-text { color: #06251F; }
.reader-init-error {
  background-color: #070B14;
  background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%);
}
.reader-init-title { color: #E6EEFC; }
.reader-init-desc { color: #8C9AB4; }
.reader-init-retry {
  border-radius: 17px;
  background-color: #2BD4B0;
  background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%);
}
.reader-init-retry-text { color: #06251F; font-weight: bold; }
</style>
