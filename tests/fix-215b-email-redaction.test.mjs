// 派单 215-B（Z2-211-01/02/06）：CCE 的用户可见错误与日志漏斗只经 213-M 共享脱敏母版，
// 句末句点邮箱整封遮为 [邮箱已隐藏] 且保留标点；普通 @2x 资源名与预发布版本不被误遮。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { sanitizeUiError, sanitizeUiLogLine } from '../shared/ui-error.ts';
import { sanitizeLogLine } from '../server/log-sanitize.ts';

const TOKENS = ['alice', 'example', '@example', 'alice@'];

function assertNoEmailFragment(text, label) {
  for (const token of TOKENS) {
    assert.ok(!String(text).toLowerCase().includes(token), `${label}: leaked "${token}" -> ${text}`);
  }
}

function prefixOf(length) {
  return 'delivery detail '.repeat(100).slice(0, length);
}

test('215-B CCE: sanitizeUiError masks sentence-final alice@example.com. forms and keeps surrounding text/punctuation', () => {
  const cases = [
    ['Failed for alice@example.com.', 'Failed for [邮箱已隐藏].'],
    ['SMTP rejected alice@example.com.', 'SMTP rejected [邮箱已隐藏].'],
    ['alice@example.com.', '[邮箱已隐藏].'],
    ['**alice@example.com.**', '**[邮箱已隐藏].**'],
    ['mail alice@example.com-', 'mail [邮箱已隐藏]-'],
  ];
  for (const [input, expected] of cases) {
    assert.equal(sanitizeUiError(input), expected, `sanitizeUiError exact output for ${input}`);
    assert.equal(sanitizeUiLogLine(input), expected, `sanitizeUiLogLine exact output for ${input}`);
    assert.equal(sanitizeLogLine(input), expected, `sanitizeLogLine exact output for ${input}`);
  }
});

test('215-B CCE: sanitizeUiError keeps non-email icon@2x.webp and left-pad@1.3.0-rc readable', () => {
  for (const input of [
    'Cannot decode icon@2x.webp',
    'Cannot decode assets/icon@2x.png',
    'Cannot resolve package left-pad@1.3.0-rc from registry',
    'see icon@2x.webp and left-pad@1.3.0-rc',
  ]) {
    assert.equal(sanitizeUiError(input), input, `sanitizeUiError keeps ${input}`);
    assert.equal(sanitizeUiLogLine(input), input, `sanitizeUiLogLine keeps ${input}`);
    assert.equal(sanitizeLogLine(input), input, `sanitizeLogLine keeps ${input}`);
  }
});

test('215-B CCE: sanitizeUiError and sanitizeUiLogLine leak no plaintext or fragment across a 0–300 prefix scan', () => {
  for (let length = 0; length <= 300; length += 1) {
    const message = `${prefixOf(length)}SMTP rejected alice@example.com.`;
    const ui = sanitizeUiError(message);
    assertNoEmailFragment(ui, `sanitizeUiError prefix=${length}`);
    assert.ok(ui.includes('[邮箱已隐藏]'), `prefix=${length}: sanitizeUiError keeps placeholder: ${ui}`);
    const log = sanitizeUiLogLine(message);
    assert.ok(log.length <= 800, `prefix=${length}: log length ${log.length} exceeds 800`);
    assertNoEmailFragment(log, `sanitizeUiLogLine prefix=${length}`);
    if (log.length < 800) {
      assert.ok(log.includes('SMTP rejected [邮箱已隐藏].'), `prefix=${length}: log keeps redacted reason: ${log}`);
    }
  }
});

// 派单 218-B：217-M 母版根治连字符后缀 / IDN / atext 特殊字符 / 带引号 local-part
// 与 CJK TLD 尾词吞并；CCE 三个生产脱敏出口精确锁定边界与占位。
const EMAIL_CASES_218B = [
  ['SMTP rejected alice@example.com-please', 'SMTP rejected [邮箱已隐藏]-please'],
  ['alice@example.中国', '[邮箱已隐藏]'],
  ['alice&bob@example.com', '[邮箱已隐藏]'],
  ['"alice ops"@example.com', '[邮箱已隐藏]'],
  ['联系 alice@例子.公司失败', '联系 [邮箱已隐藏]失败'],
];
const EXITS_218B = [
  ['sanitizeUiError', sanitizeUiError],
  ['sanitizeUiLogLine', sanitizeUiLogLine],
  ['sanitizeLogLine', sanitizeLogLine],
];

test('218-B CCE: sanitizeUiError, sanitizeUiLogLine and sanitizeLogLine mask hyphen-suffix, IDN, ampersand and quoted-local emails exactly', () => {
  for (const [input, expected] of EMAIL_CASES_218B) {
    for (const [name, fn] of EXITS_218B) {
      assert.equal(fn(input), expected, `${name} exact output for ${input}`);
      assert.equal(fn(expected), expected, `${name} idempotent for ${input}`);
    }
  }
  const cjkTail = sanitizeUiError('联系 alice@例子.公司失败');
  assert.equal(cjkTail, '联系 [邮箱已隐藏]失败', 'CJK TLD boundary keeps the trailing prose word 失败');
  assert.ok(cjkTail.endsWith('失败'), 'the failure reason after the address is never swallowed');
  assert.ok(sanitizeUiLogLine('联系 alice@例子.公司失败').endsWith('失败'));
  assert.ok(sanitizeLogLine('联系 alice@例子.公司失败').endsWith('失败'));
});

test('218-B CCE: sanitizeUiError, sanitizeUiLogLine and sanitizeLogLine keep icon@2x.webp and left-pad@1.3.0-rc readable', () => {
  const masks = ['[邮箱已隐藏]', '<REDACTED_EMAIL>', '[REDACTED]', '[redacted]'];
  for (const input of [
    'icon@2x.webp',
    'Cannot decode icon@2x.webp',
    'left-pad@1.3.0-rc',
    'Cannot resolve package left-pad@1.3.0-rc from registry',
  ]) {
    for (const [name, fn] of EXITS_218B) {
      const out = fn(input);
      assert.equal(out, input, `${name} keeps ${input}`);
      for (const mask of masks) {
        assert.ok(!out.includes(mask), `${name} does not emit ${mask} for ${input}: ${out}`);
      }
    }
  }
});

// 派单 220-M（444 条向量）：引号内含 @、域字面量、中文后缀保留、.mov 真 TLD 遮蔽、资源倍率 clip@2x.mov 保留。
const EMAIL_CASES_220M = [
  ['"alice@example.com"@example.org', '[邮箱已隐藏]'],
  ['user@[192.168.1.1]', '[邮箱已隐藏]'],
  ['alice@example.网站优化', '[邮箱已隐藏]优化'],
  ['alice@example.mov', '[邮箱已隐藏]'],
  ['clip@2x.mov', 'clip@2x.mov'],
];

test('220-M CCE: sanitizeUiError, sanitizeUiLogLine and sanitizeLogLine handle quoted-@, domain-literal, Chinese suffix and .mov exactly', () => {
  for (const [input, expected] of EMAIL_CASES_220M) {
    for (const [name, fn] of EXITS_218B) {
      const out = fn(input);
      assert.equal(out, expected, `${name} 220-M exact output for ${input}`);
      assert.equal(fn(out), out, `${name} 220-M idempotent for ${input}`);
    }
  }
  for (const raw of ['"alice@example.com"@example.org', 'user@[192.168.1.1]', 'alice@example.网站优化', 'alice@example.mov']) {
    const out = sanitizeUiError(raw);
    for (const fragment of ['alice@', 'example.com', 'example.org', '192.168.1.1', 'example.网站', 'example.mov']) {
      assert.ok(!out.includes(fragment), `220-M leaked ${fragment} from ${raw}: ${out}`);
    }
  }
  const readable = sanitizeLogLine('clip@2x.mov');
  assert.equal(readable, 'clip@2x.mov', '220-M asset multiplier with movie extension stays readable');
  assert.ok(!/[\[<]/.test(readable), '220-M readable asset contains no placeholder');
});

// 派单 224-M（475 条向量）：邮箱默认整封遮蔽收紧——混合文字 IDN、punycode、版本前缀域名与
// 含数字的 com1 类末标签整封遮蔽；整域名成立的非邮箱预发布版本文字保持可读。
test('224-M CCE: mixed-script IDN, punycode, version-prefixed domains and com1-like labels mask whole; non-email prerelease versions stay readable', () => {
  const maskedCases = [
    ['SMTP rejected alice@example.vermögensberater.', 'SMTP rejected [邮箱已隐藏].'],
    ['contact alice@example.vermögensberatung-please now', 'contact [邮箱已隐藏]-please now'],
    ['alice@example.xn--vermgensberater-ctb', '[邮箱已隐藏]'],
    ['contact admin alice@release-1.3.0-rc.example.com for help', 'contact admin [邮箱已隐藏] for help'],
    ['alice@example.com1', '[邮箱已隐藏]'],
    ['alice@example.com1-please', '[邮箱已隐藏]-please'],
    ['alice@example.com2024年', '[邮箱已隐藏]年'],
    ['alice@sub.example.com1.cn', '[邮箱已隐藏]'],
    ['pkg@1.2.3-rc.dev', '[邮箱已隐藏]'],
  ];
  for (const [input, expected] of maskedCases) {
    for (const [name, fn] of EXITS_218B) {
      const out = fn(input);
      assert.equal(out, expected, `${name} 224-M exact output for ${input}`);
      assert.equal(fn(out), out, `${name} 224-M idempotent for ${input}`);
    }
  }
  for (const input of [
    'deps pkg@1.2.3-alpha.beta and tool@v2.0.0-rc.canary',
    'deps pkg@1.2.3-rc1.beta and tool@v2.0.0-alpha.rc2',
    'deps pkg@1.2.3-rc and pkg@release-1.3.0-rc and pkg@1.2.3-alpha',
    'Cannot resolve package left-pad@1.3.0-rc from registry',
  ]) {
    for (const [name, fn] of EXITS_218B) {
      const out = fn(input);
      assert.equal(out, input, `${name} 224-M keeps non-email prerelease text: ${input}`);
      assert.ok(!out.includes('[邮箱已隐藏]'), `${name} 224-M must not mask non-email text: ${out}`);
    }
  }
});

test('228-B/228-M CCE: the synced shared vector fixture carries all 487 entries including the 224-M and 228-M regressions', () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/path-redaction-vectors.json', import.meta.url), 'utf8'));
  assert.equal(fixture.vectors.length, 487);
  for (const id of [
    'd224-idn-mixed-vermoegensberater-period',
    'd224-version-prefixed-release-example-com',
    'd224-com1-hyphen-suffix-rollback',
    'd224-nonemail-version-whole-prerelease-words',
  ]) {
    assert.ok(fixture.vectors.some((v) => v.id === id), `missing 224-M vector ${id}`);
  }
  for (const id of [
    'd228m-pem-private-key-multiline-short-last-line',
    'd228m-pem-rsa-private-key-crlf',
    'd228m-pem-unclosed-truncated-openssh-payload-tail-fail-closed',
    'd228m-pem-certificate-preserved',
  ]) {
    assert.ok(fixture.vectors.some((v) => v.id === id), `missing 228-M vector ${id}`);
  }
});
