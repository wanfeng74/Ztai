const fs = require('fs');
const path = require('path');

const uiRoot = path.resolve(__dirname, '..', 'ui');
const repoRoot = path.resolve(uiRoot, '..');
function patch(relativePath, transform) {
  const file = path.join(uiRoot, relativePath);
  const before = fs.readFileSync(file, 'utf8');
  const after = transform(before);
  if (after !== before) fs.writeFileSync(file, after, 'utf8');
}

patch('node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/parser.js', source =>
  source.replace("compiler.parseComponent(content, { pad: 'line' })", "compiler.parse(content, { pad: 'line' }).descriptor")
);
patch('node_modules/aiot-vue-cli/cli-libs/index.js', source =>
  source.replace(/path\.resolve\(__dirname, '\.\/vue\/packages\/vue-template-compiler\/(?:index|build)\.js'\)/g, "'@vue/compiler-sfc'")
);
patch('node_modules/aiot-vue-cli/src/libs/parser.js', source =>
  source.replace('compiler.parseComponent(content, { pad: true })', 'compiler.parse(content, { pad: true }).descriptor')
);
patch('node_modules/aiot-vue-cli/web-loaders/falcon-vue-loader/lib/template-compiler/index.js', source =>
  source.replace(/compiler\.compile(?:Template)?(?=\s*$)/gm, 'compiler.compileTemplate')
);
patch('node_modules/aiot-vue-cli/src/libs/rollup.config.js', source =>
  source.replace('const replaceValues = {}', "const replaceValues = { 'defineComponent': '' }")
);
patch('node_modules/aiot-vue-cli/src/steps/manifest.js', source => {
  const marker = '  let files = await helper.walk(DIST_DIR)';
  if (source.includes('LOLIAPP_RIME_RUNTIME')) {
    const blockStart = source.indexOf('  // LOLIAPP_RIME_RUNTIME:');
    const blockEnd = source.indexOf(marker, blockStart);
    if (blockStart < 0 || blockEnd < 0) throw new Error('Unable to replace Rime packaging step');
    return source.slice(0, blockStart) + [
      '  // LOLIAPP_RIME_RUNTIME: ship only the small manifest; the large dictionary',
      '  // archive is downloaded at runtime to /userdisk/loliapp/rime/packages (app.js).',
      "  const rimeProject = path.resolve(appInfo.getAppRoot(), '..', 'rime');",
      "  const rimeTarget = path.resolve(DIST_DIR, 'rime');",
      "  if (fs.existsSync(rimeProject)) {",
      '    fs.rmSync(rimeTarget, { recursive: true, force: true });',
      "    fs.mkdirSync(rimeTarget, { recursive: true });",
      "    fs.copyFileSync(path.resolve(rimeProject, 'package.json'), path.resolve(rimeTarget, 'package.json'));",
      '    // LOLIAPP_RIME_LICENSES: ship notices and full license texts with the manifest.',
      "    fs.cpSync(path.resolve(rimeProject, 'licenses'), path.resolve(rimeTarget, 'licenses'), { recursive: true });",
      "    fs.copyFileSync(path.resolve(rimeProject, 'THIRD_PARTY_NOTICES.md'), path.resolve(rimeTarget, 'THIRD_PARTY_NOTICES.md'));",
      '  }',
      ''
    ].join('\n') + source.slice(blockEnd);
  }
  if (!source.includes(marker)) throw new Error('Unable to patch Rime runtime packaging step');
  return source.replace(marker, [
    '  // LOLIAPP_RIME_RUNTIME: ship only the small manifest; the large dictionary',
    '  // archive is downloaded at runtime to /userdisk/loliapp/rime/packages (app.js).',
    "  const rimeProject = path.resolve(appInfo.getAppRoot(), '..', 'rime');",
    "  const rimeTarget = path.resolve(DIST_DIR, 'rime');",
    "  if (fs.existsSync(rimeProject)) {",
    '    fs.rmSync(rimeTarget, { recursive: true, force: true });',
    "    fs.mkdirSync(rimeTarget, { recursive: true });",
    "    fs.copyFileSync(path.resolve(rimeProject, 'package.json'), path.resolve(rimeTarget, 'package.json'));",
    '    // LOLIAPP_RIME_LICENSES: ship notices and full license texts with the manifest.',
    "    fs.cpSync(path.resolve(rimeProject, 'licenses'), path.resolve(rimeTarget, 'licenses'), { recursive: true });",
    "    fs.copyFileSync(path.resolve(rimeProject, 'THIRD_PARTY_NOTICES.md'), path.resolve(rimeTarget, 'THIRD_PARTY_NOTICES.md'));",
    '  }',
    marker,
  ].join('\n'));
});

const requestedNativeTarget = String(
  process.env.LOLIAPP_NATIVE_TARGET ||
  (process.env.ISCVI === 'true' ? 'cvi' : 'x7')
).toLowerCase();
if (requestedNativeTarget !== 'x7' && requestedNativeTarget !== 's6' &&
    requestedNativeTarget !== 'cvi' && requestedNativeTarget !== 'cva') {
  throw new Error('Unsupported native target: ' + requestedNativeTarget);
}
const nativeSource = path.join(
  repoRoot,
  'jsapi',
  'produce',
  'libjsapi_bridge_' + requestedNativeTarget + '.so'
);
const nativeTarget = path.join(uiRoot, 'libs', 'libjsapi_bridge.so');
if (!fs.existsSync(nativeSource)) {
  throw new Error('Missing ' + requestedNativeTarget.toUpperCase() + ' native library: ' + nativeSource);
}
fs.mkdirSync(path.dirname(nativeTarget), { recursive: true });
fs.copyFileSync(nativeSource, nativeTarget);

process.stdout.write(
  'aiot-vue-cli patched and ' + requestedNativeTarget.toUpperCase() + ' native library synchronized\n'
);
