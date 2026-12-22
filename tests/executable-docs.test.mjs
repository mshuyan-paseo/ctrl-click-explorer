// CCE-R46-01 (dispatch 137-D, audit-136-z2 §4.4): the confirmation list is a
// conservative FIVE-group list in shared/executable.ts, but OVERVIEW.md claimed
// "四类" and enumerated only four groups — the 11 "other shell-registered formats"
// (.chm .xll .inf .sct .wsc .settingcontent-ms .diagcab .vb .ws .gadget .msu) were
// absent from every *.md in the repo, and the code comment itself said "four groups"
// while listing five bullets. The code is more conservative (it confirms more), so
// this is a documentation-fidelity defect that misleads an audit, not a security hole.
// These tests lock the doc <-> code alignment so the list cannot drift silently again.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXECUTABLE_EXTENSIONS, isExecutablePath } from '../shared/executable.ts';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const overview = readFileSync(join(repoRoot, 'OVERVIEW.md'), 'utf8');
const executableSource = readFileSync(join(repoRoot, 'shared', 'executable.ts'), 'utf8');

/** The OVERVIEW confirmation-list section: intro paragraph + its group bullets. */
function confirmationSection() {
  const lines = overview.split(/\r?\n/);
  const start = lines.findIndex((line) => line.includes('需要确认的类型是一份保守清单'));
  assert.ok(start >= 0, 'OVERVIEW must describe the confirmation list');
  const end = lines.findIndex((line, i) => i > start && line.startsWith('清单只决定是否需要确认'));
  assert.ok(end > start, 'the confirmation-list section must be terminated');
  return lines.slice(start, end);
}

/** The header comment of shared/executable.ts, above the exported set. */
function codeComment() {
  const cut = executableSource.indexOf('export const EXECUTABLE_EXTENSIONS');
  assert.ok(cut > 0, 'the executable set must be exported');
  return executableSource.slice(0, cut);
}

test('CCE-R46-01: OVERVIEW lists every executable extension in the code set', () => {
  const section = confirmationSection().join('\n');
  // Only the "missing" direction is locked: the same section also documents the
  // formats deliberately NOT guarded (.docx/.xlsx/.pptx and the legacy binary
  // Office formats), so a reverse set-equality would be wrong by design.
  const documented = new Set([...section.matchAll(/`\.([a-z0-9-]+)`/g)].map((m) => `.${m[1]}`));
  const missing = [...EXECUTABLE_EXTENSIONS].filter((ext) => !documented.has(ext));
  assert.deepEqual(missing, [], `OVERVIEW must document every guarded extension; missing: ${missing.join(' ')}`);
});

test('CCE-R46-01: the fifth group (11 shell-registered formats) is documented explicitly', () => {
  const section = confirmationSection().join('\n');
  const fifthGroup = ['.chm', '.xll', '.inf', '.sct', '.wsc', '.settingcontent-ms', '.diagcab', '.vb', '.ws', '.gadget', '.msu'];
  for (const ext of fifthGroup) {
    assert.ok(EXECUTABLE_EXTENSIONS.has(ext), `${ext} must stay guarded by the code`);
    assert.ok(section.includes(`\`${ext}\``), `OVERVIEW must list ${ext}`);
  }
});

test('CCE-R46-01: the confirmation list is five groups in both OVERVIEW and the code comment', () => {
  const sectionLines = confirmationSection();
  const overviewBullets = sectionLines.filter((line) => /^-\s/.test(line));
  const comment = codeComment();
  const codeBullets = comment.split(/\r?\n/).filter((line) => /^\s*\*\s+-\s/.test(line));
  assert.equal(codeBullets.length, 5, 'the code comment enumerates five groups');
  assert.equal(overviewBullets.length, codeBullets.length, 'OVERVIEW must enumerate the same number of groups as the code');
  assert.ok(sectionLines[0].includes('五类'), 'OVERVIEW must say 五类');
  assert.ok(!sectionLines[0].includes('四类'), 'the stale 四类 wording must be gone');
  assert.ok(/in five groups/.test(comment), 'the code comment must say "in five groups"');
  assert.ok(!/four groups/.test(comment), 'the stale "four groups" wording must be gone');
});

test('CCE-R46-01 anchor: the fifth group really triggers confirmation (behaviour, not just docs)', () => {
  for (const ext of ['chm', 'xll', 'inf', 'sct', 'wsc', 'settingcontent-ms', 'diagcab', 'vb', 'ws', 'gadget', 'msu']) {
    assert.equal(isExecutablePath(`C:\\tools\\setup.${ext}`), true, ext);
    assert.equal(isExecutablePath(`C:\\tools/SETUP.${ext.toUpperCase()}`), true, `${ext} (case)`);
    assert.equal(isExecutablePath(`C:\\tools\\setup.${ext}.`), true, `${ext} (trailing dot)`);
    assert.equal(isExecutablePath(`C:\\tools\\setup.${ext} `), true, `${ext} (trailing space)`);
  }
  // The deliberate exclusions stay excluded: this change must not relax the guard.
  for (const path of ['C:\\docs\\report.docx', 'C:\\docs\\budget.xlsx', 'C:\\docs\\slides.pptx', 'C:\\docs\\old.doc', 'C:\\docs\\old.xls', 'C:\\docs\\old.ppt', 'C:\\a\\.env', 'C:\\a\\.gitignore']) {
    assert.equal(isExecutablePath(path), false, path);
  }
});
