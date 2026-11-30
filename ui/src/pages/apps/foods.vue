<template>
  <div class="page">
    <!-- 左侧图标栏（doge 风格） -->
    <div class="rail">
      <div class="rail-btn-on" v-if="view === 'shops'" @click="switchView('shops')" @tap="switchView('shops')"><image class="rail-icon" :src="require('./foods/pin.png')"></image></div>
      <div class="rail-btn" v-else @click="switchView('shops')" @tap="switchView('shops')"><image class="rail-icon" :src="require('./foods/pin.png')"></image></div>
      <div class="rail-btn" @click="refreshCurrent" @tap="refreshCurrent"><image class="rail-icon" :src="require('./foods/refresh.png')"></image></div>
      <div class="rail-btn" @click="openCartSheet" @tap="openCartSheet">
        <image class="rail-icon" :src="require('./foods/cart.png')"></image>
        <div v-if="cartCount > 0" class="rail-badge"><text class="rail-badge-txt">{{ cartCount }}</text></div>
      </div>
      <div class="rail-btn-on" v-if="view === 'settings'" @click="switchView('settings')" @tap="switchView('settings')"><image class="rail-icon" :src="require('./foods/gear.png')"></image></div>
      <div class="rail-btn" v-else @click="switchView('settings')" @tap="switchView('settings')"><image class="rail-icon" :src="require('./foods/gear.png')"></image></div>
    </div>

    <!-- 附近店铺 -->
    <div v-if="view === 'shops'" class="main">
      <div class="hdr">
        <text class="zt-brand-inline">Ztai</text>
        <text class="hdr-title">附近店铺</text>
        <text class="hdr-loc">{{ locLabel }} · {{ shops.length }}家</text>
        <div class="hdr-chip" @click="switchView('search')" @tap="switchView('search')"><text class="hdr-chip-txt">搜索</text></div>
      </div>
      <scroller class="list">
        <div v-for="(s, i) in shops" :key="i" class="shop-card" @click="openMenu(s)" @tap="openMenu(s)">
          <image class="shop-pic" :src="s.pic"></image>
          <div class="shop-info">
            <text class="shop-name">{{ s.name }}</text>
            <div class="shop-row">
              <text class="shop-score">{{ s.score > 0 ? s.score + '分' : '新店' }}</text>
              <text class="shop-dim">{{ s.month_sales_tip }}</text>
              <text class="shop-dim">{{ s.distance }}</text>
            </div>
            <div class="shop-row">
              <text class="shop-tag">{{ s.min_price }}</text>
              <text class="shop-tag">{{ s.shipping_fee }}</text>
              <text class="shop-time">{{ s.delivery_time }}</text>
            </div>
          </div>
        </div>
        <div class="list-tip"><text class="tip-txt">{{ shopsTip }}</text></div>
      </scroller>
    </div>

    <!-- 搜索 -->
    <div v-else-if="view === 'search'" class="main">
      <div class="hdr">
        <div class="search-box" @click="inputKeyword" @tap="inputKeyword"><text v-if="keyword" class="search-txt">{{ keyword }}</text><text v-else class="search-ph">点击输入店名/菜品</text></div>
        <div class="hdr-chip-pink" @click="doSearch" @tap="doSearch"><text class="hdr-chip-txt-dark">搜索</text></div>
      </div>
      <scroller class="list">
        <div v-if="suggests.length">
          <text class="sec-label">搜索联想</text>
          <div v-for="(g, i) in suggests" :key="'g' + i" class="sg-row" @click="pickSuggest(g)" @tap="pickSuggest(g)"><text class="sg-txt">{{ g }}</text></div>
        </div>
        <div v-if="searchResults.length">
          <text class="sec-label">结果</text>
          <div v-for="(s, i) in searchResults" :key="'r' + i" class="shop-card" @click="openMenu(s)" @tap="openMenu(s)">
            <image class="shop-pic" :src="s.pic"></image>
            <div class="shop-info">
              <text class="shop-name">{{ s.name }}</text>
              <div class="shop-row">
                <text class="shop-score">{{ s.score > 0 ? s.score + '分' : '新店' }}</text>
                <text class="shop-dim">{{ s.month_sales_tip }}</text>
                <text class="shop-dim">{{ s.distance }}</text>
              </div>
              <div class="shop-row">
                <text class="shop-tag">{{ s.min_price }}</text>
                <text class="shop-time">{{ s.delivery_time }}</text>
              </div>
            </div>
          </div>
        </div>
        <div class="list-tip"><text class="tip-txt">{{ searchTip }}</text></div>
      </scroller>
    </div>

    <!-- 菜单 -->
    <div v-else-if="view === 'menu'" class="main">
      <div class="hdr">
        <text class="hdr-title">{{ curShop ? curShop.name : '菜单' }}</text>
        <text class="hdr-loc" v-if="poiInfo">{{ poiInfo.min_price }}元起送 · 配送约¥{{ poiInfo.shipping_fee }} · {{ curShop.delivery_time }}</text>
        <div class="hdr-chip" @click="switchView('shops')" @tap="switchView('shops')"><text class="hdr-chip-txt">换一家</text></div>
      </div>
      <div class="menu-body">
        <scroller class="cat-col">
          <div v-for="(t, i) in menuTags" :key="i">
            <div class="cat-row-on" v-if="activeTag === t.tag" @click="pickTag(t)" @tap="pickTag(t)"><text class="cat-txt-act">{{ t.name }}</text></div>
            <div class="cat-row" v-else @click="pickTag(t)" @tap="pickTag(t)"><text class="cat-txt">{{ t.name }}</text></div>
          </div>
        </scroller>
        <scroller class="prod-col">
          <div v-for="(p, i) in menuProducts" :key="i" class="prod-row">
            <image class="prod-pic" :src="p.picture"></image>
            <div class="prod-info">
              <text class="prod-name">{{ p.name }}</text>
              <text class="prod-dim">{{ (p.month_saled_content || ('月售' + (p.month_saled || 0))) + ' ' + (p.praise_content || '') }}</text>
              <div class="prod-bottom">
                <div class="prod-price-box">
                  <text class="prod-price">¥{{ p.min_price }}</text>
                  <text v-if="p.hasOrigin" class="prod-origin">¥{{ p.originPrice }}</text>
                </div>
                <div class="add-btn" @click="tapAdd(p)" @tap="tapAdd(p)"><text class="add-txt">+</text></div>
              </div>
            </div>
          </div>
          <div class="list-tip"><text class="tip-txt">{{ menuTip }}</text></div>
        </scroller>
      </div>
      <div class="cart-bar">
        <div class="cart-left" @click="openCartSheet" @tap="openCartSheet">
          <text class="cart-count">购物车 {{ cartCount }}</text>
          <text class="cart-total">¥{{ cartTotalText }}</text>
        </div>
        <div class="cart-go" v-if="cartCount > 0 && !calcLoading" @click="doCalc()" @tap="doCalc()"><text class="cart-go-txt">去算价</text></div>
        <div class="cart-go-off" v-else><text class="cart-go-txt-dim">{{ calcLoading ? '算价中…' : '去算价' }}</text></div>
      </div>
    </div>

    <!-- 设置 -->
    <div v-else-if="view === 'settings'" class="main">
      <div class="hdr"><text class="hdr-title">设置</text></div>
      <scroller class="list pad">
        <text class="sec-label">美团 Cookie（算价/预览/地址需要；仅存本机）</text>
        <div class="cookie-box" @click="inputCookie" @tap="inputCookie"><text v-if="cookie" class="search-txt">{{ cookie.length > 90 ? cookie.slice(0, 90) + '…' : cookie }}</text><text v-else class="search-ph">点击输入完整 cookie 串</text></div>
        <div class="set-row-btns">
          <div class="set-btn-pink" @click="saveCookie" @tap="saveCookie"><text class="set-btn-txt-dark">保存</text></div>
          <div class="set-btn" @click="clearCookie" @tap="clearCookie"><text class="set-btn-txt">清除</text></div>
          <div class="set-btn" @click="loadAddresses" @tap="loadAddresses"><text class="set-btn-txt">拉取地址</text></div>
        </div>
        <text class="sec-label mt16">收货地址{{ cookie ? '' : '（需 cookie）' }}</text>
        <div v-for="(a, i) in addresses" :key="'a' + i">
          <div class="addr-card-act" v-if="chosenAddrId === a.addressId" @click="chooseAddr(a)" @tap="chooseAddr(a)">
            <text class="addr-name">{{ a.name }} {{ a.phone }}{{ a.isDefault ? ' · 默认' : '' }}</text>
            <text class="addr-txt">{{ a.poi }} {{ a.address }}</text>
          </div>
          <div class="addr-card" v-else @click="chooseAddr(a)" @tap="chooseAddr(a)">
            <text class="addr-name">{{ a.name }} {{ a.phone }}{{ a.isDefault ? ' · 默认' : '' }}</text>
            <text class="addr-txt">{{ a.poi }} {{ a.address }}</text>
          </div>
        </div>
        <div class="list-tip"><text class="tip-txt">{{ addrTip }}</text></div>
        <text class="sec-label mt16">接口</text>
        <text class="kv">{{ API_BASE }}</text>
        <text class="kv-dim">免 cookie 可逛店铺列表；菜单/算价/预览需填 cookie。无下单功能。每 IP 限 30 次/分。</text>
        <text class="sec-label mt16">日志</text>
        <text class="kv-dim">设备 {{ deviceId ? deviceId.slice(0, 18) + (deviceId.length > 18 ? '…' : '') : '未配置' }} · cookie {{ cookie ? '已填' : '未填' }}</text>
        <div class="hdr-chip" @click="clearDbg" @tap="clearDbg"><text class="hdr-chip-txt">清空日志</text></div>
        <text v-if="!dbgLines.length" class="kv-dim">（暂无请求记录）</text>
        <text v-for="(d, i) in dbgLines" :key="'d' + i" class="kv-dim">{{ d }}</text>
      </scroller>
    </div>

    <!-- 规格选择弹层 -->
    <div v-if="showSpec && specSpu" class="overlay" @click="eatEvent" @tap="eatEvent">
      <div class="sheet" @click="eatEvent" @tap="eatEvent">
        <text class="sheet-title">{{ specSpu.name }}</text>
        <div v-for="(g, gi) in specSpu.attrs" :key="gi" class="spec-group">
          <text class="spec-gname">{{ g.name }}</text>
          <div class="spec-vals">
            <div v-for="(v, vi) in g.values" :key="vi">
              <div class="spec-val-on" v-if="specChosen[gi] === v.id" @click="pickSpec(gi, v.id)" @tap="pickSpec(gi, v.id)"><text class="spec-val-txt-dark">{{ v.value }}</text></div>
              <div class="spec-val" v-else @click="pickSpec(gi, v.id)" @tap="pickSpec(gi, v.id)"><text class="spec-val-txt">{{ v.value }}</text></div>
            </div>
          </div>
        </div>
        <div class="sheet-foot">
          <text class="sheet-price">¥{{ specPrice }}</text>
          <div class="foot-btns">
            <div class="mini-btn mgr" @click="closeSpec" @tap="closeSpec"><text class="mini-btn-txt">关闭</text></div>
            <div class="cart-go" @click="confirmSpec" @tap="confirmSpec"><text class="cart-go-txt">加入购物车</text></div>
          </div>
        </div>
      </div>
    </div>

    <!-- 购物车抽屉 -->
    <div v-if="showCart" class="overlay" @click="eatEvent" @tap="eatEvent">
      <div class="sheet-tall" @click="eatEvent" @tap="eatEvent">
        <div class="sheet-head">
          <text class="sheet-title">购物车（{{ cartCount }}）</text>
          <div class="mini-btn mgr" @click="clearCart" @tap="clearCart"><text class="mini-btn-txt">清空</text></div>
          <div class="mini-btn" @click="closeCartSheet" @tap="closeCartSheet"><text class="mini-btn-txt">关闭</text></div>
        </div>
        <scroller class="cart-scroll">
          <div v-for="(c, i) in cart" :key="'c' + i" class="cart-row">
            <div class="cart-mid">
              <text class="cart-name">{{ c.name }}{{ c.specName ? ' · ' + c.specName : '' }}</text>
              <text class="cart-price">¥{{ c.price }}</text>
            </div>
            <div class="stepper">
              <div class="step-btn" @click="decCart(i)" @tap="decCart(i)"><text class="step-txt">−</text></div>
              <text class="step-num">{{ c.count }}</text>
              <div class="step-btn" @click="incCart(i)" @tap="incCart(i)"><text class="step-txt">+</text></div>
            </div>
          </div>
        </scroller>
        <div class="sheet-foot">
          <text class="sheet-price">合计 ¥{{ cartTotalText }}</text>
          <div class="cart-go" v-if="cartCount > 0 && !calcLoading" @click="doCalc(true)" @tap="doCalc(true)"><text class="cart-go-txt">去算价</text></div>
          <div class="cart-go-off" v-else><text class="cart-go-txt-dim">{{ calcLoading ? '算价中…' : '去算价' }}</text></div>
        </div>
      </div>
    </div>

    <!-- 算价/预览结果 -->
    <div v-if="showCalc" class="overlay" @click="eatEvent" @tap="eatEvent">
      <div class="sheet-tall" @click="eatEvent" @tap="eatEvent">
        <div class="sheet-head"><text class="sheet-title">结算预览</text><div class="mini-btn" @click="closeCalc" @tap="closeCalc"><text class="mini-btn-txt">关闭</text></div></div>
        <scroller class="cart-scroll">
          <text v-if="calcError" class="calc-err">{{ calcError }}</text>
          <div v-if="calcResult">
            <div class="calc-line-big"><text class="calc-k">应付</text><text class="calc-v-pink">¥{{ calcResult.total_price }}</text></div>
            <div class="calc-line"><text class="calc-k">原价</text><text class="calc-v">¥{{ calcResult.origin_total_price }}</text></div>
            <div class="calc-line" v-if="calcResult.discount_price > 0"><text class="calc-k">已优惠</text><text class="calc-v">-¥{{ calcResult.discount_price }}</text></div>
            <div class="calc-line"><text class="calc-k">配送费</text><text class="calc-v">{{ calcResult.shipping_fee_tip }}</text></div>
            <div class="calc-line" v-if="calcTip"><text class="calc-k">提示</text><text class="calc-v-dim">{{ calcTip }}</text></div>
            <text class="sec-label mt16">明细</text>
            <div v-for="(box, bi) in calcCartList" :key="'b' + bi">
              <div v-for="(it, ii) in box.product_list" :key="'i' + ii" class="calc-line"><text class="calc-k">{{ it.name }}</text><text class="calc-v">x{{ it.count }} ¥{{ it.total_price }}</text></div>
            </div>
            <text class="kv dim mt16">预览仅展示金额，不构成下单。</text>
          </div>
        </scroller>
      </div>
    </div>

    <!-- 底部 toast -->
    <div v-if="toastText" class="toast"><text class="toast-txt">{{ toastText }}</text></div>
  </div>
</template>

<script>
import { openKeyboard } from '../../res/base.js'
import { nearbyShops, ipLocate } from '../../res/mtwaimai.js'

export default {
  name: 'foods',
  data () {
    return {
      view: 'shops',
      API_BASE: 'http://loli.tesbin.top:64',
      // 定位坐标（GCJ02 十进制度）：locate() 自动定位成功后覆盖；默认北京中心兜底
      lat: 39.923889,
      lng: 116.5275,
      locLabel: '定位中…',
      locLoading: false,
      shops: [],
      shopsTip: '附近店铺',
      keyword: '',
      suggests: [],
      searchResults: [],
      searchTip: '搜索',
      curShop: null,
      poiInfo: null,
      activeTag: null,
      menuTags: [],
      menuProducts: [],
      menuLoading: false,
      menuTip: '菜单',
      cookie: '',
      deviceId: '',
      // 调试轨迹（设置页展示）：直连/中转各阶段的耗时与结果，定位「服务端成功但页面失败」
      dbgLines: [],
      addresses: [],
      chosenAddrId: null,
      addrTip: '地址',
      cart: [],
      showSpec: false,
      specSpu: null,
      specChosen: [],
      specPrice: '0',
      showCart: false,
      showCalc: false,
      calcLoading: false,
      calcError: '',
      calcResult: null,
      calcCartList: [],
      calcCbInfo: '',
      toastText: '',
      toastTimer: null,
      lastCalcAt: 0,
      calcTip: '',
      calcItems: [],
      Bridge: null,
      Fetch: null,
      Dbase: null
    }
  },
  computed: {
    cartCount () {
      return this.cart.reduce((s, c) => s + (c.count || 0), 0)
    },
    cartTotalText () {
      return this.cart.reduce((s, c) => s + ((c.price || 0) * (c.count || 0)), 0).toFixed(2)
    }
  },
  mounted () {
    this.initBridge()
    this.loadCookie()
    this.loadDeviceId()
    this.dbg('启动 dev=' + (this.deviceId ? String(this.deviceId).slice(0, 14) + '…' : '无') + ' cookie=' + (this.cookie ? '有' : '无') + ' bridge=' + (this.Fetch ? '有' : '无'))
    this.locate().then(() => this.loadShops())
  },
  methods: {
    // 调试轨迹：最多留 40 条，时间戳+耗时+结论（设置页可见）
    dbg (line) {
      var t = new Date()
      var hh = ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2) + ':' + ('0' + t.getSeconds()).slice(-2)
      this.dbgLines.unshift('[' + hh + '] ' + line)
      if (this.dbgLines.length > 40) this.dbgLines.length = 40
    },
    clearDbg () { this.dbgLines = [] },
    initBridge () {
      if (this.Fetch && this.Dbase) return
      let M = null
      try { M = require('bridge') } catch (e) {}
      if (!M && typeof bridge !== 'undefined') M = bridge
      if (M) {
        const actualM = M.default ? M.default : M
        this.Bridge = actualM
        this.Fetch = actualM.Fetch || M.Fetch || null
        this.Dbase = actualM.Datas || actualM.Dbase || M.Datas || M.Dbase || null
      }
    },
    eatEvent () {},
    parseOrRaw (t) {
      if (typeof t !== 'string') return null
      try { return JSON.parse(t) } catch (e) { return { raw: t } }
    },
    plainTip (v) {
      let s = ''
      if (typeof v === 'string') s = v
      else if (v && typeof v === 'object') { try { s = JSON.stringify(v) } catch (e) { s = '' } }
      if (typeof s === 'string' && s.indexOf('{') === 0) {
        try {
          const o = JSON.parse(s)
          const cand = (o && (o.tip || o.content || o.text || (o.header_v2 && (o.header_v2.tip_text || o.header_v2.tip)))) || ''
          if (typeof cand === 'string' && cand) s = cand
        } catch (e) {}
      }
      s = String(s).replace(/\s+/g, ' ').trim()
      return s.length > 80 ? s.slice(0, 80) + '…' : s
    },
    toast (txt) {
      this.toastText = txt
      if (this.toastTimer) clearTimeout(this.toastTimer)
      this.toastTimer = setTimeout(() => { this.toastText = '' }, 1800)
    },
    readCookie () {
      if (!this.Dbase) return ''
      try {
        const v = this.Dbase.read('foods_cookie')
        if (typeof v === 'string') return v
        if (v && typeof v === 'object') return String(v.value || v.text || '')
        return ''
      } catch (e) { return '' }
    },
    loadCookie () {
      let v = ''
      try { v = this.readCookie() || '' } catch (e) { v = '' }
      if (typeof v !== 'string') v = ''
      this.cookie = v
    },
    async inputCookie () {
      try {
        const v = await openKeyboard(this.cookie || '')
        if (v === null) return
        this.cookie = v
      } catch (e) { this.toast('输入取消') }
    },
    saveCookie () {
      if (!this.Dbase) { this.toast('本机暂不可存'); return }
      try { this.Dbase.write('foods_cookie', this.cookie); this.toast('已保存') } catch (e) { this.toast('保存失败') }
    },
    clearCookie () {
      this.cookie = ''
      if (this.Dbase) { try { this.Dbase.write('foods_cookie', '') } catch (e) {} }
      this.toast('已清除')
    },
    // 设备号（chaty 身份）：中转据此把上游请求经本设备出口执行（流量代理）。
    // cookie 登录时必须发 wsToken（ck-…）——本 app 的会话按它索引；发 transportMac
    // 会命中同机正太云 app 的 MAC 会话（旧构建，不应答代理任务 → 504）
    loadDeviceId () {
      if (!this.Dbase) return
      try {
        const raw = this.Dbase.read('chaty_ws_config')
        const cfg = typeof raw === 'string' ? JSON.parse(raw) : (raw || {})
        const tok = String(cfg.wsToken || '')
        if (tok.indexOf('ck-') === 0) { this.deviceId = tok; return }
        this.deviceId = String(cfg.transportMac || cfg.selfId || '')
      } catch (e) { this.deviceId = '' }
    },
    headers (noCookie) {
      const h = {}
      if (!noCookie && this.cookie) h['X-MT-Cookie'] = this.cookie
      if (this.deviceId) h['X-Device-Id'] = this.deviceId
      return h
    },
    async fetch (path, opts = {}, noCookie) {
      const url = this.API_BASE + path
      if (!this.Fetch) this.initBridge()
      if (!this.Fetch) { this.toast('网络模块未就绪'); return null }
      this.loadDeviceId() // 每次请求前重读：挂载时 chaty 可能尚未 auth 完，配置是后来才写入的
      const tag = (opts.method || 'GET') + ' ' + String(path).split('?')[0]
      const t0 = Date.now()
      try {
        const res = await this.Fetch.fetch(url, {
          method: opts.method || 'GET',
          headers: Object.assign({ 'Accept': 'application/json' }, this.headers(!!noCookie), opts.headers || {}),
          body: opts.body || '',
          // 老固件笔 CA 库普遍缺/旧，https 校验必失败（chaty WS 同样传 false）；
          // 默认 55s 覆盖中转常规链路；店铺列表冷链路更久由调用方传 95
          verifySSL: false,
          timeout: opts.timeout || 55
        })
        const data = await this.resText(res)
        const ms = Date.now() - t0
        const st = (res && (res.status || res.statusCode)) || (res && res.ok ? 200 : '?')
        if (data && String(data.code) === '0') {
          this.dbg('OK ' + tag + ' ' + ms + 'ms')
        } else if (data && data.raw) {
          this.dbg('ERR ' + tag + ' ' + ms + 'ms http=' + st + ' 非JSON:' + String(data.raw).replace(/\s+/g, ' ').slice(0, 40))
        } else if (data) {
          this.dbg('ERR ' + tag + ' ' + ms + 'ms http=' + st + ' code=' + data.code + ' msg=' + String(data.msg || '').slice(0, 40))
        } else {
          this.dbg('ERR ' + tag + ' ' + ms + 'ms http=' + st + ' 无响应体(res=' + (res ? '有' : 'null') + ')')
        }
        return data
      } catch (e) {
        this.dbg('ERR ' + tag + ' ' + (Date.now() - t0) + 'ms 异常:' + String(e && e.message || e).slice(0, 60))
        this.toast('请求失败')
        return null
      }
    },
    resText (res) {
      // bridge（jsapi Fetch.cpp）的 text() 是【同步】返回 _body 字符串，不是 Promise——
      // 旧写法 res.text().then(...) 在字符串上取 .then 直接抛 TypeError，导致
      // 「服务端 200 成功、页面却报无响应」（2026-09-11 真机日志实锤）。两种形状都兼容：
      if (!res) return Promise.resolve(null)
      if (typeof res === 'string') return Promise.resolve(this.parseOrRaw(res))
      if (res.data && typeof res.data === 'object') return Promise.resolve(this.parseOrRaw(JSON.stringify(res.data)))
      if (typeof res.text === 'function') {
        const t = res.text()
        if (t && typeof t.then === 'function') return t.then(x => this.parseOrRaw(x)).catch(() => null)
        return Promise.resolve(this.parseOrRaw(t))
      }
      const text = res._body || res.body || (typeof res.data === 'string' ? res.data : '') || res.text || ''
      return Promise.resolve(this.parseOrRaw(text))
    },
    // 自动定位：笔直连 mars IP 定位（匿名）→ 中转经笔出口定位 → 默认坐标兜底。
    // mars 返回 GCJ02 + 省市区，accuracy 百米级（WiFi 库），对选店足够。
    // 两条路径独立：直连走 bridge Fetch，中转走 chaty WS——一个挂另一个还能用
    async locate () {
      try {
        const r = await ipLocate(this.mtFetchText.bind(this))
        this.lat = r.lat
        this.lng = r.lng
        this.locLabel = r.label || '已定位'
        this.dbg('定位OK ' + this.locLabel + ' acc=' + r.accuracy + ' ' + r.lat + ',' + r.lng)
        return
      } catch (e) {
        this.dbg('直连定位失败 ' + String(e && e.message || e).slice(0, 40))
      }
      const data = await this.fetch('/api/locate', {}, true)
      if (data && String(data.code) === '0' && data.data && data.data.lat) {
        this.lat = data.data.lat
        this.lng = data.data.lng
        this.locLabel = data.data.label || '已定位'
        this.dbg('定位OK(中转) ' + this.locLabel + ' ' + this.lat + ',' + this.lng)
      } else {
        this.locLabel = '定位失败·默认北京'
        this.dbg('定位失败，用默认坐标 ' + this.lat + ',' + this.lng)
      }
    },
    // 直连适配：bridge Fetch → 原始响应文本（供 mtwaimai.js 直连美团用）
    async mtFetchText (url, opts) {
      if (!this.Fetch) this.initBridge()
      if (!this.Fetch) throw new Error('网络模块未就绪')
      const res = await this.Fetch.fetch(url, {
        method: (opts && opts.method) || 'GET',
        headers: (opts && opts.headers) || {},
        body: (opts && opts.body) || '',
        // 同 fetch()：老固件 CA 库验不过美团证书链，直连路径必须关校验
        verifySSL: false,
        timeout: (opts && opts.timeout) || 30
      })
      if (!res) return ''
      if (typeof res.text === 'function') return await res.text()
      if (typeof res.text === 'string') return res.text
      if (typeof res.body === 'string') return res.body
      if (res.data && typeof res.data === 'object') return JSON.stringify(res.data)
      return String(res.data || '')
    },
    async loadShops () {
      // 直连优先：设备端 H5guard 签名直调美团（不走中转）；失败自动回退中转。
      // 直连超时压到 8s——它只是快路径，失败是常态（笔上签名环境不稳），别拖累中转
      const t0 = Date.now()
      try {
        const self = this
        const ft = function (u, o) { return self.mtFetchText(u, Object.assign({}, o, { timeout: 8 })) }
        const list = await nearbyShops(ft, this.lat, this.lng, 20)
        if (list && list.length) {
          this.shops = list
          this.shopsTip = '共 ' + this.shops.length + ' 家（直连）'
          this.dbg('直连成功 ' + list.length + '家 ' + (Date.now() - t0) + 'ms')
          return
        }
        this.dbg('直连空结果 ' + (Date.now() - t0) + 'ms')
      } catch (e) { this.dbg('直连失败 ' + (Date.now() - t0) + 'ms ' + String(e && e.message || e).slice(0, 50)) }
      await this.loadShopsRelay()
    },
    async loadShopsRelay () {
      const t0 = Date.now()
      // 冷链路（浏览器签名→派发设备执行→回传）可达 40~60s+，55s 会截断在边界上：
      // 服务端日志显示 200 成功、app 侧却超时弹失败（2026-09-11 实测）。放宽到 95s
      const data = await this.fetch('/api/shops?lat=' + this.lat + '&lng=' + this.lng + '&page=1', { timeout: 95 }, true)
      let list = (data && String(data.code) === '0') ? data.data : null
      if (list && !Array.isArray(list) && Array.isArray(list.shops)) list = list.shops
      if (Array.isArray(list)) {
        this.shops = list.map(s => ({
          name: s.name || '未命名',
          pic: s.pic || '',
          score: typeof s.score === 'number' ? s.score : 0,
          month_sales_tip: s.month_sales_tip || (s.month_sales || ''),
          distance: s.distance || '',
          min_price: s.min_price || '',
          shipping_fee: s.shipping_fee || '',
          delivery_time: s.delivery_time || '',
          poi_id_str: s.poi_id_str || s.poiId || ''
        }))
        if (this.locLabel === '定位中…') this.locLabel = '已定位'
        this.shopsTip = '共 ' + this.shops.length + ' 家'
        this.dbg('中转成功 ' + this.shops.length + '家 ' + (Date.now() - t0) + 'ms dev=' + (this.deviceId ? String(this.deviceId).slice(0, 12) : '无'))
      } else {
        // 定位标签只在成功时写入；失败时同步翻转为「定位失败」，避免页头永远停在「定位中…」
        if (this.locLabel === '定位中…') this.locLabel = '定位失败'
        let why = ''
        if (!data) why = '：无响应/超时(' + (Date.now() - t0) + 'ms)'
        else if (data.raw) why = '：响应非JSON ' + String(data.raw).replace(/\s+/g, ' ').slice(0, 30)
        else if (data.msg) why = '：' + String(data.msg).slice(0, 40)
        else why = '：code=' + String(data.code)
        this.shopsTip = '店铺加载失败' + why
      }
    },
    openMenu (s) {
      this.curShop = s
      this.view = 'menu'
      this.poiInfo = null
      this.menuProducts = []
      this.menuTags = []
      this.cart = []
      this.loadMenu(s.poi_id_str)
    },
    async loadMenu (poiId) {
      if (!poiId) { this.menuTip = '无店铺ID'; return }
      this.menuLoading = true
      this.menuTip = '菜单加载中…'
      const data = await this.fetch('/api/menu?poi_id_str=' + encodeURIComponent(poiId))
      this.menuLoading = false
      if (data && String(data.code) === '0') {
        this.poiInfo = data.data || {}
        const tags = (data.data && data.data.food_spu_tags) || []
        this.menuTags = tags.map(t => ({ name: t.name || t.tag || '分类', tag: t.tag || '' }))
        if (this.menuTags.length) {
          this.activeTag = this.menuTags[0].tag
          this.loadMenuProducts(poiId, this.activeTag)
        }
      } else {
        this.menuTip = '菜单加载失败' + (data ? (data.raw ? '：响应非JSON' : ((data.msg ? '：' + String(data.msg).slice(0, 40) : '：code=' + data.code))) : '：无响应/超时')
      }
    },
    async loadMenuProducts (poiId, tag) {
      this.menuTip = '商品加载中…'
      const data = await this.fetch('/api/menu_products?poi_id_str=' + encodeURIComponent(poiId) + '&tag=' + encodeURIComponent(tag || ''))
      if (data && String(data.code) === '0') {
        let plist = data.data
        if (plist && !Array.isArray(plist)) plist = plist.spu_list || plist.list || []
        const list = Array.isArray(plist) ? plist : []
        this.menuProducts = list.map(p => {
          const sku = (p.skus && p.skus[0]) || {}
          return {
            name: p.name || '未命名',
            picture: p.picture || '',
            min_price: typeof sku.price === 'number' ? sku.price : (p.min_price || ''),
            hasOrigin: !!(sku && typeof sku.origin_price === 'number' && typeof sku.price === 'number' && sku.origin_price > sku.price),
            originPrice: (sku && typeof sku.origin_price === 'number') ? sku.origin_price : '',
            skus: p.skus || [],
            attrs: p.attrs || [],
            month_saled: p.month_saled || 0,
            month_saled_content: p.month_saled_content || '',
            praise_content: p.praise_content || ''
          }
        })
        this.menuTip = '共 ' + this.menuProducts.length + ' 个商品'
      } else {
        this.menuTip = '商品加载失败' + (data ? (data.raw ? '：响应非JSON' : ((data.msg ? '：' + String(data.msg).slice(0, 40) : '：code=' + data.code))) : '：无响应/超时')
      }
    },
    pickTag (t) {
      this.activeTag = t.tag
      this.loadMenuProducts(this.curShop && this.curShop.poi_id_str, t.tag)
    },
    tapAdd (p) {
      if (!p || !p.attrs || !p.attrs.length) {
        this.cart.push({
          name: p.name,
          price: typeof p.min_price === 'number' ? p.min_price : 0,
          count: 1,
          specName: '',
          skuId: (p.skus && p.skus[0] && p.skus[0].sku_id) || (p.skus && p.skus[0] && p.skus[0].id) || '',
          attr_ids: []
        })
        this.toast('已加入')
        return
      }
      this.specSpu = p
      this.specChosen = []
      for (let i = 0; i < p.attrs.length; i++) this.specChosen.push('')
      this.specPrice = typeof p.min_price === 'number' ? p.min_price.toFixed(2) : '0.00'
      this.showSpec = true
    },
    pickSpec (gi, id) {
      this.specChosen.splice(gi, 1, id)
      this.specPrice = this.estimateSpecPrice()
    },
    estimateSpecPrice () {
      const p = this.specSpu
      if (!p || !p.skus || !p.skus.length) return '0.00'
      if (p.skus.length === 1) return typeof p.skus[0].price === 'number' ? p.skus[0].price.toFixed(2) : '0.00'
      const ids = this.specChosen.filter(Boolean)
      if (!ids.length) return typeof p.min_price === 'number' ? p.min_price.toFixed(2) : '0.00'
      const hit = p.skus.find(s => {
        const a = Array.isArray(s.attr_ids) ? s.attr_ids : []
        return ids.every(x => a.includes(x))
      })
      return hit && typeof hit.price === 'number' ? hit.price.toFixed(2) : (typeof p.min_price === 'number' ? p.min_price.toFixed(2) : '0.00')
    },
    confirmSpec () {
      const p = this.specSpu
      const sku = p && p.skus && p.skus[0] ? p.skus[0] : {}
      let chosenSku = sku
      if (p && p.skus && p.skus.length > 1) {
        const ids = this.specChosen.filter(Boolean)
        const hit = p.skus.find(s => ids.every(x => (s.attr_ids || []).includes(x)))
        if (hit) chosenSku = hit
      }
      const specName = (this.specChosen || []).map((id, idx) => {
        const g = (p.attrs || [])[idx]
        const v = g && g.values ? g.values.find(x => x.id === id) : null
        return v ? v.value : ''
      }).filter(Boolean).join(' ')
      this.cart.push({
        name: p.name,
        price: typeof (chosenSku.price || p.min_price) === 'number' ? (chosenSku.price || p.min_price) : 0,
        count: 1,
        specName: specName,
        skuId: chosenSku.sku_id || chosenSku.id || '',
        attr_ids: chosenSku.attr_ids || (this.specChosen || [])
      })
      this.showSpec = false
      this.specSpu = null
      this.toast('已加入')
    },
    closeSpec () {
      this.showSpec = false
      this.specSpu = null
    },
    decCart (i) {
      const c = this.cart[i]
      if (!c) return
      c.count = Math.max(0, (c.count || 1) - 1)
      if (c.count === 0) this.cart.splice(i, 1)
    },
    incCart (i) {
      const c = this.cart[i]
      if (c) c.count = (c.count || 1) + 1
    },
    clearCart () {
      this.cart = []
      this.showCart = false
    },
    openCartSheet () {
      if (this.view !== 'menu') { this.toast('先进入店铺菜单'); return }
      this.showCart = true
    },
    closeCartSheet () {
      this.showCart = false
    },
    async doCalc (open) {
      if (!this.cart.length) { this.toast('购物车为空'); return }
      if (!this.curShop || !this.curShop.poi_id_str) { this.toast('缺少店铺'); return }
      if (!this.chosenAddrId) { this.toast('请先选地址'); return }
      this.showCart = false
      this.calcLoading = true
      this.calcError = ''
      this.calcResult = null
      this.calcCartList = []
      const addr = this.addresses.find(a => a.addressId === this.chosenAddrId) || {}
      const shipping_fee = (this.poiInfo && this.poiInfo.shipping_fee !== undefined && this.poiInfo.shipping_fee !== null) ? Number(this.poiInfo.shipping_fee) || 0 : 0
      const min_price = (this.poiInfo && this.poiInfo.min_price !== undefined && this.poiInfo.min_price !== null) ? Number(this.poiInfo.min_price) || 0 : 0
      const products = this.cart.map(c => ({
        skuId: c.skuId || '',
        id: c.skuId || '',
        count: Math.max(1, c.count || 1),
        attr_ids: Array.isArray(c.attr_ids) ? c.attr_ids : []
      }))
      const body = {
        poi_id_str: String(this.curShop.poi_id_str),
        shipping_fee,
        min_price,
        products
      }
      const r1 = await this.fetch('/api/calc', { method: 'POST', body: JSON.stringify(body), timeout: 60 })
      let cb = ''
      if (r1 && String(r1.code) === '0') {
        cb = (r1.data && r1.data.activity_callback_Info) || ''
      } else {
        this.calcError = '算价失败' + ((r1 && r1.msg) ? (': ' + r1.msg) : '')
      }
      const foodlist = products.map(p => ({
        skuId: p.skuId,
        id: p.id,
        count: p.count,
        attr_ids: p.attr_ids
      }))
      const r2 = await this.fetch('/api/preview', { method: 'POST', body: JSON.stringify({ poi_id_str: String(this.curShop.poi_id_str), foodlist, callback_info: cb, address_id: String(this.chosenAddrId), lat: addr.lat || '', lng: addr.lng || '' }), timeout: 60 })
      if (r2 && String(r2.code) === '0') {
        this.calcResult = r2.data || {}
        this.calcCartList = this.calcResult.product_list ? [this.calcResult] : []
        this.calcItems = Array.isArray(this.calcResult.product_list) ? this.calcResult.product_list : []
        let tt = ''
        const ti = this.calcResult.tip_info
        if (ti && typeof ti === 'object') tt = this.plainTip(ti.tip_text || ti)
        this.calcTip = tt
      } else {
        this.calcError = '预览失败' + ((r2 && r2.msg) ? (': ' + r2.msg) : '')
      }
      this.calcLoading = false
      if (open) this.showCalc = true
    },
    closeCalc () {
      this.showCalc = false
    },
    async loadAddresses () {
      if (!this.cookie) { this.toast('需先填 cookie'); return }
      const data = await this.fetch('/api/addresses', {}, false)
      if (data && String(data.code) === '0') {
        this.addresses = (data.data || []).map(a => ({
          addressId: String(a.addressId || a.id || ''),
          name: a.name || '',
          phone: a.phone || '',
          poi: a.poi || '',
          address: a.address || '',
          lat: typeof a.lat === 'number' ? a.lat : '',
          lng: typeof a.lng === 'number' ? a.lng : '',
          isDefault: !!a.isDefault
        }))
        const def = this.addresses.find(a => a.isDefault)
        this.chosenAddrId = def ? def.addressId : (this.addresses[0] && this.addresses[0].addressId) || ''
        this.addrTip = '共 ' + this.addresses.length + ' 个地址'
      } else {
        this.addrTip = '地址加载失败' + (data ? (data.raw ? '：响应非JSON' : ((data.msg ? '：' + data.msg : '：code=' + data.code))) : '：无响应/超时')
      }
    },
    chooseAddr (a) {
      this.chosenAddrId = a.addressId
    },
    async inputKeyword () {
      try {
        const v = await openKeyboard(this.keyword || '')
        if (v === null) return
        this.keyword = v
        await this.doSearch()
      } catch (e) { this.toast('输入取消') }
    },
    async doSearch () {
      if (!this.keyword) { this.toast('请输入'); return }
      this.searchTip = '搜索中…'
      // 搜索接口被美团按路径封禁，服务端已换成降级链路（maf POI→shopList→店名匹配）：
      // 冷引擎首搜可能 15~30s，超时给足
      const r1 = await this.fetch('/api/suggest?keyword=' + encodeURIComponent(this.keyword) + '&lat=' + this.lat + '&lng=' + this.lng, {}, true)
      if (r1 && String(r1.code) === '0') {
        let sd = r1.data
        if (sd && !Array.isArray(sd) && (sd.words || sd.terms)) sd = sd.words || sd.terms
        this.suggests = Array.isArray(sd) ? sd.map(g => typeof g === 'string' ? g : ((g && (g.word || g.keyword || g.name)) || '')).filter(Boolean) : []
      }
      const r2 = await this.fetch('/api/search?keyword=' + encodeURIComponent(this.keyword) + '&lat=' + this.lat + '&lng=' + this.lng, { timeout: 90 }, true)
      if (r2 && String(r2.code) === '0') {
        let rd = r2.data
        let lst = Array.isArray(rd) ? rd : ((rd && (rd.poi_list || rd.shops)) || [])
        this.searchResults = (Array.isArray(lst) ? lst : []).map(s => ({
          name: s.name || '未命名',
          pic: s.pic || '',
          score: typeof s.score === 'number' ? s.score : 0,
          month_sales_tip: s.month_sales_tip || (s.month_sales || ''),
          distance: s.distance || '',
          min_price: s.min_price || '',
          shipping_fee: s.shipping_fee || '',
          delivery_time: s.delivery_time || '',
          poi_id_str: s.poi_id_str || s.poiId || ''
        }))
        this.searchTip = this.searchResults.length
          ? '共 ' + this.searchResults.length + ' 个结果（附近匹配）'
          : '无匹配店铺，换个词试试'
      } else {
        this.searchTip = '搜索失败' + (r2 ? (r2.raw ? '：响应非JSON' : ((r2.msg ? '：' + String(r2.msg).slice(0, 40) : '：code=' + r2.code))) : '：无响应/超时')
      }
    },
    pickSuggest (g) {
      this.keyword = g
      this.doSearch()
    },
    switchView (v) {
      this.view = v
      if (v === 'search') { this.keyword = ''; this.suggests = []; this.searchResults = []; this.searchTip = '搜索' }
      if (v === 'shops') { this.shopsTip = '共 ' + this.shops.length + ' 家' }
      if (v === 'settings') { this.addrTip = '地址' }
    },
    refreshCurrent () {
      if (this.view === 'shops') { this.loadShops() }
      if (this.view === 'menu' && this.curShop) { this.loadMenu(this.curShop.poi_id_str) }
      this.toast('刷新')
    }
  }
}
</script>

<style>
.page { width: 960px; height: 540px; background-color: #070B14; background-image: linear-gradient(160deg, #0A1224 0%, #0C2030 55%, #123A45 100%); flex-direction: row; }
.rail { width: 86px; background-color: #0f1113; border-right-width: 1px; border-right-color: #16203A; align-items: center; padding-top: 12px; padding-bottom: 12px; }
.rail-btn { width: 64px; height: 64px; justify-content: center; align-items: center; margin-bottom: 14px; border-radius: 18px; background-color: transparent; }
.rail-btn-on { width: 64px; height: 64px; justify-content: center; align-items: center; margin-bottom: 14px; border-radius: 18px; background-color: rgba(255, 143, 158, 0.16); }
.rail-btn-on:active { opacity: 0.78; }
.rail-btn:active { opacity: 0.78; }
.rail-icon { width: 30px; height: 30px; }
.rail-badge { position: absolute; top: 6px; right: 6px; min-width: 20px; height: 20px; border-radius: 14px; background-color: #FF9FB0; justify-content: center; align-items: center; padding-left: 6px; padding-right: 6px; }
.rail-badge-txt { color: #000000; font-size: 12px; font-weight: 700; }
.main { flex: 1; min-width: 0; padding: 18px 22px; }
.hdr { flex-direction: row; align-items: center; margin-bottom: 12px; }
.hdr-title { color: #F7FAFF; font-size: 22px; font-weight: 700; margin-right: 10px; letter-spacing: 1px;}
.hdr-loc { color: #8C9AB4; font-size: 12px; margin-right: 10px; }
.hdr-chip { height: 32px; padding-left: 14px; padding-right: 14px; border-radius: 18px; background-color: #16203A; justify-content: center; align-items: center; margin-left: auto; }
.hdr-chip-pink { height: 32px; padding-left: 14px; padding-right: 14px; border-radius: 18px; background-color: #FF9FB0; justify-content: center; align-items: center; margin-left: auto; }
.hdr-chip-txt { color: #F7FAFF; font-size: 13px; font-weight: 600; }
.hdr-chip-txt-dark { color: #000000; }
.list { flex: 1; }
.shop-card { flex-direction: row; background-color: #0f1113; border-radius: 18px; padding: 10px; margin-bottom: 10px; }
.shop-pic { width: 110px; height: 82px; border-radius: 14px; background-color: #16203A; margin-right: 12px; }
.shop-info { flex: 1; min-width: 0; }
.shop-name { color: #F7FAFF; font-size: 15px; font-weight: 600; margin-bottom: 6px; }
.shop-row { flex-direction: row; align-items: center; margin-bottom: 4px; }
.shop-score { color: #FF9FB0; font-size: 12px; font-weight: 700; margin-right: 8px; }
.shop-dim { color: #8C9AB4; font-size: 11px; margin-right: 8px; }
.shop-tag { color: #8C9AB4; font-size: 11px; margin-right: 8px; }
.shop-time { color: #8C9AB4; font-size: 11px; margin-left: auto; }
.list-tip { padding: 10px 4px; align-items: center; }
.tip-txt { color: #6e6e73; font-size: 12px; }
.sec-label { color: #8C9AB4; font-size: 12px; font-weight: 600; margin-bottom: 8px; }
.mt16 { margin-top: 16px; }
.kv { color: #b0b0b5; font-size: 12px; margin-bottom: 4px; }
.kv-dim { color: #6e6e73; font-size: 12px; margin-bottom: 4px; }
.sg-row { height: 44px; padding-left: 12px; padding-right: 12px; border-radius: 14px; background-color: #0f1113; margin-bottom: 6px; justify-content: center; align-items: center; }
.sg-txt { color: #F7FAFF; font-size: 14px; }
.search-box { flex: 1; height: 44px; padding-left: 14px; padding-right: 14px; border-radius: 14px; background-color: #0f1113; justify-content: center; margin-right: 10px; }
.search-txt { color: #F7FAFF; font-size: 14px; }
.search-ph { color: #6e6e73; font-size: 14px; }
.menu-body { flex: 1; flex-direction: row; min-height: 0; }
.cat-col { width: 130px; background-color: #0b0c0e; border-radius: 14px; margin-right: 10px; padding-top: 6px; padding-bottom: 6px; }
.cat-row { height: 54px; padding-left: 10px; padding-right: 10px; justify-content: center; align-items: center; border-left-width: 3px; border-left-color: transparent; }
.cat-row-on { height: 54px; padding-left: 10px; padding-right: 10px; justify-content: center; align-items: center; border-left-width: 3px; border-left-color: #FF9FB0; background-color: rgba(255, 143, 158, 0.08); }
.cat-txt { color: #8C9AB4; font-size: 13px; font-weight: 500; text-align: center; }
.cat-txt-act { color: #F7FAFF; font-weight: 700; }
.prod-col { flex: 1; }
.prod-row { flex-direction: row; background-color: #0f1113; border-radius: 14px; padding: 10px; margin-bottom: 10px; }
.prod-pic { width: 96px; height: 72px; border-radius: 14px; background-color: #16203A; margin-right: 10px; }
.prod-info { flex: 1; min-width: 0; }
.prod-name { color: #F7FAFF; font-size: 14px; font-weight: 600; margin-bottom: 4px; }
.prod-dim { color: #8C9AB4; font-size: 11px; margin-bottom: 8px; }
.prod-bottom { flex-direction: row; align-items: center; justify-content: space-between; }
.prod-price-box { flex-direction: row; align-items: center; }
.prod-price { color: #FF9FB0; font-size: 16px; font-weight: 700; margin-right: 8px; }
.prod-origin { color: #6e6e73; font-size: 12px; text-decoration: line-through; }
.add-btn { width: 32px; height: 32px; border-radius: 18px; background-color: #FF9FB0; justify-content: center; align-items: center; }
.add-txt { color: #000000; font-size: 18px; font-weight: 700; }
.cart-bar { position: absolute; left: 0; right: 0; bottom: 0; height: 64px; background-color: #0b0c0e; border-top-width: 1px; border-top-color: #16203A; flex-direction: row; align-items: center; padding-left: 16px; padding-right: 16px; }
.cart-left { flex: 1; }
.cart-count { color: #F7FAFF; font-size: 13px; font-weight: 600; margin-right: 10px; }
.cart-total { color: #FF9FB0; font-size: 18px; font-weight: 700; }
.cart-go { height: 44px; padding-left: 18px; padding-right: 18px; border-radius: 22px; background-color: #FF9FB0; justify-content: center; align-items: center; }
.cart-go-off { height: 44px; padding-left: 18px; padding-right: 18px; border-radius: 22px; background-color: #2c2d30; justify-content: center; align-items: center; }
.cart-go-txt { color: #000000; font-size: 14px; font-weight: 700; }
.cart-go-txt-dim { color: #6e6e73; font-size: 14px; font-weight: 700; }
.sheet { width: 560px; max-height: 70%; background-color: #0f1113; border-radius: 18px; padding: 14px; }
.sheet-tall { width: 560px; max-height: 75%; background-color: #0f1113; border-radius: 18px; padding: 14px; }
.sheet-head { flex-direction: row; align-items: center; margin-bottom: 10px; }
.sheet-title { color: #F7FAFF; font-size: 16px; font-weight: 700; flex: 1; letter-spacing: 1px;}
.mini-btn { height: 32px; padding-left: 12px; padding-right: 12px; border-radius: 18px; background-color: #16203A; justify-content: center; align-items: center; }
.mini-btn-txt { color: #F7FAFF; font-size: 12px; font-weight: 600; }
.overlay { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background-color: rgba(0, 0, 0, 0.88); justify-content: center; align-items: center; z-index: 1000; }
.spec-group { margin-bottom: 10px; }
.spec-gname { color: #8C9AB4; font-size: 12px; font-weight: 600; margin-bottom: 6px; }
.spec-vals { flex-direction: row; flex-wrap: wrap; }
.spec-val { height: 34px; padding-left: 12px; padding-right: 12px; border-radius: 18px; background-color: #16203A; justify-content: center; align-items: center; margin-right: 8px; margin-bottom: 8px; }
.spec-val-on { height: 34px; padding-left: 12px; padding-right: 12px; border-radius: 18px; background-color: #FF9FB0; justify-content: center; align-items: center; margin-right: 8px; margin-bottom: 8px; }
.spec-val-txt { color: #F7FAFF; font-size: 13px; }
.spec-val-txt-dark { color: #000000; font-size: 13px; font-weight: 700; }
.sheet-foot { flex-direction: row; align-items: center; justify-content: space-between; margin-top: 10px; }
.sheet-price { color: #FF9FB0; font-size: 18px; font-weight: 700; }
.cart-scroll { flex: 1; max-height: 400px; }
.cart-row { flex-direction: row; align-items: center; background-color: #0b0c0e; border-radius: 14px; padding: 10px; margin-bottom: 8px; }
.cart-mid { flex: 1; min-width: 0; }
.cart-name { color: #F7FAFF; font-size: 13px; font-weight: 600; margin-bottom: 4px; }
.cart-price { color: #FF9FB0; font-size: 14px; font-weight: 700; }
.stepper { flex-direction: row; align-items: center; }
.step-btn { width: 34px; height: 34px; border-radius: 18px; background-color: #16203A; justify-content: center; align-items: center; }
.step-txt { color: #F7FAFF; font-size: 18px; font-weight: 700; }
.step-num { color: #F7FAFF; font-size: 14px; font-weight: 700; width: 40px; text-align: center; }
.calc-err { color: #FF6B61; font-size: 13px; margin-bottom: 8px; }
.calc-line { flex-direction: row; align-items: center; justify-content: space-between; padding: 8px 4px; border-bottom-width: 1px; border-bottom-color: #16203A; }
.calc-line-big { flex-direction: row; align-items: center; justify-content: space-between; padding: 10px 4px; border-bottom-width: 1px; border-bottom-color: #16203A; }
.calc-k { color: #8C9AB4; font-size: 13px; flex: 1; }
.calc-v { color: #F7FAFF; font-size: 13px; font-weight: 600; margin-left: 10px; }
.calc-v-pink { color: #FF9FB0; font-size: 18px; font-weight: 700; }
.calc-v-dim { color: #6e6e73; font-size: 13px; font-weight: 500; }
.cookie-box { height: 90px; padding: 10px; border-radius: 14px; background-color: #0b0c0e; border-width: 1px; border-color: #16203A; justify-content: center; margin-bottom: 10px; }
.set-row-btns { flex-direction: row; margin-bottom: 10px; }
.set-btn { height: 44px; padding-left: 14px; padding-right: 14px; border-radius: 22px; background-color: #16203A; justify-content: center; align-items: center; margin-right: 10px; }
.set-btn-pink { height: 44px; padding-left: 14px; padding-right: 14px; border-radius: 22px; background-color: #FF9FB0; justify-content: center; align-items: center; margin-right: 10px; }
.set-btn-txt { color: #F7FAFF; font-size: 13px; font-weight: 700; }
.set-btn-txt-dark { color: #000000; font-size: 13px; font-weight: 700; }
.addr-card { background-color: #0b0c0e; border-radius: 14px; padding: 10px; margin-bottom: 8px; border-width: 1px; border-color: #16203A; }
.addr-card-act { background-color: #0b0c0e; border-radius: 14px; padding: 10px; margin-bottom: 8px; border-width: 1px; border-color: #FF9FB0; }
.addr-name { color: #F7FAFF; font-size: 13px; font-weight: 600; margin-bottom: 4px; }
.addr-txt { color: #8C9AB4; font-size: 12px; }
.toast { position: absolute; left: 86px; right: 0; bottom: 84px; height: 44px; padding-left: 16px; padding-right: 16px; border-radius: 22px; background-color: rgba(255, 143, 158, 0.92); justify-content: center; align-items: center; }
.toast-txt { color: #000000; font-size: 14px; font-weight: 700; }
.mgr { margin-right: 8px; }
.foot-btns { flex-direction: row; align-items: center; }

/* ===== Ztai foods v2 ===== */
/* --- 品牌条（Ztai v2 统一顶栏） --- */
.zt-brand-inline { color: #9DF2DA; font-size: 12px; font-weight: bold; letter-spacing: 2px; margin-right: 10px; }
/* 页面底：深夜海军蓝 → 深海青 渐变 */
.page { background-color: #070B14; background-image: linear-gradient(160deg, #070B14 0%, #0B1C2A 55%, #10343F 100%); }
/* 左侧图标栏 */
.rail { background-color: #0A1224; border-right-width: 1px; border-right-color: rgba(157, 242, 218, 0.10); }
.rail-btn { border-radius: 16px; }
.rail-btn-on { background-color: rgba(43, 212, 176, 0.16); border-width: 1px; border-color: rgba(43, 212, 176, 0.32); }
.rail-badge { background-color: #2BD4B0; }
.rail-badge-txt { color: #06251F; }
/* 顶部标题栏 */
.hdr-title { color: #E6EEFC; letter-spacing: 2px; }
.hdr-loc { color: #8C9AB4; }
.hdr-chip { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 18px; }
.hdr-chip-pink { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.72); border-radius: 18px; }
.hdr-chip-txt { color: #A9B8D4; }
.hdr-chip-txt-dark { color: #06251F; }
/* 店铺 / 商品卡片 */
.shop-card { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 16px; }
.shop-pic { background-color: #16203A; border-radius: 12px; }
.shop-name { color: #E6EEFC; }
.shop-score { color: #2BD4B0; }
.shop-dim { color: #8C9AB4; }
.shop-tag { color: #8C9AB4; }
.shop-time { color: #8C9AB4; }
.list-tip { align-items: center; }
.tip-txt { color: #8C9AB4; }
.sec-label { color: #8C9AB4; letter-spacing: 2px; }
.kv { color: #A9B8D4; }
.kv-dim { color: #8C9AB4; }
.sg-row { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.sg-txt { color: #E6EEFC; }
.search-box { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 14px; }
.search-txt { color: #E6EEFC; }
.search-ph { color: #5E6E8C; }
/* 菜单 / 分类 */
.cat-col { background-color: #0A1224; border-width: 1px; border-color: rgba(157, 242, 218, 0.08); border-radius: 14px; }
.cat-row:active { background-color: #121A2E; }
.cat-row-on { background-color: rgba(43, 212, 176, 0.10); border-left-width: 3px; border-left-color: #2BD4B0; }
.cat-txt { color: #8C9AB4; }
.cat-txt-act { color: #9DF2DA; }
.prod-row { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.prod-pic { background-color: #16203A; border-radius: 12px; }
.prod-name { color: #E6EEFC; }
.prod-dim { color: #8C9AB4; }
.prod-price { color: #2BD4B0; }
.prod-origin { color: #5E6E8C; }
.add-btn { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-radius: 18px; }
.add-txt { color: #06251F; }
/* 购物车条 */
.cart-bar { background-color: rgba(10, 18, 36, 0.96); border-top-width: 1px; border-top-color: rgba(157, 242, 218, 0.12); }
.cart-count { color: #E6EEFC; }
.cart-total { color: #2BD4B0; }
.cart-go { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); }
.cart-go-txt { color: #06251F; }
.cart-go-off { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); }
.cart-go-txt-dim { color: #5E6E8C; }
/* 规格 / 结算面板 */
.overlay { background-color: rgba(4, 8, 20, 0.78); }
.sheet { background-color: #121A2E; background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.sheet-tall { background-color: #121A2E; background-image: linear-gradient(150deg, #12283E 0%, #0E3A3A 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.14); border-radius: 18px; }
.sheet-title { color: #E6EEFC; letter-spacing: 2px; }
.mini-btn { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 18px; }
.mini-btn-txt { color: #A9B8D4; }
.spec-gname { color: #8C9AB4; }
.spec-val { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 18px; }
.spec-val-on { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-width: 1px; border-color: rgba(157, 242, 218, 0.72); border-radius: 18px; }
.spec-val-txt { color: #E6EEFC; }
.spec-val-txt-dark { color: #06251F; }
.sheet-price { color: #2BD4B0; }
.cart-row { background-color: #16203A; border-width: 1px; border-color: rgba(157, 242, 218, 0.08); border-radius: 14px; }
.cart-name { color: #E6EEFC; }
.cart-price { color: #2BD4B0; }
.step-btn { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 18px; }
.step-txt { color: #E6EEFC; }
.step-num { color: #E6EEFC; }
.calc-err { color: #FF6B61; }
.calc-line { border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.08); }
.calc-line-big { border-bottom-width: 1px; border-bottom-color: rgba(157, 242, 218, 0.08); }
.calc-k { color: #8C9AB4; }
.calc-v { color: #E6EEFC; }
.calc-v-pink { color: #2BD4B0; }
.calc-v-dim { color: #8C9AB4; }
/* 设置页 */
.cookie-box { background-color: #0E1626; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.set-btn { background-color: #1B2745; border-width: 1px; border-color: rgba(157, 242, 218, 0.12); border-radius: 22px; }
.set-btn-pink { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-radius: 22px; }
.set-btn-txt { color: #A9B8D4; }
.set-btn-txt-dark { color: #06251F; }
.addr-card { background-color: #121A2E; border-width: 1px; border-color: rgba(157, 242, 218, 0.10); border-radius: 14px; }
.addr-card-act { background-color: #121A2E; border-width: 1px; border-color: rgba(43, 212, 176, 0.46); border-radius: 14px; }
.addr-name { color: #E6EEFC; }
.addr-txt { color: #8C9AB4; }
.toast { background-color: #2BD4B0; background-image: linear-gradient(135deg, #2BD4B0 0%, #9DF2DA 100%); border-radius: 22px; }
.toast-txt { color: #06251F; }
/* 标题字号收口 */
.hdr-title { font-size: 20px; }
</style>
