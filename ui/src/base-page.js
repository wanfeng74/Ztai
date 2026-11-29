const DEBUG = false
function _collectFalconEventIds(name, callback)
{
  const evtList = $falcon.eventMap[name]
  if (evtList) {
    if (callback) {
      const index = evtList.findIndex(item => item.callback === callback || item.id === callback);
      if (index !== -1) {
        return [evtList[index].id]
      }
    } else {
      return evtList.map((item) => item.id)
    }
  }
  return []
}

import { AUTH_LOGIN_URL } from './res/base.js';

class PageRes extends $falcon.Page {
  constructor() {
    super()
    this.falconOnTokens = []  // [[token, name], ...]
    this.timeoutTokens = new Set()  // [token, ...]
    this.intervalTokens = new Set()  // [token, ...]
  }

  on(name, callback) {
    const token = $falcon.on(name, callback)
    this.falconOnTokens.push([token, name])
    return token
  }

  off(name, callback) {
    const falconOnTokens2 = []
    let idsWillRemoved = _collectFalconEventIds(name, callback)
    DEBUG && console.log(`idsWillRemoved ${JSON.stringify(idsWillRemoved)}`)
    idsWillRemoved = new Set(idsWillRemoved)
    for (let [token, name] of this.falconOnTokens) {
      if (idsWillRemoved.has(token)) {
        continue
      }
      falconOnTokens2.push([token, name])
    }
    this.falconOnTokens = falconOnTokens2

    $falcon.off(name, callback)
  }
  trigger(name, options) {
    $falcon.trigger(name, options)
  }
  setTimeout(func, ms) {
    const token = setTimeout(() => {
      this.timeoutTokens.delete(token)
      func()
    }, ms)
    this.timeoutTokens.add(token)
    return token
  }
  setInterval(func, ms) {
    const token = setInterval(func, ms)
    this.intervalTokens.add(token)
    return token
  }
  clearTimeout(token) {
    this.timeoutTokens.delete(token)
    clearTimeout(token)
  }
  clearInterval(token) {
    this.intervalTokens.delete(token)
    clearInterval(token)
  }
  release() {
    for (let [token, name] of this.falconOnTokens) {
      DEBUG && console.log(`release $falcon.on token ${token}`)
      $falcon.off(name, token)
    }
    this.falconOnTokens.length = 0
    for (let token of this.timeoutTokens) {
      DEBUG && console.log(`release setTimeout token ${token}`)
      clearTimeout(token)
    }
    this.timeoutTokens.clear()
    for (let token of this.intervalTokens) {
      DEBUG && console.log(`release setInterval token ${token}`)
      clearInterval(token)
    }
    this.intervalTokens.clear()
  }
}

export class BasePage extends PageRes {
  /**
   * 构造函数,页面生命周期内只执行一次
   */
  constructor() {
    super()
  }

  // some Util
  async sleep(ms) {
    return new Promise((resolve) => {
      this.setTimeout(() => {
        resolve()
      }, ms)
    })
  }

  /**
   * 自动重连逻辑：使用保存的账号密码重新登录一次
   * @returns {Promise<string|null>} 返回新的 cookie 或 null
   */
  async doAutoLogin() {
    try {
      let bridge = null;
      try { bridge = require('bridge'); } catch (e) {}
      if (!bridge && typeof globalThis.bridge !== 'undefined') bridge = globalThis.bridge;
      
      const Dbase = bridge ? (bridge.Datas || bridge.Dbase || (bridge.default && (bridge.default.Datas || bridge.default.Dbase))) : null;
      const FetchModule = bridge ? (bridge.Fetch || (bridge.default && bridge.default.Fetch)) : null;
      
      if (!Dbase || !FetchModule) return null;
      
      const session = Dbase.read('sys_login_session');
      if (!session || !session.id || !session.pw) return null;
      
      // 提取 QQ 号
      const account = String(session.id).replace('@qq.com', '').trim();
      const password = session.pw;
      
      const res = await FetchModule.fetch(AUTH_LOGIN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: account, pw: password }),
        timeout: 15,
        verifySSL: false
      });
      
      let data = null;
      try { data = res.json(); } catch(e) {
        try { data = JSON.parse(res.text()); } catch(e2) {}
      }
      
      if (data && data.code === 1 && data.cookie) {
        session.cookie = data.cookie;
        Dbase.write('sys_login_session', session);
        return data.cookie;
      }
    } catch (e) {
      console.log('[BasePage] Auto-login error:', e);
    }
    return null;
  }

  /**
   * 页面生命周期:首次启动
   * @param Object options 页面启动参数
   */
  onLoad(options) {
    super.onLoad(options)
    this.options = options
  }

  /**
   * 页面生命周期:页面重新进入
   * 其他应用或者系统通过$falcon.navTo()方法重新启动页面.可以通过这个回调拿到新启动的参数
   * @param Object options 重新启动参数
   */
  onNewOptions(options) {
    super.onNewOptions(options)
    this.options = options
    if (this.$root && this.$root.onNewOptions) {
      this.$root.onNewOptions(options)
    }
  }

  /**
   * 页面生命周期:页面进入前台
   */
  onShow() {
    super.onShow()

    //onshow以后组件才创建,可以调用组件的方法
    if (this.$root.onShow) {
      this.$root.onShow()
    }
  }

  /**
   * 页面生命周期:页面进入后台
   */
  onHide() {
    super.onHide()
    if (this.$root.onHide) {
      this.$root.onHide()
    }
  }

  /**
   * 页面生命周期:页面卸载
   */
  onUnload() {
    try {
      super.onUnload()
      if (this.$root.onUnload) {
        this.$root.onUnload()
      }
    } finally {
      if (this.release) {
        // to call PageRes release method
        this.release()
      }
    }
  }

  beforeVueInstantiate(Vue) {
    try {
      Vue.prototype.$workspace = globalThis.$workspace
      Vue.prototype.$appid = globalThis.$appid
    } catch (err) {
      DEBUG && console.log(err)
    }
  }
}
