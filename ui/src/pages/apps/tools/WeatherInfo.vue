<template>
  <div class="weather-container">
    <div v-if="loading" class="loading-box">
      <text :class="['loading-text', loadingAnim ? 'loading-pulse' : '']">{{ loadingMsg }}</text>
    </div>
    <div v-else-if="error" class="error-box">
      <text class="error-text">{{ error }}</text>
      <div class="retry-btn" @click="fetchData">
        <text class="retry-text">重试</text>
      </div>
    </div>
    <div v-else class="weather-box">
      <slider class="weather-slider" vertical="true" infinite="false" auto-play="false" show-indicators="false" @change="onSliderChange">
        
        <!-- Current Weather Panel -->
        <div class="slide-page">
          <div class="panel current-panel">
            <div :class="['left-panel', 'anim-base', showAnim ? 'anim-active' : '']">
              <text class="weather-brand">ZTAI · WEATHER</text>
              <text class="city-text">{{ city }}</text>
              <text class="time-text">{{ currentTime }}</text>
              <div class="today-range">
                <text class="today-high">↑ {{ todayHigh }}°</text>
                <text class="today-low">↓ {{ todayLow }}°</text>
              </div>
            </div>
            <div :class="['right-panel', 'anim-base', showAnim ? 'anim-active' : '']">
              <div class="temp-box">
                <text class="temp-text">{{ temperature }}</text>
                <text class="unit-text">°C</text>
              </div>
              <text class="wind-text">风速: {{ windSpeed }} km/h</text>
              <text class="desc-text">{{ weatherDesc }}</text>
            </div>
          </div>
        </div>

        <!-- 24 Hour Forecast Panel -->
        <div class="slide-page">
          <div :class="['panel', 'hourly-panel', 'anim-base', showAnim ? 'anim-active' : '']">
            <text class="panel-title">24小时预报</text>
            <scroller class="hourly-scroller" scroll-direction="horizontal">
              <div class="chart-container">
                <!-- Background items for grid and labels -->
                <div class="hourly-item" v-for="(hour, index) in hourlyData" :key="'bg'+index">
                  <text class="hourly-time">{{ hour.time }}</text>
                  <text class="hourly-desc">{{ hour.desc }}</text>
                </div>
                <canvas ref="hourlyCanvas" class="hourly-canvas" width="3240" height="190"></canvas>
              </div>
            </scroller>
          </div>
        </div>

        <!-- 7 Days Forecast Panel -->
        <div class="slide-page">
          <div :class="['panel', 'daily-panel', 'anim-base', showAnim ? 'anim-active' : '']">
            <text class="panel-title">7天预报</text>
            <scroller class="daily-scroller" scroll-direction="horizontal">
              <div class="chart-container">
                <!-- Background items for grid and labels -->
                <div class="daily-item" v-for="(day, index) in dailyData" :key="'bg'+index">
                  <text class="daily-date">{{ day.date }}</text>
                  <text class="daily-desc">{{ day.desc }}</text>
                </div>
                <canvas ref="dailyCanvas" class="daily-canvas" width="945" height="190"></canvas>
              </div>
            </scroller>
          </div>
        </div>

      </slider>
    </div>
  </div>
</template>

<script>
import { getGeoByIp, getWeather } from './api.js'

function formatTime() {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function formatHour(isoString) {
  const date = new Date(isoString);
  return String(date.getHours()).padStart(2, '0') + ':00';
}

function formatDate(isoString) {
  const date = new Date(isoString);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function getWeatherDescription(code) {
  const codes = {
    0: '晴',
    1: '大部晴朗',
    2: '多云',
    3: '阴',
    45: '雾',
    48: '雾淞',
    51: '毛毛雨',
    53: '细雨',
    55: '大毛毛雨',
    61: '小雨',
    63: '雨',
    65: '大雨',
    71: '小雪',
    73: '雪',
    75: '大雪',
    95: '雷阵雨'
  };
  return codes[code] || '未知';
}

export default {
  name: "WeatherInfo",
  props: {
    active: {
      type: Boolean,
      default: false
    }
  },
  data() {
    return {
      loading: true,
      loadingMsg: '定位中...',
      error: '',
      city: '',
      region: '',
      country: '',
      temperature: '--',
      windSpeed: '--',
      weatherDesc: '--',
      maxTemp: '--',
      todayHigh: '--',
      todayLow: '--',
      currentTime: formatDate(new Date()) + ' ' + formatTime(),
      timer: null,
      pulseTimer: null,
      hourlyData: [],
      dailyData: [],
      loadingAnim: false,
      showAnim: false
    };
  },
  watch: {
    active(newVal) {
      if (newVal) {
        // Trigger animation when becoming active
        this.showAnim = false;
        this.$nextTick(() => {
          setTimeout(() => {
            this.showAnim = true;
          }, 50);
        });
        this.startWeatherTimers();
      } else {
        this.showAnim = false;
        this.stopWeatherTimers();
      }
    }
  },
  mounted() {
    this.fetchData();
    if (this.active) this.startWeatherTimers();
  },
  destroyed() {
    this.stopWeatherTimers();
  },
  methods: {
    startWeatherTimers() {
      if (this.timer) return;
      this.timer = setInterval(() => {
        this.currentTime = formatDate(new Date()) + ' ' + formatTime();
      }, 60000);
      this.pulseTimer = setInterval(() => {
        this.loadingAnim = !this.loadingAnim;
      }, 800);
    },
    stopWeatherTimers() {
      if (this.timer) { clearInterval(this.timer); this.timer = null; }
      if (this.pulseTimer) { clearInterval(this.pulseTimer); this.pulseTimer = null; }
    },
    onSliderChange(e) {
      this.showAnim = false;
      this.$nextTick(() => {
        setTimeout(() => {
          this.showAnim = true;
        }, 50);
      });
    },
    drawHourlyChart() {
      if (!this.$refs.hourlyCanvas || this.hourlyData.length === 0) return;
      
      const canvas = this.$refs.hourlyCanvas;
      const ctx = typeof createCanvasContext === 'function' ? createCanvasContext(canvas) : canvas.getContext('2d');
      
      const width = 24 * 135;
      const height = 190;
      
      ctx.clearRect(0, 0, width, height);
      
      const temps = this.hourlyData.map(h => h.temp);
      let maxTemp = Math.max(...temps);
      let minTemp = Math.min(...temps);
      const padding = Math.max(3, (maxTemp - minTemp) * 0.4);
      maxTemp += padding;
      minTemp -= padding;
      const tempRange = maxTemp - minTemp === 0 ? 10 : maxTemp - minTemp;
      
      const chartTop = 85;
      const chartBottom = 170;
      const chartHeight = chartBottom - chartTop;
      
      // Draw grid lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const y = chartTop + (chartHeight / 4) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      
      // Draw line
      ctx.beginPath();
      ctx.strokeStyle = '#818cf8';
      ctx.lineWidth = 2;
      
      this.hourlyData.forEach((hour, i) => {
        const x = i * 135 + 60;
        const normalizedTemp = (hour.temp - minTemp) / tempRange;
        const y = chartBottom - (normalizedTemp * chartHeight);
        
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      
      ctx.stroke();
      
      // Draw points and labels
      ctx.textAlign = 'center';
      ctx.font = 'normal normal 22px';
      
      this.hourlyData.forEach((hour, i) => {
        const x = i * 135 + 60;
        const normalizedTemp = (hour.temp - minTemp) / tempRange;
        const y = chartBottom - (normalizedTemp * chartHeight);
        
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, 2 * Math.PI);
        ctx.fillStyle = '#1a1a3e';
        ctx.fill();
        ctx.strokeStyle = '#818cf8';
        ctx.lineWidth = 2;
        ctx.stroke();
        
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(`${hour.temp}°`, x, y - 18);
      });
    },
    
    drawDailyChart() {
      if (!this.$refs.dailyCanvas || this.dailyData.length === 0) return;
      
      const canvas = this.$refs.dailyCanvas;
      const ctx = typeof createCanvasContext === 'function' ? createCanvasContext(canvas) : canvas.getContext('2d');
      
      const width = 7 * 135;
      const height = 190;
      
      ctx.clearRect(0, 0, width, height);
      
      const maxTemps = this.dailyData.map(d => d.maxTemp);
      const minTemps = this.dailyData.map(d => d.minTemp);
      
      let absoluteMax = Math.max(...maxTemps);
      let absoluteMin = Math.min(...minTemps);
      const padding = Math.max(3, (absoluteMax - absoluteMin) * 0.4);
      absoluteMax += padding;
      absoluteMin -= padding;
      const tempRange = absoluteMax - absoluteMin === 0 ? 10 : absoluteMax - absoluteMin;
      
      const chartTop = 85;
      const chartBottom = 170;
      const chartHeight = chartBottom - chartTop;
      
      // Grid lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 4; i++) {
        const y = chartTop + (chartHeight / 4) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
      
      // Draw max temp line
      ctx.beginPath();
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 2;
      
      this.dailyData.forEach((day, i) => {
        const x = i * 135 + 60;
        const normalizedTemp = (day.maxTemp - absoluteMin) / tempRange;
        const y = chartBottom - (normalizedTemp * chartHeight);
        
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();
      
      // Draw min temp line
      ctx.beginPath();
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2;
      
      this.dailyData.forEach((day, i) => {
        const x = i * 135 + 60;
        const normalizedTemp = (day.minTemp - absoluteMin) / tempRange;
        const y = chartBottom - (normalizedTemp * chartHeight);
        
        if (i === 0) {
          ctx.moveTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();
      
      ctx.textAlign = 'center';
      
      this.dailyData.forEach((day, i) => {
        const x = i * 135 + 60;
        
        const normMax = (day.maxTemp - absoluteMin) / tempRange;
        const yMax = chartBottom - (normMax * chartHeight);
        
        ctx.beginPath();
        ctx.arc(x, yMax, 4, 0, 2 * Math.PI);
        ctx.fillStyle = '#1a1a3e';
        ctx.fill();
        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = 2;
        ctx.stroke();
        
        ctx.fillStyle = '#f1f5f9';
        ctx.font = 'normal normal 24px';
        ctx.fillText(`${day.maxTemp}°`, x, yMax - 18);
        
        const normMin = (day.minTemp - absoluteMin) / tempRange;
        const yMin = chartBottom - (normMin * chartHeight);
        
        ctx.beginPath();
        ctx.arc(x, yMin, 4, 0, 2 * Math.PI);
        ctx.fillStyle = '#1a1a3e';
        ctx.fill();
        ctx.strokeStyle = '#7dd3fc';
        ctx.lineWidth = 2;
        ctx.stroke();
        
        ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.font = 'normal normal 22px';
        ctx.fillText(`${day.minTemp}°`, x, yMin + 28);
      });
    },

    fetchData() {
      this.loading = true;
      this.showAnim = false;
      this.error = '';
      this.loadingMsg = '定位中...';
      
      getGeoByIp()
        .then(geo => {
          const lat = geo.latitude !== undefined ? geo.latitude : geo.lat;
          const lon = geo.longitude !== undefined ? geo.longitude : (geo.lon !== undefined ? geo.lon : geo.lng);
          
          if (typeof lat === 'undefined' || typeof lon === 'undefined') {
            throw new Error(`获取定位失败: ${JSON.stringify(geo).substring(0, 100)}`);
          }
          
          if (geo.address) {
             this.city = geo.address.replace(/^中国/, '');
             this.region = '';
             this.country = '';
          } else {
             this.city = geo.cityName || geo.city || '未知城市';
             this.region = geo.regionName || geo.region || '';
             this.country = geo.countryCode || geo.countryName || '';
             if (this.city.startsWith('中国')) {
               this.city = this.city.substring(2);
             }
          }
          
          this.loadingMsg = `正在获取 ${this.city} 的天气...`;
          return getWeather(lat, lon);
        })
        .then(weather => {
          if (weather && weather.current_weather) {
            this.temperature = Math.round(weather.current_weather.temperature);
            this.windSpeed = weather.current_weather.windspeed;
            this.weatherDesc = getWeatherDescription(weather.current_weather.weathercode);
            
            // Parse hourly data (next 24 hours starting from current hour)
            if (weather.hourly && weather.hourly.time) {
              const currentHour = new Date().getHours();
              // Find index of current hour
              let startIndex = 0;
              for (let i = 0; i < weather.hourly.time.length; i++) {
                if (new Date(weather.hourly.time[i]).getHours() === currentHour) {
                  startIndex = i;
                  break;
                }
              }
              
              this.hourlyData = [];
              for (let i = startIndex; i < startIndex + 24 && i < weather.hourly.time.length; i++) {
                this.hourlyData.push({
                  time: formatHour(weather.hourly.time[i]),
                  temp: Math.round(weather.hourly.temperature_2m[i]),
                  desc: getWeatherDescription(weather.hourly.weathercode[i])
                });
              }
            }
            
            // Parse daily data (next 7 days)
            if (weather.daily && weather.daily.time) {
              this.dailyData = [];
              for (let i = 0; i < weather.daily.time.length && i < 7; i++) {
                this.dailyData.push({
                  date: i === 0 ? '今天' : formatDate(weather.daily.time[i]),
                  maxTemp: Math.round(weather.daily.temperature_2m_max[i]),
                  minTemp: Math.round(weather.daily.temperature_2m_min[i]),
                  desc: getWeatherDescription(weather.daily.weathercode[i])
                });
              }
              if (this.dailyData.length > 0) {
                this.todayHigh = this.dailyData[0].maxTemp;
                this.todayLow = this.dailyData[0].minTemp;
              }
            }
            
          } else {
            throw new Error('无效的天气数据');
          }
          this.loading = false;
          
          // Draw charts after DOM updates
          this.$nextTick(() => {
            this.drawHourlyChart();
            this.drawDailyChart();
            
            setTimeout(() => {
              this.showAnim = true;
            }, 50);
          });
        })
        .catch(err => {
          this.loading = false;
          this.error = String(err.message || err);
        });
    }
  }
};
</script>

<style lang="less" scoped>
.weather-container {
  width: 960px;
  height: 266px;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  background-color: #000000;
}

.loading-box, .error-box {
  align-items: center;
  justify-content: center;
  flex: 1;
}

.loading-text {
  color: rgba(255, 255, 255, 0.5);
  font-size: 30px;
  opacity: 0.4;
  transition-property: opacity;
  transition-duration: 800ms;
  transition-timing-function: ease-in-out;
}

.loading-pulse {
  opacity: 0.9;
}

.error-text {
  color: #fb7185;
  font-size: 26px;
  margin-bottom: 20px;
}

.retry-btn {
  background-color: rgba(129, 140, 248, 0.3);
  padding-top: 10px;
  padding-bottom: 10px;
  padding-left: 32px;
  padding-right: 32px;
  border-radius: 20px;
  border-width: 1px;
  border-style: solid;
  border-color: rgba(129, 140, 248, 0.4);
  justify-content: center;
  align-items: center;
  /* ★ :active 设过的背景不进 transition：伪类回滚+同帧重渲染=样式卡死（MemoPanel 同根因） */
}

.retry-btn:active {
  background-color: rgba(129, 140, 248, 0.5);
}

.retry-text {
  color: #c7d2fe;
  font-size: 26px;
}

.weather-box {
  flex: 1;
  flex-direction: column;
  width: 960px;
  height: 266px;
}

.weather-slider {
  flex: 1;
  width: 960px;
  height: 266px;
}

.slide-page {
  width: 960px;
  height: 266px;
  justify-content: center;
  align-items: center;
  position: relative;
}

/* ---- Full Screen Panels ---- */

.panel {
  width: 960px;
  height: 266px;
}

/* Current Weather */
.current-panel {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  height: 266px;
  padding: 20px 40px;
}

.left-panel {
  flex-direction: column;
  justify-content: center;
  width: 480px;
}

.city-text {
  color: #e2e8f0;
  font-size: 30px;
  font-weight: bold;
  overflow: hidden;
  text-overflow: ellipsis;
}

.time-text {
  color: rgba(129, 140, 248, 0.8);
  font-size: 28px;
  margin-top: 12px;
}

.today-range {
  flex-direction: row;
  margin-top: 10px;
}

.today-high {
  color: #fb7185;
  font-size: 22px;
  margin-right: 18px;
}

.today-low {
  color: #7dd3fc;
  font-size: 22px;
}

.right-panel {
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
}

.temp-box {
  flex-direction: row;
  align-items: flex-start;
}

.temp-text {
  color: #f1f5f9;
  font-size: 86px;
  font-weight: bold;
}

.unit-text {
  color: rgba(255, 255, 255, 0.35);
  font-size: 34px;
  margin-top: 12px;
  margin-left: 4px;
}

.wind-text {
  color: rgba(255, 255, 255, 0.45);
  font-size: 24px;
  margin-top: 8px;
}

.desc-text {
  color: rgba(253, 224, 71, 0.85);
  font-size: 28px;
  margin-top: 8px;
}

/* Hourly & Daily Forecasts */
.hourly-panel, .daily-panel {
  flex-direction: column;
  height: 266px;
  padding-top: 26px;
  padding-bottom: 26px;
  padding-left: 40px;
  padding-right: 40px;
}

.panel-title {
  color: rgba(255, 255, 255, 0.4);
  font-size: 22px;
  margin-bottom: 10px; font-weight: bold; letter-spacing: 1px;}

.hourly-scroller, .daily-scroller {
  flex-direction: row;
  height: 190px;
  width: 848px;
}

.chart-container {
  flex-direction: row;
  position: relative;
  height: 190px;
}

.hourly-canvas {
  position: absolute;
  top: 0;
  left: 0;
  width: 3240px;
  height: 190px;
}

.daily-canvas {
  position: absolute;
  top: 0;
  left: 0;
  width: 945px;
  height: 190px;
}

.hourly-item, .daily-item {
  width: 120px;
  height: 190px;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  margin-right: 15px;
  padding-top: 10px;
  background-color: transparent;
}

.hourly-time, .daily-date {
  color: rgba(255, 255, 255, 0.55);
  font-size: 22px;
  margin-bottom: 6px;
  height: 26px;
}

.hourly-desc, .daily-desc {
  color: rgba(253, 224, 71, 0.7);
  font-size: 20px;
  lines: 1;
  text-overflow: ellipsis;
  text-align: center;
  height: 26px;
}

.anim-base {
  opacity: 0;
  transition-property: opacity;
  transition-duration: 800ms;
  transition-timing-function: ease-in-out;
}

.anim-active {
  opacity: 1;
}
/* ===== Ztai WeatherInfo v2 ===== */
.weather-container {
  width: 100%;
  height: 266px;
  position: relative;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  background-color: #0A1222;
}
.weather-box {
  width: 100%;
  height: 266px;
  flex-direction: column;
}
.weather-slider {
  width: 100%;
  height: 266px;
}
.slide-page {
  width: 100%;
  height: 266px;
  justify-content: center;
  align-items: center;
  position: relative;
}
.panel {
  width: 100%;
  height: 266px;
}
.current-panel {
  flex-direction: row;
  justify-content: space-between;
  align-items: center;
  height: 266px;
  padding: 18px 32px;
}
.left-panel {
  flex-direction: column;
  justify-content: center;
  width: 46%;
}
.weather-brand {
  color: #2BD4B0;
  font-size: 9px;
  font-weight: bold;
  letter-spacing: 2px;
  margin-bottom: 4px;
}
.city-text {
  color: #E6EEFC;
  font-size: 24px;
  font-weight: bold;
  letter-spacing: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.time-text {
  color: #9DF2DA;
  font-size: 15px;
  margin-top: 6px;
  letter-spacing: 1px;
}
.today-range {
  flex-direction: row;
  margin-top: 8px;
}
.today-high {
  color: #FF6B61;
  font-size: 15px;
  margin-right: 12px;
  letter-spacing: 1px;
}
.today-low {
  color: #7C9CF5;
  font-size: 15px;
  letter-spacing: 1px;
}
.right-panel {
  flex-direction: column;
  align-items: flex-end;
  justify-content: center;
}
.temp-box {
  flex-direction: row;
  align-items: flex-start;
}
.temp-text {
  color: #E6EEFC;
  font-size: 68px;
  font-weight: bold;
  letter-spacing: -1px;
}
.unit-text {
  color: #8C9AB4;
  font-size: 24px;
  margin-top: 8px;
  margin-left: 4px;
}
.wind-text {
  color: #8C9AB4;
  font-size: 12px;
  margin-top: 4px;
  letter-spacing: 1px;
}
.desc-text {
  color: #9DF2DA;
  font-size: 14px;
  margin-top: 4px;
  letter-spacing: 1px;
}
.hourly-panel, .daily-panel {
  flex-direction: column;
  height: 266px;
  padding-top: 38px;
  padding-bottom: 8px;
  padding-left: 28px;
  padding-right: 28px;
}
.panel-title {
  color: #8C9AB4;
  font-size: 12px;
  font-weight: bold;
  letter-spacing: 2px;
  margin-bottom: 8px;
}
.hourly-scroller, .daily-scroller {
  flex-direction: row;
  height: 190px;
}
.chart-container {
  flex-direction: row;
  position: relative;
  height: 190px;
}
.hourly-canvas {
  position: absolute;
  top: 0;
  left: 0;
  width: 3240px;
  height: 190px;
}
.daily-canvas {
  position: absolute;
  top: 0;
  left: 0;
  width: 945px;
  height: 190px;
}
.hourly-item, .daily-item {
  width: 120px;
  height: 190px;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  margin-right: 15px;
  padding-top: 8px;
  background-color: transparent;
}
.hourly-time, .daily-date {
  color: #8C9AB4;
  font-size: 16px;
  margin-bottom: 2px;
  height: 22px;
  letter-spacing: 1px;
}
.hourly-desc, .daily-desc {
  color: #9DF2DA;
  font-size: 13px;
  lines: 1;
  text-overflow: ellipsis;
  text-align: center;
  height: 22px;
}
.loading-box, .error-box {
  align-items: center;
  justify-content: center;
  flex: 1;
}
.loading-text {
  color: #8C9AB4;
  font-size: 22px;
  opacity: 0.6;
  transition-property: opacity;
  transition-duration: 800ms;
  transition-timing-function: ease-in-out;
}
.error-text {
  color: #FF6B61;
  font-size: 20px;
  margin-bottom: 16px;
}
.retry-btn {
  background-color: rgba(43, 212, 176, 0.14);
  padding-top: 10px;
  padding-bottom: 10px;
  padding-left: 28px;
  padding-right: 28px;
  border-radius: 18px;
  border-width: 1px;
  border-style: solid;
  border-color: rgba(43, 212, 176, 0.36);
  justify-content: center;
  align-items: center;
}
.retry-btn:active {
  background-color: rgba(43, 212, 176, 0.26);
}
.retry-text {
  color: #9DF2DA;
  font-size: 18px;
  font-weight: bold;
  letter-spacing: 1px;
}
</style>