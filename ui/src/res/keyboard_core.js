export function normalizeKeyboardInputMode(value) {
  var mode = String(value || 'text').toLowerCase();
  if (mode === 'cn') mode = 'chinese';
  if (mode === 'en' || mode === 'url' || mode === 'email') mode = 'english';
  if (mode === 'numeric' || mode === 'tel') mode = 'number';
  return ['text', 'chinese', 'english', 'number', 'password'].indexOf(mode) >= 0 ? mode : 'text';
}

export function chooseKeyboardLayout(inputMode, rememberedLayout) {
  var mode = normalizeKeyboardInputMode(inputMode);
  if (mode === 'number') return 'num';
  if (mode === 'password' || mode === 'english') return 'en';
  if (mode === 'chinese') return 'cn';
  return ['cn', '9', 'en'].indexOf(rememberedLayout) >= 0 ? rememberedLayout : 'cn';
}

export function calculateKeyboardLayout(screenWidth) {
  var width = Math.max(1, Number(screenWidth) || 960);
  var left = Math.round(width * 0.38);
  left = Math.max(220, Math.min(380, left));
  if (left >= width - 240) left = Math.max(180, width - 240);
  // Falcon compiles this app against a 960px design viewport, then scales it
  // to the actual framebuffer. Keep the sizing rule in physical logical
  // pixels, but convert the result back into design coordinates for styles.
  var designWidth = 960;
  var scale = designWidth / width;
  var styleLeft = Math.round(left * scale);
  return {
    screenWidth: width,
    leftWidth: left,
    keyboardWidth: Math.max(1, width - left),
    styleViewportWidth: designWidth,
    styleLeftWidth: styleLeft,
    styleKeyboardWidth: Math.max(1, designWidth - styleLeft),
    compact: width < 760
  };
}

export function normalizeKeyboardScreen(width, height, rotation) {
  var w = Math.max(1, Number(width) || 960);
  var h = Math.max(1, Number(height) || 266);
  var r = Number(rotation) || 0;
  // Shell may expose the physical portrait framebuffer on a 90/270-degree
  // dictionary pen. Keyboard layout is authored in Falcon's landscape logic
  // coordinates, so normalize only that unambiguous portrait response.
  if ((r === 90 || r === 270) && w < h) {
    var swap = w;
    w = h;
    h = swap;
  }
  return { width: w, height: h };
}

export function extractKeyboardTouchPoint(event) {
  var source = event || {};
  var touches = source.changedTouches || source.touches || (source.detail && (source.detail.changedTouches || source.detail.touches));
  var point = touches && touches.length ? touches[0] : source;
  var x = Number(point && (point.pageX !== undefined ? point.pageX
    : (point.screenX !== undefined ? point.screenX : point.clientX)));
  var y = Number(point && (point.pageY !== undefined ? point.pageY
    : (point.screenY !== undefined ? point.screenY : point.clientY)));
  return { x: isFinite(x) ? x : 0, y: isFinite(y) ? y : 0 };
}

export function extractKeyboardTouchId(event) {
  // 触点标识（内核 TRACKING_ID，gallery 真机验证同形态）：双指交替打同一个键
  // 时区分两条轨迹；取不到返回 ''，调用方退 FIFO 结算
  var source = event || {};
  var touches = source.changedTouches || source.touches || (source.detail && (source.detail.changedTouches || source.detail.touches));
  var point = touches && touches.length ? touches[0] : source;
  var id = point && (point.identifier !== undefined ? point.identifier : point.id);
  return id === undefined || id === null ? '' : String(id);
}

export function beginKeyPress(id, label, character, event, now) {
  var point = extractKeyboardTouchPoint(event);
  return {
    id: String(id || ''),
    label: String(label === undefined || label === null ? '' : label),
    character: character === true,
    startX: point.x,
    startY: point.y,
    x: point.x,
    y: point.y,
    cancelled: false,
    startedAt: Number(now) || Date.now()
  };
}

export function moveKeyPress(state, event, cancelDistance) {
  if (!state || !state.id) return state;
  var point = extractKeyboardTouchPoint(event);
  var dx = point.x - state.startX;
  var dy = point.y - state.startY;
  var limit = Math.max(12, Number(cancelDistance) || 30);
  return Object.assign({}, state, {
    x: point.x,
    y: point.y,
    cancelled: state.cancelled || Math.sqrt(dx * dx + dy * dy) > limit
  });
}

export function finishKeyPress(state, cancelled) {
  return {
    commit: !!(state && state.id && !state.cancelled && cancelled !== true),
    id: state && state.id ? state.id : '',
    label: state && state.label ? state.label : ''
  };
}

export function moveCursorByVisualLine(content, cursor, direction, columns) {
  var text = String(content || '');
  var pos = Math.max(0, Math.min(text.length, Number(cursor) || 0));
  var width = Math.max(4, Number(columns) || 24);
  var starts = [0];
  var lineWidth = 0;
  function isWide(ch) { return ch.charCodeAt(0) > 0xFF; }
  for (var i = 0; i < text.length; i++) {
    if (text[i] === '\n') {
      starts.push(i + 1);
      lineWidth = 0;
    } else {
      var w = isWide(text[i]) ? 2 : 1;
      if (lineWidth > 0 && lineWidth + w > width) {
        starts.push(i);
        lineWidth = 0;
      }
      lineWidth += w;
    }
  }
  var row = 0;
  for (var rowIndex = 1; rowIndex < starts.length && starts[rowIndex] <= pos; rowIndex++) row = rowIndex;
  var wantedRow = direction === 'up' ? row - 1 : (direction === 'down' ? row + 1 : row);
  if (wantedRow < 0) return 0;
  if (wantedRow >= starts.length) return text.length;
  var visualColumn = Math.max(0, pos - starts[row]);
  var targetStart = starts[wantedRow];
  var targetEnd = wantedRow + 1 < starts.length ? starts[wantedRow + 1] : text.length;
  if (targetEnd > targetStart && text[targetEnd - 1] === '\n') targetEnd--;
  return Math.min(targetEnd, targetStart + visualColumn);
}

export function trimFrequencyMap(source, keep) {
  var limit = Math.max(1, Number(keep) || 1);
  var rows = [];
  var map = source && typeof source === 'object' ? source : {};
  for (var key in map) {
    if (!Object.prototype.hasOwnProperty.call(map, key)) continue;
    rows.push({ key: key, count: Math.max(0, Number(map[key]) || 0) });
  }
  rows.sort(function (a, b) { return b.count - a.count; });
  var result = {};
  for (var i = 0; i < rows.length && i < limit; i++) result[rows[i].key] = rows[i].count;
  return result;
}
