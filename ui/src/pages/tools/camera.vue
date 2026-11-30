<template>
  <div class="camera-container">
    <hole class="camera-hole"></hole>

    <!-- Ztai 品牌条（纯展示，不拦截触摸） -->
    <div class="camera-brand">
      <div class="camera-brand-dot"></div>
      <text class="camera-brand-txt">Ztai · 拍照</text>
    </div>

    <div v-if="showFlash" class="flash-overlay"></div>
    
    <div class="controls-area">
      <div :class="['btn-record-wrapper', isCapturing ? 'btn-disabled' : '']" @click="toggleRecording">
        <div :class="['btn-record-outer', { 'btn-recording': isRecording, 'btn-record-outer-disabled': isCapturing }]">
          <div :class="['btn-record-inner', { 'btn-record-stop': isRecording, 'btn-record-inner-disabled': isCapturing, 'btn-record-stop-disabled': isCapturing && isRecording }]"></div>
        </div>
        <text class="record-label">{{ isRecording ? '停止' : '录像' }}</text>
        <text v-if="isRecording" class="record-time">{{ formatRecordDuration(recordElapsedMs) }}</text>
      </div>

      <div :class="['btn-shutter-wrapper', (isCapturing || isRecording) ? 'btn-disabled' : '']" @click="takePhoto">
        <div :class="['btn-shutter-outer', { 'btn-shutter-active': isAnimating, 'btn-shutter-outer-disabled': (isCapturing || isRecording) }]">
          <div :class="['btn-shutter-inner', { 'btn-shutter-inner-disabled': (isCapturing || isRecording) }]"></div>
        </div>
      </div>

      <div :class="['btn-rotate-wrapper', (isCapturing || isRecording) ? 'btn-disabled' : '']" @click="cycleCaptureRotation">
        <text :class="['btn-rotate-label', { 'btn-rotate-label-disabled': (isCapturing || isRecording) }]">{{ getCaptureRotationLabel() }}</text>
      </div>
    </div>
  </div>
</template>

<script>
const CAMERA_DEVICE = '/dev/video29';
const PREVIEW_DEVICE = '/dev/video30';
const STORAGE_PATH_UP = '/userdisk/Pictures';
const STORAGE_PATH_VIDEO = STORAGE_PATH_UP;
const MIN_SPACE_MB = 50;
const MIN_VIDEO_SPACE_MB = 200;

const PREVIEW_WIDTH = 640;
const PREVIEW_HEIGHT = 360; 
const CAPTURE_WIDTH = 1920;
const CAPTURE_HEIGHT = 1080;
const CAPTURE_ROTATION_FILTERS = [
  'setsar=1',
  'transpose=1,setsar=1',
  'hflip,vflip,setsar=1',
  'transpose=2,setsar=1',
];
const CAPTURE_ROTATION_LABELS = ['正', '右', '倒', '左'];
const PREVIEW_ROTATED_WIDTH = PREVIEW_HEIGHT;
const PREVIEW_ROTATED_HEIGHT = PREVIEW_WIDTH;
const RECORD_FPS = 30;
const RECORD_WIDTH = 1280;
const RECORD_HEIGHT = 720;

// ★ v2.0.35 看门狗文件（tmpfs，重启自清）：预览/录像 gst 进程的 pid 与页面心跳。
// 页面每 2s 写心跳；setsid 脱离应用的看门狗 sh 发现心跳超 8s（页面 JS 上下文被
// 销毁/整机杀应用，JS 清理钩子全部失效的场景）就替页面杀进程。
const CAM_HB_FILE = '/tmp/loli_cam.hb';
const CAM_PREV_PID_FILE = '/tmp/loli_cam_prev.pid';
const CAM_REC_PID_FILE = '/tmp/loli_cam_rec.pid';
// v2.0.61 双键拍照：前台标记 + 触发文件（/data 掉电不丢，守护与页面跨进程共享）
const CAM_DK_FG_FILE = '/data/loli_cam_fg';
const CAM_DK_SHOT_FILE = '/data/loli_cam_shot';

export default {
  data() {
    return {
      previewPid: null,
      recordPid: null,
      recordPath: '',
      isPreviewing: false,
      isRecording: false,
      recordElapsedMs: 0,
      recordStartedAt: 0,
      recordTimer: null,
      bridgeReady: false,
      isCapturing: false,
      showFlash: false,
      isAnimating: false,
      captureRotationIndex: 0,
      modal: null,
      shell: null,
      // ★ 原生 Camera 模块句柄（$falcon.jsapi.Camera 或 bridge.Camera），
      // 拿到后所有进程生命周期由 native 层管控（pdeathsig+waitpid 收尸+应用销毁回调），
      // JS 侧不再负责杀进程，只发指令。
      cam: null,
      deviceId: 'UNKNOWN',
      deviceIdLoaded: false,
      // 默认物理值，防止获取失败
      physW: 280,
      physH: 936,
    };
  },
  
  created() {
    try { this.modal = weex.requireModule('modal'); } catch(e) {}
  },

  mounted() {
    // 非响应式内部状态：_previewStarting 启动中防重入、_pageDead/_pageHidden 退出后禁启动、_mountedTimer 启动定时器
    this._previewStarting = false;
    this._pageDead = false;
    this._pageHidden = false;
    this._mountedTimer = setTimeout(() => {
      this._mountedTimer = null;
      this.initBridge();
      this.startPreview();
    }, 500);
  },

  beforeDestroy() {
    this._pageDead = true;
    this.stopDualkeyPoll();
    if (this._mountedTimer) { clearTimeout(this._mountedTimer); this._mountedTimer = null; }
    this.cleanupCameraProcesses();
  },

  methods: {
    initBridge() {
      try {
        let M = null;
        try { M = require('bridge'); } catch(e){}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) {
          this.shell = M.Shell || (M.default && M.default.Shell) || M;
          // 取原生 Camera 模块（bridge 注册的导出，v2.0.36 起可用）
          const rawCam = M.Camera || (M.default && M.default.Camera) || null;
          if (rawCam) this.cam = rawCam;
          // 兜底探测 $falcon.jsapi 形态
          if (!this.cam && typeof $falcon !== 'undefined' && $falcon.jsapi && $falcon.jsapi.Camera) {
            this.cam = $falcon.jsapi.Camera;
          }
          if (this.shell && this.shell.exec) {
            this.bridgeReady = true;
            // 桥就绪后补挂双键拍照轮询（onShow 可能早于 shell 就绪，markCamFg 当时落不了盘）
            if (!this._pageHidden) { this.markCamFg(1); this.startDualkeyPoll(); }
            let size = this.shell.getScreenSize();
            if (size && size.width && size.height) {
              // 物理窄边作为 W (通常是 266 或 280)
              // 物理长边作为 H (通常是 960 或 936)
              this.physW = Math.min(size.width, size.height);
              this.physH = Math.max(size.width, size.height);
            }
            this.loadDeviceId();
          }
        }
      } catch (e) { console.error('Bridge init failed'); }
    },

    getRenderRectangleParam() {
      const realW = this.physW; // 物理短边 (约 266 或 280)
      const realH = this.physH; // 物理长边 (约 960 或 936)

      const is960x266 = (Math.abs(realH - 960) < 10 && Math.abs(realW - 266) < 10);

      let offsetX, offsetY, finalW, finalH;

      if (is960x266) {
        // 【严格对齐 video.vue】
        // 视觉 Top 对应物理 X
        // 视觉 Left 对应物理 Y
        offsetX = 108; // 对应 videoTop
        offsetY = 244; // 对应 videoLeft
        finalW = 266;  // 对应 videoHeight
        finalH = 472;  // 对应 videoWidth
      } else {
        // 兼容你之前的普通 280x936 屏幕
        finalW = realW; 
        finalH = Math.round(realW * (PREVIEW_ROTATED_HEIGHT / PREVIEW_ROTATED_WIDTH));
        offsetX = 0;
        offsetY = Math.round((realH - finalH) / 2);
      }

      // 强制偶数对齐，满足 Rockchip 硬件图层要求
      offsetX = (offsetX >> 1) << 1;
      offsetY = (offsetY >> 1) << 1;
      finalW = (finalW >> 1) << 1;
      finalH = (finalH >> 1) << 1;

      return `render-rectangle="<${offsetX},${offsetY},${finalW},${finalH}>"`;
    },

    getRotationParam() {
      // 保持你之前的 videoflip 参数
      return 'videoflip video-direction=90l qos=false';
    },

    parseSelectionRect(raw) {
      const text = String(raw || '');
      const m = text.match(/Left\s+(\d+),\s*Top\s+(\d+),\s*Width\s+(\d+),\s*Height\s+(\d+)/i);
      if (!m) return null;
      return {
        left: parseInt(m[1], 10) || 0,
        top: parseInt(m[2], 10) || 0,
        width: parseInt(m[3], 10) || 0,
        height: parseInt(m[4], 10) || 0,
      };
    },

    buildCentered16By9Crop(bounds) {
      if (!bounds || !bounds.width || !bounds.height) return null;
      let width = bounds.width;
      let height = Math.floor((width * 9) / 16);
      let left = bounds.left || 0;
      let top = (bounds.top || 0) + Math.floor((bounds.height - height) / 2);

      if (height > bounds.height) {
        height = bounds.height;
        width = Math.floor((height * 16) / 9);
        left = (bounds.left || 0) + Math.floor((bounds.width - width) / 2);
        top = bounds.top || 0;
      }

      left = (left >> 1) << 1;
      top = (top >> 1) << 1;
      width = (width >> 1) << 1;
      height = (height >> 1) << 1;

      return { left, top, width, height };
    },

    async applyCropForDevice(device) {
      const rawBounds = await this.execCmd(`v4l2-ctl -d ${device} --get-selection=target=crop_bounds`);
      const bounds = this.parseSelectionRect(rawBounds);
      const crop = this.buildCentered16By9Crop(bounds);
      if (!crop) throw new Error('crop-bounds-unavailable');
      await this.execCmd(`v4l2-ctl -d ${device} --set-crop top=${crop.top},left=${crop.left},width=${crop.width},height=${crop.height}`);
      return crop;
    },

    // 按设备节点清扫残留的 gst-launch 预览/录像进程（上次退出没杀掉、JS 上下文被直接销毁等场景兜底）
    // ★ v2.0.35：设备 busybox ps 只显 comm 不带参数，旧版 grep 设备节点恒不中=清扫从未生效；
    // 改扫 /proc/<pid>/cmdline（\0 分隔先 tr 成空格）。必须排除 $$——本清扫脚本自己的
    // cmdline 就同时含 gst-launch 与设备节点，不排除会自杀中断循环（e2e 实测抓出）
    sweepGstProcesses(device) {
      if (!this.shell || !this.shell.exec) return;
      try {
        this.shell.exec("for f in /proc/[0-9]*/cmdline; do p=$(echo $f | cut -d/ -f3); [ \"$p\" = \"$$\" ] && continue; c=$(tr '\\0' ' ' < $f 2>/dev/null); case \"$c\" in *gst-launch*'" + device + "'*) kill -9 $p 2>/dev/null;; esac; done; echo ok");
      } catch (e) {}
    },

    // ===== v2.0.61 双键拍照：相机前台时 HOME+POWER=拍照而非全局截图 =====
    // 守护脚本探 /data/loli_cam_fg=1 → 写 /data/loli_cam_shot；本页 800ms 轮询消费走 takePhoto()
    markCamFg(on) {
      if (!this.shell || !this.shell.exec) return;
      try { this.shell.exec('echo ' + (on ? 1 : 0) + ' > ' + CAM_DK_FG_FILE); } catch (e) {}
    },
    startDualkeyPoll() {
      if (this._dkTimer) return;
      var self = this;
      this._dkTimer = setInterval(function () { self.pollDualkeyShot(); }, 800);
    },
    stopDualkeyPoll() {
      if (this._dkTimer) { clearInterval(this._dkTimer); this._dkTimer = null; }
      this.markCamFg(0); // 前台标记随页面退场清零（onHide/onUnload/beforeDestroy 全走这里）
    },
    pollDualkeyShot() {
      if (this._pageDead || this._pageHidden) return;
      if (this.getLoadOption('camReq', '')) return; // assis 拍照链路进行中不劫持
      if (!this.bridgeReady || !this.shell || !this.shell.exec) return;
      // shell.exec 同步返回（res.output），cat+rm 一条命令原子消费触发文件
      try {
        var res = this.shell.exec('c=$(cat ' + CAM_DK_SHOT_FILE + ' 2>/dev/null); [ -n "$c" ] && rm -f ' + CAM_DK_SHOT_FILE + '; echo "$c"');
        var out = String((res && typeof res === 'object' ? res.output : res) || '');
        if (out.indexOf('1') !== -1) this.takePhoto();
      } catch (e) {}
    },

    // ===== v2.0.35 看门狗：页面死亡也带走 gst 进程 =====
    // 心跳：预览或录像存活期间每 2s 写一次当前秒数
    camWriteHeartbeat() {
      if (!this.shell || !this.shell.exec) return;
      try { this.shell.exec('date +%s > ' + CAM_HB_FILE); } catch (e) {}
    },
    startCamHeartbeat() {
      if (this._camHbTimer) return;
      this.camWriteHeartbeat();
      var self = this;
      this._camHbTimer = setInterval(function () { self.camWriteHeartbeat(); }, 2000);
    },
    stopCamHeartbeat() {
      if (this._camHbTimer) { clearInterval(this._camHbTimer); this._camHbTimer = null; }
      // 心跳归零=页面主动退场，看门狗下个 3s 拍即退出（此时进程已被正常杀掉）
      if (this.shell && this.shell.exec) {
        try { this.shell.exec('rm -f ' + CAM_HB_FILE + ' ' + CAM_PREV_PID_FILE + ' ' + CAM_REC_PID_FILE); } catch (e) {}
      }
    },
    // setsid 脱离应用进程的看门狗（与 dualkey 守护同款拉起手法）：
    // 每 3s 检查一次——进程死了即退；cmdline 已不是 gst-launch（pid 被复用）即退；
    // 心跳超 8s=页面死了没人清理，替它杀。录像进程先 INT（保 avimux 头）3s 后再 -9
    spawnCamWatchdog(pid, kind) {
      if (!this.shell || !this.shell.exec) return;
      var p = parseInt(pid, 10);
      if (!p || p <= 1) return;
      var killSeq = kind === 'rec'
        ? 'kill -INT $P 2>/dev/null; sleep 3; kill -9 $P 2>/dev/null'
        : 'kill -9 $P 2>/dev/null';
      var inner = 'P=' + p + '; while kill -0 $P 2>/dev/null; do '
        + 'tr "\\0" " " < /proc/$P/cmdline 2>/dev/null | grep -q gst-launch || break; '
        + 'N=$(date +%s); H=$(cat ' + CAM_HB_FILE + ' 2>/dev/null || echo 0); '
        + 'if [ $((N-H)) -gt 8 ]; then ' + killSeq + '; break; fi; '
        + 'sleep 3; done';
      try { this.shell.exec("setsid sh -c '" + inner + "' >/dev/null 2>&1 < /dev/null &"); } catch (e) {}
    },

    async startPreview() {
      // _previewStarting 关闭竞争窗口：isPreviewing 要等 execCmd 返回后才置位，
      // mounted 定时器与 onShow 若几乎同时触发会各拉一个 gst-launch，pid 只留最后一个，先启动的那个永久泄漏
      if (this._pageDead || this._pageHidden) return;
      if (this.isPreviewing || this._previewStarting || !this.bridgeReady) return;
      this._previewStarting = true;
      try {
        // ★ 原生 Camera 路径：进程由 native 层 spawn+pdeathsig+waitpid 全管控，
        // 页面死亡/上下文销毁时内核直接收尸，JS 不再持有 pid。
        if (this.cam) {
          try {
            // v2.0.41：native setCrop 失败（返回 false）落回 JS 裁剪链路——
            // 没有 16:9 裁剪时传感器全幅硬挤 640x360 caps = 画面比例异常
            if (this.cam.setCrop({ device: PREVIEW_DEVICE }) === false) {
              await this.applyCropForDevice(PREVIEW_DEVICE);
            }
            const rect = this.getRenderRectObject();
            const ok = this.cam.openPreview({
              device: PREVIEW_DEVICE,
              rotation: 0,
              rect: rect,
              width: PREVIEW_WIDTH,
              height: PREVIEW_HEIGHT,
            });
            if (ok) {
              this.isPreviewing = true;
              this.previewPid = -1; // native 持有，JS 不再追踪
              if (this._pageDead || this._pageHidden) this.stopPreview(true);
              return;
            }
          } catch (e) {
            console.error('native preview failed, fallback to shell');
          }
        }

        await this.applyCropForDevice(PREVIEW_DEVICE);
        // 启动前先清扫历史遗留的预览进程，保证不会越积越多
        this.sweepGstProcesses(PREVIEW_DEVICE);

        const renderRect = this.getRenderRectangleParam();
        const rotation = this.getRotationParam();

        // 增加日志输出，方便在 /userdata/applog/gst_preview.log 查看最终生成的坐标
        const previewCaps = `video/x-raw,width=${PREVIEW_ROTATED_WIDTH},height=${PREVIEW_ROTATED_HEIGHT},pixel-aspect-ratio=1/1`;
        const cmd = `gst-launch-1.0 v4l2src device=${PREVIEW_DEVICE} ! video/x-raw,width=${PREVIEW_WIDTH},height=${PREVIEW_HEIGHT},framerate=30/1,pixel-aspect-ratio=1/1 ! ${rotation} ! videoscale ! ${previewCaps} ! kmssink plane-id=75 sync=false driver-name=rockchip force-aspect-ratio=true ${renderRect} > /userdata/applog/gst_preview.log 2>&1 & echo $!`;

        try {
          const result = await this.execCmd(cmd);
          const pid = String(result).trim();
          if (pid && !isNaN(parseInt(pid))) {
            this.previewPid = pid;
            this.isPreviewing = true;
            // 看门狗接管：页面 JS 死了也会收尸
            try { this.shell.exec('printf %s ' + parseInt(pid, 10) + ' > ' + CAM_PREV_PID_FILE); } catch (e0) {}
            this.startCamHeartbeat();
            this.spawnCamWatchdog(pid, 'prev');
            // 启动期间页面已退出/隐藏：立即把刚拉起的进程杀掉
            if (this._pageDead || this._pageHidden) this.stopPreview(true);
          }
        } catch (e) {
          this.showError('预览启动失败');
        }
      } finally {
        this._previewStarting = false;
      }
    },

    // 把 getRenderRectangleParam 的字符串参数拆回结构化对象，供 native openPreview 用
    getRenderRectObject() {
      const s = this.getRenderRectangleParam(); // 'render-rectangle="<x,y,w,h>"'
      const m = s.match(/<(\d+),(\d+),(\d+),(\d+)>/);
      if (!m) return { x: 0, y: 0, w: 266, h: 472 };
      return { x: +m[1], y: +m[2], w: +m[3], h: +m[4] };
    },

    getRecordFileName() {
      const { date, time, ms } = this.getTimestampParts();
      return `VID_${date}_${time}_${ms}_1_${this.deviceId}.avi`;
    },

    formatRecordDuration(ms) {
      const totalSec = Math.max(Math.floor((Number(ms) || 0) / 1000), 0);
      const hours = Math.floor(totalSec / 3600);
      const minutes = Math.floor((totalSec % 3600) / 60);
      const seconds = totalSec % 60;
      if (hours > 0) {
        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
      }
      return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    },

    updateRecordElapsed() {
      if (!this.recordStartedAt) {
        this.recordElapsedMs = 0;
        return;
      }
      this.recordElapsedMs = Math.max(Date.now() - this.recordStartedAt, 0);
    },

    startRecordTimer() {
      this.clearRecordTimer();
      this.recordStartedAt = Date.now();
      this.updateRecordElapsed();
      this.recordTimer = setInterval(() => {
        this.updateRecordElapsed();
      }, 500);
    },

    clearRecordTimer() {
      if (this.recordTimer) {
        clearInterval(this.recordTimer);
        this.recordTimer = null;
      }
      this.recordStartedAt = 0;
      this.recordElapsedMs = 0;
    },

    async toggleRecording() {
      if (this.isRecording) await this.stopRecording();
      else await this.startRecording();
    },

    async startRecording() {
      if (this.isRecording || this.isCapturing) return;
      try {
        await this.ensureDirectory(STORAGE_PATH_VIDEO);
        if (!(await this.checkStorage(MIN_VIDEO_SPACE_MB, STORAGE_PATH_VIDEO))) {
          this.showError('录像存储空间不足');
          return;
        }
        await this.loadDeviceId();

        const outputPath = `${STORAGE_PATH_VIDEO}/${this.getRecordFileName()}`;

        // ★ 原生 Camera 路径
        if (this.cam) {
          try {
            if (this.cam.setCrop({ device: CAMERA_DEVICE }) === false) {
              await this.applyCropForDevice(CAMERA_DEVICE);
            }
            const ok = this.cam.startRecord({
              device: CAMERA_DEVICE,
              file: outputPath,
              width: RECORD_WIDTH,
              height: RECORD_HEIGHT,
              fps: RECORD_FPS,
            });
            if (ok) {
              this.recordPid = -1; // native 持有
              this.recordPath = outputPath;
              this.isRecording = true;
              this.startRecordTimer();
              this.showInfo('开始录像');
              return;
            }
          } catch (e) {
            console.error('native record failed, fallback to shell');
          }
        }

        await this.applyCropForDevice(CAMERA_DEVICE);

        const captureCaps = `video/x-raw,format=NV12,width=${RECORD_WIDTH},height=${RECORD_HEIGHT},framerate=${RECORD_FPS}/1,pixel-aspect-ratio=1/1`;
        const cmd = `gst-launch-1.0 -e v4l2src device=${CAMERA_DEVICE} ! ${captureCaps} ! jpegenc ! avimux ! filesink location="${outputPath}" > /userdata/applog/gst_record.log 2>&1 & echo $!`;

        const result = await this.execCmd(cmd);
        const pid = String(result).trim();
        if (!pid || isNaN(parseInt(pid))) throw new Error('record-pid-invalid');

        this.recordPid = pid;
        this.recordPath = outputPath;
        this.isRecording = true;
        // 录像进程同样上看门狗（INT 优先保 avimux 头，页面死亡才触发）
        try { this.shell.exec('printf %s ' + parseInt(pid, 10) + ' > ' + CAM_REC_PID_FILE); } catch (e0) {}
        this.startCamHeartbeat();
        this.spawnCamWatchdog(pid, 'rec');
        this.startRecordTimer();
        this.showInfo('开始录像');
      } catch (e) {
        this.recordPid = null;
        this.recordPath = '';
        this.isRecording = false;
        this.clearRecordTimer();
        this.showError('录像启动失败');
      }
    },

    async stopRecording() {
      if (!this.recordPid) return;
      const pid = this.recordPid;
      const outputPath = this.recordPath;
      this.recordPid = null;
      this.recordPath = '';
      this.isRecording = false;
      this.clearRecordTimer();

      // ★ 原生 Camera 路径
      if (this.cam && pid === -1) {
        try {
          const res = this.cam.stopRecord();
          if (res && res.ok && res.path) {
            this.showInfo('录像已保存');
            return;
          }
        } catch (e) {
          console.error('native stopRecord failed');
        }
        // pid=-1 绝不能落进下面的 shell kill 分支（kill -INT -1 会按进程组滥杀）
        this.showError('录像停止失败');
        return;
      }

      try { this.shell.exec('rm -f ' + CAM_REC_PID_FILE); } catch (e0) {}
      if (!this.isPreviewing) this.stopCamHeartbeat();
      try {
        await this.execCmd(`sh -c 'kill -INT ${pid} 2>/dev/null || true; for i in 1 2 3 4 5; do kill -0 ${pid} 2>/dev/null || exit 0; sleep 1; done; kill -TERM ${pid} 2>/dev/null || true; for i in 1 2 3; do kill -0 ${pid} 2>/dev/null || exit 0; sleep 1; done; kill -9 ${pid} 2>/dev/null || true'`);
        if (outputPath) await this.execCmd(`ls -l "${outputPath}"`);
        this.showInfo('录像已保存');
      } catch (e) {
        this.showError('录像停止失败');
      }
    },

    async takePhoto() {
      if (this.isCapturing || this.isRecording) return;
      this.isCapturing = true;
      this.isAnimating = true;
      this.showFlash = true;

      setTimeout(() => { this.isAnimating = false; }, 200);
      setTimeout(() => { this.showFlash = false; }, 100);

      try {
        await this.ensureDirectory(STORAGE_PATH_UP);
        if (!(await this.checkStorage())) return;
        await this.loadDeviceId();
        const { date, time, ms } = this.getTimestampParts();
        const fileName = `IMG_${date}_${time}_${ms}_1_${this.deviceId}.JPG`;
        const outputPath = `${STORAGE_PATH_UP}/${fileName}`;

        // ★ 原生 Camera 路径（同步阻塞，~秒级）
        if (this.cam) {
          try {
            if (this.cam.setCrop({ device: CAMERA_DEVICE }) === false) {
              await this.applyCropForDevice(CAMERA_DEVICE);
            }
            const ok = this.cam.capture({
              device: CAMERA_DEVICE,
              file: outputPath,
              width: CAPTURE_WIDTH,
              height: CAPTURE_HEIGHT,
              rotation: this.captureRotationIndex,
            });
            if (ok) {
              this.afterCapture(outputPath);
              return;
            }
          } catch (e) {
            console.error('native capture failed, fallback to shell');
          }
        }

        await this.applyCropForDevice(CAMERA_DEVICE);

        // 1. 拍照采集原始 1920x1080 UYVY 横向裸流 (保持不变)
        const cmdCapture = `v4l2-ctl -d ${CAMERA_DEVICE} --silent --set-fmt-video=width=${CAPTURE_WIDTH},height=${CAPTURE_HEIGHT},pixelformat=UYVY --stream-skip=1 --stream-mmap=1 --stream-poll --stream-count=1 --stream-to=/tmp/gc.yuv`;

        await this.execCmd(cmdCapture);

        const cmdConvert = `ffmpeg -y -f rawvideo -video_size ${CAPTURE_WIDTH}x${CAPTURE_HEIGHT} -pixel_format uyvy422 -i /tmp/gc.yuv -vf "${this.getCaptureRotationFilter()}" -frames:v 1 -q:v 2 "${outputPath}"`;

        await this.execCmd(cmdConvert);
        this.afterCapture(outputPath);
      } catch (e) {
        this.showError('拍照失败');
      } finally {
        this.isCapturing = false;
      }
    },

    // assis 拍照链路（v2.0.51）：带 camReq 打开时拍完即回传路径并收页，
    // 由调用方（apps_assis）接 框选/旋转 → 上传；不带 camReq 保持原「照片已保存」。
    afterCapture(outputPath) {
      const req = this.getLoadOption('camReq', '');
      if (req) {
        try {
          if (typeof $falcon !== 'undefined' && $falcon.trigger) {
            $falcon.trigger('tools_camera', { path: outputPath, camReq: String(req) });
          }
        } catch (e0) {}
        try {
          if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
        } catch (e1) {}
        return;
      }
      this.showInfo(`照片已保存`);
    },

    getLoadOption(key, fallbackValue) {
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

    // --- 以下辅助方法保持不变 ---
    async execCmd(cmd) {
      if (!this.bridgeReady || !this.shell || !this.shell.exec) throw new Error('Shell not ready');
      const res = this.shell.exec(cmd);
      return this.normalizeOutput(res && typeof res.then === 'function' ? await res : res);
    },
    normalizeOutput(res) {
      if (res == null) return '';
      if (typeof res === 'object' && typeof res.output === 'string') return res.output;
      return String(res);
    },
    async stopPreview(sweep) {
      const pid = this.previewPid;
      this.previewPid = null;
      this.isPreviewing = false;

      // ★ 原生 Camera 路径：native 侧按 pid 杀，不再依赖 JS 清扫
      if (this.cam && pid === -1) {
        try { this.cam.closePreview(); } catch (e) {}
        if (!this.isRecording) this.stopCamHeartbeat();
        return;
      }

      if (!this.shell || !this.shell.exec) return;
      try { this.shell.exec('rm -f ' + CAM_PREV_PID_FILE); } catch (e0) {}
      if (!this.isRecording) this.stopCamHeartbeat();
      try {
        if (pid) await this.execCmd(`kill -9 ${pid} 2>/dev/null; echo ok`);
        // 退出路径按模式再扫一遍，pid 丢失/重复启动残留的进程一并清掉
        if (sweep) this.sweepGstProcesses(PREVIEW_DEVICE);
      } catch (e) {}
    },

    // 所有退出路径（beforeDestroy/onHide/onUnload）的统一清理入口
    cleanupCameraProcesses() {
      this.clearRecordTimer();
      // v2.0.45：native 收尾先行且瞬时——releaseAll 清 guard + 后台线程停进程
      // （旧版 stopRecording/stopPreview 的 native 分支在 JS 线程同步跑三级停
      // = 退出相机卡 3 秒的根因）。guard 已清后不再走包装的 native 分支
      // （只会拿 {ok:false} 报「录像停止失败」假错），就地复位 JS 状态。
      let nativeReleased = false;
      if (this.cam && this.cam.releaseAll) {
        try { this.cam.releaseAll(); nativeReleased = true; } catch (e) {}
      }
      if (nativeReleased) {
        const wasRecording = !!this.recordPid;
        this.recordPid = null;
        this.recordPath = '';
        this.isRecording = false;
        this.previewPid = null;
        this.isPreviewing = false;
        if (wasRecording) this.showInfo('录像已保存');
      } else {
        this.stopRecording().catch(() => {});
        this.stopPreview(true).catch(() => {});
      }
      // 兜底：异步链万一被上下文销毁截断，心跳一停看门狗 3-11s 内收尸
      this.stopCamHeartbeat();
      // v2.0.44：我们的 gst 会话结束后官方扫词守护 CaptureFrame 虽存活但取流
      // 会话已挂死（真机实锤：退出相机后扫词全废，kill 它 guardian 秒重拉即复活）。
      // native releaseAll 的后台线程在进程死透（sensor 释放）后自动踢；
      // 旧 .so 无 releaseAll 时落回 shell 踢。
      if (!nativeReleased) this.kickScanDaemonShell().catch(() => {});
    },
    // v2.0.44 兜底：无 native releaseAll（旧 .so）时用 shell 踢官方扫词守护。
    // 前缀锚定匹配免疫自匹配；sleep 1 等 shell 旧链路的 kill -9 生效后再踢。
    async kickScanDaemonShell() {
      if (!this.shell || !this.shell.exec) return;
      await this.execCmd('sleep 1; for p in /proc/[0-9]*; do pid=${p#/proc/}; c=$(tr "\\0" " " < $p/cmdline 2>/dev/null); case "$c" in "/usr/bin/CaptureFrame"*) kill $pid;; esac; done; echo kick-done');
    },
    async checkStorage(minSpaceMb = MIN_SPACE_MB, targetPath = STORAGE_PATH_UP) {
      try {
        const res = await this.execCmd(`df -m ${targetPath} 2>/dev/null | awk 'NR==2 {print $4}' || df -m /userdisk | awk 'NR==2 {print $4}'`);
        return parseInt(res) >= minSpaceMb;
      } catch (e) { return false; }
    },
    async ensureDirectory(dir) { await this.execCmd(`mkdir -p "${dir}"`); },
    getTimestampParts() {
      const n = new Date();
      const date = `${n.getFullYear()}${String(n.getMonth() + 1).padStart(2, '0')}${String(n.getDate()).padStart(2, '0')}`;
      const time = `${String(n.getHours()).padStart(2, '0')}${String(n.getMinutes()).padStart(2, '0')}${String(n.getSeconds()).padStart(2, '0')}`;
      const ms = String(n.getMilliseconds()).padStart(3, '0');
      return { date, time, ms };
    },
    getCaptureRotationFilter() {
      return CAPTURE_ROTATION_FILTERS[this.captureRotationIndex] || CAPTURE_ROTATION_FILTERS[0];
    },
    getCaptureRotationLabel() {
      return CAPTURE_ROTATION_LABELS[this.captureRotationIndex] || CAPTURE_ROTATION_LABELS[0];
    },
    cycleCaptureRotation() {
      if (this.isCapturing || this.isRecording) return;
      this.captureRotationIndex = (this.captureRotationIndex + 1) % CAPTURE_ROTATION_FILTERS.length;
      this.showInfo(`成片方向: ${this.getCaptureRotationLabel()}`);
    },
    sanitizeDeviceId(raw) {
      return String(raw || '')
        .trim()
        .replace(/[^0-9A-Za-z]/g, '')
        .toUpperCase();
    },
    async loadDeviceId() {
      if (this.deviceIdLoaded) return;
      this.deviceIdLoaded = true;
      if (!this.bridgeReady) return;
      const cmds = [
        'cat /proc/device-tree/serial-number 2>/dev/null',
        "cat /proc/cpuinfo 2>/dev/null | awk -F': ' '/Serial/ {print $2; exit}'",
        'cat /etc/machine-id 2>/dev/null',
      ];
      for (let i = 0; i < cmds.length; i++) {
        try {
          const out = await this.execCmd(cmds[i]);
          const id = this.sanitizeDeviceId(out);
          if (id) {
            this.deviceId = id;
            return;
          }
        } catch (e) {}
      }
    },
    toast(m) { if (this.modal) this.modal.toast({ message: m, duration: 1.5 }); },
    showInfo(m) { this.toast(m); },
    showError(m) { this.toast('错误: ' + m); },
    onShow() {
      this._pageHidden = false;
      this.markCamFg(1);
      this.startDualkeyPoll();
      if (!this.isPreviewing) this.startPreview();
    },
    onHide() {
      this._pageHidden = true;
      this.stopDualkeyPoll();
      if (this._mountedTimer) { clearTimeout(this._mountedTimer); this._mountedTimer = null; }
      this.cleanupCameraProcesses();
    },
    // 页面卸载：框架不保证 beforeDestroy 一定触发，onUnload 是 BasePage 显式派发的卸载钩子
    onUnload() {
      this._pageDead = true;
      this.stopDualkeyPoll();
      if (this._mountedTimer) { clearTimeout(this._mountedTimer); this._mountedTimer = null; }
      this.cleanupCameraProcesses();
    }
  }
};
</script>

<style scoped>
.camera-container {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: black;
}

.camera-hole {
  position: absolute;
  left: 0;
  top: 0;
  width: 100%;
  height: 100%;
  background-color: transparent; 
}

.flash-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-color: black;
  z-index: 5;
  opacity: 0.8;
}

.controls-area {
  position: absolute;
  top: 0;
  right: 0;
  width: 100px;
  height: 100%;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  background-color: rgba(4, 8, 20, 0.3);
  z-index: 10;
}

.btn-shutter-wrapper {
  width: 70px;
  height: 70px;
  margin-top: 18px;
  justify-content: center;
  align-items: center;
}

.btn-rotate-wrapper {
  width: 70px;
  height: 36px;
  margin-top: 12px;
  justify-content: center;
  align-items: center;
  border-width: 1px;
  border-style: solid;
  border-color: rgba(255, 255, 255, 0.7);
  border-radius: 18px;
  background-color: rgba(255, 255, 255, 0.08);
}

.btn-rotate-label {
  color: #F7FAFF;
  font-size: 14px;
  text-align: center;
}

.btn-rotate-label-disabled {
  color: #999999;
}

.btn-record-wrapper {
  width: 70px;
  justify-content: center;
  align-items: center;
}

.btn-record-outer {
  width: 54px;
  height: 54px;
  border-radius: 27px;
  border-width: 3px;
  border-style: solid;
  border-color: #ff4d4f;
  justify-content: center;
  align-items: center;
  background-color: rgba(255, 77, 79, 0.1);
}

.btn-record-inner {
  width: 34px;
  height: 34px;
  border-radius: 18px;
  background-color: #ff4d4f;
}

.btn-recording {
  border-color: #F7FAFF;
  background-color: rgba(255, 77, 79, 0.25);
}

.btn-record-stop {
  width: 20px;
  height: 20px;
  border-radius: 8px;
}

.record-label {
  margin-top: 8px;
  color: #F7FAFF;
  font-size: 12px;
  text-align: center;
}

.record-time {
  margin-top: 4px;
  color: #ffb3b4;
  font-size: 11px;
  text-align: center;
}

.btn-shutter-outer {
  width: 70px;
  height: 70px;
  border-radius: 35px;
  border-width: 3px;
  border-style: solid;
  border-color: white;
  justify-content: center;
  align-items: center;
  background-color: transparent;
  transition-property: transform;
  transition-duration: 200ms;
  transition-timing-function: ease-out;
}

.btn-shutter-active {
  transform: scale(0.85);
}

.btn-shutter-inner {
  width: 50px;
  height: 50px;
  border-radius: 25px;
  background-color: white;
}

.btn-shutter-outer-disabled {
  border-color: #666666;
}

.btn-shutter-inner-disabled {
  background-color: #666666;
}

.btn-rotate-wrapper.btn-disabled {
  border-color: rgba(102, 102, 102, 0.8);
  background-color: rgba(102, 102, 102, 0.15);
}

.btn-record-outer-disabled {
  border-color: #666666;
  background-color: rgba(102, 102, 102, 0.15);
}

.btn-record-inner-disabled,
.btn-record-stop-disabled {
  background-color: #666666;
}

/* ===== Ztai 拍照 v2 ===== */
.camera-brand {
  position: absolute;
  top: 8px;
  left: 14px;
  height: 24px;
  flex-direction: row;
  align-items: center;
  padding-left: 10px;
  padding-right: 12px;
  border-radius: 12px;
  background-color: rgba(7, 11, 20, 0.58);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.24);
  z-index: 12;
}
.camera-brand-dot {
  width: 6px;
  height: 6px;
  border-radius: 3px;
  background-color: #2BD4B0;
  margin-right: 7px;
}
.camera-brand-txt { color: #CFF7EA; font-size: 11px; font-weight: bold; letter-spacing: 1px; }
.controls-area {
  background-color: rgba(7, 11, 20, 0.42);
  border-left-width: 1px;
  border-left-color: rgba(157, 242, 218, 0.10);
}
.btn-rotate-wrapper {
  width: 68px;
  height: 32px;
  border-radius: 16px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.32);
  background-color: rgba(18, 26, 46, 0.72);
}
.btn-rotate-label { color: #9DF2DA; font-size: 12px; font-weight: bold; letter-spacing: 1px; }
.btn-rotate-label-disabled { color: #5E6E8C; }
.btn-shutter-outer {
  border-color: #2BD4B0;
  background-color: rgba(43, 212, 176, 0.10);
}
.btn-shutter-inner {
  background-color: #2BD4B0;
}
.btn-shutter-outer-disabled { border-color: rgba(140, 154, 180, 0.35); }
.btn-shutter-inner-disabled { background-color: rgba(140, 154, 180, 0.35); }
.btn-record-outer {
  border-color: #FF6B61;
  background-color: rgba(255, 107, 97, 0.10);
}
.btn-record-inner { background-color: #FF6B61; }
.btn-recording {
  border-color: #9DF2DA;
  background-color: rgba(255, 107, 97, 0.22);
}
.record-label { color: #E6EEFC; font-size: 11px; letter-spacing: 1px; }
.record-time { color: #FFB0AA; }
.btn-record-outer-disabled {
  border-color: rgba(140, 154, 180, 0.35);
  background-color: rgba(140, 154, 180, 0.10);
}
.btn-record-inner-disabled,
.btn-record-stop-disabled { background-color: rgba(140, 154, 180, 0.35); }
.btn-rotate-wrapper.btn-disabled {
  border-color: rgba(140, 154, 180, 0.28);
  background-color: rgba(18, 26, 46, 0.45);
}
</style>
