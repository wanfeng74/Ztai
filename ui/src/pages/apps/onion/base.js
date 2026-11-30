function joinUrl(baseUrl, path) {
  return baseUrl + path;
}

function createQueryUrl(baseUrl, queryName, queryValue) {
  return baseUrl + '?' + queryName + '=' + encodeURIComponent(String(queryValue || '').trim());
}

const KEYBOARD_PAGE_ROUTE = 'tools_keyboard';
const KEYBOARD_EVENT_PREFIX = 'tools_keyboard_result_';

let keyboardRequestSeed = 0;
let activeKeyboardSession = null;

function offFalconEvent(eventName, handler) {
  try {
    if (typeof $falcon !== 'undefined' && $falcon && typeof $falcon.off === 'function') {
      $falcon.off(eventName, handler);
    }
  } catch (e) {}
}

function normalizeKeyboardText(value) {
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object') {
    if (typeof value.value === 'string') return value.value;
    if (typeof value.text === 'string') return value.text;
    if (typeof value.data === 'string') return value.data;
    if (typeof value.key === 'string') return value.key;
  }
  if (value === undefined || value === null) return '';
  return String(value);
}

function normalizeKeyboardResultPayload(event) {
  var payload = event && event.data !== undefined ? event.data : event;
  var cancelled = !!(payload && typeof payload === 'object' && payload.cancelled === true);
  var rawValue = payload;

  if (payload && typeof payload === 'object') {
    if (payload.value !== undefined) rawValue = payload.value;
    else if (payload.text !== undefined) rawValue = payload.text;
    else if (payload.data !== undefined) rawValue = payload.data;
    else if (payload.key !== undefined) rawValue = payload.key;
  }

  return {
    cancelled: cancelled,
    value: cancelled ? null : normalizeKeyboardText(rawValue)
  };
}

// Core base URLs
export const API_BASE_URL = 'https://api.loliyc.com';
export const API_SS_BASE_URL = joinUrl(API_BASE_URL, '/ss');
export const API_V1_BASE_URL = joinUrl(API_BASE_URL, '/v1');

export const AUTH_API_BASE_URL = 'https://auth.loliyc.com/api';
// 2026-10-05：与 res/base.js 同步，分发临时走自有商店站 sq.loliyc.com/a/posc。
// 路径模型：服务端生成的契约在 /p/<slug>/，其余静态文件在 /p/<slug>/files/，故拆两个常量。
// 本文件当前只有 openKeyboard 被引用，这里的更新常量属于历史拷贝，保留同步以免后来者照抄过期地址。
export const APP_UPDATE_BASE_URL = 'https://sq.loliyc.com/a/posc';
export const APP_UPDATE_FILES_BASE_URL = 'https://sq.loliyc.com/a/posc';
export const APP_UPDATE_LEGACY_BASE_URL = APP_UPDATE_FILES_BASE_URL;
export const FILES_CLOUD_API_BASE_URL = 'http://192.168.1.66:8000';
export const BEIJIN_API_URL = 'http://117.50.76.17:7930';

// Module API URLs
export const BILI_API_URL = BEIJIN_API_URL;//API_BASE_URL;
export const FANQIE_API_URL = BEIJIN_API_URL;//API_BASE_URL;
export const MUSIC_API_URL = BEIJIN_API_URL;//API_BASE_URL;

export const CHATS_API_URL = API_V1_BASE_URL;
export const CHATS_ZIMAGE_URL = joinUrl(API_BASE_URL, '/zimage');

export const XVIDS_API_URL = API_SS_BASE_URL;
export const IWARA_API_URL = API_SS_BASE_URL;

// Chat / websocket URLs
export const CHATY_API_URL = API_BASE_URL;
export const CHATY_AVATAR_URL = joinUrl(API_BASE_URL, '/avatar');
export const CHATY_WS_URL = 'ws://117.50.76.17:7940/ws';
export const WUZIQ_WS_URL = 'ws://117.50.76.17:7950/ws';

// Auth URLs
export const AUTH_LOGIN_URL = joinUrl(AUTH_API_BASE_URL, '/login');
export const AUTH_GET_URL = joinUrl(AUTH_API_BASE_URL, '/get');

// Update / app store URLs（version4.json 是服务端生成的契约，其余是静态文件）
export const SHOP_LIST_URL = joinUrl(APP_UPDATE_FILES_BASE_URL, '/shops.json');
export const APP_VERSION2_URL = joinUrl(APP_UPDATE_BASE_URL, '/version4.json');
export const APP_VERSION_INFO_URL = joinUrl(APP_UPDATE_FILES_BASE_URL, '/versionInfo.txt');
export const APP_VERSION_JSON_URL = joinUrl(APP_UPDATE_LEGACY_BASE_URL, '/version.json');

// URL builders
export function createAppDownloadUrl(fileName) {
  return joinUrl(APP_UPDATE_FILES_BASE_URL, '/' + fileName);
}

export function createLegacyAppDownloadUrl(fileName) {
  return joinUrl(APP_UPDATE_LEGACY_BASE_URL, '/' + fileName);
}

export function createChatImageUrl(tag) {
  return createQueryUrl(CHATS_ZIMAGE_URL, 'tag', tag);
}

export function openKeyboard(defaultText, options) {
  var config = options || {};
  var route = config.route || KEYBOARD_PAGE_ROUTE;
  var eventName = config.eventName || (KEYBOARD_EVENT_PREFIX + (++keyboardRequestSeed));
  var loadOptions = { data: String(defaultText === undefined || defaultText === null ? '' : defaultText), eventName: eventName };

  if (config.loadOptions && typeof config.loadOptions === 'object') {
    for (var key in config.loadOptions) {
      loadOptions[key] = config.loadOptions[key];
    }
  }

  return new Promise(function(resolve) {
    if (typeof $falcon === 'undefined' || !$falcon || typeof $falcon.navTo !== 'function' || typeof $falcon.on !== 'function') {
      resolve(null);
      return;
    }

    if (activeKeyboardSession && typeof activeKeyboardSession.resolve === 'function') {
      activeKeyboardSession.resolve(null);
    }

    var settled = false;

    function cleanup(handler) {
      offFalconEvent(eventName, handler);
      if (activeKeyboardSession === session) activeKeyboardSession = null;
    }

    function settle(handler, value) {
      if (settled) return;
      settled = true;
      cleanup(handler);
      resolve(value);
    }

    var handler = function(event) {
      var result = normalizeKeyboardResultPayload(event);
      settle(handler, result.value);
    };

    var session = {
      resolve: function(value) {
        settle(handler, value);
      }
    };

    activeKeyboardSession = session;

    try {
      $falcon.on(eventName, handler);
      $falcon.navTo(route, loadOptions);
    } catch (e) {
      settle(handler, null);
    }
  });
}
