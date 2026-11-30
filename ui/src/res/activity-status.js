const DESKTOP_ACTIVITY_KEY = 'desktop_activity_status';
const DESKTOP_RUNTIME_KEY = 'desktop_runtime_status';

export const DESKTOP_ACTIVITY_PRESETS = {
  apps_music: { scene: 'music', label: '听歌ing', priority: 120, kind: 'software' },
  apps_bilis: { scene: 'bilibili', label: '哔哩ing', priority: 112, kind: 'software' },
  apps_novel: { scene: 'novel', label: '小说ing', priority: 110, kind: 'software' },
  tools_settings: { scene: 'tool', label: '摸鱼ing', priority: 60, kind: 'tool' },
  miniapp_tools: { scene: 'tool', label: '摸鱼ing', priority: 60, kind: 'tool' }
};

export const DESKTOP_ACTIVITY_ALIASES = {
  music: 'apps_music',
  bilibili: 'apps_bilis',
  novel: 'apps_novel',
  settings: 'tools_settings',
  tools: 'miniapp_tools'
};

function getStatusDbase(ctx) {
  if (!ctx) return null;
  return ctx.$Dbase || ctx.$qqDbase || ctx.$chatyBgDbase || ctx.$qqBgDbase || ctx.$qqDbase2 || null;
}

function cloneObject(value) {
  if (!value || typeof value !== 'object') return {};
  try {
    return JSON.parse(JSON.stringify(value));
  } catch (e) {
    var out = {};
    for (var key in value) {
      if (value.hasOwnProperty(key)) out[key] = value[key];
    }
    return out;
  }
}

function nowMs() {
  return Date.now();
}

export function getDesktopActivityPreset(keyOrAlias) {
  var actualKey = DESKTOP_ACTIVITY_ALIASES[keyOrAlias] || keyOrAlias;
  var preset = DESKTOP_ACTIVITY_PRESETS[actualKey];
  if (!preset) return null;
  var out = cloneObject(preset);
  out.pageKey = actualKey;
  return out;
}

export function markDesktopActivity(ctx, keyOrAlias, extra) {
  var dbase = getStatusDbase(ctx);
  if (!dbase || typeof dbase.write !== 'function') return null;
  var preset = getDesktopActivityPreset(keyOrAlias);
  if (!preset) return null;
  var patch = cloneObject(extra);
  var payload = Object.assign({}, preset, patch, {
    pageKey: patch && patch.pageKey ? patch.pageKey : preset.pageKey,
    updatedAt: nowMs(),
    active: patch && patch.active === false ? false : true
  });
  try { dbase.write(DESKTOP_ACTIVITY_KEY, payload); } catch (e) {}
  return payload;
}

export function clearDesktopActivity(ctx, keyOrAlias) {
  var dbase = getStatusDbase(ctx);
  if (!dbase || typeof dbase.read !== 'function' || typeof dbase.write !== 'function') return;
  var expected = keyOrAlias ? (DESKTOP_ACTIVITY_ALIASES[keyOrAlias] || keyOrAlias) : '';
  try {
    var current = dbase.read(DESKTOP_ACTIVITY_KEY);
    if (!expected || !current || !current.pageKey || String(current.pageKey) === String(expected)) {
      dbase.write(DESKTOP_ACTIVITY_KEY, null);
    }
  } catch (e) {}
}

export function readDesktopActivity(ctx) {
  var dbase = getStatusDbase(ctx);
  if (!dbase || typeof dbase.read !== 'function') return null;
  try {
    var data = dbase.read(DESKTOP_ACTIVITY_KEY);
    if (data && typeof data === 'object') return data;
  } catch (e) {}
  return null;
}

export function writeDesktopRuntimeStatus(ctx, payload) {
  var dbase = getStatusDbase(ctx);
  if (!dbase || typeof dbase.write !== 'function') return null;
  var value = payload && typeof payload === 'object' ? cloneObject(payload) : null;
  try { dbase.write(DESKTOP_RUNTIME_KEY, value); } catch (e) {}
  return value;
}

export function readDesktopRuntimeStatus(ctx) {
  var dbase = getStatusDbase(ctx);
  if (!dbase || typeof dbase.read !== 'function') return null;
  try {
    var data = dbase.read(DESKTOP_RUNTIME_KEY);
    if (data && typeof data === 'object') return data;
  } catch (e) {}
  return null;
}
