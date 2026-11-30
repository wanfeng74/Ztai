/**
 * Bilibili API 客户端工具
 * 参考 zspro/bilibili 项目，解决 B 站风控相关的几个硬约束：
 *   1. 完整浏览器 UA：残缺 UA 会被 -352 风控校验拒绝
 *   2. buvid 指纹 Cookie（buvid3/buvid4/b_nut/buvid_fp）：缺了搜索/空间类接口被风控
 *   3. wbi 签名：搜索/空间/评论区"按时间"接口必须签名，否则回 HTML 错误页而非 JSON
 *   4. bili_ticket：写接口（点赞/投币）可降低触发验证码的概率
 *
 * 为什么手写 MD5 / SHA-256：QuickJS 环境里拿不到 crypto 模块，且签名发生在
 * helper chunk，只能自带实现。摘要按 UTF-8 字节算（先 encodeURIComponent 转义
 * 再还原字节），否则含中文的关键词会算出错的 w_rid。
 */

// ---------------- 常量 ----------------

/** 完整浏览器 User-Agent。必须与真实浏览器一致，残缺 UA 是明显风控标记 */
export const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36'

/**
 * 种子设备指纹（buvid3 的稳定兜底）。
 * buvid3/buvid4/b_nut/buvid_fp 是设备指纹 Cookie，服务端拿它做风险画像。
 * 每次现领裸号 = 每次都是"刚出生的新设备"，写接口大概率被风控；固定一个
 * 持久化复用 = 同一台设备，风险评分稳定。b_nut 是"首次访问时间戳"（秒），
 * 服务端不下发，需要自己写。
 */
export const SEED_BUVID = {
  buvid3: '8B3D3ED9-8CC1-56E4-D7EA-E49CBDFF3B6E33599infoc',
  buvid4: 'B09163C3-8884-626C-045B-E15D56363EAE36523-026021212-CKzojD4jcw0ujSIBD6U44Q%3D%3D',
  b_nut: '1770872233',
  buvid_fp: '3318c9b54b26542efd667b6d7b3c993c'
}

// ---------------- MD5 (RFC 1321) ----------------

function toUtf8Bytes(str) {
  const esc = encodeURIComponent(str)
  const bytes = []
  for (let i = 0; i < esc.length; i++) {
    if (esc[i] === '%') {
      bytes.push(parseInt(esc.substr(i + 1, 2), 16))
      i += 2
    } else {
      bytes.push(esc.charCodeAt(i))
    }
  }
  return bytes
}

const MD5_S = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21
]

const MD5_K = [
  0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee,
  0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
  0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be,
  0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa,
  0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
  0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed,
  0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c,
  0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
  0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05,
  0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039,
  0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
  0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1,
  0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391
]

function md5Rotl(x, c) {
  return (x << c) | (x >>> (32 - c))
}

/** MD5 十六进制摘要（小写）。入参按 UTF-8 编码。 */
export function md5(input) {
  const msg = toUtf8Bytes(input)
  const origBitLen = msg.length * 8

  msg.push(0x80)
  while (msg.length % 64 !== 56) msg.push(0)
  const lo = origBitLen >>> 0
  const hi = Math.floor(origBitLen / 4294967296) >>> 0
  msg.push(lo & 0xff, (lo >>> 8) & 0xff, (lo >>> 16) & 0xff, (lo >>> 24) & 0xff)
  msg.push(hi & 0xff, (hi >>> 8) & 0xff, (hi >>> 16) & 0xff, (hi >>> 24) & 0xff)

  let a0 = 0x67452301
  let b0 = 0xefcdab89
  let c0 = 0x98badcfe
  let d0 = 0x10325476

  const M = new Array(16)

  for (let off = 0; off < msg.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4
      M[i] = (msg[j] | (msg[j + 1] << 8) | (msg[j + 2] << 16) | (msg[j + 3] << 24)) >>> 0
    }

    let A = a0
    let B = b0
    let C = c0
    let D = d0

    for (let i = 0; i < 64; i++) {
      let F
      let g
      if (i < 16) {
        F = (B & C) | (~B & D)
        g = i
      } else if (i < 32) {
        F = (D & B) | (~D & C)
        g = (5 * i + 1) % 16
      } else if (i < 48) {
        F = B ^ C ^ D
        g = (3 * i + 5) % 16
      } else {
        F = C ^ (B | ~D)
        g = (7 * i) % 16
      }
      F = (F + A + MD5_K[i] + M[g]) >>> 0
      A = D
      D = C
      C = B
      B = (B + md5Rotl(F, MD5_S[i])) >>> 0
    }

    a0 = (a0 + A) >>> 0
    b0 = (b0 + B) >>> 0
    c0 = (c0 + C) >>> 0
    d0 = (d0 + D) >>> 0
  }

  return [a0, b0, c0, d0].map(word => {
    let s = ''
    for (let i = 0; i < 4; i++) {
      const byte = (word >>> (i * 8)) & 0xff
      s += (byte < 16 ? '0' : '') + byte.toString(16)
    }
    return s
  }).join('')
}

// ---------------- Wbi 签名 ----------------

const mixinKeyEncTab = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49,
  33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16, 24, 55, 40,
  61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11,
  36, 20, 34, 44, 52
]

/** img_key + sub_key 按混淆表打乱后取前 32 位 */
export function getMixinKey(orig) {
  let s = ''
  for (let i = 0; i < mixinKeyEncTab.length; i++) s += orig[mixinKeyEncTab[i]]
  return s.slice(0, 32)
}

/** 从 nav 返回的 wbi_img.img_url / sub_url 里抠出 key（去路径、去 .png） */
export function keyFromUrl(url) {
  if (!url) return ''
  const file = url.slice(url.lastIndexOf('/') + 1)
  const dot = file.lastIndexOf('.')
  return dot < 0 ? file : file.slice(0, dot)
}

/**
 * 为参数加 wbi 签名，返回已排序、已拼好的 query 字符串（含 wts 与 w_rid）。
 * 顺序有讲究：先加 wts → 按 key 升序重排 → value 过滤 !'()* → urlencode
 * → md5(query + mixin_key)。任何一步错位 w_rid 就不对，服务端回 -403。
 */
export function encWbi(params, imgKey, subKey) {
  const mixinKey = getMixinKey(imgKey + subKey)
  const wts = Math.round(Date.now() / 1000)

  const p = {}
  for (const k in params) {
    if (params[k] === undefined || params[k] === null) continue
    p[k] = params[k]
  }
  p.wts = wts

  const keys = Object.keys(p).sort()
  const parts = []
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]
    // 过滤 value 里的 !'()* —— 这几个字符 encodeURIComponent 不转义，
    // 但服务端签名时是剔掉的，不剔就对不上
    const v = String(p[k]).replace(/[!'()*]/g, '')
    parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v))
  }
  const query = parts.join('&')
  return query + '&w_rid=' + md5(query + mixinKey)
}

// ---------------- HMAC-SHA256（bili_ticket 用） ----------------

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5,
  0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc,
  0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
  0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3,
  0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5,
  0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]

function sha256Rotr(x, n) {
  return (x >>> n) | (x << (32 - n))
}

/** SHA-256 核心：字节数组 → 32 字节摘要（字节数组） */
function sha256Bytes(msg) {
  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
  ]

  const bytes = msg.slice()
  const bitLen = msg.length * 8
  bytes.push(0x80)
  while (bytes.length % 64 !== 56) bytes.push(0)
  const hi = Math.floor(bitLen / 0x100000000)
  bytes.push((hi >>> 24) & 0xff, (hi >>> 16) & 0xff, (hi >>> 8) & 0xff, hi & 0xff)
  bytes.push((bitLen >>> 24) & 0xff, (bitLen >>> 16) & 0xff, (bitLen >>> 8) & 0xff, bitLen & 0xff)

  const w = new Array(64)
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4
      w[i] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0
    }
    for (let i = 16; i < 64; i++) {
      const s0 = (sha256Rotr(w[i - 15], 7) ^ sha256Rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)) >>> 0
      const s1 = (sha256Rotr(w[i - 2], 17) ^ sha256Rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)) >>> 0
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }

    let a = h[0], b = h[1], c = h[2], d = h[3]
    let e = h[4], f = h[5], g = h[6], hh = h[7]

    for (let i = 0; i < 64; i++) {
      const S1 = (sha256Rotr(e, 6) ^ sha256Rotr(e, 11) ^ sha256Rotr(e, 25)) >>> 0
      const ch = ((e & f) ^ (~e & g)) >>> 0
      const t1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0
      const S0 = (sha256Rotr(a, 2) ^ sha256Rotr(a, 13) ^ sha256Rotr(a, 22)) >>> 0
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0
      const t2 = (S0 + maj) >>> 0

      hh = g; g = f; f = e
      e = (d + t1) >>> 0
      d = c; c = b; b = a
      a = (t1 + t2) >>> 0
    }

    h[0] = (h[0] + a) >>> 0
    h[1] = (h[1] + b) >>> 0
    h[2] = (h[2] + c) >>> 0
    h[3] = (h[3] + d) >>> 0
    h[4] = (h[4] + e) >>> 0
    h[5] = (h[5] + f) >>> 0
    h[6] = (h[6] + g) >>> 0
    h[7] = (h[7] + hh) >>> 0
  }

  const out = []
  for (let i = 0; i < 8; i++) {
    out.push((h[i] >>> 24) & 0xff, (h[i] >>> 16) & 0xff, (h[i] >>> 8) & 0xff, h[i] & 0xff)
  }
  return out
}

function toHex(bytes) {
  let s = ''
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] & 0xff
    s += (b < 16 ? '0' : '') + b.toString(16)
  }
  return s
}

/**
 * HMAC-SHA256 十六进制摘要（小写）。
 * 标准 RFC 2104：块长 64 字节，key 超长先摘要、不足右补 0。
 */
export function hmacSha256Hex(key, message) {
  const BLOCK = 64
  let k = toUtf8Bytes(key)
  if (k.length > BLOCK) k = sha256Bytes(k)
  while (k.length < BLOCK) k.push(0)

  const inner = []
  const outer = []
  for (let i = 0; i < BLOCK; i++) {
    inner.push(k[i] ^ 0x36)
    outer.push(k[i] ^ 0x5c)
  }

  const msg = toUtf8Bytes(message)
  for (let i = 0; i < msg.length; i++) inner.push(msg[i])

  const innerHash = sha256Bytes(inner)
  for (let i = 0; i < innerHash.length; i++) outer.push(innerHash[i])

  return toHex(sha256Bytes(outer))
}
