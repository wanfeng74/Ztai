export function normalizeRimeState(state) {
  var source = state && typeof state === 'object' ? state : {};
  var candidates = Array.isArray(source.candidates) ? source.candidates : [];
  return {
    handled: source.handled === true,
    composition: String(source.composition || '').slice(0, 256),
    cursor: Math.max(0, Number(source.cursor || 0)),
    candidates: candidates.slice(0, 20).map(function (item, index) {
      return {
        word: String(item && item.text || '').slice(0, 256),
        comment: String(item && item.comment || '').slice(0, 128),
        rimeIndex: Number(item && item.index !== undefined ? item.index : index),
        source: 'rime'
      };
    }).filter(function (item) { return !!item.word; }),
    page: Math.max(0, Number(source.page || 0)),
    isLastPage: source.isLastPage !== false,
    highlightedIndex: Number(source.highlightedIndex === undefined ? -1 : source.highlightedIndex),
    commit: source.commit === undefined || source.commit === null ? '' : String(source.commit),
    schema: String(source.schema || ''),
    errorCategory: String(source.errorCategory || ''),
    kc: source.kc === undefined || source.kc === null ? -1 : Number(source.kc),
    partial: source.partial === 1 || source.partial === true
  };
}

export function isRimeGenerationCurrent(expected, current) {
  return Number(expected) === Number(current);
}

export function shouldSuppressSyntheticEvent(lastTouchEndAt, now, windowMs) {
  var endAt = Number(lastTouchEndAt || 0);
  var time = Number(now || 0);
  var window = Math.max(80, Math.min(600, Number(windowMs || 420)));
  return endAt > 0 && time >= endAt && time - endAt <= window;
}

