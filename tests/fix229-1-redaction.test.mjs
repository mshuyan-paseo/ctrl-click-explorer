/**
 * 229-1 shared private-text redaction master as synced into this repo.
 * CCE's three production funnels delegate to this module; these tests lock the
 * synced bytes and the privacy-default API contract (e-mail masking cannot be disabled).
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { redactPrivateText } from '../shared/private-text-redaction.ts';

/**
 * R139 / C5: lock content, not checkout EOL policy. With .gitattributes the
 * working tree is LF, and this normalization keeps the locks stable even if a
 * legacy Windows checkout (core.autocrlf=true) still holds CRLF bytes.
 */
const sha256LfNormalized = (relative) => {
  const text = readFileSync(new URL(relative, import.meta.url)).toString('utf8').replace(/\r\n?/g, '\n');
  return createHash('sha256').update(text, 'utf8').digest('hex');
};

test('229-1 CCE: synced private-text master and vector fixture match the 229-1 templates byte-for-byte', () => {
  // R132 authoritative shared master a9fc4d76 (300,767 LF bytes, R142 v11) supersedes the historical R76/R98/R141
  // r15 hashes; the unified vector fixture stays at 1,892 entries while revision/baseline metadata keep the 229-1 origin.
  assert.equal(sha256LfNormalized('../shared/private-text-redaction.ts'), 'a9fc4d76ec8c6a8d0a1c81df5b0ec013699f26c8ef592fbf18f6aaaddda42379');
  assert.equal(sha256LfNormalized('./fixtures/path-redaction-vectors.json'), '32d41b4f0b0aaafaa7ffbdff4da8b608f526ac70a7a36cb358a4187ab6884264');
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/path-redaction-vectors.json', import.meta.url), 'utf8'));
  assert.equal(fixture.revision, '229-1');
  assert.equal(fixture.vectors.length, 1892);
  assert.equal(fixture.baseline.masterSha256, '13a1fb2628dffe8560e439c0331f41fac309b2d61801c3f612d5d7a80b76587e');
  assert.equal(fixture.baseline.vectorCount, 487);
});

test('229-1 CCE: redactEmails:false no longer disables e-mail masking; @ spans mask whole under the closed delimiter set', () => {
  const samples = [
    ['contact alice@example.com', 'contact [邮箱已隐藏]'],
    ['Failed for alice@example.com.', 'Failed for [邮箱已隐藏]'],
    ['**alice@example.com.**', '[邮箱已隐藏]'],
    ['see icon@2x.webp and clip@2x.mov', 'see [邮箱已隐藏] and [邮箱已隐藏]'],
    ['联系 alice@例子.公司失败', '联系 [邮箱已隐藏]'],
  ];
  for (const [input, expected] of samples) {
    assert.equal(redactPrivateText(input), expected, `default masking for ${input}`);
    assert.equal(redactPrivateText(input, { redactEmails: false }), expected, `redactEmails:false is ignored for ${input}`);
    assert.equal(redactPrivateText(input, { redactEmails: true }), expected, `redactEmails:true for ${input}`);
  }
  for (const raw of ['contact alice@example.com', 'Failed for alice@example.com.', '**alice@example.com.**', 'see icon@2x.webp and clip@2x.mov', '联系 alice@例子.公司失败']) {
    for (const placeholder of [undefined, false, true]) {
      const out = redactPrivateText(raw, placeholder === undefined ? {} : { redactEmails: placeholder });
      for (const forbidden of ['alice', 'example', 'icon', '2x', 'webp', 'clip', '.mov', '例子', '公司']) {
        assert.ok(!out.includes(forbidden), `privacy fragment ${forbidden} leaked from ${raw} (redactEmails=${String(placeholder)}): ${out}`);
      }
    }
  }
});

test('229-1 final CCE: capped redaction drops the whole credential token when the cut lands on raw key syntax before its placeholder', () => {
  const input = 'x PGPASSWORD=supersecret tail';
  // Full redacted form is "x PGPASSWORD=[REDACTED] tail"; cuts inside the raw "PGPASSWORD=" prefix
  // must back off to the token start instead of emitting partial key syntax such as "x PGPAS…".
  for (const limit of [8, 9, 10, 11, 12, 13, 14]) {
    const first = redactPrivateText(input, { maxLength: limit });
    assert.equal(first, 'x …', `limit ${limit} backs off the whole raw-key token`);
    assert.ok(!first.includes('PGPASS') && !first.includes('PGPASSWORD='), `limit ${limit} leaks no partial credential syntax: ${first}`);
    assert.equal(redactPrivateText(first, { maxLength: limit }), first, `limit ${limit} stays idempotent`);
  }
  assert.equal(redactPrivateText(input, { maxLength: 15 }), 'x …', 'cut inside the rendered placeholder still backs off the whole token');
  assert.equal(redactPrivateText(input, { maxLength: 100 }), 'x PGPASSWORD=[REDACTED] tail', 'uncapped content is fully redacted as usual');
});

test('229-1 CCE: only valid P2 package coordinates survive an @ span; real domains and pseudo-TLDs still mask whole', () => {
  for (const kept of ['left-pad@1.3.0-rc', 'pkg@1.2.3-rc', 'tool@v2.0.0-alpha.rc2', 'pkg@1.2.3-alpha', '@scope/pkg@1.2.3']) {
    assert.equal(redactPrivateText(`dep ${kept} ok`), `dep ${kept} ok`, `valid P2 coordinate ${kept}`);
  }
  for (const [input, expected] of [
    ['deps pkg@1.2.3-alpha.beta and tool@v2.0.0-rc.canary', 'deps [邮箱已隐藏] and [邮箱已隐藏]'],
    ['deps pkg@release-1.3.0-rc.example.com now', 'deps [邮箱已隐藏] now'],
    ['mail alice@example.com1-please', 'mail [邮箱已隐藏]'],
    ['mail pkg@1.2.3-rc.dev', 'mail [邮箱已隐藏]'],
    ['mail alice@example.xn--vermgensberater-ctb', 'mail [邮箱已隐藏]'],
  ]) {
    assert.equal(redactPrivateText(input), expected, input);
    assert.equal(redactPrivateText(input, { redactEmails: false }), expected, `${input} (redactEmails:false)`);
  }
});
