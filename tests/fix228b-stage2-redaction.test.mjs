/**
 * Dispatch 228-B stage 2: the synced 228-M redaction master masks a complete
 * PEM private-key block (header, body, short <32-char final line, footer) as
 * ONE credential placeholder through all three CCE production exits:
 * sanitizeUiError (UI notice), sanitizeUiLogLine (client log) and
 * sanitizeLogLine (delegating server log). The key-like text is a synthetic
 * fake fixture decoding to "NOT a real private key".
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { sanitizeUiError, sanitizeUiLogLine } from '../shared/ui-error.ts';
import { sanitizeLogLine } from '../server/log-sanitize.ts';

const PLACEHOLDER = '[REDACTED]';
const FAKE_RSA_PEM = [
  '-----BEGIN RSA PRIVATE KEY-----',
  'U3ludGhldGljIFBFTSBmaXh0dXJlIGZvciBkaXNwYXRjaCAyMjgtQiBzdGFnZTI7',
  'IE5PVCBhIHJlYWwgcHJpdmF0ZSBrZXk7IHRlc3Qtb25seSBwbGFjZWhvbGRlciBt',
  'YXRlcmlhbC4=',
  '-----END RSA PRIVATE KEY-----',
].join('\n');
const FORBIDDEN = [
  'BEGIN RSA PRIVATE KEY',
  'END RSA PRIVATE KEY',
  'U3ludGhldGljIFBFTS',
  'IE5PVCBhIHJlYWw',
  'YXRlcmlhbC4=',
];

test('228-B stage2 CCE: all three redaction exits replace a full PEM private-key block including its short final line with one [REDACTED]', () => {
  for (const [name, fn, expected] of [
    ['sanitizeUiError', sanitizeUiError, `before\n${PLACEHOLDER}\nafter`],
    ['sanitizeUiLogLine', sanitizeUiLogLine, `before ⏎ ${PLACEHOLDER} ⏎ after`],
    ['sanitizeLogLine', sanitizeLogLine, `before ⏎ ${PLACEHOLDER} ⏎ after`],
  ]) {
    const out = fn(`before\n${FAKE_RSA_PEM}\nafter`);
    assert.equal(out, expected, `${name}: whole PEM block becomes exactly one placeholder`);
    assert.equal(out.split(PLACEHOLDER).length - 1, 1, `${name}: exactly one placeholder`);
    assert.equal(fn(out), out, `${name}: idempotent`);
    for (const fragment of FORBIDDEN) {
      assert.ok(!out.includes(fragment), `${name}: leaked PEM fragment ${fragment}: ${out}`);
    }
  }
});

test('228-B stage2 CCE: unclosed/truncated PEM header is fail-closed on every exit; public CERTIFICATE material is not over-redacted', () => {
  const truncated = 'before\n-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAA synthetic tail\nYXRlcmlhbC4=\nafter diagnostic';
  for (const [name, fn, expected] of [
    ['sanitizeUiError', sanitizeUiError, `before\n${PLACEHOLDER}`],
    ['sanitizeUiLogLine', sanitizeUiLogLine, `before ⏎ ${PLACEHOLDER}`],
    ['sanitizeLogLine', sanitizeLogLine, `before ⏎ ${PLACEHOLDER}`],
  ]) {
    const out = fn(truncated);
    assert.equal(out, expected, `${name}: truncated PEM header/payload fail closed`);
    for (const fragment of ['BEGIN OPENSSH', 'b3BlbnNzaC1rZXktdjEAAAAA', 'synthetic tail', 'YXRlcmlhbC4=']) {
      assert.ok(!out.includes(fragment), `${name}: leaked truncated PEM fragment ${fragment}: ${out}`);
    }
  }
  const certificate = 'tls chain:\n-----BEGIN CERTIFICATE-----\nU3ludGhldGljQ2VydExpbmU\n-----END CERTIFICATE-----\ncert end';
  for (const [name, fn] of [['sanitizeUiError', sanitizeUiError], ['sanitizeUiLogLine', sanitizeUiLogLine], ['sanitizeLogLine', sanitizeLogLine]]) {
    const out = fn(certificate);
    assert.ok(out.includes('BEGIN CERTIFICATE') && out.includes('END CERTIFICATE'), `${name}: public certificate stays readable: ${out}`);
    assert.ok(!out.includes(PLACEHOLDER), `${name}: public certificate is not a private key`);
  }
});
