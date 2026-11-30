export async function requestJson(url) {
  return new Promise((resolve, reject) => {
    try {
      const http = $falcon.jsapi.http;
      http.request({
        url: url,
        method: 'GET',
        header: {
          'Content-Type': 'application/json'
        }
      }, (response) => {
        try {
          // 外层响应包含 result 字段，是一个 JSON 字符串
          let outer = response;
          if (typeof outer === 'string') {
            outer = JSON.parse(outer);
          }

          // 解析 result 字段得到内层数据
          let inner = outer.result;
          if (typeof inner === 'string') {
            inner = JSON.parse(inner);
          }

          // 内层数据的 data 字段才是 API 真正返回的数据
          if (inner && inner.data) {
            resolve(inner.data);
          } else {
            resolve(inner);
          }
        } catch (e) {
          reject(new Error(`解析响应失败: ${e.message}`));
        }
      });
    } catch (err) {
      reject(new Error(`请求失败: ${err.message || JSON.stringify(err)}`));
    }
  });
}

export function getGeoByIp() {
  return requestJson('https://v2.xxapi.cn/api/ip');
}

export function getWeather(lat, lon) {
  // Get current weather, hourly forecast (next 24h), and daily forecast (next 7 days)
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&hourly=temperature_2m,weathercode&daily=weathercode,temperature_2m_max,temperature_2m_min&timezone=auto`;
  return requestJson(url);
}
