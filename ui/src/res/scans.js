// 扫词 JSAPI 封装
// 设备 global 模块提供系统级 OCR 扫词链路，这里统一收口调用顺序和信号绑定。
// 用法：
//   var scans = createScans();
//   scans.on('ocrResult', function (text) { ... });
//   scans.enable(0); scans.start();
//   scans.disable(); scans.release();

// 静态 import 拿 global 模块（与参考项目一致）。
// 动态 require('global') 在当前构建里运行时解析不到，只能拿到 null。
import globalModule from 'global';

// 模块级单例，避免每次调用重复构造
var _gm = null;
function getGlobalModule() {
  if (_gm) return _gm;
  try {
    _gm = new globalModule.Global();
  } catch (e) {}
  return _gm;
}

// 普通扫词 / 多行扫描
export const SCAN_METHOD_WORD = 0;
export const SCAN_METHOD_MULTI_LINE = 1;

// 文本类字段优先级，OCR 与查词结果结构不固定，逐层往下找第一个可用字符串
var TEXT_KEYS = [
  'word', 'query', 'mainQuery', 'text', 'sentence',
  'ocrResult', 'result', 'translation', 'src', 'dst'
];

function parseMaybeJson(value) {
  if (typeof value !== 'string') return value;
  var text = value.trim();
  if (!text || (text[0] !== '{' && text[0] !== '[')) return value;
  try {
    return JSON.parse(text);
  } catch (e) {
    return value;
  }
}

// 从任意层级的 OCR / 查词返回里抽出第一段有效文本
export function firstUsefulText(value) {
  var data = parseMaybeJson(value);
  if (typeof data === 'string') return data.trim();
  if (typeof data === 'number') return String(data);
  if (Object.prototype.toString.call(data) === '[object Array]') {
    for (var i = 0; i < data.length; i++) {
      var itemText = firstUsefulText(data[i]);
      if (itemText) return itemText;
    }
    return '';
  }
  if (data && typeof data === 'object') {
    for (var k = 0; k < TEXT_KEYS.length; k++) {
      var key = TEXT_KEYS[k];
      if (Object.prototype.hasOwnProperty.call(data, key)) {
        var keyed = firstUsefulText(data[key]);
        if (keyed) return keyed;
      }
    }
    var keys = Object.keys(data);
    for (var j = 0; j < keys.length; j++) {
      var nested = firstUsefulText(data[keys[j]]);
      if (nested) return nested;
    }
  }
  return '';
}

function stringifyValue(value) {
  if (value === undefined) return '';
  if (value === null) return 'null';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch (e) {
    return String(value);
  }
}

function resolveAppid() {
  try {
    if (typeof $appid !== 'undefined' && $appid) return $appid;
  } catch (e) {}
  try {
    if (globalThis && globalThis.$appid) return globalThis.$appid;
  } catch (e) {}
  return '';
}

// 支持的事件：ocrStart / ocrResult / wordResult / error / status
var EVENT_NAMES = ['ocrStart', 'ocrResult', 'wordResult', 'error', 'status'];

function Scans() {
  this.g = getGlobalModule();
  this.appid = resolveAppid();
  this.enabled = false;
  this.scanning = false;
  this.bound = false;
  this._handlers = {};
  this._tokens = [];
}

Scans.prototype.available = function () {
  return !!this.g;
};

// 页面重新显示时调用：前台 appid 会过期，不刷新的话系统会把扫描收回自己处理
Scans.prototype.refresh = function () {
  if (!this.g || !this.enabled) return false;
  this.appid = resolveAppid() || this.appid;
  this._call('setCurrentAppId', [this.appid, true]);
  this._call('setShowImgScanMode', [true]);
  this._call('setIsOpenScan', [true]);
  return true;
};

Scans.prototype.on = function (event, handler) {
  if (EVENT_NAMES.indexOf(event) < 0 || typeof handler !== 'function') return this;
  if (!this._handlers[event]) this._handlers[event] = [];
  this._handlers[event].push(handler);
  return this;
};

Scans.prototype._emit = function (event, a, b) {
  var list = this._handlers[event];
  if (!list) return;
  for (var i = 0; i < list.length; i++) {
    try {
      list[i](a, b);
    } catch (e) {}
  }
};

Scans.prototype._call = function (name, args) {
  var g = this.g;
  if (!g || typeof g[name] !== 'function') return false;
  try {
    g[name].apply(g, args || []);
    return true;
  } catch (e) {
    this._emit('error', name + ': ' + (e && e.message ? e.message : String(e)));
    return false;
  }
};

// 部分信号在老固件上不存在，缺失时静默跳过
Scans.prototype._bindSignal = function (name, handler) {
  var signal = this.g && this.g[name];
  if (!signal || typeof signal.on !== 'function') return;
  try {
    var token = signal.on(handler);
    this._tokens.push({ signal: signal, token: token, handler: handler });
  } catch (e) {}
};

Scans.prototype._bindSignals = function () {
  if (this.bound || !this.g) return;
  var self = this;

  this._bindSignal('ocrStartChanged', function () {
    self.scanning = true;
    self._emit('ocrStart');
    self._emit('status', 'scanning');
  });

  var onOcrText = function (ocrResult) {
    var text = firstUsefulText(ocrResult);
    if (text) self._emit('ocrResult', text, ocrResult);
  };

  this._bindSignal('ocrResultChanged', onOcrText);

  this._bindSignal('ocrStopChanged', function (ocrResult) {
    self.scanning = false;
    onOcrText(ocrResult);
    self._emit('status', 'idle');
  });

  this._bindSignal('ocrCompleteChanged', function (ocrResult) {
    self.scanning = false;
    onOcrText(ocrResult);
    self._emit('status', 'idle');
  });

  var onWord = function (dictType, result) {
    self.scanning = false;
    var text = firstUsefulText(result);
    if (text) self._emit('wordResult', text, result);
    self._emit('status', 'idle');
  };

  this._bindSignal('scanWordResultChanged', onWord);
  this._bindSignal('apolloScanWordResultChanged', onWord);

  this._bindSignal('scanErrorChanged', function (result, code) {
    self.scanning = false;
    self._emit('error', stringifyValue(code) + ' ' + firstUsefulText(result));
    self._emit('status', 'error');
  });

  this._bindSignal('stopContinueScanChanged', function () {
    self.scanning = false;
    self._emit('status', 'idle');
  });

  this.bound = true;
};

// 注册当前 miniapp 为 OCR 使用方并打开系统扫描能力
Scans.prototype.enable = function (scanMethod) {
  if (!this.g) {
    this._emit('error', 'global 模块不可用');
    return false;
  }
  var method = scanMethod === SCAN_METHOD_MULTI_LINE ? SCAN_METHOD_MULTI_LINE : SCAN_METHOD_WORD;
  this.appid = resolveAppid() || this.appid;
  this._bindSignals();

  this._call('setCurrentAppId', [this.appid, true]);
  // 不开这个开关，扫描会被系统内置的扫词结果页接走，回调收不到文本
  this._call('setShowImgScanMode', [true]);
  this._call('setIsOpenScan', [true]);

  var config = JSON.stringify({
    appid: this.appid,
    scanMethod: method,
    stopSoundPlayerOnHeadButtonPressed: false
  });
  if (!this._call('addUseOcrAppId', [config])) {
    this.enabled = false;
    this._emit('status', 'error');
    return false;
  }

  this.enabled = true;
  this.scanMethod = method;
  this._emit('status', 'ready');
  return true;
};

// 触发一次扫描，未启用时先按 scanMethod 启用
Scans.prototype.start = function (scanMethod) {
  var method = scanMethod === SCAN_METHOD_MULTI_LINE ? SCAN_METHOD_MULTI_LINE : SCAN_METHOD_WORD;
  if (!this.enabled || this.scanMethod !== method) {
    if (!this.enable(method)) return false;
  }
  this._call('startAlmondMultiScan', [method]);
  if (!this._call('startScan', [])) {
    this._emit('error', 'startScan 调用失败');
    return false;
  }
  this._emit('status', 'scanning');
  return true;
};

// 反向关闭扫描开关并注销 OCR 使用权
Scans.prototype.disable = function () {
  if (!this.g) return false;
  this._call('setShowImgScanMode', [false]);
  this._call('setIsOpenScan', [false]);
  this._call('deleteUseOcrAppId', [this.appid]);
  this.enabled = false;
  this.scanning = false;
  this._emit('status', 'closed');
  return true;
};

// 页面销毁前调用，注销所有信号，避免扫词状态遗留给其他 miniapp
Scans.prototype.release = function () {
  if (this.enabled) this.disable();
  for (var i = 0; i < this._tokens.length; i++) {
    var item = this._tokens[i];
    try {
      if (item.signal && typeof item.signal.off === 'function') {
        item.signal.off(item.token !== undefined ? item.token : item.handler);
      }
    } catch (e) {}
  }
  this._tokens = [];
  this._handlers = {};
  this.bound = false;
};

export function createScans() {
  return new Scans();
}
