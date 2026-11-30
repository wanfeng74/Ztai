const NETEASE_DEFAULT_API_URL = 'http://38.76.172.57:45678/';

export const NETEASE_API_BASE_KEY = 'wyyyy_netease_api_base';
export const NETEASE_SESSION_KEY = 'wyyyy_netease_session';
export const NETEASE_HISTORY_KEY = 'wyyyy_listen_history';
export const NETEASE_SEARCH_HISTORY_KEY = 'wyyyy_search_history';

export const NETEASE_QUALITY_OPTIONS = [
  { code: 9, name: '超清母带', level: 'jymaster' },
  { code: 8, name: '沉浸声', level: 'sky' },
  { code: 7, name: '臻品母带', level: 'jymaster' },
  { code: 6, name: 'Hi-Res', level: 'hires' },
  { code: 5, name: '无损', level: 'lossless' },
  { code: 4, name: '极高', level: 'exhigh' },
  { code: 3, name: '较高', level: 'higher' },
  { code: 2, name: '标准', level: 'standard' },
  { code: 1, name: '试听', level: 'standard' }
];

function safeRead(Dbase, key, fallbackValue) {
  if (!Dbase || typeof Dbase.read !== 'function') return fallbackValue;
  try {
    var value = Dbase.read(key);
    return value === undefined || value === null ? fallbackValue : value;
  } catch (e) {
    return fallbackValue;
  }
}

function safeWrite(Dbase, key, value) {
  if (!Dbase || typeof Dbase.write !== 'function') return false;
  try {
    Dbase.write(key, value);
    return true;
  } catch (e) {
    return false;
  }
}

function safeDelete(Dbase, key) {
  if (!Dbase || typeof Dbase.delete !== 'function') return false;
  try {
    Dbase.delete(key);
    return true;
  } catch (e) {
    return false;
  }
}

export function getNeteaseApiBase(Dbase) {
  return NETEASE_DEFAULT_API_URL;
}

export function saveNeteaseApiBase(Dbase, base) {
  return NETEASE_DEFAULT_API_URL;
}

export function getNeteaseSession(Dbase) {
  var session = safeRead(Dbase, NETEASE_SESSION_KEY, null);
  return session && typeof session === 'object' ? session : null;
}

export function saveNeteaseSession(Dbase, session) {
  if (!session) return safeDelete(Dbase, NETEASE_SESSION_KEY);
  return safeWrite(Dbase, NETEASE_SESSION_KEY, session);
}

export function clearNeteaseSession(Dbase) {
  return safeDelete(Dbase, NETEASE_SESSION_KEY);
}

function buildUrl(base, path) {
  if (/^https?:\/\//i.test(path)) return path;
  var cleanedBase = String(base || '').replace(/\/+$/, '');
  var cleanedPath = String(path || '');
  if (!cleanedPath) return cleanedBase;
  return cleanedBase + (cleanedPath.charAt(0) === '/' ? cleanedPath : ('/' + cleanedPath));
}

function appendQuery(url, params) {
  var parts = [];
  var source = params || {};
  for (var key in source) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
    var value = source[key];
    if (value === undefined || value === null || value === '') continue;
    parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
  }
  if (!parts.length) return url;
  return url + (url.indexOf('?') > -1 ? '&' : '?') + parts.join('&');
}

function encodeForm(body) {
  var parts = [];
  var source = body || {};
  for (var key in source) {
    if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
    var value = source[key];
    if (value === undefined || value === null || value === '') continue;
    parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(value)));
  }
  return parts.join('&');
}

function resText(res) {
  return res && res.text ? res.text() : ((res && (res.body || res._body)) || '');
}

export async function requestNeteaseJson(Fetch, Dbase, path, options) {
  if (!Fetch || typeof Fetch.fetch !== 'function') return null;
  var opts = options || {};
  var method = opts.method || 'GET';
  var params = {};
  var key;
  if (opts.params) {
    for (key in opts.params) params[key] = opts.params[key];
  }
  var session = getNeteaseSession(Dbase);
  if (session && session.cookie && !params.cookie) params.cookie = session.cookie;

  var apiBase = opts.baseUrl || getNeteaseApiBase(Dbase);
  var url = buildUrl(apiBase, path);
  var body = null;
  var headers = opts.headers ? Object.assign({}, opts.headers) : {};

  if (method === 'GET') {
    url = appendQuery(url, params);
  } else {
    var formBody = {};
    if (opts.body) {
      for (key in opts.body) formBody[key] = opts.body[key];
    }
    for (key in params) formBody[key] = params[key];
    body = encodeForm(formBody);
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }

  try {
    var res = await Fetch.fetch(url, {
      method: method,
      timeout: opts.timeout || 20,
      connectTimeout: opts.connectTimeout || 10,
      headers: headers,
      body: body || undefined
    });
    if (!res || !res.ok) return null;
    var text = resText(res);
    if (!text) return null;
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

function normalizeSong(item) {
  var artists = [];
  if (item && Array.isArray(item.ar)) {
    artists = item.ar.map(function(artist) { return artist && artist.name; }).filter(Boolean);
  } else if (item && Array.isArray(item.artists)) {
    artists = item.artists.map(function(artist) { return artist && artist.name; }).filter(Boolean);
  }
  var durationMs = Number((item && (item.dt || item.duration)) || 0);
  var durationSec = Math.floor(durationMs / 1000);
  var id = String((item && (item.id || item.mid)) || '');
  return {
    song_mid: id,
    media_mid: id,
    title: (item && (item.name || item.song || item.title)) || '未知歌曲',
    singer_text: (item && (item.singer || item.artist)) || artists.join('/') || '未知歌手',
    album: (item && (item.album || (item.al && item.al.name) || (item.album && item.album.name))) || '',
    cover: (item && (item.cover || item.albumImg || item.picUrl || (item.al && item.al.picUrl) || (item.album && item.album.picUrl))) || '',
    duration: durationSec > 0 ? durationSec : Number(item && item.duration) || 0,
    fee: Number((item && (item.fee || (item.privilege && item.privilege.fee))) || 0),
    subtitle: (item && ((item.alia && item.alia[0]) || item.reason)) || '',
    sourceType: 'netease',
    platform: 'netease'
  };
}

function normalizePlaylist(item) {
  return {
    playlist_id: String((item && item.id) || ''),
    title: (item && item.name) || '未命名歌单',
    cover: (item && (item.coverImgUrl || item.picUrl)) || '',
    song_cnt: Number((item && item.trackCount) || 0),
    play_count: Number((item && (item.playCount || item.playcount)) || 0),
    description: (item && (item.description || item.copywriter)) || '',
    creator: (item && item.creator && item.creator.nickname) || '',
    platform: 'netease'
  };
}

function dedupeSongs(list) {
  var result = [];
  var seen = {};
  (list || []).forEach(function(item) {
    if (!item || !item.song_mid || seen[item.song_mid]) return;
    seen[item.song_mid] = true;
    result.push(item);
  });
  return result;
}

function firstLyricTime(line) {
  var match = String(line || '').match(/\[(\d{2}:\d{2}(?:\.\d{1,3})?)\]/);
  return match ? match[1] : '';
}

function splitLyricLine(line) {
  var matches = String(line || '').match(/^(\[[^\]]+\])+/);
  if (!matches) {
    return { tags: '', text: String(line || '').trim() };
  }
  return {
    tags: matches[0],
    text: String(line || '').substring(matches[0].length).trim()
  };
}

function mergeLyrics(mainLyric, translatedLyric) {
  if (!mainLyric || !translatedLyric) return mainLyric || translatedLyric || '';
  var translatedMap = {};
  String(translatedLyric || '').split('\n').forEach(function(line) {
    var time = firstLyricTime(line);
    if (!time) return;
    var parsed = splitLyricLine(line);
    if (parsed.text) translatedMap[time] = parsed.text;
  });
  var lines = [];
  String(mainLyric || '').split('\n').forEach(function(line) {
    if (!String(line || '').trim()) return;
    lines.push(line);
    var time = firstLyricTime(line);
    var translated = time ? translatedMap[time] : '';
    if (translated) {
      var parsed = splitLyricLine(line);
      lines.push(parsed.tags + translated);
    }
  });
  return lines.join('\n');
}

function getQualityLevel(quality) {
  var found = NETEASE_QUALITY_OPTIONS.find(function(item) { return item.code === quality; });
  return found ? found.level : 'lossless';
}

function getQualityFallbacks(quality) {
  var levels = [getQualityLevel(quality), 'jymaster', 'sky', 'hires', 'lossless', 'exhigh', 'higher', 'standard'];
  return levels.filter(function(level, index) {
    return levels.indexOf(level) === index;
  });
}

function parseSongUrl(data) {
  var rawUrl = (data && (data.url || (data.data && data.data.url) || (data.data && data.data[0] && data.data[0].url) || data.urlData)) || '';
  if (!rawUrl) return null;
  var rawSize = Number((data && (data.size || (data.data && data.data.size) || (data.data && data.data[0] && data.data[0].size))) || 0);
  var rawType = String((data && (data.type || (data.data && data.data.type) || (data.data && data.data[0] && data.data[0].type))) || '').toLowerCase();
  return {
    url: rawUrl,
    quality: (data && (data.level || data.quality || data.br)) || '',
    size: rawSize,
    type: rawType
  };
}

export async function loginWithCellphone(Fetch, Dbase, phone, password) {
  var result = await requestNeteaseJson(Fetch, Dbase, '/login/cellphone', {
    method: 'POST',
    body: { phone: phone, password: password }
  });
  if (!result || result.code !== 200 || !result.cookie) return null;
  var session = {
    cookie: result.cookie,
    profile: result.profile ? {
      userId: Number(result.profile.userId || 0),
      nickname: result.profile.nickname || '',
      avatarUrl: result.profile.avatarUrl || '',
      vipType: Number(result.profile.vipType || 0)
    } : null,
    isAnonymous: false
  };
  saveNeteaseSession(Dbase, session);
  return session;
}

export async function loginAnonymously(Fetch, Dbase) {
  var result = await requestNeteaseJson(Fetch, Dbase, '/register/anonimous');
  if (!result || result.code !== 200 || !result.cookie) return null;
  var session = {
    cookie: result.cookie,
    profile: { userId: 0, nickname: '游客', avatarUrl: '', vipType: 0 },
    isAnonymous: true
  };
  saveNeteaseSession(Dbase, session);
  return session;
}

export async function logoutNetease(Fetch, Dbase) {
  await requestNeteaseJson(Fetch, Dbase, '/logout');
  clearNeteaseSession(Dbase);
  return true;
}

export async function getLoginStatus(Fetch, Dbase) {
  var localSession = getNeteaseSession(Dbase);
  if (!localSession || !localSession.cookie) return null;
  var result = await requestNeteaseJson(Fetch, Dbase, '/login/status');
  var profile = result && result.data && result.data.profile;
  if (!result || !profile) {
    return localSession && localSession.isAnonymous ? localSession : null;
  }
  var session = {
    cookie: localSession.cookie,
    profile: {
      userId: Number(profile.userId || 0),
      nickname: profile.nickname || '',
      avatarUrl: profile.avatarUrl || '',
      vipType: Number(profile.vipType || 0)
    },
    isAnonymous: !!localSession.isAnonymous
  };
  saveNeteaseSession(Dbase, session);
  return session;
}

export async function createQrLogin(Fetch, Dbase) {
  var keyResult = await requestNeteaseJson(Fetch, Dbase, '/login/qr/key', {
    params: { timestamp: Date.now() }
  });
  var key = keyResult && keyResult.data && keyResult.data.unikey;
  if (!key) return null;
  var qrResult = await requestNeteaseJson(Fetch, Dbase, '/login/qr/create', {
    params: { key: key, qrimg: true, timestamp: Date.now() }
  });
  return {
    key: key,
    qrUrl: (qrResult && qrResult.data && qrResult.data.qrurl) || '',
    qrImage: (qrResult && qrResult.data && qrResult.data.qrimg) || '',
    statusCode: 801,
    statusText: '等待扫码'
  };
}

export async function checkQrLogin(Fetch, Dbase, key) {
  var result = await requestNeteaseJson(Fetch, Dbase, '/login/qr/check', {
    params: { key: key, timestamp: Date.now(), noCookie: true }
  });
  if (!result) return null;
  if (result.code === 803 && result.cookie) {
    saveNeteaseSession(Dbase, { cookie: result.cookie, profile: null, isAnonymous: false });
  }
  var statusMap = {
    800: '二维码已过期',
    801: '等待扫码',
    802: '等待确认',
    803: '登录成功'
  };
  return {
    key: key,
    qrUrl: '',
    qrImage: '',
    statusCode: Number(result.code || 0),
    statusText: statusMap[Number(result.code || 0)] || result.message || '状态未知'
  };
}

export async function getUserPlaylists(Fetch, Dbase, uid) {
  if (!uid) return [];
  var playlists = [];
  var offset = 0;
  var hasMore = true;
  while (hasMore) {
    var result = await requestNeteaseJson(Fetch, Dbase, '/user/playlist', {
      params: { uid: uid, limit: 100, offset: offset }
    });
    var list = result && Array.isArray(result.playlist) ? result.playlist : [];
    playlists = playlists.concat(list.map(normalizePlaylist));
    hasMore = !!(result && result.more) && list.length > 0;
    offset += list.length;
    if (!list.length) break;
  }
  return playlists;
}

export async function getRecommendPlaylists(Fetch, Dbase, limit) {
  var result = await requestNeteaseJson(Fetch, Dbase, '/recommend/resource');
  var list = result && Array.isArray(result.recommend) ? result.recommend : [];
  return list.slice(0, limit || 10).map(normalizePlaylist);
}

export async function getFallbackPlaylists(Fetch, Dbase, limit) {
  var result = await requestNeteaseJson(Fetch, Dbase, '/personalized', {
    params: { limit: limit || 10 }
  });
  var list = result && Array.isArray(result.result) ? result.result : [];
  return list.map(normalizePlaylist);
}

export async function getPersonalFmSongs(Fetch, Dbase, limit) {
  var songs = [];
  var rounds = Math.max(1, Math.ceil((limit || 12) / 3));
  for (var i = 0; i < rounds; i++) {
    var result = await requestNeteaseJson(Fetch, Dbase, '/personal_fm');
    var list = result && Array.isArray(result.data) ? result.data : [];
    songs = songs.concat(list.map(normalizeSong));
    if (!list.length) break;
  }
  return dedupeSongs(songs).slice(0, limit || 12);
}

export async function getRecommendSongs(Fetch, Dbase, limit) {
  var max = limit || 30;
  var result = await requestNeteaseJson(Fetch, Dbase, '/recommend/songs');
  var list = result && result.data && Array.isArray(result.data.dailySongs) ? result.data.dailySongs : [];
  var dailySongs = list.map(normalizeSong);
  if (dailySongs.length >= max) return dailySongs.slice(0, max);
  var fmSongs = await getPersonalFmSongs(Fetch, Dbase, max - dailySongs.length);
  return dedupeSongs(dailySongs.concat(fmSongs)).slice(0, max);
}

export async function getFallbackSongs(Fetch, Dbase, limit) {
  var max = limit || 30;
  var result = await requestNeteaseJson(Fetch, Dbase, '/personalized/newsong', {
    params: { limit: max }
  });
  var list = result && Array.isArray(result.result) ? result.result : [];
  var songs = list.map(function(item) { return normalizeSong((item && item.song) || item); });
  if (songs.length >= max) return songs.slice(0, max);
  var fmSongs = await getPersonalFmSongs(Fetch, Dbase, max - songs.length);
  return dedupeSongs(songs.concat(fmSongs)).slice(0, max);
}

export async function getNeteaseHomeData(Fetch, Dbase, limit) {
  var session = await getLoginStatus(Fetch, Dbase);
  var max = limit || 30;
  if (!session || !session.profile || !session.profile.userId || session.isAnonymous) {
    var anonymousData = await Promise.all([
      getFallbackSongs(Fetch, Dbase, max),
      getFallbackPlaylists(Fetch, Dbase, max)
    ]);
    return {
      recommendSongs: anonymousData[0],
      recommendPlaylists: anonymousData[1],
      userPlaylists: [],
      isLoggedIn: false,
      session: session
    };
  }
  var loggedData = await Promise.all([
    getRecommendSongs(Fetch, Dbase, max),
    getRecommendPlaylists(Fetch, Dbase, max),
    getUserPlaylists(Fetch, Dbase, session.profile.userId)
  ]);
  return {
    recommendSongs: loggedData[0],
    recommendPlaylists: loggedData[1],
    userPlaylists: loggedData[2],
    isLoggedIn: true,
    session: session
  };
}

export async function searchMusic(Fetch, Dbase, keyword, page, num) {
  var result = await requestNeteaseJson(Fetch, Dbase, '/cloudsearch', {
    params: {
      keywords: keyword,
      limit: num || 30,
      offset: Math.max(0, (page || 1) - 1) * (num || 30),
      type: 1
    }
  });
  var list = result && result.result && Array.isArray(result.result.songs) ? result.result.songs : [];
  return list.map(normalizeSong);
}

export async function getPlaylistDetail(Fetch, Dbase, id) {
  var detailResult = await requestNeteaseJson(Fetch, Dbase, '/playlist/detail', {
    params: { id: id, n: 100000 }
  });
  var playlist = detailResult && detailResult.playlist;
  if (!playlist) return null;
  var songs = [];
  var offset = 0;
  var keepLoading = true;
  var safetyCounter = 0;
  while (keepLoading && safetyCounter < 50) {
    safetyCounter++;
    var trackResult = await requestNeteaseJson(Fetch, Dbase, '/playlist/track/all', {
      params: { id: id, limit: 200, offset: offset }
    });
    var batch = trackResult && Array.isArray(trackResult.songs) ? trackResult.songs : [];
    songs = songs.concat(batch);
    if (batch.length < 200) keepLoading = false;
    else offset += batch.length;
    if (!batch.length) break;
  }
  var fallbackTracks = Array.isArray(playlist.tracks) ? playlist.tracks : [];
  return {
    playlist: normalizePlaylist(playlist),
    songs: (songs.length ? songs : fallbackTracks).map(normalizeSong)
  };
}

export async function getSongUrlInfo(Fetch, Dbase, songId, quality) {
  var levels = getQualityFallbacks(quality || 5);
  for (var i = 0; i < levels.length; i++) {
    var level = levels[i];
    var result = await requestNeteaseJson(Fetch, Dbase, '/song/url/v1', {
      params: { id: songId, level: level }
    });
    var first = result && Array.isArray(result.data) ? result.data[0] : null;
    var parsed = parseSongUrl(first ? Object.assign({}, first, { level: level }) : null);
    if (parsed && parsed.url) {
      parsed.quality = level;
      return parsed;
    }
  }
  var matchResult = await requestNeteaseJson(Fetch, Dbase, '/song/url/match', {
    params: { id: songId }
  });
  var parsedMatch = parseSongUrl((matchResult && matchResult.data) || matchResult);
  if (parsedMatch && parsedMatch.url) {
    parsedMatch.quality = parsedMatch.quality || 'match';
    return parsedMatch;
  }
  return null;
}

export async function getLyric(Fetch, Dbase, songId) {
  var result = await requestNeteaseJson(Fetch, Dbase, '/lyric', {
    params: { id: songId }
  });
  var mainLyric = (result && result.lrc && result.lrc.lyric) || (result && result.yrc && result.yrc.lyric) || '';
  var translatedLyric = (result && result.tlyric && result.tlyric.lyric) || '';
  return mergeLyrics(mainLyric, translatedLyric);
}

export function loadSearchHistory(Dbase) {
  var list = safeRead(Dbase, NETEASE_SEARCH_HISTORY_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveSearchHistory(Dbase, keyword) {
  var cleaned = String(keyword || '').trim();
  if (!cleaned) return [];
  var list = loadSearchHistory(Dbase).filter(function(item) { return item !== cleaned; });
  list.unshift(cleaned);
  list = list.slice(0, 10);
  safeWrite(Dbase, NETEASE_SEARCH_HISTORY_KEY, list);
  return list;
}

export function clearSearchHistory(Dbase) {
  safeWrite(Dbase, NETEASE_SEARCH_HISTORY_KEY, []);
}

export function loadListenHistory(Dbase) {
  var list = safeRead(Dbase, NETEASE_HISTORY_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function saveListenHistory(Dbase, song) {
  if (!song || !song.song_mid) return [];
  var list = loadListenHistory(Dbase).filter(function(item) {
    return item && item.song_mid !== song.song_mid;
  });
  list.unshift({
    song_mid: song.song_mid,
    media_mid: song.media_mid || song.song_mid,
    title: song.title || '',
    singer_text: song.singer_text || '',
    album: song.album || '',
    cover: song.cover || '',
    duration: song.duration || 0,
    subtitle: song.subtitle || '',
    platform: 'netease',
    sourceType: 'netease',
    time: Date.now()
  });
  list = list.slice(0, 200);
  safeWrite(Dbase, NETEASE_HISTORY_KEY, list);
  return list;
}

export function clearListenHistory(Dbase) {
  safeWrite(Dbase, NETEASE_HISTORY_KEY, []);
}

export async function probeNeteaseApi(Fetch, Dbase) {
  if (!Fetch || typeof Fetch.fetch !== 'function') {
    return { ok: false, status: 0, message: '网络模块不可用' };
  }
  var apiBase = getNeteaseApiBase(Dbase);
  var url = buildUrl(apiBase, '/login/status');
  try {
    var res = await Fetch.fetch(url, { method: 'GET', timeout: 8, connectTimeout: 5 });
    var text = resText(res);
    if (!res || !res.ok) {
      return {
        ok: false,
        status: res && res.status ? res.status : 0,
        message: text || '请求失败'
      };
    }
    try {
      var data = JSON.parse(text || '{}');
      if (data && typeof data === 'object') {
        return { ok: true, status: res.status, message: '' };
      }
    } catch (e) {}
    return {
      ok: false,
      status: res.status || 0,
      message: text || '返回数据异常'
    };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      message: e && e.message ? e.message : String(e)
    };
  }
}
