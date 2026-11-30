// @ / 引用 / 长句 的纯展示逻辑。
// 主人反馈：「@ 及引用消息显示不完整」「长句显示不完整」——这类问题要靠可测的
// 文本规则兜住，而不是散在模板里靠肉眼调。

export const REPLY_PREVIEW_LIMIT = 60;
export const LONG_TEXT_LIMIT = 300;
export const COLLAPSED_LINES = 6;

// @ 显示名优先级：段里带的 name > 群成员/好友昵称 > 数字 QQ > 兜底「用户」。
export function atDisplayName({ name = '', qq = '', memberName = '' } = {}) {
  const raw = String(name || '').trim();
  const id = String(qq || '').trim();
  if (id === 'all') return '全体成员';
  if (raw) return raw.replace(/^@/, '');
  const member = String(memberName || '').trim();
  if (member) return member;
  if (id) return id;
  return '用户';
}

// 引用摘要：单行化 + 超长截断；原文拿不到时给一句人话，而不是空白引用框。
export function replyPreviewText(full, { limit = REPLY_PREVIEW_LIMIT, fallback = '引用了一条消息（原文未加载）' } = {}) {
  const text = String(full == null ? '' : full).replace(/\s+/g, ' ').trim();
  if (!text) return fallback;
  const max = Math.max(8, Number(limit) || REPLY_PREVIEW_LIMIT);
  if (text.length <= max) return text;
  return text.slice(0, max - 1) + '…';
}

export function shouldCollapseText(text, { limit = LONG_TEXT_LIMIT } = {}) {
  const value = String(text == null ? '' : text);
  return value.length > (Number(limit) || LONG_TEXT_LIMIT);
}

// 折叠态只显示前 limit 个字符；展开态原样返回。
export function collapseLongText(text, { expanded = false, limit = LONG_TEXT_LIMIT } = {}) {
  const value = String(text == null ? '' : text);
  if (expanded || !shouldCollapseText(value, { limit })) return value;
  return value.slice(0, Number(limit) || LONG_TEXT_LIMIT) + '…';
}

// Weex 文本行数限制：折叠时给 lines，展开时不设（返回空对象，不回落到 0 行）。
export function textClampStyle(collapsed) {
  return collapsed ? { lines: COLLAPSED_LINES } : {};
}

// ---- 撤回（阶段 4 C4）----
// 主人要求：显示「原消息 + 已撤回」。所以撤回只加标记，**绝不**覆盖 text/parts——
// 覆盖了原消息就再也拿不回来，群里的上下文也断了。
export const RECALL_TEXT = '已撤回';

export function applyRecallMark(message) {
  if (!message || message.recalled === true || message.isRecalled === true) return false;
  message.recalled = true;
  message.isRecalled = true;
  message.recallText = RECALL_TEXT;
  return true;
}

export function recallLabel(message) {
  if (!message) return '';
  return (message.recalled === true || message.isRecalled === true) ? RECALL_TEXT : '';
}
