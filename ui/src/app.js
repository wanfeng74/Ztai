import { BasePage } from './base-page.js'
import { ensureKeyboardHttpResultService, registerChunkBridge } from './res/base.js'
import { dualkeyStart, dualkeyStop } from './res/dualkey.js'

// ---- 拼音词库自动更新 ----
// 启动后从服务器拉取最新词库到 /userdisk 持久分区，安装包不内嵌大词库。
// 流程：延迟 3s（避开首屏流量）→ 下载到 .tmp → 校验大小 → 与现有文件比对
// → 有变化则原子替换并热重载 Spell 引擎；无变化/失败则清理 .tmp 静默退出。
const SPELL_DICT_URL = 'https://sq.loliyc.com/a/posc/spell_dict.txt'
const SPELL_DICT_PATH = '/userdisk/loli/spell_dict.txt'
const SPELL_DICT_TMP = SPELL_DICT_PATH + '.tmp'
const SPELL_DICT_MIN_BYTES = 1024

// 应用级前后台广播（v2.0.88）：页面在后台不可见时绝不能继续做响应式渲染——
// rccws 流式输出每 300ms 一次的整页 diff 会把设备拖到 1 帧（挂后台打游戏时）。
// app.js 的 onShow/onHide 是唯一能吃到「整个应用切后台」的地方（页面 onHide
// 只管页面栈），这里写全局标记 + 调注册钩子，页面各自决定降级策略。
function notifyAppVisibility(visible) {
  try {
    globalThis.__loliAppFg = visible === true
    const hooks = globalThis.__loliAppFgHooks
    if (!hooks || !hooks.length) return
    for (let i = 0; i < hooks.length; i++) {
      try { hooks[i](visible === true) } catch (err) {}
    }
  } catch (err) {}
}

try { globalThis.__loliAppFg = true } catch (err) {}

function pickBridgeModule(name) {
  let bridge = null
  try { bridge = require('bridge') } catch (err) {}
  if (!bridge) return null
  return bridge[name] || (bridge.default && bridge.default[name]) || null
}

// 执行瞬时 shell 命令（wc/cmp/mv/rm），优先异步避免阻塞 JS 线程
function shellExec(Shell, cmd) {
  if (Shell && typeof Shell.execAsync === 'function') {
    return Shell.execAsync(cmd).then((r) => (typeof r === 'object' ? r.output : r) || '')
  }
  return new Promise((resolve) => {
    let out = ''
    try {
      const r = Shell.exec(cmd)
      out = (typeof r === 'object' ? r.output : r) || ''
    } catch (err) {}
    resolve(out)
  })
}

function installSpellDict(Shell, Spell) {
  const exec = (cmd) => shellExec(Shell, cmd)
  const cleanup = () => exec('rm -f "' + SPELL_DICT_TMP + '"').catch(() => {})
  return exec('wc -c < "' + SPELL_DICT_TMP + '"')
    .then((out) => {
      const size = parseInt(String(out).trim(), 10)
      if (!size || size < SPELL_DICT_MIN_BYTES) return cleanup()
      // 内容未变化则跳过安装（避免无谓的热重载）
      return exec('cmp -s "' + SPELL_DICT_TMP + '" "' + SPELL_DICT_PATH + '" && echo SAME')
        .then((same) => {
          if (String(same).indexOf('SAME') !== -1) return cleanup()
          return exec('mkdir -p /userdisk/loli')
            .then(() => exec('mv -f "' + SPELL_DICT_TMP + '" "' + SPELL_DICT_PATH + '"'))
            .then(() => {
              // 引擎可能已用内嵌词库初始化（用户先打开了键盘），换库后热重载
              try { if (Spell && typeof Spell.reload === 'function') Spell.reload() } catch (err) {}
            })
        })
    })
    .catch(() => cleanup())
}

function downloadSpellDictViaFetch(Fetch, Shell, Spell) {
  let handle = null
  try { handle = Fetch.downloadFile(SPELL_DICT_URL, SPELL_DICT_TMP, { timeout: 120, verifySSL: false }) } catch (err) { return }
  if (!handle || typeof handle.poll !== 'function') return
  let ticks = 0
  const timer = setInterval(() => {
    ticks++
    let events = []
    try { events = handle.poll() || [] } catch (err) { events = [{ type: 'error' }] }
    let done = false
    let hasErr = false
    for (let i = 0; i < events.length; i++) {
      const ev = events[i] || {}
      if (ev.type === 'done') done = true
      else if (ev.type === 'error') { done = true; hasErr = true }
    }
    if (!done && ticks < 240) return // 500ms * 240 = 120s 兜底
    clearInterval(timer)
    if (hasErr) { shellExec(Shell, 'rm -f "' + SPELL_DICT_TMP + '"').catch(() => {}); return }
    installSpellDict(Shell, Spell)
  }, 500)
}

// 无 downloadFile 时用 curl 兜底（与 update.vue 的下载方式一致）
function downloadSpellDictViaCurl(Shell, Spell) {
  shellExec(Shell, 'curl -k -L --max-time 110 -o "' + SPELL_DICT_TMP + '" "' + SPELL_DICT_URL + '"')
    .then(() => installSpellDict(Shell, Spell))
    .catch(() => {})
}

function startSpellDictAutoUpdate() {
  const Fetch = pickBridgeModule('Fetch')
  const Shell = pickBridgeModule('Shell')
  const Spell = pickBridgeModule('Spell')
  const launch = () => {
    try {
      if (Fetch && typeof Fetch.downloadFile === 'function') downloadSpellDictViaFetch(Fetch, Shell, Spell)
      else if (Shell) downloadSpellDictViaCurl(Shell, Spell)
    } catch (err) {}
  }
  if (typeof setTimeout === 'function') setTimeout(launch, 3000)
  else launch()
}

function releaseNativeBridgeResources() {
  let bridge = null
  try { bridge = require('bridge') } catch (err) {}
  if (!bridge) return
  try {
    if (bridge.Fetch && typeof bridge.Fetch.release === 'function') bridge.Fetch.release()
  } catch (err) {}
  try {
    if (bridge.Video && typeof bridge.Video.release === 'function') bridge.Video.release()
  } catch (err) {}
  try {
    if (bridge.Shell && typeof bridge.Shell.stopLocalHttpServer === 'function') bridge.Shell.stopLocalHttpServer()
  } catch (err) {}
}

class App extends $falcon.App {
  /**
   * 构造函数,应用生命周期内只构造一次
   */
  constructor() {
    super()
  }

  /**
   * 应用生命周期:应用启动. 初始化完成时回调,全局只触发一次.
   * @param {Object} options 启动参数
   */
  onLaunch(options) {
    super.onLaunch(options)
    // 屏幕分辨率适配机制:
    // 按 960px 设计稿宽度作为基准, 让现有 px 布局随设备宽度等比缩放.
    this.setViewPort(936)
    // 当 viewPort 设置750时, 所有元素尺寸可按照设计稿为 750px 宽度标准编写,
    // 最后系统会动态计算屏幕实际尺寸并显示.
    // this.setViewPort(750)

    // 设置页面基类,应用全局的$falcon.Page将被替换成此处指定的BasePage.
    // 继承自$falcon.Page的页面将继承自改基类.
    // 如页面未指定js,直接指向.vue文件,页面创建时会默认创建该类的实例
    $falcon.useDefaultBasePageClass(BasePage)

    // 后台静默更新本地拼音词库（fire-and-forget，不阻塞启动）
    startSpellDictAutoUpdate()
    // 拉起本地静态 HTTP 服务，把跨应用键盘结果文件暴露给其他应用
    // （/__ping__ + /@file/ 绝对路径旁路，键盘页 emitKeyboardResult 会再兜底确保）。
    // 入口作用域的 require('bridge') 可用（共享 chunk 里不可用——2026-10-07 真机教训），
    // 取到后显式传入并注册给共享模块。
    try {
      let bridgeModule = null
      try { bridgeModule = require('bridge') } catch (err) {}
      if (bridgeModule) {
        registerChunkBridge(bridgeModule)
        if (typeof setTimeout === 'function') setTimeout(() => { try { ensureKeyboardHttpResultService(bridgeModule) } catch (err) {} }, 1500)
        else ensureKeyboardHttpResultService(bridgeModule)
      }
    } catch (err) {}

    // 双键截屏守护（v2.0.17；v2.0.18 独立 try + 启动步骤标记；v2.0.54 默认关语义对齐）：
    // 延迟 3s 拉起避开启动高峰；setsid 脱离应用进程，之后应用退出/重装守护都在跑。
    // 设置-开发者选项「双键截屏」（默认关，v2.0.33 起）。2026-10-10 真机教训：原先嵌在
    // 键盘服务同一个 try 里，上游一炸本块整个静默消失（14:10 冷启动后脚本未被重写）——独立化。
    try {
      let dkBm = null
      try { dkBm = require('bridge') } catch (err) {}
      // v2.0.54 对齐 desktop.vue 语义：显式 dualkeyShot===true 才启动（x7p 事故定案——
      // undefined/缺键也启动的 onLaunch 分支在 dualkeyShot 未落盘前会拉起守护，且
      // 老脚本写死 event2 在 x7p 上=led_control=扫描压感触头，--grab 独占后扫描失效）。
      // 真机 Dbase 未就绪/未迁移时同样保守视为关，ensureDualkeyDaemon 稍后兜底。
      const dkLaunch = () => {
        try {
          const actualBm = (dkBm && (dkBm.default || dkBm)) || null
          let on = false
          try {
            const ds = actualBm && (actualBm.Datas || dkBm.Datas)
            const cfg = ds && typeof ds.read === 'function' ? ds.read('sys_adaptation_configs') : null
            on = !!(cfg && typeof cfg === 'object' && cfg.dualkeyShot === true)
          } catch (cfgErr) {}
          const dkShell = actualBm && (actualBm.Shell || dkBm.Shell)
          if (on) dualkeyStart(dkShell)
          else dualkeyStop(dkShell)
        } catch (dkErr) {}
      }
      if (typeof setTimeout === 'function') setTimeout(dkLaunch, 3000)
      else dkLaunch()
    } catch (err) {}
    // Rime 万象词库下载入口已移至 keyboard.vue（进入键盘页时按需下载并显示进度）
  }

  /**
   * 应用生命周期,应用启动或应用从后台切换到前台时触发
   */
  onShow() {
    super.onShow()
    notifyAppVisibility(true)
  }

  /**
   * 应用生命周期:应用退出前或者应用从前台切换到后台时触发
   */
  onHide() {
    super.onHide()
    notifyAppVisibility(false)
  }

  /**
   * 应用生命周期:应用销毁前触发
   */
  onDestroy() {
    releaseNativeBridgeResources()
    super.onDestroy()
  }
}

try {
  globalThis['window'] = {
    requestAnimationFrame,
    cancelAnimationFrame
  }
} catch (err) {
}

try {
  globalThis['process'] = {
    env: {
      NODE_ENV: 'production'
    }
  }
} catch (err) {
}

export default App
