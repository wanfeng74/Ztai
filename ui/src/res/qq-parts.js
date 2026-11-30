// qq-parts.js - 消息 parts 的派生缓存（纯逻辑）
//
// 2026-09-24 卡顿修复。主人反馈：「消息一多就卡，只要消息少都不卡」—— 卡顿量 ∝ 渲染行数。
// 聊天页模板里每条消息会调用 getReplyParts / getBodyParts / isOnlyImage /
// isMessageGroupContinuation 共 ~10 次，其中 isMessageGroupContinuation 内部还要再调 2 次
// getBodyParts。每次都是「新建数组 + 全量过滤 parts」，于是 300 行一次渲染就有 ~3000 次
// 数组分配与遍历，QuickJS 上直接体现为滚动/收消息卡顿。
//
// 底层 parts 已经是缓存（qqbot.js#getMsgParts 写 m._renderParts），过滤结果同理可缓存：
// 以「消息对象 + 源数组身份」为键 —— 源数组没换就直接复用；源数组换了（消息重新解析）
// 命中条件不成立，自动重新过滤，不会渲染过期内容。

function cachedFilter(message, source, cacheKey, fromKey, keep) {
  if (message && Array.isArray(message[cacheKey]) && message[fromKey] === source) return message[cacheKey];
  const out = [];
  const list = Array.isArray(source) ? source : [];
  for (let i = 0; i < list.length; i += 1) {
    if (keep(list[i])) out.push(list[i]);
  }
  if (message && typeof message === 'object') {
    try { message[cacheKey] = out; message[fromKey] = source; } catch (_) { /* 冻结对象：不缓存也不报错 */ }
  }
  return out;
}

// 引用段（回复/引用块）
export function cachedReplyParts(message, parts) {
  return cachedFilter(message, parts, '_replyParts', '_replyPartsFrom', (p) => Boolean(p) && p.type === 'reply');
}

// 正文段（除引用以外的所有段）
export function cachedBodyParts(message, parts) {
  return cachedFilter(message, parts, '_bodyParts', '_bodyPartsFrom', (p) => Boolean(p) && p.type !== 'reply');
}
