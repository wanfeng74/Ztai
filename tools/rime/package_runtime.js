const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const root = path.resolve(__dirname, '../..');
const runtime = path.join(root, 'rime/runtime');
const packages = path.join(root, 'rime/packages');
const runtimeManifestPath = path.join(runtime, 'manifest.json');
const runtimeManifest = JSON.parse(fs.readFileSync(runtimeManifestPath, 'utf8'));
const packageId = String(runtimeManifest.packageId || '');
const dataVersion = String(runtimeManifest.dataVersion || '');

if (!/^[A-Za-z0-9._-]+$/.test(packageId) || packageId.includes('..')) {
  throw new Error('Unsafe Rime package id: ' + packageId);
}
if (!/^[A-Za-z0-9._+-]+$/.test(dataVersion) || dataVersion.includes('..')) {
  throw new Error('Unsafe Rime data version: ' + dataVersion);
}

function sha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) {
    crc ^= buffer[i];
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(value) {
  const out = Buffer.allocUnsafe(2);
  out.writeUInt16LE(value & 0xffff, 0);
  return out;
}

function u32(value) {
  const out = Buffer.allocUnsafe(4);
  out.writeUInt32LE(value >>> 0, 0);
  return out;
}

function makeDeterministicZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.path, 'utf8');
    const contents = entry.contents;
    const compressed = zlib.deflateRawSync(contents, { level: 9 });
    const crc = crc32(contents);
    const local = Buffer.concat([
      u32(0x04034b50), u16(20), u16(0x0800), u16(8), u16(0), u16(33),
      u32(crc), u32(compressed.length), u32(contents.length), u16(name.length), u16(0), name
    ]);
    localParts.push(local, compressed);
    const central = Buffer.concat([
      u32(0x02014b50), u16(0x0314), u16(20), u16(0x0800), u16(8), u16(0), u16(33),
      u32(crc), u32(compressed.length), u32(contents.length), u16(name.length), u16(0),
      u16(0), u16(0), u16(0), u32(0x81a40000), u32(offset), name
    ]);
    centralParts.push(central);
    offset += local.length + compressed.length;
  }
  const central = Buffer.concat(centralParts);
  const end = Buffer.concat([
    u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length),
    u32(central.length), u32(offset), u16(0)
  ]);
  return Buffer.concat([...localParts, central, end]);
}

const fileDescriptors = [{ path: 'manifest.json' }].concat(runtimeManifest.files || []);
const seen = new Set();
const entries = fileDescriptors.map((descriptor) => {
  const relative = String(descriptor.path || '').replace(/\\/g, '/');
  if (!relative || relative.startsWith('/') || relative.split('/').includes('..') || seen.has(relative)) {
    throw new Error('Unsafe or duplicate Rime payload path: ' + relative);
  }
  seen.add(relative);
  return { path: relative, contents: fs.readFileSync(path.join(runtime, relative)) };
}).sort((left, right) => left.path.localeCompare(right.path));

const archive = makeDeterministicZip(entries);
fs.mkdirSync(packages, { recursive: true });
const archiveName = dataVersion + '.zip';
const archivePath = path.join(packages, archiveName);
fs.writeFileSync(archivePath, archive);

const files = entries.map((entry) => ({
  path: entry.path,
  size: entry.contents.length,
  sha256: sha256(entry.contents)
}));
const packageManifest = {
  formatVersion: 1,
  packageId,
  dataVersion,
  librimeVersion: runtimeManifest.librimeVersion,
  archive: {
    path: 'packages/' + archiveName,
    format: 'zip',
    size: archive.length,
    sha256: sha256(archive)
  },
  unpackedSize: files.reduce((sum, file) => sum + file.size, 0),
  files
};
fs.writeFileSync(path.join(root, 'rime/package.json'), JSON.stringify(packageManifest, null, 2) + '\n');
process.stdout.write('Rime package ready: ' + archivePath + ' (' + archive.length + ' bytes)\n');
