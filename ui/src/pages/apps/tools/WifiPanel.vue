<template>
  <div :class="['page-wrapper', 'anim-base', active ? 'anim-active' : '']">
    <div class="wifi-panel">
      <!-- 头部状态栏 -->
      <div class="wifi-header">
        <text class="wifi-title">WLAN 设置</text>
        <div class="wifi-actions">
          <div class="btn-icon" @click="scanAsync">
            <text class="btn-text">{{ isScanning ? '扫描中...' : '刷新' }}</text>
          </div>
          <div class="btn-icon btn-primary" @click="connectHidden">
            <text class="btn-primary-text">添加隐藏网络</text>
          </div>
        </div>
      </div>

      <!-- 扫描列表 -->
      <scroller class="wifi-list" scroll-direction="vertical" show-scrollbar="false">
        <!-- 当前连接 -->
        <div class="current-connection" v-if="currentSsid">
          <text class="section-title">当前连接</text>
          <div class="network-item active-network" @click="showDisconnectMenu">
            <div class="net-info">
              <text class="net-ssid text-highlight">{{ currentSsid }}</text>
              <text class="active-net-desc">已连接 | IP: {{ currentIp }}</text>
            </div>
          </div>
        </div>

        <text class="section-title" v-if="networks.length > 0">可用网络</text>
        
        <div 
          class="network-item" 
          v-for="(net, index) in networks" 
          :key="index"
          @click="onNetworkClick(net)"
        >
          <div class="net-info">
            <text class="net-ssid">{{ net.ssid || '未知网络' }}</text>
            <text class="net-desc">{{ net.flags }} | 信号: {{ net.level }}dBm</text>
          </div>
          <text class="net-rssi-icon">{{ getSignalIcon(net.level) }}</text>
        </div>
        
        <div class="empty-state" v-if="!isScanning && networks.length === 0">
          <text class="empty-text">未找到网络</text>
        </div>
      </scroller>
    </div>
  </div>
</template>

<script>
import { openKeyboard } from '../../../res/base.js';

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

function parseStatus(text) {
  var result = { ssid: '', ip: '', id: '' };
  if (!text) return result;
  var lines = text.split('\n');
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (line.startsWith('ssid=')) result.ssid = line.substring(5);
    if (line.startsWith('ip_address=')) result.ip = line.substring(11);
    if (line.startsWith('id=')) result.id = line.substring(3);
  }
  return result;
}

function parseScanResults(text) {
  var nets = [];
  var seen = {};
  if (!text) return nets;
  var lines = text.split('\n');
  var headerIndex = -1;
  for (var hi = 0; hi < lines.length; hi++) {
    var hl = (lines[hi] || '').toLowerCase();
    if (hl.indexOf('bssid') !== -1 && hl.indexOf('frequency') !== -1) {
      headerIndex = hi;
      break;
    }
  }
  if (headerIndex !== -1) lines = lines.slice(headerIndex + 1);
  
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i].trim();
    if (!line) continue;
    var bssid = '';
    var freq = '';
    var level = NaN;
    var flags = '';
    var ssid = '';

    var parts = line.split('\t');
    if (parts.length >= 4) {
      bssid = parts[0];
      freq = parts[1];
      level = parseInt(parts[2]);
      flags = parts[3];
      ssid = parts.length >= 5 ? parts.slice(4).join('\t') : '';
    } else {
      var m = line.match(/^(\S+)\s+(\S+)\s+(-?\d+)\s+(\S+)(?:\s+(.*))?$/);
      if (m) {
        bssid = m[1];
        freq = m[2];
        level = parseInt(m[3]);
        flags = m[4];
        ssid = m[5] || '';
      }
    }

    if (bssid && flags) {
      var key = ssid || bssid;
      if (!seen[key]) {
        seen[key] = true;
        nets.push({ bssid: bssid, freq: freq, level: level, flags: flags, ssid: ssid || '[隐藏网络]' });
      }
    }
  }
  nets.sort(function (a, b) { return b.level - a.level; });
  return nets;
}

export default {
  name: 'WifiPanel',
  props: {
    active: {
      type: Boolean,
      default: false
    }
  },
  data() {
    return {
      currentSsid: '',
      currentIp: '',
      currentId: '',
      networks: [],
      isScanning: false,
      shell: null
    };
  },
  watch: {
    active: function (val) {
      if (val) {
        this.ensureShell();
        // 延迟加载，让出 CPU 给切换动画
        var self = this;
        setTimeout(function() {
          if (self.networks.length === 0) self.refreshAll();
          else self.statusAsync();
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

    // ---- 每个 C++ 调用都通过 tick() 推入下一帧，避免连续调用卡死 UI ----
    statusAsync: async function () {
      if (!this.shell) return;
      try {
        var res = await tick(this.shell.wifiStatus.bind(this.shell));
        if (res && res.code === 0) {
          var st = parseStatus(res.output);
          this.currentSsid = st.ssid;
          this.currentIp = st.ip;
          this.currentId = st.id;
        } else {
          this.currentSsid = '';
          this.currentIp = '';
          this.currentId = '';
        }
      } catch (e) {
        this.currentSsid = '';
        this.currentIp = '';
        this.currentId = '';
      }
    },

    getSignalIcon: function (level) {
      var l = parseInt(level);
      if (isNaN(l)) return '📶';
      if (l >= -50) return '📶';
      if (l >= -70) return '🛜';
      return '📵';
    },

    refreshAll: async function () {
      await this.statusAsync();
      await this.scanAsync();
    },

    scanAsync: async function () {
      if (!this.shell || this.isScanning) return;
      this.isScanning = true;
      try {
        var resCache = await tick(this.shell.wifiScanResults.bind(this.shell));
        if (resCache && resCache.code === 0) {
          var cachedNets = parseScanResults(resCache.output);
          if (cachedNets.length > 0) this.networks = cachedNets;
        }

        await tick(this.shell.wifiScan.bind(this.shell));
        await sleep(2500);

        var res = await tick(this.shell.wifiScanResults.bind(this.shell));
        if (res && res.code === 0) {
          this.networks = parseScanResults(res.output);
        }
        await this.statusAsync();
      } catch (e) {
      } finally {
        this.isScanning = false;
      }
    },

    onNetworkClick: async function (net) {
      if (net.ssid === this.currentSsid) return;

      var ssid = net.ssid;
      if (ssid === '[隐藏网络]') {
        ssid = await openKeyboard('', { eventName: 'wifi_hidden_ssid' });
        if (!ssid) return;
      }

      var psk = '';
      if (net.flags.indexOf('WPA') !== -1 || net.flags.indexOf('WEP') !== -1) {
        psk = await openKeyboard('', { eventName: 'wifi_psk' });
        if (!psk && net.flags.indexOf('NONE') === -1) return;
      }

      await this.connectAsync(ssid, psk, false);
    },

    connectHidden: async function () {
      var ssid = await openKeyboard('', { eventName: 'wifi_hidden_ssid' });
      if (!ssid) return;
      var psk = await openKeyboard('', { eventName: 'wifi_psk' });
      await this.connectAsync(ssid, psk, true);
    },

    connectAsync: async function (ssid, psk, isHidden) {
      if (!this.shell) return;

      var res = await tick(this.shell.wifiAddNetwork.bind(this.shell));
      if (!res || res.code !== 0) return;

      var id = res.output.trim();
      if (!/^\d+$/.test(id)) return;

      await tick(function () {
        this.shell.wifiSetNetwork(id, 'ssid', '"' + ssid + '"');
      }.bind(this));
      if (isHidden) {
        await tick(function () {
          this.shell.wifiSetNetwork(id, 'scan_ssid', '1');
        }.bind(this));
      }
      if (psk) {
        await tick(function () {
          this.shell.wifiSetNetwork(id, 'psk', '"' + psk + '"');
        }.bind(this));
      } else {
        await tick(function () {
          this.shell.wifiSetNetwork(id, 'key_mgmt', 'NONE');
        }.bind(this));
      }

      await tick(this.shell.wifiEnableNetwork.bind(this.shell, id));
      await tick(this.shell.wifiSaveConfig.bind(this.shell));

      this.currentSsid = '连接中...';
      await sleep(2000);
      await this.statusAsync();
      await sleep(3000);
      await this.statusAsync();
    },

    showDisconnectMenu: async function () {
      if (!this.shell || !this.currentId) return;
      await tick(this.shell.wifiDisconnect.bind(this.shell));
      await sleep(1000);
      await this.statusAsync();
    }
  }
};
</script>

<style scoped>
.page-wrapper {
  width: 100%;
  height: 100%;
}
.wifi-panel {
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

.wifi-header {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 20px;
}

.wifi-title {
  color: #E6EEFC; /* Android 14 On-Surface */
  font-size: 24px;
  font-weight: bold; letter-spacing: 1px;}

.wifi-actions {
  flex-direction: row;
}

.btn-icon {
  background-color: #44474E; /* Surface Variant */
  padding: 6px 16px;
  border-radius: 20px;
  margin-left: 10px;
}

.btn-primary {
  background-color: #0e3e8b; /* Primary Container */
}

.btn-primary-text {
  color: #A8C7FA; /* On Primary Container */
  font-weight: bold;
  font-size: 14px;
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

.wifi-list {
  flex: 1;
  width: 100%;
}

.network-item {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  background-color: #1E1E20; /* Surface Container */
  padding: 16px 20px;
  margin-bottom: 8px;
  border-radius: 18px;
  /* ★ :active 设过的背景不进 transition：伪类回滚+同帧重渲染=样式卡死（MemoPanel 同根因） */
}

.network-item:active {
  background-color: #2E2E30;
}

.active-network {
  background-color: #0E5A4E; /* Primary Container for Active */
}

.net-info {
  flex-direction: column;
}

.net-ssid {
  color: #E6EEFC;
  font-size: 18px;
  font-weight: 500;
  margin-bottom: 4px;
}

.text-highlight {
  color: #D6E3FF;
}

.net-desc {
  color: #8E9099; /* On Surface Variant */
  font-size: 12px;
}

.active-net-desc {
  color: #A8C7FA;
  font-size: 12px;
}

.net-rssi-icon {
  color: #E6EEFC;
  font-size: 20px;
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
/* ===== Ztai WifiPanel v2 ===== */
.page-wrapper {
  width: 100%;
  height: 100%;
  position: relative;
  flex-direction: column;
  background-color: #0A1222;
}
.wifi-panel {
  width: 100%;
  height: 100%;
  padding: 40px 20px 16px 20px;
  flex-direction: column;
  background-color: #0A1222;
}
.wifi-header {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}
.wifi-title {
  color: #E6EEFC;
  font-size: 22px;
  font-weight: bold;
  letter-spacing: 2px;
}
.wifi-actions {
  flex-direction: row;
  align-items: center;
}
.btn-icon {
  background-color: #14233F;
  padding: 6px 14px;
  border-radius: 14px;
  margin-left: 8px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.14);
}
.btn-primary {
  background-color: #2BD4B0;
  border-color: rgba(157, 242, 218, 0.7);
}
.btn-primary-text {
  color: #06251F;
  font-weight: bold;
  font-size: 11px;
  letter-spacing: 1px;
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
.wifi-list {
  flex: 1;
  width: 100%;
}
.network-item {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  background-color: #14233F;
  padding: 12px 16px;
  margin-bottom: 8px;
  border-radius: 14px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.network-item:active {
  background-color: #1B2745;
}
.active-network {
  background-color: #123A45;
  border-color: rgba(43, 212, 176, 0.42);
}
.net-info {
  flex-direction: column;
}
.net-ssid {
  color: #E6EEFC;
  font-size: 15px;
  font-weight: bold;
  letter-spacing: 1px;
  margin-bottom: 3px;
}
.text-highlight {
  color: #9DF2DA;
}
.net-desc {
  color: #5E6E8C;
  font-size: 10px;
  letter-spacing: 1px;
}
.active-net-desc {
  color: #2BD4B0;
  font-size: 10px;
  letter-spacing: 1px;
}
.net-rssi-icon {
  color: #9DF2DA;
  font-size: 16px;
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
