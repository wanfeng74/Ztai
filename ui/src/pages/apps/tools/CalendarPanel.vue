<template>
  <div :class="['page-wrapper', 'anim-base', active ? 'anim-active' : '']">
    <scroller class="page-scroller" show-scrollbar="false" over-scroll="30" over-fling="30">
      <div class="page-content page-content-calendar">
        <div class="calendar-header">
          <div>
            <text class="calendar-title">{{ monthTitle }}</text>
            <text class="calendar-brand">ZTAI · CALENDAR</text>
          </div>
          <div class="calendar-switch">
            <text class="calendar-switch-btn" @click="prevMonth">‹</text>
            <text class="calendar-switch-btn" @click="goToday">今</text>
            <text class="calendar-switch-btn" @click="nextMonth">›</text>
          </div>
        </div>

        <div class="calendar-week-row">
          <text v-for="week in weekLabels" :key="week" class="calendar-week-cell">{{ week }}</text>
        </div>

        <div v-for="(row, rowIndex) in calendarRows" :key="'week-row-' + rowIndex" class="calendar-row">
          <div
            v-for="(cell, colIndex) in row"
            :key="cell.key || ('blank-' + rowIndex + '-' + colIndex)"
            class="calendar-cell"
            :class="{
              'calendar-cell-muted': !cell.currentMonth,
              'calendar-cell-selected': cell.key === selectedDateKey,
              'calendar-cell-today': cell.key === todayKey
            }"
            @click="cell.day ? selectCalendarCell(cell) : null"
          >
            <text class="calendar-day" :class="{ 'calendar-day-muted': !cell.currentMonth, 'calendar-day-holiday': cell.holiday && cell.currentMonth }">{{ cell.day || '' }}</text>
            <text v-if="cell.holiday && cell.currentMonth" class="calendar-holiday-label">{{ cell.holidayShort }}</text>
          </div>
        </div>

        <div class="calendar-detail-bar">
          <text class="calendar-detail-date">{{ selectedDateLabel }} {{ selectedWeekText }}</text>
          <text v-if="selectedHolidayName" class="calendar-detail-holiday">{{ selectedHolidayName }}</text>
        </div>
      </div>
    </scroller>
  </div>
</template>

<script>
var STORAGE_KEY = 'tyc/calendar_panel_state';
var LEGACY_KEY = 'tyc/index_toolbox_panel_state';

var HOLIDAYS = {
  '01-01': { name: '元旦', short: '元旦' },
  '02-14': { name: '情人节', short: '情人' },
  '03-08': { name: '妇女节', short: '妇女' },
  '03-12': { name: '植树节', short: '植树' },
  '04-05': { name: '清明节', short: '清明' },
  '05-01': { name: '劳动节', short: '劳动' },
  '05-04': { name: '青年节', short: '青年' },
  '06-01': { name: '儿童节', short: '儿童' },
  '07-01': { name: '建党节', short: '建党' },
  '08-01': { name: '建军节', short: '建军' },
  '09-10': { name: '教师节', short: '教师' },
  '10-01': { name: '国庆节', short: '国庆' },
  '10-02': { name: '国庆节', short: '国庆' },
  '10-03': { name: '国庆节', short: '国庆' },
  '12-25': { name: '圣诞节', short: '圣诞' }
};

var LUNAR_HOLIDAYS = {
  '2024-02-10': { name: '除夕', short: '除夕' },
  '2024-02-11': { name: '春节', short: '春节' },
  '2024-02-12': { name: '春节', short: '初二' },
  '2024-02-24': { name: '元宵节', short: '元宵' },
  '2024-06-10': { name: '端午节', short: '端午' },
  '2024-09-17': { name: '中秋节', short: '中秋' },
  '2025-01-28': { name: '除夕', short: '除夕' },
  '2025-01-29': { name: '春节', short: '春节' },
  '2025-01-30': { name: '春节', short: '初二' },
  '2025-02-12': { name: '元宵节', short: '元宵' },
  '2025-04-04': { name: '清明节', short: '清明' },
  '2025-05-31': { name: '端午节', short: '端午' },
  '2025-10-06': { name: '中秋节', short: '中秋' },
  '2026-02-16': { name: '除夕', short: '除夕' },
  '2026-02-17': { name: '春节', short: '春节' },
  '2026-03-03': { name: '元宵节', short: '元宵' },
  '2026-04-05': { name: '清明节', short: '清明' },
  '2026-06-19': { name: '端午节', short: '端午' },
  '2026-09-25': { name: '中秋节', short: '中秋' }
};

function getHolidayInfo(dateKey) {
  if (LUNAR_HOLIDAYS[dateKey]) return LUNAR_HOLIDAYS[dateKey];
  var mmdd = dateKey.substring(5);
  if (HOLIDAYS[mmdd]) return HOLIDAYS[mmdd];
  return null;
}

export default {
  name: 'CalendarPanel',
  props: {
    active: {
      type: Boolean,
      default: false
    }
  },
  data() {
    var now = new Date();
    return {
      calendarNotes: {},
      selectedDateKey: this.formatDateKey(now),
      currentMonthYear: now.getFullYear(),
      currentMonthMonth: now.getMonth(),
      todayKey: this.formatDateKey(now),
      todayUpdateTimer: null
    };
  },
  computed: {
    weekLabels() {
      return ['日', '一', '二', '三', '四', '五', '六'];
    },
    monthTitle() {
      return this.currentMonthYear + '年' + (this.currentMonthMonth + 1) + '月';
    },
    selectedDateLabel() {
      var date = this.parseDateKey(this.selectedDateKey);
      return (date.getMonth() + 1) + '月' + date.getDate() + '日';
    },
    selectedWeekText() {
      var date = this.parseDateKey(this.selectedDateKey);
      return '星期' + this.getWeekText(date.getDay());
    },
    selectedHolidayName() {
      var info = getHolidayInfo(this.selectedDateKey);
      return info ? info.name : '';
    },
    calendarCells() {
      var cells = [];
      var firstDate = new Date(this.currentMonthYear, this.currentMonthMonth, 1);
      var firstDay = firstDate.getDay();
      var monthDayCount = this.getDaysInMonth(this.currentMonthYear, this.currentMonthMonth);
      var prevMonthLastDay = this.getDaysInMonth(this.currentMonthYear, this.currentMonthMonth - 1);
      var total = 42;
      var nextDayNum = 1;
      var i;

      for (i = 0; i < firstDay; i++) {
        var prevDay = prevMonthLastDay - firstDay + i + 1;
        var prevDate = new Date(this.currentMonthYear, this.currentMonthMonth - 1, prevDay);
        var prevKey = this.formatDateKey(prevDate);
        var prevHoliday = getHolidayInfo(prevKey);
        cells.push({ day: prevDay, key: prevKey, currentMonth: false, holiday: !!prevHoliday, holidayShort: prevHoliday ? prevHoliday.short : '' });
      }

      for (i = 1; i <= monthDayCount; i++) {
        var curDate = new Date(this.currentMonthYear, this.currentMonthMonth, i);
        var curKey = this.formatDateKey(curDate);
        var curHoliday = getHolidayInfo(curKey);
        cells.push({ day: i, key: curKey, currentMonth: true, holiday: !!curHoliday, holidayShort: curHoliday ? curHoliday.short : '' });
      }

      while (cells.length < total) {
        var nextDate = new Date(this.currentMonthYear, this.currentMonthMonth + 1, nextDayNum);
        var nextKey = this.formatDateKey(nextDate);
        var nextHoliday = getHolidayInfo(nextKey);
        cells.push({ day: nextDayNum, key: nextKey, currentMonth: false, holiday: !!nextHoliday, holidayShort: nextHoliday ? nextHoliday.short : '' });
        nextDayNum++;
      }

      return cells;
    },
    calendarRows() {
      var rows = [];
      for (var i = 0; i < this.calendarCells.length; i += 7) {
        rows.push(this.calendarCells.slice(i, i + 7));
      }
      return rows;
    }
  },
  created() {
    this.initDbase();
    this.loadState();
    if (this.active) this.startTodayTimer();
  },
  watch: {
    active(newVal) {
      if (newVal) {
        this.todayKey = this.formatDateKey(new Date());
        this.startTodayTimer();
      } else {
        this.stopTodayTimer();
      }
    }
  },
  beforeDestroy() {
    this.stopTodayTimer();
  },
  methods: {
    startTodayTimer() {
      if (this.todayUpdateTimer) return;
      this.todayUpdateTimer = setInterval(() => {
        this.todayKey = this.formatDateKey(new Date());
      }, 60000);
    },
    stopTodayTimer() {
      if (this.todayUpdateTimer) {
        clearInterval(this.todayUpdateTimer);
        this.todayUpdateTimer = null;
      }
    },
    initDbase() {
      try {
        var M = null;
        if (typeof bridge !== 'undefined') M = bridge;
        if (!M) { try { M = require('bridge'); } catch(e) {} }
        if (M) {
          var actualM = M.default ? M.default : M;
          this.$Dbase = actualM.Datas || actualM.Dbase || actualM;
        }
      } catch (e) {}
    },
    loadState() {
      if (!this.$Dbase) return;
      try {
        var saved = this.$Dbase.read(STORAGE_KEY);
        if (!saved) {
          saved = this.$Dbase.read(LEGACY_KEY);
        }
        if (saved && typeof saved === 'object') {
          if (saved.calendarNotes && typeof saved.calendarNotes === 'object') this.calendarNotes = saved.calendarNotes;
          if (saved.selectedDateKey) this.selectedDateKey = saved.selectedDateKey;
          if (typeof saved.currentMonthYear === 'number') this.currentMonthYear = saved.currentMonthYear;
          if (typeof saved.currentMonthMonth === 'number') this.currentMonthMonth = saved.currentMonthMonth;
        }
      } catch (e) {}
    },
    saveState() {
      if (!this.$Dbase) return;
      try {
        this.$Dbase.write(STORAGE_KEY, {
          calendarNotes: this.calendarNotes,
          selectedDateKey: this.selectedDateKey,
          currentMonthYear: this.currentMonthYear,
          currentMonthMonth: this.currentMonthMonth
        });
      } catch (e) {}
    },
    prevMonth() {
      var next = new Date(this.currentMonthYear, this.currentMonthMonth - 1, 1);
      this.currentMonthYear = next.getFullYear();
      this.currentMonthMonth = next.getMonth();
      this.saveState();
    },
    nextMonth() {
      var next = new Date(this.currentMonthYear, this.currentMonthMonth + 1, 1);
      this.currentMonthYear = next.getFullYear();
      this.currentMonthMonth = next.getMonth();
      this.saveState();
    },
    goToday() {
      var now = new Date();
      this.currentMonthYear = now.getFullYear();
      this.currentMonthMonth = now.getMonth();
      this.selectedDateKey = this.formatDateKey(now);
      this.saveState();
    },
    selectCalendarCell(cell) {
      this.selectedDateKey = cell.key;
      var date = this.parseDateKey(cell.key);
      this.currentMonthYear = date.getFullYear();
      this.currentMonthMonth = date.getMonth();
      this.saveState();
    },
    getDaysInMonth(year, month) {
      return new Date(year, month + 1, 0).getDate();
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
    }
  }
};
</script>

<style scoped>
.page-wrapper {
  width: 100%;
  height: 100%;
}
.page-scroller {
  width: 100%;
  height: 100%;
}
.page-content {
  padding: 42px 20px 28px 20px;
  width: 100%;
}
.page-content-calendar {
  padding: 42px 16px 28px 16px;
}
.calendar-header {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
}
.calendar-title {
  color: #F7FAFF;
  font-size: 20px;
  font-weight: bold; letter-spacing: 1px;}
.calendar-switch {
  flex-direction: row;
  align-items: center;
}
.calendar-switch-btn {
  width: 30px;
  height: 30px;
  line-height: 30px;
  text-align: center;
  color: #F7FAFF;
  font-size: 16px;
  border-radius: 18px;
  background-color: rgba(255, 255, 255, 0.08);
  margin-left: 6px;
}
.calendar-switch-btn:active {
  opacity: 0.6;
}
.calendar-week-row {
  flex-direction: row;
  margin-bottom: 8px;
}
.calendar-week-cell {
  width: 14.285%;
  text-align: center;
  color: rgba(255, 255, 255, 0.45);
  font-size: 14px;
}
.calendar-row {
  flex-direction: row;
}
.calendar-cell {
  width: 14.285%;
  height: 60px;
  justify-content: center;
  align-items: center;
  border-radius: 14px;
  margin-bottom: 2px;
}
.calendar-cell:active {
  opacity: 0.6;
}
.calendar-cell-muted {
  opacity: 0.3;
}
.calendar-cell-today {
  border-width: 1.5px;
  border-color: rgba(10, 132, 255, 0.7);
}
.calendar-cell-selected {
  background-color: rgba(10, 132, 255, 0.2);
}
.calendar-day {
  color: #F7FAFF;
  font-size: 18px;
  font-weight: 500;
}
.calendar-day-muted {
  color: rgba(255, 255, 255, 0.3);
}
.calendar-day-holiday {
  color: #FF6B61;
}
.calendar-holiday-label {
  color: #FFB74D;
  font-size: 11px;
  margin-top: 2px;
}
.calendar-detail-bar {
  margin-top: 14px;
  padding: 12px 16px;
  background-color: rgba(255, 255, 255, 0.04);
  border-radius: 14px;
  flex-direction: row;
  align-items: center;
}
.calendar-detail-date {
  color: rgba(255, 255, 255, 0.6);
  font-size: 14px;
  flex: 1;
}
.calendar-detail-holiday {
  color: #FFB74D;
  font-size: 14px;
  font-weight: bold;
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
/* ===== Ztai CalendarPanel v2 ===== */
.page-wrapper {
  width: 100%;
  height: 100%;
  position: relative;
  flex-direction: column;
  background-color: #0A1222;
}
.page-scroller {
  flex: 1;
  width: 100%;
  height: 100%;
}
.page-content {
  padding: 38px 16px 20px 16px;
  width: 100%;
}
.page-content-calendar {
  padding: 38px 16px 20px 16px;
}
.calendar-header {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}
.calendar-title {
  color: #E6EEFC;
  font-size: 20px;
  font-weight: bold;
  letter-spacing: 2px;
}
.calendar-brand {
  color: #2BD4B0;
  font-size: 9px;
  font-weight: bold;
  letter-spacing: 2px;
  margin-top: 3px;
}
.calendar-switch {
  flex-direction: row;
  align-items: center;
}
.calendar-switch-btn {
  width: 28px;
  height: 28px;
  line-height: 28px;
  text-align: center;
  color: #9DF2DA;
  font-size: 15px;
  border-radius: 14px;
  background-color: #14233F;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.14);
  margin-left: 6px;
}
.calendar-switch-btn:active {
  opacity: 0.75;
  background-color: #1B2745;
}
.calendar-week-row {
  flex-direction: row;
  margin-bottom: 6px;
}
.calendar-week-cell {
  width: 14.285%;
  text-align: center;
  color: #5E6E8C;
  font-size: 11px;
  letter-spacing: 1px;
}
.calendar-row {
  flex-direction: row;
}
.calendar-cell {
  width: 14.285%;
  height: 54px;
  justify-content: center;
  align-items: center;
  border-radius: 12px;
  margin-bottom: 3px;
}
.calendar-cell:active {
  opacity: 0.75;
}
.calendar-cell-muted {
  opacity: 0.28;
}
.calendar-cell-today {
  border-width: 1px;
  border-color: rgba(43, 212, 176, 0.62);
}
.calendar-cell-selected {
  background-color: rgba(43, 212, 176, 0.16);
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.34);
}
.calendar-day {
  color: #E6EEFC;
  font-size: 16px;
  font-weight: 500;
}
.calendar-day-muted {
  color: #5E6E8C;
}
.calendar-day-holiday {
  color: #FF6B61;
}
.calendar-holiday-label {
  color: #FFB74D;
  font-size: 9px;
  margin-top: 1px;
}
.calendar-detail-bar {
  margin-top: 12px;
  padding: 10px 14px;
  background-color: #14233F;
  border-radius: 14px;
  border-width: 1px;
  border-color: rgba(157, 242, 218, 0.10);
  flex-direction: row;
  align-items: center;
}
.calendar-detail-date {
  color: #8C9AB4;
  font-size: 12px;
  flex: 1;
}
.calendar-detail-holiday {
  color: #FFB74D;
  font-size: 12px;
  font-weight: bold;
}
</style>
