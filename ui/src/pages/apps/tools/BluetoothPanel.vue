<template>
  <div :class="['page-wrapper', 'anim-base', active ? 'anim-active' : '']">
    <div class="bt-panel">
      <!-- 头部状态栏 -->
      <div class="bt-header">
        <text class="bt-title">蓝牙设置</text>
        <div class="btn-icon" @click="refreshStatus">
          <text class="btn-text">{{ checking ? '检测中...' : '刷新' }}</text>
        </div>
      </div>

      <scroller class="bt-list" scroll-direction="vertical" show-scrollbar="false">
        <!-- 状态与信息 -->
        <text class="section-title">状态与信息</text>
        <div class="info-card">
          <div class="info-row">
            <div class="info-body">
              <text class="row-title">SBC Quality</text>
              <text class="row-desc">当前蓝牙音频编码等级</text>
            </div>
            <text class="row-status" :style="{ color: btQuality >= 2 ? '#3FD98B' : '#8E9099' }">{{ btQualityLabel }}</text>
          </div>
          <div class="row-divider"></div>
          <div class="info-row">
            <div class="info-body">
              <text class="row-title">服务状态</text>
            </div>
            <text class="row-status">{{ btProcess }}</text>
          </div>
        </div>

        <!-- 切换音质 -->
        <text class="section-title">切换音质</text>
        <div class="info-card">
          <div class="info-row" @click="setBtQuality(0)">
            <div class="info-body">
              <text class="row-title">以 Quality 0 启动</text>
              <text class="row-desc">标准质量 · 默认参数</text>
            </div>
            <text class="row-arrow">›</text>
          </div>
          <div class="row-divider"></div>
          <div class="info-row" @click="setBtQuality(2)">
            <div class="info-body">
              <text class="row-title">以 Quality 2 启动</text>
              <text class="row-desc">高音质 · 推荐使用</text>
            </div>
            <div class="badge"><text class="badge-text">推荐</text></div>
          </div>
          <div class="row-divider"></div>
          <div class="info-row" @click="setBtQuality(3)">
            <div class="info-body">
              <text class="row-title">以 Quality 3 启动</text>
              <text class="row-desc">极高音质 · 实验性</text>
            </div>
            <div class="badge-orange"><text class="badge-text-orange">实验</text></div>
          </div>
        </div>

        <text class="status-msg" v-if="statusMsg">{{ statusMsg }}</text>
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

function sleep(ms) {
  return new Promise(function (resolve) {
    setTimeout(resolve, ms);
  });
}

export default {
  name: 'BluetoothPanel',
  props: {
    active: {
      type: Boolean,
      default: false
    }
  },
  data() {
    return {
      shell: null,
      Dbase: null,
      btQuality: -1,
      btStartupQuality: null,
      btProcess: '未运行',
      btBusy: false,
      checking: false,
      statusMsg: ''
    };
  },
  computed: {
    btQualityLabel() {
      if (this.btQuality < 0) return '未检测';
      return 'Level ' + this.btQuality;
    }
  },
  watch: {
    active: function (val) {
      if (val) {
        this.ensureBridge();
        this.loadBtStartupQuality();
        var self = this;
        setTimeout(function () {
          self.refreshStatus();
        }, 500);
      }
    }
  },
  created: function () {
    this.ensureBridge();
    this.loadBtStartupQuality();
  },
  methods: {
    ensureBridge: function () {
      if (this.shell) return;
      var M = null;
      try { M = require('bridge'); } catch (e) { }
      if (!M && typeof bridge !== 'undefined') M = bridge;
      if (M) {
        this.shell = M.Shell || (M.default && M.default.Shell);
        this.Dbase = M.Datas || M.Dbase || (M.default && (M.default.Datas || M.default.Dbase));
      }
    },

    refreshStatus: async function () {
      if (!this.shell || this.checking) return;
      this.checking = true;
      try {
        var status = await tick(this.shell.getSystemStatus.bind(this.shell));
        if (status) {
          this.btQuality = typeof status.btQuality === 'number' ? status.btQuality : -1;
          this.btProcess = this.btQuality >= 0 ? '运行中' : '未运行';
        }
      } catch (e) {}
      this.checking = false;
    },

    loadBtStartupQuality: function () {
      if (!this.Dbase) return;
      try {
        var saved = this.Dbase.read('sys_bt_quality_startup');
        if (saved === undefined || saved === null || saved === '') {
          this.btStartupQuality = null;
          return;
        }
        var level = parseInt(saved, 10);
        this.btStartupQuality = isNaN(level) || level < 0 ? null : level;
      } catch (e) {}
    },

    setBtQuality: async function (level) {
      if (!this.shell || !this.shell.setBtQuality || this.btBusy) return;
      this.btBusy = true;
      this.statusMsg = '请求注入 SBC Quality=' + level + ' ...';
      try {
        await tick(this.shell.setBtQuality.bind(this.shell, level));
      } catch (e) {}
      await sleep(1200);
      await this.refreshStatus();
      if (this.btQuality === level) {
        this.btStartupQuality = level;
        if (this.Dbase) {
          try { this.Dbase.write('sys_bt_quality_startup', level); } catch (e) {}
        }
        this.rebuildSkipLoginSh();
        this.statusMsg = '蓝牙已切换至 Quality=' + level + '，重启后保持';
      } else {
        this.statusMsg = '注入失败或服务未重启';
      }
      this.btBusy = false;
    },

    // 与软件设置共用 /userdisk/skip_re/skip_login.sh：重建前从 sys_adaptation_configs
    // 读回 ADB / 白名单状态，避免这边写入时把其他条目冲掉
    rebuildSkipLoginSh: function () {
      if (!this.shell) return;

      var configs = {};
      if (this.Dbase) {
        try { configs = this.Dbase.read('sys_adaptation_configs') || {}; } catch (e) {}
      }

      var lines = [];

      if (configs.disableSystemWhitelist) {
        lines.push('mount --bind /userdisk/myhosts /etc/hosts');
      }

      if (configs.adbSkipPassword) {
        lines.push('touch /tmp/.adb_auth_verified');
      }

      if (typeof this.btStartupQuality === 'number' && this.btStartupQuality >= 0) {
        lines.push('mkdir -p /data/local/bluealsa_custom && chmod 700 /data/local/bluealsa_custom');
        lines.push('umount /usr/bin/bluealsa 2>/dev/null');
        lines.push('cp /usr/bin/bluealsa /data/local/bluealsa_custom/bluealsa_orig 2>/dev/null');
        lines.push('chmod 755 /data/local/bluealsa_custom/bluealsa_orig');
        lines.push('printf "%s\\n%s\\n" "#!/bin/sh" "exec /data/local/bluealsa_custom/bluealsa_orig --profile=a2dp-source --profile=hfp-ag --a2dp-volume --sbc-quality=' + this.btStartupQuality + '" > /data/local/bluealsa_custom/bluealsa_proxy');
        lines.push('chmod 755 /data/local/bluealsa_custom/bluealsa_proxy');
        lines.push('mount --bind /data/local/bluealsa_custom/bluealsa_proxy /usr/bin/bluealsa');
        lines.push('killall -9 bluealsa bluealsa_orig 2>/dev/null');
      }

      if (lines.length === 0) {
        try {
          this.shell.exec("sh -c 'rm -f /userdisk/skip_re/skip_login.sh'");
        } catch (e) {}
        return;
      }

      var escapedLines = lines.map(line => this.escapeShellDoubleQuoted(line));

      this.shell.exec(`sh -c 'mkdir -p /userdisk/skip_re && echo "${escapedLines[0]}" > /userdisk/skip_re/skip_login.sh'`);

      for (var i = 1; i < escapedLines.length; i++) {
        this.shell.exec(`sh -c 'echo "${escapedLines[i]}" >> /userdisk/skip_re/skip_login.sh'`);
      }

      this.shell.exec(`sh -c 'chmod +x /userdisk/skip_re/skip_login.sh'`);
    },

    escapeShellDoubleQuoted: function (text) {
      return String(text)
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\$/g, '\\$')
        .replace(/`/g, '\\`');
    }
  }
};
</script>

<style scoped>
.page-wrapper {
  width: 100%;
  height: 100%;
}
.bt-panel {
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

.bt-header {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.bt-title {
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

.bt-list {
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
}

.row-arrow {
  font-size: 18px;
  color: #8E9099;
  margin-left: 9px;
}

.row-divider {
  height: 1px;
  background-color: #2E2E30;
}

.badge {
  background-color: #0e3e8b; /* Primary Container */
  padding-top: 3px;
  padding-bottom: 3px;
  padding-left: 7px;
  padding-right: 7px;
  border-radius: 14px;
}

.badge-text {
  font-size: 9px;
  color: #A8C7FA;
  font-weight: bold;
}

.badge-orange {
  background-color: rgba(255, 149, 0, 0.2);
  padding-top: 3px;
  padding-bottom: 3px;
  padding-left: 7px;
  padding-right: 7px;
  border-radius: 14px;
}

.badge-text-orange {
  font-size: 9px;
  color: #FFB74D;
  font-weight: bold;
}

.status-msg {
  color: #8E9099;
  font-size: 12px;
  padding-left: 8px;
  margin-top: 6px;
}
/* ===== Ztai BluetoothPanel v2 ===== */
.page-wrapper {
  width: 100%;
  height: 100%;
  position: relative;
  flex-direction: column;
  background-color: #0A1222;
}
.bt-panel {
  width: 100%;
  height: 100%;
  padding: 40px 20px 16px 20px;
  flex-direction: column;
  background-color: #0A1222;
}
.bt-header {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}
.bt-title {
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
.bt-list {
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
  letter-spacing: 1px;
}
.row-arrow {
  font-size: 16px;
  color: #7C9CF5;
  margin-left: 9px;
}
.row-divider {
  height: 1px;
  background-color: rgba(157, 242, 218, 0.07);
}
.badge {
  background-color: rgba(43, 212, 176, 0.14);
  padding-top: 3px;
  padding-bottom: 3px;
  padding-left: 8px;
  padding-right: 8px;
  border-radius: 10px;
  border-width: 1px;
  border-color: rgba(43, 212, 176, 0.34);
}
.badge-text {
  font-size: 9px;
  color: #2BD4B0;
  font-weight: bold;
  letter-spacing: 1px;
}
.badge-orange {
  background-color: rgba(255, 183, 77, 0.14);
  padding-top: 3px;
  padding-bottom: 3px;
  padding-left: 8px;
  padding-right: 8px;
  border-radius: 10px;
  border-width: 1px;
  border-color: rgba(255, 183, 77, 0.34);
}
.badge-text-orange {
  font-size: 9px;
  color: #FFB74D;
  font-weight: bold;
  letter-spacing: 1px;
}
.status-msg {
  color: #8C9AB4;
  font-size: 10px;
  padding-left: 2px;
  margin-top: 6px;
  letter-spacing: 1px;
}
</style>
