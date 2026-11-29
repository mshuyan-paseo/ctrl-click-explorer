import assert from 'node:assert/strict';
import { test } from 'node:test';
import { installClickExplorer, isExecutablePath } from '../client/web.ts';

function harness(options = {}) {
  let handler;
  const opens = [], requests = [], reveals = [], errors = [], asks = [];
  const doc = {
    addEventListener(name, fn, capture) { assert.equal(name, 'click'); assert.equal(capture, true); handler = fn; },
    removeEventListener(name, fn, capture) { assert.equal(handler, fn); assert.equal(capture, true); handler = undefined; },
  };
  const desktop = options.desktop ?? { platform: 'win32', editor: {
    listTargets: async () => [{ id: 'explorer', kind: 'file-manager' }],
    openTarget: async input => { reveals.push(input); },
  } };
  const cleanup = installClickExplorer({
    openPath: async path => { opens.push(path); return options.open?.(path); },
    resolvePath: async path => {
      requests.push(path);
      return options.resolve ? options.resolve(path) : { path, directory: path, kind: 'directory' };
    },
  }, {
    document: doc,
    desktop,
    showError: message => errors.push(message),
    confirm: async message => { asks.push(message); return options.confirm ? options.confirm(message) : true; },
  });
  const click = (href, overrides = {}) => {
    const event = { isTrusted: true, button: 0, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
      target: { closest: () => ({ getAttribute: () => href }) }, prevented: false, stopped: false,
      preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...overrides };
    handler?.(event); return event;
  };
  return { opens, requests, reveals, errors, asks, click, cleanup, get mounted() { return !!handler; } };
}
const settled = () => new Promise(resolve => setImmediate(resolve));

test('a plain click opens the file through its default application', async () => {
  const h = harness();
  const event = h.click('C:/work/报告 最终版.pdf');
  await settled();
  assert.equal(event.prevented, true); assert.equal(event.stopped, true);
  assert.deepEqual(h.opens, ['C:\\work\\报告 最终版.pdf']);
  assert.deepEqual(h.reveals, []);
  h.cleanup(); assert.equal(h.mounted, false);
});

test('file URL links rendered by Paseo open the same way', async () => {
  const h = harness();
  h.click('file:///E:/workspace/demo-app/agents/deployer/docs/frontend-integration-api.md:1');
  await settled();
  assert.deepEqual(h.opens, ['E:\\workspace\\demo-app\\agents\\deployer\\docs\\frontend-integration-api.md']);
  h.cleanup();
});

test('Ctrl+click still reveals the file in the file manager', async () => {
  const h = harness({ resolve: path => ({ path, directory: 'C:\\work', kind: 'file' }) });
  h.click('C:/work/report.md:12', { ctrlKey: true });
  await settled();
  assert.deepEqual(h.opens, []);
  assert.deepEqual(h.reveals, [{ editorId: 'explorer', workspacePath: 'C:\\work', filePath: 'C:\\work\\report.md' }]);
  h.cleanup();
});

test('executables ask first and a cancel never launches anything', async () => {
  const cancelled = harness({ confirm: () => false });
  cancelled.click('C:/work/app.exe:12'); await settled();
  assert.equal(cancelled.asks.length, 1); assert.deepEqual(cancelled.opens, []);
  cancelled.cleanup();

  const accepted = harness({ confirm: () => true });
  accepted.click('C:/work/app.exe:12'); await settled();
  assert.equal(accepted.asks.length, 1); assert.deepEqual(accepted.opens, ['C:\\work\\app.exe']);
  accepted.cleanup();
});

test('non-executable files never interrupt the user with a confirmation', async () => {
  const h = harness();
  for (const href of ['C:/work/report.md', 'C:/work/data.json', 'C:/work/图片.png', 'C:/work/archive.zip']) {
    h.click(href); await settled();
  }
  assert.equal(h.asks.length, 0);
  assert.deepEqual(h.opens, ['C:\\work\\report.md', 'C:\\work\\data.json', 'C:\\work\\图片.png', 'C:\\work\\archive.zip']);
  h.cleanup();
});

test('websites, unsupported modifiers and synthetic clicks remain untouched', async () => {
  const h = harness();
  for (const [href, mods] of [['https://example.com', {}], ['C:/work', { altKey: true }], ['C:/work', { button: 1 }], ['C:/work', { isTrusted: false }], ['C:/work', { shiftKey: true }], ['C:/work/a.ts', { metaKey: true }]]) {
    const event = h.click(href, mods); assert.equal(event.prevented, false);
  }
  await settled(); assert.equal(h.requests.length, 0); assert.equal(h.opens.length, 0); h.cleanup();
});

test('daemon failures surface as an error dialog', async () => {
  const h = harness({ open: async () => { throw new Error('目录或文件不存在，或无法访问（ENOENT）'); } });
  h.click('C:/missing'); await settled();
  assert.match(h.errors[0], /无法用系统默认程序打开/);
  assert.match(h.errors[0], /ENOENT/);
  h.cleanup();
});

test('disabling the plugin during the confirmation cancels the pending open', async () => {
  let finish;
  const h = harness({ confirm: () => new Promise(resolve => { finish = resolve; }) });
  h.click('C:/work/app.exe'); h.cleanup();
  finish(true); await settled();
  assert.deepEqual(h.opens, []);
});

test('browser and non-Windows clients do not register a handler', () => {
  for (const desktop of [undefined, { platform: 'darwin', editor: {} }]) {
    installClickExplorer({
      openPath: async () => { throw new Error('unused'); },
      resolvePath: async () => { throw new Error('unused'); },
    }, {
      document: { addEventListener() { assert.fail('must not register'); } }, desktop,
      showError() {}, confirm: async () => true,
    })();
  }
});

test('only code-executing extensions require confirmation', () => {
  for (const path of ['C:\\a\\setup.exe', 'C:\\a\\run.cmd', 'C:\\a\\link.lnk', 'C:\\a\\script.ps1']) {
    assert.equal(isExecutablePath(path), true, path);
  }
  for (const path of ['C:\\a\\report.md', 'C:\\a\\archive.zip', 'C:\\a\\no-extension', 'C:\\a\\.env']) {
    assert.equal(isExecutablePath(path), false, path);
  }
});
