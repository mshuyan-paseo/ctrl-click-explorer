// CCE 的用户可见错误与日志漏斗只经共享脱敏母版。
// 229-1 新母版：任何两侧有内容的 @ 片段按闭集边界整段遮蔽；句点、连字符、星号、斜杠、
// 中文紧邻文字等不在闭集分隔符内的内容一并遮蔽；只保留合法 P2 包坐标。三项隐私扫描断言保持不变。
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

test('215-B CCE under 229-1: sanitizeUiError masks sentence-final and punctuation-glued @ spans as one whole closed-set span', () => {
  const cases = [
    ['Failed for alice@example.com.', 'Failed for [邮箱已隐藏]'],
    ['SMTP rejected alice@example.com.', 'SMTP rejected [邮箱已隐藏]'],
    ['alice@example.com.', '[邮箱已隐藏]'],
    ['**alice@example.com.**', '[邮箱已隐藏]'],
    ['mail alice@example.com-', 'mail [邮箱已隐藏]'],
  ];
  for (const [input, expected] of cases) {
    for (const [name, fn] of [['sanitizeUiError', sanitizeUiError], ['sanitizeUiLogLine', sanitizeUiLogLine], ['sanitizeLogLine', sanitizeLogLine]]) {
      const out = fn(input);
      assert.equal(out, expected, `${name} exact output for ${input}`);
      assertNoEmailFragment(out, `${name} ${input}`);
    }
  }
});

test('215-B CCE under 229-1: asset-like @ spans mask whole while valid P2 package coordinates remain readable', () => {
  const masked = [
    ['Cannot decode icon@2x.webp', 'Cannot decode [邮箱已隐藏]'],
    ['Cannot decode assets/icon@2x.png', 'Cannot decode [邮箱已隐藏]'],
    ['see icon@2x.webp and left-pad@1.3.0-rc', 'see [邮箱已隐藏] and left-pad@1.3.0-rc'],
  ];
  const kept = [
    'Cannot resolve package left-pad@1.3.0-rc from registry',
  ];
  const exits = [['sanitizeUiError', sanitizeUiError], ['sanitizeUiLogLine', sanitizeUiLogLine], ['sanitizeLogLine', sanitizeLogLine]];
  for (const [input, expected] of masked) {
    for (const [name, fn] of exits) {
      const out = fn(input);
      assert.equal(out, expected, `${name} masks ${input} whole`);
      assert.ok(out.includes('[邮箱已隐藏]'), `${name} emits the fixed email placeholder for ${input}`);
      for (const fragment of ['icon', '2x', 'webp', 'png', '@2x']) {
        assert.ok(!out.includes(fragment), `${name} leaks no fragment ${fragment} from ${input}: ${out}`);
      }
    }
  }
  for (const input of kept) {
    for (const [name, fn] of exits) assert.equal(fn(input), input, `${name} keeps valid P2 package coordinate ${input}`);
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
      assert.ok(log.includes('SMTP rejected [邮箱已隐藏]'), `prefix=${length}: log keeps redacted reason: ${log}`);
    }
  }
});

// 229-1：连字符、IDN、atext 特殊字符、引号 local-part 与中文紧邻内容均按闭集整段遮蔽。
const EMAIL_CASES_218B = [
  ['SMTP rejected alice@example.com-please', 'SMTP rejected [邮箱已隐藏]'],
  ['alice@example.中国', '[邮箱已隐藏]'],
  ['alice&bob@example.com', '[邮箱已隐藏]'],
  ['"alice ops"@example.com', '[邮箱已隐藏]'],
  ['联系 alice@例子.公司失败', '联系 [邮箱已隐藏]'],
];
const EXITS_218B = [
  ['sanitizeUiError', sanitizeUiError],
  ['sanitizeUiLogLine', sanitizeUiLogLine],
  ['sanitizeLogLine', sanitizeLogLine],
];

test('218-B CCE under 229-1: sanitizeUiError, sanitizeUiLogLine and sanitizeLogLine mask hyphen-suffix, IDN, ampersand, quoted-local and glued Chinese text whole', () => {
  for (const [input, expected] of EMAIL_CASES_218B) {
    for (const [name, fn] of EXITS_218B) {
      const out = fn(input);
      assert.equal(out, expected, `${name} exact output for ${input}`);
      assert.equal(fn(out), out, `${name} idempotent for ${input}`);
      assertNoEmailFragment(out, `${name} ${input}`);
    }
  }
  const cjkTail = sanitizeUiError('联系 alice@例子.公司失败');
  assert.equal(cjkTail, '联系 [邮箱已隐藏]', 'glued Chinese prose joins the masked @ span under the closed delimiter set');
  for (const [name, fn] of EXITS_218B) assert.equal(fn('联系 alice@例子.公司失败'), '联系 [邮箱已隐藏]', name);
});

test('218-B CCE under 229-1: icon asset-like @ spans mask whole; valid left-pad P2 coordinate stays readable', () => {
  const masked = [
    ['icon@2x.webp', '[邮箱已隐藏]'],
    ['Cannot decode icon@2x.webp', 'Cannot decode [邮箱已隐藏]'],
  ];
  const readable = [
    'left-pad@1.3.0-rc',
    'Cannot resolve package left-pad@1.3.0-rc from registry',
  ];
  const masks = ['[邮箱已隐藏]', '<REDACTED_EMAIL>', '[REDACTED]', '[redacted]'];
  for (const [input, expected] of masked) {
    for (const [name, fn] of EXITS_218B) {
      const out = fn(input);
      assert.equal(out, expected, `${name} masks ${input}`);
      assert.ok(!out.includes('icon') && !out.includes('webp') && !out.includes('2x'), `${name} leaks no asset fragment from ${input}: ${out}`);
    }
  }
  for (const input of readable) {
    for (const [name, fn] of EXITS_218B) {
      const out = fn(input);
      assert.equal(out, input, `${name} keeps valid P2 coordinate ${input}`);
      for (const mask of masks) assert.ok(!out.includes(mask), `${name} does not emit ${mask} for valid P2 coordinate ${input}: ${out}`);
    }
  }
});

// 229-1：引号内含 @、域字面量、中文后缀/扩展名、资源倍率写法均不再例外；仅合法 P2 包坐标保留。
const EMAIL_CASES_220M = [
  ['"alice@example.com"@example.org', '[邮箱已隐藏]'],
  ['user@[192.168.1.1]', '[邮箱已隐藏]'],
  ['alice@example.网站优化', '[邮箱已隐藏]'],
  ['alice@example.mov', '[邮箱已隐藏]'],
  ['clip@2x.mov', '[邮箱已隐藏]'],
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
  const maskedAsset = sanitizeLogLine('clip@2x.mov');
  assert.equal(maskedAsset, '[邮箱已隐藏]', '229-1 masks the asset-multiplier shape whole instead of keeping it readable');
  for (const fragment of ['clip', '2x', '.mov', 'clip@']) {
    assert.ok(!maskedAsset.includes(fragment), `229-1 asset shape leaks no fragment ${fragment}: ${maskedAsset}`);
  }
});

// 229-1：混合文字 IDN、punycode、版本前缀域名、com1 类末标签与资源名整段遮蔽；
// 仅整个片段符合 P2 包坐标（小写 ASCII npm 名/版本/允许的预发布或 build 元数据）的文本保持可读。
test('224-M CCE under 229-1: mixed-script IDN, punycode, version-prefixed domains and com1-like labels mask whole; only valid P2 package coordinates stay readable', () => {
  const maskedCases = [
    ['SMTP rejected alice@example.vermögensberater.', 'SMTP rejected [邮箱已隐藏]'],
    ['contact alice@example.vermögensberatung-please now', 'contact [邮箱已隐藏] now'],
    ['alice@example.xn--vermgensberater-ctb', '[邮箱已隐藏]'],
    ['contact admin alice@release-1.3.0-rc.example.com for help', 'contact admin [邮箱已隐藏] for help'],
    ['alice@example.com1', '[邮箱已隐藏]'],
    ['alice@example.com1-please', '[邮箱已隐藏]'],
    ['alice@example.com2024年', '[邮箱已隐藏]'],
    ['alice@sub.example.com1.cn', '[邮箱已隐藏]'],
    ['pkg@1.2.3-rc.dev', '[邮箱已隐藏]'],
  ];
  for (const [input, expected] of maskedCases) {
    for (const [name, fn] of EXITS_218B) {
      const out = fn(input);
      assert.equal(out, expected, `${name} 229-1 exact output for ${input}`);
      assert.equal(fn(out), out, `${name} 229-1 idempotent for ${input}`);
      assertNoEmailFragment(out, `${name} ${input}`);
    }
  }
  const mixedCases = [
    ['deps pkg@1.2.3-alpha.beta and tool@v2.0.0-rc.canary', 'deps [邮箱已隐藏] and [邮箱已隐藏]'],
    ['deps pkg@1.2.3-rc1.beta and tool@v2.0.0-alpha.rc2', 'deps [邮箱已隐藏] and tool@v2.0.0-alpha.rc2'],
    ['deps pkg@1.2.3-rc and pkg@release-1.3.0-rc and pkg@1.2.3-alpha', 'deps pkg@1.2.3-rc and [邮箱已隐藏] and pkg@1.2.3-alpha'],
    ['Cannot resolve package left-pad@1.3.0-rc from registry', 'Cannot resolve package left-pad@1.3.0-rc from registry'],
  ];
  for (const [input, expected] of mixedCases) {
    for (const [name, fn] of EXITS_218B) {
      const out = fn(input);
      assert.equal(out, expected, `${name} 229-1 exact mixed output for ${input}`);
      assert.equal(fn(out), out, `${name} 229-1 mixed idempotent for ${input}`);
    }
  }
  for (const kept of ['pkg@1.2.3-rc', 'tool@v2.0.0-alpha.rc2', 'pkg@1.2.3-alpha', 'left-pad@1.3.0-rc']) {
    for (const [name, fn] of EXITS_218B) {
      assert.ok(fn(`deps ${kept} end`).includes(kept), `${name} keeps valid P2 coordinate ${kept}`);
    }
  }
});

test('229-1/R141 CCE: the synced shared vector fixture carries all 1892 entries including the 224-M, 228-M, 229-1 and R141 r15 regressions', () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/path-redaction-vectors.json', import.meta.url), 'utf8'));
  assert.equal(fixture.revision, '229-1');
  assert.equal(fixture.originalVectorCount, 487);
  assert.equal(fixture.appendedVectorCount, 1405);
  assert.equal(fixture.supersededPlaceholderNegativeCount, 32);
  assert.equal(fixture.vectors.length, 1892);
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
  for (const id of [
    'd229-u1-ascii-period-not-delimiter',
    'd229-u1-chinese-period-suffix',
    'd229-p2-keep-prerelease-rc',
    'd229-p2-mask-asset-mov',
    'd229-default-email-on',
    'd229-network-nonprivate-unchanged',
  ]) {
    assert.ok(fixture.vectors.some((v) => v.id === id), `missing 229-1 vector ${id}`);
  }
  for (const id of ['r141-matrix-https-space', 'r141r15-fix14-w5']) {
    assert.ok(fixture.vectors.some((v) => v.id === id), `missing R141 r15 vector ${id}`);
  }
});
