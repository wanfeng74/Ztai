const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { parse } = require('../ui/node_modules/@vue/compiler-sfc');

const root = path.resolve(__dirname, '..');

function loadBili() {
  const file = path.join(root, 'ui/src/pages/apps/bilis.vue');
  const descriptor = parse(fs.readFileSync(file, 'utf8'), { filename: file }).descriptor;
  const source = descriptor.script.content
    .replace(/^import .*;\s*$/gm, '')
    .replace(/export default\s*/, 'return ');
  return Function(
    'BILI_API_URL', 'openKeyboard', 'clearDesktopActivity', 'markDesktopActivity',
    'BROWSER_UA', 'SEED_BUVID', 'encWbi', 'keyFromUrl', 'hmacSha256Hex',
    'isValidQrDataUrl', 'makeQrDataUrlAsync',
    source
  )('', function () {}, function () {}, function () {}, 'UA', {}, function () {},
    function () {}, function () {}, function (value) { return /^data:image\/gif;base64,/.test(value); },
    function () { return Promise.resolve({ dataUrl: 'data:image/gif;base64,R0lGODlh', stats: {} }); });
}

function bindMethods(component, extra) {
  const vm = Object.assign({}, extra || {});
  Object.keys(component.methods || {}).forEach(function (name) {
    vm[name] = component.methods[name].bind(vm);
  });
  return vm;
}

async function tick() {
  await new Promise(function (resolve) { setTimeout(resolve, 0); });
}

async function testBiliLogin() {
  const source = fs.readFileSync(path.join(root, 'ui/src/pages/apps/bilis.vue'), 'utf8');
  assert(!source.includes('api.qrserver.com'), 'Bilibili login must not depend on a third-party QR service');
  assert(!source.includes('/bili/login/qrcode/'), 'Bilibili login must not use the project server proxy');
  assert(source.includes("from '../../res/qr_async.js'"));
  assert(source.includes('getFetchResponseHeader'));
  assert(source.includes('scheduleQrPoll'));
  assert(source.includes("appendLog('bili_login'"));
  assert(!source.includes('safe.qrKey') && !source.includes('safe.cookie') && !source.includes('safe.url'));
  assert(!/setInterval\([^\n]*pollQrCode/.test(source));

  const component = loadBili();
  const parser = bindMethods(component);
  const encoded = 'abc%252Cdef%252Aghi%2525';
  const payloads = [
    { data: { url: 'https://passport.bilibili.com/callback?SESSDATA=' + encoded + '&bili_jct=csrf&DedeUserID=42' } },
    { data: { cookie_info: { cookies: [
      { name: 'SESSDATA', value: encoded },
      { name: 'bili_jct', value: 'csrf' },
      { name: 'DedeUserID', value: '42' }
    ] } } }
  ];
  payloads.forEach(function (payload) {
    const credentials = parser.extractLoginCredentials(payload);
    assert.strictEqual(credentials.sessdata, 'abc%2Cdef%2Aghi%25');
    assert.strictEqual(credentials.bili_jct, 'csrf');
    assert.strictEqual(credentials.dedeuserid, '42');
  });
  assert.strictEqual(parser.getFetchResponseHeader({ headers: { 'SeT-CoOkIe': 'SESSDATA=x' } }, 'set-cookie'), 'SESSDATA=x');

  let localCommand = '';
  const localPoller = bindMethods(component, {
    shell: { execAsync: function (command) {
      localCommand = command;
      return Promise.resolve({ code: -1, output: [
        'HTTP/1.1 200 OK',
        'Set-Cookie: DedeUserID=42; Path=/',
        'Set-Cookie: bili_jct=csrf; Path=/',
        'Set-Cookie: SESSDATA=abc%252Cdef; Path=/; HttpOnly',
        '',
        JSON.stringify({ code: 0, data: { code: 0 } })
      ].join('\r\n') });
    } },
    qrKey: 'allow_listed_key-1', pollGeneration: 9
  });
  const localResponse = await localPoller.pollQrCodeFromOfficialLocal(9);
  assert(localCommand.includes('https://passport.bilibili.com/x/passport-login/web/qrcode/poll'));
  assert(!localCommand.includes('api.loliyc.com'));
  assert.strictEqual(localResponse.status, 200);
  const localCredentials = parser.extractLoginCredentials({ cookies: localResponse.headers['set-cookie'] });
  assert.strictEqual(localCredentials.sessdata, 'abc%2Cdef');
  assert.strictEqual(localCredentials.bili_jct, 'csrf');

  const saved = {};
  const poller = bindMethods(component, {
    Fetch: { fetch: function () { return Promise.resolve({
      ok: true, status: 200,
      data: JSON.stringify({ code: 0, data: { code: 0, url: 'https://passport.invalid/no-credentials' } }),
      headers: { 'Set-Cookie': 'DedeUserID=42; Path=/\nbili_jct=csrf; Path=/\nSESSDATA=abc%252Cdef; Path=/; HttpOnly' }
    }); } },
    Dbase: { write: function (key, value) { saved[key] = value; } },
    pollGeneration: 7, pollInFlight: false, pollTimer: null, qrKey: 'redacted',
    credentials: null, isLoggedIn: false, userInfo: {}, debugInfo: '', loginVerifyState: 'idle',
    qrError: '', qrStatusText: '', qrStatusColor: '', tab: 'mine',
    ensureBuvid3: function () {}, softVerify: function () {}, getRecommend: function () {}
  });
  poller.pollQrCode(7);
  await tick(); await tick();
  assert.strictEqual(saved.bili_credentials.sessdata, 'abc%2Cdef');
  assert.strictEqual(saved.bili_credentials.bili_jct, 'csrf');
  assert.strictEqual(saved.bili_credentials.dedeuserid, '42');
}

function testChatyStartup() {
  const source = fs.readFileSync(path.join(root, 'ui/src/res/chaty.js'), 'utf8');
  const page = fs.readFileSync(path.join(root, 'ui/src/pages/apps/chaty.vue'), 'utf8');
  const x7Bridge = fs.readFileSync(path.join(root, 'jsapi/src/bridge.cpp'), 'utf8');
  const s6Bridge = fs.readFileSync(path.join(root, 'jsapi/src_s6/bridge.cpp'), 'utf8');
  assert(source.includes("nativeStarted = this.$chatyBgChaty.start"));
  assert(source.includes("throw new Error('native start returned false')"));
  assert(source.includes('this.$chatyBgChaty = null'));
  assert(source.includes('continue through the'));
  assert(source.includes('chaty_native_start_timeout_fallback'));
  assert(source.includes('}, 15000)'));
  assert(source.includes("appendLog('chaty_startup'"));
  assert(source.includes('sendChatyBgAuth: function ()'));
  assert(source.includes("appendChatyStartupLog('auth_sent'"));
  assert(source.includes("_chatyAuthIdentityMode === 'token'"));
  assert(source.includes("appendChatyStartupLog('auth_identity_fallback'"));
  assert(source.includes("packet.action === 'auth_password' && this._chatyBgTransportReady"));
  assert(source.includes("appendChatyStartupLog('auth_accepted'"));
  assert(source.includes('stableIdentityToken'));
  assert(source.includes("String(config.selfId).indexOf('_') < 0"));
  const authBody = source.slice(source.indexOf('sendChatyBgAuth: function ()'), source.indexOf('startChatyBgHeartbeat: function ()'));
  assert(!authBody.includes('await this._getChatyBgStatusSnapshot'));
  assert(!source.includes("safe.wsUrl") && !source.includes("safe.wsToken") && !source.includes("safe.clientPassword"));
  assert(source.includes('retrySelf.initChatyBackground(null)'));
  assert(page.includes('_chatyBridgeInitTimer'));
  assert(page.includes('initialize(attempt + 1)'));
  assert(page.includes('mixins: [chatyBgMixin, chatyMixin]'));
  assert(page.includes('_chatyLocalBgOwned = true'));
  assert(page.includes('self.initChatyBackground(actualM)'));
  assert(page.includes('}, 1200)'));
  [x7Bridge, s6Bridge].forEach(function (bridge) {
    assert(bridge.includes('"Chaty"'));
    assert(bridge.includes('ChatyBridge::CreateClass'));
  });
}

function testNativeCookieCollection() {
  ['jsapi/src/Fetch/Fetch.cpp', 'jsapi/src_s6/Fetch/Fetch.cpp'].forEach(function (relative) {
    const source = fs.readFileSync(path.join(root, relative), 'utf8');
    assert(source.includes('lowerKey == "set-cookie"'));
    assert(source.includes('existing->second.append("\\n").append(val)'));
  });
}

Promise.resolve()
  .then(testBiliLogin)
  .then(testChatyStartup)
  .then(testNativeCookieCollection)
  .then(function () { console.log('Stable Bilibili login and Chaty startup tests passed'); })
  .catch(function (error) { console.error(error); process.exit(1); });
