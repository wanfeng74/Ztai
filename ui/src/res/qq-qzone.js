// QQ 空间与群相册的纯逻辑（阶段 5 / 清单里的「QQ 空间」）。
//
// 能力事实（对照 reference-NapCatQQ 的 action 定义，2026-09-20 复核）：
//   - send_qzone_msg：{ content, images?[], ugc_right?, target_uins?[] } → { tid }
//     ugc_right 只允许 1/4/16/64/128；16 与 128 必须给 target_uins。
//   - get_qun_album_list：{ group_id, attach_info? } → { album_list[], attach_info, has_more }
//   - get_group_album_media_list：{ group_id, album_id, attach_info? }
//   - 浏览空间动态流没有对应 action → 不做。
//
// 这些 action 在 manifest 里标为 worker_required：Worker/NapCat 不支持时会被拒绝，
// 上层必须把结构化错误如实显示，不能假装成功。

export const UGC_RIGHTS = Object.freeze([1, 4, 16, 64, 128]);

export const UGC_RIGHT_TEXTS = Object.freeze({
  1: '所有人可见',
  4: '好友可见',
  16: '部分好友可见',
  64: '仅自己可见',
  128: '部分好友不可见',
});

export function describeUgcRight(value) {
  const right = Number(value);
  return UGC_RIGHT_TEXTS[right] || UGC_RIGHT_TEXTS[1];
}

export function normalizeUgcRight(value) {
  if (value === undefined || value === null || value === '') return 1;
  const right = Number(value);
  return UGC_RIGHTS.indexOf(right) >= 0 ? right : null;
}

// 图片只接受 action 文档里写明的三种来源，避免把随便什么字符串发给 NapCat。
export function isSupportedImageRef(value) {
  const text = String(value == null ? '' : value).trim();
  return /^(https?:\/\/|file:\/\/|base64:\/\/)/i.test(text);
}

// 构造发说说的请求；校验失败时返回结构化原因（不抛异常，便于 UI 直接显示）。
export function buildQzonePost({ content = '', images = [], ugcRight = 1, targetUins = [] } = {}) {
  const text = String(content == null ? '' : content).trim();
  if (!text) return { ok: false, code: 'QZONE_CONTENT_REQUIRED', message: '说点什么再发表吧' };
  const right = normalizeUgcRight(ugcRight);
  if (right === null) return { ok: false, code: 'QZONE_UGC_RIGHT_INVALID', message: `查看权限只能是 ${UGC_RIGHTS.join('/')}` };
  const list = (Array.isArray(images) ? images : []).map((item) => String(item == null ? '' : item).trim()).filter(Boolean);
  const invalid = list.filter((item) => !isSupportedImageRef(item));
  if (invalid.length) return { ok: false, code: 'QZONE_IMAGE_UNSUPPORTED', message: '图片只支持http(s)、file:// 或 base64:// 来源' };
  const uins = (Array.isArray(targetUins) ? targetUins : []).map((item) => String(item == null ? '' : item).trim()).filter((item) => /^\d{5,12}$/.test(item));
  if ((right === 16 || right === 128) && !uins.length) {
    return { ok: false, code: 'QZONE_TARGET_REQUIRED', message: '该权限需要指定好友 QQ 号' };
  }
  const params = { content: text.slice(0, 1000), ugc_right: right };
  if (list.length) params.images = list.slice(0, 9);
  if (uins.length && (right === 16 || right === 128)) params.target_uins = uins;
  return { ok: true, request: { action: 'send_qzone_msg', params } };
}

// 群相册列表归一化：字段名按 reference 的示例（album_id/album_name/cover_url/create_time）。
export function normalizeAlbumList(data) {
  const list = (data && Array.isArray(data.album_list)) ? data.album_list : (Array.isArray(data) ? data : []);
  return list.map((item) => {
    const raw = item && typeof item === 'object' ? item : {};
    return {
      albumId: String(raw.album_id || raw.albumId || raw.id || ''),
      name: String(raw.album_name || raw.albumName || raw.name || '未命名相册'),
      coverUrl: String(raw.cover_url || raw.coverUrl || raw.cover || ''),
      createTime: Number(raw.create_time || raw.createTime || 0) || 0,
    };
  }).filter((item) => item.albumId);
}

export function normalizeAlbumMedia(data) {
  const list = (data && Array.isArray(data.media_list)) ? data.media_list : (Array.isArray(data) ? data : []);
  return list.map((item) => {
    const raw = item && typeof item === 'object' ? item : {};
    return {
      mediaId: String(raw.media_id || raw.mediaId || raw.id || ''),
      url: String(raw.url || raw.origin_url || raw.originUrl || raw.thumb_url || ''),
    };
  }).filter((item) => item.mediaId || item.url);
}

export function albumListText(albums) {
  const list = Array.isArray(albums) ? albums : [];
  if (!list.length) return '暂无群相册';
  return list.slice(0, 3).map((item) => item.name).join('、') + (list.length > 3 ? ` 等 ${list.length} 个` : `（共 ${list.length} 个）`);
}

export function albumMediaText(media) {
  const list = Array.isArray(media) ? media : [];
  if (!list.length) return '这个相册还没有内容';
  return `共 ${list.length} 项（含图片/视频）`;
}
