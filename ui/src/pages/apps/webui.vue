<template>
  <scroller class="page-scroll">
    <div class="page">
      <!-- Ztai 品牌顶栏（v2） -->
      <div class="zt-topbar">
        <text class="zt-brand-inline">Ztai</text>
        <text class="zt-page-name">WebUI 安装器</text>
      </div>
      <div class="card">
        <text class="title">WebUI 安装器</text>
        <text class="status">{{ statusText }}</text>
        <div class="progress-track">
          <div class="progress-fill" :style="{ width: progress + '%' }"></div>
        </div>
        <text class="progress-text">{{ progress }}%</text>

        <div v-if="hostWarnings.length" class="warn-box">
          <text class="warn-title">环境提示</text>
          <text v-for="(item, index) in hostWarnings" :key="index" class="warn-text">{{ item }}</text>
        </div>

        <scroller class="log-box" scrollDirection="vertical">
          <text v-if="!logs.length" class="log-empty">等待任务日志…</text>
          <text v-for="(line, index) in logs" :key="index" class="log-line">{{ line }}</text>
        </scroller>

        <div class="actions">
          <div class="btn btn-primary" @click="startBootstrap(true)" @tap="startBootstrap(true)">
            <text class="btn-text btn-text-dark">{{ busy ? '处理中...' : '重试' }}</text>
          </div>
          <div class="btn btn-reinstall" @click="reinstall" @tap="reinstall">
            <text class="btn-text btn-text-accent">{{ reinstalling ? '重新安装中...' : '重新安装' }}</text>
          </div>
          <div class="btn btn-secondary" @click="openBrowser" @tap="openBrowser">
            <text class="btn-text btn-text-ghost">直接打开</text>
          </div>
          <div class="btn btn-danger" @click="forceCloseBrowser" @tap="forceCloseBrowser">
            <text class="btn-text btn-text-danger">{{ cleaning ? '清理中...' : '关闭并清理' }}</text>
          </div>
        </div>
      </div>
    </div>
  </scroller>
</template>

<script>
const BUNDLE_URL = 'https://sq.loliyc.com/a/posc/a.tar'
const ARCHIVE_PATH = '/userdisk/a.tar'
const ROOTFS_BASE = '/userdisk/chroot/rootfs'
const TARGET_DIR = `${ROOTFS_BASE}/debian-12-arm64`
const REQUIRED_ITEMS = [
  { path: `${TARGET_DIR}/opt/wpe-hostabi/lib`, kind: 'd', label: 'WPE lib 目录' },
  { path: `${TARGET_DIR}/opt/wpe-hostabi/lib/libWPEWebKit-1.1.so.0`, kind: 'f', label: 'WebKit 主库' },
  { path: `${TARGET_DIR}/opt/wpe-hostabi/libexec/wpe-webkit-1.1/WPEWebProcess`, kind: 'f', label: 'WPEWebProcess' },
  { path: `${TARGET_DIR}/opt/wpe-hostabi/libexec/wpe-webkit-1.1/WPENetworkProcess`, kind: 'f', label: 'WPENetworkProcess' },
  { path: `${TARGET_DIR}/opt/wpe-hostabi/lib/wpe-webkit-1.1/injected-bundle/libWPEInjectedBundle.so`, kind: 'f', label: 'InjectedBundle' },
  { path: `${TARGET_DIR}/opt/wpe-hostabi/etc/fonts/fonts.conf`, kind: 'f', label: 'fonts.conf' },
  { path: `${TARGET_DIR}/opt/wpe-hostabi/share/glvnd/egl_vendor.d/50_mesa_hostabi.json`, kind: 'f', label: 'EGL vendor' },
  { path: `${TARGET_DIR}/etc/ssl/certs/ca-certificates.crt`, kind: 'f', label: 'CA 证书' },
]
const HOST_OPTIONAL_ITEMS = [
  { path: '/usr/lib/gstreamer-1.0', kind: 'd', label: '宿主 GStreamer 插件目录缺失，网页音视频可能异常' },
  { path: '/usr/libexec/gstreamer-1.0/gst-plugin-scanner', kind: 'f', label: '宿主 gst-plugin-scanner 缺失，网页音视频可能异常' },
]

function nowText() {
  const date = new Date()
  const hh = `${date.getHours()}`.padStart(2, '0')
  const mm = `${date.getMinutes()}`.padStart(2, '0')
  const ss = `${date.getSeconds()}`.padStart(2, '0')
  return `${hh}:${mm}:${ss}`
}

export default {
  name: 'apps_webui',
  data() {
    return {
      bridge: null,
      Shell: null,
      Fetch: null,
      busy: false,
      cleaning: false,
      reinstalling: false,
      statusText: '准备检查浏览器运行环境...',
      progress: 0,
      logs: [],
      hostWarnings: [],
      downloadHandle: null,
      downloadPollTimer: null,
    }
  },
  mounted() {
    this.initBridge()
    this.startBootstrap(false)
  },
  beforeDestroy() {
    this.stopDownloadPoll()
  },
  methods: {
    toast(message) {
      try {
        if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.toast === 'function') {
          $falcon.toast(message)
        }
      } catch (e) {}
    },

    log(message) {
      const text = `[${nowText()}] ${message}`
      this.logs.push(text)
      if (this.logs.length > 80) {
        this.logs = this.logs.slice(this.logs.length - 80)
      }
    },

    initBridge() {
      try {
        let M = null
        try { M = require('bridge') } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge
        if (!M) return

        this.bridge = M
        this.Shell = M.Shell || (M.default && M.default.Shell) || null
        this.Fetch = M.Fetch || (M.default && M.default.Fetch) || null
      } catch (e) {
        this.log(`bridge 初始化失败: ${e}`)
      }
    },

    shellOutput(result) {
      if (result == null) return ''
      if (typeof result === 'object') {
        if (result.output != null) return String(result.output)
        if (result.message != null) return String(result.message)
      }
      return String(result)
    },

    escapeShellDoubleQuoted(value) {
      return String(value == null ? '' : value)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`')
    },

    execShell(cmd) {
      if (!this.Shell || typeof this.Shell.exec !== 'function') {
        throw new Error('Shell.exec 不可用')
      }
      return this.Shell.exec(cmd)
    },

    cleanupBrowserProcesses(reason) {
      if (!this.Shell) {
        throw new Error('bridge.Shell 不可用')
      }
      const label = reason || 'manual'
      let killed = 0

      // Use pkill — far simpler than ps|grep|awk|xargs and avoids the
      // multi-level quoting mess that made the old command never match.
      const tryKill = (cmd) => {
        try { this.execShell(cmd) } catch (e) { /* ignore */ }
      }

      // pkill (BusyBox) matches against /proc/*/comm
      tryKill('pkill -9 WPEWebProcess 2>/dev/null || true')
      tryKill('pkill -9 WPENetworkProcess 2>/dev/null || true')

      // Verify via /proc — avoids any ps output-format dependency
      try {
        const checkCmd = "sh -c 'for f in /proc/*/comm; do n=$(cat \"$f\" 2>/dev/null); case \"$n\" in WPEWebProcess|WPENetworkProcess) echo 1;; esac; done'"
        const remaining = this.shellOutput(this.execShell(checkCmd)).trim()
        if (remaining) {
          // pkill may not have worked; try killall as fallback
          tryKill('killall -9 WPEWebProcess 2>/dev/null || true')
          tryKill('killall -9 WPENetworkProcess 2>/dev/null || true')
          const afterFallback = this.shellOutput(this.execShell(checkCmd)).trim()
          killed = afterFallback ? 0 : 1
        } else {
          killed = 1
        }
      } catch (e) {
        // If verification fails, assume pkill worked
        killed = 1
      }

      if (killed) {
        this.log(`已清理浏览器残留进程(${label})`)
      } else {
        this.log(`未发现浏览器残留进程(${label})`)
      }
      return killed ? ['cleaned'] : []
    },

    pathExists(path, kind) {
      try {
        const flag = kind === 'd' ? 'd' : 'f'
        const cmd = `sh -c "test -${flag} \\"${this.escapeShellDoubleQuoted(path)}\\" && echo 1 || echo 0"`
        const out = this.shellOutput(this.execShell(cmd)).trim()
        return out === '1'
      } catch (e) {
        return false
      }
    },

    collectHostWarnings() {
      const warnings = []
      for (let i = 0; i < HOST_OPTIONAL_ITEMS.length; i += 1) {
        const item = HOST_OPTIONAL_ITEMS[i]
        if (!this.pathExists(item.path, item.kind)) {
          warnings.push(item.label)
        }
      }
      this.hostWarnings = warnings
    },

    checkBundle() {
      const missing = []
      for (let i = 0; i < REQUIRED_ITEMS.length; i += 1) {
        const item = REQUIRED_ITEMS[i]
        if (!this.pathExists(item.path, item.kind)) {
          missing.push(item)
        }
      }
      return {
        ok: missing.length === 0,
        missing: missing,
      }
    },

    hasDownloadedArchive() {
      return this.pathExists(ARCHIVE_PATH, 'f')
    },

    async startBootstrap(forceDownload) {
      if (this.busy) return
      this.busy = true
      this.progress = 5
      try {
        if (!this.Shell) {
          throw new Error('bridge.Shell 不可用')
        }

        this.collectHostWarnings()
        this.statusText = '正在检查浏览器文件...'
        const check = this.checkBundle()
        if (check.ok && !forceDownload) {
          this.progress = 100
          this.statusText = '环境已就绪，正在打开浏览器...'
          this.log('检测到 WebUI 运行时完整')
          this.openBrowser()
          return
        }

        if (check.missing.length) {
          this.log(`缺少 ${check.missing.length} 项文件，开始安装`)
          for (let i = 0; i < check.missing.length; i += 1) {
            this.log(`缺失: ${check.missing[i].label} -> ${check.missing[i].path}`)
          }
        } else {
          this.log('收到手动重试，准备重新下载安装')
        }

        if (this.hasDownloadedArchive() && !forceDownload) {
          this.progress = 72
          this.statusText = '检测到已下载的安装包，跳过下载...'
          this.log(`检测到已有安装包: ${ARCHIVE_PATH}`)
        } else {
          await this.downloadArchive()
        }
        await this.installArchive()

        this.progress = 95
        this.statusText = '正在验证安装结果...'
        const verify = this.checkBundle()
        if (!verify.ok) {
          const names = verify.missing.map(function(item) { return item.label }).join('、')
          throw new Error(`安装后仍缺少文件: ${names}`)
        }

        this.progress = 100
        this.statusText = '安装完成，正在打开浏览器...'
        this.log('WebUI 运行时安装成功')
        this.toast('WebUI 安装完成')
        this.openBrowser()
      } catch (e) {
        this.statusText = `失败: ${e && e.message ? e.message : e}`
        this.log(this.statusText)
        this.toast('WebUI 安装失败')
      } finally {
        this.busy = false
      }
    },

    downloadArchive() {
      const self = this
      return new Promise(function(resolve, reject) {
        self.progress = 10
        self.statusText = '正在下载 WebUI 运行时...'
        self.log(`开始下载 ${BUNDLE_URL} (134MB)`)

        if (!self.Fetch || typeof self.Fetch.downloadFile !== 'function') {
          reject(new Error('Fetch.downloadFile 不可用'))
          return
        }

        let handle = null
        try {
          handle = self.Fetch.downloadFile(BUNDLE_URL, ARCHIVE_PATH, { timeout: 1800 })
        } catch (e) {
          reject(new Error(`downloadFile 调用失败: ${e && e.message ? e.message : e}`))
          return
        }

        if (!handle) {
          reject(new Error('downloadFile 返回空句柄'))
          return
        }

        self.downloadHandle = handle
        self.startDownloadPoll(resolve, reject)
      })
    },

    startDownloadPoll(resolve, reject) {
      const self = this
      if (self.downloadPollTimer) {
        clearInterval(self.downloadPollTimer)
        self.downloadPollTimer = null
      }

      if (!self.downloadHandle) {
        reject(new Error('下载句柄无效'))
        return
      }

      self.downloadPollTimer = setInterval(function() {
        const handle = self.downloadHandle
        if (!handle) {
          self.stopDownloadPoll()
          reject(new Error('下载句柄丢失'))
          return
        }

        let events = []
        try {
          events = handle.poll() || []
        } catch (e) {
          self.stopDownloadPoll()
          try { handle.destroy() } catch (e2) {}
          self.downloadHandle = null
          reject(new Error(`下载轮询异常: ${e && e.message ? e.message : e}`))
          return
        }

        let done = false
        let error = null
        for (let i = 0; i < events.length; i += 1) {
          const event = events[i] || {}
          if (event.type === 'progress') {
            if (event.total > 0) {
              self.progress = Math.max(10, Math.min(70, Math.round((event.downloaded / event.total) * 60) + 10))
              self.statusText = `下载中 ${(event.downloaded / 1048576).toFixed(1)}MB / ${(event.total / 1048576).toFixed(1)}MB`
            } else {
              self.statusText = `下载中 ${(event.downloaded / 1048576).toFixed(1)}MB`
            }
          } else if (event.type === 'done') {
            done = true
          } else if (event.type === 'error') {
            done = true
            error = new Error(event.message || '下载失败')
          }
        }

        if (!done) {
          try {
            if (handle.isFinished()) {
              done = true
            }
          } catch (e) {}
        }

        if (!done) return

        self.stopDownloadPoll()

        if (error) {
          reject(error)
          return
        }
        if (!self.pathExists(ARCHIVE_PATH, 'f')) {
          reject(new Error('下载完成但未找到 a.tar'))
          return
        }
        self.progress = 70
        self.statusText = '下载完成，准备解压安装'
        self.log('下载完成，准备解压安装')
        resolve()
      }, 150)
    },

    stopDownloadPoll() {
      if (this.downloadPollTimer) {
        clearInterval(this.downloadPollTimer)
        this.downloadPollTimer = null
      }
      if (this.downloadHandle) {
        try { this.downloadHandle.destroy() } catch (e) {}
        this.downloadHandle = null
      }
    },

    targetDirExists() {
      return this.pathExists(TARGET_DIR, 'd')
    },

    installArchive() {
      this.progress = 80
      this.statusText = '正在解压并安装运行时...'
      this.log('开始解压 a.tar')

      if (this.targetDirExists()) {
        this.log(`目标目录已存在: ${TARGET_DIR}，先删除旧版本`)
        try {
          this.execShell(`sh -c "rm -rf \\"${this.escapeShellDoubleQuoted(TARGET_DIR)}\\""`)
          this.log('旧版本已删除')
        } catch (e) {
          this.log(`删除旧版本失败: ${e && e.message ? e.message : e}`)
        }
      }

      try {
        this.execShell(`sh -c "mkdir -p \\"${this.escapeShellDoubleQuoted(ROOTFS_BASE)}\\" && gzip -dc \\"${this.escapeShellDoubleQuoted(ARCHIVE_PATH)}\\" | tar -xvf - -C \\"${this.escapeShellDoubleQuoted(ROOTFS_BASE)}\\""`)
      } catch (e) {
        throw new Error(`解压安装失败: ${e && e.message ? e.message : e}`)
      }

      if (!this.targetDirExists() || !this.pathExists(`${TARGET_DIR}/opt/wpe-hostabi/lib/libWPEWebKit-1.1.so.0`, 'f')) {
        throw new Error('解压完成但目标目录为空或缺少关键文件')
      }

      this.progress = 90
      this.log('解压安装完成')

      try {
        this.execShell(`sh -c "chmod 755 \\"${this.escapeShellDoubleQuoted(TARGET_DIR)}/opt/wpe-hostabi/libexec/wpe-webkit-1.1/WPEWebProcess\\" \\"${this.escapeShellDoubleQuoted(TARGET_DIR)}/opt/wpe-hostabi/libexec/wpe-webkit-1.1/WPENetworkProcess\\" 2>/dev/null || true"`)
      } catch (e) {}
    },

    async reinstall() {
      if (this.busy || this.cleaning || this.reinstalling) return
      this.reinstalling = true
      this.progress = 0
      try {
        this.statusText = '正在清理旧文件...'
        this.log('重新安装: 清理 /userdisk/chroot')

        try {
          this.execShell(`sh -c "rm -rf \\"${this.escapeShellDoubleQuoted(ROOTFS_BASE)}\\""`)
          this.log('/userdisk/chroot 已删除')
        } catch (e) {
          this.log(`删除 chroot 失败: ${e && e.message ? e.message : e}`)
        }

        try {
          this.execShell(`sh -c "rm -f \\"${this.escapeShellDoubleQuoted(ARCHIVE_PATH)}\\""`)
          this.log('旧安装包已删除')
        } catch (e) {
          this.log(`删除安装包失败: ${e && e.message ? e.message : e}`)
        }

        this.progress = 5
        this.statusText = '正在下载 WebUI 运行时...'
        await this.downloadArchive()

        this.progress = 72
        this.statusText = '正在解压安装...'
        this.log('开始解压 a.tar')

        try {
          this.execShell(`sh -c "mkdir -p \\"${this.escapeShellDoubleQuoted(ROOTFS_BASE)}\\" && gzip -dc \\"${this.escapeShellDoubleQuoted(ARCHIVE_PATH)}\\" | tar -xvf - -C \\"${this.escapeShellDoubleQuoted(ROOTFS_BASE)}\\""`)
        } catch (e) {
          throw new Error(`解压安装失败: ${e && e.message ? e.message : e}`)
        }

        if (!this.pathExists(`${TARGET_DIR}/opt/wpe-hostabi/lib/libWPEWebKit-1.1.so.0`, 'f')) {
          throw new Error('解压完成但目标目录为空或缺少关键文件')
        }

        this.progress = 90
        this.log('解压安装完成')

        try {
          this.execShell(`sh -c "chmod 755 \\"${this.escapeShellDoubleQuoted(TARGET_DIR)}/opt/wpe-hostabi/libexec/wpe-webkit-1.1/WPEWebProcess\\" \\"${this.escapeShellDoubleQuoted(TARGET_DIR)}/opt/wpe-hostabi/libexec/wpe-webkit-1.1/WPENetworkProcess\\" 2>/dev/null || true"`)
        } catch (e) {}

        this.progress = 100
        this.statusText = '安装完成，正在打开浏览器...'
        this.log('WebUI 运行时重新安装成功')
        this.toast('WebUI 重新安装完成')
        this.openBrowser()
      } catch (e) {
        this.statusText = `重新安装失败: ${e && e.message ? e.message : e}`
        this.log(this.statusText)
        this.toast('WebUI 重新安装失败')
      } finally {
        this.reinstalling = false
      }
    },

    forceCloseBrowser() {
      if (this.cleaning || this.busy) return
      this.cleaning = true
      try {
        this.statusText = '正在强制清理浏览器进程...'
        const pids = this.cleanupBrowserProcesses('manual_close')
        this.progress = 0
        this.statusText = pids.length
          ? `已清理 ${pids.length} 个浏览器进程`
          : '未发现需要清理的浏览器进程'
        this.toast('浏览器进程已清理')
      } catch (e) {
        this.statusText = `清理失败: ${e && e.message ? e.message : e}`
        this.log(this.statusText)
        this.toast('浏览器进程清理失败')
      } finally {
        this.cleaning = false
      }
    },

    openBrowser() {
      this.log('浏览器功能已移除，仅保留安装器')
      this.toast('浏览器已移除，仅保留安装器')
    },
  },
}
</script>

<style scoped>
.page-scroll {
  width: 100%;
  height: 100%;
  background-color: #0b1220;
}

.page {
  width: 100%;
  min-height: 100%;
  justify-content: center;
  align-items: center;
  padding: 14px;
}

.card {
  width: 100%;
  max-width: 820px;
  background-color: #121a2b;
  border-radius: 18px;
  padding: 16px;
}

.title {
  color: #F7FAFF;
  font-size: 28px;
  font-weight: bold; letter-spacing: 1px;}

.status {
  margin-top: 10px;
  color: #c6d0e1;
  font-size: 18px;
}

.progress-track {
  width: 100%;
  height: 12px;
  background-color: #24314d;
  border-radius: 999px;
  margin-top: 14px;
  overflow: hidden;
}

.progress-fill {
  height: 12px;
  background-color: #3b82f6;
  border-radius: 999px;
}

.progress-text {
  margin-top: 8px;
  color: #9fb3d9;
  font-size: 15px;
}

.warn-box {
  margin-top: 12px;
  padding: 12px;
  border-radius: 14px;
  background-color: #2c1f0d;
}

.warn-title {
  color: #ffd37a;
  font-size: 17px;
  font-weight: bold; letter-spacing: 1px;}

.warn-text {
  margin-top: 4px;
  color: #ffd37a;
  font-size: 15px;
}

.log-box {
  width: 100%;
  height: 220px;
  margin-top: 14px;
  padding: 12px;
  background-color: #0a0f1a;
  border-radius: 14px;
}

.log-line {
  color: #7fe3a1;
  font-size: 14px;
  line-height: 22px;
}

.actions {
  margin-top: 14px;
  flex-direction: row;
  justify-content: flex-start;
}

.btn {
  min-width: 108px;
  height: 38px;
  border-radius: 10px;
  justify-content: center;
  align-items: center;
  padding: 0 12px;
  margin-right: 10px;
}

.btn-primary {
  background-color: #2563eb;
}

.btn-secondary {
  background-color: #334155;
}

.btn-reinstall {
  background-color: #d97706;
}

.btn-danger {
  background-color: #b42318;
}

.btn-text {
  color: #F7FAFF;
  font-size: 15px;
  font-weight: bold;
}

/* ===== Ztai webui v2 ===== */
/* --- 品牌顶栏（Ztai v2 统一顶栏） --- */
.zt-topbar { width: 100%; height: 44px; flex-direction: row; align-items: center; border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.10); margin-bottom: 14px; }
.zt-brand-inline { color: #9DF2DA; font-size: 12px; font-weight: bold; letter-spacing: 2px; margin-right: 10px; }
.zt-page-name { color: #A9B8D4; font-size: 13px; font-weight: bold; letter-spacing: 2px; }
/* 页面底：深夜海军蓝 → 深海青 渐变 */
.page-scroll { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%); }
.page { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%); justify-content: flex-start; padding-top: 0; padding-right: 16px; padding-bottom: 18px; padding-left: 16px; }
/* 主卡片 */
.card { background-color: #121A2E; background-image: linear-gradient(150deg, #121A2E 0%, #16203A 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 18px; padding: 18px; }
.title { color: #E6EEFC; font-size: 20px; letter-spacing: 2px; }
.status { color: #A9B8D4; font-size: 15px; margin-top: 8px; line-height: 22px; }
/* 进度条 */
.progress-track { height: 10px; background-color: #0E1728; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 5px; margin-top: 14px; }
.progress-fill { height: 10px; background-color: #2BD4B0; background-image: linear-gradient(90deg, #2BD4B0 0%, #9DF2DA 100%); border-radius: 5px; }
.progress-text { color: #9DF2DA; font-size: 13px; font-weight: bold; letter-spacing: 1px; margin-top: 6px; }
/* 环境提示 */
.warn-box { background-color: rgba(255, 183, 77, 0.10); border-width: 1px; border-color: rgba(255, 183, 77, 0.32); border-radius: 14px; padding: 12px; margin-top: 12px; }
.warn-title { color: #FFB74D; font-size: 14px; letter-spacing: 1px; }
.warn-text { color: #D9BC8C; font-size: 13px; line-height: 19px; margin-top: 4px; }
/* 日志面板（固定高度，避免百分比高度在 scroller 里塌陷） */
.log-box { height: 200px; background-color: #0E1728; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; padding: 12px; margin-top: 14px; }
.log-line { color: #8BE3C7; font-size: 12px; line-height: 19px; }
.log-empty { color: #5E6E8C; font-size: 12px; }
/* 操作按钮：主=薄荷渐变深色字，次=薄荷描边，危险=红 */
.actions { margin-top: 16px; flex-direction: row; align-items: center; }
.btn { height: 38px; border-radius: 19px; border-width: 1px; padding: 0 14px; margin-right: 10px; }
.btn-primary { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-color: rgba(157, 242, 218, 0.72); }
.btn-primary:active { background-color: #24B99A; }
.btn-reinstall { background-color: rgba(124, 156, 245, 0.16); border-color: rgba(124, 156, 245, 0.36); }
.btn-reinstall:active { background-color: rgba(124, 156, 245, 0.26); }
.btn-secondary { background-color: rgba(7, 11, 20, 0.45); border-color: rgba(157, 242, 218, 0.35); }
.btn-secondary:active { background-color: rgba(43, 212, 176, 0.14); }
.btn-danger { background-color: rgba(255, 107, 97, 0.14); border-color: rgba(255, 107, 97, 0.42); }
.btn-danger:active { background-color: rgba(255, 107, 97, 0.22); }
.btn-text { font-size: 13px; font-weight: bold; letter-spacing: 1px; }
.btn-text-dark { color: #06251F; }
.btn-text-accent { color: #C3CEFF; }
.btn-text-ghost { color: #9DF2DA; }
.btn-text-danger { color: #FFB0AA; }
</style>
