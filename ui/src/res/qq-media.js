// 图片容错：QQ 的图片 URL 带时效（rkey/key），过期后会「概率性」加载不出来。
// 这里放纯逻辑：重试次数/退避、缓存穿透用的 token、失败占位文案。
// 页面只负责把状态画出来，判断都在这里，便于设备外自动化验证。

export const IMAGE_MAX_RETRIES = 2;

// 每个 part 的稳定键：消息 ID + 部件下标（同一条消息里可能有多张图）。
export function imageStateKey(messageId, partIndex) {
  return String(messageId || '') + '#' + String(partIndex);
}

// 指数退避，最长 4 秒；attempt 从 0 开始。
export function imageRetryDelay(attempt) {
  const step = Math.max(0, Math.floor(Number(attempt) || 0));
  return Math.min(4000, 600 * Math.pow(2, step));
}

export function shouldRetryImage(attempt) {
  return (Number(attempt) || 0) < IMAGE_MAX_RETRIES;
}

// 重试时给 URL 加一个变化量，绕过宿主对失败 URL 的缓存；原 URL 不动。
export function withRetryToken(url, attempt) {
  const text = String(url || '');
  const step = Number(attempt) || 0;
  if (!text || step <= 0) return text;
  const token = 'bixia_r' + step;
  return text.indexOf('#') >= 0 ? `${text}${token}` : `${text}#${token}`;
}

// QQ 图床/带时效参数的 URL：加载失败时值得重试（URL 过期要靠 get_msg/get_file 重新取）。
export function isLikelyExpiredImageUrl(url) {
  const text = String(url || '');
  if (!text) return false;
  if (/[?&#](rkey|key|is_origin|term)=\d+/i.test(text)) return true;
  return /(multimedia\.nt\.qq\.com|gchat\.qpic\.cn|qpic\.cn|qlogo\.cn|\.qq\.com\/)/i.test(text);
}

export function imagePlaceholderText(failed) {
  return failed ? '图片加载失败，点击重试' : '图片加载中…';
}

// 2026-09-20 真机修复：这台设备上宿主 <image> 直接加载 QQ 的 rkey 直链画不出来
// （同一条 URL 用 curl 能下到 200 + 合法 JPEG，但 <image> 既不触发 load 也不触发 error，
// 只留一个灰底）。所以改成先用宿主下载 API 落盘，再以 file:// 渲染本地文件。
export const MEDIA_CACHE_DIR = '/userdisk/loli/qqbot-media';

// 2026-09-24 真机修复（主人实测：图片位置只有一个点不动的黑框）：
//   rkey 过期后 QQ CDN 返回 **HTTP 400 + 70 字节 JSON**，不是图片：
//     {"retcode":-5503007,"retmsg":"download url has expired","retryflag":0}
//   宿主 Fetch.downloadFile 只认「传输结束」，400 也报 done，于是这段 JSON 被当图片落盘
//   并记成缓存成功；<image> 拿去解码当然画不出来，而成功分支又让 imgFailed 永远为 false，
//   连「图片加载失败，点击重试」都不显示 —— 用户只看到一个点不动的空框。
//   真机取证：/userdisk/loli/qqbot-media 共 282 个文件，91 个恰好 70 字节（就是上面那段
//   JSON）、26 个 0 字节、2 个 120 字节（{"ok... ），其余才是真图
//   （如 m_1162609030_0.jpg = 525782 字节，文件头 ff d8 ff e0 ... JFIF）。
// 所以落盘之后必须验货：像图才算成功。
export const MEDIA_MIN_USABLE_BYTES = 128;

// 常见图片魔数（十六进制前缀，小写比较）。webp 是 RIFF 容器，按前缀认。
const IMAGE_HEAD_PREFIXES = ['ffd8ff', '89504e47', '474946', '52494646', '424d'];

// 文件头探针输出归一化：od/tr 的输出可能带空格换行，大小写也不保证。
export function normalizeMediaHeadHex(head) {
  return String(head == null ? '' : head).toLowerCase().replace(/[^0-9a-f]/g, '');
}

// 头部像不像图片。拿不到头部（空串）时返回 true：这种时候只按大小兜底，不误杀好图。
export function looksLikeImageHead(head) {
  const hex = normalizeMediaHeadHex(head);
  if (!hex) return true;
  for (let i = 0; i < IMAGE_HEAD_PREFIXES.length; i++) {
    const prefix = IMAGE_HEAD_PREFIXES[i];
    if (hex.length >= prefix.length && hex.slice(0, prefix.length) === prefix) return true;
  }
  return false;
}

// 落盘产物能不能当图片用：先卡大小（挡掉 70/0/120 字节的错误报文与空文件），
// 再卡魔数（挡掉 HTTP 错误页、JSON 等「够大但不是图」的内容）。
export function mediaFileLooksUsable(size, head) {
  const bytes = Number(size);
  if (!isFinite(bytes) || bytes < MEDIA_MIN_USABLE_BYTES) return false;
  return looksLikeImageHead(head);
}

// 大图降采样（2026-09-24「图片页面哪怕只有一张图也卡」）真机取证：
//   QQ 发来的是原图 —— 缓存里抽到 3072×4096（12.6MP，未压缩位图约 48MB）的 JPEG，
//   而笔屏只有 936×280、可用内存 229MB。直接渲染原图必然卡，与消息条数无关。
//   设备自带 ffmpeg 4.4.1，实测把 12.6MP 降到 936 宽只要 852ms、产物 222KB。
// 策略：落盘产物够大时生成一张「不超过屏宽」的显示副本用于渲染；
//      原图改名成 <名>.orig.<ext> 留着 —— 保存到相册时优先用原图。
export const MEDIA_DOWNSCALE_MIN_BYTES = 262144;

// m_1_0.jpg → m_1_0.orig.jpg（没有扩展名时直接追加 .orig）
export function mediaOriginalSiblingPath(displayPath) {
  const text = String(displayPath == null ? '' : displayPath);
  if (!text) return '';
  const slash = text.lastIndexOf('/');
  const dot = text.lastIndexOf('.');
  if (dot <= slash) return text + '.orig';
  return text.slice(0, dot) + '.orig' + text.slice(dot);
}

// ffmpeg -vf 参数：只缩不放（min(屏宽, 原宽)），高度按比例、偶数对齐
export function mediaDownscaleFilter(maxWidth) {
  const width = Math.floor(Number(maxWidth) || 0);
  return 'scale=min(' + (width > 0 ? width : 936) + '\\,iw):-2';
}

// 单次会话最多批量转换多少张（存量清扫有上限，别把笔占满）。
// 真机实测：一张 12.6MP 图 852ms、间隔 1.5s → 约 36% 占空比，一次会话扫完 100+ 张可接受。
export const MEDIA_DOWNSCALE_SWEEP_MAX = 120;

// 控制面 /api/v1/media/instance-file 只允许读这个前缀下的文件（server/src/http-server.mjs
// 的 INSTANCE_FILE_PREFIX；别的路径一律 400 INSTANCE_FILE_PATH_FORBIDDEN）。
// 2026-09-25：NapCat 有时回的是 /root/.config/QQ/... 之类（同一份 QQ 数据目录），
// 直接拼地址会被服务端拒掉、图还是看不了 —— 这里统一映射到允许的前缀。
export const INSTANCE_FILE_PREFIX = '/app/.config/QQ/';

// 把 NapCat 给的路径映射成服务端允许的形式；映射不出来返回空串（宁可不换地址，
// 也不要拼一个必然 400 的链接）。
export function toInstanceFilePath(path) {
  const raw = String(path == null ? '' : path).trim();
  if (!raw) return '';
  if (raw.indexOf(INSTANCE_FILE_PREFIX) === 0) return raw;
  const marker = '.config/QQ/';
  const at = raw.indexOf(marker);
  if (at >= 0) return INSTANCE_FILE_PREFIX + raw.slice(at + marker.length);
  return '';
}

// NapCat 容器内的媒体路径：设备直接访问不到，必须经控制面转发。
export function isContainerMediaPath(path) {
  const text = String(path == null ? '' : path).trim();
  if (!text) return false;
  return text.indexOf('/app/') === 0 || text.indexOf('/root/') === 0
    || text.indexOf('/home/') === 0 || text.indexOf('/opt/') === 0;
}

// 容器内路径 → 设备可访问的 https（控制面转发，带设备凭据，支持 Range）。
// 图片与视频共用这一份实现（2026-09-24 抽出，避免两处各写一遍 URL 拼接）。
export function mediaInstanceFileUrl(baseUrl, instanceId, deviceToken, containerPath) {
  const base = String(baseUrl || '').replace(/\/+$/, '');
  const id = String(instanceId || '');
  const token = String(deviceToken || '');
  const path = toInstanceFilePath(containerPath);
  if (!base || !id || !path) return '';
  return base + '/api/v1/media/instance-file'
    + '?instanceId=' + encodeURIComponent(id)
    + '&path=' + encodeURIComponent(path)
    + (token ? '&access_token=' + encodeURIComponent(token) : '');
}

// 取一个能交给 NapCat get_image 的 file 标识（2026-09-24）：
//   ① 新消息的段里直接带 file/file_id → 直接用；
//   ② 老消息只存了直链，但 QQ 的地址本身就带 `fileid=`（例如
//      https://multimedia.nt.qq.com.cn/download?appid=1407&fileid=EhT...）→ 从这里取；
//   ③ 都不行就退回 URL 里的文件名。
// 没有它就没法向 NapCat 换新地址（老消息因此一直"重试也修不好"）。
export function pickMediaFileId(part) {
  const p = part && typeof part === 'object' ? part : {};
  const direct = String(p.file || p.fileId || p.file_id || '').trim();
  if (direct) return direct;
  const src = String(p.src || '').trim();
  if (!src) return '';
  const m = /[?&](?:fileid|file_id|file)=(.*?)(?:&|#|$)/i.exec(src);
  if (m && m[1]) {
    try { return decodeURIComponent(m[1]).trim(); } catch (_) { return String(m[1]).trim(); }
  }
  const base = src.split(/[?#]/)[0].split('/').pop() || '';
  return /\./.test(base) ? base : '';
}

// 从 get_image / get_record / get_file 的回包里挑出一个可用地址。
// 2026-09-25（主人：「图片/视频不稳定」）关键顺序：**优先容器内路径**。
// NapCat 的回包常常同时给 file(容器路径) 和 url —— 而那个 url 往往是 NapCat 自己
// 缓存的**同样会过期**的 CDN 直链；只有容器路径经控制面转发才永不失效。
// 以前优先取 url，导致"换了新地址还是 70 字节过期报文"，白换一场。
export function pickNapcatMediaSource(response) {
  const d = (response && response.data) || {};
  const file = String(d.file || d.path || '').trim();
  if (isContainerMediaPath(file)) return { kind: 'path', value: file };
  const url = String(d.url || '').trim();
  if (/^https?:\/\//i.test(url)) return { kind: 'url', value: url };
  if (/^https?:\/\//i.test(file)) return { kind: 'url', value: file };
  return { kind: '', value: '' };
}

// 气泡缩略图宽度。气泡显示框是 160×160（表情 108×108），320 宽已经足够清晰（本机整屏才 936），
// 解码后约 0.16MP ≈ 0.55MB —— 比 936 宽的显示副本（936×1248 ≈ 1.2MP ≈ 4.6MB）小一个数量级。
// 2026-09-24 主人要求「让图片加载后不再占用资源」，这是最关键的一步。
export const MEDIA_THUMB_WIDTH = 320;

// m_1_0.jpg → m_1_0.thumb.jpg（没有扩展名时直接追加 .thumb）
export function mediaThumbPath(displayPath) {
  const text = String(displayPath == null ? '' : displayPath);
  if (!text) return '';
  const slash = text.lastIndexOf('/');
  const dot = text.lastIndexOf('.');
  if (dot <= slash) return text + '.thumb';
  return text.slice(0, dot) + '.thumb' + text.slice(dot);
}

// 降采样期间的临时产物：m_1_0.jpg → m_1_0.down.jpg
// 必须让**显示路径全程保持是一张有效图片**：真机踩过 —— 先把原图 mv 走、再让 ffmpeg 写回
// 同一个路径时，正在显示的 <image> 在那一瞬间找不到文件就变成灰白空框，而 src 没变，
// Weex 不会重新加载（主人看到"图片呢？"，退出再进聊天页才恢复）。
// 所以：cp 备份原图 → ffmpeg 写 .down.jpg → mv 原子换入。
export function mediaDownscaleTempPath(displayPath) {
  const text = String(displayPath == null ? '' : displayPath);
  if (!text) return '';
  const slash = text.lastIndexOf('/');
  const dot = text.lastIndexOf('.');
  if (dot <= slash) return text + '.down';
  return text.slice(0, dot) + '.down' + text.slice(dot);
}

// 只处理这几种图片后缀：视频（qqbot-media 里有 20MB 的 mp4）不能按图片降采样。
// 实际落盘一律是 .jpg（qqbot.js 的 mediaCacheFileName(key, src, '.jpg')）。
export const MEDIA_IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.bmp', '.webp'];

// 脏缓存扫描：列出「小到不可能是图」的 jpg（0 字节空文件 / 70 字节的 rkey 过期报文）。
// 2026-09-24 真机取证：缓存里 360 张有 106 个这种文件（约 30%）——它们是空白框的源头。
// 用 -size 粗筛后由 JS 用 mediaFileLooksUsable 精确判定，避免误删正常小图。
// 注意 find 的 -size 是**向上取整**到单位块的：70 字节 = 1 个 1k 块，所以
// `-size -1k` 只会匹配 0 字节文件（真机踩过：脏文件一个都没被清掉），必须用 -2k。
export function mediaJunkScanCommand(dir) {
  const base = String(dir == null ? '' : dir).replace(/\/+$/, '');
  return "find '" + base + "' -maxdepth 1 -type f -name '*.jpg' -size -2k"
    + " ! -name '*.orig.jpg' ! -name '*.down.jpg' ! -name '*.thumb.jpg' -print 2>/dev/null";
}

// 扫描命令：列出「够大、且不是 .orig 原图 / .down 临时产物」的 jpg。
// 2026-09-24：被动降采样只在图片被渲染时才发生，存量里几十张 MB 级大图永远轮不到 ——
// 主人仍会一张张撞上"第一次打开就卡"。这个扫描让后台可以主动把它们挨个换掉。
//
// 真机教训：第一版用 `for f in "$D"/*; do case ... in *.jpg|*.png) ...` 这种一行多语法，
// 单独 sh 跑没问题，但经宿主 shell.exec 传入时语法被噎住（`unexpected "("`），
// 结果静默返回空 → 清扫一次都没跑，且没有任何诊断。这里改成 find，只用最朴素的谓词。
export function mediaDownscaleScanCommand(dir, minBytes) {
  const base = String(dir == null ? '' : dir).replace(/\/+$/, '');
  const kib = Math.max(1, Math.ceil((Number(minBytes) || MEDIA_DOWNSCALE_MIN_BYTES) / 1024));
  return "find '" + base + "' -maxdepth 1 -type f -name '*.jpg' -size +" + kib
    + "k ! -name '*.orig.jpg' ! -name '*.down.jpg' ! -name '*.thumb.jpg' -print 2>/dev/null";
}

// 解析扫描输出：绝对路径、不含空格、不是 .orig 原图的都算候选（按出现顺序，去重）
export function parseMediaDownscaleCandidates(raw) {
  const text = (raw && typeof raw === 'object' && typeof raw.output === 'string')
    ? raw.output : (typeof raw === 'string' ? raw : '');
  const lines = String(text).replace(/\r/g, '').split('\n');
  const out = [];
  const seen = {};
  for (let i = 0; i < lines.length && out.length < 50; i += 1) {
    const line = lines[i].trim();
    if (line.charAt(0) !== '/') continue;
    if (line.indexOf(' ') >= 0) continue;
    if (/\.orig\./.test(line)) continue;
    if (seen[line]) continue;
    seen[line] = 1;
    out.push(line);
  }
  return out;
}

// 只要第一个候选（旧调用点用）
export function parseMediaDownscaleCandidate(raw) {
  const list = parseMediaDownscaleCandidates(raw);
  return list.length ? list[0] : '';
}

// 缓存文件名：消息键只保留可辨认字符，后缀按来源 URL 推断（只允许常见图片扩展名）。
export function mediaCacheFileName(stateKey, src, fallbackExt) {
  const base = String(stateKey || 'media').replace(/[^A-Za-z0-9]/g, '_');
  const text = String(src || '').split(/[?#]/)[0];
  const match = /\.([A-Za-z0-9]{2,5})$/.exec(text);
  let ext = match ? `.${match[1].toLowerCase()}` : String(fallbackExt || '.jpg');
  if (!/^\.(jpg|jpeg|png|gif|webp|bmp|mp4|amr|silk|wav|mp3)$/.test(ext)) ext = String(fallbackExt || '.jpg');
  return `m_${base}${ext}`;
}

// 视频消息里可能带首帧缩略图的字段（按优先级）。QQ 各版本字段名不统一，
// 列表集中在这里，解析处只按这个顺序取值。
export const VIDEO_THUMBNAIL_KEYS = Object.freeze(['thumbnail', 'thumb', 'thumbnailUrl', 'thumbUrl', 'cover', 'coverUrl', 'pic']);

// 预览角标：「视频」或「视频 00:12」。
export function videoDurationLabel(durationMs) {
  const ms = Number(durationMs) || 0;
  if (!(ms > 0)) return '视频';
  const total = Math.max(0, Math.floor(ms / 1000));
  const pad = (value) => (value < 10 ? '0' : '') + value;
  return '视频 ' + pad(Math.floor(total / 60)) + ':' + pad(total % 60);
}

// 视频首帧：QQ 自己会存一张 PNG，
//   .../nt_data/Video/<YYYY-MM>/Ori/<md5>.mp4
//   .../nt_data/Video/<YYYY-MM>/Thumb/<md5>_0.png
// 已用生产数据核对：某条视频段 url 以 20753d7e6f1e385a6fea59a4dc3fcff5.mp4 结尾，
// 同月 Thumb 下正好有 20753d7e6f1e385a6fea59a4dc3fcff5_0.png。
// 拿到这条路径就能直接取封面，不必下载整个视频，也不用在设备上跑 ffmpeg。
export function videoThumbPathFromOrigin(containerPath) {
  const text = String(containerPath || '');
  const match = /^(.*\/nt_data\/Video\/[^/]+)\/Ori\/([^/]+?)(?:\.[A-Za-z0-9]+)?$/.exec(text);
  if (!match) return '';
  return `${match[1]}/Thumb/${match[2]}_0.png`;
}
