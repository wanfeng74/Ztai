// 消息序号连续性（阶段 4 C6「消息遗漏」）。
//
// 服务端给每条事件打 bixia_instance_seq 并按实例连续；设备只记「已经连续消费到哪」。
// 关键不变量：**游标只能停在最后一个连续序号上**。跳号说明中间丢了帧，
// 这时如果把游标推到新序号，丢的那条就永远补不回来了（这就是消息遗漏的根因）。

export function seqGapInfo({ lastSeq = 0, seq = 0 } = {}) {
  const last = Math.max(0, Number(lastSeq) || 0);
  const current = Number(seq) || 0;
  if (!current) return { ok: false, duplicate: false, gap: false, missing: 0 };
  if (current <= last) return { ok: true, duplicate: true, gap: false, missing: 0 };
  // 首次收到（还没有游标）时，把当前序号当作基线，不算丢帧。
  if (last === 0) return { ok: true, duplicate: false, gap: false, missing: 0 };
  if (current === last + 1) return { ok: true, duplicate: false, gap: false, missing: 0 };
  return { ok: false, duplicate: false, gap: true, missing: current - last - 1 };
}

// 补拉请求必须从「最后一个连续序号」发起，不能从收到的最大序号发起。
export function resyncAfterSeq(lastSeq) {
  return Math.max(0, Number(lastSeq) || 0);
}

// 连续跳号次数到阈值后提示用户：补拉也没补上，下拉重试。
export const SEQ_GAP_WARN_THRESHOLD = 3;

export function shouldWarnSyncGap(gapCount) {
  return (Number(gapCount) || 0) >= SEQ_GAP_WARN_THRESHOLD;
}

export function syncGapWarningText() {
  return '部分消息可能未同步，下拉重试';
}
