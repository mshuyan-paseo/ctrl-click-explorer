import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseLocalPath } from '../shared/local-path.ts';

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

test('preserves literal percent and hash characters unless they are line references', () => {
  assert.equal(parseLocalPath('C:/work/100%/a#b'), 'C:\\work\\100%\\a#b');
});

test('ignores websites, relative paths, network shares and executable URL schemes', () => {
  for (const href of ['https://example.com/C:/work', './file.ts', 'C:relative', '//server/share', '\\\\server\\share', 'javascript:alert(1)', 'file://remote/share', 'C:/a%00b']) {
    assert.equal(parseLocalPath(href), null, href);
  }
});
