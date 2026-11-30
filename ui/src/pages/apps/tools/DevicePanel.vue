<template>
  <div :class="['page-wrapper', 'anim-base', active ? 'anim-active' : '']">
    <div class="dev-panel">
      <!-- 头部状态栏 -->
      <div class="dev-header">
        <text class="dev-title">设备信息</text>
        <div class="btn-icon" @click="refreshDeviceInfo">
          <text class="btn-text">{{ refreshing ? '刷新中...' : '刷新' }}</text>
        </div>
      </div>

      <scroller class="dev-list" scroll-direction="vertical" show-scrollbar="false">
        <!-- 加载中 -->
        <div v-if="loading" class="empty-state">
          <text class="empty-text">正在加载设备信息... {{ loadingStep }}</text>
        </div>

        <!-- 加载失败 -->
        <div v-else-if="error" class="info-card">
          <div class="info-row">
            <div class="info-body">
              <text class="row-title" style="color: #FF6B6B;">错误</text>
              <text class="row-desc">{{ error }}</text>
            </div>
          </div>
        </div>

        <!-- 信息主体 -->
        <div v-else>
          <text class="section-title">基本信息</text>
          <div class="info-card">
            <div class="info-row">
              <div class="info-body">
                <text class="row-title">设备ID</text>
              </div>
              <text class="row-status">{{ deviceId || '未知' }}</text>
            </div>
            <div class="row-divider"></div>
            <div class="info-row">
              <div class="info-body">
                <text class="row-title">IP 地址</text>
              </div>
              <text class="row-status">{{ ipAddress || '未知' }}</text>
            </div>
            <div class="row-divider"></div>
            <div class="info-row">
              <div class="info-body">
                <text class="row-title">槽位信息</text>
              </div>
              <text class="row-status">{{ slotInfo || '未知' }}</text>
            </div>
          </div>

          <text class="section-title">系统信息</text>
          <div class="info-card">
            <div class="info-row">
              <div class="info-body">
                <text class="row-title">设备型号</text>
              </div>
              <text class="row-status">{{ systemInfo.model || '未知' }}</text>
            </div>
            <div class="row-divider"></div>
            <div class="info-row">
              <div class="info-body">
                <text class="row-title">内核版本</text>
              </div>
              <text class="row-status">{{ systemInfo.kernel || '未知' }}</text>
            </div>
            <div class="row-divider"></div>
            <div class="info-row">
              <div class="info-body">
                <text class="row-title">系统版本</text>
              </div>
              <text class="row-status">{{ systemInfo.version || '未知' }}</text>
            </div>
          </div>

          <text class="section-title">电池与电源</text>
          <div class="info-card">
            <div class="info-row">
              <div class="info-body">
                <text class="row-title">当前电量</text>
              </div>
              <text class="row-status">{{ batteryPercent }} {{ batteryStatus || '' }}</text>
            </div>
          </div>

          <text class="section-title">根文件系统</text>
          <div class="info-card">
            <div class="info-row">
              <div class="info-body">
                <text class="row-title">挂载类型</text>
              </div>
              <text class="row-status">{{ rootFilesystem.type || '未知' }} {{ rootFilesystem.readWrite || '' }}</text>
            </div>
            <div class="row-divider"></div>
            <div class="info-row">
              <div class="info-body">
                <text class="row-title">挂载选项</text>
                <text class="row-desc">{{ rootFilesystem.mountOptions || '未知' }}</text>
              </div>
            </div>
          </div>

          <text class="section-title">资源利用率</text>
          <div class="info-card res-card">
            <!-- 存储 -->
            <div class="res-group">
              <div class="res-head">
                <text class="res-head-title">存储</text>
                <text class="row-status">{{ storageLine }}</text>
              </div>
              <div class="res-track">
                <div class="res-bar" :style="{ width: safePercent(storageInfo.percent) + '%', backgroundColor: '#A8C7FA' }"></div>
              </div>
              <text class="row-desc res-sub">{{ storageSubLine }}</text>
            </div>
            <div class="row-divider"></div>

            <!-- 内存 -->
            <div class="res-group">
              <div class="res-head">
                <text class="res-head-title">运行内存</text>
                <text class="row-status">{{ memoryLine }}</text>
              </div>
              <div class="res-track">
                <div class="res-bar" :style="{ width: safePercent(memoryInfo.mem.percent) + '%', backgroundColor: '#FFB74D' }"></div>
              </div>
              <text class="row-desc res-sub">{{ memorySubLine }}</text>
            </div>
            <div class="row-divider"></div>

            <!-- Swap -->
            <div class="res-group">
              <div class="res-head">
                <text class="res-head-title">交换空间 (Swap)</text>
                <text class="row-status">{{ swapLine }}</text>
              </div>
              <div class="res-track">
                <div class="res-bar" :style="{ width: safePercent(memoryInfo.swap.percent) + '%', backgroundColor: '#FF6B6B' }"></div>
              </div>
              <text class="row-desc res-sub">{{ swapSubLine }}</text>
            </div>
          </div>
        </div>
      </scroller>
    </div>
  </div>
</template>

<script>
// 将同步 C++ 调用推入下一 tick 执行，避免阻塞 UI 渲染
function tick(fn) {
  return new Promise(function (resolve) {
    setTimeout(function () {
      resolve(fn());
    }, 0);
  });
}

export default {
  name: 'DevicePanel',
  props: {
    active: {
      type: Boolean,
      default: false
    }
  },
  data() {
    return {
      shell: null,
      loading: true,
      loadingStep: '',
      refreshing: false,
      error: '',
      deviceId: '',
      ipAddress: '',
      slotInfo: '',
      systemInfo: { model: '', kernel: '', version: '' },
      storageInfo: { total: '未知', used: '未知', free: '未知', percent: 0, rootTotal: '未知', rootUsed: '未知', rootFree: '未知', mountCount: 0 },
      memoryInfo: { mem: { total: '未知', used: '未知', free: '未知', available: '未知', percent: 0 }, swap: { total: '未知', used: '未知', free: '未知', percent: 0 } },
      batteryLevel: -1,
      batteryStatus: '',
      rootFilesystem: { type: '', mountOptions: '', readWrite: '' }
    };
  },
  computed: {
    batteryPercent() {
      if (typeof this.batteryLevel !== 'number') return '未知';
      if (this.batteryLevel < 0) return '未知';
      return String(Math.min(100, Math.max(0, Math.round(this.batteryLevel)))) + '%';
    },
    storageLine() {
      const p = this.safePercent(this.storageInfo.percent);
      return (this.storageInfo.used || '未知') + ' / ' + (this.storageInfo.total || '未知') + ' (' + p + '%)';
    },
    storageSubLine() {
      const n = this.storageInfo.mountCount ? String(this.storageInfo.mountCount) : '0';
      return '挂载点: ' + n + '，根目录剩余: ' + (this.storageInfo.rootFree || '未知');
    },
    memoryLine() {
      const p = this.safePercent(this.memoryInfo.mem.percent);
      return (this.memoryInfo.mem.used || '未知') + ' / ' + (this.memoryInfo.mem.total || '未知') + ' (' + p + '%)';
    },
    memorySubLine() {
      const a = this.memoryInfo.mem.available || this.memoryInfo.mem.free;
      return '可用: ' + (a || '未知');
    },
    swapLine() {
      const p = this.safePercent(this.memoryInfo.swap.percent);
      return (this.memoryInfo.swap.used || '未知') + ' / ' + (this.memoryInfo.swap.total || '未知') + ' (' + p + '%)';
    },
    swapSubLine() {
      return '空闲: ' + (this.memoryInfo.swap.free || '未知');
    }
  },
  watch: {
    active: function (val) {
      if (val) {
        this.ensureShell();
        var self = this;
        // 延迟加载，让出 CPU 给切换动画
        setTimeout(function () {
          self.refreshDeviceInfo();
        }, 500);
      }
    }
  },
  created: function () {
    this.ensureShell();
  },
  methods: {
    ensureShell: function () {
      if (this.shell) return;
      var M = null;
      try { M = require('bridge'); } catch (e) { }
      if (!M && typeof bridge !== 'undefined') M = bridge;
      if (M) {
        this.shell = M.Shell || (M.default && M.default.Shell);
      }
    },

    safePercent(p) {
      const n = typeof p === 'number' ? p : parseFloat(String(p));
      if (isNaN(n)) return 0;
      if (n < 0) return 0;
      if (n > 100) return 100;
      return Math.round(n);
    },

    getShellOutput(res) {
      if (res === undefined || res === null) return '';
      if (typeof res === 'string') return res;
      if (typeof res === 'object') {
        if (typeof res.output === 'string') return res.output;
        if (typeof res.text === 'string') return res.text;
        if (typeof res.body === 'string') return res.body;
      }
      return String(res);
    },

    execSafe(cmd) {
      if (!this.shell || typeof this.shell.exec !== 'function') return '';
      try {
        const res = this.shell.exec(cmd);
        return this.getShellOutput(res).trim();
      } catch (e) {
        return '';
      }
    },

    async refreshDeviceInfo() {
      if (this.refreshing) return;
      this.refreshing = true;
      this.loading = true;
      this.error = '';
      try {
        await this.loadDeviceInfo();
      } catch (e) {
        this.error = String(e && e.message ? e.message : e);
      } finally {
        this.loading = false;
        this.refreshing = false;
      }
    },

    parseRootFilesystem(mountLine) {
      const trimmed = String(mountLine || '').trim();
      if (!trimmed) return { type: '未知', mountOptions: '未知', readWrite: '未知' };
      const parts = trimmed.split(/\s+/).filter(Boolean);
      const type = parts[0] || '未知';
      const mountOptions = parts[1] || '未知';
      let readWrite = '未知';
      if (mountOptions.indexOf('rw') >= 0) readWrite = '读写 (rw)';
      else if (mountOptions.indexOf('ro') >= 0) readWrite = '只读 (ro)';
      return { type, mountOptions, readWrite };
    },

    async loadDeviceInfo() {
      if (!this.shell || typeof this.shell.exec !== 'function') throw new Error('Shell.exec 不可用');

      this.loadingStep = '(1/7) 获取设备标识';
      const deviceIdOut = await tick(() => this.execSafe('sh -c "cat /etc/machine-id 2>/dev/null || cat /proc/sys/kernel/random/uuid 2>/dev/null"'));
      this.deviceId = deviceIdOut ? String(deviceIdOut).trim().substring(0, 32) : '';

      this.loadingStep = '(2/7) 获取网络地址';
      const ipOut = await tick(() => this.execSafe('sh -c "ip addr show wlan0 2>/dev/null | awk \'/inet / {print $2}\' | head -n 1 | cut -d/ -f1"'));
      this.ipAddress = ipOut || await tick(() => this.execSafe('sh -c "ip -4 addr show 2>/dev/null | awk \'/inet / {print $2}\' | head -n 1 | cut -d/ -f1"'));

      const slotOut = await tick(() => this.execSafe('sh -c "cat /proc/cmdline 2>/dev/null | sed -n \\"s/.*slot_suffix=\\\\(\\\\S*\\\\).*/\\\\1/p\\""'));
      this.slotInfo = slotOut || '';

      this.loadingStep = '(3/7) 获取系统版本';
      const modelOut = await tick(() => this.execSafe('uname -m'));
      const kernelOut = await tick(() => this.execSafe('uname -r'));
      const versionOut = await tick(() => this.execSafe('uname -s'));
      this.systemInfo = { model: modelOut || '', kernel: kernelOut || '', version: versionOut || '' };

      this.loadingStep = '(4/7) 获取根文件系统';
      const rootFsOut = await tick(() => this.execSafe('sh -c "mount 2>/dev/null | awk \'$3==\\"/\\" {print $5, $6; exit}\'"'));
      this.rootFilesystem = this.parseRootFilesystem(rootFsOut);

      this.loadingStep = '(5/7) 获取存储状态';
      try {
        if (this.shell.getStorageInfo) {
          const st = await tick(this.shell.getStorageInfo.bind(this.shell));
          if (st && typeof st === 'object') this.storageInfo = st;
        }
      } catch (e) {}

      this.loadingStep = '(6/7) 获取内存状态';
      try {
        if (this.shell.getMemoryInfo) {
          const mem = await tick(this.shell.getMemoryInfo.bind(this.shell));
          if (mem && typeof mem === 'object') {
            // 注意：C++ 返回的是 {total, used, free, percent}
            this.memoryInfo.mem = Object.assign({}, this.memoryInfo.mem, mem);
          }
        }
      } catch (e) {}

      this.loadingStep = '(7/7) 获取电池信息';
      let level = -1;
      let status = '';
      try {
        if (typeof this.shell.getBatteryInfoAsync === 'function') {
          // 为防止 getBatteryInfoAsync 挂起，增加 3s 超时逻辑
          const batteryPromise = this.shell.getBatteryInfoAsync();
          const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve({ level: -1, status: '超时' }), 3000));
          const r = await Promise.race([batteryPromise, timeoutPromise]);
          if (r && typeof r === 'object') {
            if (typeof r.level === 'number') level = r.level;
            if (typeof r.status === 'string') status = r.status;
          }
        }
      } catch (e) {}
      this.batteryLevel = level;
      this.batteryStatus = status;

      this.loadingStep = '';
    }
  }
};
</script>

<style scoped>
.page-wrapper {
  width: 100%;
  height: 100%;
}
.dev-panel {
  width: 100%;
  height: 100%;
  padding: 40px 20px 20px 20px;
  flex-direction: column;
  background-color: #131314; /* Android 14 Dark Surface */
}

/* 动画 */
.anim-base {
  opacity: 0;
  transition-property: opacity, transform;
  transition-duration: 400ms;
  transition-timing-function: cubic-bezier(0.2, 0.8, 0.2, 1);
  transform: translateY(20px);
}
.anim-active {
  opacity: 1;
  transform: translateY(0);
}

.dev-header {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.dev-title {
  color: #E6EEFC; /* Android 14 On-Surface */
  font-size: 24px;
  font-weight: bold; letter-spacing: 1px;}

.btn-icon {
  background-color: #44474E; /* Surface Variant */
  padding: 6px 16px;
  border-radius: 20px;
}

.btn-text {
  color: #C4C6D0;
  font-size: 14px;
}

.section-title {
  color: #A8C7FA;
  font-size: 14px;
  font-weight: bold;
  margin-top: 10px;
  margin-bottom: 10px;
  padding-left: 8px; letter-spacing: 1px;}

.dev-list {
  flex: 1;
  width: 100%;
}

.info-card {
  background-color: #1E1E20; /* Surface Container */
  border-radius: 18px;
  margin-bottom: 8px;
  overflow: hidden;
}

.info-row {
  flex-direction: row;
  align-items: center;
  padding: 14px 16px;
}

.info-row:active {
  background-color: #2E2E30;
}

.info-body {
  flex-direction: column;
  flex: 1;
}

.row-title {
  color: #E6EEFC;
  font-size: 16px;
  font-weight: 500;
  margin-bottom: 4px; letter-spacing: 1px;}

.row-desc {
  color: #8E9099; /* On Surface Variant */
  font-size: 12px;
}

.row-status {
  font-size: 13px;
  color: #8E9099;
  max-width: 420px;
}

.row-divider {
  height: 1px;
  background-color: #2E2E30;
}

/* 资源利用率卡片 */
.res-card {
  padding-top: 6px;
  padding-bottom: 6px;
}

.res-group {
  padding: 12px 16px;
}

.res-head {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.res-head-title {
  color: #E6EEFC;
  font-size: 16px;
  font-weight: 500; letter-spacing: 1px;}

.res-track {
  width: 100%;
  height: 8px;
  background-color: #2E2E30;
  border-radius: 8px;
  overflow: hidden;
}

.res-bar {
  height: 8px;
  border-radius: 8px;
}

.res-sub {
  margin-top: 6px;
}

.empty-state {
  align-items: center;
  justify-content: center;
  padding: 40px 0;
}

.empty-text {
  color: #8E9099;
  font-size: 16px;
}
/* ===== Ztai DevicePanel v2 ===== */
.page-wrapper {
  width: 100%;
  height: 100%;
  position: relative;
  flex-direction: column;
  background-color: #0A1222;
}
.dev-panel {
  width: 100%;
  height: 100%;
  padding: 40px 20px 16px 20px;
  flex-direction: column;
  background-color: #0A1222;
}
.dev-header {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}
.dev-title {
  color: #E6EEFC;
  font-size: 22px;
  font-weight: bold;
  letter-spacing: 2px;
}
.btn-icon {
  background-color: #14233F;
  padding: 6px 14px;
  border-radius: 14px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.14);
}
.btn-text {
  color: #9DF2DA;
  font-size: 11px;
  font-weight: bold;
  letter-spacing: 1px;
}
.section-title {
  color: #7C9CF5;
  font-size: 11px;
  font-weight: bold;
  letter-spacing: 2px;
  margin-top: 10px;
  margin-bottom: 8px;
  padding-left: 2px;
}
.dev-list {
  flex: 1;
  width: 100%;
}
.info-card {
  background-color: #14233F;
  border-radius: 16px;
  margin-bottom: 8px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.info-row {
  flex-direction: row;
  align-items: center;
  padding: 12px 16px;
}
.info-row:active {
  background-color: #1B2745;
}
.info-body {
  flex-direction: column;
  flex: 1;
}
.row-title {
  color: #E6EEFC;
  font-size: 14px;
  font-weight: bold;
  letter-spacing: 1px;
  margin-bottom: 3px;
}
.row-desc {
  color: #5E6E8C;
  font-size: 10px;
  letter-spacing: 1px;
}
.row-status {
  font-size: 11px;
  color: #8C9AB4;
  max-width: 420px;
  letter-spacing: 1px;
}
.row-divider {
  height: 1px;
  background-color: rgba(157, 242, 218, 0.07);
}
.res-card {
  padding-top: 6px;
  padding-bottom: 6px;
}
.res-group {
  padding: 10px 16px;
}
.res-head {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 7px;
}
.res-head-title {
  color: #E6EEFC;
  font-size: 14px;
  font-weight: bold;
  letter-spacing: 1px;
}
.res-track {
  width: 100%;
  height: 7px;
  background-color: #0E1B30;
  border-radius: 7px;
  overflow: hidden;
}
.res-bar {
  height: 7px;
  border-radius: 7px;
}
.res-sub {
  margin-top: 6px;
}
.empty-state {
  align-items: center;
  justify-content: center;
  padding: 40px 0;
}
.empty-text {
  color: #5E6E8C;
  font-size: 13px;
  letter-spacing: 1px;
}
</style>
