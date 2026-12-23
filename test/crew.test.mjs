import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runShift } from '../src/crew.mjs';
import { safeKey } from '../src/workflow.mjs';

function tempRoot() { return fs.mkdtempSync(path.join(os.tmpdir(), 'night-shift-crew-')); }

function fakeDeps(issues = [
  { key: 'A', rule: 'r:A', type: 'BUG', severity: 'MAJOR', file: 'a.js', line: 1, message: 'a' },
  { key: 'B', rule: 'r:B', type: 'BUG', severity: 'MINOR', file: 'b.js', line: 2, message: 'b' },
]) {
  let calls = { tirion: 0, resume: 0 };
  const github = {
    async checkoutBase() {}, async pullBase() {}, async ensureBranch() {}, async hasCommitsAhead() { return false; }, async commitAll() { return true; }, async discardChanges() {}, async pushBranch() {}, async findOrCreateDraftPr() { return { number: 1, url: 'u' }; }, async markReady() {}, async squashMerge() {}, async closePr() {},
  };
  const sonar = {
    async listIssues() { return issues; },
    async debtMinutes() { return 5; },
    async prGate() { return { status: 'OK', conditions: [] }; },
  };
  return {
    calls,
    deps: {
      github,
      sonar,
      runAgentFn: async () => ({ content: JSON.stringify({ picked: issues.map((i) => ({ key: i.key, reason: 'x' })), skipped: [] }), usage: { totalTokens: 1 } }),
      runTirionFix: async () => { calls.tirion += 1; return { ok: true, summary: 'done', tokens: 1, usd: 0.1, sessionId: 's' }; },
      runBranchScan: async () => ({ status: 'OK', url: null, summary: 'scan' }),
      sleep: async () => {},
      now: (() => { let t = Date.parse('2026-01-01T00:00:00Z'); return () => (t += 1000); })(),
      exec: async () => ({ stdout: '', stderr: '' }),
    },
  };
}

test('shift plans, runs issues, writes report, reuses plan, and STOP ends early', async () => {
  const rootDir = tempRoot();
  const deps1 = fakeDeps();
  await runShift({ rootDir, config: { targetDir: rootDir, targetRepo: 'owner/repo', baseBranch: 'main', sonarToken: 'x', sonarTargetProject: 'p', sonarOrg: 'o', omegaModel: 'm', maxIssuesPerNight: 2, nightTokenCap: 100, shiftHours: 0.0001, dryRun: false }, deps: deps1.deps });
  assert.ok(fs.existsSync(path.join(rootDir, 'reports')));
  const plan = fs.readFileSync(path.join(rootDir, 'state', fs.readdirSync(path.join(rootDir, 'state'))[0], 'plan.json'), 'utf8');
  const log = fs.readFileSync(path.join(rootDir, 'runs', fs.readdirSync(path.join(rootDir, 'runs')).find((name) => name.endsWith('.log'))), 'utf8');
  assert.match(log, /planner\s+looked at 2 open SonarQube issues/);
  assert.match(log, /planner\s+picked .* in .*:.* — /);
  assert.match(log, /planner\s+planned 2 fixes for tonight, left 0 for a human/);
  fs.writeFileSync(path.join(rootDir, 'STOP'), '1');
  const deps2 = fakeDeps();
  await runShift({ rootDir, config: { targetDir: rootDir, targetRepo: 'owner/repo', baseBranch: 'main', sonarToken: 'x', sonarTargetProject: 'p', sonarOrg: 'o', omegaModel: 'm', maxIssuesPerNight: 2, nightTokenCap: 100, shiftHours: 0.0001, dryRun: false }, deps: deps2.deps });
  assert.equal(deps2.calls.tirion, 0);
  assert.ok(plan.includes('A'));
});

test('verifying issue with checkpoint resumes first after restart', async () => {
  const rootDir = tempRoot();
  const night = '2026-01-01-night';
  const stateDir = path.join(rootDir, 'state', night);
  fs.mkdirSync(path.join(stateDir, 'issues', safeKey('A')), { recursive: true });
  fs.mkdirSync(path.join(stateDir, 'issues', safeKey('B')), { recursive: true });
  fs.writeFileSync(path.join(stateDir, 'shift.json'), JSON.stringify({ startedAt: '2026-01-01T00:00:00.000Z', resumes: 0 }, null, 2));
  fs.writeFileSync(path.join(stateDir, 'ledger.json'), JSON.stringify([
    { key: 'B', rule: 'r:B', type: 'BUG', severity: 'MINOR', file: 'b.js', line: 2, message: 'b', status: 'planned' },
    { key: 'A', rule: 'r:A', type: 'BUG', severity: 'MAJOR', file: 'a.js', line: 1, message: 'a', status: 'verifying' },
  ], null, 2));
  fs.writeFileSync(path.join(stateDir, 'issues', safeKey('A'), 'checkpoint.json'), JSON.stringify({ workflowRunId: 'resume-a', checkpoint: { id: 'cp-a', phase: 'running', superstep: 1, completedNodeIds: ['prepare_branch'], scheduledNodeIds: ['tirion_fix'], matchedEdgeIds: [], nextNodeIds: ['tirion_fix'], state: { input: { issueKey: 'A' }, nodeOutputs: [], shared: {}, commandPayloads: [], sendInstances: {}, matchedEdges: [] }, graphFingerprint: '1b8de5a932bd9c0550ac2f9ed81ceadadd9cbaeca3fa73c80a403b00d68487b6' } }, null, 2));
  const callOrder = [];
  const deps = fakeDeps([{ key: 'A', rule: 'r:A', type: 'BUG', severity: 'MAJOR', file: 'a.js', line: 1, message: 'a' }, { key: 'B', rule: 'r:B', type: 'BUG', severity: 'MINOR', file: 'b.js', line: 2, message: 'b' }]);
  const times = [
    Date.parse('2026-01-01T00:00:00.000Z'),
    Date.parse('2026-01-01T00:00:01.000Z'),
    Date.parse('2026-01-01T00:00:02.000Z'),
    Date.parse('2026-01-01T00:00:03.000Z'),
    Date.parse('2026-01-01T00:00:04.000Z'),
    Date.parse('2026-01-01T01:05:00.000Z'),
    Date.parse('2026-01-01T01:05:01.000Z'),
  ];
  let index = 0;
  deps.deps.now = () => times[Math.min(index++, times.length - 1)];
  deps.deps.sleep = async () => {};
  deps.deps.runTirionFix = async ({ issue }) => { callOrder.push(issue.key); deps.calls.tirion += 1; return { ok: true, summary: 'done', tokens: 1, usd: 0.1, sessionId: 's' }; };
  deps.deps.runTests = async () => ({ passed: false, summary: 'nothing to test' });
  await runShift({ rootDir, config: { targetDir: rootDir, targetRepo: 'owner/repo', baseBranch: 'main', sonarToken: 'x', sonarTargetProject: 'p', sonarOrg: 'o', omegaModel: 'm', maxIssuesPerNight: 1, nightTokenCap: 100, shiftHours: 1, dryRun: false }, deps: deps.deps });
  const shift = JSON.parse(fs.readFileSync(path.join(stateDir, 'shift.json'), 'utf8'));
  const ledger = JSON.parse(fs.readFileSync(path.join(stateDir, 'ledger.json'), 'utf8'));
  assert.deepEqual(callOrder, ['A']);
  assert.equal(ledger[0].key, 'A');
  assert.equal(shift.resumes, 1);
});

test('safeKey is shared', () => {
  assert.equal(safeKey('a b/c'), 'a_b_c');
});
