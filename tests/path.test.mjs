import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseLinkTarget } from '../shared/local-path.ts';

// Test-only adapter over the production entry: these assertions only care
// about the Windows path a link yields (parseLocalPath is no longer exported).
const parseLocalPath = (href, mappings = []) => parseLinkTarget(href, mappings)?.path ?? null;

test('recognizes Windows directory links with spaces and Chinese characters', () => {
  assert.equal(parseLocalPath('C:/Users/alice/.paseo/plugins'), 'C:\\Users\\alice\\.paseo\\plugins');
  assert.equal(parseLocalPath('E:/workspace/demo/我的 目录'), 'E:\\workspace\\demo\\我的 目录');
});

test('handles encoded paths and removes source line references', () => {
  assert.equal(parseLocalPath('E:/%E7%A4%BA%E4%BE%8B/a%20b.ts:12:3'), 'E:\\示例\\a b.ts');
  assert.equal(parseLocalPath('C:/code/a.ts#L12-L14'), 'C:\\code\\a.ts');
  assert.equal(parseLocalPath('C:\\code\\a.ts:12'), 'C:\\code\\a.ts');
  assert.equal(parseLocalPath('C:/code/a.ts:10-20'), 'C:\\code\\a.ts');
  assert.equal(parseLocalPath('C:/code/a.ts:10:5-20:8'), 'C:\\code\\a.ts');
  assert.equal(parseLocalPath('C:/code/a.ts#L10C5-L20C8'), 'C:\\code\\a.ts');
});

test('accepts every line reference Paseo 0.22.4 recognises on inline-code paths (unchanged since 0.20.3)', () => {
  for (const href of [
    'C:/code/a.ts(12)', 'C:/code/a.ts(12,3)', 'C:/code/a.ts(12-20)', 'C:/code/a.ts(12,3-20,5)',
    'C:/code/a.ts line 12', 'C:/code/a.ts lines 12-20', 'C:/code/a.ts#L12-20',
  ]) {
    assert.equal(parseLocalPath(href), 'C:\\code\\a.ts', href);
  }
});

test('keeps an invalid line reference as part of the file name, as Paseo does', () => {
  for (const href of ['C:/code/a.ts:0', 'C:/code/a.ts:20-10', 'C:/code/a.ts(0)', 'C:/code/a.ts#L0', 'C:/code/a.ts#L20-L10']) {
    assert.notEqual(parseLocalPath(href), 'C:\\code\\a.ts', href);
  }
});

test('drops a matching pair of quotes around a path (deliberately stricter than Paseo)', () => {
  assert.equal(parseLocalPath('"C:/code/a.ts"'), 'C:\\code\\a.ts');
  assert.equal(parseLocalPath('`C:/code/a.ts`'), 'C:\\code\\a.ts');
  assert.equal(parseLocalPath("'C:/code/a.ts'"), 'C:\\code\\a.ts');
  // A line reference outside the quotes is stripped; inside them it is part of the name.
  assert.equal(parseLocalPath('"C:/code/a.ts":12'), 'C:\\code\\a.ts');
  assert.notEqual(parseLocalPath('"C:/code/a.ts:12"'), 'C:\\code\\a.ts');
});

test('strips quotes only as a matching pair, keeping a lone quote that belongs to the name', () => {
  // The apostrophe is part of the file name: it is neither a leading nor a
  // trailing quote, so the plugin and the host both keep it.
  assert.equal(parseLocalPath("E:/dir/O'Brien"), "E:\\dir\\O'Brien");
  assert.equal(parseLocalPath("E:/dir/O'Brien:12"), "E:\\dir\\O'Brien");
  assert.equal(parseLocalPath(`E:/dir/"quoted`), 'E:\\dir\\"quoted');
  // Mismatched quotes are not a pair: the plugin hands the text back to Paseo
  // (the host would strip the two quotes independently; this plugin is
  // deliberately more conservative and does not open such paths itself).
  assert.equal(parseLocalPath(`"E:/dir/a'`), null);
  assert.equal(parseLocalPath('"E:/dir/a b.ts"'), 'E:\\dir\\a b.ts');
  assert.equal(parseLocalPath("'E:/dir/a b.ts'"), 'E:\\dir\\a b.ts');
  assert.equal(parseLocalPath('"'), null);
});

test('leaves links with a non-line fragment alone, as Paseo does not treat them as file links', () => {
  for (const href of ['C:/work/a.md#section', '/e/work/a.md#section']) {
    assert.equal(parseLocalPath(href), null, href);
  }
  // An empty fragment is not a line reference, so the path itself is the file.
  assert.equal(parseLocalPath('C:/work/a.md#'), 'C:\\work\\a.md');
  assert.equal(parseLocalPath('C:/work/a.md#L3'), 'C:\\work\\a.md');
});

test('accepts the file URLs Paseo renders for workspace-relative links', () => {
  assert.equal(
    parseLocalPath('file:///E:/projects/sample-app/agents/sample-runner/docs/frontend-integration-api.md:1'),
    'E:\\projects\\sample-app\\agents\\sample-runner\\docs\\frontend-integration-api.md',
  );
  assert.equal(parseLocalPath('file:/E:/workspace/demo/README.md'), 'E:\\workspace\\demo\\README.md');
  assert.equal(parseLocalPath('file:///C:/Users/a%20b/report.md#L12-L14'), 'C:\\Users\\a b\\report.md');
});

test('trims surrounding whitespace that would otherwise break the path', () => {
  assert.equal(parseLocalPath('  E:/work/a b.ts:3  '), 'E:\\work\\a b.ts');
});

test('preserves literal percent characters that are not URL escapes', () => {
  assert.equal(parseLocalPath('C:/work/100%/a.md'), 'C:\\work\\100%\\a.md');
});

test('ignores websites, relative paths, network shares and executable URL schemes', () => {
  for (const href of ['https://example.com/C:/work', './file.ts', 'C:relative', '//server/share', '\\\\server\\share', 'javascript:alert(1)', 'file://remote/share', 'C:/a%00b']) {
    assert.equal(parseLocalPath(href), null, href);
  }
});

// ---- D-CCE-01: file:// with a non-empty authority is a network share, never a POSIX path ----

test('file://server/x stays null even when a mapping coincides with the authority', () => {
  const mappings = [{ linux: '/server/', windows: 'E:\\server\\' }];
  for (const href of ['file://server/x', 'file://server/share/file.ts', 'FILE://SERVER/x', 'file://localhost/e/x']) {
    assert.equal(parseLinkTarget(href, mappings), null, href);
    assert.equal(parseLinkTarget(href, []), null, `${href} (no mappings)`);
  }
});

test('drive-letter and empty-authority file URLs keep working after the authority guard', () => {
  // Drive forms are handled by FILE_URL_PREFIX before the authority check.
  assert.equal(parseLocalPath('file://E:/work/a.ts'), 'E:\\work\\a.ts');
  assert.equal(parseLocalPath('file:///E:/work/a.ts'), 'E:\\work\\a.ts');
  assert.equal(parseLocalPath('file:/E:/work/a.ts'), 'E:\\work\\a.ts');
  // Empty-authority POSIX forms still map through the configured prefixes.
  const mappings = [{ linux: '/e/', windows: 'E:\\' }];
  assert.equal(parseLocalPath('file:///e/work/a.ts', mappings), 'E:\\work\\a.ts');
  assert.equal(parseLocalPath('file:/e/work/a.ts', mappings), 'E:\\work\\a.ts');
  // Empty authority is a real POSIX path: /server/x maps normally, unlike file://server/x.
  assert.equal(parseLocalPath('file:///server/x', [{ linux: '/server/', windows: 'E:\\server\\' }]), 'E:\\server\\x');
});

test('rejects path components Win32 would silently rewrite (trailing dots or spaces)', () => {
  for (const href of [
    'C:/work/setup.exe.',
    'C:/work/foo .cmd.',
    'C:/work/foo .cmd./note.txt',
    'C:/work/dir./a.txt',
    'C:/work/dir /a.txt',
    'C:/work/..',
    'file:///C:/work/setup.exe.',
  ]) {
    assert.equal(parseLocalPath(href), null, href);
  }
  // A dot inside the name (or before the extension) is a normal file name.
  assert.equal(parseLocalPath('C:/work/a.b.c'), 'C:\\work\\a.b.c');
  // The same contract applies after a Linux-to-Windows mapping.
  assert.equal(parseLocalPath('/e/work/dir./a.txt', [{ linux: '/e/', windows: 'E:\\' }]), null);
  assert.equal(parseLocalPath('/e/work/foo .cmd./a.txt', [{ linux: '/e/', windows: 'E:\\' }]), null);
  // A trailing space is trimmed by the same normalization a browser paste goes
  // through; the returned path is the real file, so the executable guard sees it.
  assert.equal(parseLocalPath('C:/work/setup.exe '), 'C:\\work\\setup.exe');
});

test('G3-CCE-03: rejects URL-encoded %20 trailing spaces after decoding', () => {
  const mappings = [{ linux: '/e/', windows: 'E:\\' }];
  for (const href of [
    'file:///e/work/note.txt%20',
    'file:///E:/work/note.txt%20',
    'file:///e/work/setup.exe%20',
    'file:///E:/work/note.txt%20#L5',
    '"E:/work/note.txt%20"',
  ]) {
    assert.equal(parseLocalPath(href, mappings), null, href);
  }
  // A leading encoded space is preserved and does not hit Win32 trailing-space rewriting.
  assert.equal(parseLocalPath('file:///E:/work/%20note.txt'), 'E:\\work\\ note.txt');
});
