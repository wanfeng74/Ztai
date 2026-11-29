import { openKeyboard, pushDesktopNotification, clearDesktopNotifications } from './base.js';
import { createDiagBuffer } from './qq-diag.js';
import { createFollowCoalescer } from './qq-follow.js';
import {
  QQBOT_MSG_HOT_SIZE,
  QQBOT_MSG_ARCHIVE_LOAD_PAGES,
  QQBOT_MSG_UNREAD_RENDER_MAX,
  qqPersistChatMessages,
  qqLoadArchivedMessages,
  qqLoadOlderArchivePage,
  qqMergeMessageArrays,
} from './qq-message-archive.js';
// 宿主存储对同一个键有时返回数组对象、有时返回原始 JSON 字符串；
// 读错形态再写回去会把整段聊天记录冲掉（历史里出现过 144 条 → 3 条），
// 所有 ob_* 读取统一走 readStored 解析。
import { readStored, isStoreErrorEnvelope, ACCOUNT_SESSION_KEY } from './qq-account.js';
// 一次性回迁：把多账号时期遗留的 acct_<qq>_ 前缀键合并回裸键（详见模块头注释）。
import { legacyStoreKeyKind, legacyAccountKey, createLegacyFallbackStore } from './qq-legacy-merge.js';
import {
  imageStateKey,
  imageRetryDelay,
  shouldRetryImage,
  withRetryToken,
  isLikelyExpiredImageUrl,
  imagePlaceholderText,
  VIDEO_THUMBNAIL_KEYS,
  videoDurationLabel,
  MEDIA_CACHE_DIR,
  mediaCacheFileName,
  mediaFileLooksUsable,
  mediaOriginalSiblingPath,
  mediaDownscaleTempPath,
  mediaThumbPath,
  MEDIA_THUMB_WIDTH,
  isContainerMediaPath,
  mediaInstanceFileUrl,
  pickNapcatMediaSource,
  pickMediaFileId,
  mediaDownscaleFilter,
  mediaDownscaleScanCommand,
  mediaJunkScanCommand,
  parseMediaDownscaleCandidate,
  parseMediaDownscaleCandidates,
  MEDIA_DOWNSCALE_MIN_BYTES,
  MEDIA_DOWNSCALE_SWEEP_MAX,
} from './qq-media.js';
import {
  atDisplayName,
  replyPreviewText,
  shouldCollapseText,
  collapseLongText,
  textClampStyle,
  applyRecallMark,
  recallLabel,
  LONG_TEXT_LIMIT,
} from './qq-text.js';
import {
  seqGapInfo,
  shouldWarnSyncGap,
  syncGapWarningText,
} from './qq-seq.js';
import {
  buildQzonePost,
  describeUgcRight,
  normalizeAlbumList,
  normalizeAlbumMedia,
  albumListText,
  albumMediaText,
} from './qq-qzone.js';
import {
  readCursorKey,
  buildMarkReadRequest,
  locateUnreadStart,
  formatUnreadProgress,
  latestMessageId,
  unreadDividerVisible,
  unreadTargetBeforeWindow,
} from './qq-unread.js';
import { cachedReplyParts, cachedBodyParts } from './qq-parts.js';

const QQBOT_DB_KEY_POPUP_NOTICE = 'ob_popup_notice_enabled';
const QQBOT_MESSAGE_SCHEMA_VERSION = 2;
const QQBOT_MAX_MESSAGE_PARTS = 200;
const QQBOT_MAX_CUSTOM_FACES = 150;

// QQ 经典表情 id → unicode emoji 近似映射（覆盖 0-108 常用集）。
// 官方不提供经典表情图床，笔端用系统 emoji 字体渲染；未收录 id 回落 [表情]。
const QQ_CLASSIC_FACE_EMOJI = {
  0: '🙂', 1: '😒', 2: '😍', 3: '😳', 4: '😎', 5: '😭', 6: '😊', 7: '😐', 8: '😴', 9: '😢',
  10: '😓', 11: '😠', 12: '😜', 13: '😁', 14: '😮', 15: '😞', 16: '😎', 17: '😰', 18: '😫', 19: '🤮',
  20: '🤭', 21: '🥰', 22: '🙄', 23: '😏', 24: '🤤', 25: '🥱', 26: '😨', 27: '😓', 28: '😅', 29: '😌',
  30: '💪', 31: '🤬', 32: '❓', 33: '🤫', 34: '😵', 35: '😖', 36: '😔', 37: '💀', 38: '🔨', 39: '👋',
  40: '💦', 41: '👃', 42: '👏', 43: '🙈', 44: '😏', 45: '😤', 46: '😤', 47: '🥱', 48: '👎', 49: '🥺',
  50: '😢', 51: '😈', 52: '😘', 53: '😱', 54: '🥺', 55: '🔪', 56: '🍉', 57: '🍺', 58: '🏀', 59: '🏓',
  60: '☕', 61: '🍚', 62: '🐷', 63: '🌹', 64: '🥀', 65: '💝', 66: '❤️', 67: '💔', 68: '🎂', 69: '⚡',
  70: '💣', 71: '🗡️', 72: '⚽', 73: '🐞', 74: '💩', 75: '🌙', 76: '☀️', 77: '🎁', 78: '🤗', 79: '👍',
  80: '👎', 81: '🤝', 82: '✌️', 83: '🙏', 84: '🤙', 85: '✊', 86: '👊', 87: '🤟', 88: '🙅', 89: '🙆',
  90: '💞', 91: '💋', 92: '🐰', 93: '😨', 94: '🥵', 95: '🔄', 96: '🙇', 97: '↩️', 98: '🏃', 99: '👋',
  100: '🤩', 101: '🕺', 102: '😘', 103: '🧘', 104: '🧘', 105: '🙏', 106: '🫡', 107: '🍭', 108: '🍼'
};

// 表情选择器常备子集（发送端）：id + 中文名
const QQ_CLASSIC_FACE_PICKS = [
  { id: 0, name: '微笑' }, { id: 1, name: '撇嘴' }, { id: 2, name: '色' }, { id: 4, name: '得意' },
  { id: 5, name: '流泪' }, { id: 6, name: '害羞' }, { id: 8, name: '睡' }, { id: 11, name: '发怒' },
  { id: 12, name: '调皮' }, { id: 13, name: '呲牙' }, { id: 14, name: '惊讶' }, { id: 18, name: '抓狂' },
  { id: 19, name: '吐' }, { id: 20, name: '偷笑' }, { id: 21, name: '可爱' }, { id: 22, name: '白眼' },
  { id: 23, name: '傲慢' }, { id: 28, name: '憨笑' }, { id: 29, name: '悠闲' }, { id: 30, name: '奋斗' },
  { id: 32, name: '疑问' }, { id: 33, name: '嘘' }, { id: 34, name: '晕' }, { id: 49, name: '委屈' },
  { id: 52, name: '亲亲' }, { id: 53, name: '吓' }, { id: 62, name: '猪头' }, { id: 63, name: '玫瑰' },
  { id: 66, name: '爱心' }, { id: 67, name: '心碎' }, { id: 74, name: '便便' }, { id: 76, name: '太阳' },
  { id: 78, name: '拥抱' }, { id: 79, name: '强' }, { id: 80, name: '弱' }, { id: 82, name: '胜利' },
  { id: 83, name: '抱拳' }, { id: 87, name: '爱你' }, { id: 89, name: 'OK' }
];

function qqFaceEmoji(id) {
  var key = parseInt(qqString(id), 10);
  if (isNaN(key)) return '';
  return QQ_CLASSIC_FACE_EMOJI[key] || '';
}

export {
  qqFaceEmoji,
  QQ_CLASSIC_FACE_PICKS,
  qqPersistChatMessages,
  qqLoadArchivedMessages,
  qqLoadOlderArchivePage,
};

function qqString(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function qqFirstValue(source, keys) {
  var raw = source && typeof source === 'object' ? source : {};
  for (var i = 0; i < keys.length; i++) {
    var value = raw[keys[i]];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return '';
}

function qqSafeMediaUrl(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    value = value.url || value.src || value.file || value.path || '';
  }
  var url = qqString(value).replace(/[\r\n]/g, ' ').trim();
  if (!url || url.length > 2097152) return '';
  if (url.length > 8192 && url.indexOf('data:') !== 0 && url.indexOf('base64://') !== 0) return '';
  if (url.indexOf('base64://') === 0) return 'data:image/jpeg;base64,' + url.slice(9);
  if (/^(https?:\/\/|file:\/\/|data:image\/|\/userdisk\/)/i.test(url)) return url;
  return '';
}

function qqDecodeCqValue(value) {
  return qqString(value)
    .replace(/&#44;/g, ',')
    .replace(/&#91;/g, '[')
    .replace(/&#93;/g, ']')
    .replace(/&amp;/g, '&');
}

function qqParseCqParams(text) {
  var source = qqString(text);
  var out = {};
  var pieces = source.split(',');
  for (var i = 0; i < pieces.length; i++) {
    var eq = pieces[i].indexOf('=');
    if (eq <= 0) continue;
    out[pieces[i].slice(0, eq)] = qqDecodeCqValue(pieces[i].slice(eq + 1));
  }
  return out;
}

function qqStableHash(value) {
  var text = qqString(value);
  var hash = 2166136261;
  for (var i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function qqExtractForwardRawMeta(packet) {
  var result = { title: '', previewText: '', sourceName: '', resId: '', fileName: '' };
  var root = packet && typeof packet === 'object' ? packet : null;
  if (!root) return result;
  var raw = root.raw && typeof root.raw === 'object' ? root.raw : root;
  var elements = Array.isArray(raw.elements) ? raw.elements : [];
  for (var i = 0; i < elements.length; i++) {
    var item = elements[i] || {};
    var forward = item.multiForwardMsgElement || item.forwardMsgElement || item.structLongMsgElement;
    if (!forward) continue;
    var xml = qqString(forward.xmlContent);
    var idMatch = xml.match(/(?:m_resid|resid)="([^"]+)"/);
    var nameMatch = xml.match(/\bname="([^"]+)"/);
    var titles = [];
    var titleRe = /<title\b[^>]*>([\s\S]*?)<\/title>/g;
    var match;
    while ((match = titleRe.exec(xml)) !== null && titles.length < 4) {
      var line = qqDecodeCqValue(qqString(match[1]).replace(/<[^>]+>/g, '').trim());
      if (line) titles.push(line);
    }
    result.resId = qqString(forward.resId || forward.resid || (idMatch && idMatch[1]));
    result.fileName = qqString(forward.fileName || forward.filename);
    result.sourceName = qqDecodeCqValue(nameMatch && nameMatch[1]);
    result.title = titles[0] || '';
    result.previewText = titles.slice(1).join(' ');
    if (!result.previewText) {
      var summary = xml.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/);
      if (summary) result.previewText = qqDecodeCqValue(qqString(summary[1]).replace(/<[^>]+>/g, '').trim());
    }
    break;
  }
  return result;
}

function qqCreateMediaPart(type, data) {
  var raw = data && typeof data === 'object' ? data : {};
  var sourceKeys = type === 'video'
    ? ['url', 'file', 'path', 'video', 'src']
    : type === 'record'
      ? ['url', 'file', 'path', 'record', 'src']
      : ['url', 'file', 'path', 'image', 'src'];
  var rawSrc = qqString(qqFirstValue(raw, sourceKeys));
  // NapCat 的视频段 url 常常是**容器内的本地路径**（/app/.config/QQ/...），设备访问不到。
  // 控制面的 /api/v1/media/instance-file 能把它转发成 https，所以这里单独留住别丢，
  // 否则整段视频会退化成「[视频]」三个字（真机上就是这个现象）。
  var containerPath = '';
  if (rawSrc.indexOf('/app/') === 0) {
    containerPath = rawSrc;
    rawSrc = qqString(qqFirstValue(raw, ['file', 'path', 'video', 'src']));
  }
  var src = qqSafeMediaUrl(rawSrc);
  if (!src && !containerPath) return { type: 'text', text: type === 'video' ? '[视频]' : type === 'record' ? '[语音]' : '[图片]' };
  var result = { type: type, src: src };
  // 2026-09-24：留住 NapCat 的 file 标识 —— 直链过期后要靠它调 get_image 取一次新地址。
  var qqFileId = qqString(qqFirstValue(raw, ['file']));
  if (qqFileId) result.file = qqFileId;

  // 容器路径单独留一份：src 保持空，播放/下载时由控制面转发成 https。
  if (containerPath) result.containerPath = containerPath;
  if (type === 'record') {
    result.name = qqString(qqFirstValue(raw, ['name', 'file_name', 'filename']) || '语音消息');
    result.durationMs = Number(qqFirstValue(raw, ['duration_ms', 'durationMs', 'duration', 'time'])) || 0;
    if (result.durationMs > 0 && result.durationMs < 1000) result.durationMs *= 1000;
  }
  if (type === 'video') {
    // 视频消息的缩略图字段：QQ 通常给 thumbnail/cover，没有缩略图就只能显示占位块。
    var thumb = qqSafeMediaUrl(qqFirstValue(raw, VIDEO_THUMBNAIL_KEYS));
    if (thumb) result.thumb = thumb;
    result.durationMs = Number(qqFirstValue(raw, ['duration_ms', 'durationMs', 'duration'])) || 0;
  }
  return result;
}

function qqCreateFilePart(data, packet) {
  var raw = data && typeof data === 'object' ? data : {};
  return {
    type: 'file',
    name: qqString(qqFirstValue(raw, ['name', 'file_name', 'filename']) || '文件'),
    size: Number(qqFirstValue(raw, ['size', 'file_size', 'filesize'])) || 0,
    fileId: qqString(qqFirstValue(raw, ['file_id', 'fileId', 'id'])),
    src: qqSafeMediaUrl(qqFirstValue(raw, ['url', 'download_url', 'downloadUrl', 'file_url', 'fileUrl', 'file', 'path'])),
    busid: qqString(raw.busid),
    groupId: qqString((packet && packet.group_id) || raw.groupId || raw.group_id),
    userId: qqString((packet && packet.user_id) || raw.userId || raw.user_id)
  };
}

function qqCreateForwardPart(data, packet) {
  var raw = data && typeof data === 'object' ? data : {};
  var meta = qqExtractForwardRawMeta(packet);
  var forwardId = qqFirstValue(raw, ['forwardId', 'id', 'message_id', 'forward_id', 'resid', 'res_id', 'file']) || meta.resId;
  if (!forwardId) return { type: 'text', text: '[转发记录解析失败]' };
  var altId = qqFirstValue(raw, ['altForwardId', 'alt_forward_id']) || (meta.resId && qqString(meta.resId) !== qqString(forwardId) ? meta.resId : '');
  return {
    type: 'forward',
    forwardId: qqString(forwardId),
    altForwardId: qqString(altId),
    title: qqString(qqFirstValue(raw, ['title', 'name', 'summary']) || meta.title || meta.sourceName || '转发聊天记录'),
    previewText: qqString(qqFirstValue(raw, ['content', 'desc', 'preview', 'text']) || meta.previewText)
  };
}

function qqCreateMfacePart(data) {
  var raw = data && typeof data === 'object' ? data : {};
  var nested = raw.file_info && typeof raw.file_info === 'object' ? raw.file_info : {};
  var image = raw.img && typeof raw.img === 'object' ? raw.img : {};
  var src = qqSafeMediaUrl(qqFirstValue(raw, ['src', 'url', 'image', 'imageUrl', 'thumb', 'thumbUrl', 'thumbnail', 'thumbnailUrl', 'preview', 'previewUrl', 'download_url', 'downloadUrl', 'path', 'file', 'pic']) || nested.url || nested.thumb || nested.preview || image.url || image.src);
  var summary = qqString(qqFirstValue(raw, ['summary', 'name', 'label', 'title', 'face_name', 'faceName', 'emoji_name', 'emojiName', 'brief', 'text']) || '表情包');
  var result = {
    type: 'mface',
    src: src,
    summary: summary,
    emojiPackageId: qqString(qqFirstValue(raw, ['emoji_package_id', 'emojiPackageId', 'package_id', 'packageId', 'packId', 'tab_id', 'tabId'])),
    emojiId: qqString(qqFirstValue(raw, ['emoji_id', 'emojiId', 'id', 'face_id', 'faceId', 'emoticon_id', 'emoticonId'])),
    key: qqString(qqFirstValue(raw, ['key', 'download_key', 'file_id', 'fileId', 'file_key', 'fileKey', 'md5']))
  };
  if (!result.src) return { type: 'text', text: '[' + summary + ']' };
  return result;
}

function qqSegmentToPart(segment, packet) {
  if (!segment || typeof segment !== 'object' || Array.isArray(segment)) return null;
  var type = qqString(segment.type);
  var data = segment.data && typeof segment.data === 'object' ? segment.data : segment;
  if (type === 'text') {
    var text = qqString(data.text !== undefined ? data.text : segment.text);
    return text ? { type: 'text', text: text } : null;
  }
  if (type === 'image' || type === 'video' || type === 'record') return qqCreateMediaPart(type, data);
  if (type === 'mface') return qqCreateMfacePart(data);
  if (type === 'file') return qqCreateFilePart(data, packet);
  if (type === 'forward') return qqCreateForwardPart(data, packet);
  if (type === 'at') return { type: 'at', qq: qqString(data.qq), name: qqString(data.name || data.text) };
  if (type === 'reply') return { type: 'reply', id: qqString(data.id || data.message_id), text: qqString(data.text) };
  if (type === 'face') {
    // 经典表情 → unicode emoji 文本段（未收录 id 保留 [表情] 占位）
    var faceEmoji = qqFaceEmoji(qqFirstValue(data, ['id', 'faceId', 'face_id']));
    return { type: 'text', text: faceEmoji || '[表情]' };
  }
  return { type: 'text', text: type ? '[' + type + ']' : '[消息解析失败]' };
}

function qqPushPlainTextParts(out, value) {
  var text = qqDecodeCqValue(value);
  var urlRe = /https?:\/\/[^\s]+/g;
  var last = 0;
  var match;
  while ((match = urlRe.exec(text)) !== null && out.length < QQBOT_MAX_MESSAGE_PARTS) {
    if (match.index > last) out.push({ type: 'text', text: text.slice(last, match.index) });
    var url = match[0];
    if (/\.(png|jpe?g|gif|webp|bmp)(?:[?#].*)?$/i.test(url)) out.push({ type: 'image', src: url });
    else out.push({ type: 'text', text: url });
    last = match.index + url.length;
  }
  if (last < text.length && out.length < QQBOT_MAX_MESSAGE_PARTS) out.push({ type: 'text', text: text.slice(last) });
}

function qqParseTextParts(value, packet) {
  var text = qqString(value);
  var out = [];
  var re = /\[CQ:([a-zA-Z0-9_.-]+)(?:,([^\]]*))?\]/g;
  var last = 0;
  var match;
  while ((match = re.exec(text)) !== null && out.length < QQBOT_MAX_MESSAGE_PARTS) {
    if (match.index > last) qqPushPlainTextParts(out, text.slice(last, match.index));
    var part = qqSegmentToPart({ type: match[1], data: qqParseCqParams(match[2] || '') }, packet);
    if (part) out.push(part);
    last = match.index + match[0].length;
  }
  if (last < text.length && out.length < QQBOT_MAX_MESSAGE_PARTS) qqPushPlainTextParts(out, text.slice(last));
  if (!out.length && text) qqPushPlainTextParts(out, text);
  return out;
}

export function normalizeMessageParts(message, packet) {
  if (Array.isArray(message)) {
    var out = [];
    for (var i = 0; i < message.length && out.length < QQBOT_MAX_MESSAGE_PARTS; i++) {
      var segment = message[i];
      if (segment && segment.type === 'text') {
        var textParts = qqParseTextParts(segment.data && segment.data.text, packet);
        for (var j = 0; j < textParts.length && out.length < QQBOT_MAX_MESSAGE_PARTS; j++) out.push(textParts[j]);
      } else {
        var part = qqSegmentToPart(segment, packet);
        if (part) out.push(part);
      }
    }
    return out;
  }
  return qqParseTextParts(message, packet);
}

export function getOneBotTextPreview(message, packet) {
  var parts = normalizeMessageParts(message, packet);
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var part = parts[i] || {};
    if (part.type === 'text') out.push(part.text || '');
    else if (part.type === 'at') out.push('@' + (part.name || part.qq || ''));
    else if (part.type === 'reply') out.push('[回复]');
    else if (part.type === 'image') out.push('[图片]');
    else if (part.type === 'mface') out.push('[表情包]');
    else if (part.type === 'record') out.push('[语音]');
    else if (part.type === 'video') out.push('[视频]');
    else if (part.type === 'file') out.push('[文件]');
    else if (part.type === 'forward') out.push('[转发聊天记录]');
  }
  return out.join('') || '[消息]';
}

export function normalizeOneBotMessage(input, context) {
  var raw = input && typeof input === 'object' ? input : {};
  if (raw.type === 'node' && raw.data && typeof raw.data === 'object') raw = raw.data;
  if (raw.node && typeof raw.node === 'object') raw = raw.node.data && typeof raw.node.data === 'object' ? raw.node.data : raw.node;
  var sender = raw.sender && typeof raw.sender === 'object' ? raw.sender : {};
  var content = qqFirstValue(raw, ['content', 'message', 'raw_message', 'rawMessage', 'msg']);
  if (content === '' && raw.data !== undefined && (Array.isArray(raw.data) || typeof raw.data === 'string')) content = raw.data;
  var parts = normalizeMessageParts(content, raw);
  var messageId = qqFirstValue(raw, ['message_id', 'messageId', 'id', 'msg_id']);
  var senderId = qqFirstValue(raw, ['sender_id', 'user_id', 'uin']) || sender.user_id || sender.uin;
  var senderName = qqFirstValue(raw, ['sender_name', 'nickname', 'name']) || sender.card || sender.nickname || sender.name || senderId;
  var time = Number(qqFirstValue(raw, ['time', 'message_time', 'messageTime'])) || 0;
  if (time > 9999999999) time = Math.floor(time / 1000);
  return {
    schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
    msgId: messageId === '' ? null : qqString(messageId),
    senderName: qqString(senderName),
    senderId: qqString(senderId),
    text: getOneBotTextPreview(content, raw),
    parts: parts,
    time: time,
    isSelf: context && context.selfId !== undefined ? qqString(senderId) === qqString(context.selfId) : raw.isSelf === true || raw.is_self === true,
    rawMessage: content,
    rawPacket: raw
  };
}

function qqFindArrayContainer(value, paths, prefix) {
  if (Array.isArray(value)) return { found: true, path: prefix || 'direct', list: value };
  if (!value || typeof value !== 'object') return { found: false, path: '', list: [] };
  for (var i = 0; i < paths.length; i++) {
    var key = paths[i];
    if (Array.isArray(value[key])) return { found: true, path: (prefix ? prefix + '.' : '') + key, list: value[key] };
  }
  if (value.data && typeof value.data === 'object' && !Array.isArray(value.data)) {
    return qqFindArrayContainer(value.data, paths, (prefix ? prefix + '.' : '') + 'data');
  }
  return { found: false, path: '', list: [] };
}

export function normalizeForwardResponse(data) {
  var container = qqFindArrayContainer(data, ['messages', 'message', 'nodes', 'data'], '');
  var out = [];
  for (var i = 0; i < container.list.length; i++) {
    try {
      var normalized = normalizeOneBotMessage(container.list[i], {});
      if (!normalized.parts.length) normalized.parts = [{ type: 'text', text: '[消息解析失败]' }];
      if (!normalized.text) normalized.text = '[消息]';
      out.push(normalized);
    } catch (e) {
      out.push({ schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION, msgId: null, senderName: '', senderId: '', text: '[消息解析失败]', parts: [{ type: 'text', text: '[消息解析失败]' }], time: 0, isSelf: false });
    }
  }
  return { valid: container.found, path: container.path || 'none', inputCount: container.list.length, filteredCount: Math.max(0, container.list.length - out.length), items: out };
}

function qqNormalizeCustomFaceItem(item, index) {
  var raw = item && typeof item === 'object' ? item : {};
  var src = typeof item === 'string' ? qqSafeMediaUrl(item) : qqCreateMfacePart(raw).src;
  if (!src) return null;
  var packageId = qqString(qqFirstValue(raw, ['emoji_package_id', 'emojiPackageId', 'package_id', 'packageId', 'packId', 'tab_id', 'tabId']));
  var emojiId = qqString(qqFirstValue(raw, ['emoji_id', 'emojiId', 'id', 'face_id', 'faceId', 'emoticon_id', 'emoticonId']));
  var key = qqString(qqFirstValue(raw, ['key', 'download_key', 'file_id', 'fileId', 'file_key', 'fileKey', 'md5']));
  var summary = typeof item === 'string' ? '收藏表情' : qqString(qqFirstValue(raw, ['summary', 'name', 'label', 'title', 'face_name', 'faceName', 'emoji_name', 'emojiName', 'brief', 'text']) || '收藏表情');
  var nativeMface = !!(packageId && emojiId && key);
  return {
    id: nativeMface ? 'mface_' + qqStableHash(packageId + '\u0001' + emojiId + '\u0001' + key) : 'image_' + qqStableHash(src || String(index)),
    label: summary,
    src: src,
    sendMode: nativeMface ? 'mface' : 'image',
    emojiPackageId: packageId,
    emojiId: emojiId,
    key: key,
    summary: summary
  };
}

export function normalizeCustomFaceResponse(data) {
  var container = qqFindArrayContainer(data, ['faces', 'list', 'items', 'records', 'data'], '');
  var out = [];
  var seen = {};
  var limit = Math.min(container.list.length, QQBOT_MAX_CUSTOM_FACES);
  for (var i = 0; i < limit; i++) {
    var face = qqNormalizeCustomFaceItem(container.list[i], i);
    if (!face) continue;
    var dedupe = face.sendMode === 'mface'
      ? 'm:' + face.emojiPackageId + ':' + face.emojiId + ':' + face.key
      : 'i:' + face.src;
    if (seen[dedupe]) continue;
    seen[dedupe] = true;
    out.push(face);
  }
  return { valid: container.found, path: container.path || 'none', inputCount: container.list.length, filteredCount: Math.max(0, container.list.length - out.length), items: out };
}

export function buildCustomFaceSendSegment(face) {
  if (!face || typeof face !== 'object') return null;
  var src = qqSafeMediaUrl(face.src);
  var packageId = qqString(face.emojiPackageId);
  var emojiId = qqString(face.emojiId);
  var key = qqString(face.key);
  if (face.sendMode === 'mface' && packageId && emojiId && key) {
    return {
      type: 'mface',
      data: {
        emoji_package_id: packageId,
        emoji_id: emojiId,
        key: key,
        summary: qqString(face.summary || face.label || '表情包'),
        url: src
      }
    };
  }
  if (!src) return null;
  return { type: 'image', data: { file: src } };
}

export function isOneBotSuccess(packet) {
  if (!packet || typeof packet !== 'object') return false;
  if (packet.retcode !== undefined && Number(packet.retcode) !== 0) return false;
  if (packet.code !== undefined && Number(packet.code) !== 0) return false;
  if (packet.status !== undefined && packet.status !== 'ok' && packet.status !== 'success') return false;
  return true;
}

// OneBot notice 事件 → 会话内灰色提示条。
// 返回 null 表示忽略（无所属会话或未支持的类型）。
// nameOf: 可选 (userId) => 昵称；缺省用 QQ 号。
export function qqNoticeToTip(data, nameOf) {
  if (!data || typeof data !== 'object') return null;
  var t = qqString(data.notice_type);
  var sub = qqString(data.sub_type);
  var name = function (id) {
    var n = typeof nameOf === 'function' ? nameOf(id) : '';
    return n && n !== String(id) ? n : (id !== undefined && id !== null && id !== '' ? String(id) : '某人');
  };
  var gid = data.group_id;
  var time = Number(data.time) || Math.floor(Date.now() / 1000);

  if (t === 'notify') {
    if (sub === 'poke') {
      // 群戳：group_id + user_id + target_id；私戳：user_id + target_id
      var poker = name(data.user_id);
      var target = name(data.target_id);
      var chatType = gid !== undefined && gid !== null ? 'group' : 'private';
      var chatId = String(chatType === 'group' ? gid : (data.target_id !== undefined && data.target_id !== null ? data.target_id : data.user_id));
      return { chatType: chatType, chatId: chatId, time: time, text: poker + ' 戳了戳 ' + target };
    }
    if (sub === 'recall') {
      // NapCat 老版本把撤回放 notify/recall
      var rid = data.message_id;
      var op = name(data.user_id);
      return gid !== undefined && gid !== null
        ? { chatType: 'group', chatId: String(gid), time: time, text: op + ' 撤回了一条消息', recallMsgId: rid !== undefined ? String(rid) : '' }
        : { chatType: 'private', chatId: String(data.user_id), time: time, text: '对方撤回了一条消息', recallMsgId: rid !== undefined ? String(rid) : '' };
    }
    return null;
  }
  if (t === 'group_recall') {
    var operator = name(data.operator_id !== undefined && data.operator_id !== null ? data.operator_id : data.user_id);
    return { chatType: 'group', chatId: String(gid), time: time, text: operator + ' 撤回了一条消息', recallMsgId: data.message_id !== undefined ? String(data.message_id) : '' };
  }
  if (t === 'friend_recall') {
    return { chatType: 'private', chatId: String(data.user_id), time: time, text: '对方撤回了一条消息', recallMsgId: data.message_id !== undefined ? String(data.message_id) : '' };
  }
  if (t === 'group_increase') {
    var who = name(data.user_id);
    var joinText = sub === 'invite' ? who + ' 通过邀请加入了群聊' : who + ' 加入了群聊';
    return { chatType: 'group', chatId: String(gid), time: time, text: joinText };
  }
  if (t === 'group_decrease') {
    var leaver = name(data.user_id);
    var leaveText = sub === 'kick'
      ? leaver + ' 被 ' + name(data.operator_id) + ' 移出了群聊'
      : leaver + ' 退出了群聊';
    return { chatType: 'group', chatId: String(gid), time: time, text: leaveText };
  }
  if (t === 'group_ban') {
    var dur = Number(data.duration) || 0;
    var banText = dur > 0
      ? name(data.operator_id) + ' 禁言了 ' + name(data.user_id) + ' ' + (dur >= 60 ? Math.round(dur / 60) + ' 分钟' : dur + ' 秒')
      : name(data.operator_id) + ' 解除了 ' + name(data.user_id) + ' 的禁言';
    return { chatType: 'group', chatId: String(gid), time: time, text: banText };
  }
  if (t === 'group_admin') {
    return { chatType: 'group', chatId: String(gid), time: time,
      text: sub === 'set' ? name(data.user_id) + ' 成为群管理员' : name(data.user_id) + ' 被撤销了管理员' };
  }
  if (t === 'essence') {
    return { chatType: 'group', chatId: String(gid), time: time,
      text: sub === 'add' ? name(data.operator_id) + ' 设置了一条精华消息' : name(data.operator_id) + ' 移出了一条精华消息' };
  }
  return null;
}

// notice 分发主体（qqbotMixin / qqBgMixin 共用，ctx 为组件实例）：
// bg 实例走落库缓冲管道推前台；前台直连实例直接进页面消息数组。
function qqDispatchNotice(ctx, data) {
  var tip = qqNoticeToTip(data, function (uid) {
    if (typeof ctx.findFriendName === 'function') return ctx.findFriendName(uid);
    return qqBgFriendNameOf(ctx, uid);
  });
  if (!tip) return;

  var msgObj = {
    schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
    msgId: null,
    localId: 'tip_' + tip.time + '_' + qqStableHash(tip.chatId + '|' + tip.text),
    isTip: true,
    senderName: '',
    senderId: '',
    text: tip.text,
    parts: [{ type: 'text', text: tip.text }],
    time: tip.time,
    isSelf: false,
    fingerprint: qqStableHash('tip|' + tip.chatType + '|' + tip.chatId + '|' + tip.time + '|' + tip.text)
  };

  var chatName = qqBgChatNameOf(ctx, tip.chatType === 'group', tip.chatId, tip.chatType === 'group' ? '' : tip.chatId);

  // bg 管道：落库缓冲 + 会话列表聚合 + 推前台（提示条不增加未读）
  if (ctx.qqBgWs || ctx._bgMsgBuf) {
    try {
      var key = tip.chatType + '_' + tip.chatId;
      var dedupeId = 't' + tip.time + '|' + msgObj.fingerprint;
      if (!ctx._bgSeenIds) ctx._bgSeenIds = {};
      var seen = ctx._bgSeenIds[key];
      if (!seen) { seen = []; ctx._bgSeenIds[key] = seen; }
      var isDup = seen.indexOf(dedupeId) !== -1;
      if (!isDup) {
        seen.push(dedupeId);
        if (seen.length > 80) seen.shift();

        if (!ctx._bgMsgBuf) ctx._bgMsgBuf = {};
        var buf = ctx._bgMsgBuf[key];
        if (!buf) { buf = { chatType: tip.chatType, chatId: tip.chatId, msgs: [] }; ctx._bgMsgBuf[key] = buf; }
        if (buf.msgs.length < 200) buf.msgs.push(msgObj);
      }

      if (!ctx._bgChatAgg) ctx._bgChatAgg = {};
      var agg = ctx._bgChatAgg[key];
      if (!agg) { agg = { chatType: tip.chatType, chatId: tip.chatId, chatName: chatName, lastMsg: '', lastTime: 0, unreadDelta: 0 }; ctx._bgChatAgg[key] = agg; }
      agg.lastMsg = tip.text;
      agg.lastTime = tip.time;
      agg.chatName = chatName;
      if (typeof ctx._queueBgMsgFlush === 'function') ctx._queueBgMsgFlush();

      if (!isDup && typeof ctx._pushMsgToFg === 'function') ctx._pushMsgToFg(tip.chatType, tip.chatId, chatName, msgObj);
    } catch (e) {}
  }

  // 前台直连管道（本实例就是页面且没走 bg 通道时）
  if (!ctx.qqBgWs && !ctx._bgMsgBuf && typeof ctx.getMessagesArray === 'function') {
    var arr = ctx.getMessagesArray(tip.chatType, tip.chatId);
    var dupTail = false;
    for (var ti = arr.length - 1; ti >= Math.max(0, arr.length - 30); ti--) {
      if (arr[ti] && arr[ti].fingerprint === msgObj.fingerprint && Number(arr[ti].time || 0) === tip.time) { dupTail = true; break; }
    }
    if (!dupTail) arr.push(msgObj);
    if (typeof ctx.touchChat === 'function') ctx.touchChat(tip.chatType, tip.chatId, chatName, tip.text, tip.time, false);
    if (ctx.currentChat && String(ctx.currentChat.id) === String(tip.chatId) && ctx.currentChat.type === tip.chatType) {
      ctx.messages = arr;
      if (typeof ctx.scrollToBottom === 'function') ctx.scrollToBottom();
    }
  }

  // 撤回：给已缓冲/已渲染的原消息**加标记**（原文保留，气泡里显示「原消息 + 已撤回」）
  if (tip.recallMsgId) qqApplyRecall(ctx, tip.chatType, tip.chatId, tip.recallMsgId);
}

function qqApplyRecall(ctx, chatType, chatId, msgId) {
  if (!msgId) return;
  var key = chatType + '_' + chatId;
  var buf = ctx._bgMsgBuf && ctx._bgMsgBuf[key];
  if (buf && Array.isArray(buf.msgs)) {
    for (var bi = buf.msgs.length - 1; bi >= Math.max(0, buf.msgs.length - 100); bi--) {
      var bm = buf.msgs[bi];
      if (bm && String(bm.msgId) === String(msgId) && !bm.recalled) {
        // 只加标记：parttext 原样保留，气泡里原消息 + 「已撤回」一起显示。
        applyRecallMark(bm);
      }
    }
  }
  if (typeof ctx.getMessagesArray === 'function') {
    var arr = ctx.getMessagesArray(chatType, chatId);
    var touched = false;
    for (var fi = arr.length - 1; fi >= Math.max(0, arr.length - 100); fi--) {
      var fm = arr[fi];
      if (fm && String(fm.msgId) === String(msgId) && !fm.recalled) {
        applyRecallMark(fm);
        touched = true;
      }
    }
    if (touched) {
      if (ctx.currentChat && String(ctx.currentChat.id) === String(chatId) && ctx.currentChat.type === chatType) ctx.messages = arr;
      if (typeof ctx.saveChatMessagesToDB === 'function') ctx.saveChatMessagesToDB(chatType, chatId);
    }
  }
}

// bg 实例的昵称解析（好友名缓存；找不到返回 ''，qqNoticeToTip 内回落 QQ 号）
function qqBgFriendNameOf(ctx, uid) {
  var db = ctx.$qqBgDbase;
  if (!db || uid === undefined || uid === null || uid === '') return '';
  try {
    if (!ctx._bgFriendNameMap) {
      var fmap = {};
      var friends = readStored(db, 'ob_bg_friends') || [];
      for (var j = 0; j < friends.length; j++) {
        if (friends[j] && friends[j].user_id !== undefined) fmap[String(friends[j].user_id)] = friends[j].remark || friends[j].nickname || '';
      }
      ctx._bgFriendNameMap = fmap;
    }
    return ctx._bgFriendNameMap[String(uid)] || '';
  } catch (e) {
    return '';
  }
}

// bg 实例的会话名解析（群名缓存 + 私聊 QQ 号兜底）
function qqBgChatNameOf(ctx, isGroup, chatId, fallbackName) {
  if (typeof ctx._bgChatNameOf === 'function') return ctx._bgChatNameOf(isGroup, chatId, fallbackName);
  return isGroup ? '群' + chatId : (fallbackName || chatId);
}

export function isOneBotParameterError(packet) {
  if (isOneBotSuccess(packet)) return false;
  var wording = qqString((packet && (packet.wording || packet.message)) || '').toLowerCase();
  return wording.indexOf('param') >= 0 || wording.indexOf('message_id') >= 0 || wording.indexOf('参数') >= 0 || Number(packet && packet.retcode) === 1400;
}

// NapCat get_group_msg_history / get_friend_msg_history 返回项 → relay 历史包格式，
// 复用 handleHistoryMessage 的去重/排序/落库合并管线。
// 每项额外带 seq（message_seq，翻页游标）供调用方向前翻页。
export function qqNormalizeNapCatHistory(items, selfId) {
  var out = [];
  if (!Array.isArray(items)) return out;
  var selfKey = String(selfId || '');
  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    if (!it || typeof it !== 'object') continue;
    var isGroup = it.message_type === 'group' || (it.message_type === undefined && it.group_id !== undefined);
    var chatId = isGroup ? it.group_id : it.user_id;
    // 私聊中自己发的消息：user_id 缺失时用 target_id（对端）兜底，sender 是自己
    if ((chatId === undefined || chatId === null || chatId === '') && !isGroup && selfKey && it.target_id !== undefined) {
      chatId = it.target_id;
    }
    if (chatId === undefined || chatId === null || chatId === '') continue;
    var sender = it.sender && typeof it.sender === 'object' ? it.sender : {};
    var senderId = sender.user_id !== undefined && sender.user_id !== null ? String(sender.user_id) : '';
    var seq = it.message_seq !== undefined && it.message_seq !== null ? it.message_seq : it.real_id;
    out.push({
      chatType: isGroup ? 'group' : 'private',
      chatId: String(chatId),
      seq: Number(seq) || 0,
      packet: {
        chat_type: isGroup ? 'group' : 'private',
        chat_id: String(chatId),
        sender_id: senderId,
        sender_name: sender.card || sender.nickname || senderId,
        message_id: it.message_id,
        time: Number(it.time) || 0,
        message: it.message
      }
    });
  }
  return out;
}

// OneBot request 事件 → 待处理申请记录（好友申请 / 入群申请 / 邀请入群）。
// flag 是 set_*_add_request 的处理凭据，必须原样保留；缺失时用内容指纹兜底去重。
export function qqNormalizeAddRequest(data) {
  if (!data || typeof data !== 'object') return null;
  var rt = qqString(data.request_type);
  var sub = qqString(data.sub_type);
  var kind = '';
  if (rt === 'friend') kind = 'friend';
  else if (rt === 'group') kind = sub === 'invite' ? 'group_invite' : 'group_add';
  if (!kind) return null;
  var userId = qqString(data.user_id);
  var groupId = qqString(data.group_id);
  if (!userId) return null;
  var flag = qqString(data.flag);
  var time = Number(data.time) || Math.floor(Date.now() / 1000);
  return {
    id: flag || ('rf_' + qqStableHash(kind + '|' + userId + '|' + groupId + '|' + time)),
    kind: kind,
    flag: flag,
    userId: userId,
    userName: qqString(data.nickname),
    groupId: groupId,
    comment: qqString(data.comment),
    time: time,
    status: 'pending'
  };
}

export function oneBotMessageFingerprint(message) {
  var normalized = normalizeMessageParts(message, null);
  var compact = [];
  for (var i = 0; i < normalized.length; i++) {
    var part = normalized[i] || {};
    compact.push([part.type || '', part.text || '', part.src || '', part.forwardId || '', part.emojiId || '', part.key || ''].join('\u0001'));
  }
  return qqStableHash(compact.join('\u0002'));
}

function readQQBotPopupNoticeEnabled(dbase) {
  if (!dbase || typeof dbase.read !== 'function') return false;
  try {
    return dbase.read(QQBOT_DB_KEY_POPUP_NOTICE) === true;
  } catch (e) {
    return false;
  }
}

function readQQBotChatNoticeEnabled(dbase, chatType, chatId) {
  if (!dbase || typeof dbase.read !== 'function') return false;
  var type = String(chatType || '');
  var id = String(chatId || '');
  if (!type || !id) return false;
  try {
    var chatList = readStored(dbase, 'ob_chat_list') || [];
    if (!Array.isArray(chatList)) return false;
    for (var i = 0; i < chatList.length; i++) {
      var item = chatList[i];
      if (!item) continue;
      if (item.type === type && String(item.id) === id) {
        return item.noticeEnabled === true;
      }
    }
  } catch (e) {}
  return false;
}

// 本地存储写放大诊断（模块级，前台/后台两个 mixin 都能用；最多 40 条）
//
// 2026-09-24 卡顿修复：诊断过去是「每条事件写一次存储」，而宿主写一个键就整份重写
// preferences.json（真机实测 2.19MB / 每分钟 54 次整份重写）。现在先进内存环形缓冲，
// 按 DIAG_FLUSH_MS 节流落盘（默认 60 秒一次），页面隐藏/销毁时立刻落盘 —— 真机读法
// 与字段完全不变，但写放大从「每条事件」降到「每分钟一次」。
const _qqDiag = createDiagBuffer({});

// 诊断键直连宿主存储：不经过 legacy 回迁层。回迁对诊断没有意义，反而会把几周前的
// 旧环合并回来、并触发一次回写。
function diagTarget(db) {
  return (db && db.__bixiaInner) || db || null;
}

function qqStoreDiag(db, stage, info) {
  const target = diagTarget(db);
  if (!target) return;
  _qqDiag.pushStore(target, stage, info);
}

// 节流窗口未到也强制落盘（页面隐藏/销毁、或排查前手动 dump 时用）。
function qqFlushDiag(db) {
  return _qqDiag.flush(diagTarget(db));
}

function shouldPushQQBotNotice(dbase, chatType, chatId) {
  if (!readQQBotPopupNoticeEnabled(dbase)) return false;
  return readQQBotChatNoticeEnabled(dbase, chatType, chatId);
}


// qqbot.js - 前后台 QQ 连接逻辑

// ============================================================================
// 1. 前台 UI 交互 Mixin (给 qqbot.vue 使用)
// ★★★ 前台 UI 交互 Mixin ★★★
// ============================================================================
export const qqbotMixin = {
  data: function () {
    return {
      wsUrl: '',
      wsToken: '',
      wsConnected: false,
      wsState: 'idle',
      wsStatusMessage: '',
      wsConnectTimer: null,
      wsReconnectTimer: null,
      wsRetryIndex: 0,
      wsGeneration: 0,
      wsManualStop: false,
      wsAttemptStartedAt: 0,
      selfId: '',
      selfNick: '',

      showSettings: false,
      activeTab: 'chats',

      // 侧栏列表收起态（rail 常驻）；个人主页覆盖列表+消息区
      // 默认展开：进消息页不应该先看到"折起来的边栏"（首帧就是收起态，
      // 等延迟 500ms 的存储读取失败时会一直保持收起）。用户手动收起过才恢复收起。
      sideCollapsed: false,
      profileOpen: false,
      profileTab: 'profile',

      currentChat: null,
      selectedMsg: null,

      chatList: [],
      groupList: [],
      friendList: [],

      // 侧栏三列表渐进渲染（2026-10-27 卡顿优化）：Weex scroller 不回收子节点，
      // 好友 100+ 时一次性全量渲染 ≈ 千级 DOM，撞「DOM>100 即卡」铁律且常驻。
      // 先渲染前 N 行，scroller @loadmore / 点提示条再 +LOAD_MORE_STEP。
      contactRenderCounts: { chats: 0, groups: 0, friends: 0 },

      // relay 推送规则（服务端 _relay_push 指令的回执/查询结果）
      relayPushMode: 'all',
      relayPushList: [],

      messageStore: {},
      messages: [],

      displayCount: 16,
      echoCounter: 0,
      localMessageSeed: 0,
      pendingOutgoingByEcho: {},
      processedMsgIds: {},

      // 主动拉取聊天记录（NapCat get_*_msg_history，经 relay 透明转发）
      historyPulling: false,
      historyNoMore: false,
      // 手动拉取的可见反馈（modal toast 不可靠，结果一律走这行字）
      histPullStatus: '',
      _histPull: { echo: '', gen: 0, timer: null, target: null },
      _histSeqCursor: {},
      _histExhausted: {},
      _histBackfilled: {},
      // 历史批量合并：一次拉取命中多条时只落盘/刷会话/重绘各一次，
      // 避免低配设备上把渲染与写库队列堵死（表现为一直停在“正在拉取”）。
      _histBulkActive: false,
      _histBulkDirty: {},
      _histBulkLast: {},
      histPullNote: '',

      // 群成员（角色/头衔/管理操作）
      groupMembers: {},          // groupId → [ {user_id, nickname, card, role, title} ]
      groupMembersFetchedAt: {}, // groupId → ts
      groupMembersLoading: false,
      showMemberList: false,
      memberListFilter: 'all',   // all | owner | admin
      selectedMember: null,      // 成员卡片当前对象
      memberCardConfirmKick: false,
      memberOpBusy: false,
      _pendingGroupMembersEcho: '',
      _groupMembersGen: 0,
      _groupMembersTimer: null,
      _memberOpTimer: null,

      // 好友申请 / 入群申请 / 邀请入群（post_type=request）
      addRequests: [],
      addReqOpBusy: false,
      _addReqOpTimer: null,
      _addReqOpEcho: '',
      _addReqOpId: '',
      _addReqOkText: '',
      _strangerEchoMap: {},

      dbInitialized: false,
      loadingHistory: false,
      historyLoaded: false,
      // 未读进度提示：「正在加载未读消息，共 x 条，已加载 x 条」；空串表示不显示。
      unreadProgress: '',
      // 全屏未读进度遮罩（2026-09-25）：拉未读期间盖住界面，收口或 8 秒兜底后消失
      unreadOverlayVisible: false,
      unreadTotal: 0,
      unreadLoaded: 0,
      // 未读分界线：进会话时按本地已读游标定位，显示「以下为未读消息（共 N 条）」。
      unreadDividerCount: 0,
      unreadDividerAt: -1,

      // 图片/视频本地缓存：{ [msgId#partIndex]: 设备上的本地路径 }
      // 依赖宿主 <image> 直接加载 QQ 的 rkey 直链在这台设备上画不出来，
      // 改成先用宿主下载 API 落盘再以 file:// 渲染（同应用的文件/语音下载就是这么做的）。
      imgLocal: {},
      imgLoading: {},
      videoLocal: {},
      videoLocalLoading: {},
      videoThumbLocal: {},
      videoThumbBusy: {},

      backgroundMode: false,
      
      _bgSyncActive: false,
      pendingImages: [],
      // 图片容错状态：{ [msgId#partIndex]: 已重试次数 } / { ...: true 表示已放弃 }
      imgRetry: {},
      imgFailed: {},
      // 气泡用的 320px 缩略图路径（2026-09-24「加载图片就卡、加载后一直占资源」修复）：
      // 气泡显示框只有 160×160，此前却渲染 936 宽的显示副本 —— 一张 936×1248 解码后是
      // 1.2MP ≈ 4.6MB 位图，一屏 20~30 张就是 90~140MB（进程 VmRSS 实测 656MB）。
      // 缩略图解码后约 0.16MP ≈ 0.55MB，内存与解码时间都降一个数量级。
      imgThumb: {},
      // 直链过期后从 NapCat 取到的新地址（2026-09-24「过期 rkey 取新链接」）：
      // { [msgId#partIndex]: 设备可访问的 https }。只在下载时读取，不参与渲染。
      mediaFreshUrl: {},
      // 长句折叠：{ [msgId#partIndex]: true 表示已展开 }
      textExpanded: {},
      // 跳号对账：「部分消息可能未同步，下拉重试」
      syncGapWarning: '',
      // 阶段 5 D1/D2：关闭会话（本地隐藏）与群工具展示
      hiddenChats: [],
      groupSignText: '',
      groupNoticeText: '',
      groupEssenceText: '',
      // 阶段 5：QQ 空间发动态（worker_required，失败如实显示）
      qzoneContent: '',
      qzoneImages: [],
      qzoneUgcRight: 1,
      qzoneTargetUins: '',
      qzoneResultText: '',
      // 阶段 5：群相册
      groupAlbums: [],
      groupAlbumMedia: [],
      groupAlbumText: '',
      _wsPollMs: 0,
      _wsIdleTicks: 0
    };
  },

  computed: {
    wsStatusText: function () {
      var labels = {
        idle: '未连接', connecting: '连接中', connected: '已连接', reconnecting: '正在重连',
        config_error: '地址格式错误', timeout: '连接超时', network_error: '网络连接失败',
        auth_error: '令牌无效', stopped: '已手动断开'
      };
      return labels[this.wsState] || '未连接';
    },
    displayedMessages: function () {
      if (!this.messages || this.messages.length === 0) return [];
      if (this.messages.length <= this.displayCount) return this.messages;
      return this.messages.slice(this.messages.length - this.displayCount);
    },
    hasMoreMessages: function () {
      return this.messages && this.messages.length > this.displayCount;
    },

    // 群成员列表（按角色筛选后的行）
    memberRows: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return [];
      var list = this.groupMembers[this.currentChat.id] || [];
      var f = this.memberListFilter;
      var out = [];
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (!m) continue;
        if (f === 'owner' && m.role !== 'owner') continue;
        if (f === 'admin' && m.role !== 'admin') continue;
        out.push(m);
      }
      return out;
    },

    pendingAddRequestCount: function () {
      var n = 0;
      var list = this.addRequests || [];
      for (var i = 0; i < list.length; i++) {
        if (list[i] && list[i].status === 'pending') n++;
      }
      return n;
    }
  },

  beforeDestroy: function () {
    this._stopBgSync();
    if (!this.backgroundMode) {
      this.disconnectWS();
    }
    this.cancelHistoryPull();
    this.flushQQConnectionRecords();
    this.flushChatMessagesSaves();
    this.flushChatListSave();
    // 页面销毁：停掉存量清扫与统一调度器，别让定时器/ffmpeg 跟着页面泄漏
    this._stopMediaSweep();
    this._qqSchedStop();
  },

  methods: {
    // ===== 统一任务调度器（2026-10-25 卡顿修复）=====
    // 真机取证：宿主（Weex）的事件循环一拍只伺候一个定时器，页面里并存的
    // setInterval（WS 轮询 / 图片下载 / 缩略图 / 降采样 / 语音状态…）会互相饿死，
    // 表现为整页僵住、点不动。这里把周期任务全部收进**一条** setTimeout 链：
    // 同一时刻只有一个宿主定时器，每拍最多执行一个到期任务，其余顺延。
    _qqSchedEnsure: function () {
      if (!this._qqSched) this._qqSched = { tasks: {}, timer: null, ticking: false, stopped: false, seq: 0 };
      return this._qqSched;
    },
    _qqSchedHasTasks: function (sched) {
      for (var k in sched.tasks) {
        if (Object.prototype.hasOwnProperty.call(sched.tasks, k) && sched.tasks[k]) return true;
      }
      return false;
    },
    _qqSchedAdd: function (name, intervalMs, fn) {
      var sched = this._qqSchedEnsure();
      var interval = Math.max(16, Number(intervalMs) || 100);
      sched.tasks[name] = {
        name: name,
        interval: interval,
        fn: fn,
        nextAt: Date.now() + interval
      };
      this._qqSchedKick();
    },
    _qqSchedRemove: function (name) {
      var sched = this._qqSched;
      if (!sched || !sched.tasks[name]) return;
      delete sched.tasks[name];
      if (!this._qqSchedHasTasks(sched) && sched.timer) {
        clearTimeout(sched.timer);
        sched.timer = null;
      }
      this._qqSchedKick();
    },
    _qqSchedRemovePrefix: function (prefix) {
      var sched = this._qqSched;
      if (!sched || !sched.tasks) return;
      var pre = String(prefix || '');
      if (!pre) return;
      var names = Object.keys(sched.tasks);
      for (var i = 0; i < names.length; i++) {
        if (names[i].indexOf(pre) === 0) delete sched.tasks[names[i]];
      }
      if (!this._qqSchedHasTasks(sched) && sched.timer) {
        clearTimeout(sched.timer);
        sched.timer = null;
      }
      this._qqSchedKick();
    },
    _qqSchedKick: function () {
      var self = this;
      var sched = this._qqSchedEnsure();
      if (sched.stopped || sched.timer || sched.ticking) return;
      if (!this._qqSchedHasTasks(sched)) return;
      sched.timer = setTimeout(function () { self._qqSchedTick(); }, 16);
    },
    _qqSchedTick: function () {
      var self = this;
      var sched = this._qqSched;
      if (!sched || sched.stopped) return;
      sched.timer = null;
      sched.ticking = true;
      var now = Date.now();
      var pick = null;
      for (var name in sched.tasks) {
        if (!Object.prototype.hasOwnProperty.call(sched.tasks, name)) continue;
        var t = sched.tasks[name];
        if (!t) continue;
        if (!pick || t.nextAt < pick.nextAt) pick = t;
      }
      if (pick && pick.nextAt <= now) {
        pick.nextAt = now + pick.interval;
        try { pick.fn(); } catch (e) {}
      }
      sched.ticking = false;
      if (!this._qqSched || this._qqSched.stopped) return;
      var earliest = 0;
      for (var k in sched.tasks) {
        if (!Object.prototype.hasOwnProperty.call(sched.tasks, k)) continue;
        var task = sched.tasks[k];
        if (!task) continue;
        if (!earliest || task.nextAt < earliest) earliest = task.nextAt;
      }
      if (!earliest) return;   // 没任务了就停表，别留空转定时器
      var delay = Math.max(16, earliest - Date.now());
      sched.timer = setTimeout(function () { self._qqSchedTick(); }, delay);
    },
    _qqSchedStop: function () {
      var sched = this._qqSched;
      if (!sched) return;
      sched.stopped = true;
      if (sched.timer) { clearTimeout(sched.timer); sched.timer = null; }
      sched.tasks = {};
    },

    loadMoreMessages: function () {
      // 内存里还有没显示的 → 一次多显示 30 条（旧值 50：列表不虚拟化，50 行≈一屏半，
      // 低配笔上会明显顿一下）；当前内存已显示完 → 先从归档分页取更早的一页。
      if (this.messages && this.messages.length > this.displayCount) { this.displayCount += 30; return; }
      var chat = this.currentChat;
      if (!chat) return;
      if (this.loadOlderMessages(chat.type, chat.id) > 0) this.displayCount += 30;
    },

    // 从归档分页加载更早的聊天记录（每次一页，追加到内存列表头部）
    loadOlderMessages: function (chatType, chatId) {
      var key = chatType + '_' + chatId;
      if (!this._msgArchiveNextOlderPage) this._msgArchiveNextOlderPage = {};
      var next = this._msgArchiveNextOlderPage[key];
      if (next === undefined || next === null) next = 0;
      next = Number(next);
      if (!(next >= 0)) return 0;
      var page = qqLoadOlderArchivePage(this.$qqDbase, chatType, chatId, next);
      if (!page.length) { this._msgArchiveNextOlderPage[key] = -1; return 0; }
      var older = [];
      for (var i = 0; i < page.length; i++) {
        var m = this.normalizeStoredMessage(page[i]);
        if (m) { m._archived = true; older.push(m); }
      }
      if (!older.length) { this._msgArchiveNextOlderPage[key] = -1; return 0; }
      var arr = this.getMessagesArray(chatType, chatId);
      this.messageStore[key] = older.concat(arr);
      if (this._msgSeenMap) delete this._msgSeenMap[key];
      this._msgArchiveNextOlderPage[key] = next - 1;
      if (this.currentChat && String(this.currentChat.id) === String(chatId) && this.currentChat.type === chatType) {
        this.messages = this.messageStore[key];
      }
      return older.length;
    },

    initQQBridge: function (externalBridge) {
      var M = externalBridge || null;
      if (!M) { try { M = require('bridge'); } catch (e) {} }
      if (!M && typeof bridge !== 'undefined') M = bridge;

      if (M) {
        var actualM = M.default ? M.default : M;
        this.$qqBridge = actualM;
        this.$qqFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch : null;
        this.$qqDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                      : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase : null;
      }

      this.initDatabase();
      // 数据库就绪后、读消息之前把历史 acct_<qq>_ 键接回裸键（一次性回迁）。
      this.migrateAccountScopedStoreBack();
      this.loadSettings();
      this.loadAllChatsFromDB();
      this.loadAddRequestsFromDB();
      this.loadHiddenChats();
    },

    initDatabase: function () {
      if (!this.$qqDbase || this.dbInitialized) return;
      try {
        var testRead = this.$qqDbase.read('ob_db_init');
        if (!testRead || Number(testRead.version || 0) < QQBOT_MESSAGE_SCHEMA_VERSION) {
          this.$qqDbase.write('ob_db_init', { initialized: true, version: QQBOT_MESSAGE_SCHEMA_VERSION });
        }
        this.dbInitialized = true;
        this.runStoreProbe();
      } catch (e) {}
    },

    saveBackgroundMode: function () {
      if (!this.$qqDbase) return;
      try { this.$qqDbase.write('ob_background_mode', this.backgroundMode); } catch(e) {}
    },

    loadBackgroundMode: function () {
      if (!this.$qqDbase) return;
      try {
        var val = this.$qqDbase.read('ob_background_mode');
        this.backgroundMode = (val === true);
      } catch(e) {}
    },

    loadSettings: function () {
      if (!this.$qqDbase) return;
      this.loadBackgroundMode();
      try {
        var saved = this.$qqDbase.read('ob_ws_config');
        if (saved) {
          if (saved.wsUrl) this.wsUrl = saved.wsUrl;
          if (saved.wsToken) this.wsToken = saved.wsToken;
          if (saved.selfId) this.selfId = saved.selfId;
          if (saved.selfNick) this.selfNick = saved.selfNick;

          if (this.backgroundMode) {
            this._startBgSync();
          } else if (this.wsUrl && this.$qqFetch && this.$qqFetch.WebSocket) {
            var self = this;
            setTimeout(function () { self.connectWS(); }, 300);
          }
        }
      } catch (e) {}
    },

    saveSettings: function () {
      if (!this.$qqDbase) return;
      try {
        // direct 标记必须带着旧值续写（2026-10-05）：入口页判断"后台引擎连的是不是
        // 直连"全靠它，这里一洗掉，下次进笔上QQ 就认不出直连用户了。
        var prev = null;
        try { prev = this.$qqDbase.read('ob_ws_config') || null; } catch (e) {}
        // 空 token 不洗旧值（2026-10-19）：状态里的 token 尚未就位时保存，
        // 不能把已存的 token 抹成空（引擎照着连就裸连 401）。
        var keepToken = (!String(this.wsToken || '').trim() && prev && prev.wsToken
          && String(prev.wsUrl || '').trim() === String(this.wsUrl || '').trim())
          ? prev.wsToken : this.wsToken;
        this.$qqDbase.write('ob_ws_config', {
          wsUrl: this.wsUrl, wsToken: keepToken,
          selfId: this.selfId, selfNick: this.selfNick,
          direct: this._isDirectConnection === true || (prev && prev.direct === true) || false
        });
      } catch (e) {}
    },

    _startBgSync: function () {
      if (this._bgSyncActive) return;
      this._bgSyncActive = true;
      var self = this;

      this._fullSyncFromDB();

      this._bgMsgHandler = function (e) {
        var payload = e.data || e;
        if (!payload) return;
        self._handleBgPush(payload);
      };

      this._bgStateHandler = function (e) {
        var payload = e.data || e;
        if (!payload) return;
        self._handleBgStateChange(payload);
      };

      if (typeof $falcon !== 'undefined') {
        $falcon.on('qqbot_bg_msg', this._bgMsgHandler);
        $falcon.on('qqbot_bg_state', this._bgStateHandler);
      }

      this._notifyBgEngine('fg_opened', {});
    },

    _stopBgSync: function () {
      if (!this._bgSyncActive) return;
      this._bgSyncActive = false;

      if (typeof $falcon !== 'undefined') {
        if (this._bgMsgHandler) {
          try { $falcon.off('qqbot_bg_msg', this._bgMsgHandler); } catch(e) {}
          this._bgMsgHandler = null;
        }
        if (this._bgStateHandler) {
          try { $falcon.off('qqbot_bg_state', this._bgStateHandler); } catch(e) {}
          this._bgStateHandler = null;
        }
      }

      this._notifyBgEngine('fg_closed', {});
    },

    _notifyBgEngine: function (action, data) {
      if (typeof $falcon === 'undefined' || typeof $falcon.trigger !== 'function') return false;
      try {
        $falcon.trigger('qqbot_bg_command', {
          action: action,
          data: data || {}
        });
        return true;
      } catch (e) {
        return false;
      }
    },

    _fullSyncFromDB: function () {
      if (!this.$qqDbase) return;
      try {
        var bgState = readStored(this.$qqDbase, 'ob_bg_state') || readStored(this.$qqDbase, 'qqbot_bg_state');
        if (bgState) {
          // 直连用户前台自持连接，不被引擎的落盘状态覆盖（同 _handleBgStateChange）
          if (this._isDirectConnection !== true) {
            this.wsConnected = bgState.connected || false;
            this.wsState = bgState.state || (this.wsConnected ? 'connected' : 'idle');
          }
          this.selfNick = bgState.nick || this.selfNick;
        }

        var config = readStored(this.$qqDbase, 'ob_ws_config');
        if (config) {
          this.selfId = config.selfId || this.selfId;
          this.selfNick = config.selfNick || this.selfNick;
        }

        var chatData = readStored(this.$qqDbase, 'ob_chat_list') || [];
        if (chatData.length > 0) this.chatList = chatData;

        var friends = readStored(this.$qqDbase, 'ob_bg_friends');
        if (Array.isArray(friends)) this.friendList = friends;
        var groups = readStored(this.$qqDbase, 'ob_bg_groups');
        if (Array.isArray(groups)) this.groupList = groups;

        if (this.currentChat) {
          var key = this.currentChat.type + '_' + this.currentChat.id;
          this.messageStore[key] = this.loadMessagesFromDB(this.currentChat.type, this.currentChat.id);
          this.messages = this.messageStore[key];
        }
      } catch (e) {}
    },

    _handleBgPush: function (payload) {
      var type = payload.type;

      if (type === 'new_message') {
        var msg = payload.message;
        var chatType = payload.chatType;
        var chatId = String(payload.chatId);
        var chatName = payload.chatName || chatId;

        if (!msg) return;

        var msgArray = this.getMessagesArray(chatType, chatId);
        
        var isDup = false;
        if (msg.msgId) {
          for (var i = msgArray.length - 1; i >= Math.max(0, msgArray.length - 50); i--) {
            if (msgArray[i].msgId === msg.msgId) { isDup = true; break; }
          }
        } else if (msg.fingerprint) {
          // 提示条等无 msgId 消息：指纹 + 时间兜底去重（多 bg 引擎并存时防重）
          for (var fi = msgArray.length - 1; fi >= Math.max(0, msgArray.length - 30); fi--) {
            if (msgArray[fi] && msgArray[fi].fingerprint === msg.fingerprint && Number(msgArray[fi].time || 0) === Number(msg.time || 0)) { isDup = true; break; }
          }
        }

        if (isDup) return;
        msgArray.push(msg);

        this.touchChat(chatType, chatId, chatName, msg.text, msg.time, msg.isSelf);

        if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
          this.messages = msgArray;
          this.clearUnread(chatType, chatId);
          this.scrollToBottom();
        }

        return;
      }

      if (type === 'send_ack' && payload.packet) {
        this.handleEcho(payload.packet);
        return;
      }

      if (type === 'chat_list_update') {
        if (Array.isArray(payload.chatList)) {
          this.chatList = payload.chatList;
        }
        return;
      }

      if (type === 'push_rule') {
        this.handleRelayPushRule({ retcode: 0, data: payload.data });
        return;
      }

      if (type === 'friend_list') {
        if (Array.isArray(payload.data)) this.friendList = payload.data;
        return;
      }

      if (type === 'group_list') {
        if (Array.isArray(payload.data)) this.groupList = payload.data;
        return;
      }

      if (type === 'custom_face_list' && payload.packet) {
        if (typeof this.handleCustomFaceListResult === 'function') {
          this.handleCustomFaceListResult(payload.packet);
        }
        return;
      }

      if (type === 'forward_msg_list' && payload.packet) {
        if (typeof this.handleForwardResult === 'function') {
          this.handleForwardResult(payload.packet);
        }
        return;
      }

      if (type === 'history_pull' && payload.packet) {
        this.handleHistoryPullResult(payload.packet);
        return;
      }

      if (type === 'relay_history' && payload.packet) {
        // 后台引擎转发的 _relay_history 标准 OneBot echo 回包，走前台 handleEcho 统一消费。
        this.handleEcho(payload.packet);
        return;
      }

      if (type === 'group_members' && payload.packet) {
        this.handleGroupMembersResult(payload.packet);
        return;
      }

      if (type === 'member_op' && payload.packet) {
        this.handleMemberOpResult(payload.packet);
        return;
      }

      if (type === 'add_request_event' && payload.request) {
        this.ingestAddRequest(payload.request);
        return;
      }

      if (type === 'add_req_op' && payload.packet) {
        this.handleAddReqOpResult(payload.packet);
        return;
      }

      if (type === 'stranger_info' && payload.packet) {
        this.handleStrangerInfoResult(payload.packet);
        return;
      }
    },

    _handleBgStateChange: function (payload) {
      // 直连（2026-10-05）：前台有自己的连接，横幅状态只反映自己的 socket。
      // 引擎可能因原生存储里的旧配置自己抖动重连，若放它覆盖前台状态，
      // 表现就是"时连时断"（实际前台连接一直是好的）。
      var directOwn = this._isDirectConnection === true;
      if (!directOwn && payload.connected !== undefined) {
        this.wsConnected = payload.connected;
        if (!payload.connected) this._failAllOutgoing('后台连接已断开，点下方失败提示重试');
        this.wsState = payload.state || (payload.connected ? 'connected' : (this.wsManualStop ? 'stopped' : 'reconnecting'));
      }
      if (payload.statusMessage !== undefined) this.wsStatusMessage = payload.statusMessage || '';
      if (payload.nick) {
        this.selfNick = payload.nick;
      }
      if (payload.selfId) {
        this.selfId = payload.selfId;
      }
    },

    getMessagesArray: function (chatType, chatId) {
      var key = chatType + '_' + chatId;
      if (!Array.isArray(this.messageStore[key])) {
        // 数据库还没就绪时绝不能把空数组缓存下来：初始化完成后不会再重读，
        // 下一条消息落盘就会把整段历史冲成 1 条（线上出现过 144 条 → 1 条）。
        if (!this.$qqDbase || !this.dbInitialized) return [];
        var dbMessages = this.loadMessagesFromDB(chatType, chatId);
        this.messageStore[key] = dbMessages || [];
      } else if (this._msgLoadFailed && this._msgLoadFailed[key]) {
        // 上次读取失败（固件返回错误信封）：隔几秒重试一次，成功后与内存合并，
        // 这样"读失败期间收到的新消息"和"库里原有历史"都不会丢。
        var now = Date.now();
        if (now - Number(this._msgLoadRetryAt && this._msgLoadRetryAt[key] || 0) > 5000) {
          if (!this._msgLoadRetryAt) this._msgLoadRetryAt = {};
          this._msgLoadRetryAt[key] = now;
          var retried = this.loadMessagesFromDB(chatType, chatId);
          if (!this._msgLoadFailed[key]) this.messageStore[key] = qqMergeMessageArrays(retried, this.messageStore[key]);
        }
      }
      return this.messageStore[key];
    },

    // 消息去重索引：以数组引用判断有效性（重载/裁剪后自动重建），
    // 把历史回放的逐条去重从 O(n²) 降为 O(n)。
    _seenKeysFor: function (key, msgArray) {
      if (!this._msgSeenMap) this._msgSeenMap = {};
      var seen = this._msgSeenMap[key];
      if (seen && seen.__arr === msgArray) return seen;
      seen = {};
      var arr = msgArray || [];
      for (var i = 0; i < arr.length; i++) {
        var m = arr[i];
        if (!m) continue;
        seen[m.time + '|' + m.senderId + '|' + m.text] = true;
      }
      seen.__arr = msgArray;
      this._msgSeenMap[key] = seen;
      return seen;
    },

    // ===== 同步缓存预热（消息不丢的前提）=====
    // 关键事实：宿主 Falcon 存储的同步 read 只能看到"本会话 hydrate 过的键"，
    // 未预热的键会 miss 回原生 Dbase（Falcon 写进去的数据不在那里），读回来是
    // 空对象。表现就是"文件里明明有整段聊天记录，进应用却是空的"，紧接着把
    // 历史覆盖成最新 1 条。所以启动/打开会话时必须按会话键显式预热一次。
    hydrateStoredKeys: async function (keys) {
      if (!this._hydrateStore || !Array.isArray(keys) || !keys.length) return 0;
      if (!this._hydratedKeys) this._hydratedKeys = {};
      var self = this;
      // 历史 acct_<qq>_ 键也必须一起预热：Falcon 存储的同步 read 只能看到 hydrate
      // 过的键，没预热的话回退读永远 miss，回迁会静默失效（用户就"看不到旧数据"）。
      var legacyQq = String(this._legacyAccountQq || '');
      var todo = [];
      var enqueue = function (value) {
        var k = String(value == null ? '' : value);
        if (!k || self._hydratedKeys[k]) return;
        self._hydratedKeys[k] = true;
        todo.push(k);
        var legacy = legacyAccountKey(k, legacyQq);
        if (legacy && !self._hydratedKeys[legacy]) {
          self._hydratedKeys[legacy] = true;
          todo.push(legacy);
        }
      };
      for (var i = 0; i < keys.length; i++) enqueue(keys[i]);
      if (!todo.length) return 0;
      try { await this._hydrateStore(todo); } catch (e) {}
      return todo.length;
    },

    // 单会话预热：热窗口 + 归档元数据 + 最近几页归档 + 已读游标
    hydrateChatMessages: async function (chatType, chatId) {
      var prefix = chatType + '_' + chatId;
      await this.hydrateStoredKeys(['ob_msg_' + prefix, 'ob_msgarc_meta_' + prefix, readCursorKey(chatType, chatId)]);
      var meta = null;
      try { meta = readStored(this.$qqDbase, 'ob_msgarc_meta_' + prefix); } catch (e) { meta = null; }
      var sealed = Math.max(0, Number(meta && meta.sealed) || 0);
      var pages = [];
      // 必须覆盖 qqLoadArchivedMessages 实际会读的页：LOAD_PAGES 个已封页（sealed-1 … sealed-LOAD_PAGES）
      // 加上开口页 sealed。旧写法少预热一页（LOAD_PAGES=2 时没预热 sealed-2），
      // 在"同步读只对 hydrate 过的键可见"的宿主上，那一页会被读成空 → 本机历史少一段。
      var from = Math.max(0, sealed - QQBOT_MSG_ARCHIVE_LOAD_PAGES);
      for (var p = from; p <= sealed; p++) pages.push('ob_msgarc_' + prefix + '_' + p);
      if (pages.length) await this.hydrateStoredKeys(pages);
      return true;
    },

    // 启动时预热所有已知会话的消息键（上限 400 个键，避免异常列表拖慢启动）
    hydrateAllChatMessages: async function () {
      var list = Array.isArray(this.chatList) ? this.chatList : [];
      var keys = [];
      var cursorKeys = [];
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (!c || !c.id || !c.type) continue;
        // 已读游标单独一批：不能挤占 400 个消息键的额度（会话多时会把消息预热挤掉）。
        if (keys.length < 400) {
          keys.push('ob_msg_' + c.type + '_' + c.id);
          keys.push('ob_msgarc_meta_' + c.type + '_' + c.id);
        }
        if (cursorKeys.length < 400) cursorKeys.push(readCursorKey(c.type, c.id));
        if (keys.length >= 400 && cursorKeys.length >= 400) break;
      }
      var hydratedMessages = await this.hydrateStoredKeys(keys);
      var hydratedCursors = await this.hydrateStoredKeys(cursorKeys);
      return hydratedMessages + hydratedCursors;
    },

    // 预热完把当前会话重新读一遍：内存里可能还是启动早期读到的空表
    reloadCurrentChatFromStore: function () {
      if (!this.currentChat) return false;
      var type = this.currentChat.type;
      var id = this.currentChat.id;
      var arr = this.loadMessagesFromDB(type, id);
      if (!Array.isArray(arr)) return false;
      this.messageStore[type + '_' + id] = arr;
      this.messages = arr;
      return true;
    },

    // 打开会话时预热该会话（异步，条数变多才替换，避免闪回旧内容）
    hydrateChatMessagesThenReload: function (chatType, chatId) {
      var self = this;
      if (typeof this.hydrateChatMessages !== 'function') return;
      this.hydrateChatMessages(chatType, chatId).then(function () {
        if (!self.currentChat) return;
        if (String(self.currentChat.id) !== String(chatId) || self.currentChat.type !== chatType) return;
        var arr = self.loadMessagesFromDB(chatType, chatId);
        var have = self.messages ? self.messages.length : 0;
        if (Array.isArray(arr) && arr.length > have) {
          self.messageStore[chatType + '_' + chatId] = arr;
          self.messages = arr;
        }
        // 本地补齐后重算未读进度：全部到位就自动收起提示行。
        if (typeof self.updateUnreadProgress === 'function') self.updateUnreadProgress();
      }).catch(function () {});
    },

    loadMessagesFromDB: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return [];
      try {
        var rawStored = this.$qqDbase.read('ob_msg_' + chatType + '_' + chatId);
        var stored = rawStored;
        if (typeof stored === 'string') { try { stored = JSON.parse(stored); } catch (e) { stored = null; } }
        if (!this._msgLoadFailed) this._msgLoadFailed = {};
        this._msgLoadFailed[chatType + '_' + chatId] = isStoreErrorEnvelope(rawStored) ? true : false;
        if (!Array.isArray(stored)) stored = [];
        var messages = [];
        var migrated = false;
        for (var i = 0; i < stored.length; i++) {
          var message = this.normalizeStoredMessage(stored[i]);
          if (message) {
            messages.push(message);
            if (Number((stored[i] && stored[i].schemaVersion) || 0) < QQBOT_MESSAGE_SCHEMA_VERSION) migrated = true;
          }
        }
        if (migrated && messages.length > 0) this.$qqDbase.write('ob_msg_' + chatType + '_' + chatId, messages);
        // 归档分页：更早的历史不丢，但默认只加载最新几页（其余点"加载更多"再取），
        // 保证点开聊天永远是"热窗口直达"，不被几万条历史拖慢。
        var archive = qqLoadArchivedMessages(this.$qqDbase, chatType, chatId, QQBOT_MSG_ARCHIVE_LOAD_PAGES);
        if (archive.messages.length) {
          var older = [];
          for (var j = 0; j < archive.messages.length; j++) {
            var am = this.normalizeStoredMessage(archive.messages[j]);
            if (am) { am._archived = true; older.push(am); }   // 已归档标记：避免重复归档
          }
          if (older.length) messages = older.concat(messages);
        }
        if (!this._msgArchiveNextOlderPage) this._msgArchiveNextOlderPage = {};
        this._msgArchiveNextOlderPage[chatType + '_' + chatId] = archive.nextOlderPage;
        this._storeDiag('load', {
          key: chatType + '_' + chatId,
          rawType: typeof rawStored,
          envelope: isStoreErrorEnvelope(rawStored) ? 1 : 0,
          rawKeys: rawStored && typeof rawStored === 'object' && !Array.isArray(rawStored) ? Object.keys(rawStored).slice(0, 5).join('|') : '',
          n: messages.length,
          archived: archive.total
        });
        return messages;
      } catch (e) { this._storeDiag('load_error', { key: chatType + '_' + chatId, error: String(e && e.message || e) }); return []; }
    },

    normalizeStoredMessage: function (message) {
      if (!message || typeof message !== 'object' || Array.isArray(message)) return null;
      var rawPacket = message.rawPacket && typeof message.rawPacket === 'object' ? message.rawPacket : null;
      // 当前 schema 的持久化数据已含解析结果（parts/text），直接复用；
      // 仅旧 schema（parts 格式可能不同）才回退重解析。
      // 旧版对每条消息重跑 CQ 解析 + 预览提取 + 两次大载荷 JSON.stringify，
      // 上千条消息时打开会话即冻结——这是加载卡顿的主因。
      var partsUsable = Array.isArray(message.parts) && message.parts.length > 0
        && Number(message.schemaVersion || 0) >= QQBOT_MESSAGE_SCHEMA_VERSION;
      var parsedParts = partsUsable ? message.parts : null;
      var text = this.qqSafeString(message.text || '');
      if (!parsedParts || !text) {
        var rawSource = rawPacket && rawPacket.message !== undefined
          ? rawPacket.message
          : message.rawMessage !== undefined
            ? message.rawMessage
            : null;
        if (rawSource !== undefined && rawSource !== null) {
          if (!parsedParts) parsedParts = normalizeMessageParts(rawSource, rawPacket || message);
          if (!text) {
            var preview = getOneBotTextPreview(rawSource, rawPacket || message);
            if (preview && preview !== '[消息]') text = preview;
          }
        }
      }
      if (!parsedParts || !parsedParts.length) {
        if (Array.isArray(message.parts)) parsedParts = normalizeMessageParts(message.parts, rawPacket || message);
        else parsedParts = [];
      }
      var normalized = {
        schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
        senderName: this.qqSafeString(message.senderName || message.senderId || ''),
        senderId: this.qqSafeString(message.senderId || ''),
        text: text,
        msgId: message.msgId === undefined || message.msgId === null ? null : this.qqSafeString(message.msgId),
        localId: this.qqSafeString(message.localId || ''),
        sendStatus: this.qqSafeString(message.sendStatus || ''),
        time: Number(message.time) || 0,
        isSelf: message.isSelf === true,
        parts: parsedParts
      };
      if (message.isRecalled === true || message.recalled === true) normalized.isRecalled = true;
      // isTip 必须带回：撤回/戳一戳等提示条存库后若丢失该标记，
      // 会以普通气泡渲染（看起来像对方发了一条"XX 撤回了一条消息"）
      if (message.isTip === true) normalized.isTip = true;
      // 消息事件 sender 自带的群角色/头衔（成员表未加载时的兜底展示）
      if (message.senderRole) normalized.senderRole = this.qqSafeString(message.senderRole);
      if (message.senderTitle) normalized.senderTitle = this.qqSafeString(message.senderTitle);
      if (message.sendError) normalized.sendError = this.qqSafeString(message.sendError);
      if (message.fingerprint) normalized.fingerprint = this.qqSafeString(message.fingerprint);
      // 载荷大小校验只需在入库（新消息）时做；加载自家 DB 的数据直接保留，
      // 否则每条消息两次 stringify 大载荷，且旧数据会被静默丢弃
      if (message.rawMessage !== undefined && message.rawMessage !== null) normalized.rawMessage = message.rawMessage;
      if (rawPacket) normalized.rawPacket = message.rawPacket;
      return normalized;
    },

    saveChatMessagesToDB: function (chatType, chatId) {
      // 防抖入口：消息风暴/刷屏期间合并为一次落盘（旧版每条消息都全量
      // 序列化 ~500 条 + 拷贝全部消息对象，是收消息时卡顿的主因）。
      // 真正的写库在 _saveChatMessagesToDBNow 中，fire 时重读 messageStore，
      // 防抖窗口内新到的消息一并写入。
      if (!this.$qqDbase || !this.dbInitialized) return;
      var key = chatType + '_' + chatId;
      if (!this._msgSavePending) this._msgSavePending = {};
      if (this._msgSavePending[key]) return;
      var self = this;
      this._msgSavePending[key] = {
        chatType: chatType,
        chatId: chatId,
        timer: setTimeout(function () {
          var pend = self._msgSavePending;
          if (pend && pend[key]) { clearTimeout(pend[key].timer); delete pend[key]; }
          self._saveChatMessagesToDBNow(chatType, chatId);
        }, 1200)
      };
    },

    // 立即落盘（跳过防抖），页面销毁等需要保证数据落地的时机调用
    flushChatMessagesSaves: function (chatType, chatId) {
      if (!this._msgSavePending) return;
      var pend = this._msgSavePending;
      if (chatType !== undefined && chatId !== undefined) {
        var key = chatType + '_' + chatId;
        if (pend[key]) {
          clearTimeout(pend[key].timer);
          delete pend[key];
          this._saveChatMessagesToDBNow(chatType, chatId);
        }
        return;
      }
      for (var k in pend) {
        if (!Object.prototype.hasOwnProperty.call(pend, k)) continue;
        var entry = pend[k];
        clearTimeout(entry.timer);
        delete pend[k];
        this._saveChatMessagesToDBNow(entry.chatType, entry.chatId);
      }
    },

    _saveChatMessagesToDBNow: function (chatType, chatId) {
      // 宿主存储每次写一个键都要序列化整张表（线上文件已 ~1MB），批量同步时
      // 十几个会话同时落盘会把 JS 线程连续占满（界面卡住、连接心跳迟到）。
      // 这里统一排队，每条消息键之间留出主线程间隙，避免写库风暴。
      var self = this;
      this._enqueueDbWrite(function () { self._writeChatMessagesNow(chatType, chatId); });
    },

    _enqueueDbWrite: function (job) {
      if (!this._dbWriteQueue) this._dbWriteQueue = [];
      this._dbWriteQueue.push(job);
      if (this._dbWriteTimer) return;
      var self = this;
      var step = function () {
        self._dbWriteTimer = null;
        var next = (self._dbWriteQueue || []).shift();
        if (!next) return;
        try { next(); } catch (e) {}
        if (self._dbWriteQueue && self._dbWriteQueue.length) {
          self._dbWriteTimer = setTimeout(step, 120);
        }
      };
      this._dbWriteTimer = setTimeout(step, 0);
    },

    _writeChatMessagesNow: function (chatType, chatId) {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try {
        var key = chatType + '_' + chatId;
        var msgs = this.messageStore[key] || [];
        // 读不到当前库内容（固件返回错误信封）时先不写：此时内存里可能只有
        // 刚收到的 1~2 条，直接落盘会把整段历史覆盖掉。
        var rawNow = null;
        try { rawNow = this.$qqDbase.read('ob_msg_' + key); } catch (e) { rawNow = null; }
        if (isStoreErrorEnvelope(rawNow)) {
          this._storeDiag('write_skip', { key: key, reason: 'store_read_failed', n: msgs.length });
          return;
        }
        // 防写短护栏：内存里比库里少时（例如启动早期读到空表），
        // 先把库里已有的消息并回来，绝不把聊天记录写少。
        var storedNow = readStored(this.$qqDbase, 'ob_msg_' + key);
        var guard = 0;
        if (Array.isArray(storedNow) && storedNow.length > msgs.length) {
          msgs = qqMergeMessageArrays(storedNow, msgs);
          this.messageStore[key] = msgs;
          guard = storedNow.length;
        }
        // 热窗口写 ob_msg_，超出部分进归档分页 —— 不再丢弃 500 条以前的历史。
        // 会话内护栏：同一会话本次运行已经写过的条数不允许被后来的写覆盖变少
        // （读空、前后台并发写都会命中），用内存里保留的上一版合并回去。
        if (!this._hotWrittenMsgs) this._hotWrittenMsgs = {};
        var prevWritten = this._hotWrittenMsgs[key];
        if (Array.isArray(prevWritten) && prevWritten.length > msgs.length) {
          msgs = qqMergeMessageArrays(prevWritten, msgs);
          this.messageStore[key] = msgs;
          guard = Math.max(guard, prevWritten.length);
        }
        if (!msgs.length) {
          this._storeDiag('write_skip', { key: key, reason: 'empty', n: 0 });
          return;
        }
        this._hotWrittenMsgs[key] = msgs;

        var stats = qqPersistChatMessages(this.$qqDbase, chatType, chatId, msgs);
        this._storeDiag('write', { key: key, n: msgs.length, hot: stats && stats.hot, archived: stats && stats.archived, src: 'fg', guard: guard });
      } catch (e) {}
    },

    // 本地存储写放大诊断：定位"聊天记录被写短"这类问题（最多 40 条）
    _storeDiag: function (stage, info) {
      qqStoreDiag(this.$qqDbase, stage, info);
    },

    // 临时存储自检：确认宿主 write/read 往返对 数组 / JSON 字符串 / 对象 的行为
    runStoreProbe: function () {
      var db = this.$qqDbase;
      if (!db || typeof db.write !== 'function' || typeof db.read !== 'function') return;
      // 2026-10-25：这轮自检每次进页都做一遍（写 4 个探针键 + 40 元素数组 + 一堆同步读），
      // 结果早就存在 ob_store_probe 里了。已跑过就不再重复，省掉进页时一批同步 IO。
      try {
        var prevProbe = db.read('ob_store_probe');
        if (prevProbe && (typeof prevProbe === 'object' || typeof prevProbe === 'string')) return;
      } catch (e) {}
      var out = {};
      var describe = function (v) {
        return {
          type: typeof v,
          isArray: Array.isArray(v),
          len: v && v.length,
          keys: v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).slice(0, 4).join('|') : '',
          head: typeof v === 'string' ? v.slice(0, 16) : ''
        };
      };
      // 1) 先读上一轮（可能是上一次进程）写入的探针键 → 判断跨重启可读性
      try { out.read_obj = describe(db.read('ob_probe_obj')); } catch (e) { out.read_obj = { error: String(e && e.message || e) }; }
      try { out.read_arr = describe(db.read('ob_probe_arr')); } catch (e) { out.read_arr = { error: String(e && e.message || e) }; }
      try { out.read_str = describe(db.read('ob_probe_str')); } catch (e) { out.read_str = { error: String(e && e.message || e) }; }
      try { out.read_big = describe(db.read('ob_probe_big')); } catch (e) { out.read_big = { error: String(e && e.message || e) }; }
      // 2) 再写入这一轮的探针值
      try {
        db.write('ob_probe_obj', { a: 1, b: 'x', t: Date.now() });
        out.obj = describe(db.read('ob_probe_obj'));
      } catch (e) { out.obj = { error: String(e && e.message || e) }; }
      try {
        var arr = [{ a: 1 }, { a: 2 }, { a: 3 }];
        db.write('ob_probe_arr', arr);
        out.arr = describe(db.read('ob_probe_arr'));
      } catch (e) { out.arr = { error: String(e && e.message || e) }; }
      try {
        var text = JSON.stringify([{ a: 1 }, { a: 2 }, { a: 3 }]);
        db.write('ob_probe_str', text);
        out.str = describe(db.read('ob_probe_str'));
      } catch (e) { out.str = { error: String(e && e.message || e) }; }
      try {
        var big = [];
        for (var i = 0; i < 40; i++) big.push({ i: i, text: 'x'.repeat(60) });
        db.write('ob_probe_big', big);
        out.big = describe(db.read('ob_probe_big'));
      } catch (e) { out.big = { error: String(e && e.message || e) }; }
      try { db.write('ob_store_probe', out); } catch (e) {}
      this._storeDiag('probe_read', { obj: out.read_obj && out.read_obj.type, arr: out.read_arr && out.read_arr.type, arrLen: out.read_arr && out.read_arr.len, str: out.read_str && out.read_str.type, bigLen: out.read_big && out.read_big.len });
      this._storeDiag('probe_write', { obj: out.obj && out.obj.type, arr: out.arr && out.arr.len, str: out.str && out.str.type, big: out.big && out.big.len });
    },

    loadAllChatsFromDB: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try {
        var chatData = readStored(this.$qqDbase, 'ob_chat_list') || [];
        if (chatData.length > 0) this.chatList = chatData;
      } catch (e) {}
    },

    saveChatListToDB: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      this._chatListDirty = false;
      try { this.$qqDbase.write('ob_chat_list', this.chatList); } catch (e) {}
    },

    // 会话列表防抖落盘：touchChat 每条消息都整表写（大 JSON 序列化），
    // 合并为 1s 最多一次；页面销毁时由 flushChatListSave 兜底。
    scheduleChatListSave: function () {
      this._chatListDirty = true;
      if (this._chatListSaveTimer) return;
      var self = this;
      this._chatListSaveTimer = setTimeout(function () {
        self._chatListSaveTimer = null;
        if (self._chatListDirty) self.saveChatListToDB();
      }, 1000);
    },

    flushChatListSave: function () {
      if (this._chatListSaveTimer) {
        clearTimeout(this._chatListSaveTimer);
        this._chatListSaveTimer = null;
      }
      if (this._chatListDirty) this.saveChatListToDB();
    },

    getAvatarUrl: function (type, id) {
      // 会话列表每行都要一张头像：显示框只有 40px，取 640px 是白付 20 多倍的解码成本
      // （2026-09-24 卡顿修复，滚动时尤其明显）。s=140 在 3 倍屏下仍然清晰。
      if (type === 'group') return 'https://p.qlogo.cn/gh/' + id + '/' + id + '/140/';
      return 'https://q1.qlogo.cn/g?b=qq&nk=' + id + '&s=140';
    },

    isCurrent: function (c) {
      if (!this.currentChat) return false;
      return String(this.currentChat.id) === String(c.id) && this.currentChat.type === c.type;
    },

    callKeyboard: function (initVal, callback) {
      openKeyboard(initVal || '').then(function (val) {
        if (callback) callback(val);
      }).catch(function () {
        if (callback) callback(null);
      });
    },

    extractKBValue: function (data) {
      if (typeof data === 'string') return data;
      if (data && typeof data === 'object') {
        if (typeof data.value === 'string') return data.value;
        if (typeof data.text === 'string') return data.text;
        if (typeof data.data === 'string') return data.data;
        if (typeof data.key === 'string') return data.key;
      }
      return '';
    },

    editField: function (field) {
      var self = this;
      self.callKeyboard(self[field], function (val) {
        if (val !== undefined && val !== null) self[field] = val;
      });
    },

    openInputKB: function () {
      if (!this.currentChat) {
        if (this.toast) this.toast('请先选择会话');
        return;
      }

      var self = this;
      self.callKeyboard('', function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    selectMessage: function (m) {
      if (this.selectedMsg && this.selectedMsg.time === m.time && this.selectedMsg.senderId === m.senderId && this.selectedMsg.text === m.text) {
        this.selectedMsg = null;
      } else {
        this.selectedMsg = m;
      }
    },

    isSelectedMsg: function (m) {
      if (!this.selectedMsg) return false;
      return m.time === this.selectedMsg.time && m.senderId === this.selectedMsg.senderId && m.text === this.selectedMsg.text;
    },

    copyMessage: function () {
      if (!this.selectedMsg || !this.selectedMsg.text) { this.selectedMsg = null; return; }
      var text = String(this.selectedMsg.text);
      try {
        var arr = [];
        if (this.$qqDbase) {
          var r = this.$qqDbase.read('tools_clipboard_history');
          if (Array.isArray(r)) arr = r;
        }
        var idx = arr.indexOf(text);
        if (idx >= 0) arr.splice(idx, 1);
        arr.unshift(text);
        if (arr.length > 50) arr = arr.slice(0, 50);
        if (this.$qqDbase) this.$qqDbase.write('tools_clipboard_history', arr);
      } catch(e) {}
      this.selectedMsg = null;
    },

    quoteMessage: function () {
      if (!this.selectedMsg || !this.currentChat) return;
      if (!this.wsConnected && !this.backgroundMode) return;
      
      var prefix = this.selectedMsg.msgId ? '[CQ:reply,id=' + this.selectedMsg.msgId + ']' : '';
      var self = this;
      self.selectedMsg = null;
      self.callKeyboard(prefix, function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    atUser: function () {
      if (!this.selectedMsg || !this.currentChat) return;
      if (!this.wsConnected && !this.backgroundMode) return;
      
      var prefix = '[CQ:at,qq=' + this.selectedMsg.senderId + '] ';
      var self = this;
      self.selectedMsg = null;
      self.callKeyboard(prefix, function (val) {
        var text = (val || '').trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    // relay 回执协议：连接 URL 自动补 ack=1（旧配置存的地址没有该参数）
    ensureRelayAckParam: function (url) {
      var s = String(url || '');
      if (!/relay\.loliyo\.cc/i.test(s) && !/relay\.loliyc\.com/i.test(s)) return s;
      if (/[?&]ack=1([&#]|$)/i.test(s)) return s;
      return s + (s.indexOf('?') > -1 ? '&' : '?') + 'ack=1';
    },

    connectWS: function () {
      var normalizedUrl = String(this.wsUrl || '').trim();
      if (!/^wss?:\/\//i.test(normalizedUrl)) {
        if (typeof this.bootstrapOwnConnection === 'function' && this.$qqDbase) {
          this.bootstrapOwnConnection();
          return;
        }
        this.wsState = 'config_error';
        this.wsStatusMessage = '地址必须以 ws:// 或 wss:// 开头';
        this.recordQQConnection('foreground_validate', 'config_error', 0);
        return;
      }
      this.wsUrl = normalizedUrl;
      this.saveSettings();
      // 直连·引擎配置同步（2026-10-05）：引擎读的是原生存储里的 ob_ws_config，
      // 可能还停着旧地址/旧 token（引擎 403 循环 = 横幅"时连时断"的来源之一）。
      // 每次页面打开把自己的现行配置推给引擎一次，让它对齐后重连。只推一次，
      // 不跟着前台的重试循环反复触发。
      if (this._isDirectConnection === true && !this._directEngineSynced) {
        this._directEngineSynced = true;
        this._notifyBgEngine('connect', { wsUrl: this.wsUrl, wsToken: this.wsToken });
      }
      // 直连（2026-10-05）：直连用户前台**自己持连接**。"后台引擎转发"那套是给官方
      // relay 设计的（前台哑终端 + 跨页事件转发），引擎只回传少数几个前缀的回包，
      // 发消息的 send_N 回执根本到不了前台；直连 NapCat 也没有 relay 的游标/推送规则。
      // 直连时引擎照常跑（桌面推送靠它），前台消息双通道按 msgId 去重。
      if (this.backgroundMode && this._isDirectConnection !== true) {
        this.wsState = 'connecting';
        this._notifyBgEngine('connect', {
          wsUrl: this.wsUrl,
          wsToken: this.wsToken
        });
        this.saveSettings();
        this.showSettings = false;
        return;
      }
      
      if (!this.$qqFetch || !this.$qqFetch.WebSocket) {
        this.wsState = 'network_error';
        this.wsStatusMessage = 'WebSocket 组件不可用';
        return;
      }
      this.disconnectWS(false);
      var url = this.ensureRelayAckParam(this.wsUrl);
      if (this.wsToken && !/[?&]access_token=/i.test(url)) url += (url.indexOf('?') > -1 ? '&' : '?') + 'access_token=' + encodeURIComponent(this.wsToken);
      // sync=1：告诉服务端本设备用 messageLog 游标补拉，不必逐帧回放离线消息
      if (!/[?&]sync=/i.test(url)) url += (url.indexOf('?') > -1 ? '&' : '?') + 'sync=1';
      this.wsManualStop = false;
      this.wsState = this.wsRetryIndex > 0 ? 'reconnecting' : 'connecting';
      this.wsAttemptStartedAt = Date.now();
      this.recordQQConnection('foreground_connect', '', 0);
      var generation = ++this.wsGeneration;
      try {
        this.ws = new this.$qqFetch.WebSocket(url, [], { verifySSL: false });
        this.wsConnected = false;
        this._wsIdleTicks = 0;
        this._attachWsEvents();
        this.showSettings = false;
        var self = this;
        this.wsConnectTimer = setTimeout(function () {
          self.wsConnectTimer = null;
          if (generation !== self.wsGeneration || self.wsConnected) return;
          self.wsState = 'timeout';
          self.wsStatusMessage = '连接超过 10 秒未完成';
          self.recordQQConnection('foreground_timeout', 'timeout', self.wsAttemptStartedAt);
          self.disconnectWS(false);
          self.scheduleWSReconnect();
        }, 10000);
      } catch (e) {
        this.wsState = 'network_error';
        this.wsStatusMessage = '无法创建连接';
        this.scheduleWSReconnect();
      }
    },

    _attachWsEvents: function () {
      if (!this.ws) return;
      var self = this;
      // 旧版 libjsapi_bridge.so 没有 setEventCallback，退回原来的轮询
      if (typeof this.ws.setEventCallback === 'function') {
        this.ws.setEventCallback(function (events) { self._consumeWsEvents(events); });
        return;
      }
      this._resetWsLoop(80);
    },

    _consumeWsEvents: function (events) {
      if (!this.ws) return;
      try {
        for (var i = 0; i < (events ? events.length : 0); i++) {
          this.handleWSEvent(events[i]);
        }
        // 沿用轮询时的判定，不依赖 open/close 事件与 readyState 的先后顺序
        var st = this.ws.getReadyState();
        if (st === 1 && !this.wsConnected) { this.markWSConnected(); }
        else if (st === 3 && this.wsConnected) { this.wsConnected = false; this.handleWSClosed(); }
      } catch (e) {}
    },

    _resetWsLoop: function (pollMs) {
      if (!this.ws) return;
      var nextMs = pollMs || 80;
      var schedHasWs = !!(this._qqSched && this._qqSched.tasks && this._qqSched.tasks.wsPoll);
      if (schedHasWs && this._wsPollMs === nextMs) return;
      if (this.wsTimer) { clearInterval(this.wsTimer); this.wsTimer = null; }
      this._wsPollMs = nextMs;
      var self = this;
      // 走统一调度器：WS 轮询不再独占一个 setInterval（它与图片下载等任务互抢定时器）
      this._qqSchedAdd('wsPoll', nextMs, function () { self.pollWS(); });
    },

    disconnectWS: function (manual) {
      if (manual !== false) {
        this.wsManualStop = true;
        this.wsState = 'stopped';
        this.wsGeneration++;
      }
      if (this.wsConnectTimer) { clearTimeout(this.wsConnectTimer); this.wsConnectTimer = null; }
      if (this.wsReconnectTimer) { clearTimeout(this.wsReconnectTimer); this.wsReconnectTimer = null; }
      this._failAllOutgoing('连接已断开，点下方失败提示重试');
      // 轮询任务不分前后台模式，一律先摘掉：调度器里的任务不会随 this.ws=null 自动失效
      if (this.wsTimer) { clearInterval(this.wsTimer); this.wsTimer = null; }
      this._qqSchedRemove('wsPoll');
      this._wsPollMs = 0;
      if (this.backgroundMode && this._isDirectConnection !== true) {
        this._notifyBgEngine('disconnect', {});
        return;
      }

      this._wsIdleTicks = 0;
      if (this.ws) {
        try { this.ws.close(); } catch (e) {}
        try { this.ws.destroy(); } catch (e) {}
        this.ws = null;
      }
      this.wsConnected = false;
    },

    markWSConnected: function () {
      if (this.wsConnectTimer) { clearTimeout(this.wsConnectTimer); this.wsConnectTimer = null; }
      this.wsConnected = true;
      this.wsState = 'connected';
      this.wsStatusMessage = '';
      this.wsRetryIndex = 0;
      this._wsFailStreak = 0;
      this.recordQQConnection('foreground_connected', '', this.wsAttemptStartedAt);
      this.onConnected();
    },

    handleWSClosed: function () {
      this._failAllOutgoing('连接已断开，点下方失败提示重试');
      // 连接断开时同步任务必然作废：清掉挂起状态，避免界面停在“正在同步...”。
      if (typeof this.cancelHistoryPull === 'function') this.cancelHistoryPull('连接已断开');
      if (this.wsManualStop) return;
      if (this.wsState !== 'auth_error') this.wsState = 'network_error';
      // 连不上诊断（2026-10-19）：从未成功过的快速失败连续 4 次 → 大概率 401/地址错，
      // 给出可操作的提示而不是永远只显红点。连上过一次就复位。
      if (this.wsRetryIndex === 0) this._wsFailStreak = (this._wsFailStreak || 0) + 1;
      if ((this._wsFailStreak || 0) >= 4) {
        this.wsStatusMessage = this.wsToken
          ? '连不上：多半是令牌不对（与 NapCat accessToken 核对）'
          : '连不上：令牌没填（设置里补 NapCat accessToken）或地址不通';
      }
      this.scheduleWSReconnect();
    },

    scheduleWSReconnect: function () {
      // 直连用户前台自持连接：断线必须照常重连（backgroundMode 的拦截是给
      // "前台哑终端 + 引擎转发"模式用的，直连套用会把连接变成"断了就死"）。
      if (this.wsManualStop || (this.backgroundMode && this._isDirectConnection !== true) || !this.wsUrl || this.wsReconnectTimer) return;
      var delays = [1000, 2000, 5000, 10000, 30000];
      var delay = delays[Math.min(this.wsRetryIndex, delays.length - 1)];
      this.wsRetryIndex += 1;
      this.wsState = 'reconnecting';
      this.recordQQConnection('foreground_reconnect', this.wsStatusMessage ? 'network_error' : '', 0);
      var generation = this.wsGeneration;
      var self = this;
      this.wsReconnectTimer = setTimeout(function () {
        self.wsReconnectTimer = null;
        if (generation !== self.wsGeneration || self.wsManualStop) return;
        self.connectWS();
      }, delay);
    },

    pollWS: function () {
      if (!this.ws) return;
      try {
        var events = this.ws.poll() || [];
        if (events && events.length > 0) {
          this._wsIdleTicks = 0;
          if (this._wsPollMs !== 80) this._resetWsLoop(80);
          for (var i = 0; i < events.length; i++) this.handleWSEvent(events[i]);
        } else {
          this._wsIdleTicks += 1;
          if (this.wsConnected && this._wsIdleTicks >= 10 && this._wsPollMs !== 180) {
            this._resetWsLoop(180);
          }
        }
        var shouldCheckState = events.length > 0 || !this.wsConnected || (this._wsIdleTicks % 4 === 0);
        if (!shouldCheckState) return;
        var st = this.ws.getReadyState();
        if (st === 1 && !this.wsConnected) { this.markWSConnected(); }
        else if (st === 3 && this.wsConnected) { this.wsConnected = false; this.handleWSClosed(); }
      } catch (e) {}
    },

    handleWSEvent: function (evt) {
      if (!evt) return;
      if (evt.type === 'open') { if (!this.wsConnected) this.markWSConnected(); return; }
      if (evt.type === 'error') {
        this.wsStatusMessage = 'WebSocket 握手或网络错误';
        this.wsState = 'network_error';
        return;
      }
      if (evt.type === 'close') {
        this.wsConnected = false;
        this._failAllOutgoing('连接已断开，点下方失败提示重试');
        // 断线时把"正在同步"的挂起状态清掉，否则消息区会一直停在“正在同步...”。
        if (typeof this.cancelHistoryPull === 'function') this.cancelHistoryPull('连接已断开');
        if (Number(evt.code) === 4001) {
          // 同一设备的新连接顶掉了旧连接（例如页面重开、后台引擎接管）：
          // 这是正常替换，不能当鉴权失败永久停连，按网络断开重连即可。
          this.wsStatusMessage = '连接已被新会话替换，正在重连';
          this.recordQQConnection('foreground_closed', 'replaced', this.wsAttemptStartedAt);
          this.handleWSClosed();
          return;
        }
        if (Number(evt.code) === 1008 || Number(evt.code) === 4003) {
          this.wsState = 'auth_error';
          this.wsStatusMessage = '服务端拒绝令牌';
          this.wsManualStop = true;
          this.recordQQConnection('foreground_closed', 'auth_error', this.wsAttemptStartedAt);
        } else this.handleWSClosed();
        return;
      }
      if (evt.type === 'message' && evt.data) {
        try { this.onData(JSON.parse(evt.data)); } catch (e) {}
      }
    },

    // 直连诊断信标（2026-10-06，临时）：把前台连接的每个关键事件 GET 到自有商店站，
    // nginx 访问日志即落档（无需后端）。真机侧"时连时断"这类问题从此有客观时间线，
    // 不用再隔空推断。只对直连用户生效，2s 节流，fire-and-forget 绝不影响主流程。
    _directDiagBeacon: function (stage, errorCategory, startedAt) {
      try {
        if (this._isDirectConnection !== true) return;
        if (!this.$qqFetch || typeof this.$qqFetch.fetch !== 'function') return;
        // 按 stage 分开节流（各 2s）：connect→connected 常在 2s 内连发，
        // 全局节流会把最关键的"连上了"事件吞掉。
        var stageKey = String(stage || '').slice(0, 24);
        var now = Date.now();
        if (!this._diagBeaconAtMap) this._diagBeaconAtMap = {};
        if (this._diagBeaconAtMap[stageKey] && now - this._diagBeaconAtMap[stageKey] < 2000) return;
        this._diagBeaconAtMap[stageKey] = now;
        var payload = {
          t: now, stage: String(stage || '').slice(0, 24),
          st: String(this.wsState || '').slice(0, 16), wc: this.wsConnected === true,
          err: String(errorCategory || '').slice(0, 16),
          rty: Math.max(0, Number(this.wsRetryIndex) || 0),
          ms: startedAt ? Math.max(0, now - Number(startedAt)) : 0
        };
        var self = this;
        try {
          this.$qqFetch.fetch('https://sq.loliyc.com/d/' + encodeURIComponent(JSON.stringify(payload)), { method: 'GET' })
            .then(function () {}, function () {});
        } catch (e) {}
      } catch (e) {}
    },

    recordQQConnection: function (stage, errorCategory, startedAt) {
      // 连接记录先入内存缓冲，3s 后批量落盘一次。
      // 避免 WebSocket 重连风暴时每个 connect/timeout/reconnect 事件都触发
      // dbase 整表读+写（大 JSON 序列化会抢占 JS 线程、加剧系统负载）。
      this._directDiagBeacon(stage, errorCategory, startedAt);
      if (!this.$qqDbase) return;
      try {
        if (!Array.isArray(this._qqConnPending)) this._qqConnPending = [];
        this._qqConnPending.push({
          stage: String(stage || '').slice(0, 32),
          state: String(this.wsState || 'idle').slice(0, 20),
          error: String(errorCategory || '').slice(0, 20),
          retry: Math.max(0, Number(this.wsRetryIndex) || 0),
          elapsed: startedAt ? Math.max(0, Date.now() - Number(startedAt)) : 0,
          store: this.$qqDbase && typeof this.$qqDbase.readMode === 'function'
            ? String(this.$qqDbase.readMode() || '').slice(0, 16) : ''
        });
        if (this._qqConnPending.length > 160) this._qqConnPending = this._qqConnPending.slice(-160);
        if (!this._qqConnFlushTimer) {
          var self = this;
          this._qqConnFlushTimer = setTimeout(function () {
            self._qqConnFlushTimer = null;
            self.flushQQConnectionRecords();
          }, 3000);
        }
      } catch(e) {}
    },

    flushQQConnectionRecords: function () {
      if (this._qqConnFlushTimer) { clearTimeout(this._qqConnFlushTimer); this._qqConnFlushTimer = null; }
      if (!this.$qqDbase) return;
      var pending = this._qqConnPending;
      if (!pending || pending.length === 0) return;
      this._qqConnPending = [];
      try {
        var records = this.$qqDbase.read('qqbot_connection');
        if (!Array.isArray(records)) records = [];
        this.$qqDbase.write('qqbot_connection', records.concat(pending).slice(-80));
      } catch(e) {
        // 落盘失败时把记录放回缓冲，等下次定时器或页面销毁时重试
        this._qqConnPending = pending.concat(this._qqConnPending || []);
      }
    },

    wsSend: function (obj) {
      // 直连（2026-10-05）：直连用户前台有自己的 WS，发送走自己的连接。
      // 经引擎转发的话回包（e_login / send_N）到引擎就被丢弃——前台拿不到
      // 自己的账号信息、发出的消息永远停在"发送中"。
      // 返回是否已交给原生层/后台引擎；调用方据此显示失败，不能再静默吞错。
      if (this.backgroundMode && this._isDirectConnection !== true) {
        return this._notifyBgEngine('ws_send', obj);
      }
      if (!this.ws || !this.wsConnected || typeof this.ws.send !== 'function') return false;
      try { this.ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
    },

    // 不走 wsConnected 判定的发送口：device_ready 这类帧到达时本地可能还没标记已连接，
    // 但链路实际可用（游标补拉必须能在此刻发出去）。
    wsSendRaw: function (obj) {
      if (this.backgroundMode && this._isDirectConnection !== true) { this._notifyBgEngine('ws_send', obj); return true; }
      if (!this.ws || typeof this.ws.send !== 'function') return false;
      try { this.ws.send(JSON.stringify(obj)); return true; } catch (e) { return false; }
    },

    onConnected: function () {
      this.saveSettings();
      this.wsSend({ action: 'get_login_info', echo: 'e_login' });
      this.wsSend({ action: 'get_friend_list', echo: 'e_friends' });
      this.wsSend({ action: 'get_group_list', echo: 'e_groups' });
      // 老历史不再走 _relay_history 整包（直连 OneBot 不认识该 action），
      // 改由服务端 messageLog 游标补拉（device_ready → message_sync_request）+ 会话级 backfill。
      // 直连（2026-10-05）：对面就是 NapCat 本体，没有 device_ready / messageLog，
      // 推送规则与游标补拉都是 relay 专属，直接跳过；离线消息靠 NapCat 事件推送 + 会话级 backfill。
      var isDirect = this._isDirectConnection === true;
      if (!isDirect) this.requestRelayPushRule();
      // 连上才进群的场景：补拉当前群的成员角色/头衔（selectChat 时未连接则没拉）
      if (this.currentChat && this.currentChat.type === 'group') this.ensureGroupMembers(this.currentChat.id);
      // 重连后当前会话可能缺最新消息（断线期间只补了离线推送），静默补一次历史，
      // 避免消息区一直空着或停在“正在同步...”。
      if (this.currentChat && typeof this.backfillChatHistory === 'function') {
        this.backfillChatHistory(this.currentChat.type, this.currentChat.id, true);
      }
      if (isDirect) return;
      // 按服务端 messageLog 游标补拉断线期间缺的消息（通常 1~3 帧补齐）
      var syncInstanceId = this._syncInstanceId || this.syncInstanceIdFromUrl();
      if (!syncInstanceId) {
        try {
          var identity = this.$qqDbase ? this.$qqDbase.read('ob_qqbot_device_identity') : null;
          if (identity && typeof identity === 'string') { try { identity = JSON.parse(identity); } catch (e) { identity = null; } }
          if (identity && identity.instanceId) syncInstanceId = String(identity.instanceId);
        } catch (e) {}
      }
      if (syncInstanceId && (syncInstanceId !== this._syncInstanceId || !this._syncSeq)) this.loadSyncCursor(syncInstanceId);
      this._syncDiag('cursor', { seq: Number(this._syncSeq) || 0, iid: syncInstanceId || 'none' });
      this.requestMessageSync();
    },

    refreshData: function () {
      if (this.backgroundMode && this._isDirectConnection !== true) {
        this._fullSyncFromDB();
        this._notifyBgEngine('refresh', {});
        return;
      }
      if (this.wsConnected) this.onConnected();
      else if (this.wsUrl) this.connectWS();
      else this.showSettings = true;
    },

    // ===== 增量消息同步（服务端 messageLog 游标补拉）=====
    // 专用诊断键：ob_sync_diag（最多 20 条）——真机上直接读这个键就能看到
    // 补拉请求有没有发出去、回包多大、耗时多久。
    // 2026-09-24：与 ob_store_diag 一样先进内存缓冲、节流落盘（见 qq-diag.js 顶部说明）。
    _syncDiag: function (stage, info) {
      var db = diagTarget(this.$qqDbase);
      if (!db) return;
      _qqDiag.pushSync(db, stage, info);
    },

    // 把攒在内存里的诊断立刻写进存储（页面隐藏/销毁、排查前手动 dump 时调用）。
    flushQQDiag: function () {
      return qqFlushDiag(this.$qqDbase);
    },

    // 服务端把每条事件落进 messageLog 并打上 bixia_instance_seq；设备只记
    // "我收到过的最新 seq"，重连时按游标拉缺的那一段（整页批量下发）。
    // 相比逐帧回放 500 条，这里通常 1~3 帧就能补齐，重连后几秒内完成。
    //
    // 一台设备 = 一个 QQ：游标就用裸键 ob_msg_cursor。$qqDbase 在回迁之后已经是
    // 「裸键优先 + acct_ 回退」的句柄，读写同一个键，不会再出现旧版那种
    // 「读无前缀 / 写带前缀」的错位（历史 acct_<qq>_ob_msg_cursor 会被回退读搬回来）。
    loadSyncCursor: function (instanceId) {
      this._syncInstanceId = String(instanceId || '');
      this._syncSeq = 0;
      if (!this.$qqDbase || typeof this.$qqDbase.read !== 'function') return 0;
      try {
        var saved = this.$qqDbase.read('ob_msg_cursor');
        // 宿主存储对不同键可能返回原始 JSON 字符串，这里两种形态都要认。
        if (typeof saved === 'string') { try { saved = JSON.parse(saved); } catch (e) { saved = null; } }
        if (saved && String(saved.instanceId || '') === this._syncInstanceId) {
          this._syncSeq = Math.max(0, Number(saved.seq) || 0);
        }
      } catch (e) {}
      // 兜底：本地消息里带着服务端事件序号（rawPacket.bixia_instance_seq），
      // 游标丢了就从已存消息推一个，避免重连时从日志开头整页补拉。
      if (!this._syncSeq) this._syncSeq = this._deriveSyncSeqFromStore();
      return this._syncSeq;
    },

    _deriveSyncSeqFromStore: function () {
      if (!this.$qqDbase) return 0;
      var best = 0;
      try {
        var prefix = 'ob_msg_';
        var keys = this.$qqDbase.keys ? this.$qqDbase.keys() : null;
        if (!Array.isArray(keys)) return 0;
        for (var i = 0; i < keys.length; i++) {
          var k = String(keys[i] || '');
          if (k.indexOf(prefix) !== 0) continue;
          var list = this.$qqDbase.read(k);
          if (typeof list === 'string') { try { list = JSON.parse(list); } catch (e) { continue; } }
          if (!Array.isArray(list) || !list.length) continue;
          for (var j = list.length - 1; j >= 0 && j >= list.length - 5; j--) {
            var seq = Number((list[j] && ((list[j].rawPacket && list[j].rawPacket.bixia_instance_seq) || list[j].seq)) || 0);
            if (seq > best) best = seq;
          }
        }
      } catch (e) {}
      return best;
    },

    noteEventSeq: function (evt) {
      var seq = Number((evt && evt.bixia_instance_seq) || 0);
      var last = Number(this._syncSeq) || 0;
      if (!seq || seq <= last) return;
      var info = seqGapInfo({ lastSeq: last, seq: seq });
      if (info.gap) {
        // 跳号 = 中间有消息没收到。游标必须停在最后一个连续序号上，
        // 直接推到新序号会让丢的那条永远补不回来（消息遗漏的根因）。
        this._seqGaps = (Number(this._seqGaps) || 0) + 1;
        this._syncDiag('seq_gap', { last: last, got: seq, missing: info.missing, count: this._seqGaps });
        this._histDiag('seq_gap', { path: 'seq' + last, gap: info.missing });
        if (shouldWarnSyncGap(this._seqGaps)) this.syncGapWarning = syncGapWarningText();
        // 补拉：从最后一个连续序号发起，把缺的那几条拉回来。
        this.requestMessageSync();
        return;
      }
      this._seqGaps = 0;
      this.syncGapWarning = '';
      this._syncSeq = seq;
      this.scheduleSyncCursorSave();
    },

    scheduleSyncCursorSave: function () {
      var self = this;
      if (this._syncCursorSaveTimer) return;
      this._syncCursorSaveTimer = setTimeout(function () {
        self._syncCursorSaveTimer = null;
        self.saveSyncCursor();
      }, 3000);
    },

    saveSyncCursor: function () {
      if (!this.$qqDbase || typeof this.$qqDbase.write !== 'function' || !this._syncInstanceId || !this.dbInitialized) return;
      try {
        // 一台设备 = 一个 QQ：游标写裸键 ob_msg_cursor（回退句柄的 write 保证只写裸键）。
        this.$qqDbase.write('ob_msg_cursor', {
          instanceId: this._syncInstanceId,
          seq: Number(this._syncSeq) || 0,
          updatedAt: Date.now()
        });
      } catch (e) {}
    },

    handleDeviceReady: function (data) {
      var instanceId = String((data && data.instance_id) || '');
      if (instanceId && instanceId !== this._syncInstanceId) this.loadSyncCursor(instanceId);
      // 收到 device_ready 说明链路已经通了，但此时本地的 wsConnected 可能还没置真
      // （事件批次先于 open 判定下发），所以这里必须无视 wsConnected 直接补拉，
      // 否则整轮同步都会被静默跳过。
      this._syncRequested = true;
      this.requestMessageSync();
    },

    // 实例 ID 直接来自连接地址 /i/<instanceId>/ws：比读存储里的身份键更可靠。
    syncInstanceIdFromUrl: function () {
      var match = /\/i\/([^/]+)\/ws/i.exec(String(this.wsUrl || ''));
      if (!match) return '';
      try { return decodeURIComponent(match[1]); } catch (e) { return String(match[1]); }
    },

    requestMessageSync: function (isFollowUp) {
      // 注意：不看 wsConnected —— device_ready 可能先于 open 判定到达，
      // 能收到帧就说明链路可用（否则重连补拉会被静默跳过）。
      // 已经有一轮补拉在跑时把请求排队，等这一轮收口再发（旧实现直接丢弃，
      // 断线重连恰好撞上在途请求时那一段消息就永远补不回来）。
      if (this._syncInFlight && !isFollowUp) { this._syncPendingRequest = true; return false; }
      var self = this;
      this._syncInFlight = true;
      this._syncPages = isFollowUp ? (Number(this._syncPages) || 1) + 1 : 1;
      if (!isFollowUp) {
        this._syncStartedAt = Date.now();
        this._syncEventCount = 0;
        this._syncRetries = 0;
      }
      // 全新设备（本地没有游标）只取最新一页：老历史交给会话级 get_*_msg_history 补，
      // 避免新装后从 messageLog 开头逐页翻几百条。
      var wantTail = !isFollowUp && !(Number(this._syncSeq) > 0);
      var sent = this.wsSendRaw({
        type: 'message_sync_request',
        request_id: 'sync_' + (++this.echoCounter),
        after_seq: Math.max(0, Number(this._syncSeq) || 0),
        limit: wantTail ? 100 : 200,
        tail: wantTail
      });
      this._syncDiag('request', { after: Math.max(0, Number(this._syncSeq) || 0), sent: sent ? 1 : 0, page: this._syncPages });
      if (!sent) { this._syncInFlight = false; return false; }
      // 看门狗：回包丢了就放行，避免把后续同步一直挡掉
      if (this._syncWatchdog) clearTimeout(this._syncWatchdog);
      this._syncWatchdog = setTimeout(function () {
        self._syncWatchdog = null;
        self._syncInFlight = false;
        self._syncDiag('timeout', { after: Math.max(0, Number(self._syncSeq) || 0) });
        self._histDiag('sync_timeout', { path: 'seq' + (Number(self._syncSeq) || 0), elapsed: Date.now() - (self._syncStartedAt || Date.now()) });
        // 超时不等于放弃：再补发一次，重连后的增量不能因为一次丢包就永远缺席。
        if ((Number(self._syncRetries) || 0) < 2) {
          self._syncRetries = (Number(self._syncRetries) || 0) + 1;
          self.requestMessageSync();
        }
      }, 15000);
      return true;
    },

    // 一轮补拉收口后，把排队中的请求补发出去
    _flushPendingMessageSync: function () {
      if (!this._syncPendingRequest) return;
      this._syncPendingRequest = false;
      var self = this;
      setTimeout(function () { self.requestMessageSync(); }, 0);
    },

    // syncGapWarning 按钮的点击兜底：message_sync_request 是桥端 messageLog
    // 专属帧，QQ 直连/中转形态下没人应答（点按钮像没反应）。这里不再干等
    // 游标补拉——清掉警告（让「同步更早消息/加载更多」重新可达），转走
    // 处处可用的会话级历史拉取把当前会话补回来。
    onSyncGapTap: function () {
      this.syncGapWarning = '';
      if (this.toast) this.toast('正在补拉消息…');
      if (this.currentChat) {
        this.backfillChatHistory(this.currentChat.type, this.currentChat.id, false);
      }
      // 桥端形态下游标补拉仍是正路，照发一次；无人应答时看门狗会自清。
      this.requestMessageSync();
    },

    handleMessageSyncBatch: function (data) {
      var events = data && Array.isArray(data.events) ? data.events : [];
      if (this._syncWatchdog) { clearTimeout(this._syncWatchdog); this._syncWatchdog = null; }
      this._syncInFlight = false;
      var startedAt = this._syncStartedAt || Date.now();
      var mergeT0 = Date.now();
      var self = this;
      var finish = function () {
        var nextSeq = Number((data && data.next_seq) || 0);
        if (nextSeq > (Number(self._syncSeq) || 0)) self._syncSeq = nextSeq;
        self.saveSyncCursor();
        self._syncDiag('batch', {
          events: events.length,
          next: Number(self._syncSeq) || 0,
          more: data && data.has_more ? 1 : 0,
          // ms：从发请求到合并完成的总耗时；merge：真正处理这批消息的时间
          ms: Date.now() - startedAt,
          merge: Date.now() - mergeT0
        });
        self._histDiag('sync', {
          path: 'seq' + (Number(self._syncSeq) || 0),
          input: events.length,
          output: events.length,
          elapsed: Date.now() - startedAt
        });
        if (data && data.has_more) self.requestMessageSync(true);
        else self._flushPendingMessageSync();
      };
      if (!events.length) { finish(); return true; }
      // 整页批量合并 + 跨 tick 分块：一次落盘/一次刷会话/一次重绘，
      // 同时每 40 条让出主线程，避免低配设备上整页解析把界面卡死。
      var chunkSize = 40;
      var index = 0;
      if (!this._syncChunkActive) { this._histBulkBegin(); this._syncChunkActive = true; }
      var runChunk = function () {
        var end = Math.min(events.length, index + chunkSize);
        for (; index < end; index++) {
          try { self.onData(events[index]); } catch (e) {}
        }
        if (index < events.length) { setTimeout(runChunk, 0); return; }
        self._syncChunkActive = false;
        try { self._histBulkEnd(); } catch (e) {}
        finish();
      };
      runChunk();
      return true;
    },

    onData: function (data) {
      if (!data) return;
      // 服务端 messageLog 游标：任何带 bixia_instance_seq 的帧都推进本地游标，
      // 重连后只补拉游标之后的增量，不再逐帧回放离线消息。
      this.noteEventSeq(data);
      if (data.type === 'device_ready') { this.handleDeviceReady(data); return; }
      if (data.type === 'message_sync_batch' || data.post_type === 'message_sync_batch') { this.handleMessageSyncBatch(data); return; }
      if (data.post_type === 'message_batch') { this.handleMessageBatch(data); return; }
      if (data.post_type === 'relay') { this.handleRelayMessage(data); return; }
      if (data.post_type === 'meta_event') {
        if (data.meta_event_type === 'lifecycle' && data.self_id) {
          this.selfId = String(data.self_id);
          this.saveSettings();
        }
        return;
      }
      if (data.echo) { this.handleEcho(data); return; }
      if (data.post_type === 'message') { this.handleIncomingMsg(data); return; }
      if (data.post_type === 'notice') { this.handleQQNotice(data); return; }
      if (data.post_type === 'request') { this.handleQQRequest(data); return; }
    },

    // ===== notice 事件 → 会话内灰色提示条（与 qqBgMixin 共用分发主体） =====
    handleQQNotice: function (data) { qqDispatchNotice(this, data); },

    // ---- 回执确认协议（对齐 chaty.cpp message_batch + msg_ack）----
    // 服务端发 message_batch（batch_id + messages[]），客户端先回 msg_ack
    // 再分发；服务端 5s 未收到回执会重发，杜绝消息丢包。
    handleMessageBatch: function (data) {
      var batchId = data.batch_id;
      var messages = data.messages;
      if (!Array.isArray(messages)) return;
      // 先回执再分发（与 chaty.cpp 一致，收到即确认，宁可重复不可丢失）
      this.wsSend({
        action: 'msg_ack',
        params: { batch_id: String(batchId), count: messages.length }
      });
      for (var i = 0; i < messages.length; i++) {
        try { this.onData(messages[i]); } catch (e) {}
      }
    },

    // ---------- relay 推送规则（黑名单/不推送会话） ----------

    relayChatKey: function (chatType, chatId) {
      return (chatType === 'group' ? 'g' : 'p') + String(chatId);
    },

    isRelayPushOff: function (chatType, chatId) {
      if (String(this.relayPushMode) !== 'blacklist') return false;
      return this.relayPushList.indexOf(this.relayChatKey(chatType, chatId)) >= 0;
    },

    saveRelayPushRule: function () {
      if (!this.$qqDbase) return;
      try {
        this.$qqDbase.write('ob_relay_push_rule', {
          mode: this.relayPushMode,
          list: this.relayPushList.slice()
        });
      } catch (e) {}
    },

    loadRelayPushRule: function () {
      if (!this.$qqDbase) return;
      try {
        var saved = this.$qqDbase.read('ob_relay_push_rule');
        if (saved && saved.mode) {
          this.relayPushMode = String(saved.mode);
          this.relayPushList = Array.isArray(saved.list) ? saved.list.map(String) : [];
        }
      } catch (e) {}
    },

    requestRelayPushRule: function () {
      // 仅 relay 服务认识 _relay_push；直连 OneBot 实现时发了会被忽略，无害
      this.wsSend({ action: '_relay_push', op: 'list', echo: '_relay_push_list' });
    },

    sendRelayPushOp: function (op, chatType, chatId) {
      this.wsSend({
        action: '_relay_push',
        op: op,
        chat_type: chatType,
        chat_id: String(chatId),
        echo: '_relay_push_op_' + Date.now()
      });
    },

    toggleRelayPushForChat: function (chatType, chatId) {
      if (!this.wsConnected) {
        if (this.toast) this.toast('未连接服务器，无法修改推送设置');
        return;
      }
      var turningOff = !this.isRelayPushOff(chatType, chatId);
      this.sendRelayPushOp(turningOff ? 'off' : 'on', chatType, chatId);
      if (this.toast) this.toast(turningOff ? '已发送：停止推送该会话' : '已发送：恢复推送该会话');
    },

    handleRelayPushRule: function (data) {
      var d = data && data.data ? data.data : null;
      if (!d) return;
      if (d.mode) this.relayPushMode = String(d.mode);
      if (Array.isArray(d.push_list)) {
        this.relayPushList = d.push_list.map(function (x) { return String(x); });
      } else if (typeof d.push_list === 'string') {
        this.relayPushList = d.push_list.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      }
      this.saveRelayPushRule();
    },

    handleRelayMessage: function (data) {
      var relayType = data.relay_type;
      if (relayType === 'login_info' && data.data) {
        this.selfId = String(data.data.user_id || '');
        this.selfNick = data.data.nickname || this.selfId;
        this.saveSettings();
        return;
      }
      // _relay_history 主动拉取的整包回执（relay 只推游标增量，老历史需客户端主动拉）
      if (relayType === 'history' && Array.isArray(data.data)) {
        if (typeof this._histBulkBegin === 'function') this._histBulkBegin();
        try {
          for (var hi = 0; hi < data.data.length; hi++) {
            try { this.handleHistoryMessage(data.data[hi]); } catch (e) {}
          }
        } finally {
          if (typeof this._histBulkEnd === 'function') this._histBulkEnd();
        }
        this.loadingHistory = false;
        this.historyLoaded = true;
        this.saveChatListToDB();
        if (this.currentChat) {
          var hkey = this.currentChat.type + '_' + this.currentChat.id;
          if (this.messageStore[hkey]) {
            this.messages = this.messageStore[hkey];
            var selfH = this;
            setTimeout(function () { selfH.scrollToBottom(true); }, 100);
          }
        }
        return;
      }
      if (relayType === 'push_rule' && data.retcode === 0) {
        this.handleRelayPushRule(data);
        return;
      }
      if (relayType === 'history_summary') { this.loadingHistory = true; return; }
      if (relayType === 'history_message' && data.data) { this.handleHistoryMessage(data.data); return; }
      if (relayType === 'history_complete') {
        this.loadingHistory = false;
        this.historyLoaded = true;
        this.saveChatListToDB();
        if (this.currentChat) {
          var key = this.currentChat.type + '_' + this.currentChat.id;
          if (this.messageStore[key]) {
            this.messages = this.messageStore[key];
            var self = this;
            setTimeout(function () { self.scrollToBottom(true); }, 100);
          }
        }
        return;
      }
    },

    // ===== 历史批量合并 / 拉取诊断 =====
    // 一次回包含 N 条历史时，逐条落盘 + 刷新会话 + 重绘在低配设备上会把
    // 渲染与写库队列堵死（表现为一直停在“正在拉取”）。批量期间只登记脏
    // 数据，结束后每个会话各刷一次。
    _histBulkBegin: function () {
      if (this._histBulkActive) { this._histBulkDepth = (this._histBulkDepth || 1) + 1; return; }
      this._histBulkDepth = 1;
      this._histBulkActive = true;
      this._histBulkDirty = {};
      this._histBulkLast = {};
    },

    _histBulkEnd: function () {
      if (this._histBulkDepth > 1) { this._histBulkDepth -= 1; return 0; }
      this._histBulkDepth = 0;
      var dirty = this._histBulkDirty || {};
      var last = this._histBulkLast || {};
      this._histBulkActive = false;
      this._histBulkDirty = {};
      this._histBulkLast = {};
      var touched = 0;
      for (var key in dirty) {
        if (!Object.prototype.hasOwnProperty.call(dirty, key)) continue;
        var entry = dirty[key];
        if (!entry) continue;
        touched++;
        try { this.saveChatMessagesToDB(entry.chatType, entry.chatId); } catch (e) {}
        var meta = last[key];
        if (meta) {
          try {
            this.touchChatSilent(entry.chatType, entry.chatId, meta.chatName, meta.lastMsg, meta.lastTime, meta.isSelf);
          } catch (e) {}
        }
      }
      // 当前会话只重绘一次（批量期间跳过了逐条赋值）
      if (this.currentChat) {
        var curKey = this.currentChat.type + '_' + this.currentChat.id;
        if (dirty[curKey] && this.messageStore[curKey]) this.messages = this.messageStore[curKey];
      }
      return touched;
    },

    // 历史拉取诊断：复用 qqbot_payload（recordQQPayload 内部上限 80 条）
    _histDiag: function (stage, detail) {
      if (typeof this.recordQQPayload !== 'function') return;
      try { this.recordQQPayload(stage, 'history', detail || {}); } catch (e) {}
    },

    handleHistoryMessage: function (msgData) {
      try {
        var chatType = msgData.chat_type;
        var chatId = String(msgData.chat_id);
        var senderId = String(msgData.sender_id);
        var senderName = msgData.sender_name || senderId;
        var time = msgData.time;
        var rawMsg = msgData.message;
        var textPreview = this.extractText(rawMsg);
        var parts = this.parseMessageParts(rawMsg, msgData);
        var isSelf = senderId === String(this.selfId);

        var msgObj = {
          schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
          msgId: msgData.message_id !== undefined && msgData.message_id !== null ? String(msgData.message_id) : null,
          senderName: senderName, senderId: senderId,
          text: textPreview, parts: parts, time: time, isSelf: isSelf,
          // 只留渲染需要的字段：rawPacket（整包事件）与 parts/rawMessage 内容重复，
          // 留在内存里会让 Vue 对每条消息做深观察（批量补拉时是主要耗时）。
          rawMessage: rawMsg,
          seq: Number(msgData.bixia_instance_seq || 0) || 0,
          fingerprint: oneBotMessageFingerprint(rawMsg)
        };

        var msgArray = this.getMessagesArray(chatType, chatId);
        // O(1) 去重 + 有序追加：历史消息基本按时间序到达，
        // 原实现逐条全量扫描 + 全量排序是 O(n²·log n)，连接回放时明显卡顿
        var seen = this._seenKeysFor(chatType + '_' + chatId, msgArray);
        var dupKey = time + '|' + senderId + '|' + textPreview;
        var exists = !!seen[dupKey];

        if (!exists) {
          seen[dupKey] = true;
          msgArray.push(msgObj);
          var n = msgArray.length;
          if (n > 1 && msgArray[n - 2].time > time) {
            msgArray.sort(function(a, b) { return a.time - b.time; });
          }
            var chatName = chatType === 'group' ? this.findGroupName(chatId) : (senderName || this.findFriendName(chatId) || chatId);
          if (this._histBulkActive) {
            // 批量合并历史：逐条落盘 + 刷新会话 + 重绘会把设备渲染队列堵死
            // （表现为一直卡在“正在拉取”），这里只登记，循环结束后统一 flush。
            if (!this._histBulkDirty) this._histBulkDirty = {};
            if (!this._histBulkLast) this._histBulkLast = {};
            var bulkKey = chatType + '_' + chatId;
            this._histBulkDirty[bulkKey] = { chatType: chatType, chatId: String(chatId) };
            // 会话列表预览只认这一批里最新的一条
            var prevLast = this._histBulkLast[bulkKey];
            if (!prevLast || Number(time) >= Number(prevLast.lastTime)) {
              this._histBulkLast[bulkKey] = {
                chatType: chatType, chatId: String(chatId), chatName: chatName,
                lastMsg: textPreview, lastTime: time, isSelf: isSelf,
              };
            }
          } else {
            this.saveChatMessagesToDB(chatType, chatId);
            this.touchChatSilent(chatType, chatId, chatName, textPreview, time, isSelf);
          }
        }

        if (!this._histBulkActive && this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
          this.messages = msgArray;
        }
      } catch (e) {}
    },

    touchChatSilent: function (type, id, name, lastMsg, lastTime, isSelf) {
      var sid = String(id);
      var isCur = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
      this.updateChatEntry(type, sid, {
        name: name,
        lastMsg: lastMsg,
        lastTime: lastTime,
        incrementUnread: !isSelf && !isCur,
        moveToTop: false
      });
    },

    // ===== 客户端主动拉取 / 对比 / 补充聊天记录 =====
    // 对比 = 逐条走 handleHistoryMessage 的指纹去重合并；补充 = 去重后新增的条数。
    // mode: 'backfill' 从最新开始补齐（堵 relay/NapCat 断连窗口丢的消息）
    //       'older'   按游标向前翻页（本地记录翻完后继续看更早的）
    pullChatHistory: function (chatType, chatId, opts) {
      if (!this.wsConnected) {
        if (this.toast) this.toast('当前未连接');
        return false;
      }
      if (this.historyPulling) {
        // 看门狗：上一次拉取如果超时很久还没收口（回包丢失/连接被替换），
        // 直接作废它，否则后续所有拉取都会被这个标志挡掉。
        var pendingAge = this._histPull && this._histPull.startedAt ? Date.now() - this._histPull.startedAt : 0;
        if (pendingAge > 60000) this.cancelHistoryPull('上一次拉取 60 秒未收口');
        else {
          if (this.toast) this.toast('正在同步中，请稍候…');
          return false;
        }
      }
      var o = opts || {};
      var key = chatType + '_' + chatId;
      var isGroup = chatType === 'group';
      var cursor = this._histSeqCursor && this._histSeqCursor[key] !== undefined ? Number(this._histSeqCursor[key]) : 0;
      var params = {
        count: o.count || 50,
        message_seq: o.fromLatest ? 0 : cursor,
        reverse_order: false,
        disable_get_url: false,
        parse_mult_msg: false,
        quick_reply: false,
        reverseOrder: false
      };
      if (isGroup) params.group_id = String(chatId);
      else params.user_id = String(chatId);
      // NapCat 的私聊历史**不接受 message_seq:0**（回「消息0不存在」，真机 8 个好友实测全失败），
      // 群聊传 0 却可以。所以私聊拉最新时改给一个真实存在的锚点：本地已有消息的 message_id。
      if (!isGroup && o.fromLatest) {
        var anchorId = '';
        try {
          var localList = typeof this.getMessagesArray === 'function' ? this.getMessagesArray(chatType, chatId) : [];
          for (var li = (localList ? localList.length : 0) - 1; li >= 0; li--) {
            var mid = String((localList[li] && localList[li].msgId) || '').trim();
            if (mid) { anchorId = mid; break; }
          }
        } catch (e) { anchorId = ''; }
        if (anchorId) { params.message_id = anchorId; delete params.message_seq; }
      }
      this.historyPulling = true;
      this._histPull.startedAt = Date.now();
      if (!o.silent) this.histPullStatus = '正在向服务器拉取…';
      var gen = ++this._histPull.gen;
      var echo = 'histpull_' + gen + '_' + (++this.echoCounter);
      this._histPull.echo = echo;
      this._histPull.target = { chatType: chatType, chatId: String(chatId), mode: o.mode || 'older', silent: !!o.silent };
      this.wsSend({ action: isGroup ? 'get_group_msg_history' : 'get_friend_msg_history', params: params, echo: echo });
      this._histDiag('request', { path: echo, input: params.count });
      var self = this;
      this.histPullNote = '';
      if (this._histPull.noteTimer) { this._qqSchedRemove('histNote'); this._histPull.noteTimer = null; }
      if (!o.silent) {
        // 真机上大回包要走 WS 桥 + QuickJS 解析，7~10 秒是常态：
        // 给出可见的等待进度，避免用户以为卡死反复重试。
        // 走统一调度器（旧实现是 2s setInterval，和 WS 轮询互抢宿主定时器）。
        this._histPull.noteTimer = 1;
        this._qqSchedAdd('histNote', 2000, function () {
          if (self._histPull.gen !== gen || !self.historyPulling) {
            self._qqSchedRemove('histNote');
            self._histPull.noteTimer = null;
            self.histPullNote = '';
            return;
          }
          var sec = Math.round((Date.now() - (self._histPull.startedAt || Date.now())) / 1000);
          if (sec >= 8) self.histPullNote = '服务器响应较慢，已等待 ' + sec + ' 秒';
        });
      }
      if (this._histPull.timer) clearTimeout(this._histPull.timer);
      this._histPull.timer = setTimeout(function () {
        if (self._histPull.gen !== gen || self._histPull.echo !== echo) return;
        self._histPull.timer = null;
        self._histPull.echo = '';
        self.historyPulling = false;
        if (self._histPull.noteTimer) { self._qqSchedRemove('histNote'); self._histPull.noteTimer = null; }
        self.histPullNote = '';
        var waited = self._histPull.startedAt ? Math.round((Date.now() - self._histPull.startedAt) / 1000) : 0;
        if (!o.silent) self.histPullStatus = '拉取超时：' + waited + ' 秒没收到服务器回包';
        if (self.toast) self.toast('拉取聊天记录超时');
        self._histDiag('timeout', { path: echo, elapsed: waited * 1000 });
      }, 40000);
      return true;
    },

    backfillChatHistory: function (chatType, chatId, silent) {
      return this.pullChatHistory(chatType, chatId, { fromLatest: true, count: 30, mode: 'backfill', silent: silent });
    },

    pullOlderHistory: function () {
      if (!this.currentChat) return;
      var key = this.currentChat.type + '_' + this.currentChat.id;
      if (this._histExhausted[key]) {
        if (this.toast) this.toast('已到最早记录');
        return;
      }
      this.pullChatHistory(this.currentChat.type, this.currentChat.id, { count: 50, mode: 'older' });
    },

    cancelHistoryPull: function (reason) {
      var wasPulling = !!this.historyPulling;
      var target = this._histPull ? this._histPull.target : null;
      this._histPull.gen += 1;
      if (this._histPull.timer) { clearTimeout(this._histPull.timer); this._histPull.timer = null; }
      if (this._histPull.noteTimer) { this._qqSchedRemove('histNote'); this._histPull.noteTimer = null; }
      this._histPull.echo = '';
      this._histPull.startedAt = 0;
      this.historyPulling = false;
      this.histPullNote = '';
      // 断线等外部原因取消时给出可见原因，避免停在“正在拉取”没有任何反馈
      if (wasPulling && reason && !(target && target.silent)) {
        this.histPullStatus = '拉取已取消：' + reason;
        this._histDiag('cancelled', { error: String(reason).slice(0, 24), elapsed: 0 });
      }
      this._groupMembersGen += 1;
      if (this._groupMembersTimer) { clearTimeout(this._groupMembersTimer); this._groupMembersTimer = null; }
      this._pendingGroupMembersEcho = '';
      this.groupMembersLoading = false;
      if (this._memberOpTimer) { clearTimeout(this._memberOpTimer); this._memberOpTimer = null; }
      this.memberOpBusy = false;
      this._memberOpEcho = '';
      if (this._addReqOpTimer) { clearTimeout(this._addReqOpTimer); this._addReqOpTimer = null; }
      this.addReqOpBusy = false;
      this._addReqOpEcho = '';
    },

    handleHistoryPullResult: function (packet) {
      if (!packet) return;
      if (!this._histPull.echo || String(packet.echo || '') !== String(this._histPull.echo)) return;
      if (this._histPull.timer) { clearTimeout(this._histPull.timer); this._histPull.timer = null; }
      if (this._histPull.noteTimer) { this._qqSchedRemove('histNote'); this._histPull.noteTimer = null; }
      this.histPullNote = '';
      this._histPull.echo = '';
      this.historyPulling = false;
      var pullElapsed = this._histPull.startedAt ? (Date.now() - this._histPull.startedAt) : 0;
      this._histPull.startedAt = 0;
      var target = this._histPull.target;
      this._histPull.target = null;
      if (!isOneBotSuccess(packet) || !packet.data || !Array.isArray(packet.data.messages)) {
        this._histDiag('response', {
          path: String(packet.echo || ''), status: packet.status, code: packet.retcode,
          error: 'business', elapsed: pullElapsed
        });
        if (target && !target.silent) {
          this.histPullStatus = '拉取失败：' + this._histChatName(target.chatType, target.chatId) + '（服务器返回异常，retcode ' + (packet && packet.retcode !== undefined ? packet.retcode : '?') + '）';
        }
        if (this.toast) this.toast('拉取聊天记录失败');
        return;
      }
      var key = target ? (target.chatType + '_' + target.chatId) : '';
      var prevCursor = key && this._histSeqCursor[key] !== undefined ? Number(this._histSeqCursor[key]) : 0;
      var items = qqNormalizeNapCatHistory(packet.data.messages, this.selfId);
      var added = 0;
      var minSeq = 0;
      // 整包合并：批量期间不落盘/不刷新会话/不重绘，循环结束后统一 flush 一次
      this._histBulkBegin();
      try {
        for (var i = 0; i < items.length; i++) {
          var it = items[i];
          var arr = this.getMessagesArray(it.chatType, it.chatId);
          var before = arr.length;
          this.handleHistoryMessage(it.packet);
          if (arr.length > before) added++;
          if (it.seq > 0 && (minSeq === 0 || it.seq < minSeq)) minSeq = it.seq;
        }
      } finally {
        this._histBulkEnd();
      }
      this._histDiag('merged', {
        path: String(packet.echo || ''), input: items.length, output: added, elapsed: pullElapsed
      });
      // 翻页游标取本批次最小 seq；判尽：空批次，或无新增且游标无法再前移
      if (key && minSeq > 0 && (prevCursor === 0 || minSeq < prevCursor)) {
        this._histSeqCursor[key] = minSeq;
      }
      var exhausted = items.length === 0 || (added === 0 && (minSeq === 0 || (prevCursor > 0 && minSeq >= prevCursor)));
      if (key && exhausted) this._histExhausted[key] = true;
      var viewing = !!(this.currentChat && key && this.currentChat.type + '_' + this.currentChat.id === key);
      if (viewing) {
        this.historyNoMore = !!this._histExhausted[key];
        // 一次只补实际新增的条数，别跟着旧实现的 +50 把渲染窗口一次撑大
        if (target && target.mode === 'older' && added > 0) this.displayCount += Math.max(1, added);
        if (target && target.mode === 'backfill' && added > 0) {
          var self = this;
          this._dbgScroll('BF +' + added);
          setTimeout(function () { self.scrollToBottom(); }, 60);
        }
      }
      if (this.toast && !target.silent) {
        if (exhausted && added === 0) this.toast('已到最早记录');
        else if (added > 0) this.toast(target.mode === 'backfill' ? ('已补充 ' + added + ' 条缺失消息') : ('已同步 ' + added + ' 条更早消息'));
        else this.toast('记录完整，无缺失');
      }
      // 手动指定会话拉取：结果写进状态行（toast 不可靠），并自动切过去看
      if (target && !target.silent) {
        var hname = this._histChatName(target.chatType, target.chatId);
        this.histPullStatus = hname + '：拉取 ' + items.length + ' 条' + (added > 0 ? ('，新增 ' + added + ' 条') : '，本地已齐');
        if (!viewing && target.mode === 'backfill' && added > 0) {
          var picked = null;
          for (var pi = 0; pi < this.chatList.length; pi++) {
            if (String(this.chatList[pi].id) === String(target.chatId) && this.chatList[pi].type === target.chatType) { picked = this.chatList[pi]; break; }
          }
          if (picked) {
            this.showChatSettings = false;
            this.selectChat(picked);
          }
        }
      }
    },

    // 会话显示名（拉取结果状态行用；找不到回退到 id）
    _histChatName: function (chatType, chatId) {
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === String(chatId) && this.chatList[i].type === chatType) {
          return this.chatList[i].name || String(chatId);
        }
      }
      return String(chatId);
    },

    // ===== 群成员：角色 / 头衔 / 管理操作 =====
    loadCachedGroupMembers: function (gid) {
      if (!this.$qqDbase) return;
      try {
        var saved = this.$qqDbase.read('ob_group_members_' + gid);
        if (Array.isArray(saved) && saved.length > 0) this._setGroupMembers(gid, saved);
      } catch (e) {}
    },

    // Vue2 对新增键不响应：必须整体替换对象，否则徽章/头衔/成员列表不会重渲染
    _setGroupMembers: function (gid, members) {
      var key = String(gid);
      var next = {};
      for (var k in this.groupMembers) {
        if (Object.prototype.hasOwnProperty.call(this.groupMembers, k)) next[k] = this.groupMembers[k];
      }
      next[key] = members;
      this.groupMembers = next;
      var nf = {};
      for (var f in this.groupMembersFetchedAt) {
        if (Object.prototype.hasOwnProperty.call(this.groupMembersFetchedAt, f)) nf[f] = this.groupMembersFetchedAt[f];
      }
      nf[key] = Date.now();
      this.groupMembersFetchedAt = nf;
    },

    persistGroupMembers: function (gid) {
      if (!this.$qqDbase) return;
      try {
        var list = this.groupMembers[String(gid)] || [];
        var out = [];
        for (var i = 0; i < list.length && i < 2000; i++) {
          var m = list[i];
          if (!m) continue;
          out.push({ user_id: m.user_id, nickname: m.nickname || '', card: m.card || '', role: m.role || 'member', title: m.title || '' });
        }
        this.$qqDbase.write('ob_group_members_' + gid, out);
      } catch (e) {}
    },

    ensureGroupMembers: function (gid, force) {
      var key = String(gid);
      var cached = this.groupMembers[key];
      var fetchedAt = Number(this.groupMembersFetchedAt[key]) || 0;
      // 群主/管理变动不频繁，10 分钟内不重复拉；force 由刷新按钮触发
      if (!force && Array.isArray(cached) && cached.length > 0 && Date.now() - fetchedAt < 600000) return;
      this.fetchGroupMembers(gid, force === true);
    },

    fetchGroupMembers: function (gid, noCache) {
      if (!this.wsConnected) return;
      if (this.groupMembersLoading) return;
      this.groupMembersLoading = true;
      var gen = ++this._groupMembersGen;
      var echo = 'group_members_' + gen + '_' + (++this.echoCounter);
      this._pendingGroupMembersEcho = echo;
      this.wsSend({ action: 'get_group_member_list', params: { group_id: String(gid), no_cache: noCache === true }, echo: echo });
      var self = this;
      if (this._groupMembersTimer) clearTimeout(this._groupMembersTimer);
      this._groupMembersTimer = setTimeout(function () {
        if (self._groupMembersGen !== gen || self._pendingGroupMembersEcho !== echo) return;
        self._groupMembersTimer = null;
        self._pendingGroupMembersEcho = '';
        self.groupMembersLoading = false;
        if (self.toast) self.toast('群成员列表获取超时');
      }, 12000);
    },

    handleGroupMembersResult: function (packet) {
      if (!packet) return;
      if (!this._pendingGroupMembersEcho || String(packet.echo || '') !== String(this._pendingGroupMembersEcho)) return;
      if (this._groupMembersTimer) { clearTimeout(this._groupMembersTimer); this._groupMembersTimer = null; }
      this._pendingGroupMembersEcho = '';
      this.groupMembersLoading = false;
      if (!isOneBotSuccess(packet) || !Array.isArray(packet.data)) {
        if (this.toast) this.toast('群成员列表获取失败');
        return;
      }
      var rank = { owner: 0, admin: 1, member: 2 };
      var members = [];
      for (var i = 0; i < packet.data.length; i++) {
        var raw = packet.data[i];
        if (!raw || raw.user_id === undefined || raw.user_id === null) continue;
        var role = raw.role === 'owner' ? 'owner' : raw.role === 'admin' ? 'admin' : 'member';
        members.push({
          user_id: String(raw.user_id),
          nickname: String(raw.nickname || ''),
          card: String(raw.card || ''),
          role: role,
          title: String(raw.title || raw.special_title || '')
        });
      }
      // 群主 → 管理 → 成员，同级别按 QQ 号稳定排序
      members.sort(function (a, b) {
        // 注意 rank 值含 0（owner），不能写 rank[role] || 2
        var ra = Object.prototype.hasOwnProperty.call(rank, a.role) ? rank[a.role] : 2;
        var rb = Object.prototype.hasOwnProperty.call(rank, b.role) ? rank[b.role] : 2;
        var d = ra - rb;
        if (d !== 0) return d;
        return a.user_id < b.user_id ? -1 : (a.user_id > b.user_id ? 1 : 0);
      });
      var gid = packet.data.length > 0 && packet.data[0].group_id !== undefined ? String(packet.data[0].group_id) : (this.currentChat ? this.currentChat.id : '');
      if (!gid) return;
      this._setGroupMembers(gid, members);
      this.persistGroupMembers(gid);
    },

    groupMemberInfo: function (gid, uid) {
      var list = this.groupMembers[String(gid)];
      if (!Array.isArray(list) || list.length === 0) return null;
      var target = String(uid || '');
      for (var i = 0; i < list.length; i++) {
        if (list[i] && String(list[i].user_id) === target) return list[i];
      }
      return null;
    },

    selfGroupRole: function (gid) {
      if (!this.selfId) return '';
      var info = this.groupMemberInfo(gid, this.selfId);
      return info ? (info.role || 'member') : '';
    },

    // 当前账号能否对目标执行禁言/踢出（QQ 规则：群主管理所有人；管理只能管理普通成员）
    canOperateTarget: function (gid, targetRole) {
      var self = this.selfGroupRole(gid);
      if (self === 'owner') return true;
      if (self === 'admin') return targetRole === 'member';
      return false;
    },

    memberRoleText: function (role) {
      if (role === 'owner') return '群主';
      if (role === 'admin') return '管理员';
      return '成员';
    },

    msgRoleBadge: function (m) {
      if (!m || m.isSelf) return null;
      if (!this.currentChat || this.currentChat.type !== 'group') return null;
      var info = this.groupMemberInfo(this.currentChat.id, m.senderId);
      var role = (info && info.role) || m.senderRole || '';
      if (role === 'owner') return { cls: 'msg-role-owner', text: '群主' };
      if (role === 'admin') return { cls: 'msg-role-admin', text: '管理' };
      return null;
    },

    msgTitleChip: function (m) {
      if (!m || m.isSelf) return '';
      if (!this.currentChat || this.currentChat.type !== 'group') return '';
      var info = this.groupMemberInfo(this.currentChat.id, m.senderId);
      var t = (info && info.title) || m.senderTitle || '';
      t = String(t || '').trim();
      return t ? (t.length > 10 ? t.slice(0, 10) + '…' : t) : '';
    },

    openMemberCard: function (m) {
      if (!m || !this.currentChat || this.currentChat.type !== 'group') {
        // 私聊里点头像维持原行为：直接开私聊
        if (m && m.senderId) this.openPrivateChatFromMessage(m);
        return;
      }
      if (this.selfId && String(m.senderId) === String(this.selfId)) return;
      this.memberCardConfirmKick = false;
      this.selectedMember = this.buildMemberCard(m.senderId, m.senderName);
    },

    openMemberCardByUser: function (member) {
      if (!member) return;
      this.memberCardConfirmKick = false;
      this.selectedMember = this.buildMemberCard(member.user_id, member.card || member.nickname);
    },

    buildMemberCard: function (uid, fallbackName) {
      var gid = this.currentChat ? this.currentChat.id : '';
      var info = this.groupMemberInfo(gid, uid) || {};
      var isSelf = !!(this.selfId && String(uid) === String(this.selfId));
      var role = info.role || (isSelf ? this.selfGroupRole(gid) : '') || 'member';
      return {
        userId: String(uid),
        name: info.card || info.nickname || fallbackName || String(uid),
        nickname: info.nickname || '',
        card: info.card || '',
        title: info.title || '',
        role: role,
        isSelf: isSelf,
        canOperate: !isSelf && this.canOperateTarget(gid, role),
        canSetTitle: this.selfGroupRole(gid) === 'owner',
        canSetCard: this.selfGroupRole(gid) === 'owner' || this.selfGroupRole(gid) === 'admin' || isSelf
      };
    },

    closeMemberCard: function () {
      this.selectedMember = null;
      this.memberCardConfirmKick = false;
    },

    refreshGroupMembers: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return;
      this.ensureGroupMembers(this.currentChat.id, true);
    },

    memberCardAt: function () {
      if (!this.selectedMember || !this.currentChat) return;
      if (!this.wsConnected && !this.backgroundMode) { if (this.toast) this.toast('当前未连接'); return; }
      var prefix = '[CQ:at,qq=' + this.selectedMember.userId + '] ';
      var self = this;
      self.closeMemberCard();
      self.callKeyboard(prefix, function (val) {
        var text = (val === undefined || val === null ? '' : String(val)).trim();
        if (text.length > 0) self.doSend(text);
      });
    },

    // 拍一拍：从「会话设置」移到这里——点对方消息头像弹出的成员卡片里
    // （主人 2026-09-20 要求）。群聊走 group_poke 并指定 user_id。
    memberCardPoke: function () {
      if (!this.selectedMember || !this.currentChat) return;
      if (this.currentChat.type !== 'group') { this.toastWithLocal('只有群聊可以拍一拍'); return; }
      var uid = String(this.selectedMember.userId || '');
      if (!uid) return;
      var gid = String(this.currentChat.id);
      this.closeMemberCard();
      this.memberOp('group_poke', { group_id: gid, user_id: uid }, '已拍一拍');
    },

    memberCardPrivate: function () {
      if (!this.selectedMember || this.selectedMember.isSelf) return;
      var uid = this.selectedMember.userId;
      var name = this.selectedMember.name;
      this.closeMemberCard();
      this.ensureChatAndOpen('private', uid, name);
    },

    memberCardMute: function (seconds) {
      if (!this.selectedMember || !this.currentChat) return;
      if (!this.wsConnected && !this.backgroundMode) { if (this.toast) this.toast('当前未连接'); return; }
      this.memberOp('set_group_ban', {
        group_id: String(this.currentChat.id),
        user_id: this.selectedMember.userId,
        duration: Number(seconds) || 600
      }, '已禁言');
    },

    memberCardKick: function () {
      if (!this.selectedMember || !this.currentChat) return;
      if (!this.memberCardConfirmKick) {
        this.memberCardConfirmKick = true;
        var self = this;
        setTimeout(function () { self.memberCardConfirmKick = false; }, 5000);
        return;
      }
      if (!this.wsConnected && !this.backgroundMode) { if (this.toast) this.toast('当前未连接'); return; }
      this.memberOp('set_group_kick', {
        group_id: String(this.currentChat.id),
        user_id: this.selectedMember.userId,
        reject_add_request: false
      }, '已移出该成员');
    },

    memberCardCard: function () {
      var self = this;
      if (!self.selectedMember || !self.currentChat) return;
      self.callKeyboard(self.selectedMember.card || '', function (val) {
        if (val === undefined || val === null) return;
        self.memberOp('set_group_card', {
          group_id: String(self.currentChat.id),
          user_id: self.selectedMember.userId,
          card: String(val).trim()
        }, '群名片已更新');
      });
    },

    memberCardTitle: function () {
      var self = this;
      if (!self.selectedMember || !self.currentChat) return;
      self.callKeyboard(self.selectedMember.title || '', function (val) {
        if (val === undefined || val === null) return;
        self.memberOp('set_group_special_title', {
          group_id: String(self.currentChat.id),
          user_id: self.selectedMember.userId,
          special_title: String(val).trim()
        }, '头衔已更新');
      });
    },

    // 通用 OneBot 调用（复用 memberop 回包通道）：
    // 传 onResult 时由调用方自己展示结果（读类接口：群公告/精华），
    // 不传则沿用「成功 toast + 刷新群成员」的写操作行为。
    memberOp: function (action, params, okText, onResult) {
      if (!this.wsConnected && !this.backgroundMode) { if (this.toast) this.toast('当前未连接'); return; }
      if (this.memberOpBusy) return;
      this.memberOpBusy = true;
      var gen = ++this._groupMembersGen;
      var echo = 'memberop_' + gen + '_' + (++this.echoCounter);
      this.wsSend({ action: action, params: params, echo: echo });
      var self = this;
      if (this._memberOpTimer) clearTimeout(this._memberOpTimer);
      this._memberOpTimer = setTimeout(function () {
        self._memberOpTimer = null;
        self.memberOpBusy = false;
        self._memberOpCallback = null;
        if (self.toast) self.toast('操作超时，请重试');
      }, 10000);
      this._memberOpEcho = echo;
      this._memberOpOkText = okText || '操作成功';
      this._memberOpCallback = typeof onResult === 'function' ? onResult : null;
    },

    handleMemberOpResult: function (packet) {
      if (!packet || !this._memberOpEcho || String(packet.echo || '') !== String(this._memberOpEcho)) return;
      if (this._memberOpTimer) { clearTimeout(this._memberOpTimer); this._memberOpTimer = null; }
      this._memberOpEcho = '';
      this.memberOpBusy = false;
      var callback = this._memberOpCallback;
      this._memberOpCallback = null;
      if (callback) {
        // 读类接口：结果怎么展示由调用方决定（成功/失败都要回，不能吞）
        try { callback(packet); } catch (error) { this._syncDiag('tool_result_error', { message: String((error && error.message) || error) }); }
        return;
      }
      if (isOneBotSuccess(packet)) {
        if (this.toast) this.toast(this._memberOpOkText || '操作成功');
        // 名片/头衔变更后刷新缓存里的对应字段（全量刷新太重）
        this.refreshGroupMembers();
      } else {
        var msg = (packet && (packet.wording || packet.message)) || '';
        if (this.toast) this.toast('操作失败' + (msg ? '：' + msg : '') + '（可能没有权限）');
      }
    },

    // ===== 好友申请 / 入群申请 / 邀请入群（post_type=request） =====
    loadAddRequestsFromDB: function () {
      if (!this.$qqDbase) return;
      try {
        var saved = this.$qqDbase.read('ob_add_requests');
        if (Array.isArray(saved)) this.addRequests = saved;
      } catch (e) {}
    },

    persistAddRequests: function () {
      if (!this.$qqDbase) return;
      try {
        var list = this.addRequests;
        if (list.length > 100) list = list.slice(-100);
        this.$qqDbase.write('ob_add_requests', list);
      } catch (e) {}
    },

    handleQQRequest: function (data) {
      var rec = qqNormalizeAddRequest(data);
      if (rec) this.ingestAddRequest(rec);
    },

    // 合入一条申请（前后台共用入口）：flag 去重，新的在前
    ingestAddRequest: function (rec) {
      if (!rec || !rec.id) return;
      for (var i = 0; i < this.addRequests.length; i++) {
        if (this.addRequests[i] && this.addRequests[i].id === rec.id) return;
      }
      this.addRequests.unshift(rec);
      if (this.addRequests.length > 100) this.addRequests = this.addRequests.slice(0, 100);
      this.persistAddRequests();
      if (this.toast) this.toast(this.requestKindText(rec) + '：' + (rec.userName || rec.userId));
      this.resolveRequestUserName(rec);
    },

    // 事件本身不带昵称：get_stranger_info 拉一次补上
    resolveRequestUserName: function (rec) {
      if (!rec || !rec.userId || rec.userName) return;
      if (!this.wsConnected && !this.backgroundMode) return;
      var echo = 'stranger_' + (++this.echoCounter);
      this._strangerEchoMap[echo] = rec.id;
      this.wsSend({ action: 'get_stranger_info', params: { user_id: rec.userId, no_cache: false }, echo: echo });
    },

    handleStrangerInfoResult: function (packet) {
      if (!packet) return;
      var reqId = this._strangerEchoMap[String(packet.echo || '')];
      if (!reqId) return;
      delete this._strangerEchoMap[String(packet.echo || '')];
      var d = packet && packet.data;
      if (!d || !d.nickname) return;
      for (var i = 0; i < this.addRequests.length; i++) {
        if (this.addRequests[i] && this.addRequests[i].id === reqId && !this.addRequests[i].userName) {
          this.addRequests[i].userName = this.qqSafeString(d.nickname);
          this.persistAddRequests();
          return;
        }
      }
    },

    requestKindText: function (rec) {
      if (!rec) return '';
      if (rec.kind === 'friend') return '好友申请';
      if (rec.kind === 'group_invite') return '邀请你入群';
      return '申请入群';
    },

    requestStatusText: function (rec) {
      if (!rec) return '';
      if (rec.status === 'accepted') return '已同意';
      if (rec.status === 'rejected') return '已拒绝';
      return '';
    },

    requestTargetText: function (rec) {
      if (!rec) return '';
      if (rec.kind === 'friend') return rec.userId;
      return (this.requestGroupName(rec) || rec.groupId || '') + ' · ' + rec.groupId;
    },

    requestGroupName: function (rec) {
      if (!rec) return '';
      if (rec.groupName) return rec.groupName;
      if (rec.groupId && typeof this.findGroupName === 'function') return this.findGroupName(rec.groupId);
      return '';
    },

    clearProcessedAddRequests: function () {
      var kept = [];
      for (var i = 0; i < this.addRequests.length; i++) {
        if (this.addRequests[i] && this.addRequests[i].status === 'pending') kept.push(this.addRequests[i]);
      }
      this.addRequests = kept;
      this.persistAddRequests();
    },

    // 同意 / 拒绝一条申请。同意好友后刷新好友列表；接受邀请后刷新群列表
    respondAddRequest: function (rec, approve) {
      if (!rec || rec.status !== 'pending') return;
      if (!this.wsConnected && !this.backgroundMode) {
        if (this.toast) this.toast('当前未连接');
        return;
      }
      if (this.addReqOpBusy) return;
      this.addReqOpBusy = true;
      var echo = 'addreqop_' + (++this.echoCounter);
      this._addReqOpEcho = echo;
      this._addReqOpId = rec.id;
      this._addReqOkText = approve ? '已同意' : '已拒绝';
      var flag = rec.flag || rec.id;
      if (rec.kind === 'friend') {
        this.wsSend({ action: 'set_friend_add_request', params: { flag: flag, approve: approve === true }, echo: echo });
      } else {
        this.wsSend({
          action: 'set_group_add_request',
          params: { flag: flag, sub_type: rec.kind === 'group_invite' ? 'invite' : 'add', approve: approve === true },
          echo: echo
        });
      }
      var self = this;
      if (this._addReqOpTimer) clearTimeout(this._addReqOpTimer);
      this._addReqOpTimer = setTimeout(function () {
        self._addReqOpTimer = null;
        self._addReqOpEcho = '';
        self.addReqOpBusy = false;
        if (self.toast) self.toast('操作超时，请重试');
      }, 10000);
    },

    handleAddReqOpResult: function (packet) {
      if (!packet || !this._addReqOpEcho || String(packet.echo || '') !== String(this._addReqOpEcho)) return;
      if (this._addReqOpTimer) { clearTimeout(this._addReqOpTimer); this._addReqOpTimer = null; }
      this._addReqOpEcho = '';
      this.addReqOpBusy = false;
      var approve = this._addReqOkText === '已同意';
      var reqId = this._addReqOpId;
      if (!isOneBotSuccess(packet)) {
        // flag 过期 / 无权限等：保持 pending 供重试
        var msg = (packet && (packet.wording || packet.message)) || '';
        if (this.toast) this.toast('处理失败' + (msg ? '：' + msg : ''));
        return;
      }
      for (var i = 0; i < this.addRequests.length; i++) {
        if (this.addRequests[i] && this.addRequests[i].id === reqId) {
          this.addRequests[i].status = approve ? 'accepted' : 'rejected';
          break;
        }
      }
      this.persistAddRequests();
      if (this.toast) this.toast(this._addReqOkText);
      if (approve && this.wsConnected) {
        if (this.addRequests[i] && this.addRequests[i].kind === 'friend') {
          this.wsSend({ action: 'get_friend_list', echo: 'e_friends' });
        } else if (this.addRequests[i] && this.addRequests[i].kind === 'group_invite') {
          this.wsSend({ action: 'get_group_list', echo: 'e_groups' });
        }
      }
    },

    handleEcho: function (data) {
      var echo = String(data.echo || '');
      if (echo.indexOf('send_') === 0) {
        this.handleSendAck(data);
        return;
      }
      if (echo.indexOf('custom_faces_') === 0) {
        if (typeof this.handleCustomFaceListResult === 'function') {
          this.handleCustomFaceListResult(data);
        }
        return;
      }
      if (echo.indexOf('forward_msgs_') === 0) {
        if (typeof this.handleForwardResult === 'function') {
          this.handleForwardResult(data);
        }
        return;
      }
      if (echo.indexOf('file_url_') === 0) {
        // 文件 CDN 直链换取结果（get_group_file_url / get_private_file_url / get_file）
        if (typeof this.handleFileUrlResult === 'function') {
          this.handleFileUrlResult(data);
        }
        return;
      }
      if (echo.indexOf('media_url_') === 0) {
        // 媒体地址换取结果（2026-09-24 过期 rkey 取新链接：get_image 等）
        this.handleMediaUrlResult(data);
        return;
      }
      if (echo.indexOf('add_req_') === 0) {
        // 加好友 / 加群 请求回包（NapCat 扩展动作）
        if (typeof this.handleAddRequestResult === 'function') {
          this.handleAddRequestResult(data);
        }
        return;
      }
      if (echo.indexOf('addreqop_') === 0) {
        // 处理好友/入群申请（同意/拒绝）的回包
        this.handleAddReqOpResult(data);
        return;
      }
      if (echo.indexOf('stranger_') === 0) {
        // 申请人昵称解析（get_stranger_info）回包
        this.handleStrangerInfoResult(data);
        return;
      }
      if (echo.indexOf('histpull_') === 0) {
        // 主动拉取聊天记录回包（get_group/friend_msg_history，对比合并本地记录）
        this.handleHistoryPullResult(data);
        return;
      }
      if (echo.indexOf('group_members_') === 0) {
        // 群成员列表回包（角色/头衔）
        this.handleGroupMembersResult(data);
        return;
      }
      if (echo.indexOf('memberop_') === 0) {
        // 群管理操作回包（禁言/踢出/名片/头衔）
        this.handleMemberOpResult(data);
        return;
      }
      var d = data.data;
      if (!d) return;
      if (echo === 'e_login') {
        this.selfId = String(d.user_id || '');
        this.selfNick = d.nickname || this.selfId;
        this.saveSettings();
      } else if (echo === 'e_friends' && Array.isArray(d)) {
        this.friendList = d;
      } else if (echo === 'e_groups' && Array.isArray(d)) {
        this.groupList = d;
      } else if (echo === '_relay_history' && Array.isArray(d)) {
        // OneBot 标准回包格式（2026-10-19）：后台引擎把 _relay_history 当普通 action 回传上来，
        // 前台直接用标准 handleEcho 消费。data 是 relay 历史包数组。
        if (typeof this._histBulkBegin === 'function') this._histBulkBegin();
        try {
          for (var hi = 0; hi < d.length; hi++) {
            try { this.handleHistoryMessage(d[hi]); } catch (e) {}
          }
        } finally {
          if (typeof this._histBulkEnd === 'function') this._histBulkEnd();
        }
        this.loadingHistory = false;
        this.historyLoaded = true;
        this.saveChatListToDB();
        if (this.currentChat) {
          var hkey = this.currentChat.type + '_' + this.currentChat.id;
          if (this.messageStore[hkey]) {
            this.messages = this.messageStore[hkey];
            var selfH = this;
            setTimeout(function () { selfH.scrollToBottom(true); }, 100);
          }
        }
      }
    },

    handleIncomingMsg: function (data) {
      var msgId = data.message_id;
      if (msgId !== undefined && msgId !== null) {
        var idKey = String(msgId);
        if (this.processedMsgIds[idKey]) return;
        this.processedMsgIds[idKey] = true;
        var keys = Object.keys(this.processedMsgIds);
        if (keys.length > 1000) {
          for (var k = 0; k < keys.length - 500; k++) delete this.processedMsgIds[keys[k]];
        }
      }

      var isGroup = data.message_type === 'group';
      var chatType = isGroup ? 'group' : 'private';
      var senderId = String(data.user_id || '');
      var isSelf = senderId === String(this.selfId);
      // 私聊中发送者为自己时（其他设备发的消息），会话 ID 取对端 target_id
      var chatId = String(isGroup ? data.group_id : (isSelf && data.target_id !== undefined && data.target_id !== null ? data.target_id : data.user_id));
      var senderName = '';
      if (data.sender) senderName = data.sender.card || data.sender.nickname || String(data.sender.user_id || '');

      var rawMsg = data.message;
      var textPreview = this.extractText(rawMsg);
      var parts = this.parseMessageParts(rawMsg, data);
      var time = data.time || Math.floor(Date.now() / 1000);

      var msgObj = {
        schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
        msgId: msgId !== undefined && msgId !== null ? String(msgId) : null,
        senderName: senderName, senderId: senderId,
        text: textPreview, parts: parts, time: time, isSelf: isSelf,
        senderRole: (data.sender && data.sender.role) || '',
        senderTitle: (data.sender && (data.sender.title || data.sender.special_title)) || '',
        // 同上：rawPacket 不留在内存，避免逐条深观察拖慢补拉与开关会话。
        rawMessage: rawMsg,
        seq: Number(data.bixia_instance_seq || 0) || 0,
        fingerprint: oneBotMessageFingerprint(rawMsg)
      };

      var msgArray = this.getMessagesArray(chatType, chatId);
      // 双通道去重（2026-10-05 直连）：前台自有 WS 与后台引擎推送可能交付同一条
      // 消息。processedMsgIds 只认识走本函数的，引擎推送插入的不在册 —— 补一次
      // 会话尾部 msgId 复核（与 _handleBgPush 的去重对称）。
      if (msgId !== undefined && msgId !== null) {
        var dupTailKey = String(msgId);
        for (var dt = msgArray.length - 1; dt >= Math.max(0, msgArray.length - 50); dt--) {
          if (msgArray[dt] && msgArray[dt].msgId === dupTailKey) return;
        }
      }
      msgArray.push(msgObj);
      this._seenKeysFor(chatType + '_' + chatId, msgArray)[time + '|' + senderId + '|' + textPreview] = true;

      var chatName = isGroup ? this.findGroupName(chatId) : (senderName || this.findFriendName(chatId) || chatId);
      if (this._histBulkActive) {
        // 批量同步整页消息期间：只登记脏会话，结束后统一落盘/刷新/重绘
        if (!this._histBulkDirty) this._histBulkDirty = {};
        if (!this._histBulkLast) this._histBulkLast = {};
        var bulkKey = chatType + '_' + chatId;
        this._histBulkDirty[bulkKey] = { chatType: chatType, chatId: String(chatId) };
        var prevLast = this._histBulkLast[bulkKey];
        if (!prevLast || Number(time) >= Number(prevLast.lastTime)) {
          this._histBulkLast[bulkKey] = {
            chatType: chatType, chatId: String(chatId), chatName: chatName,
            lastMsg: textPreview, lastTime: time, isSelf: isSelf,
          };
        }
        return;
      }
      this.saveChatMessagesToDB(chatType, chatId);
      this.touchChat(chatType, chatId, chatName, textPreview, time, isSelf);

      if (this.currentChat && String(this.currentChat.id) === chatId && this.currentChat.type === chatType) {
        this.messages = msgArray;
        this.clearUnread(chatType, chatId);
        this.scrollToBottom();
      }
    },

    extractText: function (message) {
      return getOneBotTextPreview(message, null);
    },

    findMessageIndexById: function (msgArray, msgId) {
      if (!msgId || !Array.isArray(msgArray)) return -1;
      var idStr = String(msgId);
      for (var i = msgArray.length - 1; i >= 0; i--) {
        if (String((msgArray[i] && msgArray[i].msgId) || '') === idStr) return i;
      }
      return -1;
    },

    nextLocalMessageId: function () {
      this.localMessageSeed += 1;
      return 'qq_local_' + Date.now() + '_' + this.localMessageSeed;
    },

    extractSendAckMessageId: function (payload) {
      if (!payload || typeof payload !== 'object') return '';
      var msgId = payload.message_id;
      if (msgId === undefined || msgId === null) msgId = payload.messageId;
      if (msgId === undefined || msgId === null) msgId = payload.id;
      return (msgId === undefined || msgId === null) ? '' : String(msgId);
    },

    // 所有发送共用调度器里的一条 1s 检查任务；不为每条消息另开宿主定时器。
    _syncOutgoingTimeoutTask: function () {
      var pending = this.pendingOutgoingByEcho || {};
      var hasPending = false;
      for (var echo in pending) {
        if (Object.prototype.hasOwnProperty.call(pending, echo) && pending[echo]) {
          hasPending = true;
          break;
        }
      }
      if (hasPending) {
        var self = this;
        this._qqSchedAdd('sendTimeout', 1000, function () { self._checkOutgoingTimeouts(); });
      } else if (this._qqSched) {
        this._qqSchedRemove('sendTimeout');
      }
    },

    _checkOutgoingTimeouts: function () {
      var now = Date.now();
      var pending = this.pendingOutgoingByEcho || {};
      var echoes = Object.keys(pending);
      for (var i = 0; i < echoes.length; i++) {
        var echo = echoes[i];
        var item = pending[echo];
        if (!item || now < Number(item.deadline || 0)) continue;
        this.handleSendAck({
          echo: echo,
          status: 'failed',
          retcode: -1,
          wording: '发送超时，点下方失败提示重试'
        });
      }
    },

    _failAllOutgoing: function (reason) {
      var pending = this.pendingOutgoingByEcho || {};
      var echoes = Object.keys(pending);
      for (var i = 0; i < echoes.length; i++) {
        this.handleSendAck({
          echo: echoes[i],
          status: 'failed',
          retcode: -1,
          wording: reason || '连接已断开，点下方失败提示重试'
        });
      }
    },

    handleSendAck: function (packet) {
      var echo = String((packet && packet.echo) || '');
      if (echo.indexOf('send_') !== 0) return false;

      var pending = this.pendingOutgoingByEcho[echo];
      if (!pending) return true;

      var ok = isOneBotSuccess(packet || {});

      var payload = (packet && packet.data) ? packet.data : {};
      var messageId = this.extractSendAckMessageId(payload);
      var msgArray = this.getMessagesArray(pending.chatType, pending.chatId);

      for (var i = msgArray.length - 1; i >= 0; i--) {
        var item = msgArray[i];
        if (!item || String(item.localId || '') !== String(pending.localId || '')) continue;
        if (messageId) {
          item.msgId = messageId;
          this.processedMsgIds[messageId] = true;
        }
        if (payload.time) item.time = payload.time;
        item.sendStatus = ok ? 'sent' : 'failed';
        if (ok) delete item.sendError;
        else item.sendError = packet && (packet.wording || packet.message) ? String(packet.wording || packet.message) : '发送失败';
        item.senderName = this.selfNick || item.senderName || this.selfId || 'Me';
        item.senderId = String(this.selfId || item.senderId || '');
        msgArray.splice(i, 1, item);
        this.saveChatMessagesToDB(pending.chatType, pending.chatId);
        if (this.currentChat && String(this.currentChat.id) === String(pending.chatId) && this.currentChat.type === pending.chatType) {
          this.messages = msgArray;
        }
        break;
      }

      if (this._pendingMemeSendEcho === echo) {
        if (!ok) {
          this.showMemePicker = true;
          this.memePickerError = '表情发送失败，请重试';
        }
        this._pendingMemeSendEcho = '';
      }
      if (!ok && this.toast) this.toast('发送失败');
      delete this.pendingOutgoingByEcho[echo];
      this._syncOutgoingTimeoutTask();
      return true;
    },

    getChatLastPreview: function (msgArray) {
      if (!Array.isArray(msgArray)) return '';
      for (var i = msgArray.length - 1; i >= 0; i--) {
        var item = msgArray[i];
        if (!item) continue;
        var text = String(item.text || '').trim();
        // 已撤回的消息在会话列表里标出来（气泡里仍然保留原消息）。
        if (text) return recallLabel(item) ? ('[' + recallLabel(item) + '] ' + text) : text;
      }
      return '';
    },

    markMessageRecalled: function (chatType, chatId, msgId) {
      var msgArray = this.getMessagesArray(chatType, chatId);
      var idx = this.findMessageIndexById(msgArray, msgId);
      if (idx < 0) return false;

      var item = msgArray[idx] || {};
      // 自己撤回的消息同样保留原文：只标记，不覆盖 parts。
      applyRecallMark(item);
      item._renderParts = null;
      item.sendStatus = 'sent';
      delete item.sendError;
      msgArray.splice(idx, 1, item);
      this.saveChatMessagesToDB(chatType, chatId);

      var preview = this.getChatLastPreview(msgArray);
      this.updateChatEntry(chatType, String(chatId), {
        lastMsg: preview,
        lastTime: item.time || Math.floor(Date.now() / 1000),
        moveToTop: false,
        forcePreviewUpdate: true,
        createIfMissing: false
      });
      this.saveChatListToDB();

      if (this.currentChat && String(this.currentChat.id) === String(chatId) && this.currentChat.type === chatType) {
        this.messages = msgArray;
      }
      if (this.selectedMsg && String(this.selectedMsg.msgId || '') === String(msgId)) {
        this.selectedMsg = item;
      }
      return true;
    },

    findGroupName: function (gid) {
      var s = String(gid);
      for (var i = 0; i < this.groupList.length; i++) {
        if (String(this.groupList[i].group_id) === s) return this.groupList[i].group_name || ('群' + s);
      }
      return '群' + s;
    },

    findFriendName: function (uid) {
      var s = String(uid);
      for (var i = 0; i < this.friendList.length; i++) {
        if (String(this.friendList[i].user_id) === s) return this.friendList[i].remark || this.friendList[i].nickname || s;
      }
      return '';
    },

    updateChatEntry: function (type, id, options) {
      var sid = String(id);
      var opts = options || {};
      var found = -1;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) { found = i; break; }
      }
      if (found < 0 && opts.createIfMissing === false) return null;

      var prev = found >= 0 ? (this.chatList[found] || {}) : {};
      var chat = {
        id: sid,
        name: prev.name || sid,
        type: type,
        lastMsg: prev.lastMsg || '',
        lastTime: prev.lastTime || 0,
        unread: prev.unread || 0,
        noticeEnabled: prev.noticeEnabled === true
      };

      if (opts.name && opts.name !== sid) chat.name = opts.name;

      var nextTime = opts.lastTime || 0;
      var shouldRefreshPreview = false;
      if (opts.forcePreviewUpdate) {
        shouldRefreshPreview = true;
      } else if (!chat.lastTime) {
        shouldRefreshPreview = !!(opts.lastMsg || nextTime);
      } else if (nextTime && nextTime >= chat.lastTime) {
        shouldRefreshPreview = true;
      }

      if (shouldRefreshPreview) {
        if (opts.lastMsg !== undefined && opts.lastMsg !== null) chat.lastMsg = opts.lastMsg;
        if (nextTime) chat.lastTime = nextTime;
      }

      if (opts.incrementUnread) chat.unread = (chat.unread || 0) + 1;
      if (opts.resetUnread) chat.unread = 0;

      if (found >= 0) {
        if (opts.moveToTop && found > 0) {
          this.chatList.splice(found, 1);
          this.chatList.unshift(chat);
        } else {
          this.chatList.splice(found, 1, chat);
        }
      } else if (opts.moveToTop) {
        this.chatList.unshift(chat);
      } else {
        this.chatList.push(chat);
      }

      return chat;
    },

    touchChat: function (type, id, name, lastMsg, lastTime, isSelf) {
      var sid = String(id);
      var isCurrentChat = this.currentChat && String(this.currentChat.id) === sid && this.currentChat.type === type;
      // 新消息到达时自动恢复被「关闭会话」隐藏的会话（主人要求：关掉的会话来消息要回来）。
      if (!isSelf) this.restoreHiddenChat(type, sid);
      this.updateChatEntry(type, sid, {
        name: name,
        lastMsg: lastMsg,
        lastTime: lastTime,
        incrementUnread: !isCurrentChat && !isSelf,
        moveToTop: true,
        forcePreviewUpdate: true
      });
      this.scheduleChatListSave();
    },

    clearUnread: function (type, id) {
      var sid = String(id);
      this.updateChatEntry(type, sid, { resetUnread: true, createIfMissing: false });
      this.saveChatListToDB();
    },

    // ---- 离线未读（阶段 4 C1）----
    // 本地已读游标：只记「读到哪条消息」，用于算未读条数与进度；
    // 读失败一律当「没有游标」，绝不当成空列表（历史上写短聊天记录就是这么来的）。
    readCursorFor: function (type, id) {
      if (!this.$qqDbase) return '';
      try {
        var stored = readStored(this.$qqDbase, readCursorKey(type, id));
        if (typeof stored === 'string') return stored;
        if (stored && typeof stored === 'object') return String(stored.messageId || '');
        return '';
      } catch (e) { return ''; }
    },

    saveReadCursor: function (type, id, messageId) {
      if (!this.$qqDbase || !this.dbInitialized) return;
      var mid = String(messageId || '');
      if (!mid) return;
      try { this.$qqDbase.write(readCursorKey(type, id), { messageId: mid, updatedAt: Date.now() }); } catch (e) {}
    },

    // 只加载未读：按游标算出未读条数并显示进度；返回未读起点下标。
    beginUnreadLoad: function (type, id, messages) {
      var info = locateUnreadStart(messages, this.readCursorFor(type, id));
      this.unreadTotal = info.total;
      this.unreadLoaded = info.known ? 0 : info.total;
      this._unreadStartIndex = info.index;
      // 未读分界线：只有「确实知道未读起点」且真的有未读时才画，游标缺失时不猜。
      // 用消息对象身份定位（displayedMessages 是 messages 的切片，下标对不上）。
      var hasUnread = info.known && info.total > 0;
      this._unreadDividerMessage = hasUnread ? (messages && messages[info.index]) || null : null;
      this.unreadDividerCount = hasUnread ? info.total : 0;
      this.unreadProgress = formatUnreadProgress(this.unreadLoaded, this.unreadTotal);
      // 2026-09-25 主人要求：拉未读时**全屏**显示「正在获取未读消息，共 X 条，已获取 Y 条」
      if (hasUnread) this.showUnreadOverlay();
      else this.hideUnreadOverlay();
      return info;
    },

    // 全屏未读进度遮罩。一定带兜底定时器 —— 任何原因没走到收口也必须自己消失，
    // 绝不能长期挡住界面（低配设备上卡住就再也点不动了）。
    showUnreadOverlay: function () {
      var self = this;
      if (!(Number(this.unreadTotal) > 0)) return;
      this.unreadOverlayVisible = true;
      if (this._unreadOverlayTimer) clearTimeout(this._unreadOverlayTimer);
      this._unreadOverlayTimer = setTimeout(function () {
        self._unreadOverlayTimer = null;
        self.unreadOverlayVisible = false;
      }, 8000);
    },

    hideUnreadOverlay: function () {
      if (this._unreadOverlayTimer) { clearTimeout(this._unreadOverlayTimer); this._unreadOverlayTimer = null; }
      this.unreadOverlayVisible = false;
    },

    // 遮罩文案：优先用统一格式的进度文案，没有就用「共 X 条」
    unreadOverlayText: function () {
      if (this.unreadProgress) return this.unreadProgress;
      var total = Number(this.unreadTotal) || 0;
      if (!total) return '';
      return '正在获取未读消息，共 ' + total + ' 条';
    },

    // 模板用：当前这条消息前面要不要画未读分界线。
    // 纯逻辑在 res/qq-unread.js#unreadDividerVisible：命中未读起点按行身份定位；
    // 未读起点落在渲染窗口之前（未读超过单次渲染上限）时钉在窗口顶部，
    // 信息不丢又不必一次渲染上百行（2026-09-24：主人反馈「消息一多就卡」）。
    showUnreadDivider: function (i) {
      var target = this._unreadDividerMessage;
      var shown = this.displayedMessages;
      if (!target || !shown) return false;
      return unreadDividerVisible(i, {
        unreadCount: this.unreadDividerCount,
        isTargetRow: shown[i] === target,
        targetBeforeWindow: unreadTargetBeforeWindow(
          this._unreadStartIndex, (this.messages || []).length, shown.length,
        ),
      });
    },

    finishUnreadLoad: function (loaded) {
      this.unreadLoaded = Number(loaded) || 0;
      this.unreadProgress = formatUnreadProgress(this.unreadLoaded, this.unreadTotal);
      // 全部到位（或压根没有未读）就收起全屏遮罩
      if (!(Number(this.unreadTotal) > 0) || this.unreadLoaded >= Number(this.unreadTotal)) {
        this.hideUnreadOverlay();
      }
    },

    // 按当前消息列表现算「已加载多少条未读」，全部到位就把进度行收起来。
    updateUnreadProgress: function () {
      if (!Number(this.unreadTotal)) { this.unreadProgress = ''; return; }
      var start = Number(this._unreadStartIndex) || 0;
      var list = Array.isArray(this.messages) ? this.messages.slice(start) : [];
      this.finishUnreadLoad(list.filter(function (item) { return !item || item.isSelf !== true; }).length);
    },

    // 把「已读」同步给 QQ：本地清了不算真已读，手机 QQ 上的红点也要消。
    // 回执是尽力而为：失败只留诊断，不阻塞阅读（下次进会话再补）。
    markChatReadOnServer: function (type, id, messageId) {
      var sid = String(id);
      var lastId = String(messageId || '') || latestMessageId(this.messages);
      this.saveReadCursor(type, sid, lastId);
      var request = buildMarkReadRequest({ chatType: type, chatId: sid, messageId: lastId });
      if (!request) return false;
      if (!this.ws || typeof this.ws.send !== 'function') return false;
      try {
        // 必须用 wsSendRaw：wsSend 是纯 fire-and-forget（返回 undefined），
        // 用它判断「发出去了没」会把成功一律记成 mark_read_unsent（真机诊断里出现过）。
        var sent = this.wsSendRaw({ action: request.action, params: request.params, echo: 'markread_' + (++this.echoCounter) });
        if (!sent) this._syncDiag('mark_read_unsent', { action: request.action });
        return sent === true;
      } catch (e) { return false; }
    },

    selectChat: function (chat) {
      var sid = String(chat.id);
      var type = chat.type;
      // 切到别的会话时先释放上一个会话的图片/文本缓存，并顺手收敛内存里的会话数
      if (this.currentChat && (String(this.currentChat.id) !== sid || this.currentChat.type !== type)) {
        this.releaseChatResources();
      }
      this.trimMessageStoreCache();
      var openT0 = Date.now();
      // SEL 日志放最前：后面任何一步抛错，绿字至少能看到 SEL，不再出现"既没滚动也没日志"
      this._dbgScroll('SEL ' + sid + ' t=' + type + ' n=' + (this.messages ? this.messages.length : 0));
      if (this.messageContextMenu && this.messageContextMenu.visible) this.closeMessageMenu();
      this.selectedMsg = null;
      this.pendingImages = [];
      this.currentChat = { id: sid, name: chat.name, type: type };
      // 首屏只渲染 16 条：列表不做虚拟化，行数就是卡顿量（旧值 30 在低配笔上仍会顿）。
      // 往上翻时由 loadMoreMessages 每次 +30 渐进补，体验不丢。
      this.displayCount = 16;
      this.messages = this.getMessagesArray(type, sid);
      this.hydrateChatMessagesThenReload(type, sid);
      this._syncDiag('open', { ms: Date.now() - openT0, n: this.messages ? this.messages.length : 0 });
      try {
        // 先按本地已读游标算出未读条数与起点，再清未读：顺序反了就算不出「共 x 条」。
        var unreadInfo = this.beginUnreadLoad(type, sid, this.messages);
        this.clearUnread(type, sid);
        // 真已读回执：本地清零不算数，要让 QQ 侧也标已读。
        this.markChatReadOnServer(type, sid, (this.messages && this.messages.length) ? latestMessageId(this.messages) : '');
        if (unreadInfo && unreadInfo.total > 0 && unreadInfo.index > 0) {
          // 只加载未读：把渲染窗口扩到刚好覆盖未读起点，不多取更早的消息。
          // 2026-09-24：未读太多时不再一次铺满（99+ 未读 = 上百行，列表不做虚拟化，
          // 行数就是卡顿量）；超出上限时未读分隔线钉在窗口顶部，信息不丢。
          var needCount = (this.messages ? this.messages.length : 0) - unreadInfo.index;
          if (needCount > this.displayCount) {
            this.displayCount = Math.min(needCount, QQBOT_MSG_UNREAD_RENDER_MAX);
          }
        }
        // 主动补齐：每个会话每次前台会话补一次最新记录，堵断连窗口漏掉的消息
        var bkey = type + '_' + sid;
        this.historyNoMore = !!this._histExhausted[bkey];
        // 标记只在真正发起时才打：离线时进会话不消耗补齐机会，连上后再进仍会补
        if (!this._histBackfilled[bkey] && this.wsConnected) {
          this._histBackfilled[bkey] = true;
          this.backfillChatHistory(type, sid, true);
        }
        // 群聊：先展示缓存的成员角色/头衔，过期后自动向 NapCat 刷新
        if (type === 'group') {
          if (!Array.isArray(this.groupMembers[sid]) || this.groupMembers[sid].length === 0) this.loadCachedGroupMembers(sid);
          if (this.wsConnected) this.ensureGroupMembers(sid);
        }
      } catch (e) {
        // 确定性异常必须显形并放行滚动，不能把会话打开流程悄悄打死
        this._dbgScroll('SEL err ' + ((e && e.message) || e));
      }
      // 换会话：scrollToElement 直接定位到底部锚点（不依赖原生滚动高度，
      // 框架切内容保留旧高度也不影响落点）；两次早跳兜住首帧布局未稳
      var self = this;
      setTimeout(function () { self.scrollToBottom(true); }, 100);
      setTimeout(function () { self.scrollToBottom(true); }, 350);
    },

    openGroup: function (g) {
      var id = String(g.group_id);
      var name = g.group_name || ('群' + id);
      this.ensureChatAndOpen('group', id, name);
    },

    openFriend: function (f) {
      var id = String(f.user_id);
      var name = f.remark || f.nickname || id;
      this.ensureChatAndOpen('private', id, name);
    },

    openPrivateChatFromMessage: function (msg) {
      if (!msg || !msg.senderId) return;
      var uid = String(msg.senderId);
      if (!uid) return;
      if (this.selfId && uid === String(this.selfId)) return;
      var name = msg.senderName || this.findFriendName(uid) || uid;
      this.ensureChatAndOpen('private', uid, name);
    },

    ensureChatAndOpen: function (type, id, name) {
      var sid = String(id);
      var found = null;
      for (var i = 0; i < this.chatList.length; i++) {
        if (String(this.chatList[i].id) === sid && this.chatList[i].type === type) { found = this.chatList[i]; break; }
      }
      if (!found) {
        found = { id: sid, name: name, type: type, lastMsg: '', lastTime: 0, unread: 0, noticeEnabled: false };
        this.chatList.unshift(found);
        this.saveChatListToDB();
      }
      this.activeTab = 'chats';
      this.selectChat(found);
    },

    doSend: function (text, retryTarget) {
      if (!this.currentChat || !text) {
        if (this.toast) this.toast(!this.currentChat ? '请先选择会话' : '消息不能为空');
        return null;
      }

      var type = this.currentChat.type;
      var id = this.currentChat.id;
      var echo = 'send_' + (++this.echoCounter);
      var localId = this.nextLocalMessageId();
      var payload = {};
      if (type === 'group') {
        payload = { action: 'send_group_msg', params: { group_id: String(id), message: text }, echo: echo, client_msg_id: localId };
      } else {
        payload = { action: 'send_private_msg', params: { user_id: id, message: text }, echo: echo, client_msg_id: localId };
      }

      var time = Math.floor(Date.now() / 1000);
      var textPreview = this.extractText(text);
      var parts = this.parseMessageParts(text);
      var msgArray = this.getMessagesArray(type, id);
      var msgObj = null;
      var retryIndex = -1;

      if (retryTarget) {
        for (var r = msgArray.length - 1; r >= 0; r--) {
          var candidate = msgArray[r];
          if (candidate === retryTarget || (candidate && retryTarget.localId && String(candidate.localId || '') === String(retryTarget.localId))) {
            retryIndex = r;
            msgObj = candidate;
            break;
          }
        }
        if (retryIndex < 0 || !msgObj) return null;
        // 旧请求即便稍后回包，也不能把这次重试的新 localId 改掉。
        var oldLocalId = String(retryTarget.localId || '');
        var oldEchoes = Object.keys(this.pendingOutgoingByEcho || {});
        for (var o = 0; o < oldEchoes.length; o++) {
          var oldPending = this.pendingOutgoingByEcho[oldEchoes[o]];
          if (oldPending && String(oldPending.localId || '') === oldLocalId) {
            delete this.pendingOutgoingByEcho[oldEchoes[o]];
          }
        }
        msgObj.msgId = null;
        msgObj.localId = localId;
        msgObj.text = textPreview;
        msgObj.parts = parts;
        msgObj.raw = text;
        msgObj.rawMessage = text;
        msgObj.time = time;
        msgObj.fingerprint = oneBotMessageFingerprint(text);
        msgObj.sendStatus = 'sending';
        delete msgObj.sendError;
        msgObj._renderParts = null;
        msgObj._replyParts = null;
        msgObj._bodyParts = null;
        msgArray.splice(retryIndex, 1, msgObj);
      } else {
        msgObj = {
          schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
          msgId: null,
          localId: localId,
          senderName: this.selfNick || this.selfId || 'Me',
          senderId: String(this.selfId),
          text: textPreview, parts: parts, raw: text, rawMessage: text, time: time, isSelf: true,
          fingerprint: oneBotMessageFingerprint(text),
          sendStatus: 'sending'
        };
        msgArray.push(msgObj);
      }

      // 先登记本地消息和 echo，再交给原生层；同步回包/同步异常都不会丢对账。
      this.pendingOutgoingByEcho[echo] = {
        chatType: type,
        chatId: String(id),
        localId: localId,
        deadline: Date.now() + 30000
      };
      this._syncOutgoingTimeoutTask();
      this.saveChatMessagesToDB(type, id);
      this.messages = msgArray;
      this.touchChat(type, id, this.currentChat.name, textPreview, time, true);
      this.clearUnread(type, id);
      this.selectedMsg = null;
      this.scrollToBottom(true);

      var canAttempt = this.wsConnected || (this.backgroundMode && this._isDirectConnection !== true);
      var sent = canAttempt ? this.wsSend(payload) : false;
      if (!sent) {
        this.handleSendAck({
          echo: echo,
          status: 'failed',
          retcode: -1,
          wording: canAttempt ? '发送失败，点下方失败提示重试' : (this.wsStatusMessage || '当前未连接，点下方失败提示重试')
        });
      }
      return echo;
    },

    retrySendMessage: function (message) {
      if (!message || !message.isSelf || message.sendStatus !== 'failed' || !this.currentChat) return null;
      var raw = message.rawMessage !== undefined && message.rawMessage !== null
        ? message.rawMessage
        : (message.raw !== undefined && message.raw !== null ? message.raw : (message.parts || message.text));
      if (!raw) {
        if (this.toast) this.toast('原消息内容已丢失，无法重试');
        return null;
      }
      return this.doSend(raw, message);
    },

    // ===== 消息区自动滚动 =====
    _dbgScroll: function (line) {
      // 只进内存环形缓冲，不再写响应式 scrollDbg 上屏：绿字浮层每条日志都
      // 触发一次模板重渲染，滚动链全程（6 跳 × 每跳一渲染）真机上肉眼可见
      // 卡顿（1.13.42 诊断浮层遗留）。要看现场时从 _scrollDbgLines dump 即可
      try {
        var d = new Date();
        var ts = ('0' + d.getMinutes()).slice(-2) + ':' + ('0' + d.getSeconds()).slice(-2) + '.' + ('00' + d.getMilliseconds()).slice(-3);
        var lines = this._scrollDbgLines || (this._scrollDbgLines = []);
        lines.push(ts + ' ' + line);
        if (lines.length > 7) lines.splice(0, lines.length - 7);
      } catch (e) {}
    },

    // 滚动方案对齐 chaty（真机长期零问题）：不用 scroll-top 绑定（框架重渲染
    // 时会把绑定值重新应用，旧值会把人拽回去，这是此前"乱滚动"的根源），
    // 只用 scrollToElement 定位底部锚点。跟随（新消息/图片展开）走非强制：
    // 先实测锚点与视口距离，人在上方（dist>150）就不动；强制（开会话/发言/
    // 桌面往返）无条件落底。单次执行，无定时器链
    scrollToBottom: function (force) {
      var self = this;
      if (!self.currentChat || !self.messages || self.messages.length === 0) return;
      // 非强制跟随（新消息 / 图片展开 / 缓存成功）在 150ms 窗口内合并成一次回底：
      // 一屏几十张图各自触发一次的话，就是几十次 getComponentRect + 布局。
      if (!self._followQueue) self._followQueue = createFollowCoalescer({});
      self._followQueue.request(function () { self._runScrollToBottom(force === true); }, force === true);
    },

    _runScrollToBottom: function (force) {
      var self = this;
      var run = function () {
        try {
          var anchor = self.$refs.msgBottomAnchor;
          var dom = (self.$page && self.$page.$dom) || null;
          if (!anchor || !dom || !dom.scrollToElement) return;
          if (force === true) {
            // 强制跟随（开会话 / 自己发言 / 桌面往返）：用户明确要到底部，状态同步为"在底部"
            self.msgAtBottom = true;
            // 顺手量一次视口高度：onMsgScroll 判底部要用。进会话走的就是这条强制路径，
            // 不在这里量的话，刚进会话的头几次上滑还拦不住自动回底（真机验证过）。
            if (dom.getComponentRect && self.$refs.msgScroller) {
              dom.getComponentRect(self.$refs.msgScroller, function (sr) {
                var fs = sr && sr.size;
                if (fs && isFinite(fs.height) && fs.height > 0) self._msgViewportH = fs.height;
              });
            }
            dom.scrollToElement(anchor, { offset: 0 });
            return;
          }
          // 2026-09-24「滑动不跟手」：scroll 事件已把精确的底部状态写在 msgAtBottom 上。
          // 用户不在底部时**一律不回底** —— 之前只靠「锚点距视口 >150px」的启发式，
          // 在底部附近（<150px）任何新消息/图片加载都会立刻把人拽回去（群聊里尤其明显）。
          if (self.msgAtBottom === false) {
            self._dbgScroll('SB hold notBottom');
            return;
          }
          if (dom.getComponentRect && self.$refs.msgScroller) {
            dom.getComponentRect(self.$refs.msgScroller, function (sr) {
              var sv = sr && (sr.size || sr.position);
              if (!sv || !isFinite(sv.bottom)) { dom.scrollToElement(anchor, { offset: 0 }); return; }
              // 顺手量一次视口高度（onMsgScroll 判底部要用）：整个会话期间基本不变
              var vh = (sr.size && isFinite(sr.size.height) && sr.size.height > 0)
                ? sr.size.height
                : (isFinite(sv.bottom) && isFinite(sv.top) ? sv.bottom - sv.top : 0);
              if (vh > 0) self._msgViewportH = vh;
              dom.getComponentRect(anchor, function (ar) {
                var av = ar && (ar.size || ar.position);
                if (!av || !isFinite(av.top)) { dom.scrollToElement(anchor, { offset: 0 }); return; }
                var dist = av.top - sv.bottom;
                if (dist > 150) {
                  // 锚点在视口下方 150px 外：用户上翻阅读中，不自动回底
                  self._dbgScroll('SB hold up d=' + Math.round(dist));
                } else {
                  dom.scrollToElement(anchor, { offset: 0 });
                }
              });
            });
          } else {
            dom.scrollToElement(anchor, { offset: 0 });
          }
        } catch (e) {}
      };
      if (typeof self.$nextTick === 'function') {
        self.$nextTick(function () { setTimeout(run, 50); });
      } else {
        setTimeout(run, 50);
      }
    },

    // 气泡图片异步加载完成后高度展开：跟随补偿（人在上方会被距离闸门拦住）
    onMsgImageLoaded: function (part, message, partIndex, scope) {
      var key = this._imgKey(message, partIndex, scope);
      if (this.imgLoading) this.imgLoading[key] = false;
      this.clearImageWatch(key);
      this.scrollToBottom();
    },

    // ---- 图片加载（阶段 4 C2 + 2026-09-20 真机修复）----
    // 宿主 <image> 在这台设备上直接加载 QQ 的 rkey 直链画不出来（同一条 URL 用 curl
    // 能下到 200 + 合法 JPEG，但 <image> 既不发 load 也不发 error，只留一个灰底）。
    // 因此：先用宿主下载 API 落盘 → 以 file:// 渲染；本地还没好时先退回直链渲染，
    // 失败再走原来的退避重试 + 可点占位。
    _imgKey: function (message, partIndex, scope) {
      var base = String((message && message.msgId) || '');
      if (!base) {
        // 本地发出/解析失败的消息没有 msgId：用「时间 + 发送者」兜底。
        // 共用一个空 key 会让一张图失败后把整屏图片都判成失败。
        base = 't' + String((message && message.time) || '') + '-' + String((message && message.senderId) || '');
      }
      if (scope) base = String(scope) + ':' + base;
      return imageStateKey(base, partIndex);
    },

    imageLocalPath: function (message, partIndex, scope) {
      var key = this._imgKey(message, partIndex, scope);
      return String((this.imgLocal && this.imgLocal[key]) || '');
    },

    // 气泡实际渲染用的地址：**优先 320px 缩略图**，没有就先用显示副本，同时排一次懒生成。
    // 2026-09-24 主人要求「让图片加载后不再占用资源」：气泡显示框只有 160×160，
    // 却一直在解码 936 宽的显示副本（≈4.6MB 位图/张，一屏 20~30 张 = 90~140MB）。
    // 缩略图解码后 ≈0.55MB，内存与解码时间都降一个数量级。
    // 渲染期只读内存里的 imgThumb（不做 shell 探测），生成完成后 $set 回来触发一次重渲染换图。
    imageThumbSrc: function (part, message, partIndex, scope) {
      var key = this._imgKey(message, partIndex, scope);
      var thumb = String((this.imgThumb && this.imgThumb[key]) || '');
      if (thumb) return 'file://' + thumb;
      var local = this.imageLocalPath(message, partIndex, scope);
      if (local) {
        // 2026-09-25 严重回归修复（主人：「怎么进去聊天页这么卡」）：
        // 缩略图生成的**第一步是一次同步的文件探测**。在渲染期直接调它，一屏 20~30 行图片
        // 就是 20~30 次同步 fork，而且每张还会起一个 ffmpeg：进会话瞬间就是几十个进程，
        // 界面必然卡死。渲染期只排队，绝不阻塞（测试会盯着渲染期不许出现同步探测）。
        this._scheduleMediaThumb(key, local);
        return 'file://' + local;
      }
      // 既没本地文件也没缩略图：挂一个看门狗，超时还没出图就转成可点占位
      this.watchImageRender(key, part, message, partIndex, scope);
      return this.displayImageSrc(part, message, partIndex, scope);
    },



    // 缩略图任务队列：**串行**执行（一次只跑一个 probe/ffmpeg），
    // 避免进会话时几十个任务同时 fork 把设备打死。
    _scheduleMediaThumb: function (key, localPath) {
      var scheduled = this._thumbScheduled || (this._thumbScheduled = {});
      if (scheduled[key]) return;
      scheduled[key] = 1;
      var queue = this._thumbQueue || (this._thumbQueue = []);
      queue.push({ key: key, path: localPath });
      this._pumpThumbQueue();
    },

    _pumpThumbQueue: function () {
      var self = this;
      if (this._thumbPumping) return;
      var queue = this._thumbQueue || (this._thumbQueue = []);
      if (!queue.length) return;
      this._thumbPumping = true;
      var next = queue.shift();
      setTimeout(function () {
        self._ensureMediaThumb(next.key, next.path, function () {
          self._thumbPumping = false;
          // 每张之间留一点空隙，别把 CPU 占满
          setTimeout(function () { self._pumpThumbQueue(); }, 120);
        });
      }, 0);
    },

    // 渲染看门狗（2026-09-24，主人：「我并没有看到重试的按钮」）：
    // 气泡既没有本地文件、又没判失败时，界面上就是一块**点不动的灰框** —— 宿主对 rkey 直链
    // 既不触发 load 也不触发 error，下载又可能长时间不收尾，于是永远走不到失败分支。
    // 这里从首次渲染开始计时，超时仍没出图就判失败：**任何渲染不出来的图都会变成带
    // 「重新下载」按钮的占位**，不再留死灰框。渲染期只做一次赋值+定时器，不做 shell 探测。
    watchImageRender: function (key, part, message, partIndex, scope) {
      var self = this;
      if (!key) return;
      var timers = this._imgWatchTimers || (this._imgWatchTimers = {});
      if (timers[key]) return;
      // 连可下载地址都没有（老消息丢过 url）：直接判失败 + 自动换一次地址，不用等
      if (!(part && part.src)) {
        this._setImgState('imgFailed', key, true);
        this.autoRefreshImageUrl(key, part, message, partIndex, scope);
        return;
      }
      timers[key] = setTimeout(function () {
        delete timers[key];
        if (self.imgLocal && self.imgLocal[key]) return;   // 已经出图
        if (self.imgThumb && self.imgThumb[key]) return;   // 缩略图已就绪
        if (self.imgFailed && self.imgFailed[key]) return; // 已是失败态
        // 2026-09-25：还在下载中就不判失败（慢网络下大图可能十几秒）—— 再等一轮，
        // 否则会把"正在下载"误判成"看不了"（主人反馈的核心症状之一）。
        if (self.imgLoading && self.imgLoading[key]) {
          self.watchImageRender(key, part, message, partIndex, scope);
          return;
        }
        self._setImgState('imgFailed', key, true);
        self._syncDiag('image_render_timeout', {});
        // 直链过期是"看不了"的最常见原因：自动换一次新地址重下，不再等主人手点
        self.autoRefreshImageUrl(key, part, message, partIndex, scope);
      }, 8000);
    },

    // 图片真正就绪：写 imgLocal，并**清掉失败态/重试计数/看门狗**。
    // 2026-09-25（主人：「图片不稳定，经常看不了」）：失败态是"粘住"的 —— 模板是
    // v-if="!isImageFailed(...)"，一旦被判失败，即使下载后来成功了也照样渲染占位；
    // 必须在这里显式清掉，否则"慢一点的图/自动重试成功的图"永远看不到。
    markImageReady: function (key, path) {
      this.clearImageWatch(key);
      this._setImgState('imgFailed', key, false);
      this._setImgState('imgRetry', key, 0);
      this._setImgState('imgLocal', key, path);
    },

    // 失败时自动向 NapCat 换一次新地址再重下（每个 key 只自动试一次，避免失败循环；
    // 主人仍可手点「重新下载」）。换到的新地址经控制面转发，不会过期。
    autoRefreshImageUrl: function (key, part, message, partIndex, scope) {
      var self = this;
      var tried = this._imgAutoRefresh || (this._imgAutoRefresh = {});
      if (tried[key]) return false;
      tried[key] = 1;
      return this.refreshMediaUrl(part, 'image', function (fresh) {
        if (!fresh) return;
        if (!self.mediaFreshUrl) self.mediaFreshUrl = {};
        self.mediaFreshUrl[key] = fresh;
        self._syncDiag('image_auto_refresh', {});
        self._setImgState('imgFailed', key, false);
        var local = self.imageLocalPath(message, partIndex, scope);
        if (local) self.removeMediaFile(local);
        self._setImgState('imgLoading', key, true);
        setTimeout(function () { self._scheduleImageDownload(part, message, partIndex, scope); }, 0);
      });
    },

    clearImageWatch: function (key) {
      var timers = this._imgWatchTimers || {};
      if (timers[key]) { clearTimeout(timers[key]); delete timers[key]; }
    },

    // 查看器用的地址：要的是**大图**（显示副本），没有才退回缩略图/远程。
    imageViewerSrc: function (part, message, partIndex, scope) {
      var local = this.imageLocalPath(message, partIndex, scope);
      if (local) return 'file://' + local;
      return this.displayImageSrc(part, message, partIndex, scope);
    },

    // 懒生成缩略图：已有就复用（一次 shell 探测），没有就后台 ffmpeg 生成。
    // 源用显示副本（已是 ≤屏宽 的有效 jpg），不碰 .orig 原图。
    _ensureMediaThumb: function (key, displayPath, cb) {
      // cb：无论成功/失败/复用，都必须回调一次（缩略图队列靠它推进下一个）
      var finish = function () { if (typeof cb === 'function') { try { cb(); } catch (e) {} } };
      var self = this;
      var path = String(displayPath || '');
if (!path) { finish(); return; }
if (this.imgThumb && this.imgThumb[key]) { finish(); return; }
      var busy = this._thumbBusy || (this._thumbBusy = {});
if (busy[key]) { finish(); return; }
if (!this.shell || typeof this.shell.exec !== 'function') { finish(); return; }
      busy[key] = 1;
      var thumbPath = mediaThumbPath(path);
      var usable = function (p) {
        var probe = self.mediaFileProbe(p);
        return !!(probe && mediaFileLooksUsable(probe.size, probe.head));
      };
      var done = function (ok) {
        delete busy[key];
        finish();
        if (ok) self._setImgState('imgThumb', key, thumbPath);
      };
      // 上一会话已经生成过：探测一次直接用，不再跑 ffmpeg
      if (usable(thumbPath)) { done(true); return; } // done 里已回调 finish
      var quote = typeof this.quoteShellSingle === 'function'
        ? this.quoteShellSingle.bind(this)
        : function (v) { return '"' + String(v).replace(/"/g, '\\"') + '"'; };
      var tempPath = thumbPath + '.part';
      try {
        // -f mjpeg 必须有：临时产物以 .part 结尾，ffmpeg 无法从扩展名推断输出格式，
        // 会直接报 "Unable to find a suitable output format"（真机实测：不加就一张都生成不了）。
        var cmd = 'ffmpeg -y -loglevel quiet -i ' + quote(path)
          + " -vf '" + mediaDownscaleFilter(MEDIA_THUMB_WIDTH) + "' -q:v 4 -f mjpeg " + quote(tempPath)
          + ' && mv -f ' + quote(tempPath) + ' ' + quote(thumbPath)
          + ' >/dev/null 2>&1 &';
        this.shell.exec("sh -c '" + cmd.replace(/'/g, "'\\''") + "'");
      } catch (e) {
        delete busy[key];
        this._syncDiag('image_thumb_throw', { reason: String((e && e.message) || e) });
        return;
      }
      // 缩略图队列本来就是串行的，调度器里用一个固定任务名即可
      var ticks = 0;
      var stopPoll = function () { self._qqSchedRemove('thumbPoll'); };
      self._qqSchedAdd('thumbPoll', 250, function () {
        ticks += 1;
        if (usable(thumbPath)) { stopPoll(); done(true); return; }
        if (ticks >= 32) {
          stopPoll();
          try { self.shell.exec('rm -f ' + quote(tempPath) + ' ' + quote(thumbPath)); } catch (e) {}
          self._syncDiag('image_thumb_failed', {});
          done(false);
        }
      });
    },

    displayImageSrc: function (part, message, partIndex, scope) {
      var local = this.imageLocalPath(message, partIndex, scope);
      if (local) return 'file://' + local;
      if (!part || !part.src) return '';
      // 渲染期不做响应式写入，只打一个非响应式的「在下载」标记并延后启动下载。
      var key = this._imgKey(message, partIndex, scope);
      if (this.imgLoading && !this.imgLoading[key]) {
        if (!this.imgLocal) this.imgLocal = {};
        if (this.imgLocal[key]) return withRetryToken(part.src, 0);
        this.imgLoading[key] = true;
        // 真正的并发闸门（旧实现只是"超过 3 张延后 1.2 秒"，等于几十张一起下）。
        // 进队列，最多 2 张同时下载；渲染期只入队不启动，避免阻塞首屏。
        this._scheduleImageDownload(part, message, partIndex, scope);
      }
      return withRetryToken(part.src, this.imgRetry ? Number(this.imgRetry[key]) || 0 : 0);
    },

    // 图片下载队列：真正的并发上限 2。一屏几十张图同时 fork 下载会拖死低配设备，
    // 网络/解码/磁盘三头一起打满，表现就是"进会话整页卡住"。
    _scheduleImageDownload: function (part, message, partIndex, scope) {
      var key = this._imgKey(message, partIndex, scope);
      if (!this._imgDlQueue) this._imgDlQueue = [];
      if (!this._imgDlQueued) this._imgDlQueued = {};
      if (!this._imgDlQueued[key]) {
        this._imgDlQueued[key] = 1;
        this._imgDlQueue.push({ key: key, part: part, message: message, partIndex: partIndex, scope: scope });
      }
      this._pumpImageDownloadsSoon();
    },
    _pumpImageDownloadsSoon: function () {
      var self = this;
      if (!this._imgDlQueue || !this._imgDlQueue.length) return;
      if (this._imgDlPumpTimer) return;
      // 0ms 一跳：让当前渲染先落地，也避免在 render 里同步拉起下载
      this._imgDlPumpTimer = setTimeout(function () {
        self._imgDlPumpTimer = null;
        self._pumpImageDownloads();
      }, 0);
    },
    _pumpImageDownloads: function () {
      var limit = 2;
      var started = 0;
      var queue = this._imgDlQueue || (this._imgDlQueue = []);
      // 每次最多启动 4 个：缓存命中的任务会同步返回，若不限流，几十张缓存图
      // 会在一次泵里连着做几十条同步 shell 探测，又把主线程堵住。
      while ((this._imgFetchActive || 0) < limit && queue.length && started < 4) {
        var job = queue.shift();
        if (!job) break;
        if (this._imgDlQueued) delete this._imgDlQueued[job.key];
        if (this.imgLocal && this.imgLocal[job.key]) {
          if (this.imgLoading) this.imgLoading[job.key] = false;
          continue;
        }
        if (this.imgFailed && this.imgFailed[job.key]) {
          // 失败态由重试按钮驱动；别把 imgLoading 永久钉在 true（否则 retry 后
          // refreshImageUrl 会以为"还在下载"而拒绝重新入队）。
          if (this.imgLoading) this.imgLoading[job.key] = false;
          continue;
        }
        started += 1;
        this._downloadImageToCache(job.part, job.message, job.partIndex, job.scope);
      }
      if (queue.length && (this._imgFetchActive || 0) < limit) {
        this._pumpImageDownloadsSoon();  // 让出主线程，下一轮再启动
      }
    },

    // 把图片下载到设备本地，成功后 imgLocal[key] = 本地路径（响应式，会触发重渲染成 file://）
    //
    // 2026-09-24 卡顿修复（三处，真机取证见 qq-diag.js / qq-media.js 顶部）：
    //   ① 先复用设备上已下好的缓存：文件名由 msgId#part 决定，同一张图只该下一次。
    //      旧行为是每次渲染都重新下载（切会话还会清空内存缓存）→「图片加载很慢」。
    //   ② `_imgFetchActive` 改成「进函数 ++ / 出函数 --」，所有返回路径统一释放。
    //      旧实现提前返回时不释放，计数只涨不落，最后每张图都被 1.2s 错开。
    //   ③ 缓存成功后只排一次跟随滚动（走合并器），不再每张图各排一条链路。
    _downloadImageToCache: function (part, message, partIndex, scope) {
      var self = this;
      var key = this._imgKey(message, partIndex, scope);
      var src = String((part && part.src) || '');
      // 直链过期换到的新地址优先（2026-09-24）：它经控制面转发，不会过期。
      var fresh = String((this.mediaFreshUrl && this.mediaFreshUrl[key]) || '');
      if (fresh) src = fresh;

      var released = false;
      var release = function () {
        if (released) return;
        released = true;
        if (self.imgLoading) self.imgLoading[key] = false;
        self._imgFetchActive = Math.max(0, (self._imgFetchActive || 1) - 1);
        self._pumpImageDownloadsSoon();
      };
      this._imgFetchActive = (this._imgFetchActive || 0) + 1;
      if (!src || (this.imgLocal && this.imgLocal[key])) { release(); return; }
      if (!this.Fetch || typeof this.Fetch.downloadFile !== 'function') {
        release();
        this._syncDiag('image_cache_unavailable', {});
        return;
      }
      this.ensureDir(MEDIA_CACHE_DIR);
      var savePath = MEDIA_CACHE_DIR + '/' + mediaCacheFileName(key, src, '.jpg');
      // ① 复用已下好的文件；仍然验货（可能是上一版留下的 70 字节脏缓存）。
      var cached = this.mediaFileProbe(savePath);
      if (cached && mediaFileLooksUsable(cached.size, cached.head)) {
        release();
        // 复用路径也要过大图降采样：已经躺在缓存里的原图（几十张 MB 级）不会重下，
        // 只有走这里才能在首次渲染时把它们换成显示副本。
        this._useMediaDisplayFile(key, savePath, cached.size);
        this._setImgState('imgFailed', key, false);
        return;
      }
      if (cached && Number(cached.size) > 0 && !mediaFileLooksUsable(cached.size, cached.head)) {
        // 2026-09-24 真机取证：缓存里有 106 个脏文件（70 字节的 rkey 过期报文 + 0 字节空文件）。
        // 旧实现发现脏文件只是"不复用"就往下走，脏文件一直留在盘上；一旦这次下载又失败，
        // 渲染就会回退到过期直链（宿主既不触发 load 也不触发 error）→ 永久空白框。
        // 这里先删掉，别让它继续冒充缓存。
        this.removeMediaFile(savePath);
        this._syncDiag('image_cache_stale_removed', { size: Number(cached.size) || 0 });
      }
      var handle = null;
      try {
        handle = this.Fetch.downloadFile(this.normalizeDownloadUrl(src), savePath, { timeout: 60 });
        if (!this._imgDlHandles) this._imgDlHandles = {};
        this._imgDlHandles[key] = handle;   // 切会话/销毁时统一 destroy，别让下载在后台继续
      } catch (e) {
        release();
        // 连下载都发不出去：同样显式判失败，别留一个点不动的空白框
        this._setImgState('imgFailed', key, true);
        this._syncDiag('image_cache_throw', { reason: String((e && e.message) || e) });
        return;
      }
      var ticks = 0;
      var pollName = 'imgDl_' + key;
      var stopPoll = function () { self._qqSchedRemove(pollName); };
      this._qqSchedAdd(pollName, 250, function () {
        ticks += 1;
        var done = false;
        var failed = false;
        try {
          var events = (handle && typeof handle.poll === 'function') ? (handle.poll() || []) : [];
          for (var i = 0; i < events.length; i++) {
            var ev = events[i] || {};
            if (ev.type === 'done') done = true;
            else if (ev.type === 'error') failed = true;
          }
          if (!handle) failed = true;
        } catch (e) { failed = true; }
        if (!done && !failed && ticks < 240) return;
        stopPoll();
        release();
        try { if (handle && typeof handle.destroy === 'function') handle.destroy(); } catch (e) {}
        if (self._imgDlHandles) delete self._imgDlHandles[key];
        if (done && !failed) {
          // 宿主只认「传输结束」，400 + JSON 错误报文（rkey 过期）也会走到这里，
          // 所以落盘之后必须验货：像图才算缓存成功。
          var probe = self.mediaFileProbe(savePath);
          if (probe && !mediaFileLooksUsable(probe.size, probe.head)) {
            // 脏文件：删掉，并**显式**判失败。宿主对 rkey 直链既不触发 load 也不触发
            // error，不显式判失败的话这里就是一个永远点不动的空框。
            self.removeMediaFile(savePath);
            self._setImgState('imgFailed', key, true);
            // 2026-09-25：诊断环被连发的失败刷满过（60 条全是 invalid），把换地址的证据全挤掉了。
            // 这里带 key 且每个 key 只记一次 —— 排查要的是"哪些图失败了"，不是"失败了多少次"。
            var invSeen = self._invalidLogged || (self._invalidLogged = {});
            if (!invSeen[key]) {
              invSeen[key] = 1;
              self._syncDiag('image_cache_invalid', { size: probe.size, key: String(key).slice(0, 28) });
            }
            // 自动换一次不过期的新地址重下（不再等主人手点）
            self.autoRefreshImageUrl(key, part, message, partIndex, scope);
          } else {
            // 落盘的就是图：大图先降采样再用（原图留 .orig 供保存），
            // 否则渲染 12.6MP 原图会把笔卡死 —— 与消息条数无关。
            self._useMediaDisplayFile(key, savePath, probe ? probe.size : 0);
            self._setImgState('imgFailed', key, false);
            // 不写成功诊断：每次缓存成功都记一条会把同步诊断环挤掉（真机实测），
            // 只在失败时留证据。
          }
        } else {
          // 下载失败 / 超时：也可能已经落了一段脏字节（宿主的 400+JSON 报文、0 字节空文件）。
          // 2026-09-24 真机取证：旧实现这里只写诊断，脏文件留在盘上又来不及判失败，
          // 结果渲染回退到过期直链 —— 宿主对 rkey 直链既不触发 load 也不触发 error，
          // 就是一个永远点不动的空白框（主人：「图片呢？」）。
          var tail = self.mediaFileProbe(savePath);
          if (tail && Number(tail.size) > 0 && !mediaFileLooksUsable(tail.size, tail.head)) {
            self.removeMediaFile(savePath);
          }
          // 显式判失败：渲染出可点重试的占位，而不是空白框
          self._setImgState('imgFailed', key, true);
          // 下载失败/超时同样自动换一次新地址重下
          self.autoRefreshImageUrl(key, part, message, partIndex, scope);
          var failSeen = self._failLogged || (self._failLogged = {});
          if (!failSeen[key]) {
            failSeen[key] = 1;
            self._syncDiag('image_cache_failed', { timeout: ticks >= 240 ? 1 : 0, key: String(key).slice(0, 28) });
          }
        }
      });
    },

    // 大图降采样：>256KB 的落盘产物用设备自带 ffmpeg 生成「不超过屏宽」的显示副本再渲染，
    // 原图改名 <名>.orig.<ext> 保留（保存到相册时优先用原图）。ffmpeg 在后台跑，
    // 期间**不渲染原图**（渲染原图正是卡的原因），完成后切到显示副本；失败则退回原图。
    // 真机实测：3072×4096 / 12.6MB 的 JPEG → 936×1248 / 222KB，耗时 852ms。
    //
    // 2026-09-24 修正（主人「有图片还是卡」）：判断"有没有降过"必须用**无缓存**的
    // mediaFileProbe。fileExistsOnDevice 是永不失效的缓存，曾导致两种错判：
    // ① 显示副本丢失（上次 ffmpeg 被打断）时误以为降过 → 直接渲染一个不存在的路径（坏图）；
    // ② 反过来会把已经降好的副本再降一次，把真原图覆盖成"缩略图的缩略图"。
    _useMediaDisplayFile: function (key, savePath, size) {
      var self = this;
      var usable = function (path) {
        var probe = self.mediaFileProbe(path);
        return !!(probe && mediaFileLooksUsable(probe.size, probe.head));
      };
      var origPath = mediaOriginalSiblingPath(savePath);
      var origProbe = this.mediaFileProbe(origPath);
      var hasOrig = !!(origProbe && mediaFileLooksUsable(origProbe.size, origProbe.head));
      var show = function (path) {
        self.markImageReady(key, path);
        setTimeout(function () { self.scrollToBottom(); }, 0);
      };

      // ① 显示副本与原图都在 → 已经降过，直接用（绝不再降一次）
      if (hasOrig && usable(savePath)) { show(savePath); return; }
      // ② 没有 shell：不处理，有什么用什么
      if (!this.shell || typeof this.shell.exec !== 'function') { show(hasOrig ? origPath : savePath); return; }
      // ③ 从未处理过的小图：不动
      if (!hasOrig && !(Number(size) >= MEDIA_DOWNSCALE_MIN_BYTES)) { show(savePath); return; }
      // ④ 需要降采样；hasOrig 为真表示显示副本丢了/坏了 → 从原图重做
      this._downscaleMediaFile(savePath, hasOrig, function (ok) {
        if (!ok) self._syncDiag('image_downscale_failed', { size: Number(size) || 0 });
        show(ok ? savePath : origPath);
      });
    },

    // 真正干活的：把 displayPath 换成「.orig 原图 + 屏宽显示副本」。done(ok) 回调。
    // origAlreadyMoved=true 表示原图已在 .orig（重做场景），不再备份。
    //
    // 关键约束（2026-09-24 真机："图片呢？"）：**显示路径全程必须是一张有效图片**。
    // 早期实现先 `mv` 原图到 .orig 再让 ffmpeg 写回同一路径 —— 正在显示的 <image> 在那一瞬间
    // 找不到文件，就变成灰白空框；src 又没变，Weex 不会重新加载，只有退出重进才恢复。
    // 现在：cp 备份原图 → ffmpeg 写 .down.jpg → mv 原子换入。
    // 另外同一路径可能被"渲染时的被动降采样"和"存量清扫"同时点到：同一时刻只允许一个进程
    // 写那个输出文件（两个 ffmpeg 同时 -y 写同一个文件会得到交错损坏的 JPEG），后到的只等结果。
    _downscaleMediaFile: function (displayPath, origAlreadyMoved, done) {
      var self = this;
      var path = String(displayPath || '');
      var finish = typeof done === 'function' ? done : function () {};
      if (!path || !this.shell || typeof this.shell.exec !== 'function') { finish(false); return; }
      var origPath = mediaOriginalSiblingPath(path);
      var tempPath = mediaDownscaleTempPath(path);
      var usable = function (p) {
        var probe = self.mediaFileProbe(p);
        return !!(probe && mediaFileLooksUsable(probe.size, probe.head));
      };
      var quote = typeof this.quoteShellSingle === 'function'
        ? this.quoteShellSingle.bind(this)
        : function (v) { return '"' + String(v).replace(/"/g, '\\"') + '"'; };
      var busy = this._downscaleBusy || (this._downscaleBusy = {});
      if (!busy[path]) {
        busy[path] = 1;
        var maxWidth = Math.max(320, Math.floor(Number(this.screenWidth) || 936));
        try {
          if (!origAlreadyMoved) {
            // cp 而不是 mv：显示路径在这一步之后仍然指着原图（画面不会断）
            this.shell.exec('cp -f ' + quote(path) + ' ' + quote(origPath));
          }
          var cmd = 'ffmpeg -y -loglevel quiet -i ' + quote(origPath)
            + " -vf '" + mediaDownscaleFilter(maxWidth) + "' -q:v 3 " + quote(tempPath)
            + ' >/dev/null 2>&1 &';
          this.shell.exec("sh -c '" + cmd.replace(/'/g, "'\\''") + "'");
        } catch (e) {
          delete busy[path];
          this._syncDiag('image_downscale_throw', { reason: String((e && e.message) || e) });
          finish(false);
          return;
        }
      }
      // 轮询等临时产物就绪，再原子换入（等待者与发起者走同一条路径）
      // 走统一调度器；同一路径可能被"渲染被动降采样"和"存量清扫"同时点到，
      // 两个等待者各用独立任务名，避免后注册的把前一个的完成回调顶掉。
      var ticks = 0;
      var pollName = 'imgDown_' + (this._qqSchedEnsure().seq += 1);
      var stopPoll = function () { self._qqSchedRemove(pollName); };
      this._qqSchedAdd(pollName, 250, function () {
        ticks += 1;
        if (usable(tempPath)) {
          stopPoll();
          delete busy[path];
          try { self.shell.exec('mv -f ' + quote(tempPath) + ' ' + quote(path)); } catch (e) {}
          finish(usable(path));
          return;
        }
        if (ticks >= 48) {
          stopPoll();
          delete busy[path];
          try { self.shell.exec('rm -f ' + quote(tempPath)); } catch (e) {}
          finish(false);
        }
      });
    },

    // 存量清扫：把缓存里所有「够大且没换过」的图片挨个换成显示副本。
    // 被动降采样只在图片被渲染时才发生，几十张 MB 级存量永远轮不到，主人就会一张张撞上
    // 「第一次打开就卡」。这里后台串行做（一次一张、间隔 1.5 秒、单会话上限 40 张）。
    _startMediaDownscaleSweep: function () {
      var self = this;
      if (this._mediaSweepRunning || this._mediaSweepStop) return;
      if (!this.shell || typeof this.shell.exec !== 'function') return;
      var now = Date.now();
      // 只挡"刚扫完又立刻扫"；离开页面再回来（onShow）应当能接着扫，所以记 doneAt
      if (this._mediaSweepDoneAt && (now - this._mediaSweepDoneAt) < 300000) return;
      this._mediaSweepRunning = true;
      var converted = 0;
      var finish = function () {
        self._mediaSweepRunning = false;
        self._mediaSweepDoneAt = Date.now();
        if (self._mediaSweepTimer) { clearTimeout(self._mediaSweepTimer); self._mediaSweepTimer = null; }
      };
      this._syncDiag('media_sweep_start', {});
      var step = function () {
        // 页面已离开（onHide/beforeDestroy）：状态已由 _stopMediaSweep 复位，
        // 这里直接收手，不要走 finish() 打上 doneAt —— 否则 5 分钟内回到页面就不会再扫。
        if (self._mediaSweepStop) return;
        if (converted >= MEDIA_DOWNSCALE_SWEEP_MAX) { finish(); return; }
        var next = self._nextMediaDownscaleCandidate();
        // null = 本轮探测额度用完（列表里前面那些多是已降过的），下一轮接着查；
        // '' = 整张列表走完，确实没有待处理的了 —— 只有这种情况才能收工。
        if (next === null) { self._mediaSweepTimer = setTimeout(step, 800); return; }
        if (!next) {
          // 扫到空也要留证据：第一版就是这里静默返回，导致"清扫一次没跑"查不出来
          self._syncDiag('media_sweep_none', { converted: converted });
          finish();
          return;
        }
        self._downscaleMediaFile(next, false, function (ok) {
          if (self._mediaSweepStop) return;
          if (ok) converted += 1;
          self._syncDiag('media_sweep_item', { name: String(next).split('/').pop(), ok: ok ? 1 : 0 });
          self._mediaSweepTimer = setTimeout(step, 1500);
        });
      };
      // 进聊天页后先让首屏稳定下来再开始扫
      this._mediaSweepTimer = setTimeout(function () {
        self._mediaSweepTimer = null;
        // 先清存量脏缓存（空白框的源头），清完（分批异步）再开始大图降采样
        self._cleanMediaJunk(80, function () { step(); });
      }, 2500);
    },

    // 离开页面/销毁时停掉存量清扫：页面没了还在跑 ffmpeg 只会白烧 CPU。
    _stopMediaSweep: function () {
      this._mediaSweepStop = true;
      this._mediaSweepRunning = false;
      if (this._mediaSweepTimer) { clearTimeout(this._mediaSweepTimer); this._mediaSweepTimer = null; }
    },
    _resumeMediaSweep: function () {
      this._mediaSweepStop = false;
      this._startMediaDownscaleSweep();
    },

    // 存量脏缓存清理：0 字节空文件 / 70 字节的「rkey 过期」报文。
    // 真机取证：360 张缓存里有 106 个这种文件（约 30%），它们让渲染回退到过期直链 ——
    // 宿主对 rkey 直链既不触发 load 也不触发 error，于是就是一片空白框。
    // 2026-10-25 卡顿修复：旧实现 *同步* 逐个 mediaFileProbe + removeMediaFile，
    // 80 个文件 = 160 次 shell.exec 全压在 JS 主线程上，进页那一瞬直接僵住。
    // 现在每批 10 个用一条 shell 命令验货、一条命令批量 rm，批间让出主线程。
    _cleanMediaJunk: function (limit, done) {
      var self = this;
      var cb = typeof done === 'function' ? done : function () {};
      if (!this.shell || typeof this.shell.exec !== 'function') { cb(0); return; }
      var list = [];
      try {
        list = parseMediaDownscaleCandidates(this.shell.exec(mediaJunkScanCommand(MEDIA_CACHE_DIR)));
      } catch (e) {
        self._syncDiag('media_junk_scan_throw', { reason: String((e && e.message) || e) });
        cb(0);
        return;
      }
      var max = Math.max(1, Number(limit) || 60);
      var targets = list.slice(0, max);
      var removed = 0;
      var idx = 0;
      var finish = function () {
        // 环形诊断会被后续事件挤掉，清理结果单独持久化一份，方便真机核对（每会话最多写一次）
        try {
          if (self.$qqDbase && typeof self.$qqDbase.write === 'function') {
            self.$qqDbase.write('ob_media_junk_last', {
              at: Date.now(), candidates: list.length, removed: removed, limit: max,
            });
          }
        } catch (e) {}
        if (removed > 0) self._syncDiag('media_junk_removed', { count: removed });
        cb(removed);
      };
      var step = function () {
        if (self._mediaSweepStop || idx >= targets.length) { finish(); return; }
        var batch = targets.slice(idx, idx + 10);
        idx += batch.length;
        var probes = self.mediaFilesProbe(batch);
        var junk = [];
        for (var i = 0; i < batch.length; i += 1) {
          var probe = probes[batch[i]];
          if (!probe) continue; // 探测失败：不动任何东西
          // 0 字节也是脏文件（探针把"文件不存在"和"空文件"都报成 0，但候选来自 find，
          // 列出来的文件当时确实存在；真删多一次 rm -f 也无害）。
          if (Number(probe.size) > 0 && mediaFileLooksUsable(probe.size, probe.head)) continue;
          junk.push(batch[i]);
        }
        if (junk.length) { self.removeMediaFiles(junk); removed += junk.length; }
        // 让出主线程再处理下一批，避免连续 shell 调用把渲染饿死
        self._mediaSweepTimer = setTimeout(step, 40);
      };
      self._mediaSweepTimer = setTimeout(step, 0);
    },

    // 取下一个待处理的大图：扫描结果里跳过 .orig 原图、跳过已降过（有 .orig 兄弟）的。
    // 返回值：路径 = 找到；'' = 整张列表都查完，没有待处理；null = 本轮探测额度用完，下轮继续。
    // 真机教训：最初只探测前 3 个就收工，而 find 开头那批大多是已降过的显示副本，
    // 于是清扫一轮就 `media_sweep_none` 退出，后面几十张真原图永远排不到。
    _nextMediaDownscaleCandidate: function () {
      var list = [];
      try {
        list = parseMediaDownscaleCandidates(
          this.shell.exec(mediaDownscaleScanCommand(MEDIA_CACHE_DIR, MEDIA_DOWNSCALE_MIN_BYTES))
        );
      } catch (e) {
        this._syncDiag('media_sweep_scan_throw', { reason: String((e && e.message) || e) });
        return '';
      }
      var skip = this._mediaSweepSkip || (this._mediaSweepSkip = {});
      // 每轮最多验 15 个候选，但用**两条**批量 shell（显示副本 + .orig 兄弟）取代旧实现
      // 最多 30 条同步 exec —— 清扫不该和聊天渲染抢主线程。
      var batch = [];
      var lastIndex = -1;
      for (var i = 0; i < list.length && batch.length < 15; i += 1) {
        if (skip[list[i]]) continue;
        batch.push(list[i]);
        lastIndex = i;
      }
      if (!batch.length) return '';
      var hasMore = false;
      for (var m = lastIndex + 1; m < list.length; m += 1) {
        if (!skip[list[m]]) { hasMore = true; break; }
      }
      var probes = this.mediaFilesProbe(batch);
      var candidates = [];
      var missing = 0;
      for (var j = 0; j < batch.length; j += 1) {
        var path = batch[j];
        var probe = probes[path];
        if (!probe) { missing += 1; continue; }
        if (!mediaFileLooksUsable(probe.size, probe.head)) { skip[path] = 1; continue; }
        candidates.push(path);
      }
      // 整批都探测不到（shell 异常）：本轮不下结论，交给下一轮；连续 3 轮失败就收工，
      // 免得 shell 永久坏掉时每 800ms 空转。
      if (missing === batch.length) {
        this._mediaProbeMiss = (this._mediaProbeMiss || 0) + 1;
        if (this._mediaProbeMiss >= 3) { this._mediaProbeMiss = 0; return ''; }
        return null;
      }
      this._mediaProbeMiss = 0;
      if (!candidates.length) return hasMore ? null : '';
      var origPaths = [];
      for (var k = 0; k < candidates.length; k += 1) origPaths.push(mediaOriginalSiblingPath(candidates[k]));
      var origProbes = this.mediaFilesProbe(origPaths);
      for (var n = 0; n < candidates.length; n += 1) {
        var candidate = candidates[n];
        var origProbe = origProbes[origPaths[n]];
        if (origProbe && mediaFileLooksUsable(origProbe.size, origProbe.head)) {
          // 已经降过了（显示副本本身也可能 >256KB，所以不能只靠 find 的大小过滤）
          skip[candidate] = 1;
          continue;
        }
        return candidate;
      }
      return hasMore ? null : '';
    },

    // 读落盘产物的「字节数 + 前 8 字节十六进制」。宿主没有文件读取接口，
    // 但 Shell 一定在（ensureDir 就靠它建目录），一条命令同时取两样。
    // 拿不到（没有 shell / 命令异常）返回 null，调用方按未知处理，不改变旧行为。
    mediaFileProbe: function (savePath) {
      var path = String(savePath || '');
      if (!path || !this.shell || typeof this.shell.exec !== 'function') return null;
      try {
        var quoted = typeof this.quoteShellSingle === 'function'
          ? this.quoteShellSingle(path) : '"' + path.replace(/"/g, '\\"') + '"';
        var out = this.shell.exec(
          'stat -c %s ' + quoted + ' 2>/dev/null || echo 0; '
          + 'head -c 8 ' + quoted + " 2>/dev/null | od -An -tx1 | tr -d ' \\n'; echo"
        );
        var text = (out && typeof out === 'object' && typeof out.output === 'string')
          ? out.output : (typeof out === 'string' ? out : '');
        var lines = String(text).replace(/\r/g, '').split('\n');
        var size = parseInt(lines[0], 10);
        return {
          size: isNaN(size) ? 0 : size,
          head: String(lines[1] || '').replace(/[^0-9a-fA-F]/g, '').slice(0, 16),
        };
      } catch (e) { return null; }
    },

    // 批量验货：一条 shell 命令探测多个文件，返回 { [path]: { size, head } }。
    // 每段固定三行（标记 / 字节数 / 文件头），调用方按批 10~15 个使用，
    // 避免像旧实现那样每个文件一条同步 exec 卡住 JS 主线程。
    mediaFilesProbe: function (paths) {
      var result = {};
      var list = Array.isArray(paths) ? paths : [];
      if (!list.length || !this.shell || typeof this.shell.exec !== 'function') return result;
      var quote = typeof this.quoteShellSingle === 'function'
        ? this.quoteShellSingle.bind(this)
        : function (v) { return '"' + String(v).replace(/"/g, '\\"') + '"'; };
      var cmds = [];
      for (var i = 0; i < list.length; i += 1) {
        var q = quote(list[i]);
        cmds.push('echo __P' + i + '__; stat -c %s ' + q + ' 2>/dev/null || echo 0; '
          + 'head -c 8 ' + q + " 2>/dev/null | od -An -tx1 | tr -d ' \\n'; echo");
      }
      var raw = '';
      try {
        var out = this.shell.exec(cmds.join('; '));
        raw = (out && typeof out === 'object' && typeof out.output === 'string')
          ? out.output : (typeof out === 'string' ? out : '');
      } catch (e) { return result; }
      var lines = String(raw).replace(/\r/g, '').split('\n');
      for (var j = 0; j < lines.length; j += 1) {
        var m = /^__P(\d+)__$/.exec(String(lines[j] || '').trim());
        if (!m) continue;
        var idx = Number(m[1]);
        if (!(idx >= 0 && idx < list.length)) continue;
        var size = parseInt(String(lines[j + 1] || '').trim(), 10);
        var head = String(lines[j + 2] || '').replace(/[^0-9a-fA-F]/g, '').slice(0, 16);
        result[list[idx]] = { size: isNaN(size) ? 0 : size, head: head };
        j += 2;
      }
      return result;
    },

    // 批量删文件：一条 rm -f 解决一批（清理脏缓存时避免逐文件 fork）。
    removeMediaFiles: function (paths) {
      var list = Array.isArray(paths) ? paths : [];
      var valid = [];
      for (var i = 0; i < list.length; i += 1) { if (list[i]) valid.push(list[i]); }
      if (!valid.length || !this.shell || typeof this.shell.exec !== 'function') return 0;
      var quote = typeof this.quoteShellSingle === 'function'
        ? this.quoteShellSingle.bind(this)
        : function (v) { return '"' + String(v).replace(/"/g, '\\"') + '"'; };
      var quoted = [];
      for (var j = 0; j < valid.length; j += 1) quoted.push(quote(valid[j]));
      try { this.shell.exec('rm -f ' + quoted.join(' ')); } catch (e) {}
      return valid.length;
    },

    // 删掉判定为非图片的脏缓存，避免下次渲染又把它当本地缓存读出来。
    removeMediaFile: function (savePath) {
      var path = String(savePath || '');
      if (!path || !this.shell || typeof this.shell.exec !== 'function') return;
      try {
        var quoted = typeof this.quoteShellSingle === 'function'
          ? this.quoteShellSingle(path) : '"' + path.replace(/"/g, '\\"') + '"';
        this.shell.exec('rm -f ' + quoted);
      } catch (e) {}
    },

    isImageFailed: function (message, partIndex, scope) {
      return Boolean(this.imgFailed && this.imgFailed[this._imgKey(message, partIndex, scope)]);
    },

    imagePlaceholderText: function (message, partIndex, scope) {
      return imagePlaceholderText(this.isImageFailed(message, partIndex, scope));
    },

    _setImgState: function (bucket, key, value) {
      if (!this[bucket]) this[bucket] = {};
      // Vue2 里新增键不是响应式的，必须走 $set 才会重渲染。
      if (typeof this.$set === 'function') this.$set(this[bucket], key, value);
      else this[bucket][key] = value;
    },

    onMsgImageError: function (part, message, partIndex, scope) {
      var key = this._imgKey(message, partIndex, scope);
      // 本地缓存失败不代表图片没救：只要本地还没下好就先不判死，等缓存结果。
      if (this.imgLocal && this.imgLocal[key]) return;
      var attempt = Number(this.imgRetry && this.imgRetry[key]) || 0;
      var expired = isLikelyExpiredImageUrl(part && part.src) ? 1 : 0;
      if (!shouldRetryImage(attempt)) {
        if (this.imgLoading && this.imgLoading[key]) return;
        this._setImgState('imgFailed', key, true);
        this._syncDiag('image_failed', { attempt: attempt, expired: expired });
        return;
      }
      // 退避：等一会儿再换 token（src 变化才会触发重拉），避免连续失败把网络打满。
      var self = this;
      if (!this._imgRetryTimers) this._imgRetryTimers = {};
      if (this._imgRetryTimers[key]) clearTimeout(this._imgRetryTimers[key]);
      this._imgRetryTimers[key] = setTimeout(function () {
        self._imgRetryTimers[key] = null;
        if (self.imgFailed && self.imgFailed[key]) return;
        self._setImgState('imgRetry', key, attempt + 1);
        self._syncDiag('image_retry', { attempt: attempt + 1, expired: expired });
      }, imageRetryDelay(attempt));
    },

    retryImage: function (part, message, partIndex, scope) {
      var self = this;
      var key = this._imgKey(message, partIndex, scope);
      this._setImgState('imgFailed', key, false);
      this._setImgState('imgRetry', key, (Number(this.imgRetry && this.imgRetry[key]) || 0) + 1);
      // 先把坏缓存删掉：过期 rkey 落下的 70 字节报文会被"复用分支"当成已有缓存反复探测
      var local = this.imageLocalPath(message, partIndex, scope);
      if (local) this.removeMediaFile(local);
      // 2026-09-24（主人：「过期 rkey 在下载失败时向 NapCat 取一次新链接」）：
      // 点一下先用 get_image 换一次**不过期**的地址（NapCat 容器内文件 → 控制面 instance-file
      // 转发成 https），拿到就用新地址下载；拿不到才退回原来的直链重试。
      this.refreshImageUrl(part, message, partIndex, scope, function (fresh) {
        if (fresh) {
          if (!self.mediaFreshUrl) self.mediaFreshUrl = {};
          self.mediaFreshUrl[key] = fresh;
        }
        if (self.imgLoading && !self.imgLoading[key]) {
          self.imgLoading[key] = true;
          setTimeout(function () { self._scheduleImageDownload(part, message, partIndex, scope); }, 0);
        }
      });
    },

    // 发一个 NapCat 动作并等回包：回包由 handleEcho 按 'media_url_' 前缀分发到这里。
    // 超时/发不出去都回调 null，调用方按"没换到"处理，绝不假装成功。
    requestNapCatAction: function (action, params, cb, timeoutMs) {
      var self = this;
      var echo = 'media_url_' + (++this.echoCounter);
      var waiters = this._napcatWaiters || (this._napcatWaiters = {});
      var done = typeof cb === 'function' ? cb : function () {};
      var finished = false;
      var finish = function (data) {
        if (finished) return;
        finished = true;
        if (waiters[echo] && waiters[echo].timer) clearTimeout(waiters[echo].timer);
        delete waiters[echo];
        done(data);
      };
      waiters[echo] = { finish: finish };
      waiters[echo].timer = setTimeout(function () { finish(null); }, Math.max(1000, Number(timeoutMs) || 8000));
      var sent = false;
      try { sent = this.wsSendRaw({ action: action, params: params || {}, echo: echo }); } catch (e) { sent = false; }
      if (sent !== true) {
        if (typeof this._syncDiag === 'function') this._syncDiag('media_url_unsent', { action: String(action) });
        finish(null);
      }
      return sent === true;
    },

    handleMediaUrlResult: function (data) {
      var echo = String((data && data.echo) || '');
      var waiters = this._napcatWaiters || {};
      if (waiters[echo]) waiters[echo].finish(data);
    },

    // 图片直链过期 → 向 NapCat 换一次新地址。取不到返回空串（调用方保持原状）。
    refreshImageUrl: function (part, message, partIndex, scope, cb) {
      return this.refreshMediaUrl(part, 'image', cb);
    },

    // 按媒体类型换取新地址（2026-09-24 主人：「把换链接扩展到视频」）。
    // 客户端本来就是自己的 OneBot 通道，动作链逐个尝试，**第一个给出可用地址的胜出**；
    // 每一步的结果都写诊断（media_url_attempt_failed 带 retcode），真机上才能核对
    // NapCat 到底支持哪个动作/参数形状 —— 不靠猜，也不假装成功。
    //   image  → get_image {file}
    //   video  → get_file {file_id} → get_file {file}
    //   record → get_record {file, out_format}
    refreshMediaUrl: function (part, kind, cb) {
      var self = this;
      var type = String(kind || 'image');
      var finish = typeof cb === 'function' ? cb : function () {};
      // 段里带的 file 优先；老消息只存了直链就从 URL 的 fileid= 取
      var file = pickMediaFileId(part);
      if (!file) {
        // 静默早退曾经让"没换地址"完全查不出来（真机诊断里一条记录都没有）
        this._syncDiag('media_url_no_file_id', { kind: type, src: String((part && part.src) || '').slice(0, 60) });
        finish('');
        return false;
      }
      var chain = type === 'video'
        ? [{ action: 'get_file', params: { file_id: file } }, { action: 'get_file', params: { file: file } }]
        : type === 'record'
          ? [{ action: 'get_record', params: { file: file, out_format: 'mp3' } }]
          : [{ action: 'get_image', params: { file: file } }];
      var index = 0;
      var attempt = function () {
        if (index >= chain.length) {
          self._syncDiag('media_url_refresh_empty', { kind: type });
          finish('');
          return;
        }
        var step = chain[index];
        index += 1;
        self.requestNapCatAction(step.action, step.params, function (data) {
          var fresh = self.resolveNapcatMediaUrl(data);
          if (fresh) {
            self._syncDiag('media_url_refreshed', { kind: type, via: String(step.action) });
            finish(fresh);
            return;
          }
          var code = (data && data.retcode !== undefined) ? Number(data.retcode) : -1;
          self._syncDiag('media_url_attempt_failed', { kind: type, via: String(step.action), retcode: code });
          attempt();
        }, 8000);
      };
      attempt();
      return true;
    },

    // 把 get_image / get_record / get_file 的回包解析成设备可访问的 https：
    //   回包给的是现成直链 → 直接用；给的是容器内路径 → 经控制面 instance-file 转发。
    resolveNapcatMediaUrl: function (data) {
      var picked = pickNapcatMediaSource(data);
      if (picked.kind === 'url') return picked.value;
      if (picked.kind === 'path') return this.instanceFileUrlFor(picked.value);
      return '';
    },

    // 容器内路径 → 控制面 https（带设备凭据、支持 Range）。缺配置就返回空串。
    instanceFileUrlFor: function (containerPath) {
      if (!isContainerMediaPath(containerPath)) return '';
      var cfg = typeof this.connectionConfigSafe === 'function' ? this.connectionConfigSafe() : null;
      if (!cfg || !cfg.baseUrl || !cfg.instanceId || !cfg.deviceToken) return '';
      return mediaInstanceFileUrl(cfg.baseUrl, cfg.instanceId, cfg.deviceToken, containerPath);
    },

    // ===== 阶段 5 D1/D2：会话与群工具 =====
    // 关闭会话（本地隐藏，不动服务端数据；新消息到达自动恢复）
    isChatHidden: function (type, id) {
      var key = String(type) + '_' + String(id);
      return (this.hiddenChats || []).indexOf(key) >= 0;
    },

    closeCurrentChat: function () {
      if (!this.currentChat) return;
      var key = String(this.currentChat.type) + '_' + String(this.currentChat.id);
      var list = (this.hiddenChats || []).slice();
      if (list.indexOf(key) < 0) list.push(key);
      this.hiddenChats = list.slice(-200);
      this.persistHiddenChats();
      this.showChatSettings = false;
      this.toastWithLocal('已关闭会话，收到新消息会自动恢复');
    },

    restoreHiddenChat: function (type, id) {
      var key = String(type) + '_' + String(id);
      var list = (this.hiddenChats || []).filter(function (item) { return item !== key; });
      if (list.length === (this.hiddenChats || []).length) return;
      this.hiddenChats = list;
      this.persistHiddenChats();
    },

    persistHiddenChats: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try { this.$qqDbase.write('ob_hidden_chats', this.hiddenChats || []); } catch (e) {}
    },

    loadHiddenChats: function () {
      if (!this.$qqDbase || !this.dbInitialized) return;
      try {
        var saved = readStored(this.$qqDbase, 'ob_hidden_chats');
        this.hiddenChats = Array.isArray(saved) ? saved.filter(function (item) { return typeof item === 'string'; }) : [];
      } catch (e) { this.hiddenChats = []; }
    },

    // 拍一拍：群聊 group_poke、私聊 friend_poke
    pokeCurrentChat: function () {
      if (!this.currentChat) return;
      var isGroup = this.currentChat.type === 'group';
      var params = isGroup
        ? { group_id: String(this.currentChat.id) }
        : { user_id: String(this.currentChat.id) };
      this.memberOp(isGroup ? 'group_poke' : 'friend_poke', params, '已拍一拍');
    },

    // 群签到：set_group_sign 读取/执行同一入口，群里每天一次
    signCurrentGroup: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') { this.toastWithLocal('只有群聊可以签到'); return; }
      var self = this;
      this.groupSignText = '正在签到…';
      this.memberOp('set_group_sign', { group_id: String(this.currentChat.id) }, '签到成功', function (packet) {
        self.groupSignText = isOneBotSuccess(packet) ? '今日已签到' : ('签到失败：' + self.describeOneBotFailure(packet, '可能不支持'));
        if (isOneBotSuccess(packet) && self.toast) self.toast('签到成功');
      });
    },

    // 群公告：_get_group_notice（只读展示；发送/删除需要管理员权限，本批不做）
    loadGroupNotice: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return;
      var self = this;
      this.groupNoticeText = '正在读取群公告…';
      var done = this.toolDeadline('groupNoticeText', '正在读取群公告…', '群公告接口无响应（本环境 NapCat 未返回，实测 20 秒超时）');
      this.memberOp('_get_group_notice', { group_id: String(this.currentChat.id) }, '', function (packet) {
        done();
        var list = (packet && packet.data) || [];
        if (!isOneBotSuccess(packet) || !Array.isArray(list) || !list.length) {
          self.groupNoticeText = isOneBotSuccess(packet) ? '暂无群公告' : self.describeOneBotFailure(packet, '群公告读取失败');
          return;
        }
        var newest = list[list.length - 1] || {};
        var text = String(newest.notice || newest.message || '').replace(/\s+/g, ' ').trim();
        self.groupNoticeText = text ? `（${list.length} 条）` + text.slice(0, 200) : '暂无群公告';
      });
    },

    // 群精华：get_essence_msg_list（只读展示）
    loadGroupEssence: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return;
      var self = this;
      this.groupEssenceText = '正在读取群精华…';
      var done = this.toolDeadline('groupEssenceText', '正在读取群精华…', '群精华接口无响应（本环境 NapCat 未返回）');
      this.memberOp('get_essence_msg_list', { group_id: String(this.currentChat.id) }, '', function (packet) {
        done();
        var list = (packet && packet.data) || [];
        if (!isOneBotSuccess(packet) || !Array.isArray(list)) { self.groupEssenceText = self.describeOneBotFailure(packet, '群精华读取失败'); return; }
        if (!list.length) { self.groupEssenceText = '暂无群精华'; return; }
        var first = list[0] || {};
        var raw = first.content || first.message || '';
        var text = typeof raw === 'string' ? raw : '';
        self.groupEssenceText = `（${list.length} 条）` + (text ? text.replace(/\s+/g, ' ').slice(0, 120) : '（含媒体消息）');
      });
    },

    toastWithLocal: function (message) {
      if (this.toast) this.toast(message);
    },

    // NapCat 的失败原因直接抛给用户往往是黑话。生产实测里最典型的一条是
    // 「packetBackend不可用」——它意味着这台服务器上 NapCat 的数据包后端没工作，
    // 群签到/群公告/群精华/群相册/发说说/拉聊天记录这一整类接口都会一起失败。
    // 这里翻成人话（说明是哪一层的问题 + 还能怎么办），结构化原因原样附在后面。
    describeOneBotFailure: function (packet, fallback) {
      var raw = String((packet && (packet.wording || packet.message)) || '').trim();
      if (!raw) return String(fallback || '操作失败');
      if (raw.indexOf('packetBackend') >= 0) {
        return '服务器上的 QQ 数据包后端不可用（NapCat 侧问题，不是笔上 QQ 的 bug），这一整类功能暂时都用不了。原始原因：' + raw;
      }
      if (/timeout|超时/i.test(raw)) {
        return '服务器上的 QQ 没有响应（多半是不支持这个接口）。原始原因：' + raw;
      }
      return raw;
    },
    // ===== 一次性回迁：建立「裸键优先 + acct_<qq>_ 回退」的存储句柄 =====
    // 一台设备 = 一个 QQ：账号命名空间整个删除，消息/游标/已读/归档/隐藏会话
    // 全部回到裸键。为了让笔上已经存在的 acct_<qq>_ 历史键还能被读到（不丢数据），
    // 这里把 $qqDbase 包成回退句柄（见 readStoreWithLegacy / createLegacyFallbackStore）。
    //
    // 当前 QQ 只能从 ob_account_session.qqUin 取 —— 账号表（ob_accounts）已经删除。
    // 取不到（还没登录 / 会话没 hydrate）就跳过：不假装迁移过，也不包句柄，
    // 此时读写退化为普通裸键读写。
    migrateAccountScopedStoreBack: function () {
      var current = this.$qqDbase;
      // 幂等：已经是回退句柄就不再套一层。页面重挂载时会把 $qqDbase 换成新的
      // Falcon 句柄，那时必须重跑本函数，所以这里不能只依赖 data 里的状态。
      if (current && current.__bixiaLegacyFallback) return true;
      if (!current || typeof current.read !== 'function' || typeof current.write !== 'function') return false;
      var session = readStored(current, ACCOUNT_SESSION_KEY) || {};
      var qqUin = String(session.qqUin || '').trim();
      if (!qqUin) {
        this._storeDiag('legacy_migrate_skip', { reason: 'no_session_qq' });
        return false;
      }
      var self = this;
      this._legacyAccountQq = qqUin;
      this.$qqDbase = createLegacyFallbackStore(current, qqUin, function (key) {
        // 真的发生了一次「acct_ 键复制回裸键」：记诊断，便于真机核对搬回了什么。
        self._legacyMigrated = (Number(self._legacyMigrated) || 0) + 1;
        self._storeDiag('legacy_migrate', {
          key: String(key),
          kind: legacyStoreKeyKind(key),
          qqUin: qqUin,
          count: self._legacyMigrated,
        });
      });
      this._storeDiag('legacy_migrate_ready', { qqUin: qqUin });
      // Falcon 存储的同步 read 只能看到 hydrate 过的键：核心的非消息键必须现在就
      // 连带 acct_ 历史键一起预热，否则回退读永远 miss（回迁静默失效）。
      // 消息/归档键由 hydrateAllChatMessages / hydrateChatMessages 负责预热，
      // 它们内部已改成同时预热 acct_ 变体。
      if (this._hydrateStore) {
        this._legacyHydratePromise = this.hydrateStoredKeys([
          'ob_msg_cursor', 'ob_chat_list', 'ob_hidden_chats', 'ob_add_requests',
          'ob_relay_push_rule', 'ob_background_mode',
        ]);
      }
      return true;
    },

    // ===== 阶段 5 D6：内存占用缓解 =====
    // 说明：QQ 内存持续上涨的根因在 QQNT/NapCat 上游（本仓库改不了），
    // 这里只做「离开会话就释放本页自己攒的缓存」，把增幅压下来。
    releaseChatResources: function () {
      this.pendingImages = [];
      this.imgRetry = {};
      this.imgFailed = {};
      // 清掉"下载中"标记：旧实现离开会话时不清，重进同一个会话时 imgLoading[key] 还是 true，
      // 渲染会以为"正在下载"而永远不再触发下载，图片就一直是灰框。
      this.imgLoading = {};
      this.textExpanded = {};
      this.forwardPreviewItems = [];
      // 停掉本会话的图片下载队列/轮询/句柄：切会话后不该继续在后台下旧会话的图。
      this._imgDlQueue = [];
      this._imgDlQueued = {};
      if (this._imgDlPumpTimer) { clearTimeout(this._imgDlPumpTimer); this._imgDlPumpTimer = null; }
      this._imgFetchActive = 0;
      this._qqSchedRemovePrefix('imgDl_');
      // 降采样（imgDown_*）是全局缓存维护、不属于某个会话：这里不能摘，
      // 否则清扫正在等的那次降采样永远收不到回调（_mediaSweepRunning 卡死）。
      this._qqSchedRemove('thumbPoll');
      this._thumbQueue = [];
      this._thumbScheduled = {};
      this._thumbBusy = {};
      this._thumbPumping = false;
      var handles = this._imgDlHandles || {};
      for (var h in handles) {
        if (handles[h]) { try { handles[h].destroy(); } catch (e) {} }
        handles[h] = null;
      }
      this._imgDlHandles = {};
      var timers = this._imgRetryTimers || {};
      for (var key in timers) { if (timers[key]) { clearTimeout(timers[key]); timers[key] = null; } }
      this._imgRetryTimers = {};
    },

    // 内存里的会话消息只留最近 keep 个：其余从宿主库里按需重读（归档已经保证不丢数据）。
    trimMessageStoreCache: function (keep) {
      if (!this.messageStore) return 0;
      var limit = Math.max(2, Number(keep) || 6);
      var keys = Object.keys(this.messageStore);
      if (keys.length <= limit) return 0;
      var self = this;
      var currentKey = this.currentChat ? String(this.currentChat.type) + '_' + String(this.currentChat.id) : '';
      // 保留当前会话 + 最近活跃的几个（chatList 已按 lastTime 排序）
      var keepKeys = {};
      if (currentKey) keepKeys[currentKey] = true;
      for (var i = 0; i < this.chatList.length && Object.keys(keepKeys).length < limit; i++) {
        var chat = this.chatList[i] || {};
        keepKeys[String(chat.type) + '_' + String(chat.id)] = true;
      }
      var dropped = 0;
      for (var k = 0; k < keys.length; k++) {
        if (keepKeys[keys[k]]) continue;
        delete self.messageStore[keys[k]];
        dropped += 1;
      }
      if (dropped) this._storeDiag('mem_trim', { dropped: dropped, kept: Object.keys(this.messageStore).length });
      return dropped;
    },

    _shellExecText: function (cmd) {
      if (!this.shell || typeof this.shell.exec !== 'function') return '';
      try {
        var r = this.shell.exec(cmd);
        if (r && typeof r === 'object') {
          if (typeof r.output === 'string') return r.output;
          if (r.data !== undefined && r.data !== null) return String(r.data);
          return '';
        }
        return r === undefined || r === null ? '' : String(r);
      } catch (e) { return ''; }
    },

    // ---- 阶段 5：QQ 空间发动态 + 群相册（worker_required，失败要如实显示）----
    // 这些接口大多标 worker_required，NapCat 侧可能**直接不返回**。
    // 生产实测（2026-09-20）：`_get_group_notice` 与 `send_qzone_msg` 20 秒无响应；
    // `can_send_record` / `get_essence_msg_list` / `get_qun_album_list` 正常返回。
    // 到点就把「正在…」改成明确结论，免得界面停在「正在读取…」让人以为卡死。
    toolDeadline: function (field, pendingText, failText, ms) {
      var self = this;
      var timer = setTimeout(function () {
        if (String(self[field] || '') === pendingText) self[field] = failText;
      }, Number(ms) || 12000);
      return function () { clearTimeout(timer); };
    },

    qzoneStatusText: function () {
      var right = Number(this.qzoneUgcRight) || 1;
      return describeUgcRight(right);
    },

    cycleQzoneUgcRight: function () {
      var order = [1, 4, 16, 64];
      var current = Number(this.qzoneUgcRight) || 1;
      var index = order.indexOf(current);
      this.qzoneUgcRight = order[(index + 1) % order.length];
      this.qzoneResultText = '查看权限：' + this.qzoneStatusText();
    },

    editQzoneContent: function () {
      var self = this;
      this.callKeyboard(this.qzoneContent || '', function (val) {
        if (val !== undefined && val !== null) self.qzoneContent = String(val);
      });
    },

    editQzoneTargets: function () {
      var self = this;
      this.callKeyboard(this.qzoneTargetUins || '', function (val) {
        if (val !== undefined && val !== null) self.qzoneTargetUins = String(val);
      });
    },

    // 发表说说：参数校验在纯模块里做，这里只负责发与回报结果。
    publishQzonePost: function () {
      var built = buildQzonePost({
        content: this.qzoneContent,
        images: this.qzoneImages,
        ugcRight: this.qzoneUgcRight,
        targetUins: String(this.qzoneTargetUins || '').split(/[\s,，]+/),
      });
      if (!built.ok) { this.qzoneResultText = built.message; this.toastWithLocal(built.message); return false; }
      var self = this;
      this.qzoneResultText = '正在发表…';
      var done = this.toolDeadline('qzoneResultText', '正在发表…', 'NapCat 侧无响应：这个环境不支持 QQ 空间发说说');
      this.memberOp(built.request.action, built.request.params, '已发表到 QQ 空间', function (packet) {
        done();
        if (isOneBotSuccess(packet)) {
          var tid = packet && packet.data && packet.data.tid ? String(packet.data.tid) : '';
          self.qzoneResultText = '发表成功' + (tid ? '（tid ' + tid + '）' : '');
          self.qzoneContent = '';
        } else {
          self.qzoneResultText = '发表失败：' + self.describeOneBotFailure(packet, '（当前环境不支持，见 Worker 能力）');
        }
      });
      return true;
    },

    // 群相册：列相册 / 看某个相册的媒体
    loadGroupAlbumList: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') { this.toastWithLocal('只有群聊有相册'); return; }
      var self = this;
      this.groupAlbumText = '正在读取群相册…';
      var done = this.toolDeadline('groupAlbumText', '正在读取群相册…', '群相册接口无响应（本环境 NapCat 未返回）');
      this.memberOp('get_qun_album_list', { group_id: String(this.currentChat.id), attach_info: '' }, '', function (packet) {
        done();
        if (!isOneBotSuccess(packet)) {
          self.groupAlbumText = self.describeOneBotFailure(packet, '群相册读取失败（当前环境可能不支持）');
          return;
        }
        self.groupAlbums = normalizeAlbumList(packet.data);
        self.groupAlbumText = albumListText(self.groupAlbums);
      });
    },

    loadGroupAlbumMedia: function () {
      if (!this.currentChat || this.currentChat.type !== 'group') return;
      var album = (this.groupAlbums || [])[0];
      if (!album) { this.groupAlbumText = '先点一下读取相册列表'; return; }
      var self = this;
      this.groupAlbumText = '正在读取「' + album.name + '」…';
      var done = this.toolDeadline('groupAlbumText', '正在读取「' + album.name + '」…', '相册内容接口无响应（本环境 NapCat 未返回）');
      this.memberOp('get_group_album_media_list', { group_id: String(this.currentChat.id), album_id: album.albumId, attach_info: '' }, '', function (packet) {
        done();
        if (!isOneBotSuccess(packet)) {
          self.groupAlbumText = self.describeOneBotFailure(packet, '相册内容读取失败（当前环境可能不支持）');
          return;
        }
        var media = normalizeAlbumMedia(packet.data);
        self.groupAlbumMedia = media;
        self.groupAlbumText = '「' + album.name + '」' + albumMediaText(media);
      });
    },

    // ---- @ / 引用 / 长句（阶段 4 C3）----
    // 群里的 @ 用「群名片 > 群昵称 > 好友昵称 > QQ 号」，之前只看好友列表，
    // 群成员（非好友）会退化成裸 QQ 号，看起来就是「@ 显示不完整」。
    groupMemberNameOf: function (groupId, userId) {
      var list = (this.groupMembers && this.groupMembers[String(groupId || '')]) || [];
      for (var i = 0; i < list.length; i++) {
        var item = list[i] || {};
        if (String(item.user_id || '') !== String(userId || '')) continue;
        return String(item.card || item.nickname || '');
      }
      return '';
    },

    atNameOf: function (part) {
      var qq = part && part.qq;
      var memberName = '';
      if (this.currentChat && this.currentChat.type === 'group') memberName = this.groupMemberNameOf(this.currentChat.id, qq);
      return atDisplayName({ name: part && part.name, qq: qq, memberName: memberName });
    },

    // 引用摘要：单行 + 截断；原文拿不到时给出说明而不是空白框。
    replyTextOf: function (full) {
      return replyPreviewText(full);
    },

    isTextExpanded: function (message, partIndex) {
      return Boolean(this.textExpanded && this.textExpanded[this._imgKey(message, partIndex)]);
    },

    isTextCollapsible: function (part) {
      return shouldCollapseText(part && part.text);
    },

    displayTextOf: function (part, message, partIndex) {
      return collapseLongText(part && part.text, { expanded: this.isTextExpanded(message, partIndex) });
    },

    textClampStyleOf: function (part, message, partIndex) {
      return textClampStyle(this.isTextCollapsible(part) && !this.isTextExpanded(message, partIndex));
    },

    toggleTextExpand: function (part, message, partIndex) {
      this._setImgState('textExpanded', this._imgKey(message, partIndex), !this.isTextExpanded(message, partIndex));
    },

    // 撤回标记：原消息仍在，气泡里额外显示这个角标。
    isMessageRecalled: function (message) {
      return Boolean(recallLabel(message));
    },

    recallChipText: function (message) {
      return recallLabel(message);
    },

    // 视频预览角标：有缩略图就显示首帧，时长以「视频 00:12」形式标出。
    videoLabelText: function (part) {
      return videoDurationLabel(part && part.durationMs);
    },

    fmtTime: function (ts) {
      if (!ts) return '';
      var d = new Date(Number(ts) * 1000);
      if (isNaN(d.getTime())) return '';
      var now = new Date();
      var todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      var dayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      var dayDiff = Math.round((todayStart - dayStart) / 86400000);
      var h = d.getHours();
      var m = d.getMinutes();
      var timeText = (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
      if (dayDiff <= 0) return timeText;
      if (dayDiff === 1) return '昨天';
      if (dayDiff === 2) return '前天';
      if (d.getFullYear() === now.getFullYear()) {
        return (d.getMonth() + 1) + '/' + d.getDate();
      }
      return d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
    },

    isImageUrl: function(u) {
      if (!u || typeof u !== 'string') return false;
      return /^https?:\/\/.+\.(png|jpe?g|gif|webp|bmp)(\?.*)?$/i.test(u);
    },

    parseMessageParts: function(message) {
      return normalizeMessageParts(message, null);
    },

    parseTextParts: function(s) {
      return normalizeMessageParts(qqString(s), null);
    },

    splitUrls: function(s) {
      var parts = [];
      var re = /https?:\/\/[^\s]+/g;
      var last = 0;
      var m;
      while ((m = re.exec(s)) !== null) {
        var idx = m.index;
        if (idx > last) parts.push({ type: 'text', text: s.slice(last, idx) });
        var url = m[0];
        if (this.isImageUrl(url)) parts.push({ type: 'image', src: url });
        else parts.push({ type: 'text', text: url });
        last = idx + url.length;
      }
      if (last < s.length) parts.push({ type: 'text', text: s.slice(last) });
      return parts;
    },

    qqSafeString: function (value) {
      return qqString(value);
    },

    qqSafeMediaUrl: function (value) {
      return qqSafeMediaUrl(value);
    },

    qqIsSafeRawPayload: function (value) {
      if (value === undefined || value === null) return false;
      try {
        return JSON.stringify(value).length <= 262144;
      } catch (e) {
        return false;
      }
    },

    normalizeMessagePart: function (part) {
      return qqSegmentToPart(part, null);
    },

    getMsgParts: function(m) {
      // 解析结果缓存在消息对象上：模板里每条消息会调用 getReplyParts/getBodyParts/
      // isOnlyImage/isMessageGroupContinuation 共 ~11 次，不缓存则每次都跑
      // CQ 正则全量重解析（50 条消息一次渲染 ~550 次），是聊天页卡顿主因。
      // rawMessage/rawPacket 创建后不再变化（撤回只加 recalled/isRecalled 标记，不动 text/parts），
      // 缓存按消息对象隔离，安全。
      if (m && Array.isArray(m._renderParts)) return m._renderParts;
      // 当前 schema 的 parts 是入库时由同一解析器从 rawMessage 生成的结果，
      // 直接复用，避免打开会话后的首屏渲染对每条消息再跑一遍 CQ 解析
      if (m && Number(m.schemaVersion || 0) >= QQBOT_MESSAGE_SCHEMA_VERSION
          && Array.isArray(m.parts) && m.parts.length > 0) {
        m._renderParts = m.parts;
        return m.parts;
      }
      var result = this._parseMsgPartsUncached(m);
      if (m) { try { m._renderParts = result; } catch (e) {} }
      return result;
    },

    // 2026-09-24 卡顿修复（主人：「消息一多就卡，消息少都不卡」——卡顿随行数线性增长）：
    // 模板里每条消息会调用 getReplyParts/getBodyParts/isOnlyImage/isMessageGroupContinuation
    // 共 ~10 次，每次都要新建数组 + 全量过滤 parts。过滤结果按「消息对象 + 源数组身份」缓存，
    // 纯逻辑在 res/qq-parts.js（可在设备外单测），源数组换了会自动失效。
    getReplyParts: function (m) {
      return cachedReplyParts(m, this.getMsgParts(m));
    },

    getBodyParts: function (m) {
      return cachedBodyParts(m, this.getMsgParts(m));
    },

    _parseMsgPartsUncached: function(m) {
      try {
        var rawMsg = m ? (m.rawPacket && m.rawPacket.message !== undefined ? m.rawPacket.message : (m.rawMessage !== undefined ? m.rawMessage : m.parts)) : '';
        var parsed = normalizeMessageParts(rawMsg, m && m.rawPacket ? m.rawPacket : null);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        if (m && Array.isArray(m.parts)) {
          parsed = normalizeMessageParts(m.parts, m.rawPacket || null);
          if (parsed.length > 0) return parsed;
        }
      } catch (e) {}
      var fallback = m && m.text !== undefined && m.text !== null ? String(m.text) : '[消息解析失败]';
      if (!fallback) fallback = '[消息解析失败]';
      return [{ type: 'text', text: fallback }];
    },

    isOnlyImage: function(m) {
      var parts = this.getMsgParts(m);
      if (!parts || parts.length !== 1) return false;
      return parts[0].type === 'image';
    }
  }
};

// ============================================================================
// 2. 后台引擎 Mixin (给 desktop.vue 使用)
// ★★★ 后台引擎 Mixin ★★★
// ============================================================================
export const qqBgMixin = {
  data: function () {
    return {
      qqBgEnabled: false,
      qqBgConnected: false,
      qqBgState: 'idle',
      qqBgStatusMessage: '',
      qqBgConnectTimer: null,
      qqBgReconnectTimer: null,
      qqBgRetryIndex: 0,
      qqBgGeneration: 0,
      qqBgManualStop: false,
      qqBgAttemptStartedAt: 0,
      qqBgNick: '',
      qqBgUnread: 0,
      
      _qqFgActive: false,
      _qqBgPollMs: 0,
      _qqBgIdleTicks: 0,
      // 后台引擎的补拉游标（与前台共用 ob_msg_cursor）
      _bgSyncInstanceId: '',
      _bgSyncSeq: 0,
      _bgSyncInFlight: false,
      _bgSyncPending: false,
      _bgSyncRetries: 0,
      _bgSyncPages: 1,
      _bgSyncWatchdog: null,
      _bgEchoCounter: 0
    };
  },
  beforeDestroy: function () {
    this.stopQQBackground();
    if (typeof $falcon !== 'undefined' && this._qqBgCmdHandler) {
      try { $falcon.off('qqbot_bg_command', this._qqBgCmdHandler); } catch(e) {}
      this._qqBgCmdHandler = null;
    }
  },
  methods: {
    initQQBackground: function (bridgeModule) {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_init_background_begin');
      if (!bridgeModule) return;
      var actualM = bridgeModule.default ? bridgeModule.default : bridgeModule;

      this.$qqBgDbase = (actualM.Datas && typeof actualM.Datas.read === 'function') ? actualM.Datas
                       : (actualM.Dbase && typeof actualM.Dbase.read === 'function') ? actualM.Dbase : null;
      this.$qqBgFetch = (actualM.Fetch && typeof actualM.Fetch.fetch === 'function') ? actualM.Fetch : null;

      if (!this.$qqBgDbase) return;

      // 后台引擎同样读 ob_msg_*/ob_chat_list/ob_msg_cursor：也套一层回退读，
      // 否则笔上历史 acct_<qq>_ 数据在后台看不见，后台一写回就把裸键写成空表。
      var bgSession = readStored(this.$qqBgDbase, ACCOUNT_SESSION_KEY) || {};
      var bgQqUin = String(bgSession.qqUin || '').trim();
      if (bgQqUin && !this.$qqBgDbase.__bixiaLegacyFallback) {
        this.$qqBgDbase = createLegacyFallbackStore(this.$qqBgDbase, bgQqUin);
      }

      try {
        var val = this.$qqBgDbase.read('ob_background_mode');
        this.qqBgEnabled = val === true;
      } catch(e) {}

      // ★★★ 新增：未开启后台模式时，强制重置连接状态，防止 DB 残留 ★★★
      if (!this.qqBgEnabled) {
        this.qqBgConnected = false;
      }

      // 恢复持久化桌面消息
      try {
        var saved = this.$qqBgDbase.read('ob_desktop_messages');
        if (Array.isArray(saved) && saved.length > 0) this.desktopMessages = saved;
      } catch(e) {}

      if (this.qqBgEnabled) {
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_start_background_begin');
        this.startQQBackground();
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_start_background_end');
      }

      if (typeof $falcon !== 'undefined') {
        var self = this;
        this._qqBgCmdHandler = function (e) {
          self.handleQQBgCommand(e);
        };
        $falcon.on('qqbot_bg_command', this._qqBgCmdHandler);
      }
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_init_background_finish', 'enabled=' + this.qqBgEnabled);
    },

    handleQQBgCommand: function (e) {
      var payload = e.data || e;
      if (!payload || !payload.action) return;

      if (payload.action === 'enable_bg') {
        this.qqBgEnabled = true;
        if (this.$qqBgDbase) this.$qqBgDbase.write('ob_background_mode', true);
        this.startQQBackground();
      } else if (payload.action === 'disable_bg') {
        this.qqBgEnabled = false;
        if (this.$qqBgDbase) this.$qqBgDbase.write('ob_background_mode', false);
        this.stopQQBackground();
      } else if (payload.action === 'refresh_bg' || payload.action === 'refresh') {
        if (this.qqBgWs && this.qqBgConnected) {
          try {
            this.qqBgWs.send(JSON.stringify({ action: 'get_friend_list', echo: 'e_friends' }));
            this.qqBgWs.send(JSON.stringify({ action: 'get_group_list', echo: 'e_groups' }));
          } catch(e) {}
        }
        this.syncQQBgState();
      } else if (payload.action === 'ws_send') {
        var sent = false;
        if (this.qqBgWs && this.qqBgConnected && payload.data) {
          try { this.qqBgWs.send(JSON.stringify(payload.data)); sent = true; } catch(e) {}
        }
        // 引擎不可用也要给前台一个 send_* 失败回执，不能让气泡白等 30 秒。
        var echo = String((payload.data && payload.data.echo) || '');
        if (!sent && echo.indexOf('send_') === 0 && this._qqFgActive && typeof $falcon !== 'undefined') {
          $falcon.trigger('qqbot_bg_msg', {
            type: 'send_ack',
            packet: { echo: echo, status: 'failed', retcode: -1, wording: '后台连接不可用，请重试' }
          });
        }
      } else if (payload.action === 'fg_opened') {
        this._qqFgActive = true;
        // ★改动2: 前台打开时清桌面通知
        this.clearQQDesktopMessages();
        // 立即落盘缓冲消息：前台页面即将读 DB（打开会话/会话列表），
        // 消除缓冲窗口内到达的消息对前台读取的短暂不可见
        this.flushBgMsgBuffer();
        this._resetQQBgLoopTimers();
        this._pushStateToFg();
      } else if (payload.action === 'fg_closed') {
        this._qqFgActive = false;
        this._resetQQBgLoopTimers();
      } else if (payload.action === 'ping') {
        // 入口页探测（2026-10-05）：更新装完 Falcon 存储被清、入口页又可能拿不到
        // 原生存储 —— 本地各层都可能读不到配置，但**引擎活着且连着**就是配置有效的
        // 活证据。无论前台是否激活都应答，把连接状态与直连标记一并带回。
        var pingCfg = {};
        try { pingCfg = (this.$qqBgDbase && this.$qqBgDbase.read('ob_ws_config')) || {}; } catch (e) {}
        if (typeof $falcon !== 'undefined') {
          $falcon.trigger('qqbot_bg_alive', {
            connected: this.qqBgConnected === true,
            state: String(this.qqBgState || ''),
            wsUrl: String(pingCfg.wsUrl || ''),
            direct: pingCfg.direct === true
          });
        }
      } else if (payload.action === 'connect') {
        this.qqBgEnabled = true;
        if (this.$qqBgDbase) {
          try { this.$qqBgDbase.write('ob_background_mode', true); } catch(e) {}
        }
        if (payload.data) {
          if (this.$qqBgDbase) {
            try {
              var config = this.$qqBgDbase.read('ob_ws_config') || {};
              if (payload.data.wsUrl) config.wsUrl = payload.data.wsUrl;
              if (payload.data.wsToken !== undefined) config.wsToken = payload.data.wsToken;
              this.$qqBgDbase.write('ob_ws_config', config);
            } catch(e) {}
          }
        }
        this.startQQBackground();
      } else if (payload.action === 'disconnect') {
        this.stopQQBackground();
      }
    },

    // ★改动3: 清除桌面QQ通知
    clearQQDesktopMessages: function () {
      this.qqBgUnread = 0;
      this.syncQQBgState();
      clearDesktopNotifications(this, 'qq');
    },

    _pushStateToFg: function () {
      if (!this._qqFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('qqbot_bg_state', {
        connected: this.qqBgConnected,
        state: this.qqBgState,
        statusMessage: this.qqBgStatusMessage,
        retryCount: this.qqBgRetryIndex,
        nick: this.qqBgNick,
        selfId: this.$qqBgDbase ? (this.$qqBgDbase.read('ob_ws_config') || {}).selfId || '' : ''
      });
    },

    _pushMsgToFg: function (chatType, chatId, chatName, msgObj) {
      if (!this._qqFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('qqbot_bg_msg', {
        type: 'new_message',
        chatType: chatType,
        chatId: chatId,
        chatName: chatName,
        message: msgObj
      });
    },

    _pushListToFg: function (listType, data) {
      if (!this._qqFgActive) return;
      if (typeof $falcon === 'undefined') return;

      $falcon.trigger('qqbot_bg_msg', {
        type: listType,
        data: data
      });
    },

    // relay 回执协议：连接 URL 自动补 ack=1（与 qqbotMixin 同逻辑，qqBgMixin 独立使用）
    ensureRelayAckParam: function (url) {
      var s = String(url || '');
      if (!/relay\.loliyo\.cc/i.test(s) && !/relay\.loliyc\.com/i.test(s)) return s;
      if (/[?&]ack=1([&#]|$)/i.test(s)) return s;
      return s + (s.indexOf('?') > -1 ? '&' : '?') + 'ack=1';
    },

    startQQBackground: function () {
      if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_startQQBackground_enter');
      if (!this.$qqBgFetch || !this.$qqBgDbase) {
        this.qqBgState = 'network_error';
        this.qqBgStatusMessage = '后台连接组件不可用';
        return;
      }
      this.stopQQBackground(false);

      try {
        var config = this.$qqBgDbase.read('ob_ws_config');
        // token 兜底（2026-10-19）：ob_ws_config 的 Falcon 副本可能停在旧值（token 空），
        // 引擎就会裸连被 401。直连配置（ob_custom_channel，保存时五层齐写）同端点有 token
        // 就补上——直连 NapCat/中转台的鉴权全靠它。
        if (config && !String(config.wsToken || '').trim()) {
          try {
            var _dc = this.$qqBgDbase.read('ob_custom_channel');
            if (_dc && typeof _dc === 'string') { try { _dc = JSON.parse(_dc); } catch (e) { _dc = null; } }
            if (_dc && typeof _dc === 'object'
              && String(_dc.endpoint || '').trim() === String(config.wsUrl || '').trim()
              && String(_dc.token || '').trim()) {
              config.wsToken = String(_dc.token);
            }
          } catch (e) {}
        }
        if (!config || !/^wss?:\/\//i.test(String(config.wsUrl || '').trim())) {
          this.qqBgState = 'config_error';
          this.qqBgStatusMessage = '地址必须以 ws:// 或 wss:// 开头';
          this.syncQQBgState();
          this._pushStateToFg();
          return;
        }

        var url = this.ensureRelayAckParam(String(config.wsUrl).trim());
        if (config.wsToken) {
          if (!/[?&]access_token=/i.test(url)) url += (url.indexOf('?') > -1 ? '&' : '?') + 'access_token=' + encodeURIComponent(config.wsToken);
        }

        if (!this.$qqBgFetch.WebSocket) {
          this.qqBgState = 'network_error';
          this.qqBgStatusMessage = 'WebSocket 组件不可用';
          return;
        }
        this.qqBgManualStop = false;
        this.qqBgState = this.qqBgRetryIndex > 0 ? 'reconnecting' : 'connecting';
        this.qqBgStatusMessage = '';
        this.qqBgAttemptStartedAt = Date.now();
        this.recordQQBgConnection('background_connect', '', 0);
        var generation = ++this.qqBgGeneration;
        this.qqBgWs = new this.$qqBgFetch.WebSocket(url, [], { verifySSL: false });
        this.qqBgConnected = false;
        this.qqBgNick = config.selfNick || '';
        this._qqBgIdleTicks = 0;
        this._qqBgPushBound = false;
        this._resetQQBgLoopTimers();
        var self = this;
        this.qqBgConnectTimer = setTimeout(function () {
          self.qqBgConnectTimer = null;
          if (generation !== self.qqBgGeneration || self.qqBgConnected || self.qqBgManualStop) return;
          self.qqBgState = 'timeout';
          self.qqBgStatusMessage = '后台连接超过 10 秒未完成';
          self.recordQQBgConnection('background_timeout', 'timeout', self.qqBgAttemptStartedAt);
          self.stopQQBackground(false);
          self.scheduleQQBgReconnect();
        }, 10000);
        this.syncQQBgState();
        this._pushStateToFg();
        if (typeof this.logDesktopTrace === 'function') this.logDesktopTrace('qq_startQQBackground_socket_created');
      } catch(e) {
        this.qqBgState = 'network_error';
        this.qqBgStatusMessage = '后台连接创建失败';
        this.scheduleQQBgReconnect();
      }
    },

    _resetQQBgLoopTimers: function () {
      if (this.qqBgWsTimer) { clearInterval(this.qqBgWsTimer); this.qqBgWsTimer = null; }
      if (!this.qqBgWs) {
        this._qqBgPollMs = 0;
        this._qqBgIdleTicks = 0;
        this._qqBgPushBound = false;
        return;
      }

      // 原生推送下前后台不再需要区分间隔，这里整个调用退化成空操作
      if (typeof this.qqBgWs.setEventCallback === 'function') {
        if (this._qqBgPushBound) return;
        var that = this;
        this.qqBgWs.setEventCallback(function (events) { that._consumeQQBgEvents(events); });
        this._qqBgPushBound = true;
        this._qqBgPollMs = 0;
        return;
      }

      var pollMs = this._qqFgActive ? 120 : 400;
      this._qqBgPollMs = pollMs;
      var self = this;
      this.qqBgWsTimer = setInterval(function() { self.pollQQBg(); }, pollMs);
    },

    stopQQBackground: function (manual) {
      if (manual !== false) {
        this.qqBgManualStop = true;
        this.qqBgState = 'stopped';
        this.qqBgGeneration += 1;
      }
      if (this.qqBgConnectTimer) { clearTimeout(this.qqBgConnectTimer); this.qqBgConnectTimer = null; }
      if (this.qqBgReconnectTimer) { clearTimeout(this.qqBgReconnectTimer); this.qqBgReconnectTimer = null; }
      if (this.qqBgWsTimer) { clearInterval(this.qqBgWsTimer); this.qqBgWsTimer = null; }
      this._qqBgPollMs = 0;
      this._qqBgIdleTicks = 0;
      this._qqBgPushBound = false;
      if (this.qqBgWs) {
        try { this.qqBgWs.close(); } catch(e) {}
        try { this.qqBgWs.destroy(); } catch(e) {}
        this.qqBgWs = null;
      }
      this.qqBgConnected = false;
      this.syncQQBgState();
      this._pushStateToFg();
      this.flushQQBgConnectionRecords();
      this.flushBgMsgBuffer();
    },

    scheduleQQBgReconnect: function () {
      if (!this.qqBgEnabled || this.qqBgManualStop || this.qqBgState === 'auth_error' || this.qqBgReconnectTimer) return;
      var delays = [1000, 2000, 5000, 10000, 30000];
      var delay = delays[Math.min(this.qqBgRetryIndex, delays.length - 1)];
      this.qqBgRetryIndex += 1;
      this.qqBgState = 'reconnecting';
      this.recordQQBgConnection('background_reconnect', this.qqBgStatusMessage ? 'network_error' : '', 0);
      var generation = this.qqBgGeneration;
      var self = this;
      this.qqBgReconnectTimer = setTimeout(function () {
        self.qqBgReconnectTimer = null;
        if (generation !== self.qqBgGeneration || self.qqBgManualStop || !self.qqBgEnabled) return;
        self.startQQBackground();
      }, delay);
      this.syncQQBgState();
      this._pushStateToFg();
    },

    markQQBgConnected: function () {
      if (this.qqBgConnectTimer) { clearTimeout(this.qqBgConnectTimer); this.qqBgConnectTimer = null; }
      this.qqBgConnected = true;
      this.qqBgState = 'connected';
      this.qqBgStatusMessage = '';
      this.qqBgRetryIndex = 0;
      this.recordQQBgConnection('background_connected', '', this.qqBgAttemptStartedAt);
      try {
        this.qqBgWs.send(JSON.stringify({ action: 'get_login_info', echo: 'bg_login' }));
        this.qqBgWs.send(JSON.stringify({ action: 'get_friend_list', echo: 'e_friends' }));
        this.qqBgWs.send(JSON.stringify({ action: 'get_group_list', echo: 'e_groups' }));
        this.qqBgWs.send(JSON.stringify({ action: '_relay_history', params: { limit: 200 }, echo: '_relay_history' }));
        this.qqBgWs.send(JSON.stringify({ action: '_relay_push', op: 'list', echo: '_relay_push_list' }));
      } catch(e) {}
      // 断线重连：按服务端 messageLog 游标把这段掉线期间的消息补回来
      // （旧实现只发 _relay_history 拿最近 200 条，长时间掉线中间那段会缺）
      this._bgSyncRetries = 0;
      this.bgRequestMessageSync();
      this.syncQQBgState();
      this._pushStateToFg();
    },

    // ===== 后台引擎断线补拉（服务端 messageLog 游标）=====
    // 应用不在前台时靠桌面后台引擎维持连接；只用 _relay_history 取最近 200 条
    // 补不齐长时间掉线的空洞，这里按游标整页补拉。
    bgLoadSyncCursor: function () {
      this._bgSyncInstanceId = String(this._bgSyncInstanceId || '');
      if (!this._bgSyncInstanceId) {
        var db0 = this.$qqBgDbase;
        if (db0) {
          var url = '';
          try { url = String((qqReadStoredJson(db0, 'ob_ws_config') || {}).wsUrl || ''); } catch (e) {}
          var match = /\/i\/([^/]+)\/ws/i.exec(url);
          if (match) { try { this._bgSyncInstanceId = decodeURIComponent(match[1]); } catch (e) { this._bgSyncInstanceId = String(match[1]); } }
        }
      }
      var db = this.$qqBgDbase;
      if (!db || this._bgCursorLoaded) return Number(this._bgSyncSeq) || 0;
      this._bgCursorLoaded = true;
      var saved = qqReadStoredJson(db, 'ob_msg_cursor');
      if (saved && (!this._bgSyncInstanceId || String(saved.instanceId || '') === this._bgSyncInstanceId)) {
        this._bgSyncSeq = Math.max(0, Number(saved.seq) || 0);
        if (!this._bgSyncInstanceId) this._bgSyncInstanceId = String(saved.instanceId || '');
      }
      return Number(this._bgSyncSeq) || 0;
    },

    bgSaveSyncCursor: function () {
      var db = this.$qqBgDbase;
      if (!db || !this._bgSyncInstanceId) return;
      try {
        db.write('ob_msg_cursor', {
          instanceId: this._bgSyncInstanceId,
          seq: Math.max(0, Number(this._bgSyncSeq) || 0),
          updatedAt: Date.now()
        });
      } catch (e) {}
    },

    // 任何带 bixia_instance_seq 的帧都推进后台游标：重连时只补缺的那一段
    bgNoteEventSeq: function (evt) {
      var seq = Number((evt && evt.bixia_instance_seq) || 0);
      if (!seq || seq <= (Number(this._bgSyncSeq) || 0)) return;
      this._bgSyncSeq = seq;
      this.bgSaveSyncCursor();
    },

    bgRequestMessageSync: function (isFollowUp) {
      if (!this.qqBgWs || !this.qqBgConnected) return false;
      if (this._bgSyncInFlight && !isFollowUp) { this._bgSyncPending = true; return false; }
      if (!isFollowUp) this.bgLoadSyncCursor();
      this._bgSyncInFlight = true;
      this._bgSyncPages = isFollowUp ? (Number(this._bgSyncPages) || 1) + 1 : 1;
      var wantTail = !isFollowUp && !(Number(this._bgSyncSeq) > 0);
      var sent = false;
      try {
        this._bgEchoCounter = (Number(this._bgEchoCounter) || 0) + 1;
        this.qqBgWs.send(JSON.stringify({
          type: 'message_sync_request',
          request_id: 'bgsync_' + this._bgEchoCounter,
          after_seq: Math.max(0, Number(this._bgSyncSeq) || 0),
          limit: wantTail ? 100 : 200,
          tail: wantTail
        }));
        sent = true;
      } catch (e) { sent = false; }
      if (!sent) { this._bgSyncInFlight = false; return false; }
      var self = this;
      if (this._bgSyncWatchdog) clearTimeout(this._bgSyncWatchdog);
      this._bgSyncWatchdog = setTimeout(function () {
        self._bgSyncWatchdog = null;
        self._bgSyncInFlight = false;
        if ((Number(self._bgSyncRetries) || 0) < 2) {
          self._bgSyncRetries = (Number(self._bgSyncRetries) || 0) + 1;
          self.bgRequestMessageSync();
        }
      }, 15000);
      return true;
    },

    handleQQBgSyncBatch: function (data) {
      if (this._bgSyncWatchdog) { clearTimeout(this._bgSyncWatchdog); this._bgSyncWatchdog = null; }
      this._bgSyncInFlight = false;
      var events = data && Array.isArray(data.events) ? data.events : [];
      for (var i = 0; i < events.length; i++) {
        try { this.handleQQBgMessage(events[i]); } catch (e) {}
      }
      var nextSeq = Number((data && data.next_seq) || 0);
      if (nextSeq > (Number(this._bgSyncSeq) || 0)) {
        this._bgSyncSeq = nextSeq;
        this.bgSaveSyncCursor();
      }
      if (data && data.has_more) this.bgRequestMessageSync(true);
      else if (this._bgSyncPending) {
        this._bgSyncPending = false;
        var self = this;
        setTimeout(function () { self.bgRequestMessageSync(); }, 0);
      }
    },

    pollQQBg: function () {
      if (!this.qqBgWs) return;
      var events = [];
      try { events = this.qqBgWs.poll() || []; } catch (e) { return; }
      if (events.length > 0) this._qqBgIdleTicks = 0;
      else this._qqBgIdleTicks += 1;
      var shouldCheckState = events.length > 0 || !this.qqBgConnected || (this._qqBgIdleTicks % 4 === 0);
      this._consumeQQBgEvents(events, shouldCheckState);
    },

    _consumeQQBgEvents: function (events, checkState) {
      if (!this.qqBgWs) return;
      try {
        for (var i = 0; i < (events ? events.length : 0); i++) {
          this.handleQQBgEvent(events[i]);
        }
        if (checkState === false) return;
        var st = this.qqBgWs.getReadyState();
        if (st === 1 && !this.qqBgConnected) {
          this.markQQBgConnected();
        } else if (st === 3) {
          this.qqBgConnected = false;
          this.syncQQBgState();
          this._pushStateToFg();
          this.scheduleQQBgReconnect();
        }
      } catch(e) {}
    },

    handleQQBgEvent: function (evt) {
      if (!evt) return;
      if (evt.type === 'open') { if (!this.qqBgConnected) this.markQQBgConnected(); return; }
      if (evt.type === 'error') {
        this.qqBgState = 'network_error';
        this.qqBgStatusMessage = '后台 WebSocket 握手或网络错误';
        return;
      }
      if (evt.type === 'close') {
        this.qqBgConnected = false;
        if (Number(evt.code) === 1008 || Number(evt.code) === 4001 || Number(evt.code) === 4003) {
          this.qqBgState = 'auth_error';
          this.qqBgStatusMessage = '服务端拒绝令牌';
          this.qqBgManualStop = true;
          this.recordQQBgConnection('background_closed', 'auth_error', this.qqBgAttemptStartedAt);
        } else {
          this.qqBgState = 'network_error';
          this.scheduleQQBgReconnect();
        }
        this.syncQQBgState();
        this._pushStateToFg();
        return;
      }
      if (evt.type !== 'message' || !evt.data) return;
      try {
        var data = JSON.parse(evt.data);
        if (data.echo === 'bg_login' && data.data) {
          this.qqBgNick = data.data.nickname || '';
          var selfId = String(data.data.user_id || '');
          if (this.$qqBgDbase) {
            try {
              var config = this.$qqBgDbase.read('ob_ws_config') || {};
              config.selfId = selfId;
              config.selfNick = this.qqBgNick;
              this.$qqBgDbase.write('ob_ws_config', config);
            } catch(e) {}
          }
          this.syncQQBgState();
          this._pushStateToFg();
          return;
        }
        if (data.echo && String(data.echo).indexOf('send_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            $falcon.trigger('qqbot_bg_msg', {
              type: 'send_ack',
              packet: data
            });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('custom_faces_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            $falcon.trigger('qqbot_bg_msg', {
              type: 'custom_face_list',
              packet: data
            });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('forward_msgs_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            $falcon.trigger('qqbot_bg_msg', {
              type: 'forward_msg_list',
              packet: data
            });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('histpull_') === 0) {
          // 前台发起的聊天记录拉取回包，转回前台对比合并
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            $falcon.trigger('qqbot_bg_msg', {
              type: 'history_pull',
              packet: data
            });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('group_members_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            $falcon.trigger('qqbot_bg_msg', { type: 'group_members', packet: data });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('memberop_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            $falcon.trigger('qqbot_bg_msg', { type: 'member_op', packet: data });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('addreqop_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            $falcon.trigger('qqbot_bg_msg', { type: 'add_req_op', packet: data });
          }
          return;
        }
        if (data.echo && String(data.echo).indexOf('stranger_') === 0) {
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            $falcon.trigger('qqbot_bg_msg', { type: 'stranger_info', packet: data });
          }
          return;
        }
        if (data.type === 'message_sync_batch' || data.post_type === 'message_sync_batch') { this.handleQQBgSyncBatch(data); return; }
        if (data.post_type === 'message_batch') { this.handleQQBgBatch(data); return; }
        if (data.post_type === 'message') { this.handleQQBgMessage(data); return; }
        if (data.post_type === 'relay') { this.handleQQBgRelay(data); return; }
        if (data.post_type === 'notice') { this.handleQQNotice(data); return; }
        if (data.post_type === 'request') { this.handleQQBgRequest(data); return; }
        if (data.echo) { this.handleQQBgEcho(data); return; }
      } catch(e) {}
    },

    // 后台 selfId 短缓存：ob_ws_config 前台也会写（saveSettings），
    // 不能永久缓存；消息风暴时省去每条消息一次 dbase 读
    _getBgSelfId: function () {
      var now = Date.now();
      if (this._bgSelfId !== undefined && now - (this._bgSelfIdAt || 0) < 5000) return this._bgSelfId;
      var selfId = '';
      if (this.$qqBgDbase) {
        try { selfId = (this.$qqBgDbase.read('ob_ws_config') || {}).selfId || ''; } catch (e) {}
      }
      this._bgSelfId = selfId;
      this._bgSelfIdAt = now;
      return selfId;
    },

    // 群/好友名称映射缓存：ob_bg_friends / ob_bg_groups 只有本引擎的
    // echo 处理器写入，写入时失效即可。原实现每条消息都整表读取线性查找
    _bgChatNameOf: function (isGroup, chatId, fallbackName) {
      var db = this.$qqBgDbase;
      if (!db) return isGroup ? '群' + chatId : (fallbackName || chatId);
      try {
        if (isGroup) {
          if (!this._bgGroupNameMap) {
            var map = {};
            var groups = readStored(db, 'ob_bg_groups') || [];
            for (var i = 0; i < groups.length; i++) {
              if (groups[i] && groups[i].group_id !== undefined) map[String(groups[i].group_id)] = groups[i].group_name || '';
            }
            this._bgGroupNameMap = map;
          }
          return this._bgGroupNameMap[String(chatId)] || '群' + chatId;
        }
        if (!this._bgFriendNameMap) {
          var fmap = {};
          var friends = readStored(db, 'ob_bg_friends') || [];
          for (var j = 0; j < friends.length; j++) {
            if (friends[j] && friends[j].user_id !== undefined) fmap[String(friends[j].user_id)] = friends[j].remark || friends[j].nickname || '';
          }
          this._bgFriendNameMap = fmap;
        }
        return this._bgFriendNameMap[String(chatId)] || fallbackName || chatId;
      } catch (e) {
        return isGroup ? '群' + chatId : (fallbackName || chatId);
      }
    },

    // DB 尾部去重复核（flush 时用）：前台引擎可能在后台缓冲期间写过同一会话
    _bgMsgIsDupInArray: function (msgs, m) {
      var start = Math.max(0, msgs.length - 50);
      for (var k = msgs.length - 1; k >= start; k--) {
        var ex = msgs[k];
        if (!ex) continue;
        if (m.msgId !== null && m.msgId !== undefined) {
          if (ex.msgId === m.msgId) return true;
        } else if (String(ex.senderId || '') === String(m.senderId || '') && Number(ex.time || 0) === Number(m.time || 0) && String(ex.fingerprint || '') === String(m.fingerprint || '')) {
          return true;
        }
      }
      return false;
    },

    _queueBgMsgFlush: function () {
      if (this._bgMsgFlushTimer) return;
      var self = this;
      this._bgMsgFlushTimer = setTimeout(function () {
        self._bgMsgFlushTimer = null;
        self.flushBgMsgBuffer();
      }, 1500);
    },

    // 把后台缓冲的消息与会话列表聚合更新落盘。
    // 旧实现每条消息：读+写 ob_msg_*（≤500 条含 rawPacket 的整表）、
    // 读+写 ob_chat_list、读 ob_ws_config、读 ob_bg_groups/friends——
    // 消息风暴时写放大严重。现在消息到达只更新内存，攒批 1.5s 统一落盘；
    // flush 时对 DB 尾部复核去重（前台引擎可能写过），语义与旧版一致。
    flushBgMsgBuffer: function () {
      if (this._bgMsgFlushTimer) { clearTimeout(this._bgMsgFlushTimer); this._bgMsgFlushTimer = null; }
      var db = this.$qqBgDbase;
      if (!db) return;
      var buf = this._bgMsgBuf || {};
      var agg = this._bgChatAgg || {};
      try {
        for (var key in buf) {
          if (!Object.prototype.hasOwnProperty.call(buf, key)) continue;
          var entry = buf[key];
          delete buf[key];
          if (!entry || !entry.msgs.length) continue;
          // readStored：宿主可能把数组存成 JSON 字符串，直接当数组处理会写空整段历史
          var msgs = readStored(db, 'ob_msg_' + key) || [];
          if (!Array.isArray(msgs)) msgs = [];
          for (var i = 0; i < entry.msgs.length; i++) {
            var m = entry.msgs[i];
            if (this._bgMsgIsDupInArray(msgs, m)) continue;
            msgs.push(m);
          }
          // 热窗口 + 归档分页：掉出热窗口的消息进归档，不再被 slice(-500) 丢掉。
          var sep = key.indexOf('_');
          var chatType = sep > 0 ? key.slice(0, sep) : '';
          var chatId = sep > 0 ? key.slice(sep + 1) : key;
          var bgStats = qqPersistChatMessages(db, chatType, chatId, msgs);
          qqStoreDiag(db, 'write_bg', { key: key, n: msgs.length, hot: bgStats && bgStats.hot, archived: bgStats && bgStats.archived, src: 'bg' });
        }

        var hasAgg = false;
        for (var ak in agg) { if (Object.prototype.hasOwnProperty.call(agg, ak)) { hasAgg = true; break; } }
        if (hasAgg) {
          var chatList = readStored(db, 'ob_chat_list') || [];
          if (!Array.isArray(chatList)) chatList = [];
          for (var ck in agg) {
            if (!Object.prototype.hasOwnProperty.call(agg, ck)) continue;
            var a = agg[ck];
            delete agg[ck];
            var found = -1;
            for (var n = 0; n < chatList.length; n++) {
              if (String(chatList[n].id) === String(a.chatId) && chatList[n].type === a.chatType) { found = n; break; }
            }
            if (found >= 0) {
              chatList[found].lastMsg = a.lastMsg;
              chatList[found].lastTime = a.lastTime;
              chatList[found].name = a.chatName;
              chatList[found].unread = (chatList[found].unread || 0) + a.unreadDelta;
              if (found > 0) {
                var item = chatList.splice(found, 1)[0];
                chatList.unshift(item);
              }
            } else {
              chatList.unshift({
                id: a.chatId, name: a.chatName, type: a.chatType,
                lastMsg: a.lastMsg, lastTime: a.lastTime, unread: a.unreadDelta, noticeEnabled: false
              });
            }
          }
          db.write('ob_chat_list', chatList);
        }
      } catch (e) {}
    },

    // 后台引擎的回执确认：收到 message_batch 先回 msg_ack 再逐条分发
    handleQQBgBatch: function (data) {
      var batchId = data.batch_id;
      var messages = data.messages;
      if (!Array.isArray(messages)) return;
      if (this.qqBgWs && this.qqBgConnected) {
        try {
          this.qqBgWs.send(JSON.stringify({
            action: 'msg_ack',
            params: { batch_id: String(batchId), count: messages.length }
          }));
        } catch(e) {}
      }
      for (var i = 0; i < messages.length; i++) {
        try { this.handleQQBgEvent({ type: 'message', data: JSON.stringify(messages[i]) }); } catch (e) {}
      }
    },

    handleQQBgMessage: function (data) {
      // 后台也要记服务端事件序号：重连补拉只取缺的那一段
      this.bgNoteEventSeq(data);
      var isGroup = data.message_type === 'group';
      var chatType = isGroup ? 'group' : 'private';

      var selfId = this._getBgSelfId();
      var senderId = String(data.user_id || '');
      var isSelf = senderId === selfId;
      // 私聊中发送者为自己时（其他设备发的消息），会话 ID 取对端 target_id
      var chatId = String(isGroup ? data.group_id : (isSelf && data.target_id !== undefined && data.target_id !== null ? data.target_id : data.user_id));

      var senderName = '';
      if (data.sender) senderName = data.sender.card || data.sender.nickname || String(data.sender.user_id || '');

      var textPreview = this.qqExtractText(data.message);
      var parts = this.qqParseMessageParts(data.message, data);

      var chatName = this._bgChatNameOf(isGroup, chatId, senderName);

      var msgId = data.message_id;
      var time = data.time || Math.floor(Date.now() / 1000);
      var rawMsg = data.message !== undefined ? data.message : (data.raw_message || '');

      var msgObj = {
        schemaVersion: QQBOT_MESSAGE_SCHEMA_VERSION,
        msgId: msgId !== undefined ? String(msgId) : null,
        senderName: senderName,
        senderId: senderId,
        text: textPreview,
        parts: parts,
        time: time,
        isSelf: isSelf,
        senderRole: (data.sender && data.sender.role) || '',
        senderTitle: (data.sender && (data.sender.title || data.sender.special_title)) || '',
        rawMessage: rawMsg,
        rawPacket: data,
        fingerprint: oneBotMessageFingerprint(rawMsg)
      };

      if (this.$qqBgDbase) {
        try {
          var key = chatType + '_' + chatId;
          // 内存去重（近期环形记录），不再每条消息读整表复核
          var dedupId = (msgId !== undefined && msgId !== null)
            ? 'i' + String(msgId)
            : 'f' + senderId + '|' + Number(time || 0) + '|' + msgObj.fingerprint;
          if (!this._bgSeenIds) this._bgSeenIds = {};
          var seen = this._bgSeenIds[key];
          if (!seen) { seen = []; this._bgSeenIds[key] = seen; }
          var isDup = seen.indexOf(dedupId) !== -1;
          if (!isDup) {
            seen.push(dedupId);
            if (seen.length > 80) seen.shift();

            if (!this._bgMsgBuf) this._bgMsgBuf = {};
            var buf = this._bgMsgBuf[key];
            if (!buf) { buf = { chatType: chatType, chatId: chatId, msgs: [] }; this._bgMsgBuf[key] = buf; }
            if (buf.msgs.length < 200) buf.msgs.push(msgObj);
          }

          // 会话列表聚合更新（含重复消息——与旧版行为一致）
          if (!this._bgChatAgg) this._bgChatAgg = {};
          var agg = this._bgChatAgg[key];
          if (!agg) { agg = { chatType: chatType, chatId: chatId, chatName: chatName, lastMsg: '', lastTime: 0, unreadDelta: 0 }; this._bgChatAgg[key] = agg; }
          agg.lastMsg = textPreview;
          agg.lastTime = time;
          agg.chatName = chatName;
          if (!isSelf) agg.unreadDelta += 1;
          this._queueBgMsgFlush();

          if (!isSelf) this.qqBgUnread++;

          if (!isDup) {
            this._pushMsgToFg(chatType, chatId, chatName, msgObj);
          }

          if (!isSelf) {
            var noticeDesc = isGroup ? (senderName + ': ' + textPreview) : textPreview;
            this.pushDesktopNotice('💬', '#5CE0C4', chatName, noticeDesc, chatType, chatId);
          }

        } catch(e) {}
      }
    },

    // ===== notice 事件 → 会话内灰色提示条（撤回/戳一戳/进出群/禁言等） =====
    handleQQNotice: function (data) { qqDispatchNotice(this, data); },

    // ===== request 事件（好友申请/入群申请/邀请入群）：落库 + 推前台 =====
    handleQQBgRequest: function (data) {
      var rec = qqNormalizeAddRequest(data);
      if (!rec) return;
      var db = this.$qqBgDbase;
      if (db) {
        try {
          var list = db.read('ob_add_requests') || [];
          if (!Array.isArray(list)) list = [];
          for (var i = 0; i < list.length; i++) {
            if (list[i] && list[i].id === rec.id) { rec = null; break; }
          }
          if (rec) {
            list.unshift(rec);
            if (list.length > 100) list = list.slice(0, 100);
            db.write('ob_add_requests', list);
          }
        } catch (e) {}
      }
      if (rec && this._qqFgActive && typeof $falcon !== 'undefined') {
        $falcon.trigger('qqbot_bg_msg', { type: 'add_request_event', request: rec });
      }
    },

    handleQQBgRelay: function (data) {
      if (data.relay_type === 'login_info' && data.data && this.$qqBgDbase) {
        try {
          var config = this.$qqBgDbase.read('ob_ws_config') || {};
          config.selfId = String(data.data.user_id || '');
          config.selfNick = data.data.nickname || '';
          this.qqBgNick = config.selfNick;
          this.$qqBgDbase.write('ob_ws_config', config);
          this._bgSelfId = config.selfId;   // 同步刷新 selfId 缓存
          this._bgSelfIdAt = Date.now();
        } catch(e) {}
        this._pushStateToFg();
        return;
      }
      // _relay_history 主动拉取的整包回执：逐条走 handleHistoryMessage（去重+落库+刷新会话）
      if (data.relay_type === 'history' && Array.isArray(data.data)) {
        if (typeof this._histBulkBegin === 'function') this._histBulkBegin();
        try {
          for (var hi = 0; hi < data.data.length; hi++) {
            try { this.handleHistoryMessage(data.data[hi]); } catch (e) {}
          }
        } finally {
          if (typeof this._histBulkEnd === 'function') this._histBulkEnd();
        }
        this._pushStateToFg();
        return;
      }
      // relay 推送规则回执：落缓存 + 同步给前台（会话灰点渲染用）
      if (data.relay_type === 'push_rule' && data.retcode === 0 && data.data && this.$qqBgDbase) {
        try {
          var list = Array.isArray(data.data.push_list) ? data.data.push_list.map(String)
            : (typeof data.data.push_list === 'string' ? data.data.push_list.split(',').map(function (x) { return x.trim(); }).filter(Boolean) : []);
          this.$qqBgDbase.write('ob_relay_push_rule', {
            mode: String(data.data.mode || 'all'),
            list: list
          });
        } catch (e) {}
        if (this._qqFgActive && typeof $falcon !== 'undefined') {
          $falcon.trigger('qqbot_bg_msg', { type: 'push_rule', data: data.data });
        }
        return;
      }
    },

    handleQQBgEcho: function (data) {
      if (!this.$qqBgDbase || !data.data) return;
      try {
        if (data.echo === 'bg_login') {
          // handled
        } else if (data.echo === 'e_friends' && Array.isArray(data.data)) {
          this.$qqBgDbase.write('ob_bg_friends', data.data);
          this._bgFriendNameMap = null;  // 名称映射缓存失效
          this._pushListToFg('friend_list', data.data);
        } else if (data.echo === 'e_groups' && Array.isArray(data.data)) {
          this.$qqBgDbase.write('ob_bg_groups', data.data);
          this._bgGroupNameMap = null;
          this._pushListToFg('group_list', data.data);
        } else if (data.echo === '_relay_history' && Array.isArray(data.data)) {
          // 2026-10-19：中转台 _relay_history 走标准 OneBot echo 回包，
          // 后台引擎把数组落库并转给前台统一消费。
          this.$qqBgDbase.write('ob_bg_relay_history', data.data);
          if (this._qqFgActive && typeof $falcon !== 'undefined') {
            $falcon.trigger('qqbot_bg_msg', { type: 'relay_history', packet: data });
          }
          if (typeof this._histBulkBegin === 'function') this._histBulkBegin();
          try {
            for (var hi = 0; hi < data.data.length; hi++) {
              try { this.handleHistoryMessage(data.data[hi]); } catch (e) {}
            }
          } finally {
            if (typeof this._histBulkEnd === 'function') this._histBulkEnd();
          }
        }
      } catch(e) {}
    },

    syncQQBgState: function () {
      if (!this.$qqBgDbase) return;
      try {
        var newState = {
          enabled: this.qqBgEnabled,
          connected: this.qqBgConnected,
          state: this.qqBgState,
          errorCategory: this.qqBgState === 'auth_error' || this.qqBgState === 'network_error' || this.qqBgState === 'timeout' || this.qqBgState === 'config_error' ? this.qqBgState : '',
          retryCount: this.qqBgRetryIndex,
          nick: this.qqBgNick,
          unread: this.qqBgUnread
        };
        var newStateStr = JSON.stringify(newState);
        if (this._qqLastSavedStateStr === newStateStr) return;
        this._qqLastSavedStateStr = newStateStr;
        this.$qqBgDbase.write('ob_bg_state', newState);
      } catch(e) {}
    },

    recordQQBgConnection: function (stage, errorCategory, startedAt) {
      // 与前台 recordQQConnection 相同：先入内存缓冲，3s 批量落盘，
      // 避免重连风暴时每个事件都触发 dbase 整表读写。
      if (!this.$qqBgDbase) return;
      try {
        if (!Array.isArray(this._qqBgConnPending)) this._qqBgConnPending = [];
        this._qqBgConnPending.push({
          stage: String(stage || '').slice(0, 32),
          state: String(this.qqBgState || 'idle').slice(0, 20),
          error: String(errorCategory || '').slice(0, 20),
          retry: Math.max(0, Number(this.qqBgRetryIndex) || 0),
          elapsed: startedAt ? Math.max(0, Date.now() - Number(startedAt)) : 0
        });
        if (this._qqBgConnPending.length > 160) this._qqBgConnPending = this._qqBgConnPending.slice(-160);
        if (!this._qqBgConnFlushTimer) {
          var self = this;
          this._qqBgConnFlushTimer = setTimeout(function () {
            self._qqBgConnFlushTimer = null;
            self.flushQQBgConnectionRecords();
          }, 3000);
        }
      } catch(e) {}
    },

    flushQQBgConnectionRecords: function () {
      if (this._qqBgConnFlushTimer) { clearTimeout(this._qqBgConnFlushTimer); this._qqBgConnFlushTimer = null; }
      if (!this.$qqBgDbase) return;
      var pending = this._qqBgConnPending;
      if (!pending || pending.length === 0) return;
      this._qqBgConnPending = [];
      try {
        var records = this.$qqBgDbase.read('qqbot_connection');
        if (!Array.isArray(records)) records = [];
        this.$qqBgDbase.write('qqbot_connection', records.concat(pending).slice(-80));
      } catch(e) {
        // 落盘失败时把记录放回缓冲，等下次定时器或引擎停止时重试
        this._qqBgConnPending = pending.concat(this._qqBgConnPending || []);
      }
    },

    getQQAvatarUrl: function (type, id) {
      if (type === 'group') return 'https://p.qlogo.cn/gh/' + id + '/' + id + '/140/';
      return 'https://q1.qlogo.cn/g?b=qq&nk=' + id + '&s=140';
    },

    pushDesktopNotice: function (icon, color, title, desc, chatType, chatId) {
      // ★★★ 新增：前台QQ页面打开时，不往桌面推送通知 ★★★
      if (this._qqFgActive) return;
      if (!shouldPushQQBotNotice(this.$qqBgDbase, chatType, chatId)) return;

      pushDesktopNotification(this, {
        icon: icon,
        color: color,
        title: title,
        desc: desc,
        route: 'qq',
        avatarUrl: this.getQQAvatarUrl(chatType, chatId),
        _mergeKey: chatType && chatId ? chatType + '_' + chatId : ''
      });
    },


    qqExtractText: function (message) {
      return getOneBotTextPreview(message, null);
    },

    qqParseMessageParts: function (message, packet) {
      return normalizeMessageParts(message, packet || null);
    }
  }
};
