import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseLinkTarget } from '../shared/local-path.ts';
import {
  DEFAULT_PATH_MAPPINGS,
  mapLinuxPath,
  normalizeLinuxPrefix,
  normalizeWindowsPrefix,
  pathMappingSettings,
  validateMappingRows,
} from '../shared/path-mapping.ts';

// Test-only adapter over the production entry (parseLocalPath is no longer exported).
const parseLocalPath = (href, mappings = []) => parseLinkTarget(href, mappings)?.path ?? null;

const mappings = [
  { linux: '/e/', windows: 'E:\\' },
  { linux: '/e/ai-workspace/shared/', windows: 'D:\\shared\\' },
];

test('normalizes Linux prefixes and refuses root, relative and dot segments', () => {
  assert.equal(normalizeLinuxPrefix(' /e '), '/e/');
  assert.equal(normalizeLinuxPrefix('/mnt//d/'), '/mnt/d/');
  for (const value of ['/', 'e/', '//server/', '/e/../c', '/e/./x', '/e\\x', '']) {
    assert.equal(typeof normalizeLinuxPrefix(value), 'object', value);
  }
});

test('normalizes Windows prefixes and refuses non-drive or reserved names', () => {
  assert.equal(normalizeWindowsPrefix('e:'), 'E:\\');
  assert.equal(normalizeWindowsPrefix('E:/work/中文 目录'), 'E:\\work\\中文 目录\\');
  for (const value of ['E', '\\\\server\\share', 'E:\\a?b', 'E:\\..\\x', 'C:relative', '/e/']) {
    assert.equal(typeof normalizeWindowsPrefix(value), 'object', value);
  }
});

test('refuses Windows prefixes whose segments end in a dot or space', () => {
  // Win32 drops these, and parseLinkTarget rejects such links, so a stored
  // prefix with one would never match anything.
  for (const value of ['E:\\work.\\sub', 'E:\\work \\sub', 'E:\\work.', 'E:\\dir. .\\sub']) {
    const result = normalizeWindowsPrefix(value);
    assert.equal(typeof result, 'object', value);
    assert.match(result.error, /点或空格结尾/);
  }
  assert.equal(normalizeWindowsPrefix('C:\\'), 'C:\\', 'a bare drive root stays valid');
  assert.equal(normalizeWindowsPrefix('E:\\work\\sub'), 'E:\\work\\sub\\');
  assert.equal(normalizeWindowsPrefix('E:\\a.b\\sub'), 'E:\\a.b\\sub\\', 'a dot inside a name is not a trailing dot');
  const rows = validateMappingRows([{ linux: '/e', windows: 'E:\\work.\\' }]);
  assert.ok('errors' in rows);
  assert.match(rows.errors[0].windows, /点或空格结尾/);
});

test('maps through the longest matching prefix and only on segment boundaries', () => {
  assert.equal(mapLinuxPath('/e/work/a.md', mappings), 'E:\\work\\a.md');
  assert.equal(mapLinuxPath('/e/ai-workspace/shared/x/y.txt', mappings), 'D:\\shared\\x\\y.txt');
  assert.equal(mapLinuxPath('/e', mappings), 'E:\\');
  assert.equal(mapLinuxPath('/e/dir/', mappings), 'E:\\dir');
  assert.equal(mapLinuxPath('/etc/passwd', mappings), null);
  assert.equal(mapLinuxPath('/home/user/a.md', mappings), null);
  assert.equal(mapLinuxPath('/e/../etc/passwd', mappings), null);
  assert.equal(mapLinuxPath('/e/a', []), null);
});

test('parses Linux links, file URLs, encoding and line suffixes through mappings', () => {
  assert.deepEqual(parseLinkTarget('/e/ai-workspace/%E6%9D%82%E9%A1%B9/a%20b.md:12', mappings), {
    path: 'E:\\ai-workspace\\杂项\\a b.md',
    linuxPath: '/e/ai-workspace/杂项/a b.md',
  });
  assert.equal(parseLocalPath('file:///e/work/README.md#L3-L9', mappings), 'E:\\work\\README.md');
  assert.equal(parseLocalPath('file:/e/work/README.md', mappings), 'E:\\work\\README.md');
  assert.deepEqual(parseLinkTarget('E:/work/a.md', mappings), { path: 'E:\\work\\a.md', linuxPath: null });
});

test('leaves unmapped Linux paths, app routes and shares to Paseo', () => {
  for (const href of ['/home/user/a.md', '/settings', 'file:///home/a.md', 'file://server/e/a', '//e/a', '/e/a%00b']) {
    assert.equal(parseLocalPath(href, mappings), null, href);
  }
  assert.equal(parseLocalPath('/e/work/a.md'), null, 'no mappings configured');
});

test('validates rows for the settings screen', () => {
  assert.deepEqual(validateMappingRows([{ linux: '/e', windows: 'e:' }, { linux: '/mnt/d', windows: 'D:/data' }]), {
    mappings: [{ linux: '/e/', windows: 'E:\\' }, { linux: '/mnt/d/', windows: 'D:\\data\\' }],
  });
  const result = validateMappingRows([{ linux: '/e/', windows: 'E:\\' }, { linux: '/e', windows: 'X' }, { linux: '/', windows: 'E:\\' }]);
  assert.ok('errors' in result);
  assert.equal(result.errors[0], undefined);
  assert.match(result.errors[1].linux, /已经映射过/);
  assert.match(result.errors[1].windows, /盘符/);
  assert.match(result.errors[2].linux, /根目录/);
});

test('settings default to empty mappings and reject unnormalized stored values', () => {
  const parsed = pathMappingSettings.schema.parse({});
  assert.deepEqual(parsed.mappings, DEFAULT_PATH_MAPPINGS);
  assert.deepEqual(parsed.mappings, []);
  assert.equal(pathMappingSettings.schema.safeParse({ mappings: [{ linux: '/e', windows: 'E:\\' }] }).success, false);
  assert.equal(pathMappingSettings.schema.safeParse({ mappings: [{ linux: '/', windows: 'E:\\' }] }).success, false);
});
