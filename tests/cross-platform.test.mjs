import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

// Files that run in the React Native bundle as well as the web one.
const CROSS_PLATFORM = [
  'index.client.ts', 'index.server.ts', 'client/gesture.ts', 'client/dom.ts', 'client/identity.ts',
  'client/toast.tsx', 'client/settings.tsx',
  'shared/local-path.ts', 'shared/open-path.ts', 'shared/path-mapping.ts', 'shared/resolve-path.ts',
  'server/local-path.ts', 'server/open-path.ts',
];
const WEB_ONLY = ['client/web.ts'];
const FORBIDDEN = [
  [/\b(window|document|navigator|localStorage)\s*(\.|\[)/, 'a DOM global'],
  [/typeof\s+(window|document|navigator|localStorage)\b/, 'a DOM global'],
  [/\bclassName\s*=/, 'className='], [/\bonClick\s*=/, 'onClick='],
];

test('cross-platform sources never touch web-only globals or props', () => {
  for (const file of CROSS_PLATFORM) {
    const source = read(file);
    // Comments may mention the DOM; code may not.
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    for (const [pattern, name] of FORBIDDEN) assert.doesNotMatch(code, pattern, `${file} must not use ${name}`);
  }
});

test('web-only code is confined to client/web.ts, guarded, and free of alert', () => {
  const source = read('client/web.ts');
  assert.doesNotMatch(source, /\balert\s*\(/, 'blocking alerts are replaced by toasts');
  assert.doesNotMatch(source, /\/\/\/\s*<reference\s+lib="dom"/);
  // Top-level statements must not dereference window/document: every use sits inside a function body.
  const topLevel = source.replace(/^(export\s+)?function\s+\w*\([^)]*\)[^{]*\{[\s\S]*?^\}/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(topLevel, /\b(window|document)\s*\./);
});

test('tsconfig does not pull in the DOM library', () => {
  const config = JSON.parse(read('tsconfig.json'));
  const lib = config.compilerOptions.lib ?? [];
  assert.deepEqual(lib.filter(name => /dom/i.test(name)), []);
});
