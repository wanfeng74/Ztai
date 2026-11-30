<template>
  <div :class="['page-wrapper', 'anim-base', active ? 'anim-active' : '']">
    <slider class="vertical-slider" vertical="true" infinite="false" auto-play="false" show-indicators="false">
      <!-- 第一屏：时钟 -->
      <div class="slide-page">
        <div class="time-row">
          <div class="clock-wrapper">
            <div class="analog-clock">
              <div class="clock-face">
                <div v-for="i in 12" :key="'mark-' + i" class="clock-mark" :style="getMarkStyle(i)"></div>
                <div class="hand-container" :style="{ transform: 'rotate(' + hourDeg + 'deg)' }">
                  <div class="hand-bar hour-bar"></div>
                </div>
                <div class="hand-container" :style="{ transform: 'rotate(' + minuteDeg + 'deg)' }">
                  <div class="hand-bar minute-bar"></div>
                </div>
                <div class="hand-container" :style="{ transform: 'rotate(' + secondDeg + 'deg)' }">
                  <div class="hand-bar second-bar"></div>
                </div>
                <div class="clock-center-dot"></div>
              </div>
            </div>
          </div>
          <div class="time-info">
            <text class="time-huge">{{ currentClockText }}</text>
            <text class="date-large">{{ todayDateLabel }} {{ selectedWeekText }}</text>
          </div>
        </div>
        <div class="slide-hint">
          <text class="slide-hint-text">↑ 上滑查看秒表</text>
        </div>
      </div>

      <!-- 第二屏：秒表 -->
      <div class="slide-page">
        <div class="stopwatch-row">
          <div class="stopwatch-left-panel">
            <div class="stopwatch-time-row">
              <text class="stopwatch-main">{{ stopwatchMainText }}</text>
              <text class="stopwatch-fraction">.{{ stopwatchFractionText }}</text>
            </div>
            <text class="stopwatch-status">{{ stopwatchRunning ? '正在计时' : (stopwatchElapsed > 0 ? '已暂停' : '就绪') }}</text>
            <div class="stopwatch-btns">
              <div class="sw-btn" :class="stopwatchRunning ? 'sw-btn-stop' : 'sw-btn-start'" @click="toggleStopwatch">
                <text class="sw-btn-txt" :class="stopwatchRunning ? 'sw-btn-txt-stop' : 'sw-btn-txt-start'">{{ stopwatchRunning ? '停止' : '开始' }}</text>
              </div>
              <div class="sw-btn sw-btn-glass" @click="recordLap">
                <text class="sw-btn-txt sw-btn-txt-glass">计次</text>
              </div>
              <div class="sw-btn sw-btn-glass" @click="resetStopwatch">
                <text class="sw-btn-txt sw-btn-txt-glass">清零</text>
              </div>
            </div>
          </div>

          <div class="stopwatch-right-panel">
            <scroller class="lap-scroller" show-scrollbar="false" over-scroll="20" over-fling="20" @touchstart.stop @touchmove.stop @touchend.stop>
              <div v-if="laps.length === 0" class="empty-box-inline">
                <text class="empty-title-small">暂无计次</text>
              </div>
              <div v-for="lap in laps" :key="'lap-' + lap.id" class="lap-item">
                <text class="lap-no">Lap {{ lap.no }}</text>
                <text class="lap-delta">+{{ formatDuration(lap.delta, true) }}</text>
                <text class="lap-total">{{ formatDuration(lap.elapsed, true) }}</text>
              </div>
            </scroller>
          </div>
        </div>
        <div class="slide-hint">
          <text class="slide-hint-text">↑ 上滑查看倒计时</text>
        </div>
      </div>

      <!-- 第三屏：倒计时 -->
      <div class="slide-page">
        <div class="countdown-row">
          <div class="countdown-left-panel">
            <div class="countdown-display" @click="editCountdownTime">
              <text class="countdown-huge">{{ countdownText }}</text>
              <text v-if="!countdownRunning && countdownSetTime === 0" class="countdown-edit-hint">点击设置时间(分钟)</text>
            </div>
            
            <div class="countdown-status-wrapper" v-if="countdownSetTime > 0">
              <text class="countdown-status">{{ countdownRunning ? '正在倒计时...' : (countdownRemaining > 0 ? '已暂停' : '时间到') }}</text>
            </div>

            <div class="countdown-btns" v-if="countdownSetTime > 0">
              <div class="sw-btn" :class="countdownRunning ? 'sw-btn-stop' : 'sw-btn-start'" @click="toggleCountdown">
                <text class="sw-btn-txt" :class="countdownRunning ? 'sw-btn-txt-stop' : 'sw-btn-txt-start'">{{ countdownRunning ? '暂停' : (countdownRemaining > 0 && countdownRemaining < countdownSetTime * 1000 ? '继续' : '开始') }}</text>
              </div>
              <div class="sw-btn sw-btn-glass" @click="resetCountdown">
                <text class="sw-btn-txt sw-btn-txt-glass">取消</text>
              </div>
            </div>
          </div>
          
          <div class="countdown-right-panel">
            <div v-if="!countdownRunning && countdownRemaining === 0 && countdownSetTime === 0" class="countdown-presets">
              <div class="preset-btn" @click="setCountdown(60)"><text class="preset-txt">1分钟</text></div>
              <div class="preset-btn" @click="setCountdown(180)"><text class="preset-txt">3分钟</text></div>
              <div class="preset-btn" @click="setCountdown(300)"><text class="preset-txt">5分钟</text></div>
              <div class="preset-btn" @click="setCountdown(600)"><text class="preset-txt">10分钟</text></div>
              <div class="preset-btn" @click="setCountdown(1800)"><text class="preset-txt">30分钟</text></div>
              <div class="preset-btn" @click="setCountdown(3600)"><text class="preset-txt">1小时</text></div>
            </div>
          </div>
        </div>
      </div>
    </slider>
  </div>
</template>

<script>
import { openKeyboard } from '../../../res/base.js';

export default {
  name: 'TimePanel',
  props: {
    active: {
      type: Boolean,
      default: false
    }
  },
  data() {
    var now = new Date();
    return {
      todayKey: this.formatDateKey(now),
      todayDateLabel: this.formatShortDate(now),
      currentClockText: this.formatClock(now),
      hourDeg: 0,
      minuteDeg: 0,
      secondDeg: 0,
      stopwatchRunning: false,
      stopwatchBase: 0,
      stopwatchStartedAt: 0,
      stopwatchElapsed: 0,
      laps: [],
      lapSeed: 1,
      countdownRunning: false,
      countdownSetTime: 0,
      countdownRemaining: 0,
      countdownEndTime: 0,
      tickTimer: null
    };
  },
  computed: {
    selectedWeekText() {
      var date = this.parseDateKey(this.todayKey);
      return '星期' + this.getWeekText(date.getDay());
    },
    stopwatchMainText() {
      var text = this.formatDuration(this.stopwatchElapsed, true);
      return text.split('.')[0];
    },
    stopwatchFractionText() {
      var text = this.formatDuration(this.stopwatchElapsed, true);
      var parts = text.split('.');
      return parts[1] || '00';
    },
    countdownText() {
      if (this.countdownSetTime === 0 && this.countdownRemaining === 0) {
        return '00:00:00';
      }
      var totalSeconds = Math.ceil(this.countdownRemaining / 1000);
      var hours = Math.floor(totalSeconds / 3600);
      var minutes = Math.floor((totalSeconds % 3600) / 60);
      var seconds = totalSeconds % 60;
      
      var h = String(hours).padStart(2, '0');
      var m = String(minutes).padStart(2, '0');
      var s = String(seconds).padStart(2, '0');
      
      return h + ':' + m + ':' + s;
    }
  },
  created() {
    this.handleTick();
    if (this.active) this.startTickTimer();
  },
  watch: {
    active(newVal) {
      if (newVal) this.startTickTimer();
      else this.stopTickTimer();
    }
  },
  beforeDestroy() {
    this.stopTickTimer();
  },
  methods: {
    startTickTimer() {
      if (this.tickTimer) return;
      this.tickTimer = setInterval(this.handleTick, 200); // 50ms→200ms：20fps 驱动整组件重渲在弱 ARM 上太贵，秒级精度 200ms 足够
    },
    stopTickTimer() {
      if (this.tickTimer) { clearInterval(this.tickTimer); this.tickTimer = null; }
    },
    toast(message) {
      if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.toast === 'function') {
        $falcon.toast(String(message || ''));
      }
    },
    handleTick() {
      var now = new Date();
      this.todayKey = this.formatDateKey(now);
      this.todayDateLabel = this.formatShortDate(now);
      this.currentClockText = this.formatClock(now);

      var hours = now.getHours() % 12;
      var minutes = now.getMinutes();
      var seconds = now.getSeconds();
      var ms = now.getMilliseconds();

      this.hourDeg = (hours * 30) + (minutes * 0.5) + (seconds * (0.5 / 60));
      this.minuteDeg = (minutes * 6) + (seconds * 0.1);
      this.secondDeg = (seconds * 6) + (ms * 0.006);

      if (this.stopwatchRunning) {
        this.stopwatchElapsed = this.stopwatchBase + (Date.now() - this.stopwatchStartedAt);
      } else {
        this.stopwatchElapsed = this.stopwatchBase;
      }

      if (this.countdownRunning) {
        var remain = this.countdownEndTime - Date.now();
        if (remain <= 0) {
          this.countdownRemaining = 0;
          this.countdownRunning = false;
          this.toast('倒计时结束');
        } else {
          this.countdownRemaining = remain;
        }
      }
    },
    getMarkStyle(i) {
      var deg = i * 30;
      return { transform: 'rotate(' + deg + 'deg)' };
    },
    toggleStopwatch() {
      if (this.stopwatchRunning) this.pauseStopwatch();
      else this.startStopwatch();
    },
    startStopwatch() {
      this.stopwatchStartedAt = Date.now();
      this.stopwatchRunning = true;
    },
    pauseStopwatch() {
      if (!this.stopwatchRunning) return;
      this.stopwatchBase = this.stopwatchBase + (Date.now() - this.stopwatchStartedAt);
      this.stopwatchRunning = false;
    },
    resetStopwatch() {
      this.stopwatchRunning = false;
      this.stopwatchBase = 0;
      this.stopwatchStartedAt = 0;
      this.stopwatchElapsed = 0;
      this.laps = [];
    },
    recordLap() {
      if (!this.stopwatchRunning && this.stopwatchElapsed === 0) {
        this.toast('请先开始计时');
        return;
      }
      var elapsed = this.stopwatchRunning
        ? this.stopwatchBase + (Date.now() - this.stopwatchStartedAt)
        : this.stopwatchElapsed;
      var previousElapsed = this.laps.length > 0 ? this.laps[0].elapsed : 0;
      this.laps.unshift({
        id: this.lapSeed++,
        no: this.laps.length + 1,
        elapsed: elapsed,
        delta: elapsed - previousElapsed
      });
      this.stopwatchElapsed = elapsed;
    },
    setCountdown(seconds) {
      this.countdownSetTime = seconds;
      this.countdownRemaining = seconds * 1000;
    },
    async editCountdownTime() {
      if (this.countdownRunning) return;
      var input = await openKeyboard(String(Math.floor(this.countdownSetTime / 60)) || '');
      if (input === null) return;
      var mins = parseInt(input, 10);
      if (isNaN(mins) || mins <= 0) {
        this.toast('请输入有效的分钟数');
        return;
      }
      this.setCountdown(mins * 60);
    },
    toggleCountdown() {
      if (this.countdownRunning) {
        this.pauseCountdown();
      } else {
        if (this.countdownRemaining <= 0) {
           this.countdownRemaining = this.countdownSetTime * 1000;
        }
        this.startCountdown();
      }
    },
    startCountdown() {
      if (this.countdownSetTime <= 0) return;
      this.countdownEndTime = Date.now() + this.countdownRemaining;
      this.countdownRunning = true;
    },
    pauseCountdown() {
      this.countdownRunning = false;
    },
    resetCountdown() {
      this.countdownRunning = false;
      this.countdownSetTime = 0;
      this.countdownRemaining = 0;
    },
    formatDateKey(date) {
      return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    },
    parseDateKey(dateKey) {
      var parts = String(dateKey || '').split('-');
      var year = parseInt(parts[0], 10);
      var month = parseInt(parts[1], 10);
      var day = parseInt(parts[2], 10);
      if (isNaN(year) || isNaN(month) || isNaN(day)) return new Date();
      return new Date(year, month - 1, day);
    },
    getWeekText(day) {
      return ['日', '一', '二', '三', '四', '五', '六'][day] || '日';
    },
    formatClock(date) {
      return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0') + ':' + String(date.getSeconds()).padStart(2, '0');
    },
    formatShortDate(date) {
      return (date.getMonth() + 1) + '月' + date.getDate() + '日';
    },
    formatDuration(ms, withFraction) {
      var totalMs = Math.max(0, parseInt(ms || 0, 10));
      var totalSeconds = Math.floor(totalMs / 1000);
      var hours = Math.floor(totalSeconds / 3600);
      var minutes = Math.floor((totalSeconds % 3600) / 60);
      var seconds = totalSeconds % 60;
      var centiseconds = Math.floor((totalMs % 1000) / 10);
      var head = String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
      if (withFraction) return head + '.' + String(centiseconds).padStart(2, '0');
      return head;
    }
  }
};
</script>

<style scoped>
.page-wrapper {
  width: 100%;
  height: 100%;
}
.vertical-slider {
  width: 100%;
  height: 100%;
}
.slide-page {
  width: 100%;
  height: 100%;
  justify-content: center;
  align-items: center;
  padding: 42px 40px 24px 40px;
}
.time-row {
  flex-direction: row;
  align-items: center;
  width: 100%;
}
.clock-wrapper {
  width: 160px;
  height: 160px;
  justify-content: center;
  align-items: center;
  margin-right: 10px;
}
.analog-clock {
  width: 150px;
  height: 150px;
  border-radius: 75px;
  background-color: rgba(255, 255, 255, 0.03);
  border-width: 2px;
  border-color: rgba(255, 255, 255, 0.1);
  justify-content: center;
  align-items: center;
}
.clock-face {
  width: 120px;
  height: 120px;
  position: relative;
}
.clock-center-dot {
  width: 8px;
  height: 8px;
  border-radius: 8px;
  background-color: #2BD4B0;
  position: absolute;
  top: 56px;
  left: 56px;
  z-index: 20;
}
.clock-mark {
  position: absolute;
  width: 2px;
  height: 8px;
  background-color: rgba(255, 255, 255, 0.3);
  top: 2px;
  left: 59px;
  transform-origin: center 58px;
  border-radius: 1px;
}
.hand-container {
  position: absolute;
  top: 0;
  left: 0;
  width: 120px;
  height: 120px;
  transform-origin: 60px 60px;
}
.hand-bar {
  position: absolute;
  left: 50%;
  border-radius: 8px;
}
.hour-bar {
  width: 4px;
  height: 32px;
  margin-left: -2px;
  background-color: #F7FAFF;
  top: 28px;
}
.minute-bar {
  width: 3px;
  height: 42px;
  margin-left: -1.5px;
  background-color: rgba(255, 255, 255, 0.8);
  top: 18px;
}
.second-bar {
  width: 1.5px;
  height: 48px;
  margin-left: -0.75px;
  background-color: #FF6B61;
  top: 12px;
}
.time-info {
  flex: 1;
  justify-content: center;
  align-items: flex-end;
  padding-right: 10px;
}
.time-huge {
  color: #dcdde6;
  font-size: 64px;
  font-weight: 200;
  line-height: 72px;
  letter-spacing: -2px;
}
.date-large {
  color: rgba(255, 255, 255, 0.4);
  font-size: 18px;
  margin-top: 8px;
}
.slide-hint {
  position: absolute;
  bottom: 12px;
  left: 0;
  right: 0;
  align-items: center;
}
.slide-hint-text {
  color: rgba(255, 255, 255, 0.2);
  font-size: 10px;
}
.stopwatch-row {
  flex-direction: row;
  width: 100%;
  height: 100%;
  align-items: center;
}
.stopwatch-left-panel {
  width: 40%;
  justify-content: center;
  align-items: center;
}
.stopwatch-time-row {
  flex-direction: row;
  align-items: baseline;
  margin-bottom: 6px;
}
.stopwatch-main {
  color: #F7FAFF;
  font-size: 38px;
  font-weight: 200;
}
.stopwatch-fraction {
  color: #d2deeb;
  font-size: 20px;
  margin-left: 2px;
}
.stopwatch-status {
  color: rgba(255, 255, 255, 0.3);
  font-size: 12px;
  margin-bottom: 16px;
}
.stopwatch-btns {
  flex-direction: row;
  flex-wrap: wrap;
  justify-content: center;
}
.sw-btn {
  padding: 9px 16px;
  border-radius: 18px;
  margin: 4px;
  justify-content: center;
  align-items: center;
}
.sw-btn:active {
  opacity: 0.6;
}
.sw-btn-start {
  background-color: rgba(52, 199, 89, 0.15);
}
.sw-btn-stop {
  background-color: rgba(255, 69, 58, 0.15);
}
.sw-btn-glass {
  background-color: rgba(255, 255, 255, 0.08);
}
.sw-btn-txt {
  font-size: 15px;
  font-weight: 600;
}
.sw-btn-txt-start {
  color: #3FD98B;
}
.sw-btn-txt-stop {
  color: #FF6B61;
}
.sw-btn-txt-glass {
  color: rgba(255, 255, 255, 0.6);
}
.stopwatch-right-panel {
  width: 60%;
  height: 100%;
  padding-left: 14px;
  border-left-width: 1px;
  border-left-color: rgba(255, 255, 255, 0.06);
}
.lap-scroller {
  width: 100%;
  height: 100%;
  padding-top: 14px;
  padding-bottom: 14px;
  padding-left: 14px;
  padding-right: 14px;
}
.empty-box-inline {
  padding: 30px 0;
  align-items: center;
  width: 100%;
}
.empty-title-small {
  color: rgba(255, 255, 255, 0.25);
  font-size: 12px; font-weight: bold; letter-spacing: 1px;}
.lap-item {
  flex-direction: row;
  align-items: center;
  padding: 9px 0;
  border-bottom-width: 1px;
  border-bottom-color: rgba(255, 255, 255, 0.04);
  width: 100%;
}
.lap-no {
  color: #F7FAFF;
  font-size: 13px;
  font-weight: 500;
  width: 50px;
}
.lap-delta {
  color: rgba(255, 255, 255, 0.3);
  font-size: 11px;
  flex: 1;
}
.lap-total {
  color: #a8b8be;
  font-size: 13px;
  font-weight: 600;
}
.countdown-row {
  flex-direction: row;
  width: 100%;
  height: 100%;
  align-items: center;
}
.countdown-left-panel {
  width: 45%;
  justify-content: center;
  align-items: center;
}
.countdown-right-panel {
  width: 55%;
  height: 100%;
  justify-content: center;
  align-items: center;
  border-left-width: 1px;
  border-left-color: rgba(255, 255, 255, 0.06);
}
.countdown-display {
  align-items: center;
  justify-content: center;
}
.countdown-display:active {
  opacity: 0.7;
}
.countdown-huge {
  color: #F7FAFF;
  font-size: 56px;
  font-weight: 200;
  line-height: 64px;
  letter-spacing: -1px;
}
.countdown-edit-hint {
  color: rgba(255, 255, 255, 0.3);
  font-size: 11px;
  margin-top: 8px;
}
.countdown-presets {
  flex-direction: row;
  flex-wrap: wrap;
  justify-content: center;
  width: 100%;
  padding: 0 10px;
}
.preset-btn {
  width: 68px;
  height: 34px;
  border-radius: 18px;
  background-color: rgba(255, 255, 255, 0.08);
  justify-content: center;
  align-items: center;
  margin: 6px;
}
.preset-btn:active {
  opacity: 0.6;
}
.preset-txt {
  color: rgba(255, 255, 255, 0.8);
  font-size: 13px;
}
.countdown-status-wrapper {
  height: 24px;
  justify-content: center;
  align-items: center;
  margin-top: 10px;
  margin-bottom: 12px;
}
.countdown-status {
  color: rgba(255, 255, 255, 0.4);
  font-size: 12px;
}
.countdown-btns {
  flex-direction: row;
  justify-content: center;
}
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
/* ===== Ztai TimePanel v2 ===== */
.page-wrapper {
  width: 100%;
  height: 100%;
  position: relative;
  flex-direction: column;
  background-color: #0A1222;
}
.vertical-slider {
  width: 100%;
  height: 100%;
}
.slide-page {
  width: 100%;
  height: 100%;
  justify-content: center;
  align-items: center;
  padding: 40px 36px 22px 36px;
}
.analog-clock {
  background-color: #101C33;
  border-color: rgba(157, 242, 218, 0.16);
}
.clock-center-dot {
  background-color: #2BD4B0;
}
.clock-mark {
  background-color: rgba(157, 242, 218, 0.28);
}
.hour-bar {
  background-color: #E6EEFC;
}
.minute-bar {
  background-color: #9DF2DA;
}
.second-bar {
  background-color: #FF6B61;
}
.time-huge {
  color: #E6EEFC;
}
.date-large {
  color: #8C9AB4;
}
.slide-hint-text {
  color: #33415C;
}
.stopwatch-row {
  width: 100%;
  align-items: center;
}
.stopwatch-left-panel {
  width: 40%;
  justify-content: center;
  align-items: center;
}
.stopwatch-main {
  color: #E6EEFC;
}
.stopwatch-fraction {
  color: #9DF2DA;
}
.stopwatch-status {
  color: #5E6E8C;
}
.sw-btn {
  border-radius: 16px;
  border-width: 1px;
}
.sw-btn-start {
  background-color: rgba(43, 212, 176, 0.14);
  border-color: rgba(43, 212, 176, 0.34);
}
.sw-btn-stop {
  background-color: rgba(255, 107, 97, 0.14);
  border-color: rgba(255, 107, 97, 0.34);
}
.sw-btn-glass {
  background-color: #14233F;
  border-color: rgba(157, 242, 218, 0.10);
}
.sw-btn-txt {
  font-size: 14px;
  font-weight: bold;
  letter-spacing: 1px;
}
.sw-btn-txt-start {
  color: #3FD98B;
}
.sw-btn-txt-stop {
  color: #FF6B61;
}
.sw-btn-txt-glass {
  color: #8C9AB4;
}
.stopwatch-right-panel {
  width: 60%;
  height: 100%;
  padding-left: 14px;
  border-left-width: 1px;
  border-left-color: rgba(157, 242, 218, 0.08);
}
.lap-scroller {
  width: 100%;
  height: 100%;
  padding-top: 12px;
  padding-bottom: 12px;
  padding-left: 14px;
  padding-right: 14px;
}
.empty-title-small {
  color: #5E6E8C;
}
.lap-item {
  border-bottom-color: rgba(157, 242, 218, 0.07);
}
.lap-no {
  color: #E6EEFC;
}
.lap-delta {
  color: #5E6E8C;
}
.lap-total {
  color: #9DF2DA;
}
.countdown-row {
  width: 100%;
  align-items: center;
}
.countdown-left-panel {
  width: 45%;
  justify-content: center;
  align-items: center;
}
.countdown-right-panel {
  width: 55%;
  height: 100%;
  justify-content: center;
  align-items: center;
  border-left-width: 1px;
  border-left-color: rgba(157, 242, 218, 0.08);
}
.countdown-huge {
  color: #E6EEFC;
}
.countdown-edit-hint {
  color: #5E6E8C;
}
.preset-btn {
  width: 64px;
  height: 32px;
  border-radius: 16px;
  background-color: #14233F;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
}
.preset-btn:active {
  background-color: #1B2745;
}
.preset-txt {
  color: #8C9AB4;
  font-size: 12px;
  letter-spacing: 1px;
}
.countdown-status {
  color: #5E6E8C;
}
</style>
