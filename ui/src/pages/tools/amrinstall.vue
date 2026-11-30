<template>
  <div class="app">
    <!-- 超宽横屏（960×266）三栏布局：左=图标/名称，中=状态区，底部=按钮条 -->
    <div class="stage">
      <!-- 左：应用信息头 -->
      <div class="head">
        <image v-if="iconUrl" :src="iconUrl" class="app-icon" resize="cover"></image>
        <div v-else class="app-icon app-icon-fb">
          <text class="app-icon-fb-txt">{{ fallbackChar }}</text>
        </div>
        <div class="head-txt">
          <text class="app-name">{{ appName || fileName || '安装包' }}</text>
          <text class="app-sub">{{ version ? ('版本 ' + version) : '版本未知' }}{{ sizeText ? (' · ' + sizeText) : '' }}</text>
        </div>
      </div>

      <!-- 中：状态区 -->
      <div class="block">
        <!-- 阶段一：检查中（扫描动画） -->
        <div v-if="phase === 'checking'" class="block-inner">
          <div class="spinner"></div>
          <text class="block-title">正在检查应用</text>
          <div class="prog-track">
            <div class="prog-bar" :style="{ width: progress + '%' }"></div>
          </div>
          <text class="block-sub">{{ stepText }}</text>
        </div>

        <!-- 阶段二：确认安装（信息卡拆两列省高度） -->
        <div v-else-if="phase === 'ready'" class="block-inner">
          <div :class="['verdict', risk ? 'verdict-warn' : 'verdict-ok']">
            <text :class="['verdict-txt', risk ? 'verdict-txt-warn' : 'verdict-txt-ok']">{{ risk ? '检测到可疑特征' : '未检测到风险' }}</text>
          </div>
          <div class="info-card">
            <div class="info-col">
              <div class="info-row">
                <text class="info-label">应用名称</text>
                <text class="info-value">{{ appName || fileName }}</text>
              </div>
              <div class="info-row">
                <text class="info-label">版本</text>
                <text class="info-value">{{ version || '未知' }}</text>
              </div>
              <div class="info-row">
                <text class="info-label">大小</text>
                <text class="info-value">{{ sizeText || '未知' }}</text>
              </div>
            </div>
            <div class="info-col">
              <div class="info-row">
                <text class="info-label">包名</text>
                <text class="info-value">{{ appid || '未知' }}</text>
              </div>
              <div class="info-row">
                <text class="info-label">完整性校验</text>
                <text class="info-value">{{ integrityText }}</text>
              </div>
              <div v-if="risk" class="info-row">
                <text class="info-label">风险项</text>
                <text class="info-value info-value-warn">{{ riskText }}</text>
              </div>
              <div v-else class="info-row">
                <text class="info-label">风险扫描</text>
                <text class="info-value">未发现风险</text>
              </div>
            </div>
          </div>
        </div>

        <!-- 阶段三：安装中 -->
        <div v-else-if="phase === 'installing'" class="block-inner">
          <div class="spinner"></div>
          <text class="block-title">正在安装</text>
          <div class="prog-track">
            <div class="prog-bar" :style="{ width: progress + '%' }"></div>
          </div>
          <text class="block-sub">{{ isMainApp ? '正在更新主应用，笔将自动重启，请勿关机' : '请稍候，不要退出此页面' }}</text>
        </div>

        <!-- 阶段四：完成 -->
        <div v-else-if="phase === 'done'" class="block-inner">
          <div class="verdict verdict-ok">
            <text class="verdict-txt verdict-txt-ok">已安装</text>
          </div>
          <text class="hint">{{ doneText }}</text>
        </div>

        <!-- 阶段五：失败 -->
        <div v-else-if="phase === 'error'" class="block-inner">
          <div class="verdict verdict-bad">
            <text class="verdict-txt verdict-txt-bad">无法安装</text>
          </div>
          <text class="err-text">{{ errorText || '安装包无效或已损坏' }}</text>
        </div>

        <!-- 右下常驻提示（ready 阶段） -->
        <text v-if="phase === 'ready'" class="hint hint-foot">安装包来自本地文件，请确认来源可靠后再继续安装</text>
      </div>
    </div>

    <!-- 底部按钮（安卓式：左侧文字取消 + 右侧填充主按钮） -->
    <div v-if="phase === 'ready' || phase === 'error' || phase === 'done'" class="foot">
      <div class="foot-spacer"></div>
      <div class="foot-btn" @click="cancelPage">
        <text class="foot-btn-txt">{{ phase === 'ready' ? '取消' : '关闭' }}</text>
      </div>
      <div v-if="phase === 'ready'" class="foot-btn-fill" @click="confirmInstall">
        <text class="foot-btn-fill-txt">安装</text>
      </div>
      <div v-if="phase === 'done'" class="foot-btn-fill" @click="openInstalledApp">
        <text class="foot-btn-fill-txt">打开</text>
      </div>
    </div>
  </div>
</template>

<script>
// 仿安卓安装确认页：文件管理安装 amr 跳转至此（商店下载与本体更新走 miniapp_cli 直装，不经过此页）。
// 解析 manifest(icon/版本/包名) → 完整性校验(解包 md5 对 manifest.cert) → 风险特征扫描 → 用户确认 → 安装。
import { readLocalApps, getOtherShell } from '../../res/other.js';

var MAIN_APP_ID = '8001687764241341';
var TMP_ROOT = '/tmp/loliapp_ai_';

function shQuote(v) {
  return String(v || '').replace(/["\\$`]/g, '\\$&');
}

export default {
  data() {
    return {
      phase: 'checking', // checking | ready | installing | done | error
      filePath: '',
      fileName: '',
      appName: '',
      version: '',
      appid: '',
      iconUrl: '',
      sizeBytes: 0,
      stepText: '正在读取应用信息…',
      progress: 8,
      integrityText: '待校验',
      risk: false,
      riskText: '',
      errorText: '',
      doneText: '',
      installedConfirmed: false,
      shell: null,
      modal: null,
      _workDir: '',
      _iconDir: '',
      _installTimer: null,
      _progressTimer: null,
      _destroyed: false
    };
  },
  computed: {
    fallbackChar() {
      var n = this.appName || this.fileName || '?';
      return String(n).charAt(0).toUpperCase();
    },
    isMainApp() {
      return String(this.appid || '') === MAIN_APP_ID;
    },
    sizeText() {
      var b = Number(this.sizeBytes) || 0;
      if (!b) return '';
      if (b >= 1048576) return (b / 1048576).toFixed(1) + ' MB';
      if (b >= 1024) return (b / 1024).toFixed(0) + ' KB';
      return b + ' B';
    }
  },
  created() {
    // 参数三Fallback同 video.vue：props 无，依次 $page.loadOptions / $route.query
    var opt = {};
    try {
      if (this.$page && this.$page.options) opt = this.$page.options;
      else if (this.$page && this.$page.loadOptions) opt = this.$page.loadOptions;
      else if (this.$route && this.$route.query) {
        opt = this.$route.query;
        if (opt.path) opt.path = decodeURIComponent(opt.path);
        if (opt.name) opt.name = decodeURIComponent(opt.name);
      }
    } catch (e) {}
    this.filePath = String((opt && opt.path) || '').trim();
    this.fileName = String((opt && (opt.name || opt.title)) || '').trim() || this.filePath.split('/').pop() || '';
    this.initBridge();
    this.startCheck();
  },
  beforeDestroy() {
    this._destroyed = true;
    this._clearTimers();
    this._cleanupTmp();
  },
  methods: {
    initBridge() {
      try {
        var Bridge = null;
        try { Bridge = require('bridge'); } catch (e) {}
        if (!Bridge && typeof bridge !== 'undefined') Bridge = bridge;
        if (Bridge && Bridge.default) Bridge = Bridge.default;
        this.shell = (Bridge && (Bridge.Shell || Bridge.shell)) || getOtherShell(this) || null;
        if (Bridge && Bridge.Modal) this.modal = Bridge.Modal;
        else if (Bridge && Bridge.modal) this.modal = Bridge.modal;
      } catch (e) {}
    },
    toast(msg) {
      if (this.modal && this.modal.toast) {
        try { this.modal.toast({ message: msg, duration: 2 }); return; } catch (e) {}
      }
      console.log('[TOAST] ' + msg);
    },
    // 统一 shell 执行（execAsync 优先，参考 files.vue runSearchShellCommand）
    run(cmd) {
      var shell = this.shell;
      if (!shell || !shell.exec) return Promise.resolve({ code: -1, output: '' });
      return new Promise(function (resolve) {
        var settle = function (result) {
          if (result && typeof result === 'object') {
            var c = Number(result.code);
            if (!isFinite(c)) c = 0; // 同步 exec 可能不带 code：按成功对待，由后续输出判定
            resolve({ code: c, output: String(result.output || '') });
          } else {
            resolve({ code: 0, output: result === undefined || result === null ? '' : String(result) });
          }
        };
        try {
          if (typeof shell.execAsync === 'function') {
            var p = shell.execAsync(cmd);
            if (p && typeof p.then === 'function') { p.then(settle, function (e) { settle({ code: -1, output: (e && e.message) || '' }); }); return; }
            settle(p);
          } else {
            settle(shell.exec(cmd));
          }
        } catch (e) {
          settle({ code: -1, output: (e && e.message) || String(e) });
        }
      });
    },
    fail(msg) {
      this.phase = 'error';
      this.errorText = msg;
      this._cleanupTmp();
    },
    _cleanupTmp() {
      var dirs = [];
      if (this._workDir) dirs.push(this._workDir);
      if (this._iconDir) dirs.push(this._iconDir);
      if (!dirs.length) return;
      var shell = this.shell;
      if (!shell || !shell.exec) return;
      try { shell.exec('rm -rf ' + dirs.map(function (d) { return '"' + shQuote(d) + '"'; }).join(' ') + ' >/dev/null 2>&1'); } catch (e) {}
    },
    _clearTimers() {
      if (this._installTimer) { clearTimeout(this._installTimer); this._installTimer = null; }
      if (this._progressTimer) { clearInterval(this._progressTimer); this._progressTimer = null; }
    },
    // ============ 检查流水线 ============
    async startCheck() {
      if (!this.filePath) { this.fail('未指定安装包路径'); return; }
      if (!this.shell || !this.shell.exec) { this.fail('Shell 模块不可用'); return; }

      // 0) 文件存在性（-1=shell 无法判定，放行由后续 unzip 兜底）
      var quoted = '"' + shQuote(this.filePath) + '"';
      var ex = await this.run('test -e ' + quoted);
      if (ex.code > 0) { this.fail('安装包文件不存在'); return; }

      // 1) 大小
      var sz = await this.run('wc -c < ' + quoted + ' 2>/dev/null');
      var n = parseInt(String(sz.output || '').trim(), 10);
      if (n > 0) this.sizeBytes = n;
      if (n > 104857600) { this.fail('安装包异常（超过 100MB）'); return; }

      // 2) manifest 解析
      this.stepText = '正在读取应用信息…';
      this.progress = 20;
      var mf = await this.run('unzip -p ' + quoted + ' manifest.json');
      if (this._destroyed) return;
      var manifest = null;
      var mfRaw = String(mf.output || '');
      try { manifest = JSON.parse(mfRaw); } catch (e) {}
      if (!manifest) {
        // 容错：unzip 输出可能带前导/尾随杂讯（warning、BOM、进度行），截取首个 { 到末个 } 再解析
        var s = mfRaw.indexOf('{'), e2 = mfRaw.lastIndexOf('}');
        if (s >= 0 && e2 > s) { try { manifest = JSON.parse(mfRaw.slice(s, e2 + 1)); } catch (e3) {} }
      }
      if (mf.code !== 0 || !manifest || !manifest.appid) {
        var detail = mfRaw.replace(/\s+/g, ' ').trim();
        if (detail.length > 100) detail = detail.slice(0, 100) + '…';
        this.fail('安装包解析失败（manifest 读取异常）' + (detail ? '：' + detail : ''));
        return;
      }
      this.appName = String(manifest.appName || '').trim() || this.fileName;
      this.version = String(manifest.version || '').trim();
      this.appid = String(manifest.appid || '').trim();
      if (!/^[0-9]{6,20}$/.test(this.appid)) { this.fail('应用包名异常，拒绝安装'); return; }

      // 3) 图标提取（单文件解压，失败仅回落首字符方块）
      var icon = String(manifest.icon || '').trim();
      if (icon && icon.indexOf('/') < 0 && icon.indexOf('..') < 0) {
        this._iconDir = TMP_ROOT + 'ic_' + Date.now();
        var iq = await this.run('rm -rf "' + this._iconDir + '" && mkdir -p "' + this._iconDir + '" && unzip -o ' + quoted + ' "' + shQuote(icon) + '" -d "' + this._iconDir + '" >/dev/null 2>&1');
        if (this._destroyed) return;
        if (iq.code === 0) this.iconUrl = 'file://' + this._iconDir + '/' + icon;
      }

      // 4) 完整性校验：整包解压 + md5 对照 manifest.cert（真实防篡改/防损坏）。
      //    解压与 md5 分两步：包内含子目录（images/ 等）时 md5sum 会对目录报错退出 1，
      //    不能当解压失败处理；md5 走 find 任意深度取文件，退出码忽略、只看解析行。
      this.stepText = '正在校验文件完整性…';
      this.progress = 48;
      this._workDir = TMP_ROOT + 'w_' + Date.now();
      var wq = '"' + shQuote(this._workDir) + '"';
      var ext = await this.run('rm -rf ' + wq + ' && mkdir -p ' + wq + ' && unzip -o ' + quoted + ' -d ' + wq + ' >/dev/null 2>&1');
      if (this._destroyed) return;
      if (ext.code !== 0) { this.fail('安装包已损坏或不完整'); return; }
      var ver = await this.run('cd ' + wq + ' && find . -type f -exec md5sum {} \\; 2>/dev/null');
      if (this._destroyed) return;
      var cert = (manifest && manifest.cert && typeof manifest.cert === 'object') ? manifest.cert : null;
      var md5map = {};
      String(ver.output || '').split('\n').forEach(function (line) {
        var m = line.match(/^([0-9a-fA-F]{32})\s+(.+)$/);
        if (m) md5map[m[2].replace(/^\.\//, '').trim()] = m[1].toLowerCase();
      });
      if (cert) {
        var total = 0, pass = 0;
        for (var name in cert) {
          if (!cert.hasOwnProperty(name)) continue;
          var expect = String((cert[name] && cert[name].md5) || '').toLowerCase();
          if (!expect) continue;
          total++;
          if (md5map[name] === expect) pass++;
        }
        if (total > 0 && Object.keys(md5map).length === 0) {
          this.integrityText = '无法校验（缺少 md5sum）';
        } else if (pass === total) {
          this.integrityText = '校验通过 ' + pass + '/' + total;
        } else {
          this.fail('文件校验失败 ' + pass + '/' + total + '，安装包可能被篡改');
          return;
        }
      } else {
        this.integrityText = '未提供校验信息';
      }

      // 5) 风险特征扫描：底层磁盘破坏类指令（正规应用零命中，已在自家包标定），递归覆盖子目录
      this.stepText = '正在扫描风险特征…';
      this.progress = 82;
      var rs = await this.run('cd ' + wq + ' && grep -r -l -e mkfs. -e flash_eraseall -e eraseall -e /dev/mtd -e mtdblock -e flashcp -e "dd if=/dev/" . 2>/dev/null');
      if (this._destroyed) return;
      if (rs.code === 0) {
        var hits = String(rs.output || '').split('\n').map(function (s) { return s.trim().replace(/^\.\//, ''); })
          .filter(function (s) { return s && s.indexOf('No such') < 0; });
        if (hits.length) {
          this.risk = true;
          this.riskText = '含底层磁盘操作指令（' + hits.length + ' 个文件）';
        }
      }

      this.progress = 100;
      this.stepText = '检查完成';
      var self2 = this;
      setTimeout(function () { if (!self2._destroyed && self2.phase === 'checking') self2.phase = 'ready'; }, 260);
    },
    // ============ 安装 ============
    confirmInstall() {
      var self = this;
      if (this.phase !== 'ready') return;
      this.phase = 'installing';
      this.progress = 6;
      // 安装进度为示意值（miniapp_cli 无进度回执），爬到 92% 后停住等落盘
      this._progressTimer = setInterval(function () {
        if (self.progress < 92) self.progress = Math.min(92, self.progress + 3 + Math.round(Math.random() * 4));
      }, 400);
      var quoted = '"' + shQuote(this.filePath) + '"';
      this.run('miniapp_cli install ' + quoted).then(function (res) {
        if (self._destroyed) return;
        // miniapp_cli 输出 {"appid":"…","ret":0}；ret≠0 / 进程失败 = 真失败
        //（解析失败/包损坏/权限不足都在这一步报，原实现完全不看，导致失败被说成「已提交」）
        var out = String((res && res.output) || '');
        var m = out.match(/"ret"\s*:\s*(-?\d+)/);
        var ret = m ? Number(m[1]) : null;
        if ((res && res.code !== 0) || (ret !== null && ret !== 0) || ret === null) {
          self._clearTimers();
          var reason = out.replace(/\s+/g, ' ').trim();
          if (reason.length > 120) reason = reason.slice(0, 120) + '…';
          self.phase = 'error';
          self.errorText = '安装失败' + (ret !== null ? '（ret=' + ret + '）' : '') + (reason ? '：' + reason : '');
          self._cleanupTmp();
          return;
        }
        self._pollInstallDone(0);
      });
    },
    _pollInstallDone(count) {
      var self = this;
      if (this._destroyed) return;
      if (count > 24) { // ~30s 仍未落盘：指令已提交，交由用户回桌面观察
        this._finishInstall(false);
        return;
      }
      var apps = [];
      try { apps = readLocalApps(this) || []; } catch (e) {}
      for (var i = 0; i < apps.length; i++) {
        var id = String((apps[i] && (apps[i].appid || apps[i].appId || apps[i].id)) || '').trim();
        if (id === this.appid) { this._finishInstall(true); return; }
      }
      this._installTimer = setTimeout(function () { self._pollInstallDone(count + 1); }, 1250);
    },
    _finishInstall(confirmed) {
      this._clearTimers();
      this.progress = 100;
      this.installedConfirmed = confirmed;
      this.phase = 'done';
      this.doneText = confirmed
        ? (this.appName + ' 已成功安装')
        : '安装指令已提交，请回到桌面查看';
      this._cleanupTmp();
      // 与商店共用桌面联动刷新事件（desktop 监听 shop_app_installed 即时重扫 packages.json）
      try {
        if (typeof $falcon !== 'undefined' && typeof $falcon.trigger === 'function') {
          $falcon.trigger('shop_app_installed', null);
        }
      } catch (e) {}
    },
    openInstalledApp() {
      // 跨应用跳转（desktop 打开 LoliMedia 同款协议）
      try { $falcon.navTo('falcon://' + this.appid + '/index'); } catch (e) {}
      this.cancelPage();
    },
    cancelPage() {
      this._clearTimers();
      this._cleanupTmp();
      try {
        if (this.$page && typeof this.$page.finish === 'function') this.$page.finish();
        else if (this.$router && typeof this.$router.back === 'function') this.$router.back();
      } catch (e) {}
    }
  }
};
</script>

<style scoped>
/* 超宽横屏（960×266）：左信息头 / 中状态区 / 底按钮条，全部压扁防纵向溢出 */
.app { width: 100%; height: 100%; background-color: #0B1020; flex-direction: column; }
.stage { flex: 1; flex-direction: row; align-items: center; padding-left: 36px; padding-right: 36px; padding-top: 14px; padding-bottom: 14px; }

/* 左：应用信息头（图标+名称竖排小列） */
.head { width: 216px; align-items: center; }
.app-icon { width: 76px; height: 76px; border-radius: 18px; background-color: #1c1e23; }
.app-icon-fb { align-items: center; justify-content: center; background-color: #2d4d78; }
.app-icon-fb-txt { color: #F7FAFF; font-size: 36px; font-weight: 700; }
.head-txt { align-items: center; margin-top: 10px; width: 216px; }
.app-name { color: #F7FAFF; font-size: 18px; font-weight: 700; lines: 1; text-overflow: ellipsis; text-align: center; }
.app-sub { color: #8f959f; font-size: 12px; margin-top: 6px; lines: 1; text-overflow: ellipsis; text-align: center; }

/* 中：状态区（占余宽，纵向居中） */
.block { flex: 1; align-items: center; justify-content: center; margin-left: 20px; margin-right: 8px; }
.block-inner { align-items: center; width: 100%; }
.spinner { width: 24px; height: 24px; border-width: 3px; border-style: solid; border-color: #3f4750; border-top-color: #6ea8ff; border-radius: 14px; animation: ai-spin 0.8s linear infinite; }
.block-title { color: #e8eaee; font-size: 15px; font-weight: 600; margin-top: 12px; letter-spacing: 1px;}
.block-sub { color: #8f959f; font-size: 12px; margin-top: 10px; lines: 1; text-overflow: ellipsis; text-align: center; }
.prog-track { width: 320px; height: 4px; border-radius: 8px; background-color: #23252b; margin-top: 12px; overflow: hidden; }
.prog-bar { height: 4px; border-radius: 8px; background-color: #2BD4B0; }

/* 结果区 */
.verdict { padding-left: 16px; padding-right: 16px; height: 30px; border-radius: 18px; align-items: center; justify-content: center; }
.verdict-ok { background-color: #12291c; }
.verdict-warn { background-color: #4a3512; }
.verdict-bad { background-color: #3a1719; }
.verdict-txt { font-size: 13px; font-weight: 700; }
.verdict-txt-ok { color: #6ee7a0; }
.verdict-txt-warn { color: #ffd98a; }
.verdict-txt-bad { color: #f28b99; }

/* 信息卡：双列并排压高度（每列 3 行 × 32px） */
.info-card { width: 100%; background-color: #1a1c21; border-radius: 14px; margin-top: 12px; padding-top: 2px; padding-bottom: 2px; padding-left: 16px; padding-right: 16px; flex-direction: row; }
.info-col { flex: 1; }
.info-row { flex-direction: row; align-items: center; height: 32px; border-top-width: 1px; border-top-color: rgba(255,255,255,0.05); }
.info-label { color: #8f959f; font-size: 12px; width: 92px; }
.info-value { color: #d6dae0; font-size: 12px; flex: 1; lines: 1; text-overflow: ellipsis; text-align: right; }
.info-value-warn { color: #ffd98a; }

.hint { color: #6e747d; font-size: 12px; margin-top: 10px; lines: 1; text-overflow: ellipsis; text-align: center; }
.hint-foot { margin-top: 10px; }
.err-text { color: #b9bec6; font-size: 13px; margin-top: 12px; lines: 2; text-align: center; line-height: 18px; }

/* 底部按钮（安卓风格：右侧取消 + 主按钮） */
.foot { height: 54px; flex-direction: row; align-items: center; justify-content: flex-end; padding-left: 24px; padding-right: 20px; border-top-width: 1px; border-top-color: rgba(255,255,255,0.06); }
.foot-spacer { flex: 1; }
.foot-btn { height: 38px; padding-left: 20px; padding-right: 20px; border-radius: 19px; align-items: center; justify-content: center; margin-right: 10px; }
.foot-btn:active { background-color: #1e2026; }
.foot-btn-txt { color: #6ea8ff; font-size: 14px; font-weight: 600; }
.foot-btn-fill { height: 38px; padding-left: 30px; padding-right: 30px; border-radius: 19px; background-color: #2BD4B0; align-items: center; justify-content: center; }
.foot-btn-fill:active { background-color: #2558b8; }
.foot-btn-fill-txt { color: #F7FAFF; font-size: 14px; font-weight: 700; }

@keyframes ai-spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

/* ===== Ztai 安装器 v2 ===== */
.app {
  background-color: #070B14;
  background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%);
}
.app-icon {
  border-radius: 18px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.16);
  background-color: #121A2E;
}
.app-icon-fb {
  background-color: #16203A;
  background-image: linear-gradient(150deg, #16203A 0%, #0E3A3A 100%);
}
.app-icon-fb-txt { color: #9DF2DA; }
.app-name { color: #E6EEFC; letter-spacing: 1px; }
.app-sub { color: #8C9AB4; }
.block-title { color: #E6EEFC; }
.block-sub { color: #8C9AB4; }
.spinner { border-color: rgba(157, 242, 218, 0.22); border-top-color: #2BD4B0; }
.prog-track {
  height: 5px;
  border-radius: 3px;
  background-color: rgba(157, 242, 218, 0.10);
}
.prog-bar {
  height: 5px;
  border-radius: 3px;
  background-color: #2BD4B0;
  background-image: linear-gradient(90deg, #2BD4B0 0%, #9DF2DA 100%);
}
.verdict-ok {
  background-color: rgba(63, 217, 139, 0.14);
  border-width: 1px;
  border-color: rgba(63, 217, 139, 0.40);
}
.verdict-warn {
  background-color: rgba(255, 183, 77, 0.14);
  border-width: 1px;
  border-color: rgba(255, 183, 77, 0.40);
}
.verdict-bad {
  background-color: rgba(255, 107, 97, 0.14);
  border-width: 1px;
  border-color: rgba(255, 107, 97, 0.40);
}
.verdict-txt-ok { color: #3FD98B; }
.verdict-txt-warn { color: #FFB74D; }
.verdict-txt-bad { color: #FF6B61; }
.info-card {
  border-radius: 16px;
  background-color: rgba(18, 26, 46, 0.82);
  background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.info-row { border-top-color: rgba(157, 242, 218, 0.06); }
.info-label { color: #8C9AB4; }
.info-value { color: #E6EEFC; }
.info-value-warn { color: #FFB74D; }
.hint { color: #8C9AB4; }
.err-text { color: #FFB0AA; }
.foot {
  background-color: rgba(10, 18, 36, 0.72);
  border-top-width: 1px;
  border-top-color: rgba(157, 242, 218, 0.10);
}
.foot-btn {
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.32);
  background-color: rgba(7, 11, 20, 0.4);
}
.foot-btn-txt { color: #9DF2DA; font-weight: bold; letter-spacing: 1px; }
.foot-btn-fill {
  background-color: #2BD4B0;
  background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.7);
}
.foot-btn-fill-txt { color: #06251F; }
</style>
