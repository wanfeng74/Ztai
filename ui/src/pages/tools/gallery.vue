<template>
  <div class="app">
    <!-- 媒体网格 -->
    <scroller class="grid-scroller" @loadmore="onLoadMore" loadmoreoffset="400">
      <div class="grid" :style="gridStyle">
        <div v-for="(row, ri) in gridRows" :key="ri" class="grid-row">
          <div v-for="(item, ci) in row" :key="ci">
            <div
              v-if="item"
              class="grid-cell"
              :style="gridCellStyle"
              @click="onMediaClick(item)"
              @tap="onMediaClick(item)"
            >
              <div
                v-if="item.kind === 'camera-entry'"
                class="camera-entry"
                :style="thumbStyle"
              >
                <text class="camera-entry-icon">+</text>
                <text class="camera-entry-text">拍照</text>
              </div>
              <image
                v-else-if="item.kind === 'image'"
                class="thumb"
                :style="thumbStyle"
                :src="'file://' + item.path"
                resize="cover"
                quality="60"
              ></image>
              <image
                v-else-if="item.thumbReady && item.thumbPath"
                class="thumb"
                :style="thumbStyle"
                :src="'file://' + item.thumbPath"
                resize="cover"
                quality="60"
              ></image>
              <div v-else class="video-thumb" :style="thumbStyle">
                <text class="video-thumb-icon">▶</text>
                <text class="video-thumb-name">{{ item.name }}</text>
              </div>
              <div v-if="item.kind === 'video' && item.durationText" class="video-duration">
                <text class="video-duration-text">{{ item.durationText }}</text>
              </div>
              <div v-if="item.kind === 'video'" class="video-badge">
                <text class="video-badge-text">视频</text>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="list-footer">
        <div style="height: 40px; justify-content: center; align-items: center;">
          <text v-if="hasMore" class="footer-text">正在加载更多...</text>
          <text v-else-if="displayItems.length > 0" class="footer-text">没有更多了</text>
        </div>
      </div>
    </scroller>

    <!-- 视频操作卡片 -->
    <div v-if="selectedVideo" class="overlay" @click="closeVideoCard" @tap="closeVideoCard">
      <div class="video-card" @click="eatEvent" @tap="eatEvent">
        <div class="video-card-thumb">
          <image
            v-if="selectedVideo.thumbReady && selectedVideo.thumbPath"
            class="video-card-thumb-img"
            :src="'file://' + selectedVideo.thumbPath"
            resize="cover"
            quality="60"
          ></image>
          <div v-else class="video-card-thumb-placeholder">
            <text class="video-card-thumb-icon">▶</text>
          </div>
          <div v-if="selectedVideo.durationText" class="video-card-duration">
            <text class="video-card-duration-text">{{ selectedVideo.durationText }}</text>
          </div>
        </div>
        <text class="video-card-name">{{ selectedVideo.name }}</text>
        <div class="video-card-actions">
          <div class="video-card-btn video-card-btn-play" @click="playVideo" @tap="playVideo">
            <text class="video-card-btn-text-play">播放</text>
          </div>
          <div class="video-card-btn video-card-btn-delete" @click="confirmDeleteVideo" @tap="confirmDeleteVideo">
            <text class="video-card-btn-text">删除</text>
          </div>
        </div>
      </div>
    </div>

    <!-- 大图预览遮罩（v2.0.24 手势引擎：双指缩放 1–4x、放大后单指漫游、原图态滑动切图） -->
    <!-- 编辑器打开时隐藏预览层（编辑器自带独立舞台），关编辑器回预览 -->
    <div v-if="previewImg && !editImg" class="overlay">
      <div class="preview-area" :style="previewViewportStyle"
           @touchstart="onPreviewTouchStart" @touchmove="onPreviewTouchMove"
           @touchend="onPreviewTouchEnd" @touchcancel="onPreviewTouchCancel"
           @click="onPreviewAreaClick" @tap="onPreviewAreaClick">
        <div class="pv-stage" :style="pvStageStyle"
             @touchstart="onPreviewTouchStart" @touchmove="onPreviewTouchMove"
             @touchend="onPreviewTouchEnd" @touchcancel="onPreviewTouchCancel">
          <image
            class="preview"
            :style="pvImageStyle"
            :src="'file://' + previewImg.path"
            resize="contain"
          ></image>
        </div>
      </div>

      <div class="pv-counter">
        <text class="pv-counter-text">{{ pvPositionText }}</text>
      </div>

      <div class="preview-controls preview-controls-right">
        <div v-if="showSelectButton" class="action-btn select-btn" @click="confirmSelect" @tap="confirmSelect">
          <image class="btn-icon" :src="require('../../res/svg/choose.png')" resize="contain"></image>
        </div>
        <!-- 编辑入口（选图模式下不出现，避免回传前误改图） -->
        <div v-if="!showSelectButton" class="action-btn edit-btn" @click="openEditor" @tap="openEditor">
          <image class="btn-icon" :src="require('../../res/svg/edit.png')" resize="contain"></image>
        </div>
        <div class="action-btn delete-btn" @click="confirmDelete" @tap="confirmDelete">
          <image class="btn-icon" :src="require('../../res/svg/delete.png')" resize="contain"></image>
        </div>
      </div>

      <div class="preview-controls preview-controls-left">
        <div class="zoom-btn close-btn" @click="closePreview" @tap="closePreview">
          <image class="btn-icon" :src="require('../../res/svg/back.png')" resize="contain"></image>
        </div>
        <div class="zoom-btn" @click="zoomIn" @tap="zoomIn">
          <image class="btn-icon" :src="require('../../res/svg/big.png')" resize="contain"></image>
        </div>
        <div class="zoom-btn" @click="zoomOut" @tap="zoomOut">
          <image class="btn-icon" :src="require('../../res/svg/small.png')" resize="contain"></image>
        </div>
      </div>
    </div>

    <!-- 图片编辑器（v2.0.51：超宽屏布局——工具分列左右轨，舞台满屏高；ffmpeg 工作副本所见即所得） -->
    <div v-if="editImg" class="overlay ed-overlay">
      <div class="ed-stage" :style="edStageStyle"
           @touchstart="onEditTouchStart" @touchmove="onEditTouchMove"
           @touchend="onEditTouchEnd" @touchcancel="onEditTouchCancel">
        <image
          v-if="edContentBox.w > 0"
          class="ed-img"
          :style="edImageStyle"
          :src="'file://' + (editWorkPath || editImg.path)"
          resize="contain"
        ></image>
        <div v-if="editMode === 'crop' && edContentBox.w > 0" class="ed-crop-layer">
          <div class="ed-mask" :style="edMaskTopStyle"></div>
          <div class="ed-mask" :style="edMaskBottomStyle"></div>
          <div class="ed-mask" :style="edMaskLeftStyle"></div>
          <div class="ed-mask" :style="edMaskRightStyle"></div>
          <div class="ed-crop-rect" :style="cropRectStyle">
            <div class="ed-grid-v" :style="edGridV1Style"></div>
            <div class="ed-grid-v" :style="edGridV2Style"></div>
            <div class="ed-grid-h" :style="edGridH1Style"></div>
            <div class="ed-grid-h" :style="edGridH2Style"></div>
            <div class="ed-hdl ed-hdl-tl"></div>
            <div class="ed-hdl ed-hdl-tr"></div>
            <div class="ed-hdl ed-hdl-bl"></div>
            <div class="ed-hdl ed-hdl-br"></div>
          </div>
        </div>
      </div>

      <!-- 左轨：返回（裁剪态=退出裁剪）+ 撤销/左旋/右旋（裁剪态=比例档竖排） -->
      <div class="ed-rail ed-rail-left">
        <div class="ed-rail-cap">
          <div v-if="editMode !== 'crop'" class="ed-rbtn" @click="closeEditor" @tap="closeEditor">
            <image class="ed-rbtn-icon" :src="require('../../res/svg/back.png')" resize="contain"></image>
          </div>
          <div v-if="editMode === 'crop'" class="ed-rbtn" @click="cancelCrop" @tap="cancelCrop">
            <image class="ed-rbtn-icon" :src="require('../../res/svg/back.png')" resize="contain"></image>
          </div>
        </div>
        <div class="ed-rail-mid">
          <div class="ed-rail-stack" v-if="editMode !== 'crop'">
            <div :class="canUndo ? 'ed-tool' : 'ed-tool ed-tool-off'" @click="undoEdit" @tap="undoEdit">
              <image class="ed-tool-icon" :src="require('../../res/svg/undo.png')" resize="contain"></image>
              <text class="ed-tool-label">撤销</text>
            </div>
            <div class="ed-tool" @click="rotateEdit(-1)" @tap="rotateEdit(-1)">
              <image class="ed-tool-icon" :src="require('../../res/svg/rotl.png')" resize="contain"></image>
              <text class="ed-tool-label">左旋</text>
            </div>
            <div class="ed-tool" @click="rotateEdit(1)" @tap="rotateEdit(1)">
              <image class="ed-tool-icon" :src="require('../../res/svg/rotr.png')" resize="contain"></image>
              <text class="ed-tool-label">右旋</text>
            </div>
          </div>
          <div class="ed-rail-stack" v-if="editMode === 'crop'">
            <div v-for="(a, ai) in cropAspectOptions" :key="a.k"
                 :class="cropAspect === a.v ? 'ed-chip ed-chip-on' : 'ed-chip'"
                 @click="setCropAspect(a.v)" @tap="setCropAspect(a.v)">
              <text :class="cropAspect === a.v ? 'ed-chip-text ed-chip-text-on' : 'ed-chip-text'">{{ a.k }}</text>
            </div>
          </div>
        </div>
        <div class="ed-rail-cap"></div>
      </div>

      <!-- 右轨：镜像/裁剪（裁剪态=复位）+ 底部确认 CTA -->
      <div class="ed-rail ed-rail-right">
        <div class="ed-rail-cap"></div>
        <div class="ed-rail-mid">
          <div class="ed-rail-stack" v-if="editMode !== 'crop'">
            <div class="ed-tool" @click="mirrorEdit" @tap="mirrorEdit">
              <image class="ed-tool-icon" :src="require('../../res/svg/flip.png')" resize="contain"></image>
              <text class="ed-tool-label">镜像</text>
            </div>
            <div class="ed-tool" @click="enterCropMode" @tap="enterCropMode">
              <image class="ed-tool-icon" :src="require('../../res/svg/crop.png')" resize="contain"></image>
              <text class="ed-tool-label">裁剪</text>
            </div>
          </div>
          <div class="ed-rail-stack" v-if="editMode === 'crop'">
            <div class="ed-chip" @click="resetCropRect" @tap="resetCropRect">
              <text class="ed-chip-text">复位</text>
            </div>
          </div>
        </div>
        <div class="ed-rail-cap">
          <div v-if="editMode !== 'crop'" class="ed-cta" @click="saveEditor" @tap="saveEditor">
            <text class="ed-cta-text">保存</text>
          </div>
          <div v-if="editMode === 'crop'" class="ed-cta" @click="applyCrop" @tap="applyCrop">
            <text class="ed-cta-text">确认裁剪</text>
          </div>
        </div>
      </div>

      <div v-if="editBusy" class="ed-busy">
        <text class="ed-busy-text">处理中…</text>
      </div>
    </div>

    <!-- 空状态 -->
    <div v-if="!loading && displayItems.length === 0" class="empty">
      <text class="empty-text">暂无照片或视频</text>
      <text class="empty-sub">/userdisk/Pictures/</text>
    </div>

    <!-- 右下角刷新按钮 -->
    <div class="fab" @click="refresh" @tap="refresh">
      <image class="fab-icon" :src="require('../../res/svg/refresh.png')" resize="contain"></image>
    </div>

    <!-- 悬浮相册（跨应用调用）：取消并返回调用方 -->
    <div v-if="floating" class="floating-cancel" @click="cancelFloatingGallery" @tap="cancelFloatingGallery">
      <text class="floating-cancel-text">取消</text>
    </div>
  </div>
</template>

<script>
const PICS_DIR = '/userdisk/Pictures';
const THUMB_DIR = PICS_DIR + '/.gallery_thumbs';
const COLS = 6;
const IMG_EXTS = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'];
const VIDEO_EXTS = ['.mp4', '.avi', '.mkv', '.mov', '.wmv', '.flv', '.webm', '.m4v'];
const GRID_GAP = 4;
const GRID_PADDING = 4;
const DEFAULT_SCREEN_WIDTH = 960;
const DEFAULT_SCREEN_HEIGHT = 266;
const PREVIEW_SCALE_STEP = 0.5;
const PREVIEW_SCALE_MIN = 1;
const PREVIEW_SCALE_MAX = 4;
const SELECTION_SOURCES = ['apps_chats', 'apps_chaty', 'apps_qqbot', 'apps_assis', 'tools_settings', 'apps_timetable', 'apps_rccws'];
// 图片编辑器（v2.0.51 超宽屏布局）：工具分列左右双轨，舞台夹中间满屏高；
// 工作副本落在 /tmp（关页即清）
const ED_RAIL_W = 88;
const EDIT_TMP_PREFIX = '/tmp/loliapp_ge_';
const CROP_MIN_PX = 32;   // 裁剪框显示 px 下限
const CROP_MIN_SRC = 8;   // 源像素下限（防 crop=0 报错）

import { ensureKeyboardHttpResultService, pushDesktopNotification, registerChunkBridge } from '../../res/base.js';

export default {
  props: {
    // 悬浮相册模式（v2.0.61）：作为 desktop.vue 的子组件挂在置顶弹层里，
    // 跨应用选图不再 navTo 跳页——浮层盖在调用方应用上方，零应用切换。
    // floating=true 时：只吃 pageData、不回传 Datas/不 $page.finish，
    // 选完/取消 $emit('done') 由宿主回 HTTP 响应并隐藏弹层。
    pageData: {
      type: Object,
      default: () => ({})
    },
    floating: {
      type: Boolean,
      default: false
    },
    // 宿主页面作用域的 bridge（组件进共享 chunk 时 require 拿不到原生模块）
    pageBridge: {
      type: Object,
      default: null
    }
  },
  data() {
    return {
      filesBridge: null,
      shell: null,
      bridgeModule: null,
      Dbase: null,
      modal: null,
      mediaItems: [],
      previewImg: null,
      selectedVideo: null,
      screenWidth: DEFAULT_SCREEN_WIDTH,
      screenHeight: DEFAULT_SCREEN_HEIGHT,
      previewScale: PREVIEW_SCALE_MIN,
      previewTx: 0,
      previewTy: 0,
      pvSwipeOffset: 0,
      loading: false,
      refreshToken: 0,
      shouldRefreshOnShow: false,
      loadedCount: 24, // 初始加载 4 行 (24个)
      // ===== 图片编辑器（v2.0.50）=====
      editImg: null,        // 源条目（保存命名用，编辑期间预览层隐藏）
      editMode: 'view',     // view | crop
      editWorkPath: '',     // 当前工作副本（editHistory 栈顶 path）
      editWorkExt: '.jpg',
      editSeq: 0,
      editHistory: [],      // [{path,w,h}]，栈顶=当前画面；>1 即有未保存修改
      editImgW: 0,
      editImgH: 0,
      editBusy: false,
      cropL: 0, cropT: 0, cropR: 0, cropB: 0, // 裁剪框（舞台显示 px）
      cropAspect: 0,        // 0=自由；>0=宽/高
      cropAspectOptions: [
        { k: '自由', v: 0 },
        { k: '1:1', v: 1 },
        { k: '4:3', v: 4 / 3 },
        { k: '16:9', v: 16 / 9 },
        { k: '9:16', v: 9 / 16 },
      ],
    };
  },
  computed: {
    hasMore() {
      return this.loadedCount < this.displayItems.length;
    },
    showSelectButton() {
      return this.isSelectionMode();
    },
    showCameraEntry() {
      // 悬浮模式不提供拍照入口：跳相机页会把 LoliAPP 拉到前台，破坏零切换
      return this.showSelectButton && !this.floating;
    },
    displayItems() {
      const items = this.mediaItems.slice();
      if (this.showCameraEntry) {
        items.unshift({
          kind: 'camera-entry',
          name: '拍照',
          path: '',
        });
      }
      return items;
    },
    gridRows() {
      const rows = [];
      const itemsToShow = this.displayItems.slice(0, this.loadedCount);
      for (let i = 0; i < itemsToShow.length; i += COLS) {
        const row = [];
        for (let j = 0; j < COLS; j++) {
          if (itemsToShow[i + j]) {
            row.push(itemsToShow[i + j]);
          }
        }
        rows.push(row);
      }
      return rows;
    },
    gridCellSize() {
      const width = Math.max(Number(this.screenWidth) || DEFAULT_SCREEN_WIDTH, COLS * 40);
      const totalGap = GRID_GAP * (COLS - 1);
      const totalPadding = GRID_PADDING * 2;
      return Math.max(Math.floor((width - totalGap - totalPadding) / COLS), 40);
    },
    gridStyle() {
      return {
        paddingLeft: GRID_PADDING + 'px',
        paddingRight: GRID_PADDING + 'px',
        paddingTop: GRID_PADDING + 'px',
        paddingBottom: GRID_PADDING + 'px',
      };
    },
    gridCellStyle() {
      return {
        width: this.gridCellSize + 'px',
        height: this.gridCellSize + 'px',
        marginRight: GRID_GAP + 'px',
      };
    },
    thumbStyle() {
      return {
        width: this.gridCellSize + 'px',
        height: this.gridCellSize + 'px',
      };
    },
    previewViewportWidth() {
      return Math.max(Number(this.screenWidth) || DEFAULT_SCREEN_WIDTH, 1);
    },
    previewViewportHeight() {
      return Math.max(Number(this.screenHeight) || DEFAULT_SCREEN_HEIGHT, 1);
    },
    previewViewportStyle() {
      return {
        width: this.previewViewportWidth + 'px',
        height: this.previewViewportHeight + 'px',
      };
    },
    // 漫游舞台：真实物理尺寸（width/height px），绝不用 transform:scale——
    // Yoga 盒固定+纹理按原尺寸解码=放大虚化，且与 overflow:hidden 裁剪打架（P6 文档铁律）
    previewImageWidth() {
      return Math.max(Math.round(this.previewViewportWidth * this.previewScale), 1);
    },
    previewImageHeight() {
      return Math.max(Math.round(this.previewViewportHeight * this.previewScale), 1);
    },
    pvStageStyle() {
      const vw = this.previewViewportWidth;
      const vh = this.previewViewportHeight;
      const s = this.previewScale;
      return {
        width: this.previewImageWidth + 'px',
        height: this.previewImageHeight + 'px',
        left: Math.round((vw - vw * s) / 2 + this.previewTx + this.pvSwipeOffset) + 'px',
        top: Math.round((vh - vh * s) / 2 + this.previewTy) + 'px',
      };
    },
    pvImageStyle() {
      return {
        width: this.previewImageWidth + 'px',
        height: this.previewImageHeight + 'px',
      };
    },
    pvPositionText() {
      if (!this.previewImg) return '';
      const list = this.pvImageList();
      const idx = list.findIndex(it => it.path === this.previewImg.path);
      return (idx < 0 ? 1 : idx + 1) + '/' + list.length;
    },

    // ===== 图片编辑器几何（v2.0.51 双轨布局）=====
    canUndo() {
      return this.editHistory.length > 1;
    },
    edStageW() {
      return Math.max((Number(this.screenWidth) || DEFAULT_SCREEN_WIDTH) - ED_RAIL_W * 2, 200);
    },
    edStageH() {
      return Math.max(Number(this.screenHeight) || DEFAULT_SCREEN_HEIGHT, 200);
    },
    edStageStyle() {
      return {
        left: ED_RAIL_W + 'px',
        top: '0px',
        width: this.edStageW + 'px',
        height: this.edStageH + 'px',
      };
    },
    // contain-fit 内容盒：显示 px 与源像素同比例（均匀缩放），裁剪坐标换算靠它
    edContentBox() {
      const W = Number(this.editImgW) || 0;
      const H = Number(this.editImgH) || 0;
      const sw = this.edStageW;
      const sh = this.edStageH;
      if (W <= 0 || H <= 0) return { l: 0, t: 0, w: 0, h: 0 };
      const k = Math.min(sw / W, sh / H);
      const w = Math.max(Math.round(W * k), 1);
      const h = Math.max(Math.round(H * k), 1);
      return { l: Math.round((sw - w) / 2), t: Math.round((sh - h) / 2), w, h };
    },
    edImageStyle() {
      const b = this.edContentBox;
      return { left: b.l + 'px', top: b.t + 'px', width: b.w + 'px', height: b.h + 'px' };
    },
    edMaskTopStyle() {
      return {
        left: '0px', top: '0px',
        width: this.edStageW + 'px',
        height: Math.max(this.cropT, 0) + 'px',
      };
    },
    edMaskBottomStyle() {
      return {
        left: '0px', top: this.cropB + 'px',
        width: this.edStageW + 'px',
        height: Math.max(this.edStageH - this.cropB, 0) + 'px',
      };
    },
    edMaskLeftStyle() {
      return {
        left: '0px', top: this.cropT + 'px',
        width: Math.max(this.cropL, 0) + 'px',
        height: Math.max(this.cropB - this.cropT, 0) + 'px',
      };
    },
    edMaskRightStyle() {
      return {
        left: this.cropR + 'px', top: this.cropT + 'px',
        width: Math.max(this.edStageW - this.cropR, 0) + 'px',
        height: Math.max(this.cropB - this.cropT, 0) + 'px',
      };
    },
    cropRectStyle() {
      return {
        left: this.cropL + 'px', top: this.cropT + 'px',
        width: Math.max(this.cropR - this.cropL, 0) + 'px',
        height: Math.max(this.cropB - this.cropT, 0) + 'px',
      };
    },
    edGridV1Style() {
      return { left: Math.round((this.cropR - this.cropL) / 3) + 'px' };
    },
    edGridV2Style() {
      return { left: Math.round(((this.cropR - this.cropL) * 2) / 3) + 'px' };
    },
    edGridH1Style() {
      return { top: Math.round((this.cropB - this.cropT) / 3) + 'px' };
    },
    edGridH2Style() {
      return { top: Math.round(((this.cropB - this.cropT) * 2) / 3) + 'px' };
    },
  },
  mounted() {
    try { this.modal = weex.requireModule('modal'); } catch (e) {}
    setTimeout(() => { this.initBridge(); }, 500);
  },
  methods: {
    toast(msg) {
      if (this.modal && this.modal.toast) {
        this.modal.toast({ message: msg, duration: 1.5 });
      }
    },

    async execCmd(cmd) {
      if (!this.shell || !this.shell.exec) throw new Error('Shell not ready');
      const res = this.shell.exec(cmd);
      return this.normalizeOutput(res && typeof res.then === 'function' ? await res : res);
    },

    normalizeOutput(res) {
      if (res == null) return '';
      if (typeof res === 'object' && typeof res.output === 'string') return res.output;
      return String(res);
    },

    initBridge() {
      try {
        let Bridge = this.pageBridge || null;
        if (!Bridge) { try { Bridge = require('bridge'); } catch (e) {} }
        if (!Bridge && typeof bridge !== 'undefined') Bridge = bridge;

        if (Bridge) {
          this.bridgeModule = Bridge; // 跨应用选图回传用（emitGalleryResult 显式注册）
          if (Bridge.Files) {
            try { this.filesBridge = new Bridge.Files(); }
            catch (e) { this.filesBridge = Bridge.Files; }
          } else {
            this.filesBridge = Bridge;
          }

          // 初始化 Shell
          this.shell = Bridge.Shell || (Bridge.default && Bridge.default.Shell) || Bridge;
          // Datas：跨应用选图结果落盘（gl_ext_result_<glReq>）
          if (Bridge.Datas) this.Dbase = Bridge.Datas;
          else if (Bridge.Dbase) this.Dbase = Bridge.Dbase;
          else if (Bridge.default && Bridge.default.Datas) this.Dbase = Bridge.default.Datas;

          this.updateScreenSize();
          this.refresh();
        }
      } catch (e) {
        this.toast('初始化失败: ' + e.message);
      }
    },

    isImage(name) {
      const lower = (name || '').toLowerCase();
      return IMG_EXTS.some(ext => lower.endsWith(ext));
    },

    isVideo(name) {
      const lower = (name || '').toLowerCase();
      return VIDEO_EXTS.some(ext => lower.endsWith(ext));
    },

    getVideoThumbPath(item) {
      return `${THUMB_DIR}/${item.name}.jpg`;
    },

    formatDurationMs(ms) {
      const totalSec = Math.max(Math.round((Number(ms) || 0) / 1000), 0);
      const hours = Math.floor(totalSec / 3600);
      const minutes = Math.floor((totalSec % 3600) / 60);
      const seconds = totalSec % 60;
      if (hours > 0) {
        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
      }
      return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    },

    parseDurationOutput(raw) {
      const text = String(raw || '').trim();
      if (!text) return 0;
      if (/^\d+(\.\d+)?$/.test(text)) {
        return Math.max(Math.round(parseFloat(text) * 1000), 0);
      }
      const match = text.match(/(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d+))?/);
      if (!match) return 0;
      const h = parseInt(match[1], 10) || 0;
      const m = parseInt(match[2], 10) || 0;
      const s = parseInt(match[3], 10) || 0;
      const ms = match[4] ? Math.round(parseFloat(`0.${match[4]}`) * 1000) : 0;
      return (((h * 60) + m) * 60 + s) * 1000 + ms;
    },

    async ensureThumbDir() {
      if (!this.shell || !this.shell.exec) return;
      await this.execCmd(`mkdir -p "${THUMB_DIR}"`);
    },

    async ensureVideoThumb(item) {
      const thumbPath = this.getVideoThumbPath(item);
      item.thumbPath = thumbPath;
      try {
        await this.execCmd(`sh -c 'test -s "${thumbPath}" || ffmpeg -y -ss 00:00:00 -i "${item.path}" -frames:v 1 -q:v 6 "${thumbPath}" >/dev/null 2>&1'`);
        const exists = await this.execCmd(`sh -c 'test -s "${thumbPath}" && echo 1 || echo 0'`);
        if (String(exists).trim() === '1') item.thumbReady = true;
      } catch (e) {}
    },

    async loadVideoDuration(item) {
      try {
        const raw = await this.execCmd(`sh -c 'if command -v ffprobe >/dev/null 2>&1; then ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "${item.path}" 2>/dev/null; else ffmpeg -i "${item.path}" 2>&1 | sed -n "s/.*Duration: \\([0-9:.]*\\).*/\\1/p" | head -n 1; fi'`);
        const durationMs = this.parseDurationOutput(raw);
        if (durationMs > 0) {
          item.durationMs = durationMs;
          item.durationText = this.formatDurationMs(durationMs);
        }
      } catch (e) {}
    },

    async hydrateVideoItems(items, token) {
      if (!items || !items.length || !this.shell || !this.shell.exec) return;
      await this.ensureThumbDir();
      for (let i = 0; i < items.length; i++) {
        if (token !== this.refreshToken) return;
        const item = items[i];
        if (!item || item.kind !== 'video') continue;
        await this.ensureVideoThumb(item);
        if (token !== this.refreshToken) return;
        await this.loadVideoDuration(item);
      }
    },

    getSelectionSource() {
      try {
        if (this.$page && this.$page.loadOptions && this.$page.loadOptions.from) {
          return this.$page.loadOptions.from;
        }
      } catch (e) {}
      try {
        if (this.$route && this.$route.query && this.$route.query.from) {
          return this.$route.query.from;
        }
      } catch (e) {}
      return '';
    },

    isSelectionMode() {
      // 跨应用选图（glReq）恒为选择模式，不依赖 from 白名单
      if (String(this.getLoadOption('glReq', '') || '') !== '') return true;
      return SELECTION_SOURCES.indexOf(this.getSelectionSource()) !== -1;
    },

    // 读页面加载参数（loadOptions/newOptions/query 三候选），跨应用 glReq/glCaller 用；
    // 悬浮模式下只有宿主传进来的 pageData
    getLoadOption(key, fallbackValue) {
      if (this.floating) {
        if (this.pageData && this.pageData[key] !== undefined && this.pageData[key] !== null) return this.pageData[key];
        return fallbackValue;
      }
      var candidates = [];
      try { if (this.$page && this.$page.loadOptions) candidates.push(this.$page.loadOptions); } catch (e0) {}
      try { if (this.$page && this.$page.newOptions) candidates.push(this.$page.newOptions); } catch (e1) {}
      try { if (this.$route && this.$route.query) candidates.push(this.$route.query); } catch (e2) {}
      for (var i = 0; i < candidates.length; i++) {
        var v = candidates[i] ? candidates[i][key] : undefined;
        if (v !== undefined && v !== null && String(v).trim() !== '') return v;
      }
      return fallbackValue;
    },

    updateScreenSize() {
      try {
        if (this.shell && this.shell.getScreenSize) {
          let size = this.shell.getScreenSize();
          if (size && size.width && size.height) {
            let w = Number(size.width) || 0;
            let h = Number(size.height) || 0;
            let r = Number(size.rotation) || 0;
            if ((r === 90 || r === 270) && w < h) {
              let t = w; w = h; h = t;
            }
            this.screenWidth = Math.max(w, h) || DEFAULT_SCREEN_WIDTH;
            this.screenHeight = Math.min(w, h) || DEFAULT_SCREEN_HEIGHT;
            return;
          }
        }
      } catch (e) {}
      this.screenWidth = DEFAULT_SCREEN_WIDTH;
      this.screenHeight = DEFAULT_SCREEN_HEIGHT;
    },

    refresh() {
      if (!this.filesBridge || !this.filesBridge.listFiles) {
        this.toast('文件系统不可用');
        return;
      }
      this.loading = true;
      this.loadedCount = 24; // 重置加载数量
      const token = Date.now();
      this.refreshToken = token;
      
      // 使用 setTimeout 将耗时的文件读取和正则排序推入下一个宏任务，避免阻塞页面打开时的动画和渲染
      setTimeout(() => {
        try {
          const list = this.filesBridge.listFiles(PICS_DIR);
          if (list && list.length) {
            this.mediaItems = list
              .filter(f => !f.is_dir && (this.isImage(f.name) || this.isVideo(f.name)))
              .map(f => {
                const m = f.name.match(/(\d{8}_\d{6}_\d{3})/);
                return {
                  name: f.name,
                  path: PICS_DIR + '/' + f.name,
                  size: f.size || '',
                  mtime: f.mtime || 0,
                  kind: this.isVideo(f.name) ? 'video' : 'image',
                  thumbPath: '',
                  thumbReady: false,
                  durationMs: 0,
                  durationText: '',
                  _ts: m ? m[1] : ''
                };
              })
              .sort((a, b) => {
                if (a._ts !== b._ts) return b._ts.localeCompare(a._ts);
                return b.name.localeCompare(a.name);
              });
            this.hydrateVideoItems(this.mediaItems, token);
          } else {
            this.mediaItems = [];
          }
        } catch (e) {
          this.toast('读取失败: ' + e.message);
          this.mediaItems = [];
        }
        this.loading = false;
      }, 50);
    },

    onLoadMore() {
      if (this.hasMore) {
        this.loadedCount += 24; // 每次加载 4 行
      }
    },
    
    onMediaClick(item) {
      if (!item) return;
      if (item.kind === 'camera-entry') {
        this.openCamera();
        return;
      }
      if (item.kind === 'video') {
        this.selectedVideo = item;
        return;
      }
      this.updateScreenSize();
      this.pvResetViewerState();
      this._pinchSuppressUntil = 0;
      this.previewImg = item;
    },

    openVideo(videoPath) {
      try {
        if (typeof $falcon !== 'undefined' && $falcon.navTo) {
          $falcon.navTo('tools_video', { path: videoPath });
        } else {
          this.toast('视频播放器不可用');
        }
      } catch (e) {
        this.toast('打开视频失败');
      }
    },

    playVideo() {
      if (!this.selectedVideo) return;
      // 悬浮模式：跳播放器页会把 LoliAPP 拉到前台、盖掉调用方，禁止
      if (this.floating) { this.toast('悬浮选图不支持播放视频'); return; }
      const path = this.selectedVideo.path;
      this.selectedVideo = null;
      this.openVideo(path);
    },

    closeVideoCard() {
      this.selectedVideo = null;
    },

    confirmDeleteVideo() {
      if (!this.selectedVideo) return;
      if (this.modal && this.modal.confirm) {
        this.modal.confirm({
          message: '确定删除该视频吗？',
          okTitle: '删除',
          cancelTitle: '取消',
        }, (result) => {
          if (result === '删除' || result === 'OK') {
            this.deleteVideo();
          }
        });
      } else {
        this.deleteVideo();
      }
    },

    async deleteVideo() {
      if (!this.selectedVideo || !this.shell) {
        this.toast('删除功能不可用');
        return;
      }
      const videoPath = this.selectedVideo.path;
      const thumbPath = this.selectedVideo.thumbPath;
      this.selectedVideo = null;
      try {
        await this.execCmd(`rm -f "${videoPath}"`);
        if (thumbPath) {
          await this.execCmd(`rm -f "${thumbPath}"`);
        }
        this.toast('视频已删除');
        this.refresh();
      } catch (e) {
        this.toast('删除失败');
      }
    },

    openCamera() {
      try {
        if (typeof $falcon !== 'undefined' && $falcon.navTo) {
          this.shouldRefreshOnShow = true;
          $falcon.navTo('tools_camera', { from: 'tools_gallery' });
        } else {
          this.toast('相机不可用');
        }
      } catch (e) {
        this.shouldRefreshOnShow = false;
        this.toast('打开相机失败');
      }
    },

    closePreview() {
      // 手势结束后的残留 click/tap 不应触发关闭
      if (this._pinchSuppressUntil && Date.now() < this._pinchSuppressUntil) return;
      this.pvResetViewerState();
      this.previewImg = null;
    },

    eatEvent() {},

    // ===== 大图预览手势引擎（v2.0.24，真机 hyn_ts 原生 5 点） =====
    // Falcon UI e.touches 常 undefined：changedTouches 为主 + 跨帧活跃触点池
    // _pvTouches（identifier=内核 TRACKING_ID，type B 天然配对）。缩放态(>1.001)
    // 与切图互斥：放大后单指只漫游（边界钳制防露黑边），1.0x 单指只驱动切图位移。
    // 节流：translate 四舍五入差 <2px、scale 差 <0.03 不写响应式（整页重渲染预算）。

    readTouchPoint(t) {
      // 字段序对齐真机验证过的 extractKeyboardTouchPoint：pageX→screenX→clientX，x 仅作兜底
      const x = Number(t.pageX !== undefined ? t.pageX : (t.screenX !== undefined ? t.screenX : (t.clientX !== undefined ? t.clientX : t.x)));
      const y = Number(t.pageY !== undefined ? t.pageY : (t.screenY !== undefined ? t.screenY : (t.clientY !== undefined ? t.clientY : t.y)));
      return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
    },

    // 真机事件形态（keyboard_core extractKeyboardTouchPoint 铁证）：列表直接挂在 event
    // 本体、changedTouches 优先（e.touches 常 undefined）；event.data/event.detail 仅作
    // 兜底候选。preferChanged=end/remove 场景（changedTouches=抬走的手指）。
    pvEventList(event, preferChanged) {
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

    pvTouchId(t, i) {
      if (t.identifier != null) return t.identifier;
      if (t.id != null) return t.id;
      return i;
    },

    pvPoolUpdate(event) {
      if (!this._pvTouches) this._pvTouches = {};
      const list = this.pvEventList(event, false) || [];
      for (let i = 0; i < list.length; i++) {
        this._pvTouches[this.pvTouchId(list[i], i)] = this.readTouchPoint(list[i]);
      }
    },

    pvPoolRemove(event) {
      if (!this._pvTouches) this._pvTouches = {};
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
        // 标准 end 语义：changedTouches = 本次抬走的手指
        for (let i = 0; i < changed.length; i++) {
          delete this._pvTouches[this.pvTouchId(changed[i], i)];
        }
      } else if (touches) {
        // 只带 touches 的 end：那是「仍按住的手指」——整池替换，防僵尸触点
        const pool = {};
        for (let i = 0; i < touches.length; i++) {
          pool[this.pvTouchId(touches[i], i)] = this.readTouchPoint(touches[i]);
        }
        this._pvTouches = pool;
      }
    },

    pvPoolPoints() {
      const pool = this._pvTouches || {};
      return Object.keys(pool).map(k => pool[k]);
    },

    touchDistance(a, b) {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      return Math.sqrt(dx * dx + dy * dy);
    },

    pvResetViewerState() {
      if (this.previewScale !== PREVIEW_SCALE_MIN) this.previewScale = PREVIEW_SCALE_MIN;
      if (this.previewTx) this.previewTx = 0;
      if (this.previewTy) this.previewTy = 0;
      if (this.pvSwipeOffset) this.pvSwipeOffset = 0;
      this._pvTouches = {};
      this._pvPinch = null;
      this._pvLastScale = 0;
      this._pvSingle = null;
      this._pvHasMoved = false;
    },

    pvClampXY(tx, ty) {
      const s = this.previewScale;
      if (s <= 1.001) return { x: 0, y: 0 };
      const mx = Math.max(0, (this.screenWidth * (s - 1)) / 2);
      const my = Math.max(0, (this.screenHeight * (s - 1)) / 2);
      return {
        x: Math.max(-mx, Math.min(mx, tx)),
        y: Math.max(-my, Math.min(my, ty)),
      };
    },

    pvApplyTranslate(tx, ty) {
      // 节流：四舍五入后差 <2px 不写响应式
      if (Math.abs(Math.round(tx) - Math.round(this.previewTx)) >= 2) this.previewTx = tx;
      if (Math.abs(Math.round(ty) - Math.round(this.previewTy)) >= 2) this.previewTy = ty;
    },

    onPreviewTouchStart(event) {
      this.pvPoolUpdate(event);
      const pts = this.pvPoolPoints();
      if (pts.length >= 2) {
        const dist = this.touchDistance(pts[0], pts[1]);
        this._pvPinch = {
          dist: Math.max(dist, 10),
          scale: this.previewScale,
        };
        this._pvLastScale = this.previewScale;
        this._pvSingle = null;
        this._pvHasMoved = true; // 双指落下即手势，抬起后补发的 click 不关层
      } else if (pts.length === 1) {
        this._pvSingle = { x: pts[0].x, y: pts[0].y };
        this._pvStartTx = this.previewTx;
        this._pvStartTy = this.previewTy;
        this._pvHasMoved = false;
        this._pvTouchStartAt = Date.now();
      }
    },

    onPreviewTouchMove(event) {
      this.pvPoolUpdate(event);
      const pts = this.pvPoolPoints();
      if (this._pvPinch) {
        if (pts.length < 2) return;
        const dist = this.touchDistance(pts[0], pts[1]);
        let scale = (this._pvPinch.scale * dist) / this._pvPinch.dist;
        scale = Math.max(PREVIEW_SCALE_MIN, Math.min(scale, PREVIEW_SCALE_MAX));
        if (Math.abs(scale - this._pvLastScale) >= 0.03) {
          this._pvLastScale = scale;
          this.previewScale = Math.round(scale * 100) / 100;
        }
        if (this.pvSwipeOffset) this.pvSwipeOffset = 0; // 捏合即锁切图位移
        const c = this.pvClampXY(this.previewTx, this.previewTy);
        this.previewTx = c.x;
        this.previewTy = c.y;
        this._pvHasMoved = true;
      } else if (pts.length === 1 && this._pvSingle) {
        const dx = pts[0].x - this._pvSingle.x;
        const dy = pts[0].y - this._pvSingle.y;
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) this._pvHasMoved = true;
        if (this.previewScale > 1.001) {
          // 放大态：单指漫游，切图位移恒 0
          const c = this.pvClampXY(this._pvStartTx + dx, this._pvStartTy + dy);
          this.pvApplyTranslate(c.x, c.y);
        } else {
          // 全景态：位移驱动切图预览（阻尼 0.6），不碰 tx/ty
          const off = Math.round(dx * 0.6);
          if (Math.abs(off - this.pvSwipeOffset) >= 2) this.pvSwipeOffset = off;
        }
      }
    },

    onPreviewTouchEnd(event) {
      this.pvPoolRemove(event);
      const pts = this.pvPoolPoints();
      if (pts.length === 0) {
        if (this._pvPinch) {
          this._pvPinch = null;
          this._pvLastScale = 0;
          if (this.previewScale < 1.05) {
            // 捏回接近全景：回弹 1.0x
            this.previewScale = PREVIEW_SCALE_MIN;
            this.previewTx = 0;
            this.previewTy = 0;
          } else {
            const c = this.pvClampXY(this.previewTx, this.previewTy);
            this.previewTx = c.x;
            this.previewTy = c.y;
          }
        } else if (this.previewScale <= 1.001) {
          // 全景态松手：轻扫判定切图（位移>45px，或 >15px 且 <250ms）
          const offset = this.pvSwipeOffset;
          const dt = Date.now() - (this._pvTouchStartAt || 0);
          if (this.pvSwipeOffset) this.pvSwipeOffset = 0;
          if (offset > 45 || (offset > 15 && dt < 250)) this.pvSwitch(-1);
          else if (offset < -45 || (offset < -15 && dt < 250)) this.pvSwitch(1);
        } else {
          const c = this.pvClampXY(this.previewTx, this.previewTy);
          this.previewTx = c.x;
          this.previewTy = c.y;
        }
        this._pvSingle = null;
        if (this._pvHasMoved) this._pinchSuppressUntil = Date.now() + 600;
      } else if (pts.length === 1 && this._pvPinch) {
        // 双指抬剩一根：无缝接续单指漫游（重定基准防跳变）
        this._pvPinch = null;
        this._pvLastScale = 0;
        this._pvSingle = { x: pts[0].x, y: pts[0].y };
        this._pvStartTx = this.previewTx;
        this._pvStartTy = this.previewTy;
      }
    },

    onPreviewTouchCancel() {
      // 系统打断（来电/弹层抢焦点）：全量复位防漂移
      this._pvTouches = {};
      this._pvPinch = null;
      this._pvLastScale = 0;
      this._pvSingle = null;
      this._pvHasMoved = true;
      if (this.pvSwipeOffset) this.pvSwipeOffset = 0;
      const c = this.pvClampXY(this.previewTx, this.previewTy);
      this.previewTx = c.x;
      this.previewTy = c.y;
      this._pinchSuppressUntil = Date.now() + 600;
    },

    onPreviewAreaClick() {
      if (this._pvHasMoved) { this._pvHasMoved = false; return; }
      if (this._pinchSuppressUntil && Date.now() < this._pinchSuppressUntil) return;
      this.closePreview();
    },

    pvImageList() {
      return (this.mediaItems || []).filter(it => it && it.kind === 'image');
    },

    pvSwitch(dir) {
      if (!this.previewImg) return;
      const list = this.pvImageList();
      if (list.length < 2) return;
      let idx = list.findIndex(it => it.path === this.previewImg.path);
      if (idx < 0) idx = 0;
      const next = idx + dir;
      if (next < 0 || next >= list.length) return; // 边界不回绕
      this.pvResetViewerState();
      this.previewImg = list[next];
    },

    zoomIn() {
      this.previewScale = Math.min(this.previewScale + PREVIEW_SCALE_STEP, PREVIEW_SCALE_MAX);
      const c = this.pvClampXY(this.previewTx, this.previewTy);
      this.previewTx = c.x;
      this.previewTy = c.y;
    },

    zoomOut() {
      this.previewScale = Math.max(this.previewScale - PREVIEW_SCALE_STEP, PREVIEW_SCALE_MIN);
      const c = this.pvClampXY(this.previewTx, this.previewTy);
      this.previewTx = c.x;
      this.previewTy = c.y;
    },

    confirmDelete() {
      if (!this.previewImg) return;
      
      if (this.modal && this.modal.confirm) {
        this.modal.confirm({
          message: '确定删除这张照片吗？',
          okTitle: '删除',
          cancelTitle: '取消',
        }, (result) => {
          if (result === '删除' || result === 'OK') {
            this.deleteImage();
          }
        });
      } else {
        this.deleteImage();
      }
    },

    // 悬浮模式收尾：把选择结果/取消交给宿主（desktop.vue），由它回 HTTP 响应、
    // 写 gl_ext_result 文件并隐藏弹层。绝不可 $page.finish（宿主是桌面页）。
    settleFloatingGallery(path, cancelled) {
      if (!this.floating) return false;
      if (this._glSettled) return true;
      this._glSettled = true;
      try {
        this.$emit('done', {
          glReq: String(this.getLoadOption('glReq', '') || ''),
          value: typeof path === 'string' ? path : '',
          cancelled: cancelled === true
        });
      } catch (e) {}
      return true;
    },

    cancelFloatingGallery() {
      this.settleFloatingGallery('', true);
    },

    confirmSelect() {
      if (!this.previewImg || !this.showSelectButton) return;
      if (this.floating) {
        this.settleFloatingGallery(this.previewImg.path, false);
        return;
      }
      // 跨应用选图（glReq）：结果写 Datas + 岛通知 + 收尾回调用方，不发应用内事件
      var glReq = String(this.getLoadOption('glReq', '') || '');
      if (glReq) {
        this._glSettled = true;
        this.emitGalleryResult(glReq, this.previewImg.path, false);
        this.finishGalleryPage();
        return;
      }
      try {
        if (typeof $falcon !== 'undefined' && $falcon.trigger) {
          $falcon.trigger('tools_gallery', { path: this.previewImg.path });
        }
        if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
        else this.previewImg = null;
      } catch(e) {
        this.previewImg = null;
      }
    },

    // ===== 跨应用相册选图 API（2026-10-11 v2.0.20，参考键盘 kbReq 链路）=====
    // 调用方 $falcon.navTo falcon://8001687764241341/tools_gallery {glReq, glCaller}；
    // 结果落 Datas 键 gl_ext_result_<glReq>（/userdisk/loli/datas/ 下同名 .db），
    // 调用方 HTTP GET http://127.0.0.1:1808x/@file//userdisk/loli/datas/gl_ext_result_<glReq>.db
    // 或 Shell cat 取走（/@file/ 旁路与端口占用者无关）。
    emitGalleryResult(glReq, path, cancelled) {
      try { registerChunkBridge(this.bridgeModule); } catch (e0) {}
      try { ensureKeyboardHttpResultService(this.bridgeModule); } catch (e1) {}
      try {
        if (this.Dbase && typeof this.Dbase.write === 'function') {
          this.Dbase.write('gl_ext_result_' + String(glReq), {
            value: typeof path === 'string' ? path : '',
            cancelled: cancelled === true,
            ts: Date.now()
          });
        }
      } catch (e2) {}
      // 桌面灵动岛置顶提示（实测可跨应用悬浮）
      try {
        pushDesktopNotification({ $Dbase: this.Dbase }, {
          title: '相册',
          desc: cancelled === true ? '已取消选图，已回传调用方' : '图片已选择，已回传调用方',
          color: '#60a5fa',
          route: '',
          _mergeKey: 'gl_ext_result'
        });
      } catch (e3) {}
    },

    // 跨应用收尾：am.moveToBack 把本应用下移（栈中调用方回前台）；am 全局通道
    // 不可用退回 navTo(glCaller) 拉回调用方；都没有普通 finish（黑屏铁律：不 require('am')）
    finishGalleryPage() {
      var self = this;
      try {
        var amApi = null;
        try { if (typeof $falcon !== 'undefined' && $falcon && $falcon.am) amApi = $falcon.am; } catch (e1) {}
        try { if (!amApi && typeof $falcon !== 'undefined' && $falcon && $falcon.$am) amApi = $falcon.$am; } catch (e2) {}
        if (amApi && typeof amApi.moveToBack === 'function') {
          try { amApi.moveToBack(); } catch (e4) {}
          setTimeout(function () {
            try { if (self.$page && typeof self.$page.finish === 'function') self.$page.finish(); } catch (e5) {}
          }, 300);
          return;
        }
        var caller = String(this.getLoadOption('glCaller', '') || '');
        if (caller && typeof $falcon !== 'undefined' && $falcon && typeof $falcon.navTo === 'function') {
          try { $falcon.navTo(caller, {}); } catch (e6) {}
          setTimeout(function () {
            try { if (self.$page && typeof self.$page.finish === 'function') self.$page.finish(); } catch (e7) {}
          }, 300);
          return;
        }
      } catch (e0) {}
      if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
    },

    deleteImage() {
      if (!this.previewImg || !this.shell) {
        this.toast('删除功能不可用');
        return;
      }
      
      const imgPath = this.previewImg.path;
      
      try {
        const cmd = 'rm -f "' + imgPath + '"';
        
        if (this.shell.exec) {
          const res = this.shell.exec(cmd);
          if (res && typeof res.then === 'function') {
            res.then(() => {
              this.toast('删除成功');
              this.previewImg = null;
              setTimeout(() => {
                this.refresh();
              }, 100);
            }).catch((e) => {
              this.toast('删除失败');
            });
          } else {
            this.toast('删除成功');
            this.previewImg = null;
            setTimeout(() => {
              this.refresh();
            }, 100);
          }
        }
      } catch (e) {
        this.toast('删除失败: ' + e.message);
      }
    },

    // ===== 图片编辑器（v2.0.50）：ffmpeg 工作副本 WYSIWYG =====
    // 每一步操作（旋转/镜像/裁剪）都即时经 ffmpeg 落到 /tmp 工作副本，<image> 直接
    // 渲染该文件——预览即成品；editHistory 为撤销栈；保存=另存新图不覆盖原图。
    editNowPath() {
      const h = this.editHistory;
      return h.length ? h[h.length - 1] : null;
    },

    async probeEditDims(path) {
      try {
        const raw = await this.execCmd(`sh -c 'ffmpeg -i "${path}" 2>&1 | sed -n "s/.*Video:.* \\([0-9]\\{1,5\\}\\)x\\([0-9]\\{1,5\\}\\).*/\\1 \\2/p" | head -n 1'`);
        const m = String(raw || '').trim().match(/^([0-9]+) ([0-9]+)$/);
        if (!m) return null;
        const w = parseInt(m[1], 10);
        const h = parseInt(m[2], 10);
        return (w > 0 && h > 0) ? { w, h } : null;
      } catch (e) {
        return null;
      }
    },

    async openEditor() {
      if (!this.previewImg || this.editBusy) return;
      if (!this.shell || !this.shell.exec) {
        this.toast('编辑功能不可用');
        return;
      }
      const item = this.previewImg;
      const lower = (item.name || '').toLowerCase();
      let ext = '.jpg';
      if (lower.endsWith('.png')) ext = '.png';
      this.editImg = item;
      this.editMode = 'view';
      this.editWorkExt = ext;
      this.editHistory = [];
      this.editWorkPath = '';
      this.editSeq = 0;
      this.editImgW = 0;
      this.editImgH = 0;
      this._cropDrag = null;
      this.editBusy = true;
      try {
        await this.execCmd(`rm -f ${EDIT_TMP_PREFIX}*`);
        const first = EDIT_TMP_PREFIX + '0' + ext;
        if (ext === '.jpg' && !(lower.endsWith('.jpg') || lower.endsWith('.jpeg'))) {
          // gif/bmp/webp：打开即转码 jpg（后续各步统一管线）
          await this.execCmd(`sh -c 'ffmpeg -y -i "${item.path}" -q:v 2 "${first}" >/dev/null 2>&1'`);
        } else {
          await this.execCmd(`cp "${item.path}" "${first}"`);
        }
        const ok = await this.execCmd(`sh -c 'test -s "${first}" && echo 1 || echo 0'`);
        if (String(ok).trim() !== '1') {
          this.toast('无法读取图片');
          this.editImg = null;
          return;
        }
        const dims = await this.probeEditDims(first);
        if (!dims) {
          this.toast('无法解析图片');
          this.editImg = null;
          return;
        }
        this.editHistory = [{ path: first, w: dims.w, h: dims.h }];
        this.editImgW = dims.w;
        this.editImgH = dims.h;
        this.editWorkPath = first;
        this.editSeq = 1;
      } catch (e) {
        this.toast('打开编辑失败');
        this.editImg = null;
      } finally {
        this.editBusy = false;
      }
    },

    // 通用一步操作：cur --vf--> 新副本，成功入撤销栈并切显示
    async runEditOp(vf, nextW, nextH) {
      const cur = this.editNowPath();
      if (!cur || this.editBusy || !this.editImg) return false;
      this.editBusy = true;
      try {
        const out = EDIT_TMP_PREFIX + (this.editSeq++) + this.editWorkExt;
        const q = this.editWorkExt === '.jpg' ? ' -q:v 2' : '';
        await this.execCmd(`sh -c 'ffmpeg -y -i "${cur.path}" -vf "${vf}"${q} "${out}" >/dev/null 2>&1'`);
        const ok = await this.execCmd(`sh -c 'test -s "${out}" && echo 1 || echo 0'`);
        if (String(ok).trim() !== '1') {
          this.toast('操作失败');
          return false;
        }
        this.editHistory.push({ path: out, w: nextW, h: nextH });
        this.editImgW = nextW;
        this.editImgH = nextH;
        this.editWorkPath = out;
        return true;
      } catch (e) {
        this.toast('操作失败');
        return false;
      } finally {
        this.editBusy = false;
      }
    },

    async rotateEdit(dir) {
      if (!this.editImg || this.editBusy) return;
      const cur = this.editNowPath();
      if (!cur) return;
      // transpose=1 顺时针 90°，transpose=2 逆时针 90°；旋转后宽高互换
      await this.runEditOp(dir < 0 ? 'transpose=2' : 'transpose=1', cur.h, cur.w);
    },

    async mirrorEdit() {
      if (!this.editImg || this.editBusy) return;
      const cur = this.editNowPath();
      if (!cur) return;
      await this.runEditOp('hflip', cur.w, cur.h);
    },

    undoEdit() {
      if (this.editHistory.length <= 1 || this.editBusy) return;
      this.editHistory.pop();
      const cur = this.editNowPath();
      this.editImgW = cur.w;
      this.editImgH = cur.h;
      this.editWorkPath = cur.path;
    },

    enterCropMode() {
      if (!this.editImg || this.editBusy || this.editMode === 'crop') return;
      const b = this.edContentBox;
      if (b.w <= 0) return;
      this.editMode = 'crop';
      this.cropAspect = 0;
      this.cropL = b.l;
      this.cropT = b.t;
      this.cropR = b.l + b.w;
      this.cropB = b.t + b.h;
      this._cropDrag = null;
    },

    cancelCrop() {
      if (this.editBusy) return;
      this.editMode = 'view';
      this._cropDrag = null;
    },

    // 换比例：以当前选框中心为心，最大内接于内容盒
    setCropAspect(v) {
      if (this.editBusy) return;
      this.cropAspect = v;
      if (!v) return;
      const b = this.edContentBox;
      if (b.w <= 0) return;
      const cx = (this.cropL + this.cropR) / 2;
      const cy = (this.cropT + this.cropB) / 2;
      const w = Math.min(b.w, b.h * v);
      const h = w / v;
      let l = cx - w / 2;
      let t = cy - h / 2;
      l = Math.max(b.l, Math.min(l, b.l + b.w - w));
      t = Math.max(b.t, Math.min(t, b.t + b.h - h));
      this.cropL = Math.round(l);
      this.cropT = Math.round(t);
      this.cropR = Math.round(l + w);
      this.cropB = Math.round(t + h);
    },

    resetCropRect() {
      if (this.editBusy) return;
      this.cropAspect = 0;
      const b = this.edContentBox;
      this.cropL = b.l;
      this.cropT = b.t;
      this.cropR = b.l + b.w;
      this.cropB = b.t + b.h;
      this._cropDrag = null;
    },

    // 角点拖拽：各边钳制在内容盒内、保最小尺寸；定比例时宽优先、锚定对边
    dragCropCorner(k, px, py) {
      const b = this.edContentBox;
      const a = Number(this.cropAspect) || 0;
      const maxR = b.l + b.w;
      const maxB = b.t + b.h;
      let L = this.cropL;
      let T = this.cropT;
      let R = this.cropR;
      let B = this.cropB;
      if (k.indexOf('l') >= 0) L = Math.max(b.l, Math.min(px, R - CROP_MIN_PX));
      if (k.indexOf('r') >= 0) R = Math.max(L + CROP_MIN_PX, Math.min(px, maxR));
      if (k.indexOf('t') >= 0) T = Math.max(b.t, Math.min(py, B - CROP_MIN_PX));
      if (k.indexOf('b') >= 0) B = Math.max(T + CROP_MIN_PX, Math.min(py, maxB));
      if (a > 0) {
        let w = R - L;
        let h = w / a;
        if (h > b.h) {
          h = b.h;
          w = h * a;
        }
        if (k.indexOf('t') >= 0) T = B - h;
        else B = T + h;
        if (k.indexOf('l') >= 0) L = R - w;
        else R = L + w;
        if (L < b.l) { L = b.l; R = L + w; }
        if (T < b.t) { T = b.t; B = T + h; }
        if (R > maxR) { R = maxR; L = R - w; }
        if (B > maxB) { B = maxB; T = B - h; }
      }
      this.cropL = Math.round(L);
      this.cropT = Math.round(T);
      this.cropR = Math.round(R);
      this.cropB = Math.round(B);
    },

    // 命中测试：入参已是舞台系坐标
    cropHitTest(px, py) {
      const corners = [
        { k: 'tl', x: this.cropL, y: this.cropT },
        { k: 'tr', x: this.cropR, y: this.cropT },
        { k: 'bl', x: this.cropL, y: this.cropB },
        { k: 'br', x: this.cropR, y: this.cropB },
      ];
      let mode = null;
      let best = 36;
      for (let i = 0; i < corners.length; i++) {
        const dx = px - corners[i].x;
        const dy = py - corners[i].y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d < best) {
          best = d;
          mode = corners[i].k;
        }
      }
      if (!mode
        && px >= this.cropL && px <= this.cropR
        && py >= this.cropT && py <= this.cropB) {
        mode = 'move';
      }
      return mode;
    },

    onEditTouchStart(event) {
      if (this.editMode !== 'crop' || this.editBusy) return;
      this.pvPoolUpdate(event);
      const pts = this.pvPoolPoints();
      if (pts.length !== 1) {
        this._cropDrag = null;
        return;
      }
      // Weex pageX/Y 坐标系与渲染布局存在不确定性（v2.0.50 相对布局能用、v2.0.51 绝对布局失效）
      // —— 做两套候选帧自校准：原始坐标 & 舞台系（减去左轨宽），哪套命中裁剪框就用哪套。
      const frames = [
        { offX: 0, offY: 0 },
        { offX: ED_RAIL_W, offY: 0 },
      ];
      let mode = null;
      let frame = null;
      for (let i = 0; i < frames.length; i++) {
        const f = frames[i];
        const m = this.cropHitTest(pts[0].x - f.offX, pts[0].y - f.offY);
        if (m) { mode = m; frame = f; break; }
      }
      if (!mode) {
        this._cropDrag = null;
        return;
      }
      this._cropDrag = {
        mode,
        offX: frame.offX,
        offY: frame.offY,
        sx: pts[0].x,
        sy: pts[0].y,
        orig: { l: this.cropL, t: this.cropT, r: this.cropR, b: this.cropB },
      };
    },

    onEditTouchMove(event) {
      if (!this._cropDrag || this.editBusy) return;
      this.pvPoolUpdate(event);
      const pts = this.pvPoolPoints();
      if (!pts.length) return;
      const b = this.edContentBox;
      if (this._cropDrag.mode === 'move') {
        // 整体平移走增量（对坐标原点免疫），钳制不出内容盒
        const dx = pts[0].x - this._cropDrag.sx;
        const dy = pts[0].y - this._cropDrag.sy;
        const o = this._cropDrag.orig;
        const w = o.r - o.l;
        const h = o.b - o.t;
        let l = Math.max(b.l, Math.min(o.l + dx, b.l + b.w - w));
        let t = Math.max(b.t, Math.min(o.t + dy, b.t + b.h - h));
        this.cropL = Math.round(l);
        this.cropT = Math.round(t);
        this.cropR = Math.round(l + w);
        this.cropB = Math.round(t + h);
        return;
      }
      this.dragCropCorner(this._cropDrag.mode, pts[0].x - this._cropDrag.offX, pts[0].y - this._cropDrag.offY);
    },

    onEditTouchEnd(event) {
      this.pvPoolRemove(event);
      if (!this.pvPoolPoints().length) this._cropDrag = null;
    },

    onEditTouchCancel() {
      this._pvTouches = {};
      this._cropDrag = null;
    },

    async applyCrop() {
      if (this.editBusy || this.editMode !== 'crop') return;
      const cur = this.editNowPath();
      const b = this.edContentBox;
      if (!cur || b.w <= 0 || !this.editImgW) {
        this.editMode = 'view';
        return;
      }
      // 显示 px → 源像素（contain 均匀缩放，kx==ky）
      const k = this.editImgW / b.w;
      let x = Math.round((this.cropL - b.l) * k);
      let y = Math.round((this.cropT - b.t) * k);
      let w = Math.round((this.cropR - this.cropL) * k);
      let h = Math.round((this.cropB - this.cropT) * k);
      x = Math.max(0, Math.min(x, this.editImgW - CROP_MIN_SRC));
      y = Math.max(0, Math.min(y, this.editImgH - CROP_MIN_SRC));
      w = Math.max(CROP_MIN_SRC, Math.min(w, this.editImgW - x));
      h = Math.max(CROP_MIN_SRC, Math.min(h, this.editImgH - y));
      this.editMode = 'view';
      this._cropDrag = null;
      const ok = await this.runEditOp('crop=' + w + ':' + h + ':' + x + ':' + y, w, h);
      if (ok) this.toast('已裁剪');
    },

    cleanupEditTemp() {
      try {
        if (this.shell && this.shell.exec) this.execCmd(`rm -f ${EDIT_TMP_PREFIX}*`);
      } catch (e) {}
    },

    discardEditor() {
      this.cleanupEditTemp();
      this.editImg = null;
      this.editMode = 'view';
      this.editHistory = [];
      this.editWorkPath = '';
      this._cropDrag = null;
      this._pvTouches = {};
    },

    closeEditor() {
      if (this.editBusy) return;
      if (this.editHistory.length > 1) {
        if (this.modal && this.modal.confirm) {
          this.modal.confirm({
            message: '修改尚未保存，放弃并退出吗？',
            okTitle: '放弃',
            cancelTitle: '继续编辑',
          }, (result) => {
            if (result === '放弃' || result === 'OK') this.discardEditor();
          });
          return;
        }
      }
      this.discardEditor();
    },

    async saveEditor() {
      const cur = this.editNowPath();
      if (!cur || this.editBusy) return;
      if (this.editHistory.length <= 1) {
        this.discardEditor(); // 没有改动，直接退出
        return;
      }
      this.editBusy = true;
      try {
        const d = new Date();
        const p2 = (n) => (n < 10 ? '0' + n : '' + n);
        const ts = '' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + '_'
          + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds()) + '_'
          + String(d.getMilliseconds()).padStart(3, '0');
        const origBase = String(this.editImg.name || 'image').replace(/\.[^.]+$/, '');
        const dest = PICS_DIR + '/' + ts + '_' + origBase + '_e' + this.editWorkExt;
        // cp 不覆盖原图（非破坏式）；ts 前缀让新图排到相册最前
        await this.execCmd(`cp "${cur.path}" "${dest}"`);
        const ok = await this.execCmd(`sh -c 'test -s "${dest}" && echo 1 || echo 0'`);
        if (String(ok).trim() !== '1') {
          this.toast('保存失败');
          return;
        }
        this.discardEditor();
        this.toast('已保存为新图片');
        this.refresh();
        setTimeout(() => {
          const it = (this.mediaItems || []).find(m => m && m.path === dest);
          if (it) {
            this.pvResetViewerState();
            this.previewImg = it;
          }
        }, 400);
      } catch (e) {
        this.toast('保存失败');
      } finally {
        this.editBusy = false;
      }
    },

    onShow() {
      this.updateScreenSize();
      if (this.shouldRefreshOnShow) {
        this.shouldRefreshOnShow = false;
        if (this.filesBridge && this.filesBridge.listFiles) {
          this.refresh();
        }
      }
    },

    // 悬浮组件被宿主动移除且尚未收口：按取消回传，别让调用方等到超时
    beforeDestroy() {
      if (this.floating && !this._glSettled) this.settleFloatingGallery('', true);
      if (this.editImg || (this.editHistory && this.editHistory.length)) {
        this.cleanupEditTemp();
      }
    },

    // 跨应用选图退出未选（返回键/关页）：补写 cancelled 结果，调用方轮询立即收口
    onUnload() {
      var glReq = String(this.getLoadOption('glReq', '') || '');
      if (glReq && !this._glSettled) {
        this._glSettled = true;
        this.emitGalleryResult(glReq, '', true);
      }
      // 编辑器开着直接退页：顺手清 /tmp 工作副本
      if (this.editImg || (this.editHistory && this.editHistory.length)) {
        this.cleanupEditTemp();
      }
    },
  },
};
</script>

<style scoped>
.app {
  width: 100%;
  height: 100%;
  background-color: #000000;
  overflow: hidden;
}

.grid-scroller {
  flex: 1;
}

.grid {
  width: 100%;
}

.grid-row {
  flex-direction: row;
  margin-bottom: 4px;
}

.grid-cell {
  position: relative;
  background-color: #1c1c1e;
  overflow: hidden;
}

.list-footer {
  width: 100%;
  justify-content: center;
  align-items: center;
  padding-bottom: 20px;
}

.footer-text {
  color: #8C9AB4;
  font-size: 14px;
}

.camera-entry {
  justify-content: center;
  align-items: center;
  background-color: #1f2230;
  border-width: 1px;
  border-color: rgba(255, 255, 255, 0.08);
}

.camera-entry-icon {
  color: #F7FAFF;
  font-size: 28px;
  line-height: 30px;
  opacity: 0.9;
}

.camera-entry-text {
  margin-top: 6px;
  color: #F7FAFF;
  font-size: 12px;
  font-weight: 500;
}

.thumb {
  background-color: #111111;
}

.video-thumb {
  justify-content: center;
  align-items: center;
  background-color: #111111;
  padding-left: 6px;
  padding-right: 6px;
}

.video-thumb-icon {
  color: #F7FAFF;
  font-size: 24px;
  opacity: 0.9;
}

.video-thumb-name {
  margin-top: 6px;
  color: #c7c7cc;
  font-size: 10px;
  lines: 2;
  text-overflow: ellipsis;
  text-align: center;
}

.video-badge {
  position: absolute;
  right: 4px;
  bottom: 4px;
  padding-left: 6px;
  padding-right: 6px;
  height: 18px;
  border-radius: 14px;
  background-color: rgba(0, 0, 0, 0.7);
  justify-content: center;
  align-items: center;
}

.video-badge-text {
  color: #F7FAFF;
  font-size: 10px;
  font-weight: 500;
}

.video-duration {
  position: absolute;
  left: 4px;
  bottom: 4px;
  min-width: 34px;
  padding-left: 6px;
  padding-right: 6px;
  height: 18px;
  border-radius: 14px;
  background-color: rgba(0, 0, 0, 0.7);
  justify-content: center;
  align-items: center;
}

.video-duration-text {
  color: #F7FAFF;
  font-size: 10px;
  font-weight: 500;
}

.overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.98);
  justify-content: center;
  align-items: center;
}

.preview-area {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1;
  justify-content: center;
  align-items: center;
  overflow: hidden; /* 漫游/切图位移只在本视口内可见 */
}

.pv-stage {
  position: absolute; /* left/top/width/height 全由 pvStageStyle 内联（真实物理尺寸） */
}

.preview {
  background-color: transparent;
}

.pv-counter {
  position: absolute;
  top: 4px;
  left: 72px;
  right: 72px;
  z-index: 2;
  align-items: center;
}

.pv-counter-text {
  color: #8C9AB4;
  font-size: 12px;
}

.preview-controls {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 64px;
  z-index: 2;
  flex-direction: column;
  align-items: center;
  justify-content: center;
}

.preview-controls-left {
  left: 8px;
  justify-content: flex-start;
  padding-top: 14px;
}

.preview-controls-right {
  right: 8px;
}

.zoom-btn,
.action-btn {
  width: 48px;
  height: 48px;
  border-radius: 14px;
  justify-content: center;
  align-items: center;
  margin-top: 8px;
  margin-bottom: 8px;
  background-color: #121A2E;
}

.zoom-btn {
  background-color: #121A2E;
}

.close-btn {
  background-color: #121A2E;
}

.select-btn {
  background-color: #121A2E;
}

.delete-btn {
  background-color: #121A2E;
}

.zoom-btn:active,
.action-btn:active {
  opacity: 0.6;
}

.btn-icon {
  width: 24px;
  height: 24px;
  opacity: 0.6;
}

.empty {
  position: absolute;
  top: 110px;
  left: 0;
  right: 0;
  align-items: center;
}

/* 视频操作卡片 */
.video-card {
  width: 280px;
  background-color: #1c1c1e;
  border-radius: 18px;
  overflow: hidden;
  flex-direction: column;
  align-items: center;
}

.video-card-thumb {
  width: 280px;
  height: 160px;
  background-color: #111111;
  justify-content: center;
  align-items: center;
  position: relative;
}

.video-card-thumb-img {
  width: 280px;
  height: 160px;
}

.video-card-thumb-placeholder {
  justify-content: center;
  align-items: center;
  width: 280px;
  height: 160px;
}

.video-card-thumb-icon {
  color: #F7FAFF;
  font-size: 48px;
  opacity: 0.8;
}

.video-card-duration {
  position: absolute;
  right: 10px;
  bottom: 10px;
  padding-left: 8px;
  padding-right: 8px;
  height: 22px;
  border-radius: 14px;
  background-color: rgba(0, 0, 0, 0.75);
  justify-content: center;
  align-items: center;
}

.video-card-duration-text {
  color: #F7FAFF;
  font-size: 12px;
  font-weight: 500;
}

.video-card-name {
  width: 260px;
  margin-top: 14px;
  color: #F7FAFF;
  font-size: 14px;
  font-weight: 500;
  text-align: center;
  lines: 1;
  text-overflow: ellipsis;
}

.video-card-actions {
  width: 280px;
  flex-direction: row;
  margin-top: 16px;
  margin-bottom: 16px;
  justify-content: center;
}

.video-card-btn {
  width: 110px;
  height: 40px;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
}

.video-card-btn-play {
  background-color: #2BD4B0;
}

.video-card-btn-delete {
  background-color: #FF6B61;
  margin-left: 16px;
}

.video-card-btn:active {
  opacity: 0.7;
}

.video-card-btn-text {
  color: #F7FAFF;
  font-size: 16px;
  font-weight: 500;
}

.empty-text {
  color: #8C9AB4;
  font-size: 16px;
  font-weight: 500;
}

.empty-sub {
  color: #636366;
  font-size: 12px;
  margin-top: 6px;
}

.fab {
  position: absolute;
  right: -999px;
  bottom: -999px;
  width: 56px;
  height: 56px;
  border-radius: 28px;
  background-color: #121A2E;
  justify-content: center;
  align-items: center;
  opacity: 0;
}

.fab:active {
  opacity: 0.6;
}

.fab-text {
  width: 0px;
  height: 0px;
  opacity: 0;
}

/* 悬浮相册取消按钮（跨应用调用时显示） */
.floating-cancel {
  position: absolute;
  top: 8px;
  right: 8px;
  padding-left: 14px;
  padding-right: 14px;
  height: 34px;
  border-radius: 18px;
  background-color: rgba(40, 42, 48, 0.92);
  justify-content: center;
  align-items: center;
}
.floating-cancel:active {
  opacity: 0.6;
}
.floating-cancel-text {
  color: #F7FAFF;
  font-size: 15px;
}

.fab-icon {
  width: 22px;
  height: 22px;
  opacity: 0.6;
}

/* ===== 图片编辑器（v2.0.51 超宽屏双轨布局）===== */
.ed-overlay {
  background-color: #000000;
  z-index: 5;
}

.ed-stage {
  position: absolute;
  overflow: hidden;
}

.ed-img {
  position: absolute;
  background-color: #111111;
}

.ed-rail {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 88px;
  background-color: #0c0d10;
  flex-direction: column;
  align-items: center;
}

.ed-rail-left {
  left: 0;
}

.ed-rail-right {
  right: 0;
}

.ed-rail-cap {
  width: 88px;
  height: 48px;
  justify-content: center;
  align-items: center;
}

.ed-rail-mid {
  flex: 1;
  width: 88px;
  justify-content: center;
  align-items: center;
}

.ed-rail-stack {
  flex-direction: column;
  align-items: center;
}

.ed-rbtn {
  width: 44px;
  height: 44px;
  border-radius: 14px;
  background-color: #121A2E;
  justify-content: center;
  align-items: center;
}

.ed-rbtn:active {
  opacity: 0.6;
}

.ed-rbtn-icon {
  width: 22px;
  height: 22px;
  opacity: 0.85;
}

.ed-tool {
  width: 80px;
  height: 44px;
  margin-top: 4px;
  margin-bottom: 4px;
  justify-content: center;
  align-items: center;
}

.ed-tool:active {
  opacity: 0.6;
}

.ed-tool-off {
  opacity: 0.3;
}

.ed-tool-icon {
  width: 20px;
  height: 20px;
  opacity: 0.85;
}

.ed-tool-label {
  margin-top: 2px;
  color: #c7c7cc;
  font-size: 10px;
}

.ed-cta {
  width: 76px;
  height: 40px;
  border-radius: 20px;
  background-color: #2BD4B0;
  justify-content: center;
  align-items: center;
}

.ed-cta:active {
  opacity: 0.7;
}

.ed-cta-text {
  color: #F7FAFF;
  font-size: 14px;
  font-weight: 600;
}

.ed-chip {
  width: 68px;
  height: 26px;
  margin-top: 4px;
  margin-bottom: 4px;
  border-radius: 18px;
  background-color: #121A2E;
  justify-content: center;
  align-items: center;
}

.ed-chip:active {
  opacity: 0.6;
}

.ed-chip-on {
  background-color: #2BD4B0;
}

.ed-chip-text {
  color: #c7c7cc;
  font-size: 12px;
}

.ed-chip-text-on {
  color: #F7FAFF;
  font-size: 12px;
  font-weight: 500;
}

.ed-crop-layer {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
}

.ed-mask {
  position: absolute;
  background-color: rgba(0, 0, 0, 0.55);
}

.ed-crop-rect {
  position: absolute;
  border-width: 2px;
  border-color: #F7FAFF;
  overflow: hidden;
}

.ed-grid-v {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background-color: rgba(255, 255, 255, 0.35);
}

.ed-grid-h {
  position: absolute;
  left: 0;
  right: 0;
  height: 1px;
  background-color: rgba(255, 255, 255, 0.35);
}

.ed-hdl {
  position: absolute;
  width: 20px;
  height: 20px;
  border-color: #F7FAFF;
}

.ed-hdl-tl {
  left: -3px;
  top: -3px;
  border-left-width: 4px;
  border-top-width: 4px;
}

.ed-hdl-tr {
  right: -3px;
  top: -3px;
  border-right-width: 4px;
  border-top-width: 4px;
}

.ed-hdl-bl {
  left: -3px;
  bottom: -3px;
  border-left-width: 4px;
  border-bottom-width: 4px;
}

.ed-hdl-br {
  right: -3px;
  bottom: -3px;
  border-right-width: 4px;
  border-bottom-width: 4px;
}

.ed-busy {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.65);
  justify-content: center;
  align-items: center;
  z-index: 6;
}

.ed-busy-text {
  color: #F7FAFF;
  font-size: 16px;
}

/* ===== Ztai 相册 v2 ===== */
.app {
  background-color: #070B14;
  background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%);
}
.grid-cell { border-radius: 14px; background-color: rgba(18, 26, 46, 0.62); }
.thumb { border-radius: 14px; }
.camera-entry {
  border-radius: 14px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.38);
  background-color: rgba(43, 212, 176, 0.10);
}
.camera-entry-icon { color: #9DF2DA; font-weight: bold; }
.camera-entry-text { color: #8C9AB4; }
.video-thumb {
  border-radius: 14px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
  background-color: rgba(18, 26, 46, 0.92);
  background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%);
}
.video-thumb-icon { color: #9DF2DA; }
.video-thumb-name { color: #8C9AB4; }
.video-badge {
  border-radius: 9px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.22);
  background-color: rgba(7, 11, 20, 0.68);
}
.video-badge-text { color: #9DF2DA; }
.video-duration {
  border-radius: 9px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.16);
  background-color: rgba(7, 11, 20, 0.72);
}
.video-duration-text { color: #E6EEFC; }
.footer-text { color: #8C9AB4; }
.overlay { background-color: rgba(4, 8, 20, 0.96); }
.pv-counter { top: 8px; }
.pv-counter-text { color: #A9B8D4; letter-spacing: 1px; }
.action-btn {
  border-radius: 16px;
  background-color: rgba(18, 26, 46, 0.82);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.16);
}
.zoom-btn {
  border-radius: 16px;
  background-color: rgba(18, 26, 46, 0.82);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.16);
}
.close-btn { border-color: rgba(157, 242, 218, 0.34); }
.select-btn {
  background-color: rgba(43, 212, 176, 0.22);
  border-color: rgba(43, 212, 176, 0.55);
}
.delete-btn {
  background-color: rgba(255, 107, 97, 0.14);
  border-color: rgba(255, 107, 97, 0.45);
}
.empty { top: 96px; }
.empty-text { color: #8C9AB4; font-size: 15px; letter-spacing: 1px; }
.empty-sub { color: #5E6E8C; }
.video-card {
  border-radius: 18px;
  background-color: rgba(18, 26, 46, 0.96);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.12);
}
.video-card-thumb { background-color: #0B1220; }
.video-card-name { color: #E6EEFC; }
.video-card-btn { border-radius: 12px; }
.video-card-btn-play {
  background-color: #2BD4B0;
  background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.7);
}
.video-card-btn-delete {
  background-color: rgba(255, 107, 97, 0.14);
  border-width: 1px;
  border-color: rgba(255, 107, 97, 0.45);
  margin-left: 16px;
}
.video-card-btn-text { color: #E6EEFC; font-size: 14px; font-weight: bold; letter-spacing: 1px; }
.video-card-btn-text-play { color: #06251F; font-size: 14px; font-weight: bold; letter-spacing: 1px; }
.floating-cancel {
  background-color: rgba(18, 26, 46, 0.86);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.24);
}
.floating-cancel-text { color: #9DF2DA; font-size: 12px; font-weight: bold; }
.ed-overlay { background-color: #070B14; }
.ed-rail {
  background-color: rgba(10, 18, 36, 0.92);
  border-right-width: 1px;
  border-right-color: rgba(157, 242, 218, 0.10);
}
.ed-rail-right { border-right-width: 0; border-left-width: 1px; border-left-color: rgba(157, 242, 218, 0.10); }
.ed-rbtn { background-color: rgba(18, 26, 46, 0.92); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); }
.ed-tool-label { color: #A9B8D4; }
.ed-chip {
  background-color: rgba(18, 26, 46, 0.92);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.14);
}
.ed-chip-on {
  background-color: #2BD4B0;
  border-color: rgba(157, 242, 218, 0.7);
}
.ed-chip-text { color: #A9B8D4; }
.ed-chip-text-on { color: #06251F; font-weight: bold; }
.ed-cta {
  background-color: #2BD4B0;
  background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.7);
}
.ed-cta-text { color: #06251F; font-weight: bold; letter-spacing: 1px; }
.ed-crop-rect { border-color: #2BD4B0; }
.ed-busy { background-color: rgba(7, 11, 20, 0.72); }
.ed-busy-text { color: #9DF2DA; letter-spacing: 1px; }
</style>
