/**
 * verify:ui — ctrl-click-explorer real-browser E2E gate (dispatch 82-B2, G5; R139/C3).
 *
 * COVERAGE BOUNDARY — what is real and what is a host double:
 *  - REAL in this gate: esbuild bundles the production plugin client entry
 *    (`index.client.ts`, `client/gesture.ts`, `client/web.ts`, `client/toast.tsx`,
 *    `client/settings.tsx`); a real headless Chromium/Edge browser renders the DOM,
 *    lays out pixels, and dispatches trusted mouse/touch clicks through the capture
 *    listener. The desktop viewport is 1200x900; a separate 390x844 touch context
 *    emulates `(pointer: coarse)` and taps real controls.
 *  - HOST DOUBLES, not the Paseo app: `@getpaseo/plugin` / `/client` / `/client/ui`
 *    are aliased to `tests/ui-e2e/host-dom.tsx`; the PageLayout/SettingsCard/toast/
 *    dialog DOM, the `window.paseoDesktop` bridge and all RPC servers are local
 *    fixtures. There is no Paseo daemon/Electron process, no plugin install or
 *    reload, no real host CSS/slot implementation, and no real explorer.exe /
 *    rundll32 launch. This gate proves plugin behaviour against the recorded host
 *    contract; real Paseo host layout/window chrome and real OS opening remain
 *    manual/real-host checks. Coarse-pointer emulation is not physical touch hardware.
 */
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { launchHeadlessBrowser } from './launch-browser.mjs';

// Alias the SDK entries to the REAL host-dom file path so esbuild dedupes them
// with the fixture's relative import (one shared fixture state instance).
const hostDomPath = resolve('tests/ui-e2e/host-dom.tsx');
const bundle = await build({
  entryPoints: ['tests/ui-e2e/fixture.tsx'],
  bundle: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  jsx: 'automatic',
  sourcemap: 'inline',
  define: { 'process.env.NODE_ENV': '"production"' },
  plugins: [{
    name: 'browser-host',
    setup(builder) {
      builder.onResolve({ filter: /^(react-native|@getpaseo\/plugin(?:\/client(?:\/ui)?)?)$/ }, () => ({ path: hostDomPath }));
    },
  }],
});

const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;font:14px system-ui;background:#f5f5f6;color:#222}a{color:#1a6fb0}</style></head><body><div id="root"></div><script>${bundle.outputFiles[0].text.replaceAll('</script', '<\\/script')}</script></body></html>`;
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.end(html);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;

const browser = await launchHeadlessBrowser();
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
page.setDefaultTimeout(8000);
const pageErrors = [];
page.on('pageerror', (error) => pageErrors.push(error.stack ?? error.message));
page.on('console', (msg) => { if (msg.type() === 'error') pageErrors.push(msg.text()); });

let count = 0;
async function test(name, fn) {
  await fn();
  count += 1;
  console.log(`PASS ${count}: ${name}`);
}

const rectOf = (selector) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}, selector);

const msgLink = (href) => page.locator(`article[data-message-id="m1"] a[href="${href}"]`);
const state = () => page.evaluate(() => ({
  opens: window.fixture.opens,
  reveals: window.fixture.reveals,
  hostClicks: window.fixture.hostClicks,
  rpcCalls: window.fixture.rpcCalls,
  toasts: window.fixture.toasts,
}));

try {
  await page.goto(url);
  await page.waitForSelector('article[data-message-id="m1"] a');
  // Identity confirmation mounts the gesture and registers the toast pill + settings screen.
  await page.waitForFunction(() => window.fixture.pills.size > 0 && window.fixture.screens.size > 0);

  await test('真实左键单击消息区本地路径链接 → openLocalPath 收到规范化路径，宿主未收到原点击', async () => {
    const rect = await rectOf('article[data-message-id="m1"] a[href="C:/work/报告 最终版.pdf"]');
    assert.ok(rect && rect.height > 0 && rect.width > 0, `link must have real pixels: ${JSON.stringify(rect)}`);
    await msgLink('C:/work/报告 最终版.pdf').click();
    await page.waitForFunction(() => window.fixture.opens.length === 1);
    const s = await state();
    assert.deepEqual(s.opens, [{ path: 'C:\\work\\报告 最终版.pdf' }], 'direct target sends only path, no confirmation witness');
    assert.equal(s.hostClicks.filter((c) => c.href === 'C:/work/报告 最终版.pdf').length, 0, 'takeover stops the host handler');
    assert.equal(s.reveals.length, 0);
  });

  await test('嵌套 Markdown 链接（strong>em>a，file:/// 带行号）真实点击同样打开', async () => {
    await msgLink('file:///E:/workspace/demo/docs/api.md:1').click();
    await page.waitForFunction(() => window.fixture.opens.length === 2);
    const s = await state();
    assert.equal(s.opens[1].path, 'E:\\workspace\\demo\\docs\\api.md');
  });

  await test('真实 Ctrl+点击 → 桌面桥 file-manager 定位选中，零打开', async () => {
    await msgLink('C:/work/报告 最终版.pdf').click({ modifiers: ['Control'] });
    await page.waitForFunction(() => window.fixture.reveals.length === 1);
    const s = await state();
    assert.deepEqual(s.reveals, [{ editorId: 'explorer', workspacePath: 'C:\\work', filePath: 'C:\\work\\报告 最终版.pdf' }]);
    assert.equal(s.opens.length, 2, 'Ctrl+click never opens');
  });

  await test('.exe 夹具：确认框真实像素可见 → 点「取消」零启动 → 再点「打开」回传 confirmedTarget', async () => {
    await msgLink('C:/work/setup.exe:12').click();
    await page.waitForSelector('[data-dialog-box]');
    const box = await rectOf('[data-dialog-box]');
    assert.ok(box && box.height > 0, `dialog must have real pixels: ${JSON.stringify(box)}`);
    const message = await page.locator('[data-dialog-message]').textContent();
    assert.equal(message, '将用系统默认程序打开此文件：\nC:\\work\\setup.exe\n该类型可能会执行代码');
    const opensBefore = (await state()).opens.length;
    await page.locator('[data-dialog-cancel]').click();
    await page.waitForSelector('[data-dialog-box]', { state: 'detached' });
    await page.waitForTimeout(150);
    assert.equal((await state()).opens.length, opensBefore, 'cancel launches nothing');
    // Click the link again and accept.
    await msgLink('C:/work/setup.exe:12').click();
    await page.waitForSelector('[data-dialog-box]');
    await page.locator('[data-dialog-ok]').click();
    await page.waitForFunction((before) => window.fixture.opens.length === before + 1, opensBefore);
    const s = await state();
    assert.deepEqual(s.opens.at(-1), { path: 'C:\\work\\setup.exe', confirmedTarget: 'C:\\work\\setup.exe' });
  });

  await test('R83 真实浏览器：.pps 确认框像素可见且取消零启动、接受只回传见证；字面 K.exe 指向 k.exe 时同时展示实际文件', async () => {
    await page.evaluate(() => {
      window.fixture.setResolve((path) => {
        if (path === 'C:\\work\\slides.pps') {
          return { exists: true, path, directory: 'C:\\work', kind: 'file', realPath: path, decision: 'confirm', reason: 'not-known-inert' };
        }
        if (path === 'C:\\work\\K.exe') {
          return { exists: true, path, directory: 'C:\\work', kind: 'file', realPath: 'C:\\work\\k.exe', decision: 'confirm', reason: 'not-known-inert' };
        }
        return { exists: true, path, directory: 'C:\\work', kind: 'file', realPath: path, decision: 'direct', reason: 'known-inert' };
      });
    });
    const opensBefore = (await state()).opens.length;
    await msgLink('C:/work/slides.pps').click();
    await page.waitForSelector('[data-dialog-box]');
    const ppsBox = await rectOf('[data-dialog-box]');
    assert.ok(ppsBox && ppsBox.width > 0 && ppsBox.height > 0, `.pps confirmation dialog must have real pixels: ${JSON.stringify(ppsBox)}`);
    assert.equal(await page.locator('[data-dialog-message]').textContent(), '将用系统默认程序打开此文件：\nC:\\work\\slides.pps\n该类型可能会执行代码');
    await page.locator('[data-dialog-cancel]').click();
    await page.waitForSelector('[data-dialog-box]', { state: 'detached' });
    await page.waitForTimeout(150);
    assert.equal((await state()).opens.length, opensBefore, 'cancelling legacy binary .pps never sends an open RPC');
    await msgLink('C:/work/slides.pps').click();
    await page.waitForSelector('[data-dialog-box]');
    await page.locator('[data-dialog-ok]').click();
    await page.waitForFunction((before) => window.fixture.opens.length === before + 1, opensBefore);
    assert.deepEqual((await state()).opens.at(-1), { path: 'C:\\work\\slides.pps', confirmedTarget: 'C:\\work\\slides.pps' }, '.pps opens only after consent with its displayed literal target as witness');

    const opensAfterPps = (await state()).opens.length;
    await msgLink('C:/work/K.exe').click();
    await page.waitForSelector('[data-dialog-box]');
    const kelvinBox = await rectOf('[data-dialog-box]');
    assert.ok(kelvinBox && kelvinBox.width > 0 && kelvinBox.height > 0, `Kelvin-lookalike confirmation dialog must have real pixels: ${JSON.stringify(kelvinBox)}`);
    assert.equal(await page.locator('[data-dialog-message]').textContent(), '将用系统默认程序打开此文件：\nC:\\work\\K.exe\n（实际文件：C:\\work\\k.exe）\n该类型可能会执行代码', 'ASCII-only folding must not hide the ASCII real file behind a Kelvin-sign literal');
    await page.locator('[data-dialog-cancel]').click();
    await page.waitForSelector('[data-dialog-box]', { state: 'detached' });
    await page.waitForTimeout(150);
    assert.equal((await state()).opens.length, opensAfterPps, 'cancelling the Kelvin-lookalike confirmation never opens the ASCII real file or hides it');
    await page.evaluate(() => window.fixture.setResolve(null));
  });

  await test('224-B CCE-01/02：服务端真实路径判定驱动确认并显示真实文件名；超长外部原因 toast 有界且像素可见', async () => {
    // CCE-01: resolve reports the server's literal-or-real judgement and the real long path;
    // the client asks first (showing the real file name) while opening the literal path.
    await page.evaluate(() => {
      window.fixture.setResolve((path) => path === 'C:\\work\\setup.exe'
        ? {
            exists: true,
            path: 'C:\\work\\MACRO~1.DOC',
            directory: 'C:\\work',
            kind: 'file',
            realPath: 'C:\\work\\macro-enabled-document.docm',
            decision: 'confirm',
            reason: 'not-known-inert',
          }
        : { exists: true, path, directory: path.replace(/[\\/][^\\/]*$/, ''), kind: 'file', realPath: path, decision: 'direct', reason: 'known-inert' });
    });
    const opensBefore = (await state()).opens.length;
    await msgLink('C:/work/setup.exe:12').click();
    await page.waitForSelector('[data-dialog-box]');
    const box = await rectOf('[data-dialog-box]');
    assert.ok(box && box.height > 0, `short-name confirmation dialog pixels: ${JSON.stringify(box)}`);
    const confirmMessage = await page.locator('[data-dialog-message]').textContent();
    assert.ok(confirmMessage.includes('macro-enabled-document.docm'), `real long file name is shown: ${confirmMessage}`);
    assert.ok(confirmMessage.includes('C:\\work\\MACRO~1.DOC'), `literal opened path is shown too: ${confirmMessage}`);
    assert.ok(confirmMessage.includes('（实际文件：C:\\work\\macro-enabled-document.docm）'), `actual target is labelled as such: ${confirmMessage}`);
    await page.locator('[data-dialog-cancel]').click();
    await page.waitForSelector('[data-dialog-box]', { state: 'detached' });
    assert.equal((await state()).opens.length, opensBefore, 'cancel never opens the short-name alias');
    await msgLink('C:/work/setup.exe:12').click();
    await page.waitForSelector('[data-dialog-box]');
    await page.locator('[data-dialog-ok]').click();
    await page.waitForFunction((before) => window.fixture.opens.length === before + 1, opensBefore);
    const opened = (await state()).opens.at(-1);
    assert.deepEqual(opened, { path: 'C:\\work\\MACRO~1.DOC', confirmedTarget: 'C:\\work\\macro-enabled-document.docm' }, 'confirmedTarget is the displayed actual target; literal short path is opened');

    // CCE-02: a huge neutral external reason reaches the real mounted host toast bounded,
    // keeping the fixed title and the truncation marker.
    await page.evaluate(() => {
      window.fixture.setResolve(null);
      window.fixture.setOpen(async () => { throw new Error('diagnostic '.repeat(5000)); });
      window.fixture.toasts = [];
      window.fixture.toastEmitter.emit();
    });
    await msgLink('C:/work/报告 最终版.pdf').click();
    await page.waitForFunction(() => window.fixture.toasts.some((t) => t.message.startsWith('无法用系统默认程序打开\n')));
    const boundedToast = await page.evaluate(() => {
      const el = [...document.querySelectorAll('[data-toast-host] [role="alert"]')].find((n) => n.textContent.includes('无法用系统默认程序打开'));
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { text: el.textContent, height: r.height, width: r.width };
    });
    assert.ok(boundedToast && boundedToast.height > 0 && boundedToast.width > 0, `bounded error toast pixels: ${JSON.stringify(boundedToast)}`);
    assert.ok(boundedToast.text.length <= 1000, `host toast stays bounded <=1000, got ${boundedToast.text.length}`);
    assert.ok(boundedToast.text.includes('无法用系统默认程序打开\n'), 'fixed title preserved');
    assert.ok(boundedToast.text.includes('…[truncated]'), 'truncation marker visible in the host toast');
    await page.evaluate(() => {
      window.fixture.setOpen(null);
      window.fixture.toasts = [];
      window.fixture.toastEmitter.emit();
    });
  });

  await test('228-B CCE-F2：真实浏览器确认框同时展示字面打开路径与实际真实文件，普通 .exe 只展示字面路径', async () => {
    await page.evaluate(() => {
      window.fixture.setResolve((path) => path === 'C:\\work\\setup.exe'
        ? {
            exists: true,
            path: 'C:\\work\\report.exe',
            directory: 'C:\\work',
            kind: 'file',
            realPath: 'C:\\work\\really-a-benign-notes.txt',
            decision: 'confirm',
            reason: 'not-known-inert',
          }
        : { exists: true, path, directory: 'C:\\work', kind: 'file', realPath: path, decision: 'direct', reason: 'known-inert' });
    });
    const opensBefore = (await state()).opens.length;
    await msgLink('C:/work/setup.exe:12').click();
    await page.waitForSelector('[data-dialog-box]');
    const reportedBox = await rectOf('[data-dialog-box]');
    assert.ok(reportedBox && reportedBox.height > 0 && reportedBox.width > 0, `reverse-alias dialog pixels: ${JSON.stringify(reportedBox)}`);
    const reverseMessage = await page.locator('[data-dialog-message]').textContent();
    assert.equal(
      reverseMessage,
      '将用系统默认程序打开此文件：\nC:\\work\\report.exe\n（实际文件：C:\\work\\really-a-benign-notes.txt）\n该类型可能会执行代码',
      'literal .exe entry AND the harmless real target are both visible',
    );
    await page.locator('[data-dialog-cancel]').click();
    await page.waitForSelector('[data-dialog-box]', { state: 'detached' });
    await page.waitForTimeout(100);
    assert.equal((await state()).opens.length, opensBefore, 'cancel never opens the literal .exe symlink');

    // Ordinary .exe: real path normalizes to the literal path → only the literal path is shown.
    await page.evaluate(() => {
      window.fixture.setResolve((path) => path === 'C:\\work\\setup.exe'
        ? { exists: true, path, directory: 'C:\\work', kind: 'file', realPath: path, decision: 'confirm', reason: 'not-known-inert' }
        : { exists: true, path, directory: 'C:\\work', kind: 'file', realPath: path, decision: 'direct', reason: 'known-inert' });
    });
    await msgLink('C:/work/setup.exe:12').click();
    await page.waitForSelector('[data-dialog-box]');
    const ordinaryMessage = await page.locator('[data-dialog-message]').textContent();
    assert.equal(ordinaryMessage, '将用系统默认程序打开此文件：\nC:\\work\\setup.exe\n该类型可能会执行代码');
    assert.ok(!ordinaryMessage.includes('实际文件'), 'ordinary .exe is not cluttered with a duplicate real path');
    await page.locator('[data-dialog-cancel]').click();
    await page.waitForSelector('[data-dialog-box]', { state: 'detached' });
    assert.equal((await state()).opens.length, opensBefore);
    await page.evaluate(() => window.fixture.setResolve(null));
  });

  await test('228-B CCE-F3：真实通知条面对超长外部原因与极端映射路径仍保留标题、完整/关键 origin 与指引，总长≤1000 且敏感信息零泄漏', async () => {
    await page.evaluate(() => {
      window.fixture.toasts = [];
      window.fixture.toastEmitter.emit();
      window.fixture.setResolve(null);
      window.fixture.emitMappings([{ linux: '/e/', windows: 'E:\\' }]);
      window.fixture.setOpen(async () => {
        throw new Error(`启动失败：contact leaked.person@example.invalid PGPASSWORD=syntheticPGPASS789 backup 'D:\\CorpSecrets\\annual report.txt' failed ` + 'verbosity '.repeat(180) + 'end-of-reason');
      });
    });
    await msgLink('/e/work/a.md').click();
    await page.waitForFunction(() => window.fixture.toasts.some((t) => t.message.startsWith('无法用系统默认程序打开\n')));
    const longReasonToast = await page.evaluate(() => {
      const el = [...document.querySelectorAll('[data-toast-host] [role="alert"]')].find((n) => n.textContent.includes('无法用系统默认程序打开'));
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { text: el.textContent, height: r.height, width: r.width };
    });
    assert.ok(longReasonToast && longReasonToast.height > 0 && longReasonToast.width > 0, `long-reason toast pixels: ${JSON.stringify(longReasonToast)}`);
    const origin = '\n\n链接中的 Linux 路径 /e/work/a.md 按“Linux 路径映射”设置换算为 E:\\work\\a.md；如果本机位置不同，请在设置中调整映射。';
    assert.ok(longReasonToast.text.length <= 1000, `toast stays strictly <=1000: ${longReasonToast.text.length}`);
    assert.ok(longReasonToast.text.startsWith('无法用系统默认程序打开\n'), 'fixed title preserved');
    assert.ok(longReasonToast.text.includes(origin), `complete origin survives a verbose reason: ${longReasonToast.text.slice(-140)}`);
    for (const marker of ['启动失败', '[邮箱已隐藏]', 'PGPASSWORD=[REDACTED]', '[路径已隐藏]', '…[truncated]']) {
      assert.ok(longReasonToast.text.includes(marker), `redacted reason keeps ${marker}: ${longReasonToast.text}`);
    }
    for (const secret of ['leaked.person@example.invalid', 'syntheticPGPASS789', 'CorpSecrets', 'annual report.txt', 'end-of-reason']) {
      assert.ok(!longReasonToast.text.includes(secret), `toast must not leak/retain ${secret}: ${longReasonToast.text}`);
    }

    // Extreme mapped paths: both functional paths keep their identifying head/tail and the
    // guidance sentence while the external reason is still redacted within the remaining budget.
    await page.evaluate(() => {
      window.fixture.toasts = [];
      window.fixture.toastEmitter.emit();
      const anchor = document.createElement('a');
      anchor.id = 'huge-mapped-path-228b';
      anchor.setAttribute('href', `/e/${'deep-segment/'.repeat(90)}report.md`);
      anchor.textContent = 'extreme mapped path';
      const p = document.createElement('p');
      p.appendChild(anchor);
      document.querySelector('article[data-message-id="m1"]').appendChild(p);
    });
    await page.locator('#huge-mapped-path-228b').click();
    await page.waitForFunction(() => window.fixture.toasts.some((t) => t.message.startsWith('无法用系统默认程序打开\n')));
    const extremeToast = await page.evaluate(() => {
      const el = [...document.querySelectorAll('[data-toast-host] [role="alert"]')].find((n) => n.textContent.includes('无法用系统默认程序打开'));
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { text: el.textContent, height: r.height, width: r.width };
    });
    assert.ok(extremeToast && extremeToast.height > 0 && extremeToast.width > 0, `extreme-path toast pixels: ${JSON.stringify(extremeToast)}`);
    assert.ok(extremeToast.text.length <= 1000, `extreme toast <=1000: ${extremeToast.text.length}`);
    for (const marker of ['无法用系统默认程序打开\n', '启动失败', '链接中的 Linux 路径 /e/deep-segment/', '换算为 E:\\deep-segment\\', '如果本机位置不同，请在设置中调整映射。', 'report.md', '…[truncated]', '[邮箱已隐藏]', 'PGPASSWORD=[REDACTED]']) {
      assert.ok(extremeToast.text.includes(marker), `extreme toast keeps ${marker}: ${extremeToast.text}`);
    }
    for (const secret of ['leaked.person@example.invalid', 'syntheticPGPASS789', 'CorpSecrets', 'annual report.txt']) {
      assert.ok(!extremeToast.text.includes(secret), `extreme toast must not leak ${secret}`);
    }
    await page.evaluate(() => {
      document.querySelector('#huge-mapped-path-228b')?.parentElement?.remove();
      window.fixture.setOpen(null);
      window.fixture.emitMappings([]);
      window.fixture.toasts = [];
      window.fixture.toastEmitter.emit();
    });
  });

  await test('228-B CCE-F5：真实浏览器点击名为 release.exe 的目录不弹可执行确认，直接按目录打开', async () => {
    await page.evaluate(() => {
      window.fixture.setResolve((path) => path.endsWith('release.exe')
        ? { exists: true, path: 'C:\\work\\release.exe', directory: 'C:\\work', kind: 'directory', realPath: null, decision: 'direct', reason: 'directory' }
        : { exists: true, path, directory: path.replace(/[\\/][^\\/]*$/, ''), kind: 'file', realPath: path, decision: 'direct', reason: 'known-inert' });
      const anchor = document.createElement('a');
      anchor.id = 'dir-release-228b';
      anchor.setAttribute('href', 'C:/work/release.exe');
      anchor.textContent = 'release.exe folder';
      const p = document.createElement('p');
      p.appendChild(anchor);
      document.querySelector('article[data-message-id="m1"]').appendChild(p);
    });
    const opensBefore = (await state()).opens.length;
    await page.locator('#dir-release-228b').click();
    await page.waitForFunction((before) => window.fixture.opens.length === before + 1, opensBefore);
    await page.waitForTimeout(150);
    const s = await state();
    assert.deepEqual(s.opens.at(-1), { path: 'C:\\work\\release.exe' }, 'directory opens as a folder with path alone, no confirmation witness');
    assert.equal(await page.locator('[data-dialog-box]').count(), 0, 'no executable confirmation for a directory named release.exe');
    await page.evaluate(() => {
      document.querySelector('#dir-release-228b')?.parentElement?.remove();
      window.fixture.setResolve(null);
    });
  });

  await test('真实右键点击不接管（零打开/零定位/无确认框）', async () => {
    const before = await state();
    await page.locator('article[data-message-id="m2"] a[href="C:/work/other.txt"]').click({ button: 'right' });
    await page.waitForTimeout(200);
    const s = await state();
    assert.equal(s.opens.length, before.opens.length);
    assert.equal(s.reveals.length, before.reveals.length);
    assert.equal(await page.locator('[data-dialog-box]').count(), 0);
  });

  await test('合成点击（dispatchEvent，isTrusted=false）不接管，交还宿主', async () => {
    const before = await state();
    await page.evaluate(() => {
      const anchor = document.querySelector('article[data-message-id="m2"] a[href="C:/work/other.txt"]');
      anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    await page.waitForTimeout(150);
    const s = await state();
    assert.equal(s.opens.length, before.opens.length, 'synthetic click never opens');
    const handed = s.hostClicks.filter((c) => c.href === 'C:/work/other.txt' && c.isTrusted === false);
    assert.ok(handed.length >= 1, 'the synthetic click reaches the host handler');
  });

  await test('本机不存在：普通点击回放交还宿主；Ctrl+点击中文错误提示像素可见', async () => {
    await page.evaluate(() => window.fixture.setResolve((path) => path.includes('missing')
      ? { exists: false, path, code: 'ENOENT' }
      : { exists: true, path, directory: path.replace(/[\\/][^\\/]*$/, ''), kind: 'file', realPath: path, decision: 'direct', reason: 'known-inert' }));
    await msgLink('C:/work/missing.pdf').click();
    await page.waitForFunction(() => window.fixture.hostClicks.some((c) => c.href === 'C:/work/missing.pdf' && c.isTrusted === false));
    let s = await state();
    assert.equal(s.opens.filter((o) => o.path.includes('missing')).length, 0, 'missing file never opens');
    await msgLink('C:/work/missing.pdf').click({ modifiers: ['Control'] });
    await page.waitForFunction(() => window.fixture.toasts.some((t) => t.message.includes('无法在文件管理器中定位')));
    const toastRect = await page.evaluate(() => {
      const el = [...document.querySelectorAll('[data-toast-host] [role="alert"]')].find((n) => n.textContent.includes('无法在文件管理器中定位'));
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { height: r.height, width: r.width };
    });
    assert.ok(toastRect && toastRect.height > 0, `error toast must be visible: ${JSON.stringify(toastRect)}`);
    s = await state();
    assert.equal(s.reveals.length, 1, 'missing file is never revealed');
    await page.evaluate(() => { window.fixture.setResolve(null); window.fixture.toasts = []; window.fixture.toastEmitter.emit(); });
  });

  // D146-N (dispatch 146 rework of D144-N): the user's clicked target and the
  // Linux→Windows mapping pair are visible UI context and must stay raw on the
  // local desktop toast. Only external error reasons are funneled; the
  // no-bridge console log fallback still redacts the whole line (unit D144-CE-04).
  await test('D146-N: 真实通知条保留目标与映射路径，仅外部原因中的其他路径/邮箱/凭据脱敏且像素可见', async () => {
    const missingPath = "C:\\Users\\O'Brien\\Private Docs\\Annual Report.txt";
    await page.evaluate(() => {
      window.fixture.toasts = [];
      window.fixture.toastEmitter.emit();
      window.fixture.setResolve((path) => path.includes('missing')
        ? { exists: false, path: "C:\\Users\\O'Brien\\Private Docs\\Annual Report.txt", code: 'ENOENT' }
        : { exists: true, path, directory: path.replace(/[\\/][^\\/]*$/, ''), kind: 'file', realPath: path, decision: 'direct', reason: 'known-inert' });
    });
    await msgLink('C:/work/missing.pdf').click({ modifiers: ['Control'] });
    await page.waitForFunction(() => window.fixture.toasts.some((t) => t.message.includes('无法在文件管理器中定位')));
    let toast = await page.evaluate(() => {
      const el = [...document.querySelectorAll('[data-toast-host] [role="alert"]')].find((n) => n.textContent.includes('无法在文件管理器中定位'));
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { text: el.textContent, height: r.height, width: r.width };
    });
    assert.ok(toast && toast.height > 0 && toast.width > 0, `missing-file toast pixels: ${JSON.stringify(toast)}`);
    for (const marker of ['无法在文件管理器中定位', 'ENOENT', '无法访问', missingPath]) assert.ok(toast.text.includes(marker), `toast keeps ${marker}: ${toast.text}`);
    assert.ok(!toast.text.includes('~') && !toast.text.includes('[路径已隐藏]'), `clicked target path must stay visible, not become a placeholder: ${toast.text}`);

    await page.evaluate(() => {
      window.fixture.toasts = [];
      window.fixture.toastEmitter.emit();
      window.fixture.setResolve(null);
      window.fixture.emitMappings([{ linux: '/e/', windows: 'E:\\' }]);
      window.fixture.setOpen(async () => {
        throw new Error("启动失败：failed to open C:\\Program Files (x86)\\Secret App\\bin\\run.exe; backup 'C:\\Users\\O'Brien\\My Docs\\annual report.txt'; contact leaked.person@example.invalid; PGPASSWORD=syntheticPGPASS789 denied");
      });
    });
    await msgLink('/e/work/a.md').click();
    await page.waitForFunction(() => window.fixture.toasts.some((t) => t.message.includes('PGPASSWORD=[REDACTED]')));
    toast = await page.evaluate(() => {
      const el = [...document.querySelectorAll('[data-toast-host] [role="alert"]')].find((n) => n.textContent.includes('PGPASSWORD=[REDACTED]'));
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { text: el.textContent, height: r.height, width: r.width };
    });
    assert.ok(toast && toast.height > 0 && toast.width > 0, `open-failure toast pixels: ${JSON.stringify(toast)}`);
    const origin = '链接中的 Linux 路径 /e/work/a.md 按“Linux 路径映射”设置换算为 E:\\work\\a.md；如果本机位置不同，请在设置中调整映射。';
    for (const marker of ['无法用系统默认程序打开', '启动失败', 'failed to open', 'backup', 'contact', 'denied', '[路径已隐藏]', '~', '[邮箱已隐藏]', 'PGPASSWORD=[REDACTED]', origin, '/e/work/a.md', 'E:\\work\\a.md']) {
      assert.ok(toast.text.includes(marker), `open-failure toast keeps ${marker}: ${toast.text}`);
    }
    for (const secret of ['Program Files', 'x86', 'Secret App', 'run.exe', "O'Brien", 'My Docs', 'annual report.txt', 'leaked.person@example.invalid', 'syntheticPGPASS789', 'C:\\Users']) {
      assert.ok(!toast.text.includes(secret), `external error reason must not leak ${secret}: ${toast.text}`);
    }
    await page.evaluate(() => { window.fixture.setOpen(null); window.fixture.emitMappings([]); window.fixture.toasts = []; window.fixture.toastEmitter.emit(); });
  });

  await test('打开中重复点击同链接被吞（双击），点击其他链接交还宿主', async () => {
    await page.evaluate(() => window.fixture.setResolveDelay(600));
    const opensBefore = (await state()).opens.length;
    await msgLink('C:/work/slow.pdf').click();
    // Second TRUSTED click on the SAME link while in flight: swallowed, host never sees it.
    await msgLink('C:/work/slow.pdf').click();
    // A DIFFERENT link while in flight is handed to Paseo, not dropped.
    await page.locator('article[data-message-id="m2"] a[href="C:/work/other.txt"]').click();
    await page.waitForFunction((before) => window.fixture.opens.length === before + 1, opensBefore);
    const s = await state();
    assert.equal(s.opens.filter((o) => o.path.includes('slow')).length, 1, 'double click opens once');
    assert.ok(s.hostClicks.some((c) => c.href === 'C:/work/other.txt' && c.isTrusted), 'the other link reaches the host');
    assert.equal(s.hostClicks.filter((c) => c.href === 'C:/work/slow.pdf').length, 0, 'the repeat click never reaches the host');
    await page.evaluate(() => window.fixture.setResolveDelay(0));
  });

  await test('设置屏真实渲染于 PageLayout 滚动壳体：编辑/保存成功提示像素可见', async () => {
    await page.evaluate(() => window.fixture.openSettings());
    await page.waitForSelector('[data-settings-shell] [data-testid="settings-detail-scroll-body"]');
    const shell = await rectOf('[data-testid="settings-detail-scroll-body"]');
    assert.ok(shell && shell.height > 0, `scroll shell must have real pixels: ${JSON.stringify(shell)}`);
    await page.getByRole('button', { name: '添加', exact: true }).click();
    await page.locator('input[aria-label="Linux 路径 1"]').fill('/e/');
    await page.locator('input[aria-label="对应的 Windows 路径"]').fill('E:\\');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('[data-row-hint]')].some((n) => n.textContent === '已保存，立即生效。'));
    const noticeRect = await page.evaluate(() => {
      const el = [...document.querySelectorAll('[data-row-hint]')].find((n) => n.textContent === '已保存，立即生效。');
      const r = el.getBoundingClientRect();
      return { height: r.height, width: r.width };
    });
    assert.ok(noticeRect.height > 0, `save notice must be visible: ${JSON.stringify(noticeRect)}`);
    const stored = await page.evaluate(() => window.fixture.settingsStores.get('path-mappings').values);
    assert.deepEqual(stored, { mappings: [{ linux: '/e/', windows: 'E:\\' }] });
  });

  await test('非法映射保存被拒：行级中文错误与未保存提示像素可见，存储不变', async () => {
    await page.getByRole('button', { name: '添加', exact: true }).click();
    await page.locator('input[aria-label="Linux 路径 2"]').fill('e/');
    await page.locator('input[aria-label="对应的 Windows 路径"]').nth(1).fill('E:\\');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await page.waitForSelector('[data-row-error]');
    const errorInfo = await page.evaluate(() => {
      const el = document.querySelector('[data-row-error]');
      const r = el.getBoundingClientRect();
      return { text: el.textContent, height: r.height, role: el.getAttribute('role') };
    });
    assert.equal(errorInfo.text, 'Linux 路径需以单个 / 开头，例如 /e/');
    assert.equal(errorInfo.role, 'alert');
    assert.ok(errorInfo.height > 0, `row error must be visible: ${JSON.stringify(errorInfo)}`);
    const notice = await page.evaluate(() => [...document.querySelectorAll('[data-row-hint]')].some((n) => n.textContent === '有映射需要修改，未保存。'));
    assert.ok(notice, 'the unsaved notice is rendered');
    const stored = await page.evaluate(() => window.fixture.settingsStores.get('path-mappings').values);
    assert.deepEqual(stored, { mappings: [{ linux: '/e/', windows: 'E:\\' }] }, 'invalid rows never persist');
    // Remove the invalid row so later checks see the clean mapping.
    await page.getByRole('button', { name: '删除', exact: true }).nth(1).click();
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('[data-row-hint]')].some((n) => n.textContent === '已保存，立即生效。'));
  });

  await test('G3-CCE-01 设置保存失败：真实 saveError 优先显示不被冲突文案遮蔽，纯冲突仍保留冲突提示', async () => {
    await page.evaluate(() => { window.fixture.nextSaveError = '设置写入磁盘失败：EACCES'; });
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('[data-row-hint]')].some((n) => n.textContent === '设置写入磁盘失败：EACCES'));
    const errRect = await page.evaluate(() => {
      const el = [...document.querySelectorAll('[data-row-hint]')].find((n) => n.textContent === '设置写入磁盘失败：EACCES');
      const r = el.getBoundingClientRect();
      return { height: r.height, width: r.width };
    });
    assert.ok(errRect.height > 0 && errRect.width > 0, `real saveError must be visible: ${JSON.stringify(errRect)}`);
    const hasConflict = await page.evaluate(() => [...document.querySelectorAll('[data-row-hint]')].some((n) => n.textContent.includes('已在别处修改')));
    assert.equal(hasConflict, false, 'generic conflict hint must not mask real saveError');

    await page.evaluate(() => { window.fixture.forceNextConflict = true; });
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('[data-row-hint]')].some((n) => n.textContent === '未保存：设置已在别处修改，请重新读取后再试。'));
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await page.waitForFunction(() => [...document.querySelectorAll('[data-row-hint]')].some((n) => n.textContent === '已保存，立即生效。'));
  });

  await test('映射生效后消息区 Linux 链接按最长前缀换算打开', async () => {
    await page.evaluate(() => window.fixture.closeSettings());
    const opensBefore = (await state()).opens.length;
    await msgLink('/e/work/a.md').click();
    await page.waitForFunction((before) => window.fixture.opens.length === before + 1, opensBefore);
    const s = await state();
    assert.equal(s.opens.at(-1).path, 'E:\\work\\a.md');
    const resolveCall = s.rpcCalls.filter((c) => c.name === 'local-path.resolve').at(-1);
    assert.ok(resolveCall, 'resolvePath was called');
    assert.equal(resolveCall.input.path, 'E:\\work\\a.md');
  });

  await test('非消息区站内路由链接（前缀恰似映射）不被接管，交还宿主路由', async () => {
    const before = await state();
    await page.locator('nav[data-host-nav] a[href="/e/work/a.md"]').click();
    await page.waitForFunction((before) => window.fixture.hostClicks.length > before, before.hostClicks.length);
    const s = await state();
    assert.equal(s.opens.length, before.opens.length, 'site route never opens a local file');
    const handed = s.hostClicks.at(-1);
    assert.equal(handed.href, '/e/work/a.md');
    assert.equal(handed.isTrusted, true);
  });

  await test('R139 C3 窄屏触控边界：390px coarse pointer 下触摸点按打开，失败通知条保留字面目标并限制在视口内', async () => {
    // This is a real browser touch-emulation smoke check against the same local
    // host doubles described at the top of this file; it is not a physical mobile
    // device or the installed Paseo app. It verifies the production capture-phase
    // click listener accepts a browser-generated trusted tap, and that the mounted
    // toast double keeps C1's literal target readable at a narrow viewport.
    const touchContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      screen: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const touchPage = await touchContext.newPage();
    touchPage.setDefaultTimeout(8000);
    touchPage.on('pageerror', (error) => pageErrors.push(error.stack ?? error.message));
    touchPage.on('console', (msg) => { if (msg.type() === 'error') pageErrors.push(msg.text()); });
    try {
      await touchPage.goto(url);
      await touchPage.waitForSelector('article[data-message-id="m1"] a');
      await touchPage.waitForFunction(() => window.fixture.pills.size > 0 && window.fixture.screens.size > 0);
      const geometry = await touchPage.evaluate(() => ({
        innerWidth: window.innerWidth,
        clientWidth: document.documentElement.clientWidth,
        coarse: window.matchMedia('(pointer: coarse)').matches,
        touchPoints: navigator.maxTouchPoints,
      }));
      assert.deepEqual(
        { innerWidth: geometry.innerWidth, clientWidth: geometry.clientWidth, coarse: geometry.coarse },
        { innerWidth: 390, clientWidth: 390, coarse: true },
        `narrow viewport + coarse pointer emulation must be active: ${JSON.stringify(geometry)}`,
      );
      assert.ok(geometry.touchPoints > 0, `touch points advertised: ${JSON.stringify(geometry)}`);

      const touchLink = touchPage.locator('article[data-message-id="m1"] a[href="C:/work/报告 最终版.pdf"]');
      const touchRect = await touchLink.boundingBox();
      assert.ok(touchRect && touchRect.width > 0 && touchRect.height > 0, `touch target has real pixels: ${JSON.stringify(touchRect)}`);
      await touchLink.tap();
      await touchPage.waitForFunction(() => window.fixture.opens.length === 1);
      const opened = await touchPage.evaluate(() => ({
        opens: window.fixture.opens,
        hostClicks: window.fixture.hostClicks,
      }));
      assert.deepEqual(opened.opens, [{ path: 'C:\\work\\报告 最终版.pdf' }], 'trusted touch tap opens the clicked local path once');
      assert.equal(opened.hostClicks.filter((click) => click.href === 'C:/work/报告 最终版.pdf').length, 0, 'touch takeover stops the host handler');

      await touchPage.evaluate(() => {
        const target = "C:\\Users\\O'Brien\\Private Docs\\窄屏 年度报告.pdf";
        window.fixture.setResolve((path) => ({
          exists: true, path: target, directory: "C:\\Users\\O'Brien\\Private Docs", kind: 'file', realPath: target, decision: 'direct', reason: 'known-inert',
        }));
        window.fixture.setOpen(async () => {
          throw new Error('启动失败：failed to open C:\\Program Files (x86)\\Vendor Secret\\bin\\runner.exe; contact leaked.narrow@example.invalid; PGPASSWORD=syntheticNarrowPASS789 denied');
        });
        const anchor = document.createElement('a');
        anchor.id = 'narrow-open-failure-r139';
        anchor.setAttribute('href', 'C:/Users/O\'Brien/Private%20Docs/%E7%AA%84%E5%B1%8F%20%E5%B9%B4%E5%BA%A6%E6%8A%A5%E5%91%8A.pdf');
        anchor.textContent = '窄屏失败夹具';
        const p = document.createElement('p');
        p.appendChild(anchor);
        document.querySelector('article[data-message-id="m1"]').appendChild(p);
      });
      await touchPage.locator('#narrow-open-failure-r139').tap();
      await touchPage.waitForFunction(() => window.fixture.toasts.some((toast) => toast.message.startsWith('无法用系统默认程序打开\n')));
      const toast = await touchPage.evaluate(() => {
        const el = [...document.querySelectorAll('[data-toast-host] [role="alert"]')].find((node) => node.textContent.startsWith('无法用系统默认程序打开\n'));
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        return {
          text: el.textContent,
          top: rect.top,
          left: rect.left,
          right: rect.right,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
        };
      });
      assert.ok(toast && toast.width > 0 && toast.height > 0, `failure toast has real pixels at 390px: ${JSON.stringify(toast)}`);
      assert.ok(toast.left >= 0 && toast.right <= toast.viewportWidth + 0.5, `toast stays horizontally inside the 390px viewport: ${JSON.stringify(toast)}`);
      assert.ok(toast.top >= 0 && toast.bottom <= toast.viewportHeight + 0.5, `toast stays vertically visible: ${JSON.stringify(toast)}`);
      assert.ok(toast.scrollWidth <= toast.clientWidth + 1, `long narrow-screen toast wraps without horizontal clipping: ${JSON.stringify(toast)}`);
      const literalTarget = "C:\\Users\\O'Brien\\Private Docs\\窄屏 年度报告.pdf";
      assert.ok(toast.text.startsWith('无法用系统默认程序打开\n目标路径：'), `fixed title and dedicated target line kept on narrow screen: ${toast.text.slice(0, 80)}`);
      assert.ok(toast.text.includes(`目标路径：${literalTarget}\n`), `literal target stays complete in the narrow toast: ${toast.text}`);
      assert.ok(toast.text.length <= 1000, `narrow toast remains bounded <=1000, got ${toast.text.length}`);
      for (const marker of ['启动失败', '[路径已隐藏]', '[邮箱已隐藏]', 'PGPASSWORD=[REDACTED]', 'denied']) {
        assert.ok(toast.text.includes(marker), `narrow toast keeps/redacts external reason marker ${marker}: ${toast.text}`);
      }
      for (const secret of ['Program Files', 'Vendor Secret', 'runner.exe', 'leaked.narrow@example.invalid', 'syntheticNarrowPASS789']) {
        assert.ok(!toast.text.includes(secret), `narrow toast must not leak external secret ${secret}: ${toast.text}`);
      }
    } finally {
      await touchPage.close().catch(() => {});
      await touchContext.close().catch(() => {});
    }
  });

  await test('全程零页面错误', async () => {
    assert.deepEqual(pageErrors, []);
  });

  console.log(`[verify:ui] ctrl-click-explorer ${count}/${count} checks PASS (real headless browser + trusted clicks/taps + pixel assertions; Paseo host DOM, desktop bridge, RPC and toast/dialog hosts are local doubles — not the installed Paseo app or real OS launch)`);
} catch (error) {
  console.error(`[verify:ui] FAIL after ${count} checks: ${error?.stack ?? error}`);
  process.exitCode = 1;
} finally {
  await page.close().catch(() => {});
  await browser.close().catch(() => {});
  await new Promise((resolve) => server.close(resolve));
}
