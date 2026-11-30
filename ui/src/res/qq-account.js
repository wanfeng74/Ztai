// 笔上 QQ（LoliMedia 侧）连接配置与宿主桥接层。
//
// 官方部署链（控制面 / 会员 / 设备登记 / 实例通道）已整条删除，只留 NapCat 直连：
// endpoint + token 只存本地，聊天页直接 ws 到用户自己的 NapCat。
// 这里保留的是直连配置的五层读写自愈、连接缓存读取（readConnectionConfig）、
// 以及宿主桥接统一入口（loadHostModules）。

export const QQBOT_SERVER_BASE_URL = 'https://qq.tesbin.top:10002';

const LEGACY_QQBOT_SERVER_BASE_URL = 'https://qq.tesbin.top';

export const DEVICE_IDENTITY_KEY = 'ob_qqbot_device_identity';
export const ACCOUNT_SESSION_KEY = 'ob_account_session';
export const WS_CONFIG_KEY = 'ob_ws_config';
export const DEVICE_TOKEN_KEY = 'ob_device_token';


function text(value) { return String(value === undefined || value === null ? '' : value).trim(); }

export function normalizeBaseUrl(value) {
  let raw = text(value).replace(/\/+$/, '');
  if (!raw) return QQBOT_SERVER_BASE_URL;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  return raw.toLowerCase() === LEGACY_QQBOT_SERVER_BASE_URL ? QQBOT_SERVER_BASE_URL : raw;
}

// 固件在读取失败或键不存在时会返回 {error, errorMessage} 包装对象（例如
// `get storage failed!`）。这种对象不是业务数据，必须当成“没有值”，
// 否则会被后续的读改写逻辑当作旧会话合并回存储。
export function isStoreErrorEnvelope(value) {
  if (!value || typeof value !== 'object') return false;
  const code = value.error !== undefined ? value.error : value.errCode;
  if (code === undefined || code === null || code === '' || code === 0 || code === '0' || code === false) return false;
  return value.data === undefined && value.value === undefined && value.result === undefined;
}

// 宿主存储可能返回对象，也可能返回 JSON 文本（原生 Dbase 会原样吐出字符串）。
function parseStoredValue(value) {
  if (typeof value !== 'string') return value;
  const raw = value.trim();
  if (!raw) return value;
  const head = raw.charAt(0);
  if (head !== '{' && head !== '[' && head !== '"') return value;
  try { return JSON.parse(raw); } catch (_) { return value; }
}

export function readStored(dbase, key) {
  try {
    const value = dbase && typeof dbase.read === 'function' ? dbase.read(key) : null;
    const parsed = parseStoredValue(value);
    if (parsed === '[object Object]') return null;
    return isStoreErrorEnvelope(parsed) ? null : parsed;
  } catch (_) { return null; }
}

export function credentialText(value) {
  if (value && typeof value === 'object') return text(value.token || value.deviceToken || value.value || value.data);
  const result = text(value);
  return result === '[object Object]' ? '' : result;
}

export function writeStored(dbase, key, value) {
  try { return Boolean(dbase && typeof dbase.write === 'function' && dbase.write(key, value) !== false); } catch (_) { return false; }
}

// 宿主 storage 的写入是异步的。跨页交接（本页写标记 → 跳转 → 目标页 hydrate 读回）
// 必须先等落盘，否则目标页读到旧值——真机上表现为「选了官方服务又弹回选择接入方式」。
// 永远 resolve：没有 flush 能力或 flush 失败时退化为立即跳转，不能把用户卡在按钮上。
export function flushStored(dbase) {
  try {
    if (dbase && typeof dbase.flush === 'function') {
      return Promise.resolve(dbase.flush()).then(() => undefined, () => undefined);
    }
  } catch (_) {}
  return Promise.resolve();
}


export function toWebSocketOrigin(baseUrl) {
  const base = normalizeBaseUrl(baseUrl);
  return base.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
}

export function buildDeviceWsUrl(baseUrl, token, connectionId) {
  const parts = [];
  if (token) parts.push(`token=${encodeURIComponent(String(token))}`);
  if (connectionId) parts.push(`connection_id=${encodeURIComponent(String(connectionId))}`);
  return `${toWebSocketOrigin(baseUrl)}/ws/device${parts.length ? `?${parts.join('&')}` : ''}`;
}

// 单端口实例通道：/i/<instanceId>/ws。路径不是凭证，token 仍由服务端校验。
export function buildInstanceWsUrl(baseUrl, instanceId, token) {
  const id = text(instanceId);
  const origin = toWebSocketOrigin(baseUrl);
  if (!id) return buildDeviceWsUrl(baseUrl, token, '');
  return `${origin}/i/${encodeURIComponent(id)}/ws?token=${encodeURIComponent(String(token || ''))}`;
}

// Falcon QuickJS 不保证有 URL 构造器（见 device/src/res/url-runtime.js 的兼容分支），
// 这里只用正则取主机名，http/https/ws/wss 通用。
const URI_HOST = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i;

export function hostOf(value) {
  const match = text(value).match(URI_HOST);
  if (!match) return '';
  const authority = match[1].toLowerCase();
  if (authority.indexOf('@') >= 0) return '';
  if (authority.charAt(0) === '[') {
    const end = authority.indexOf(']');
    return end > 0 ? authority.slice(0, end + 1) : '';
  }
  return authority.split(':')[0];
}

export function ownServerHost() { return hostOf(QQBOT_SERVER_BASE_URL); }

export function isOwnServerUrl(value) {
  const host = hostOf(value);
  return Boolean(host) && host === ownServerHost();
}

// 直连配置键（五层读写见下方 ensureCustomDirectReadable）。
export const CUSTOM_CHANNEL_KEY = 'ob_custom_channel';


// ===== 自有接入·直连模式（2026-10-05）=====
// 自有接入不再经过控制面（不建通道、不验购买凭证）：endpoint + NapCat token 只存本地，
// 聊天页直接 ws 到用户的 NapCat。CUSTOM_CHANNEL_KEY 里存的是对象 {endpoint, token, mode:'direct'}；
// 旧版本存的是通道 id 字符串，读出来不是对象就当没有（老用户重新保存一次即可切直连）。
export function readCustomDirect(dbase, nativeStore) {
  const raw = readIdentityStored(dbase, nativeStore, CUSTOM_CHANNEL_KEY);
  if (!raw || typeof raw !== 'object') return null;
  const endpoint = text(raw.endpoint);
  if (!/^wss?:\/\//i.test(endpoint)) return null;
  return { endpoint, token: text(raw.token), mode: 'direct' };
}

// ===== 直连配置·持久文件层（2026-10-05 第二轮真机回归）=====
// 1.15.8 只补了"Falcon → 原生"的自愈，真机还是弹回配置页 —— 说明 Falcon 里也没有了
// （更新安装会清 Falcon 存储；后台引擎只是靠进程内存里的旧连接撑着，制造了"还连着"的假象）。
// 所以把配置再落一层**文件**：/userdisk/loli/ 与身份文件同目录，清存储、更新都不掉。
// 读路径最后兜底这层文件；一旦命中立刻回补存储各层（见 ensureCustomDirectReadable）。
export const DIRECT_CHANNEL_FILE = '/userdisk/loli/qqbot-direct-channel.json';

export function readDirectChannelFile(shell) {
  const raw = shellReadText(shell, `cat ${DIRECT_CHANNEL_FILE} 2>/dev/null`);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== 'object') return null;
    const endpoint = text(value.endpoint);
    if (!/^wss?:\/\//i.test(endpoint)) return null;
    return { endpoint, token: text(value.token) };
  } catch (_) { return null; }
}

// 写完立刻 cat 回来验证：写失败（无 Shell / 只读 fs）返回 false，调用方能当场提示，
// 而不是等下次进笔上QQ才发现"配置根本没存上"。
export function writeDirectChannelFile(shell, endpoint, token) {
  if (!shell || typeof shell.exec !== 'function') return false;
  let payload = '';
  try {
    payload = JSON.stringify({ endpoint: text(endpoint), token: text(token), mode: 'direct', updatedAt: Number(Date.now()) });
  } catch (_) { return false; }
  // JSON 里只可能出现双引号，单引号包起来即可；保险起见仍转义单引号。
  const quoted = payload.replace(/'/g, `'\\''`);
  shellWriteText(shell, `mkdir -p /userdisk/loli 2>/dev/null; printf '%s' '${quoted}' > ${DIRECT_CHANNEL_FILE} 2>/dev/null`);
  const back = readDirectChannelFile(shell);
  return Boolean(back && back.endpoint === text(endpoint));
}

export function writeCustomDirect(dbase, nativeStore, endpoint, token, shell) {
  const value = { endpoint: text(endpoint), token: text(token), mode: 'direct', updatedAt: Date.now() };
  writeIdentityStored(dbase, nativeStore, CUSTOM_CHANNEL_KEY, value);
  // 同步刷新聊天页读的 ws 配置：直连地址优先于一切实例通道缓存。
  writeStored(dbase, WS_CONFIG_KEY, { wsUrl: value.endpoint, wsToken: value.token, direct: true, updatedAt: value.updatedAt });
  // 真机回归：存储两层都可能保不住（原生副本写不成 + Falcon 被更新清掉），顺手落文件层。
  if (shell) writeDirectChannelFile(shell, value.endpoint, value.token);
  return value;
}

export function clearCustomDirect(dbase, nativeStore, shell) {
  writeIdentityStored(dbase, nativeStore, CUSTOM_CHANNEL_KEY, null);
  writeStored(dbase, WS_CONFIG_KEY, null);
  if (shell) shellWriteText(shell, `rm -f ${DIRECT_CHANNEL_FILE} 2>/dev/null`);
}

// 存储层自愈补写：命中旧值后把原生副本 / 文件层都补齐，ob_ws_config 也一并刷新
//（哪层缺补哪层；都齐了就是一次无害重写）。
function healDirectChannel(dbase, nativeStore, shell, value) {
  try {
    const clean = { endpoint: text(value.endpoint), token: text(value.token), mode: 'direct', updatedAt: Date.now() };
    nativeWrite(nativeStore, CUSTOM_CHANNEL_KEY, clean);
    writeDirectChannelFile(shell, clean.endpoint, clean.token);
    writeStored(dbase, WS_CONFIG_KEY, { wsUrl: clean.endpoint, wsToken: clean.token, direct: true, updatedAt: clean.updatedAt });
  } catch (_) {}
}

// 自有接入配置的**五层兜底读取**（2026-10-05 第三轮真机回归）：
//   ① 原生 Dbase / 组合存储（毫秒级，命中即回）
//   ② 一轮 hydrate 后从 Falcon 存储读（约 0.5s，仅①落空时发生；相关键一次装满）
//   ③ 后台引擎写下的 ob_ws_config（direct 标记）—— 后台引擎一直拿它连着网，
//      是**活配置**：就算 ob_custom_channel 各层都丢了，引擎手里的 endpoint 就是真的
//   ④ 持久文件 /userdisk/loli/qqbot-direct-channel.json（与身份文件同目录，
//      清存储、更新安装都不掉）
//   命中②③④时回补原生副本 + 文件层 + ob_ws_config（healDirectChannel），下次①毫秒级直读。
// 1.15.8 只有①②，真机仍弹回配置页 —— 配置早已不在存储里，③④就是为这个加的。
export async function ensureCustomDirectReadable({ dbase = null, nativeStore = null, hydrate = null, shell = null } = {}) {
  const direct = readCustomDirect(dbase, nativeStore);
  if (direct) return direct;
  if (typeof hydrate === 'function') {
    try { await hydrate([CUSTOM_CHANNEL_KEY, WS_CONFIG_KEY, 'ob_bg_state', 'ob_background_mode']); } catch (_) {}
  }
  // 原生已确认没有，绕过原生直接走组合存储（此刻 Falcon 缓存已被 hydrate 装载）
  let healed = readCustomDirect(dbase, null);
  let from = 'falcon';
  if (!healed) {
    const wsCfg = readStored(dbase, WS_CONFIG_KEY);
    if (wsCfg && wsCfg.direct === true && /^wss?:\/\//i.test(text(wsCfg.wsUrl))) {
      healed = { endpoint: text(wsCfg.wsUrl), token: text(wsCfg.wsToken), mode: 'direct' };
      from = 'ws_config';
    }
  }
  if (!healed) {
    const fromFile = readDirectChannelFile(shell);
    if (fromFile) {
      healed = { endpoint: fromFile.endpoint, token: text(fromFile.token), mode: 'direct' };
      from = 'file';
    }
  }
  if (healed) {
    healDirectChannel(dbase, nativeStore, shell, healed);
    healed.__directFrom = from;
  }
  return healed;
}


// 旧实例通道的连接缓存读取：官方部署链删除后只剩一个用途 —— 历史会话里
// 视频/图片的 containerPath 要拼控制面 instance-file URL 时取 baseUrl/instanceId/token。
// 纯直连用户没有任何一层命中，返回 null（媒体走消息里自带的 URL）。
export function readConnectionConfig(dbase) {
  const saved = readStored(dbase, WS_CONFIG_KEY);
  const session = readStored(dbase, ACCOUNT_SESSION_KEY);
  const stored = readStored(dbase, DEVICE_IDENTITY_KEY) || {};
  // 账号会话可用于控制面和实例 WebSocket；设备令牌在会员激活后再优先使用。
  const deviceToken = credentialText(readStored(dbase, DEVICE_TOKEN_KEY)) || credentialText(session && session.sessionToken);
  const instanceId = text(saved && saved.instanceId || stored.instanceId);
  const baseUrl = normalizeBaseUrl(saved && saved.baseUrl || session && session.baseUrl || '');
  if (!deviceToken || !instanceId) return null;
  return { baseUrl, instanceId, deviceToken, wsUrl: buildInstanceWsUrl(baseUrl, instanceId, deviceToken) };
}


// 设备身份 / 设备令牌是"清空存储也不能丢"的数据。
//
// 真机取证（2026-09-25）：宿主有两套存储 ——
//   ① Falcon 存储（`preferences.json`）：`miniapp_cli uninstall` / 清空时会没（真机事故：
//      18.9MB → 4KB），而 `loadHostModules().Dbase` 的写入只走这一套；
//   ② 原生 Dbase（`/userdisk/loli/datas/*.db`）：**不被清空**，聊天页的 `$qqDbase` 一直用它。
// 身份原来只写了 ①，所以一被清空就重新登记成"新设备"、实例绑定漂移。
// 现在身份与令牌同时写 ②（并在读取时以 ② 为准，因为它是更耐久的那份）。
function nativeRead(nativeStore, key) {
  if (!nativeStore || typeof nativeStore.read !== 'function') return null;
  try {
    const parsed = parseStoredValue(nativeStore.read(key));
    if (parsed === null || parsed === undefined || parsed === '' || parsed === '[object Object]') return null;
    return isStoreErrorEnvelope(parsed) ? null : parsed;
  } catch (_) { return null; }
}

function nativeWrite(nativeStore, key, value) {
  if (!nativeStore || typeof nativeStore.write !== 'function') return false;
  try { return nativeStore.write(key, value) !== false; } catch (_) { return false; }
}

export function readIdentityStored(dbase, nativeStore, key) {
  return nativeRead(nativeStore, key) || readStored(dbase, key);
}

export function writeIdentityStored(dbase, nativeStore, key, value) {
  const primary = writeStored(dbase, key, value);
  const native = nativeWrite(nativeStore, key, value);
  return primary || native;
}

function shellWriteText(shell, cmd) {
  try {
    if (shell && typeof shell.exec === 'function') shell.exec(cmd);
  } catch (_) { /* 写不进去不影响主流程 */ }
}



function unwrapHostModule(value) { return value && value.default ? value.default : value; }

function hasHostModuleShape(value) {
  return Boolean(value && (typeof value === 'object' || typeof value === 'function') && (
    value.Fetch || value.Dbase || value.Datas || value.Shell || value.http || value.net || value.storage
  ));
}

// C modules are resolved in the page bundle's require scope on some Falcon
// builds, but not in an imported resource module's scope. Prefer a page-
// resolved candidate and preserve named exports when a module namespace also
// contains a default export.
function selectHostModule(value) {
  if (!value) return null;
  if (hasHostModuleShape(value)) return value;
  if (value.default && hasHostModuleShape(value.default)) return value.default;
  // A page-scoped `$bridge` can be a truthy placeholder without exposing any
  // native module. Do not let it mask the real bridge discovered elsewhere.
  return null;
}

// Falcon exposes native modules on the BasePage instance as `$Dbase`,
// `$Fetch`, and `$Shell`; Vue components reach that instance through `$page`.
// Convert that shape into the same named-module shape used by `bridge`.
function selectPageInjectedModule(value) {
  if (!value || typeof value !== 'object') return null;
  const owners = [value];
  try { if (value.$page && typeof value.$page === 'object') owners.push(value.$page); } catch (_) {}
  try { if (value.$_page && typeof value.$_page === 'object') owners.push(value.$_page); } catch (_) {}
  try { if (value.$falcon && typeof value.$falcon === 'object') owners.push(value.$falcon, value.$falcon.jsapi); } catch (_) {}
  const mapped = {};
  const copy = (name, aliases) => {
    for (const owner of owners) {
      for (const alias of aliases) {
        try {
          if (owner[alias]) { mapped[name] = owner[alias]; return; }
        } catch (_) {}
      }
    }
  };
  copy('Fetch', ['$Fetch', 'Fetch']);
  copy('Dbase', ['$Dbase', '$Datas', 'Dbase', 'Datas']);
  copy('Shell', ['$Shell', 'Shell']);
  copy('Modal', ['$Modal', '$modal', 'Modal', 'modal']);
  copy('http', ['$http', 'http']);
  copy('net', ['$net', 'net']);
  copy('WebSocket', ['$WebSocket', 'WebSocket']);
  copy('storage', ['$storage', 'storage']);
  return hasHostModuleShape(mapped) ? mapped : null;
}

// Some Falcon builds expose bridge classes instead of the already-created
// module instance. Materialize those classes lazily so Dbase/Fetch retain the
// same read/write/fetch surface as instance exports.
function materializeHostModule(value) {
  const module = unwrapHostModule(value);
  if (!module || typeof module !== 'function') return module;
  try {
    const instance = new module();
    if (instance && (typeof instance === 'object' || typeof instance === 'function')) return instance;
  } catch (_) {}
  try {
    const instance = module();
    if (instance && (typeof instance === 'object' || typeof instance === 'function')) return instance;
  } catch (_) {}
  return module;
}

// 部分固件的存储读取只接受回调（wx 风格）而不是 Promise，回调一直没有被
// 调用时按失败处理，让上层继续探测其它调用约定。
function getWithCallbacks(getApi, payload) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => { if (!settled) { settled = true; resolve(value); } };
    setTimeout(() => done(null), 1500);
    try {
      const returned = getApi({
        ...payload,
        success: (result) => done(result),
        complete: (result) => done(result),
        fail: () => done(null),
      });
      if (returned && typeof returned.then === 'function') returned.then(done, () => done(null));
      else if (returned !== undefined) done(returned);
    } catch (_) { done(null); }
  });
}

function createFalconStorageAdapter(storage) {
  if (!storage) return null;
  const itemApi = typeof storage.getItem === 'function' && typeof storage.setItem === 'function';
  const getApi = itemApi ? storage.getItem.bind(storage)
    : typeof storage.getStorage === 'function' ? storage.getStorage.bind(storage) : null;
  const set = itemApi ? storage.setItem.bind(storage)
    : typeof storage.setStorage === 'function' ? storage.setStorage.bind(storage) : null;
  const remove = typeof storage.removeItem === 'function' ? storage.removeItem.bind(storage)
    : typeof storage.removeStorage === 'function' ? storage.removeStorage.bind(storage) : null;
  const syncGet = typeof storage.getStorageSync === 'function' ? storage.getStorageSync.bind(storage)
    : typeof storage.getItemSync === 'function' ? storage.getItemSync.bind(storage) : null;
  if (!getApi && !syncGet) return null;
  if (!set) return null;
  const cache = Object.create(null);
  const pendingWrites = [];
  const track = (result) => {
    if (!result || typeof result.then !== 'function') return result;
    let tracked;
    tracked = result.then(() => true, () => false).then((value) => {
      const index = pendingWrites.indexOf(tracked);
      if (index >= 0) pendingWrites.splice(index, 1);
      return value;
    });
    pendingWrites.push(tracked);
    return true;
  };
  // 读取调用约定在固件之间不一致：同步取键、{key} 对象、裸 key 字符串或
  // 回调式都存在过。依次探测并记住第一个能取到值的方式，后续直接复用。
  const readers = [];
  if (syncGet) readers.push({ name: 'sync', run: (key) => syncGet(String(key)) });
  if (getApi) {
    readers.push({ name: 'object', run: (key) => getApi({ key: String(key) }) });
    readers.push({ name: 'key', run: (key) => getApi(String(key)) });
    readers.push({ name: 'callback', run: (key) => getWithCallbacks(getApi, { key: String(key) }) });
  }
  let activeReader = null;
  let lastReadMode = '';
  const unwrap = (result) => {
    if (result === undefined || result === null) return null;
    if (typeof result !== 'object') return result;
    if (isStoreErrorEnvelope(result)) return null;
    if (result.data !== undefined) return result.data;
    if (result.value !== undefined) return result.value;
    if (result.result !== undefined) return result.result;
    return result;
  };
  const readRaw = async (key) => {
    const candidates = activeReader ? [activeReader] : readers;
    for (const reader of candidates) {
      let value = null;
      try { value = unwrap(await reader.run(key)); } catch (_) { value = null; }
      if (value === null || value === undefined || value === '') continue;
      if (!activeReader) activeReader = reader;
      lastReadMode = reader.name;
      return value;
    }
    if (!activeReader) lastReadMode = 'none';
    return null;
  };
  const adapter = {
    read: (key) => Object.prototype.hasOwnProperty.call(cache, key) ? cache[key] : null,
    write: (key, value) => {
      cache[key] = value;
      try {
        const encoded = value === null || value === undefined ? '' : JSON.stringify(value);
        const result = value === null || value === undefined
          ? (remove ? remove({ key: String(key) }) : set(itemApi ? { key: String(key), value: '' } : { key: String(key), data: '' }))
          : set(itemApi ? { key: String(key), value: encoded } : { key: String(key), data: encoded });
        return result && typeof result.then === 'function' ? track(result) : result !== false;
      } catch (_) { return false; }
    },
    // 2026-09-25 真机量化：宿主 storage 单键读取约 0.5s，而入口页要 hydrate 7~8 个键。
    // 原来这里是 `for ... await` **串行**，于是 mount → env 稳定花掉 4.5~5.7 秒
    // （真机：mount 1790298772532 → env 1790298777084 = 4552ms）。
    // 这些读之间没有依赖，改成并发（限流 4）即可把这段压到约 0.6s。
    hydrate: async (keys) => {
      const list = (keys || []).filter((key) => key);
      let cursor = 0;
      const worker = async () => {
        while (cursor < list.length) {
          const key = list[cursor];
          cursor += 1;
          try {
            const raw = await readRaw(key);
            if (raw === null || raw === undefined || raw === '') continue;
            const parsed = parseStoredValue(raw);
            if (parsed === null || parsed === undefined || parsed === '' || isStoreErrorEnvelope(parsed)) continue;
            // 2026-10-22 真机事故：固件 storage 对不存在的键会回 **空对象 {}** 而不是
            // null/''，这里若当值缓存，同步 read 就返回 {}（非 null），composeHostStore
            // 认为命中、永远轮不到原生 Dbase 回落——后台引擎写进原生文件的新消息
            // 整段读不到（store_diag: rawType object / rawKeys '' / n:0）。
            if (typeof parsed === 'object' && !Array.isArray(parsed)
              && Object.keys(parsed).length === 0) continue;
            cache[key] = parsed;
          } catch (_) {}
        }
      };
      const size = Math.min(4, list.length);
      const pool = [];
      for (let index = 0; index < size; index += 1) pool.push(worker());
      await Promise.all(pool);
      return adapter;
    },
    readMode: () => lastReadMode,
    flush: async () => {
      while (pendingWrites.length) await Promise.all(pendingWrites.slice());
      return adapter;
    },
  };
  return adapter;
}

function parseJsonValue(value) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch (_) { return value; }
}

// Falcon storage 与原生 Dbase 在不同固件上各有失效场景：一个读不到、另一个
// 能读到时必须还能继续跑。这里把两者组合起来，读取按 Falcon → 原生回落，
// 写入失败时也尝试原生通道，避免单一通道异常导致整页“请先连接服务”。
function composeHostStore(primary, fallback) {
  const native = fallback && typeof fallback.read === 'function' ? fallback : null;
  if (!primary) return native;
  if (!native) return primary;
  const usable = (value) => value !== null && value !== undefined && value !== ''
    && !isStoreErrorEnvelope(value) && value !== '[object Object]';
  const readFrom = (store, key) => {
    if (!store || typeof store.read !== 'function') return null;
    try {
      const value = store.read(key);
      const parsed = typeof value === 'string' ? parseStoredValue(value) : value;
      return usable(parsed) ? parsed : null;
    } catch (_) { return null; }
  };
  const store = {
    // 2026-10-22 真机事故：读序改 **原生优先**。写入侧本来就是 Falcon+原生双写，
    // 原生副本永远不比 Falcon 旧；而后台引擎只写原生。原来 Falcon 优先时，
    // 引擎写的新消息会被 Falcon 里的空对象/旧栈残留值整个挡住——页面只能看到
    // 很久以前的消息。原生 miss（null）再回落 Falcon，双通道都保住。
    read: (key) => {
      const value = readFrom(native, key);
      if (value !== null) return value;
      return readFrom(primary, key);
    },
    write: (key, value) => {
      // 2026-09-25 性能改造：**同时写两份**（Falcon + 原生 Dbase）。
      // 原因：Falcon 的 storage 读取在真机上约 **500ms/键且内部串行**（入口页 hydrate 7 个键
      // 就要 3.5s），而原生 Dbase 是文件读写、毫秒级。只要保证每次写入都落两份，
      // 读取就敢用"原生优先"，入口页于是**完全不需要读 Falcon**（mount → env 从 ~3.8s 降到近 0）。
      // 原来只在 Falcon 写失败时才回落原生 —— 那样原生副本会长期陈旧，不能作为读主。
      let ok = false;
      try { ok = primary.write(key, value) !== false; } catch (_) { ok = false; }
      try { if (native.write(key, value) !== false) ok = true; } catch (_) {}
      return ok;
    },
    readMode: () => (primary.readMode ? primary.readMode() : '') || 'native',
  };
  if (typeof primary.hydrate === 'function') store.hydrate = primary.hydrate;
  if (typeof primary.flush === 'function') store.flush = () => primary.flush();
  return store;
}

function normalizeHostResponse(response) {
  const outer = response && typeof response === 'object' && response.result !== undefined
    ? parseJsonValue(response.result)
    : parseJsonValue(response);
  const status = Number(
    outer && typeof outer === 'object' ? (outer.statusCode || outer.status) : 0,
  ) || Number(response && (response.statusCode || response.status)) || 200;
  const source = outer;
  let body = source && typeof source === 'object' && source.data !== undefined ? source.data
    : source && typeof source === 'object' && source.body !== undefined ? source.body : source;
  if (body !== null && typeof body === 'object') {
    try { body = JSON.stringify(body); } catch (_) { body = ''; }
  }
  body = String(body === undefined || body === null ? '' : body);
  return {
    ok: status >= 200 && status < 400,
    status,
    body,
    text: function () { return body; },
    json: function () { try { return JSON.parse(body); } catch (_) { return {}; } },
  };
}

function createHostFetchAdapter(candidate) {
  const module = unwrapHostModule(candidate);
  if (!module) return null;
  if (typeof module.fetch === 'function') {
    return { fetch: function (url, options) { return module.fetch.call(module, url, options || {}); },
      WebSocket: module.WebSocket };
  }
  if (typeof module.request === 'function') {
    return {
      fetch: async function (url, options) {
        const opts = options || {};
        const result = await module.request.call(module, {
          url: String(url || ''),
          method: opts.method || 'GET',
          headers: opts.headers || {},
          data: opts.body,
          body: opts.body,
          timeout: opts.timeout,
        });
        return normalizeHostResponse(result);
      },
      WebSocket: module.WebSocket || module.connectWebSocket,
    };
  }
  return null;
}

function createHttpCallbackAdapter(http) {
  const module = unwrapHostModule(http);
  if (!module || typeof module.request !== 'function') return null;
  return {
    fetch: function (url, options) {
      const opts = options || {};
      return new Promise(function (resolve, reject) {
        let settled = false;
        const finish = function (error, value) {
          if (settled) return;
          settled = true;
          if (error) reject(error); else resolve(normalizeHostResponse(value));
        };
        try {
          const result = module.request.call(module, {
            url: String(url || ''),
            method: opts.method || 'GET',
            headers: opts.headers || {},
            header: opts.headers || {},
            data: opts.body,
            body: opts.body,
            timeout: opts.timeout,
          }, function (value) { finish(null, value); });
          if (result && typeof result.then === 'function') result.then(function (value) { finish(null, value); }, finish);
          else if (result && typeof result === 'object') finish(null, result);
        } catch (error) { finish(error); }
      });
    },
  };
}

// 宿主模块统一入口：优先使用原生 bridge；某些 LoliAPP 固件只暴露 Falcon
// 高层 net/http 接口，因此在这里提供与 Fetch.fetch 相同的最小兼容面。
export function loadHostModules(externalBridge = null) {
  let falcon = null;
  try { if (typeof $falcon !== 'undefined') falcon = $falcon; } catch (_) {}
  if (!falcon && typeof globalThis !== 'undefined') falcon = globalThis.$falcon;
  const jsapi = falcon && falcon.jsapi ? falcon.jsapi : null;
  // 页面 bundle 有时会传入一个 truthy 占位 `$bridge`，而真正的模块仍
  // 在 require('bridge') 或全局 bridge 中；逐个收集并按字段合并，避免
  // 任一不完整来源遮住其它来源。
  const candidates = [];
  // 原始来源（未实例化）。WebSocket 构造器常挂在原始 bridge 或其 Fetch 模块的
  // 静态属性上，materializeHostModule 会把函数模块实例化，静态属性会丢。
  const rawSources = [];
  const seen = new Set();
  const add = (value) => {
    if (value) {
      rawSources.push(value);
      const unwrapped = unwrapHostModule(value);
      if (unwrapped && unwrapped !== value) rawSources.push(unwrapped);
    }
    const module = selectHostModule(value);
    if (module && !seen.has(module)) { seen.add(module); candidates.push(module); }
    const injected = selectPageInjectedModule(value);
    if (injected && !seen.has(injected)) { seen.add(injected); candidates.push(injected); }
  };
  // 2026-09-24 真机取证（关键）：主页面 desktop.vue 用的是**页面注入模块** `this.$Dbase` / `this.Shell`，
  // 并且确实在写原生 `/userdisk/loli/datas/*.db`。而入口/登录页原来只把 `$falcon` 交给这里，
  // 链条在 `$falcon`（真值）处就短路了，**页面实例 `this` 从来没被检查过** —— 于是诊断里
  // native:false / shell:false。现在接受候选数组：按优先级依次 add，全部都会被 pick() 扫到。
  const addCandidate = (value) => {
    if (Array.isArray(value)) { for (const item of value) addCandidate(item); return; }
    add(value);
  };
  addCandidate(externalBridge);
  try { if (typeof require === 'function') add(require('bridge')); } catch (_) {}
  try { if (typeof bridge !== 'undefined' && bridge) add(bridge); } catch (_) {}
  if (typeof globalThis !== 'undefined') add(globalThis.bridge);
  add(jsapi);
  if (!candidates.length) return null;
  const pick = (name) => {
    for (const module of candidates) {
      if (module && module[name]) return materializeHostModule(module[name]);
    }
    return null;
  };
  // WebSocket 是构造器，不能像普通模块那样实例化，单独取原始引用。
  const pickRaw = (name) => {
    for (const module of candidates) {
      if (module && module[name]) return module[name];
    }
    return null;
  };
  // 只接受函数：WebSocket 必须能 `new`。按原始 bridge → bridge.Fetch → jsapi →
  // 全局对象逐个探测，兼容不同固件把构造器放在不同层级的情况。
  const pickWebSocket = () => {
    const probe = (holder, keys) => {
      if (!holder) return null;
      for (const key of keys) {
        const value = holder[key];
        if (typeof value === 'function') return value;
      }
      return null;
    };
    for (const source of rawSources) {
      const direct = probe(source, ['WebSocket', 'connectWebSocket']);
      if (direct) return direct;
      const nested = probe(unwrapHostModule(source && source.Fetch), ['WebSocket', 'connectWebSocket']);
      if (nested) return nested;
    }
    return probe(jsapi, ['WebSocket', 'connectWebSocket'])
      || (typeof globalThis !== 'undefined' ? probe(globalThis, ['WebSocket']) : null);
  };
  const db = (pick('Datas') && typeof pick('Datas').read === 'function') ? pick('Datas')
    : (pick('Dbase') && typeof pick('Dbase').read === 'function') ? pick('Dbase') : null;
  const nativeFetch = createHostFetchAdapter(pick('Fetch'));
  const netFetch = createHostFetchAdapter(pick('net'));
  const httpFetch = createHttpCallbackAdapter(pick('http')
    || (typeof globalThis !== 'undefined' ? globalThis.http : null));
  const browserFetch = typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function'
    ? { fetch: function (url, options) { return globalThis.fetch(url, options || {}); } } : null;
  const storage = pick('storage') || (jsapi && jsapi.storage);
  const storageAdapter = createFalconStorageAdapter(storage);
  const fetchModule = nativeFetch || netFetch || httpFetch || browserFetch;
  if (fetchModule && !fetchModule.WebSocket) {
    const wsImpl = pickWebSocket() || pickRaw('WebSocket') || (jsapi && jsapi.WebSocket) || null;
    if (wsImpl) fetchModule.WebSocket = wsImpl;
  }
  return {
    Fetch: fetchModule,
    // Falcon's per-app storage is the authoritative store on firmware where
    // the native Dbase export is only a compatibility stub.
    Dbase: composeHostStore(storageAdapter, db),
    // 原生 Dbase（/userdisk/loli/datas）：不被 miniapp_cli uninstall / Falcon 存储清空影响，
    // 设备身份与设备令牌必须同时写在这里，否则清一次存储就变成"新设备"（真机事故复盘）。
    Native: db,
    hydrate: storageAdapter && storageAdapter.hydrate,
    Shell: pick('Shell') || null,
    Modal: pick('Modal') || pick('modal') || null,
  };
}

// 直连配置文件层（/userdisk/loli/qqbot-direct-channel.json）的读取原语：
// Shell.exec 的返回形态在固件之间不一致，这里统一吃平。
function shellReadText(shell, cmd) {
  try {
    if (!shell || typeof shell.exec !== 'function') return '';
    const result = shell.exec(cmd);
    if (result === null || result === undefined) return '';
    if (typeof result === 'string') return result.trim();
    // 2026-09-25 真机取证：Shell.exec 返回的是 `{output: '...'}` —— 仓库里另外两处
    // （res/qqbot.js#_shellExecText、app.js#shellExec）都读 `.output`。此前这里读 `.data`，
    // 拿到的是对象、String() 之后变成 "[object Object]"，还被归一化当成"串号"用了（严重）。
    const picked = result.output !== undefined ? result.output
      : (result.data !== undefined ? result.data : result);
    if (picked && typeof picked === 'object') {
      // 少数固件把文本再包一层
      const nested = picked.output !== undefined ? picked.output
        : (picked.data !== undefined ? picked.data : '');
      return nested ? String(nested).trim() : '';
    }
    return picked ? String(picked).trim() : '';
  } catch (_) { return ''; }
}

