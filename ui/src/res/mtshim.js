// 美团 H5guard 无 DOM 环境 shim（QuickJS / Weex 页面运行时）。
// 必须在 import './h5guard.js' 之前引入本模块（同一模块内 side-effect import 按顺序执行）。
// 已验证：Node vm 干净沙箱 + 本 shim → H5guard.sign 有效（shopList 重放 200 code=0）。

var G = typeof globalThis !== 'undefined' ? globalThis
  : (typeof self !== 'undefined' ? self
  : (typeof window !== 'undefined' ? window : {}));

var MT_UA = 'Mozilla/5.0 (Linux; Android 10; VOG-AL00 Build/HUAWEIVOG-AL00; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/83.0.4103.106 Mobile Safari/537.36';

if (!G.__MT_SHIM_INSTALLED__) {
  G.__MT_SHIM_INSTALLED__ = true;

  if (!G.window) G.window = G;
  if (!G.self) G.self = G;
  if (!G.top) G.top = G;
  if (!G.parent) G.parent = G;

  // navigator：只补缺，不覆盖已有（Weex 可能自带半个 navigator）
  var nav = G.navigator || (G.navigator = {});
  if (!nav.userAgent) nav.userAgent = MT_UA;
  if (!nav.appVersion) nav.appVersion = MT_UA.replace(/^Mozilla\//, '');
  if (!nav.platform) nav.platform = 'Linux armv8l';
  if (!nav.vendor) nav.vendor = 'Google Inc.';
  if (!nav.vendorSub) nav.vendorSub = '';
  if (!nav.language) nav.language = 'zh-CN';
  if (!nav.languages) nav.languages = ['zh-CN', 'zh'];
  if (typeof nav.cookieEnabled !== 'boolean') nav.cookieEnabled = true;
  if (!nav.hardwareConcurrency) nav.hardwareConcurrency = 8;
  if (!nav.deviceMemory) nav.deviceMemory = 4;
  if (typeof nav.maxTouchPoints !== 'number') nav.maxTouchPoints = 5;
  if (typeof nav.webdriver === 'undefined') nav.webdriver = false;
  if (typeof nav.onLine !== 'boolean') nav.onLine = true;
  if (!nav.plugins) nav.plugins = { length: 0 };
  if (!nav.mimeTypes) nav.mimeTypes = { length: 0 };
  if (!nav.appName) nav.appName = 'Netscape';
  if (!nav.appCodeName) nav.appCodeName = 'Mozilla';
  if (!nav.product) nav.product = 'Gecko';
  if (!nav.productSub) nav.productSub = '20030107';

  var scr = G.screen || (G.screen = {});
  if (!scr.width) scr.width = 390;
  if (!scr.height) scr.height = 844;
  if (!scr.availWidth) scr.availWidth = 390;
  if (!scr.availHeight) scr.availHeight = 844;
  if (!scr.colorDepth) scr.colorDepth = 24;
  if (!scr.pixelDepth) scr.pixelDepth = 24;
  if (typeof scr.availLeft !== 'number') scr.availLeft = 0;
  if (typeof scr.availTop !== 'number') scr.availTop = 0;
  if (!scr.orientation) scr.orientation = { type: 'portrait-primary', angle: 0 };

  var loc = G.location || (G.location = {});
  if (!loc.href) loc.href = 'https://h5.waimai.meituan.com/waimai/mindex/home';
  if (!loc.origin) loc.origin = 'https://h5.waimai.meituan.com';
  if (!loc.protocol) loc.protocol = 'https:';
  if (!loc.host) loc.host = 'h5.waimai.meituan.com';
  if (!loc.hostname) loc.hostname = 'h5.waimai.meituan.com';
  if (!loc.pathname) loc.pathname = '/waimai/mindex/home';
  if (typeof loc.search !== 'string') loc.search = '';
  if (typeof loc.hash !== 'string') loc.hash = '';
  if (typeof loc.port !== 'string') loc.port = '';
  if (!loc.ancestorOrigins) loc.ancestorOrigins = { length: 0 };

  var mkEl = function () {
    return {
      style: {}, children: [], childNodes: [],
      clientWidth: 390, clientHeight: 844,
      getAttribute: function () { return null; },
      setAttribute: function () {}, removeAttribute: function () {},
      appendChild: function (c) { return c; }, removeChild: function (c) { return c; },
      insertBefore: function (c) { return c; },
      addEventListener: function () {}, removeEventListener: function () {},
      getElementsByTagName: function () { return []; },
      querySelector: function () { return null; },
      querySelectorAll: function () { return []; },
      innerHTML: '', innerText: '', textContent: ''
    };
  };
  var doc = G.document || (G.document = {});
  if (!doc.documentElement) doc.documentElement = mkEl();
  if (!doc.head) doc.head = mkEl();
  if (!doc.body) doc.body = mkEl();
  if (typeof doc.cookie !== 'string') doc.cookie = '';
  if (typeof doc.referrer !== 'string') doc.referrer = '';
  if (!doc.title) doc.title = '美团外卖';
  if (!doc.readyState) doc.readyState = 'complete';
  if (!doc.characterSet) doc.characterSet = 'UTF-8';
  if (!doc.compatMode) doc.compatMode = 'CSS1Compat';
  if (typeof doc.hidden !== 'boolean') doc.hidden = false;
  if (!doc.visibilityState) doc.visibilityState = 'visible';
  if (!doc.hasFocus) doc.hasFocus = function () { return true; };
  if (!doc.getElementsByTagName) doc.getElementsByTagName = function () { return []; };
  if (!doc.querySelector) doc.querySelector = function () { return null; };
  if (!doc.querySelectorAll) doc.querySelectorAll = function () { return []; };
  if (!doc.getElementById) doc.getElementById = function () { return null; };
  if (!doc.createElement) doc.createElement = mkEl;
  if (!doc.createTextNode) doc.createTextNode = function (t) { return { textContent: t }; };
  if (!doc.addEventListener) doc.addEventListener = function () {};
  if (!doc.removeEventListener) doc.removeEventListener = function () {};
  if (!doc.dispatchEvent) doc.dispatchEvent = function () { return true; };

  if (!G.XMLHttpRequest) {
    G.XMLHttpRequest = function () {
      this.readyState = 0; this.status = 0; this.responseText = '';
    };
    G.XMLHttpRequest.prototype.open = function () {};
    G.XMLHttpRequest.prototype.send = function () {};
    G.XMLHttpRequest.prototype.setRequestHeader = function () {};
    G.XMLHttpRequest.prototype.getResponseHeader = function () { return null; };
    G.XMLHttpRequest.prototype.abort = function () {};
  }

  // TextEncoder：QuickJS 20200705 没有，纯 JS UTF-8 polyfill
  if (!G.TextEncoder) {
    G.TextEncoder = function () {};
    G.TextEncoder.prototype.encode = function (s) {
      s = String(s);
      var out = [];
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
          var d = s.charCodeAt(i + 1);
          if (d >= 0xDC00 && d <= 0xDFFF) {
            c = 0x10000 + ((c - 0xD800) << 10) + (d - 0xDC00);
            i++;
          }
        }
        if (c < 0x80) out.push(c);
        else if (c < 0x800) out.push(0xC0 | (c >> 6), 0x80 | (c & 63));
        else if (c < 0x10000) out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        else out.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      }
      return Uint8Array.from(out);
    };
  }

  if (!G.performance) G.performance = { now: function () { return Date.now(); }, timeOrigin: Date.now() };
  if (!G.crypto) {
    G.crypto = {
      getRandomValues: function (a) {
        for (var i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
        return a;
      }
    };
  }
  if (!G.addEventListener) G.addEventListener = function () {};
  if (!G.removeEventListener) G.removeEventListener = function () {};
  if (!G.dispatchEvent) G.dispatchEvent = function () { return true; };
  if (typeof G.devicePixelRatio !== 'number') G.devicePixelRatio = 3;
  if (!G.innerWidth) G.innerWidth = 390;
  if (!G.innerHeight) G.innerHeight = 844;
  if (!G.outerWidth) G.outerWidth = 390;
  if (!G.outerHeight) G.outerHeight = 844;
  if (typeof G.screenX !== 'number') G.screenX = 0;
  if (typeof G.screenY !== 'number') G.screenY = 0;
  if (typeof G.pageXOffset !== 'number') G.pageXOffset = 0;
  if (typeof G.pageYOffset !== 'number') G.pageYOffset = 0;
  if (!G.requestAnimationFrame) G.requestAnimationFrame = function (f) { return setTimeout(function () { f(Date.now()); }, 16); };
  if (!G.cancelAnimationFrame) G.cancelAnimationFrame = clearTimeout;
  if (!G.matchMedia) {
    G.matchMedia = function () {
      return { matches: false, media: '', addListener: function () {}, removeListener: function () {}, addEventListener: function () {}, removeEventListener: function () {} };
    };
  }
  if (!G.getComputedStyle) G.getComputedStyle = function () { return { getPropertyValue: function () { return ''; } }; };
  if (!G.MutationObserver) {
    G.MutationObserver = function () { this.observe = function () {}; this.disconnect = function () {}; };
  }
  if (!G.Image) G.Image = function () {};
  if (!G.FormData) G.FormData = function () {};
  if (!G.Blob) G.Blob = function () {};
  if (!G.queueMicrotask) G.queueMicrotask = function (f) { Promise.resolve().then(f); };
}

export var MT_GLOBAL = G;
export { MT_UA };
