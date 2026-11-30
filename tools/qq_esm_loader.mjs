import { readFile } from 'node:fs/promises';

// The app sources are ES modules, while this legacy package has no "type" field.
// Load only our source files as ESM; dependencies keep Node's normal behavior.
export async function load(url, context, nextLoad) {
  if (url.startsWith('file:') && url.includes('/ui/src/res/')) {
    return {
      format: 'module',
      source: await readFile(new URL(url), 'utf8'),
      shortCircuit: true,
    };
  }
  return nextLoad(url, context);
}
