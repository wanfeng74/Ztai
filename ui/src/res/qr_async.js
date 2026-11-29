import qrcode from 'qrcode-generator';

function nextSlice() {
  return new Promise(function (resolve) { setTimeout(resolve, 0); });
}

function cancelled(options) {
  return !!(options && typeof options.isCancelled === 'function' && options.isCancelled(options.generation));
}

function pushWord(bytes, value) {
  bytes.push(value & 255, (value >>> 8) & 255);
}

function bytesToBase64Chunked(bytes, options, stats) {
  var alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var out = [];
  var index = 0;
  var budget = Math.max(1, Number(options.sliceBudgetMs) || 6);

  return new Promise(function (resolve, reject) {
    function work() {
      if (cancelled(options)) { reject(new Error('cancelled')); return; }
      var started = Date.now();
      while (index < bytes.length) {
        var a = bytes[index++] || 0;
        var hasB = index < bytes.length;
        var b = hasB ? bytes[index++] : 0;
        var hasC = index < bytes.length;
        var c = hasC ? bytes[index++] : 0;
        out.push(alphabet.charAt(a >>> 2));
        out.push(alphabet.charAt(((a & 3) << 4) | (b >>> 4)));
        out.push(hasB ? alphabet.charAt(((b & 15) << 2) | (c >>> 6)) : '=');
        out.push(hasC ? alphabet.charAt(c & 63) : '=');
        if (Date.now() - started >= budget) {
          stats.slices++;
          stats.maxSliceMs = Math.max(stats.maxSliceMs, Date.now() - started);
          setTimeout(work, 0);
          return;
        }
      }
      stats.slices++;
      stats.maxSliceMs = Math.max(stats.maxSliceMs, Date.now() - started);
      resolve(out.join(''));
    }
    setTimeout(work, 0);
  });
}

function encodeGifAsync(qr, options, stats) {
  var moduleSize = Math.max(1, Math.floor(Number(options.moduleSize) || 4));
  var marginModules = Math.max(0, Math.floor(Number(options.margin) || 4));
  var margin = marginModules * moduleSize;
  var modules = qr.getModuleCount();
  var size = modules * moduleSize + margin * 2;
  var bytes = [];
  var packed = [];
  var bitBuffer = 0;
  var bitLength = 0;
  var emittedPixels = 0;
  var row = 0;
  var col = 0;
  var budget = Math.max(1, Number(options.sliceBudgetMs) || 6);

  bytes.push(71, 73, 70, 56, 57, 97);
  pushWord(bytes, size); pushWord(bytes, size);
  bytes.push(0xF0, 0, 0, 0, 0, 0, 255, 255, 255);
  bytes.push(0x2C); pushWord(bytes, 0); pushWord(bytes, 0); pushWord(bytes, size); pushWord(bytes, size); bytes.push(0);
  bytes.push(2);

  function writeCode(code) {
    bitBuffer |= (code & 7) << bitLength;
    bitLength += 3;
    while (bitLength >= 8) {
      packed.push(bitBuffer & 255);
      bitBuffer >>>= 8;
      bitLength -= 8;
    }
  }

  function flushPacked() {
    if (bitLength > 0) { packed.push(bitBuffer & 255); bitBuffer = 0; bitLength = 0; }
    for (var i = 0; i < packed.length; i += 255) {
      var count = Math.min(255, packed.length - i);
      bytes.push(count);
      for (var j = 0; j < count; j++) bytes.push(packed[i + j]);
    }
    bytes.push(0, 0x3B);
  }

  writeCode(4);
  return new Promise(function (resolve, reject) {
    function work() {
      if (cancelled(options)) { reject(new Error('cancelled')); return; }
      var started = Date.now();
      while (row < size) {
        var qrRow = Math.floor((row - margin) / moduleSize);
        var qrCol = Math.floor((col - margin) / moduleSize);
        var inside = row >= margin && col >= margin && row < size - margin && col < size - margin;
        var pixel = inside && qr.isDark(qrRow, qrCol) ? 0 : 1;
        writeCode(pixel);
        emittedPixels++;
        if ((emittedPixels & 1) === 0) writeCode(4);
        col++;
        if (col >= size) { col = 0; row++; }
        if (Date.now() - started >= budget) {
          stats.slices++;
          stats.maxSliceMs = Math.max(stats.maxSliceMs, Date.now() - started);
          setTimeout(work, 0);
          return;
        }
      }
      writeCode(5);
      flushPacked();
      stats.slices++;
      stats.maxSliceMs = Math.max(stats.maxSliceMs, Date.now() - started);
      bytesToBase64Chunked(bytes, options, stats).then(function (base64) {
        resolve({ dataUrl: 'data:image/gif;base64,' + base64, width: size, height: size, stats: stats });
      }, reject);
    }
    setTimeout(work, 0);
  });
}

export function makeQrDataUrlAsync(text, options) {
  options = options || {};
  var stats = { slices: 0, maxSliceMs: 0, startedAt: Date.now(), matrixMs: 0 };
  return nextSlice().then(function () {
    if (cancelled(options)) throw new Error('cancelled');
    var started = Date.now();
    var qr = qrcode(0, options.errorCorrection || 'M');
    qr.addData(String(text || ''));
    qr.make();
    stats.matrixMs = Math.max(0, Date.now() - started);
    return nextSlice().then(function () {
      if (cancelled(options)) throw new Error('cancelled');
      return encodeGifAsync(qr, options, stats);
    });
  }).then(function (result) {
    result.stats.elapsedMs = Math.max(0, Date.now() - stats.startedAt);
    return result;
  });
}

export function isValidQrDataUrl(value) {
  return typeof value === 'string' && /^data:image\/gif;base64,R0lGODlh/.test(value);
}
