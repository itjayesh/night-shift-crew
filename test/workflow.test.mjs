import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { npmCommand, runIssue } from '../src/workflow.mjs';
import { loadLedger } from '../src/ledger.mjs';

function tempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'night-shift-test-'));
}

function baseIssue() {
  return { key: 'SONAR-12345678', rule: 'javascript:S100', file: 'src/a.js', line: 12, message: 'fix me' };
}

function fakeDeps(overrides = {}) {
  const calls = { tirion: 0, push: 0, pr: 0, merge: 0, close: 0, ready: 0, checkoutBase: 0, ensureBranch: 0, commitAll: 0, discard: 0, tests: 0, logs: [] };
  const github = {
    async checkoutBase() { calls.checkoutBase += 1; },
    async ensureBranch() { calls.ensureBranch += 1; },
    async hasCommitsAhead() { return false; },
    async commitAll() { calls.commitAll += 1; return true; },
    async discardChanges() { calls.discard += 1; },
    async pushBranch() { calls.push += 1; },
    async findOrCreateDraftPr() { calls.pr += 1; return { number: 7, url: 'https://example.test/pr/7' }; },
    async markReady() { calls.ready += 1; },
    async squashMerge() { calls.merge += 1; },
    async closePr() { calls.close += 1; },
  };
  const sonar = { async prGate() { return overrides.gate; } };
  const runTests = async () => { calls.tests += 1; return overrides.tests ?? { passed: true, summary: 'N passing' }; };
  const runTirionFix = async () => { calls.tirion += 1; return overrides.tirion ?? { ok: true, summary: 'done', tokens: 3, usd: 0.01, sessionId: 'sess-1' }; };
  const log = (actor, message) => { calls.logs.push({ actor, message }); };
  const config = { targetDir: '.', tirionTimeoutSec: 1, omegaModel: { id: 'test-model' }, gatePollSec: 0, gateTimeoutMin: 1, ...overrides.config };
  return { calls, deps: { github, sonar, runTirionFix, runTests, config, log } };
}

test('fresh issue with OK gate ends merged and calls Tirion once', async () => {
  const rootDir = tempRoot();
  const { calls, deps } = fakeDeps({ gate: { status: 'OK', conditions: [] } });
  const issue = { ...baseIssue(), rule: 'javascript:S7773' };
  const result = await runIssue({ issue, night: 'night-1', rootDir, deps });
  assert.equal(result.status, 'merged');
  assert.equal(calls.tirion, 1);
  assert.equal(calls.pr, 1);
  assert.equal(calls.merge, 1);
  const ledger = loadLedger(rootDir, 'night-1');
  assert.equal(ledger[0].branch.includes('undefined'), false);
  assert.equal(calls.logs.some((entry) => entry.message.includes('on branch nightshift/')), true);
  assert.equal(result.rule, issue.rule);
  assert.equal(result.file, issue.file);
  assert.equal(result.line, issue.line);
  assert.equal(result.message, issue.message);
});

test('gate ERROR ends closed with a reason', async () => {
  const rootDir = tempRoot();
  const { deps } = fakeDeps({ gate: { status: 'ERROR', conditions: [{ metricKey: 'coverage', actual: '40', threshold: '80' }] } });
  const result = await runIssue({ issue: baseIssue(), night: 'night-2', rootDir, deps });
  assert.equal(result.status, 'closed');
  assert.match(result.reason, /quality gate failed/i);
});

test('no change from Tirion ends skipped and opens no PR', async () => {
  const rootDir = tempRoot();
  const { calls, deps } = fakeDeps({ tirion: { ok: false, declined: true, reason: 'likely false positive', summary: 'NO CHANGE: likely false positive', tokens: 0, usd: 0, sessionId: 'sess-2' }, gate: { status: 'OK', conditions: [] } });
  const result = await runIssue({ issue: baseIssue(), night: 'night-3', rootDir, deps });
  assert.equal(result.status, 'skipped');
  assert.equal(result.reason, 'Tirion declined: likely false positive');
  assert.equal(result.reason, 'Tirion declined: likely false positive');
  assert.equal(result.summary, 'NO CHANGE: likely false positive');
  assert.equal(result.tokens, 0);
  assert.equal(result.pr, 7);
  assert.equal(calls.pr, 0);
  assert.equal(calls.merge, 0);
});

test('failing tests close the issue without opening a PR', async () => {
  const rootDir = tempRoot();
  const { calls, deps } = fakeDeps({ tests: { passed: false, summary: '1 failing\n  1) broken' } });
  const result = await runIssue({ issue: baseIssue(), night: 'night-4', rootDir, deps });
  assert.equal(result.status, 'closed');
  assert.equal(result.reason, 'tests failed after the fix: 1 failing\n  1) broken');
  assert.equal(calls.pr, 0);
});

test('summary comes from final_text and tokens are recorded on failure', async () => {
  const rootDir = tempRoot();
  const { deps } = fakeDeps({ tirion: { ok: false, summary: 'from final', tokens: 17, usd: 0.2, sessionId: 'sess-3' } });
  const result = await runIssue({ issue: baseIssue(), night: 'night-5', rootDir, deps });
  assert.equal(result.status, 'skipped');
  assert.equal(result.summary, 'from final');
  assert.equal(result.reason, 'Tirion made no usable change: from final');
  assert.equal(result.tokens, 17);
  assert.equal(result.pr, 7);
});

test('npmCommand prefers bundled npm-cli.js when present', () => {
  const result = npmCommand();
  assert.equal(result.command.endsWith('node.exe') || result.command.endsWith('node'), true);
  assert.equal(result.args[1], 'test');
});

test('already merged issue is skipped without calling anything', async () => {
  const rootDir = tempRoot();
  const issue = baseIssue();
  fs.mkdirSync(path.join(rootDir, 'state', 'night-4'), { recursive: true });
  fs.writeFileSync(path.join(rootDir, 'state', 'night-4', 'ledger.json'), JSON.stringify([{ key: issue.key, status: 'merged' }]));
  const { calls, deps } = fakeDeps({ gate: { status: 'OK', conditions: [] } });
  const result = await runIssue({ issue, night: 'night-4', rootDir, deps });
  assert.equal(result.status, 'merged');
  assert.equal(calls.tirion, 0);
  assert.equal(calls.checkoutBase, 0);
  assert.equal(loadLedger(rootDir, 'night-4')[0].status, 'merged');
});
