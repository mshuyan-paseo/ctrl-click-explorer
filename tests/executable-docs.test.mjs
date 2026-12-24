/**
 * The confirmation policy is a single server-side classifier. OVERVIEW is the
 * user-facing source of truth for its current direct-open tables: every type in
 * DIRECT_TYPES and LEGACY_OFFICE_EXEMPT must be documented, and unknown or
 * macro-capable types stay on the confirm side by default.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIRECT_TYPES, LEGACY_OFFICE_EXEMPT, classifyTarget } from '../server/target-policy.ts';
import { overviewPolicySection } from './target-policy-doc-section.mjs';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const overview = readFileSync(join(repoRoot, 'OVERVIEW.md'), 'utf8');

test('REQ-03 policy docs: OVERVIEW lists every known-safe direct type and every legacy Office exemption', () => {
  const section = overviewPolicySection(overview);
  const documented = new Set([...section.matchAll(/`(\.[a-z0-9-]+)`/g)].map((match) => match[1]));
  const missingDirect = [...DIRECT_TYPES].filter((ext) => !documented.has(ext));
  assert.deepEqual(missingDirect, [], `OVERVIEW must document every direct type; missing: ${missingDirect.join(' ')}`);
  const missingLegacy = [...LEGACY_OFFICE_EXEMPT].filter((ext) => !documented.has(ext));
  assert.deepEqual(missingLegacy, [], `OVERVIEW must document every legacy exemption; missing: ${missingLegacy.join(' ')}`);
  const confirmStart = section.indexOf('以下情况一律先确认');
  assert.ok(confirmStart > 0, 'OVERVIEW must have an explicit confirmation-side paragraph');
  const directBlock = section.slice(section.indexOf('直接打开的类型'), confirmStart);
  const confirmBlock = section.slice(confirmStart);
  for (const dangerous of ['.exe', '.bat', '.cmd', '.js', '.jse', '.ps1', '.jar', '.py', '.sh', '.docm', '.ppsm', '.pps', '.vsdm', '.vssm', '.vstm', '.accdb', '.accde']) {
    assert.equal(DIRECT_TYPES.has(dangerous), false, `${dangerous} must never be in the direct table`);
    assert.equal(LEGACY_OFFICE_EXEMPT.has(dangerous), false, `${dangerous} must never be a legacy exemption`);
    assert.ok(confirmBlock.includes(`\`${dangerous}\``), `OVERVIEW must name ${dangerous} in the confirmation-side paragraph`);
  }
  assert.equal(directBlock.includes('`.pps`'), false, 'the legacy binary .pps slideshow must not be listed in the direct-open block');
  assert.ok(!section.includes('.pps` 或') && !/`.pptx`[^。]*`.pps`/.test(section), '.pps must not be grouped as macro-free modern OOXML');
});

test('REQ-03 policy docs: known-safe default, extensionless rule, explicit legacy exemption and macros/Visio/Access confirmation are described in plain Chinese', () => {
  const section = overviewPolicySection(overview);
  assert.ok(section.includes('已知安全类型直接打开，其余一律先确认'));
  assert.ok(section.includes('无扩展名文件'));
  assert.ok(section.includes('`LICENSE`、`Makefile`'));
  assert.ok(section.includes('显式豁免'));
  assert.ok(section.includes('启用宏的 Office 文档'));
  assert.ok(section.includes('`.ppsm`'));
  assert.ok(section.includes('`.pps`'));
  assert.match(section, /\.pps.*(?:二进制|旧式)/);
  assert.ok(section.includes('Visio 宏绘图'));
  assert.ok(section.includes('Access 数据库'));
  assert.ok(section.includes('`.pdf`') && section.includes('`.html`') && section.includes('`.svg`'));
  assert.ok(section.includes('`.mjs` / `.cjs` 保持直开'));
  assert.ok(section.includes('`.sh`'));
  assert.ok(section.includes('默认确认'));
  assert.ok(section.includes('OpenDocument'), 'ODF containers are documented as a separate viewer/office category, not as OOXML');
  assert.ok(!section.includes('宏无关的现代 OOXML 与其他惰性文档'), 'ODF/RTF/EPUB must not be labelled absolutely macro-free');
  assert.ok(!section.includes('派单'), 'current user-facing policy text must not use internal dispatch jargon');
  assert.ok(!section.includes('shared/executable.ts'), 'the removed executable list must not be documented as current');
});

test('REQ-03 policy anchor: every documented direct type and legacy exemption is really direct; unlisted/unknown types confirm', () => {
  for (const ext of DIRECT_TYPES) {
    const path = `C:\\work\\sample${ext}`;
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'direct', reason: 'known-inert' }, ext);
  }
  for (const ext of LEGACY_OFFICE_EXEMPT) {
    const path = `C:\\docs\\old${ext}`;
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'direct', reason: 'legacy-office-exempt' }, ext);
  }
  for (const ext of ['.exe', '.js', '.jse', '.ps1', '.py', '.jar', '.bat', '.cmd', '.sh', '.docm', '.ppsm', '.pps', '.vsdm', '.accdb', '.execonfig', '.xyz']) {
    const path = `C:\\work\\sample${ext}`;
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'confirm', reason: 'not-known-inert' }, ext);
  }
  for (const name of ['LICENSE', 'Makefile']) {
    const path = `C:\\work\\${name}`;
    assert.deepEqual(classifyTarget({ kind: 'file', openPath: path, realPath: path }), { decision: 'direct', reason: 'extensionless' }, name);
  }
  assert.deepEqual(classifyTarget({ kind: 'file', openPath: 'C:\\work\\LICENSE', realPath: 'C:\\work\\LICENSE.exe' }), { decision: 'confirm', reason: 'not-known-inert' });
  assert.deepEqual(classifyTarget({ kind: 'directory', openPath: 'C:\\work\\release.exe', realPath: null }), { decision: 'direct', reason: 'directory' });
});
