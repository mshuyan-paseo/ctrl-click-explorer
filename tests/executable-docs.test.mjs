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

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const overview = readFileSync(join(repoRoot, 'OVERVIEW.md'), 'utf8');

function policySection() {
  const lines = overview.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith('打开动作由 daemon 侧直接调用'));
  assert.ok(start >= 0, 'OVERVIEW must describe how opening and confirmation are decided');
  const end = lines.findIndex((line, i) => i > start && line.startsWith('只对真正的链接生效'));
  assert.ok(end > start, 'the opening-policy section must be terminated');
  return lines.slice(start, end).join('\n');
}

test('REQ-03 policy docs: OVERVIEW lists every known-safe direct type and every legacy Office exemption', () => {
  const section = policySection();
  const documented = new Set([...section.matchAll(/`(\.[a-z0-9-]+)`/g)].map((match) => match[1]));
  const missingDirect = [...DIRECT_TYPES].filter((ext) => !documented.has(ext));
  assert.deepEqual(missingDirect, [], `OVERVIEW must document every direct type; missing: ${missingDirect.join(' ')}`);
  const missingLegacy = [...LEGACY_OFFICE_EXEMPT].filter((ext) => !documented.has(ext));
  assert.deepEqual(missingLegacy, [], `OVERVIEW must document every legacy exemption; missing: ${missingLegacy.join(' ')}`);
  for (const dangerous of ['.exe', '.bat', '.cmd', '.js', '.jse', '.ps1', '.jar', '.py', '.sh', '.docm', '.ppsm', '.vsdm', '.vssm', '.vstm', '.accdb', '.accde']) {
    assert.equal(DIRECT_TYPES.has(dangerous), false, `${dangerous} must never be in the direct table`);
    assert.equal(LEGACY_OFFICE_EXEMPT.has(dangerous), false, `${dangerous} must never be a legacy exemption`);
    assert.ok(section.includes(`\`${dangerous}\``), `OVERVIEW must name ${dangerous} on the confirmation side`);
  }
});

test('REQ-03 policy docs: known-safe default, extensionless rule, explicit legacy exemption and macros/Visio/Access confirmation are described in plain Chinese', () => {
  const section = policySection();
  assert.ok(section.includes('已知安全类型直接打开，其余一律先确认'));
  assert.ok(section.includes('无扩展名文件'));
  assert.ok(section.includes('`LICENSE`、`Makefile`'));
  assert.ok(section.includes('显式豁免'));
  assert.ok(section.includes('启用宏的 Office 文档'));
  assert.ok(section.includes('`.ppsm`'));
  assert.ok(section.includes('Visio 宏绘图'));
  assert.ok(section.includes('Access 数据库'));
  assert.ok(section.includes('`.pdf`') && section.includes('`.html`') && section.includes('`.svg`'));
  assert.ok(section.includes('`.mjs` / `.cjs` 保持直开'));
  assert.ok(section.includes('`.sh`'));
  assert.ok(section.includes('默认确认'));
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
  for (const ext of ['.exe', '.js', '.jse', '.ps1', '.py', '.jar', '.bat', '.cmd', '.sh', '.docm', '.ppsm', '.vsdm', '.accdb', '.execonfig', '.xyz']) {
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
