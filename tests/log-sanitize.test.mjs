/**
 * fix-51d G4-05 — unified single-line, length-bounded, credential-redacted server
 * error logging. The pure helper is host-independent; the integration test drives
 * the real `traceErrors` path through contribute() and captures console.warn.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeLogLine, MAX_LOG_LINE } from '../server/log-sanitize.ts';
import contribute from '../index.server.ts';

test('G4-05 sanitizeLogLine collapses newlines into a single line', () => {
  const out = sanitizeLogLine('first\r\nsecond\nthird\r\n');
  assert.ok(!out.includes('\n') && !out.includes('\r'), 'must be single-line');
  assert.match(out, /first/);
  assert.match(out, /third/);
});

test('G4-05 sanitizeLogLine redacts Bearer / api_key= / token= / URL user:pass@', () => {
  const out = sanitizeLogLine('Authorization: Bearer abcDEF1234567890._~-+/= end');
  assert.ok(!out.includes('abcDEF1234567890'), 'Bearer token must be redacted');
  assert.match(out, /REDACTED/);
  const kv = sanitizeLogLine('api_key=SECRETVALUE123 token=TOKENSECRET456 password=p@ss');
  assert.ok(!kv.includes('SECRETVALUE123') && !kv.includes('TOKENSECRET456') && !kv.includes('p@ss'));
  assert.match(kv, /api_key=\[REDACTED\]/);
  assert.match(kv, /token=\[REDACTED\]/);
  const url = sanitizeLogLine('clone https://user:supersecretpw@github.com/x/y.git failed');
  assert.ok(!url.includes('supersecretpw'), 'URL password must be redacted');
  // Dispatch 144-N: the shared authority hides the whole URL userinfo (username
  // included) as [REDACTED]@host; the host/path stay readable for diagnostics.
  assert.ok(!url.includes('user:'), 'URL username must not survive');
  assert.match(url, /https:\/\/\[REDACTED\]@github\.com\/x\/y\.git failed/);
});

test('G4-05 sanitizeLogLine truncates a 10000-char value to <=800 with a marker and keeps the prefix', () => {
  // Dispatch 144-N: a drive path is now removed by the shared path scanner before
  // the cap, so the truncation contract is exercised with neutral (non-path,
  // non-secret) repeated words that survive redaction.
  const long = '[rpc] resolve fail ' + 'neutral '.repeat(1300) + ' :: boom';
  const out = sanitizeLogLine(long);
  assert.ok(out.length <= MAX_LOG_LINE, `length ${out.length} must be <= ${MAX_LOG_LINE}`);
  assert.ok(out.startsWith('[rpc] resolve fail neutral neutral'), 'diagnostic prefix preserved');
  assert.match(out, /\[truncated\]$/, 'truncation marker appended');
});

test('G4-05 traceErrors logs a single bounded redacted line for a huge credential-laden path', async () => {
  const handlers = new Map();
  const server = {
    handle(contract, handler) { handlers.set(contract.name, handler); },
    registerSettings() { return { read: async () => ({ status: 'ready', values: { mappings: [] } }), subscribe: () => () => {} }; },
  };
  const dispose = contribute(server);
  const warnings = [];
  const original = console.warn;
  console.warn = (line) => warnings.push(line);
  try {
    const resolve = handlers.get('local-path.resolve');
    // A trailing-dot segment makes normalizeAndValidatePath THROW (ENOENT would only
    // return exists:false), so traceErrors logs the credential-laden oversized path.
    const evilPath = 'E:\\dir.\\Bearer abcDEF1234567890 api_key=SECRETVALUE123 ' + 'y'.repeat(10000);
    await assert.rejects(resolve({ path: evilPath }));
    assert.equal(warnings.length, 1, 'exactly one warn line');
    const line = warnings[0];
    assert.ok(!line.includes('\n') && !line.includes('\r'), 'single line');
    assert.ok(line.length <= MAX_LOG_LINE, `bounded length ${line.length}`);
    assert.ok(line.startsWith('[rpc] resolve fail'), 'diagnostic prefix preserved');
    assert.ok(!line.includes('abcDEF1234567890') && !line.includes('SECRETVALUE123'), 'zero credential plaintext');
  } finally {
    console.warn = original;
    dispose();
  }
});
