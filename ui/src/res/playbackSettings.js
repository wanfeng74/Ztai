export const PLAYBACK_SETTINGS_KEY = 'sys_app_playback_settings';

export const DEFAULT_PLAYBACK_SETTINGS = {
  absoluteVolume: false,
  volume: 1.0,
  brightness: 1.0,
  downloadConcurrency: 1,
  downloadSoundNotice: true,
  downloadSystemNotice: true
};

export const PAGE_BRIGHTNESS_KEYS = {
  video: 'sys_app_video_brightness',
  reader: 'sys_app_reader_brightness'
};

export const ABSOLUTE_VOLUME_PROMPT_MESSAGE = '请先调整音量再重试';

var absoluteVolumeConfirmedThisSession = false;
var playbackSettingsListeners = [];

export function clampNumber(value, min, max, fallback) {
  var n = typeof value === 'number' ? value : parseFloat(String(value));
  if (isNaN(n)) n = fallback;
  if (n < min) n = min;
  if (n > max) n = max;
  return n;
}

export function normalizePlaybackSettings(value) {
  var source = value && typeof value === 'object' ? value : {};
  return {
    absoluteVolume: source.absoluteVolume === true,
    volume: clampNumber(source.volume, 0.0, 1.0, DEFAULT_PLAYBACK_SETTINGS.volume),
    brightness: clampNumber(source.brightness, 0.2, 1.0, DEFAULT_PLAYBACK_SETTINGS.brightness),
    downloadConcurrency: Math.round(clampNumber(source.downloadConcurrency, 1, 3, DEFAULT_PLAYBACK_SETTINGS.downloadConcurrency)),
    downloadSoundNotice: source.downloadSoundNotice !== false,
    downloadSystemNotice: source.downloadSystemNotice !== false
  };
}

export function readPlaybackSettings(Dbase) {
  try {
    if (Dbase && typeof Dbase.read === 'function') {
      return normalizePlaybackSettings(Dbase.read(PLAYBACK_SETTINGS_KEY));
    }
  } catch (e) {}
  return normalizePlaybackSettings(null);
}

export function emitPlaybackSettingsChange(settings) {
  var normalized = normalizePlaybackSettings(settings);
  for (var i = 0; i < playbackSettingsListeners.length; i++) {
    try {
      playbackSettingsListeners[i](normalized);
    } catch (e) {}
  }
  return normalized;
}

export function onPlaybackSettingsChange(listener) {
  if (typeof listener !== 'function') return function() {};
  if (playbackSettingsListeners.indexOf(listener) === -1) {
    playbackSettingsListeners.push(listener);
  }
  return function() {
    var index = playbackSettingsListeners.indexOf(listener);
    if (index >= 0) playbackSettingsListeners.splice(index, 1);
  };
}

export function writePlaybackSettings(Dbase, settings) {
  var normalized = normalizePlaybackSettings(settings);
  try {
    if (Dbase && typeof Dbase.write === 'function') {
      Dbase.write(PLAYBACK_SETTINGS_KEY, normalized);
    }
  } catch (e) {}
  emitPlaybackSettingsChange(normalized);
  return normalized;
}

export function volumeToPercent(volume) {
  return Math.round(clampNumber(volume, 0.0, 1.0, DEFAULT_PLAYBACK_SETTINGS.volume) * 100);
}

export function brightnessToPercent(brightness) {
  return Math.round(clampNumber(brightness, 0.2, 1.0, DEFAULT_PLAYBACK_SETTINGS.brightness) * 100);
}

export function brightnessOverlayOpacity(brightness) {
  var b = clampNumber(brightness, 0.2, 1.0, DEFAULT_PLAYBACK_SETTINGS.brightness);
  return Math.round((1 - b) * 100) / 100;
}

export function getBridgeModule() {
  if (typeof bridge !== 'undefined') return bridge;
  try { return require('bridge'); } catch (e) {}
  return null;
}

export function getDbaseFromBridge(M) {
  if (!M) return null;
  return M.Datas || M.Dbase || (M.default && (M.default.Datas || M.default.Dbase)) || null;
}

export function getVideoFromBridge(M) {
  if (!M) return null;
  return M.Video || (M.default && M.default.Video) || null;
}

export function resolveAudioController(source) {
  if (!source) return null;
  if (typeof source.setAudioVolume === 'function') return source;
  var video = getVideoFromBridge(source);
  if (video && typeof video.setAudioVolume === 'function') return video;
  return null;
}

export function applySoftwareVolume(source, volume) {
  try {
    var controller = resolveAudioController(source);
    if (controller) {
      controller.setAudioVolume(clampNumber(volume, 0.0, 1.0, DEFAULT_PLAYBACK_SETTINGS.volume));
      return true;
    }
  } catch (e) {}
  return false;
}

export function readScopedBrightness(Dbase, key, fallbackBrightness) {
  var fallback = clampNumber(fallbackBrightness, 0.2, 1.0, DEFAULT_PLAYBACK_SETTINGS.brightness);
  try {
    if (Dbase && typeof Dbase.read === 'function') {
      var value = Dbase.read(key);
      return clampNumber(value, 0.2, 1.0, fallback);
    }
  } catch (e) {}
  return fallback;
}

export function writeScopedBrightness(Dbase, key, brightness) {
  var normalized = clampNumber(brightness, 0.2, 1.0, DEFAULT_PLAYBACK_SETTINGS.brightness);
  try {
    if (Dbase && typeof Dbase.write === 'function') {
      Dbase.write(key, normalized);
    }
  } catch (e) {}
  return normalized;
}

export function confirmAbsoluteVolumeIfNeeded(settings, modal, fallbackConfirm) {
  var normalized = normalizePlaybackSettings(settings);
  if (!normalized.absoluteVolume) return Promise.resolve(true);
  if (absoluteVolumeConfirmedThisSession) return Promise.resolve(true);

  return new Promise(function(resolve) {
    var done = false;
    function finish(confirmed) {
      if (done) return;
      done = true;
      if (confirmed) {
        absoluteVolumeConfirmedThisSession = true;
        resolve(true);
      } else {
        resolve(false);
      }
    }

    function handleFallback() {
      if (typeof fallbackConfirm === 'function') {
        try {
          var result = fallbackConfirm();
          if (result && typeof result.then === 'function') {
            result.then(function() { finish(true); }).catch(function() { finish(false); });
          } else {
            finish(result !== false);
          }
          return true;
        } catch (e) {
          finish(false);
          return true;
        }
      }
      return false;
    }

    if (typeof fallbackConfirm === 'function') {
      handleFallback();
      return;
    }

    try {
      if (modal && typeof modal.confirm === 'function') {
        modal.confirm({
              message: ABSOLUTE_VOLUME_PROMPT_MESSAGE,
              okTitle: '\u786e\u8ba4',
              cancelTitle: ''
        }, function(result) {
          if (result === '\u786e\u8ba4' || result === 'OK' || result === 'ok' || result === true || typeof result === 'undefined') {
            finish(true);
          } else if (!handleFallback()) {
            finish(false);
          }
        });
        return;
      }
    } catch (e) {}

    if (handleFallback()) return;

    try {
      if (modal && typeof modal.toast === 'function') {
        modal.toast({ message: ABSOLUTE_VOLUME_PROMPT_MESSAGE, duration: 1 });
      }
    } catch (e2) {}
    finish(true);
  });
}
