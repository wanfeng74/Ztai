<template>
  <ZPage title="软件更新" subtitle="UPDATE">
    <div class="upd">
      <div class="upd-main">
        <!-- 检查中 -->
        <div v-if="step === 'checking'" class="upd-center">
          <div class="upd-spinner"></div>
          <text class="upd-status">正在获取版本信息…</text>
        </div>

        <!-- 已是最新 -->
        <div v-if="step === 'latest'" class="upd-card-row">
          <ZCard class="upd-card" pad="md" glow="true">
            <text class="upd-card-label">当前版本</text>
            <text class="upd-card-ver">{{ currentTabs }}</text>
            <div class="upd-badge"><text class="upd-badge-txt">已是最新</text></div>
          </ZCard>
          <ZCard class="upd-side" pad="md">
            <text class="upd-side-title">没有可用更新</text>
            <text class="upd-side-desc">Ztai 会定期检查新版本；也可以手动刷新。</text>
            <div class="upd-actions">
              <ZBtn text="刷新" kind="ghost" @tap="refreshPage" />
            </div>
          </ZCard>
        </div>

        <!-- 发现更新 -->
        <div v-if="step === 'found'" class="upd-card-row">
          <ZCard class="upd-card" pad="md" glow="true">
            <text class="upd-card-label">发现新版本</text>
            <text class="upd-card-ver">{{ latestVersion }}</text>
            <text class="upd-card-sub">当前 {{ currentTabs }} · 更新后自动安装</text>
          </ZCard>
          <ZCard class="upd-side" pad="md">
            <div class="upd-row"><text class="upd-k">当前版本</text><text class="upd-v">{{ currentTabs }}</text></div>
            <div class="upd-row"><text class="upd-k">最新版本</text><text class="upd-v upd-v-hi">{{ latestVersion }}</text></div>
            <div class="upd-actions">
              <ZBtn text="下载更新" kind="solid" @tap="startDownload" />
              <ZBtn text="稍后" kind="ghost" @tap="refreshPage" />
            </div>
          </ZCard>
        </div>

        <!-- 下载中 -->
        <div v-if="step === 'downloading'" class="upd-center">
          <text class="upd-status">正在下载新版本…</text>
          <div class="upd-track"><div class="upd-bar" :style="{ width: fakeProgress + '%' }"></div></div>
          <text class="upd-sub">{{ fakeProgress }}% · {{ downloadFileName }}</text>
        </div>

        <!-- 准备安装 -->
        <div v-if="step === 'ready'" class="upd-center">
          <text class="upd-status">下载完成，可以安装了</text>
          <text class="upd-sub">{{ downloadFileName }}</text>
          <div class="upd-actions">
            <ZBtn text="立即安装" kind="solid" @tap="startInstall" />
          </div>
        </div>

        <!-- 安装中 -->
        <div v-if="step === 'installing'" class="upd-center">
          <div class="upd-spinner"></div>
          <text class="upd-status">正在安装，请稍候…</text>
        </div>
      </div>

      <div v-if="isError" class="upd-toast">
        <text class="upd-toast-txt">{{ errorMsg }}</text>
      </div>
    </div>
  </ZPage>
</template>

<script>
import ZPage from '../../ztai/ZPage.vue';
import ZCard from '../../ztai/ZCard.vue';
import ZBtn from '../../ztai/ZBtn.vue';
import { APP_VERSION_JSON_URL, createLegacyAppDownloadUrl } from '../../res/base.js';
import { nowVersion } from '../../res/version.js';

export default {
  components: { ZPage, ZCard, ZBtn },
  data() {
    return {
      currentTabs: nowVersion || '0.1',
      latestVersion: '',
      step: 'checking',
      downloadUrl: '', savedPath: '', downloadFileName: '',
      fakeProgress: 0, progressTimer: null,
      isError: false, errorMsg: '',
      bridge: null, Shell: null, Fetch: null
    };
  },
  mounted() {
    setTimeout(() => { this.initBridge(); this.checkUpdate(); }, 500);
  },
  beforeDestroy() { if (this.progressTimer) clearInterval(this.progressTimer); },
  methods: {
    initBridge() {
      try {
        let M = null; try { M = require('bridge'); } catch (e) {}
        if (!M && typeof bridge !== 'undefined') M = bridge;
        if (M) { this.bridge = M; this.Fetch = M.Fetch; this.Shell = M.Shell || (M.default && M.default.Shell) || M; }
      } catch (e) { this.error('环境加载失败'); }
    },
    error(msg) { this.isError = true; this.errorMsg = msg; setTimeout(() => { this.isError = false; }, 3000); },
    refreshPage() { this.checkUpdate(); },
    async checkUpdate() {
      if (!this.Fetch) this.initBridge();
      this.step = 'checking'; this.isError = false; this.fakeProgress = 0;
      try {
        const res = await this.Fetch.fetch(APP_VERSION_JSON_URL, { method: 'GET', timeout: 5000 });
        if (res.ok) {
          let json = JSON.parse(res.body || await res.text());
          if (json && json.version) {
            this.latestVersion = json.version;
            this.step = (this.latestVersion !== this.currentTabs) ? 'found' : 'latest';
          } else { this.step = 'latest'; this.error('版本信息无效'); }
        } else { this.step = 'latest'; this.error('请求失败'); }
      } catch (e) { this.step = 'latest'; this.error('网络连接超时'); }
    },
    startDownload() {
      if (!this.Shell) return;
      const fileName = `loli_v${this.latestVersion}.amr`;
      this.downloadFileName = fileName;
      this.downloadUrl = createLegacyAppDownloadUrl(fileName);
      this.savedPath = `/userdisk/Favorite/${fileName}`;
      this.step = 'downloading';
      this.fakeProgress = 0;
      this.progressTimer = setInterval(() => { if (this.fakeProgress < 95) this.fakeProgress += 2; }, 100);
      const cmd = `curl -k -L "${this.downloadUrl}" -o "${this.savedPath}"`;
      setTimeout(() => {
        try {
          this.Shell.exec(cmd);
          clearInterval(this.progressTimer);
          this.fakeProgress = 100;
          const check = this.Shell.exec(`ls -l "${this.savedPath}"`);
          const out = (typeof check === 'object' ? check.output : check) || '';
          if (out.indexOf(fileName) !== -1) { this.step = 'ready'; }
          else { this.error('文件未找到'); this.step = 'found'; }
        } catch (e) { this.error('下载出错'); this.step = 'found'; }
      }, 200);
    },
    startInstall() {
      if (!this.Shell) return;
      this.step = 'installing';
      try { this.Shell.exec(`miniapp_cli install "${this.savedPath}"`); }
      catch (e) { this.step = 'ready'; this.error('安装指令失败'); }
    }
  }
};
</script>

<style scoped>
.upd { flex: 1; flex-direction: column; padding: 14px 22px 16px 22px; }
.upd-main { flex: 1; justify-content: center; }
.upd-center { flex-direction: column; align-items: center; justify-content: center; }
.upd-card-row { flex-direction: row; justify-content: center; }
.upd-card { width: 220px; height: 150px; justify-content: center; margin-right: 16px; }
.upd-card-label { color: #8C9AB4; font-size: 11px; letter-spacing: 2px; }
.upd-card-ver { color: #9DF2DA; font-size: 34px; font-weight: bold; letter-spacing: 1px; margin-top: 6px; }
.upd-card-sub { color: #8C9AB4; font-size: 11px; margin-top: 6px; }
.upd-badge { margin-top: 10px; background-color: rgba(43, 212, 176, 0.16); border-width: 1px; border-color: rgba(43, 212, 176, 0.5); border-radius: 10px; padding: 2px 10px; align-self: flex-start; }
.upd-badge-txt { color: #3FD98B; font-size: 11px; font-weight: bold; }
.upd-side { width: 300px; height: 150px; justify-content: center; }
.upd-side-title { color: #E6EEFC; font-size: 17px; font-weight: bold; letter-spacing: 1px; }
.upd-side-desc { color: #8C9AB4; font-size: 11px; margin-top: 8px; lines: 2; }
.upd-row { flex-direction: row; justify-content: space-between; margin-bottom: 8px; }
.upd-k { color: #8C9AB4; font-size: 12px; }
.upd-v { color: #E6EEFC; font-size: 13px; font-weight: bold; }
.upd-v-hi { color: #9DF2DA; }
.upd-actions { flex-direction: row; margin-top: 12px; }
.upd-status { color: #E6EEFC; font-size: 17px; font-weight: bold; letter-spacing: 1px; }
.upd-sub { color: #8C9AB4; font-size: 11px; margin-top: 8px; }
.upd-track { width: 360px; height: 6px; border-radius: 3px; background-color: rgba(255, 255, 255, 0.12); margin-top: 14px; }
.upd-bar { height: 6px; border-radius: 3px; background-image: linear-gradient(90deg, #2BD4B0 0%, #9DF2DA 100%); }
.upd-spinner { width: 26px; height: 26px; border-radius: 13px; border-width: 3px; border-color: rgba(157, 242, 218, 0.85); margin-bottom: 12px; }
.upd-toast { position: absolute; bottom: 14px; left: 0; right: 0; align-items: center; }
.upd-toast-txt { background-color: rgba(255, 107, 97, 0.18); border-width: 1px; border-color: rgba(255, 107, 97, 0.5); color: #FFB0AA; font-size: 11px; padding: 4px 12px; border-radius: 10px; }
</style>
