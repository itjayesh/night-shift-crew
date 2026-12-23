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
  const calls = { tirion: 0, push: 0, pr: 0, merge: 0, close: 0, ready: 0, checkoutBase: 0, ensureBranch: 0, commitAll: 0, discard: 0, tests: 0, scan: 0, logs: [] };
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
    async closePr(pr, reason) { calls.close += 1; calls.closeArgs = { pr, reason }; },
  };
  const sonar = { async prGate() { return overrides.gate; } };
  const runSonarScan = async () => { calls.scan += 1; return overrides.scan ?? { status: 'OK', url: 'https://example.test/pr/7', summary: 'gate passed' }; };
  const runTests = async () => { calls.tests += 1; return overrides.tests ?? { passed: true, summary: 'N passing' }; };
  const runTirionFix = async () => { calls.tirion += 1; return overrides.tirion ?? { ok: true, summary: 'done', tokens: 3, usd: 0.01, sessionId: 'sess-1' }; };
  const log = (actor, message) => { calls.logs.push({ actor, message }); };
  const config = { targetDir: '.', tirionTimeoutSec: 1, omegaModel: { id: 'test-model' }, gatePollSec: 0, gateTimeoutMin: 1, ...overrides.config };
  return { calls, deps: { github, sonar, runTirionFix, runTests, runSonarScan, config, log } };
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
  assert.equal(calls.pr, 0);
  assert.equal(calls.merge, 0);
});

test('scan PASSED merges, GATE_FAILED closes with quality gate reason, and SCAN_FAILED closes with scan detail', async () => {
  const rootDir = tempRoot();
  const passed = fakeDeps({ scan: { status: 'OK', url: 'https://example.test/pr/7', summary: 'scan ok' }, gate: { status: 'OK', conditions: [], url: 'https://example.test/pr/7' } });
  const passedResult = await runIssue({ issue: baseIssue(), night: 'night-4', rootDir, deps: passed.deps });
  assert.equal(passedResult.status, 'merged');
  assert.equal(passed.calls.scan, 1);
  assert.equal(passed.calls.ready, 1);
  assert.equal(passed.calls.logs.some((entry) => entry.actor === 'verifier' && /SonarQube quality gate PASSED for PR #7: https:\/\/example\.test\/pr\/7/.test(entry.message)), true);
  assert.equal(passed.calls.merge, 1);
  assert.equal(passed.calls.logs.every((entry) => !String(entry.message).includes('SONAR_TOKEN')), true);

  const failedRoot = tempRoot();
  const failed = fakeDeps({ scan: { status: 'GATE_FAILED', url: 'https://example.test/pr/7', summary: 'QUALITY GATE STATUS: FAILED' }, gate: { status: 'ERROR', conditions: [{ metricKey: 'new_security_rating', actual: '4', threshold: '1' }, { metricKey: 'new_maintainability_rating', actual: '2', threshold: '1' }], url: 'https://example.test/pr/7' } });
  const failedResult = await runIssue({ issue: baseIssue(), night: 'night-5', rootDir: failedRoot, deps: failed.deps });
  assert.equal(failedResult.status, 'closed');
  assert.match(failedResult.reason, /^SonarQube quality gate failed/);
  assert.match(failedResult.reason, /new_security_rating/);
  assert.match(failedResult.reason, /new_maintainability_rating/);
  assert.equal(failed.calls.merge, 0);
  assert.equal(failed.calls.ready, 0);
  assert.equal(failed.calls.close, 1);
  assert.match(failed.calls.closeArgs.reason, /^Closing because SonarQube quality gate failed/);

  const detailRoot = tempRoot();
  const detail = fakeDeps({ scan: { status: 'ERROR', url: 'https://example.test/pr/7', summary: 'scan errored' }, gate: { status: 'ERROR', conditions: [{ metricKey: 'coverage', actual: '40', threshold: '80' }], url: 'https://example.test/pr/7' } });
  const detailResult = await runIssue({ issue: baseIssue(), night: 'night-6', rootDir: detailRoot, deps: detail.deps });
  assert.equal(detailResult.status, 'closed');
  assert.match(detailResult.reason, /SonarQube scan did not complete:/);

  const rootDir2 = tempRoot();
  const { calls, deps } = fakeDeps({ tests: { passed: false, summary: '1 failing\n  1) broken' } });
  const result = await runIssue({ issue: baseIssue(), night: 'night-7', rootDir: rootDir2, deps });
  assert.equal(result.status, 'closed');
  assert.equal(result.reason, 'tests failed after the fix: 1 failing\n  1) broken');
  assert.equal(calls.pr, 0);
});

test('summary comes from final_text and tokens are recorded on failure', async () => {
  const rootDir = tempRoot();
  const { deps } = fakeDeps({ tirion: { ok: false, summary: 'from final', tokens: 17, usd: 0.2, sessionId: 'sess-3' } });
  const result = await runIssue({ issue: baseIssue(), night: 'night-8', rootDir, deps });
  assert.equal(result.status, 'skipped');
  assert.equal(result.summary, 'from final');
  assert.equal(result.reason, 'Tirion made no usable change: from final');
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
