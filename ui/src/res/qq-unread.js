// 「离线未读」相关的纯逻辑：游标键、已读回执请求、未读定位与进度文案。
//
// 主人 2026-09-20 的要求：进消息页后把当前消息标为已读、只加载未读、
// 并给出「正在获取未读消息，共 x 条，已获取 x 条」的进度提示（2026-09-25 主人要求：拉未读时全屏显示该进度）。
// 这些逻辑放在独立模块里，才能在设备外做自动化验证。

export function readCursorKey(chatType, chatId) {
  return 'ob_read_' + String(chatType || '') + '_' + String(chatId || '');
}

// NapCat 的 mark_group_msg_as_read / mark_private_msg_as_read 参数：
// 群聊 group_id、私聊 user_id，message_id 可选（参考 reference-NapCatQQ/…/MarkMsgAsRead.ts）。
export function buildMarkReadRequest({ chatType = '', chatId = '', messageId = '' } = {}) {
  const type = String(chatType || '').trim();
  const id = String(chatId || '').trim();
  if (!id) return null;
  const extra = String(messageId || '').trim() ? { message_id: String(messageId) } : {};
  if (type === 'group') return { action: 'mark_group_msg_as_read', params: { group_id: id, ...extra } };
  if (type === 'private' || type === 'friend' || type === 'c2c') return { action: 'mark_private_msg_as_read', params: { user_id: id, ...extra } };
  return null;
}

// 找到未读起点：游标之后的第一条消息下标 + 未读条数（不含自己发的）。
// 游标缺失/对不上（换设备、清过数据、消息被归档裁掉）时返回 known:false，
// 由调用方决定是「全部当未读」还是「不显示进度」。
export function locateUnreadStart(messages, cursorMessageId) {
  const list = Array.isArray(messages) ? messages : [];
  const cursor = String(cursorMessageId || '').trim();
  const countIncoming = (items) => items.filter((item) => !item || item.isSelf !== true).length;
  if (!cursor) return { index: 0, total: countIncoming(list), known: false };
  const found = list.findIndex((item) => String((item && item.msgId) || '') === cursor);
  if (found < 0) return { index: 0, total: countIncoming(list), known: false };
  const rest = list.slice(found + 1);
  return { index: found + 1, total: countIncoming(rest), known: true };
}

// 进度文案：获取完就不显示（返回空串），调用方据此隐藏这一行/收起全屏遮罩。
export function formatUnreadProgress(loaded, total) {
  const totalCount = Number(total);
  if (!Number.isFinite(totalCount) || totalCount <= 0) return '';
  const loadedCount = Math.max(0, Math.min(totalCount, Number(loaded) || 0));
  if (loadedCount >= totalCount) return '';
  return `正在获取未读消息，共 ${totalCount} 条，已获取 ${loadedCount} 条`;
}

// 已读游标取「当前消息列表里最后一条有 msgId 的消息」。
export function latestMessageId(messages) {
  const list = Array.isArray(messages) ? messages : [];
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const id = String((list[index] && list[index].msgId) || '').trim();
    if (id) return id;
  }
  return '';
}

// 未读分隔线该不该画在第 index 行（纯逻辑，2026-09-24 卡顿修复）：
//   · 未读起点就在渲染窗口里 → 按行身份定位（调用方传 isTargetRow）
//   · 未读条数超过单次渲染上限、起点落在窗口之前 → 窗口里每条都是未读，钉在窗口顶部，
//     这样信息不丢，又不必一次渲染上百行
export function unreadDividerVisible(index, options) {
  const o = options || {};
  if (!(Number(o.unreadCount) > 0)) return false;
  if (o.isTargetRow === true) return true;
  return Number(index) === 0 && o.targetBeforeWindow === true;
}

// 未读起点是否落在渲染窗口之前。displayedMessages 是 messages 的尾切片。
export function unreadTargetBeforeWindow(unreadStartIndex, totalMessages, shownCount) {
  const start = Number(unreadStartIndex);
  const total = Number(totalMessages) || 0;
  const shown = Number(shownCount) || 0;
  if (!(start >= 0) || total <= 0 || shown <= 0) return false;
  return start < (total - shown);
}
