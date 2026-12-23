import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildReportData, writeMorningReport } from '../src/reporter.mjs';

function tempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'night-shift-report-'));
}

test('what went wrong comes before merged', async () => {
  const rootDir = tempRoot();
  const data = buildReportData({ night: 'n1', ledger: [{ key: 'A', status: 'closed', reason: 'bad' }, { key: 'B', status: 'merged', rule: 'r', file: 'f.js', message: 'fix', pr: 3 }], debtBefore: 10, debtAfter: 4, tokens: 7, usd: 1.25, resumes: 2, startedAt: 's', finishedAt: 'f' });
  const out = await writeMorningReport({ data: { ...data, repo: 'owner/repo' }, model: 'm', rootDir, runAgentFn: async () => ({ content: '## What went wrong\n- one\n## Merged, and safe to keep\n- two' }) });
  const md = fs.readFileSync(out.mdPath, 'utf8');
  assert.ok(md.indexOf('## What went wrong') < md.indexOf('## Merged, and safe to keep'));
});

test('template fallback works and numbers match ledger', async () => {
  const rootDir = tempRoot();
  const data = buildReportData({ night: 'n2', ledger: [{ key: 'A', status: 'merged' }, { key: 'B', rule: 'javascript:S100', file: 'src/b.js', status: 'failed', reason: 'tests failed after the fix:       at process.processImmediate (node:internal/timers:485:21)\n  2) i18n\n  Formats', pr: 7 }], debtBefore: 9, debtAfter: 1, tokens: 11, usd: 2, resumes: 1, startedAt: 's', finishedAt: 'f' });
  const out = await writeMorningReport({ data: { ...data, repo: 'owner/repo' }, model: 'm', rootDir, runAgentFn: async () => ({ content: 'junk' }) });
  const md = fs.readFileSync(out.mdPath, 'utf8');
  assert.match(md, /What went wrong[\s\S]*javascript:S100 in src\/b\.js: tests failed after the fix: \(https:\/\/github\.com\/owner\/repo\/pull\/7\)/);
  assert.doesNotMatch(md, /processImmediate|\n  2\) i18n|Formats/);
  assert.match(md, /Debt minutes burned: 8 \(from 9 to 1\)/);
  assert.match(md, /Tokens: 11/);
  assert.match(md, /Cost: \$2\.00/);
  const json = JSON.parse(fs.readFileSync(out.jsonPath, 'utf8'));
  assert.equal(json.merged, 1);
  assert.equal(json.failed, 1);
});

test('needs a human lists planner-skipped issues', async () => {
  const rootDir = tempRoot();
  const data = buildReportData({ night: 'n3', ledger: [], debtBefore: 4, debtAfter: 2, startedAt: 's', finishedAt: 'f' });
  const out = await writeMorningReport({ data: { ...data, repo: 'owner/repo', planSkipped: [{ rule: 'r:A', file: 'a.js', line: 4, reason: 'skip A\n  at stack' }, { rule: 'r:B', file: 'b.js', line: 8, reason: 'skip B' }, { rule: 'r:C', file: 'c.js', line: 12, reason: 'skip C', pr: 5 }] }, model: 'm', rootDir, runAgentFn: async () => ({ content: 'junk' }) });
  const md = fs.readFileSync(out.mdPath, 'utf8');
  assert.match(md, /## Needs a human/);
  assert.match(md, /r:A in a\.js:4: skip A/);
  assert.match(md, /r:C in c\.js:12: skip C \(https:\/\/github\.com\/owner\/repo\/pull\/5\)/);
  assert.doesNotMatch(md, /at stack/);
});
