// 派单 215-B（Z2-211-01/02/06）：CCE 的用户可见错误与日志漏斗只经 213-M 共享脱敏母版，
// 句末句点邮箱整封遮为 [邮箱已隐藏] 且保留标点；普通 @2x 资源名与预发布版本不被误遮。
import assert from 'node:assert/strict';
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
