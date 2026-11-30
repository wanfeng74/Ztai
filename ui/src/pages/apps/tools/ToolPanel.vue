<template>
  <div :class="['page-wrapper', 'anim-base', active ? 'anim-active' : '']">
    <div class="tool-panel">
      <!-- 头部状态栏 -->
      <div class="tool-header">
        <text class="tool-title">工具</text>
        <text class="tool-brand">ZTAI · TOOLBOX</text>
      </div>

      <!-- 工具列表 -->
      <scroller class="tool-list" scroll-direction="vertical" show-scrollbar="false">
        <div class="tool-card" @click="toggleMount">
          <div class="tool-info">
            <text class="tool-name">相册挂载到 MTP 目录</text>
            <text class="tool-desc">将 /userdisk/Pictures 挂载到 /userdisk/Favorite/Pictures</text>
          </div>
          <div :class="['switch-container', isMounted ? 'switch-on' : 'switch-off']">
            <div :class="['switch-thumb', isMounted ? 'thumb-on' : 'thumb-off']"></div>
          </div>
        </div>
        <div class="tool-card" @click="toggleResourceBalance">
          <div class="tool-info">
            <text class="tool-name">均衡系统资源分配</text>
            <text class="tool-desc">{{ resourceBalanceDesc }}</text>
          </div>
          <div :class="['switch-container', isResourceBalanced ? 'switch-on' : 'switch-off']">
            <div :class="['switch-thumb', isResourceBalanced ? 'thumb-on' : 'thumb-off']"></div>
          </div>
        </div>

        <!-- 蓝牙/设备已是顶部独立标签页；开发者选项深链进软件设置的开发者子页 -->
        <div class="tool-card" v-if="developerUnlocked" @click="openDeviceSettings(1)">
          <div class="tool-info">
            <text class="tool-name">开发者选项</text>
            <text class="tool-desc">底层驱动与调试</text>
          </div>
          <text class="tool-arrow">›</text>
        </div>
      </scroller>
    </div>
  </div>
</template>

<script>
var DEFAULT_MINIAPP_NICE = -19;
var BALANCED_MINIAPP_NICE = 0;

function tick(fn) {
  return new Promise(function (resolve) {
    setTimeout(function () {
      resolve(fn());
    }, 0);
  });
}

export default {
  name: 'ToolPanel',
  props: {
    active: {
      type: Boolean,
      default: false
    }
  },
  data() {
    return {
      shell: null,
      isResourceBalanced: false,
      isApplying: false,
      miniappPids: [],
      originalNiceByPid: {},
      developerUnlocked: false
    };
  },
  computed: {
    resourceBalanceDesc: function() {
      if (!this.shell) {
        return '当前环境不支持 Shell，无法调整 miniapp 进程优先级';
      }
      if (this.isApplying) {
        return '正在调整 miniapp 进程优先级';
      }
      if (!this.miniappPids.length) {
        return '未检测到 miniapp 进程，检测到后可降到普通优先级';
      }
      if (this.isResourceBalanced) {
        return '已降低 miniapp 进程优先级，关闭后恢复高优先级';
      }
      return '打开后降低 miniapp 进程优先级，关闭后恢复高优先级';
    }
  },
  watch: {
    active: function(val) {
      if (val) {
        this.ensureShell();
        this.checkMountStatus();
        this.checkMiniappPriority();
      }
    }
  },
  created: function() {
    this.ensureShell();
    this.checkMountStatus();
    this.checkMiniappPriority();
  },
  methods: {
    ensureShell: function() {
      if (this.shell) return;
      var M = null;
      try { M = require('bridge'); } catch (e) { }
      if (!M && typeof bridge !== 'undefined') M = bridge;
      if (M) {
        this.shell = M.Shell || (M.default && M.default.Shell);
        var dbase = M.Datas || M.Dbase || (M.default && (M.default.Datas || M.default.Dbase));
        if (dbase) {
          try {
            var cfg = dbase.read('sys_adaptation_configs');
            this.developerUnlocked = !!(cfg && cfg.developerPageUnlocked);
          } catch (e) {}
        }
      }
    },
    openDeviceSettings: function(nav) {
      try {
        if (typeof $falcon !== 'undefined' && $falcon.navTo) {
          $falcon.navTo('tools_settings', { nav: nav });
        }
      } catch (e) {}
    },
    execCmd: function(cmd) {
      if (!this.shell || !this.shell.exec) return '';
      try {
        var res = this.shell.exec(cmd);
        if (res && typeof res === 'object' && typeof res.output === 'string') {
          return res.output;
        }
        return res ? String(res) : '';
      } catch (e) {
        return '';
      }
    },
    checkMountStatus: async function() {
      var self = this;
      var output = await tick(function() {
        return self.execCmd('mount');
      });
      self.isMounted = output.indexOf('/userdisk/Favorite/Pictures') !== -1;
    },
    toggleMount: async function() {
      var self = this;
      if (self.isMounted) {
        await tick(function() {
          return self.execCmd('umount /userdisk/Favorite/Pictures');
        });
      } else {
        await tick(function() {
          return self.execCmd('mkdir -p /userdisk/Favorite/Pictures');
        });
        await tick(function() {
          return self.execCmd('mount -o bind /userdisk/Pictures /userdisk/Favorite/Pictures');
        });
      }
      self.checkMountStatus();
    },
    parsePidList: function(output) {
      return String(output || '')
        .trim()
        .split(/\s+/)
        .filter(function(pid) {
          return /^\d+$/.test(pid);
        });
    },
    parseNiceValue: function(statOutput) {
      var text = String(statOutput || '').trim();
      var rightParenIndex = text.lastIndexOf(')');
      var fields = null;
      var niceValue = null;
      if (rightParenIndex === -1) return null;
      fields = text.slice(rightParenIndex + 1).trim().split(/\s+/);
      if (fields.length < 17) return null;
      niceValue = parseInt(fields[16], 10);
      return isNaN(niceValue) ? null : niceValue;
    },
    findMiniappPids: async function() {
      var self = this;
      var pidOutput = await tick(function() {
        return self.execCmd('pidof miniapp');
      });
      return self.parsePidList(pidOutput);
    },
    readMiniappNice: async function(pid) {
      var self = this;
      var statOutput = await tick(function() {
        return self.execCmd('cat /proc/' + pid + '/stat');
      });
      return self.parseNiceValue(statOutput);
    },
    checkMiniappPriority: async function() {
      var self = this;
      var pids = await self.findMiniappPids();
      var minNice = null;
      var index = 0;
      self.miniappPids = pids;
      if (!pids.length) {
        self.isResourceBalanced = false;
        return;
      }
      for (index = 0; index < pids.length; index++) {
        var niceValue = await self.readMiniappNice(pids[index]);
        if (niceValue === null) continue;
        if (minNice === null || niceValue < minNice) {
          minNice = niceValue;
        }
      }
      self.isResourceBalanced = minNice !== null && minNice >= BALANCED_MINIAPP_NICE;
    },
    toggleResourceBalance: async function() {
      var self = this;
      var pids = [];
      var nextOriginalNiceByPid = {};
      var index = 0;
      if (self.isApplying || !self.shell) return;
      self.isApplying = true;
      try {
        pids = await self.findMiniappPids();
        self.miniappPids = pids;
        if (!pids.length) {
          self.isResourceBalanced = false;
          return;
        }
        if (self.isResourceBalanced) {
          for (index = 0; index < pids.length; index++) {
            var restoreNice = self.originalNiceByPid[pids[index]];
            if (typeof restoreNice !== 'number') {
              restoreNice = DEFAULT_MINIAPP_NICE;
            }
            await tick(function(pid, targetNice) {
              return function() {
                return self.execCmd('renice ' + targetNice + ' -p ' + pid);
              };
            }(pids[index], restoreNice));
          }
        } else {
          for (index = 0; index < pids.length; index++) {
            var currentNice = await self.readMiniappNice(pids[index]);
            if (currentNice !== null) {
              nextOriginalNiceByPid[pids[index]] = currentNice;
            }
          }
          if (Object.keys(nextOriginalNiceByPid).length) {
            self.originalNiceByPid = nextOriginalNiceByPid;
          }
          for (index = 0; index < pids.length; index++) {
            await tick(function(pid) {
              return function() {
                return self.execCmd('renice ' + BALANCED_MINIAPP_NICE + ' -p ' + pid);
              };
            }(pids[index]));
          }
        }
        await self.checkMiniappPriority();
      } finally {
        self.isApplying = false;
      }
    }
  }
};
</script>

<style scoped>
.page-wrapper {
  width: 100%;
  height: 100%;
}
.tool-panel {
  width: 100%;
  height: 100%;
  padding: 40px 20px 20px 20px;
  flex-direction: column;
  background-color: #131314; /* Android 14/15 Dark Surface */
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

.tool-header {
  flex-direction: row;
  align-items: center;
  margin-bottom: 20px;
}

.tool-title {
  color: #E6EEFC; /* Android 15 On-Surface */
  font-size: 24px;
  font-weight: bold; letter-spacing: 1px;}

.tool-list {
  flex: 1;
  width: 100%;
}

.tool-card {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  background-color: #1E1E20; /* Surface Container */
  padding: 20px;
  margin-bottom: 12px;
  border-radius: 20px; /* Android 15 Large Rounded Corners */
  /* ★ :active 设过的背景不进 transition：伪类回滚+同帧重渲染=样式卡死（MemoPanel 同根因） */
}

.tool-card:active {
  background-color: #2E2E30;
}

.tool-info {
  flex-direction: column;
  flex: 1;
  margin-right: 16px;
}

.tool-name {
  color: #E6EEFC;
  font-size: 18px;
  font-weight: 500;
  margin-bottom: 6px;
}

.tool-desc {
  color: #8E9099; /* On Surface Variant */
  font-size: 13px;
  line-height: 18px;
}

.tool-arrow {
  color: #8E9099;
  font-size: 22px;
  margin-left: 8px;
}

/* Android 15 Style Switch */
.switch-container {
  width: 52px;
  height: 32px;
  border-radius: 18px;
  position: relative;
  transition-property: background-color, border-color;
  transition-duration: 300ms;
}

.switch-on {
  background-color: #A8C7FA; /* Primary */
  border-width: 0px;
}

.switch-off {
  background-color: #1E1E20;
  border-width: 2px;
  border-color: #8E9099; /* Outline */
}

.switch-thumb {
  position: absolute;
  border-radius: 14px;
  transition-property: background-color, width, height, left, top;
  transition-duration: 300ms;
}

.thumb-on {
  background-color: #062E6F; /* On Primary */
  width: 24px;
  height: 24px;
  left: 24px;
  top: 4px;
}

.thumb-off {
  background-color: #8E9099; /* Outline */
  width: 16px;
  height: 16px;
  left: 6px;
  top: 6px;
}
/* ===== Ztai ToolPanel v2 ===== */
.page-wrapper {
  width: 100%;
  height: 100%;
  position: relative;
  flex-direction: column;
  background-color: #0A1222;
}
.tool-panel {
  width: 100%;
  height: 100%;
  padding: 40px 20px 16px 20px;
  flex-direction: column;
  background-color: #0A1222;
}
.tool-header {
  flex-direction: row;
  align-items: center;
  margin-bottom: 16px;
}
.tool-title {
  color: #E6EEFC;
  font-size: 22px;
  font-weight: bold;
  letter-spacing: 2px;
}
.tool-brand {
  color: #2BD4B0;
  font-size: 10px;
  font-weight: bold;
  letter-spacing: 2px;
  margin-left: 10px;
}
.tool-list {
  flex: 1;
  width: 100%;
}
.tool-card {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  background-color: #14233F;
  padding: 16px 18px;
  margin-bottom: 10px;
  border-radius: 16px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.tool-card:active {
  background-color: #1B2745;
  border-color: rgba(157, 242, 218, 0.22);
}
.tool-info {
  flex-direction: column;
  flex: 1;
  margin-right: 14px;
}
.tool-name {
  color: #E6EEFC;
  font-size: 15px;
  font-weight: bold;
  letter-spacing: 1px;
  margin-bottom: 5px;
}
.tool-desc {
  color: #8C9AB4;
  font-size: 11px;
  line-height: 16px;
}
.tool-arrow {
  color: #7C9CF5;
  font-size: 20px;
  margin-left: 8px;
}
.switch-container {
  width: 48px;
  height: 28px;
  border-radius: 14px;
  background-color: #16203A;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.16);
}
.switch-on {
  background-color: #2BD4B0;
  border-width: 0px;
}
.switch-off {
  background-color: #16203A;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.16);
}
.switch-thumb {
  border-radius: 12px;
}
.thumb-on {
  background-color: #06251F;
  width: 20px;
  height: 20px;
  left: 24px;
  top: 4px;
}
.thumb-off {
  background-color: #5E6E8C;
  width: 12px;
  height: 12px;
  left: 7px;
  top: 8px;
}
</style>
