/**
 * Single extractor for OVERVIEW.md's current opening/confirmation policy section.
 * Bounded by explicit policy headings so tests can never drift into Unreleased changelog entries.
 */
import assert from 'node:assert/strict';

const START = '打开动作由 daemon 侧直接调用';
const END = '只对真正的链接生效';

export function overviewPolicySection(overview) {
  const lines = overview.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(START));
  assert.ok(start >= 0, 'OVERVIEW must describe how opening and confirmation are decided');
  const end = lines.findIndex((line, i) => i > start && line.startsWith(END));
  assert.ok(end > start, 'the opening-policy section must be terminated');
  const section = lines.slice(start, end).join('\n');
  assert.ok(!section.includes('## Unreleased') && !section.includes('### Unreleased'), 'policy section must exclude changelog history');
  assert.ok(!section.includes('需求变更记录'), 'policy section must exclude requirement change records');
  return section;
}
