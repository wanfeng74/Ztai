const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../..');
const runtime = path.join(root, 'rime/runtime');
const relativeFiles = [
  'shared/default.yaml',
  'shared/loli_wanxiang_pure.schema.yaml',
  'shared/loli_wanxiang_t9.schema.yaml',
  'build/default.yaml',
  'build/loli_wanxiang_pure.prism.bin',
  'build/loli_wanxiang_pure.schema.yaml',
  'build/loli_wanxiang_t9.prism.bin',
  'build/loli_wanxiang_t9.schema.yaml',
  'build/wanxiang_pure.reverse.bin',
  'build/wanxiang_pure.table.bin'
];

const files = relativeFiles.map((relativePath) => {
  const absolutePath = path.join(runtime, relativePath);
  const contents = fs.readFileSync(absolutePath);
  return {
    path: relativePath,
    size: contents.length,
    sha256: crypto.createHash('sha256').update(contents).digest('hex')
  };
});

const manifest = {
  packageId: 'wanxiang-pure-17.2.5-loli.1',
  dataVersion: 'wanxiang-pure-17.2.5+loli.1',
  librimeVersion: '1.16.1',
  schemes: ['loli_wanxiang_pure', 'loli_wanxiang_t9'],
  adaptation: 'Pure dictionary without grammar/Lua; project T9 schema added',
  files
};
fs.writeFileSync(path.join(runtime, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
