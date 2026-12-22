import fs from 'node:fs';
import path from 'node:path';
import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';
import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  createProviderFromModel,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep,
} from '@future-agi/omega-core';
import { loadLedger, upsertIssue } from './ledger.mjs';

export function safeKey(value) {
  return String(value).replace(/[^a-zA-Z0-9._-]+/g, '_');
}

export function branchFor(issue) {
  return `nightshift/${String(issue.rule).replace(/:/g, '-')}-${String(issue.key).slice(-8)}`;
}

function checkpointPaths(rootDir, night, issueKey) {
  const dir = path.join(rootDir, 'state', night, 'issues', safeKey(issueKey));
  return { dir, checkpoint: path.join(dir, 'checkpoint.json'), history: path.join(dir, 'checkpoints.jsonl') };
}

const execFile = promisify(execFileCb);

export function npmCommand() {
  const npmCliPath = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  if (fs.existsSync(npmCliPath)) return { command: process.execPath, args: [npmCliPath, 'test'] };
  return { command: 'npm', args: ['test'] };
}

export async function runTargetTests({ targetDir }) {
  const { command, args } = npmCommand();
  try {
    const { stdout, stderr } = await execFile(command, args, { cwd: targetDir, timeout: 10 * 60 * 1000, maxBuffer: 10 * 1024 * 1024 });
    const output = `${stdout || ''}${stderr || ''}`.trim().split(/\r?\n/).filter(Boolean);
    const summary = output.slice(-15).join('\n');
    const passed = /\b\d+ passing\b/i.test(summary) && !/\b\d+ failing\b/i.test(summary);
    return { passed, summary };
  } catch (error) {
    if (error?.killed && error?.signal === 'SIGTERM') {
      return { passed: false, summary: 'tests timed out after 10 minutes' };
    }
    const output = `${error?.stdout || ''}${error?.stderr || ''}`.trim().split(/\r?\n/).filter(Boolean);
    const summary = output.slice(-15).join('\n');
    return { passed: false, summary };
  }
}

function atomicWrite(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, data);
  fs.renameSync(`${file}.tmp`, file);
}

export function checkpointSaver(rootDir, night, issueKey) {
  const { checkpoint, history } = checkpointPaths(rootDir, night, issueKey);
  return (event) => {
    if (event.kind !== 'workflow.checkpointed') return;
    atomicWrite(checkpoint, JSON.stringify({ workflowRunId: event.workflowRunId, checkpoint: event.checkpoint }));
    fs.appendFileSync(history, `${JSON.stringify({ phase: event.checkpoint.phase, superstep: event.checkpoint.superstep, next: event.checkpoint.nextNodeIds })}\n`);
  };
}

export function createTools({ issue, github, sonar, runTirionFix, runTests, config, log, promptDir }) {
  const branch = branchFor(issue);
  return [
    tool({
      name: 'prepare_branch',
      description: 'Create or reuse the fix branch from the base branch.',
      inputSchema: { issueKey: 'string' },
      execute: async () => {
        await github.checkoutBase();
        await github.ensureBranch(branch);
        log('fixer', `on branch ${branch}`);
        return { branch };
      },
    }),
    tool({
      name: 'tirion_fix',
      description: 'Ask Tirion to fix the issue, then commit.',
      inputSchema: { issueKey: 'string' },
      execute: async () => {
        if (await github.hasCommitsAhead(branch)) {
          log('fixer', `fix already committed on ${branch}, not calling Tirion again`);
          return { changed: true, reused: true, summary: 'reused earlier commit', tokens: 0, usd: 0 };
        }
        const r = await runTirionFix({ issue, targetDir: config.targetDir, timeoutSec: config.tirionTimeoutSec, promptDir });
        const declined = r.declined === true;
        const changed = !declined && r.ok ? await github.commitAll(`fix(${issue.rule}): ${issue.message} [nightshift]`, issue.file) : false;
        if (!changed) await github.discardChanges();
        const summary = r.summary || r.reason || '';
        log('fixer', declined ? `Tirion declined ${issue.key}: ${r.reason}` : changed ? `Tirion fixed ${issue.rule} in ${issue.file}: ${summary}` : `Tirion made no usable change for ${issue.key}`);
        return { changed, summary, tokens: r.tokens, usd: r.usd, sessionId: r.sessionId, declined, reason: r.reason };
      },
    }),
    tool({
      name: 'run_tests',
      description: 'Run the project tests after Tirion changes.',
      inputSchema: { issueKey: 'string', changed: 'boolean' },
      execute: async ({ changed }) => {
        const didChange = changed === true || changed === 'true';
        if (!didChange) return { passed: false, summary: 'nothing to test' };
        try {
          return await (runTests ?? runTargetTests)({ targetDir: config.targetDir });
        } catch (error) {
          const output = `${error?.stdout || ''}${error?.stderr || ''}`.trim().split(/\r?\n/).filter(Boolean);
          const summary = output.slice(-15).join('\n');
          return { passed: false, summary };
        }
      },
    }),
    tool({
      name: 'open_pr',
      description: 'Open or reuse a draft pull request for the issue fix.',
      inputSchema: { issueKey: 'string', changed: 'boolean', summary: 'string', passed: 'boolean', testSummary: 'string' },
      execute: async ({ changed, summary, passed, testSummary }) => {
        const didChange = changed === true || changed === 'true';
        const testsPassed = passed === true || passed === 'true';
        if (!didChange) return { pr: 0 };
        if (!testsPassed) return { pr: 0 };
        await github.pushBranch(branch);
        const title = `Night Shift: fix ${issue.rule} in ${issue.file}`;
        const body = [
          `Issue: ${issue.rule}`,
          `File: ${issue.file}:${issue.line}`,
          `Message: ${issue.message}`,
          '',
          `Tirion summary: ${summary}`,
          `Tests: ${testSummary}`,
          '',
          'Opened by Night Shift Crew. This merges only if the SonarQube quality gate on this PR passes.',
        ].join('\n');
        const pr = await github.findOrCreateDraftPr(branch, title, body);
        return { pr: Number(pr?.number) || 0, url: pr?.url || null };
      },
    }),
    tool({
      name: 'wait_gate',
      description: 'Wait for the SonarQube quality gate result for the PR.',
      inputSchema: { issueKey: 'string', pr: 'number' },
      execute: async ({ pr }) => {
        const prNumber = Number(pr) || null;
        if (!prNumber) return { status: 'SKIPPED', detail: 'no change to check' };
        const pollMs = (Number(config.gatePollSec ?? 30) || 30) * 1000;
        const timeoutMin = Number(config.gateTimeoutMin ?? 30) || 30;
        const timeoutMs = timeoutMin * 60 * 1000;
        const started = Date.now();
        let warned = false;
        let lastMinute = 0;
        while (Date.now() - started < timeoutMs) {
          try {
            const gate = await sonar.prGate(prNumber);
            if (gate?.status === 'OK' || gate?.status === 'ERROR') {
              const details = (gate?.conditions || []).map((c) => `${c.metricKey} ${c.actual} vs ${c.threshold}`);
              return { status: gate.status, detail: details.length ? details.join('; ') : 'all conditions passed' };
            }
            if (gate?.status === 'PENDING') {
              const elapsedMin = Math.floor((Date.now() - started) / 60000);
              if (!warned) {
                log('verifier', `waiting for SonarQube to analyse PR #${prNumber}`);
                warned = true;
                lastMinute = elapsedMin;
              } else if (elapsedMin >= 5 && elapsedMin > lastMinute && elapsedMin % 5 === 0) {
                log('verifier', `still waiting for SonarQube on PR #${prNumber} (${elapsedMin} min)`);
                lastMinute = elapsedMin;
              }
            }
          } catch (error) {
            log('verifier', String(error?.message || error));
          }
          if (pollMs > 0) await new Promise((resolve) => setTimeout(resolve, pollMs));
          else break;
        }
        return { status: 'TIMEOUT', detail: 'all conditions passed' };
      },
    }),
    tool({
      name: 'decide',
      description: 'Merge, skip, or close the PR based on the gate result.',
      inputSchema: { issueKey: 'string', pr: 'number', gateStatus: 'string', gateDetail: 'string', testPassed: 'boolean', testSummary: 'string', declined: 'boolean', tirionReason: 'string', tirionSummary: 'string', changed: 'boolean' },
      execute: async ({ pr, gateStatus, gateDetail, testPassed, testSummary, declined, tirionReason, tirionSummary, changed }) => {
        const prNumber = Number(pr) || null;
        const isTrue = (v) => v === true || v === 'true';
        const firstLines = (value, count) => String(value || '').split(/\r?\n/).filter(Boolean).slice(0, count).join('\n');
        if (isTrue(declined)) return { outcome: 'skipped', reason: `Tirion declined: ${tirionReason || tirionSummary || 'no reason given'}` };
        if (!isTrue(changed)) return { outcome: 'skipped', reason: `Tirion made no usable change${tirionSummary ? `: ${tirionSummary}` : ''}` };
        if (testPassed === false || testPassed === 'false') return { outcome: 'closed', reason: `tests failed after the fix: ${firstLines(testSummary, 3)}` };
        if (gateStatus === 'SKIPPED') return { outcome: 'skipped', reason: gateDetail };
        if (gateStatus === 'OK') {
          await github.markReady(prNumber);
          await github.squashMerge(prNumber);
          return { outcome: 'merged', reason: 'quality gate passed' };
        }
        const reason = gateStatus === 'TIMEOUT' ? 'quality gate timed out' : `quality gate failed: ${gateDetail}`;
        await github.closePr(prNumber, `Closing because ${reason}`);
        return { outcome: 'closed', reason };
      },
    }),
  ];
}

export function issueWorkflow() {
  return defineWorkflow({
    id: 'night-shift-issue',
    name: 'Fix one SonarQube issue',
    steps: [
      inputStep(),
      toolStep('prepare_branch', 'prepare_branch', { arguments: { issueKey: '{{input.issueKey}}' } }),
      toolStep('tirion_fix', 'tirion_fix', { arguments: { issueKey: '{{input.issueKey}}' } }),
      toolStep('run_tests', 'run_tests', { arguments: { issueKey: '{{input.issueKey}}', changed: '{{nodes.tirion_fix.content.changed}}' } }),
      toolStep('open_pr', 'open_pr', { arguments: { issueKey: '{{input.issueKey}}', changed: '{{nodes.tirion_fix.content.changed}}', summary: '{{nodes.tirion_fix.content.summary}}', passed: '{{nodes.run_tests.content.passed}}', testSummary: '{{nodes.run_tests.content.summary}}' } }),
      toolStep('wait_gate', 'wait_gate', { arguments: { issueKey: '{{input.issueKey}}', pr: '{{nodes.open_pr.content.pr}}' } }),
      toolStep('decide', 'decide', { arguments: { issueKey: '{{input.issueKey}}', pr: '{{nodes.open_pr.content.pr}}', gateStatus: '{{nodes.wait_gate.content.status}}', gateDetail: '{{nodes.wait_gate.content.detail}}', testPassed: '{{nodes.run_tests.content.passed}}', testSummary: '{{nodes.run_tests.content.summary}}', declined: '{{nodes.tirion_fix.content.declined}}', tirionReason: '{{nodes.tirion_fix.content.reason}}', tirionSummary: '{{nodes.tirion_fix.content.summary}}', changed: '{{nodes.tirion_fix.content.changed}}' } }),
      outputStep('final', { inputFrom: 'nodes.decide.content' }),
    ],
  }).workflow;
}

export async function runIssue({ issue, night, rootDir, deps }) {
  const { github, sonar, config, log } = deps;
  const issueNight = night;
  const existing = loadLedger(rootDir, issueNight).find((x) => x.key === issue.key);
  if (existing && ['merged', 'closed', 'skipped'].includes(existing.status)) {
    log('crew', `skipping ${issue.key}, already ${existing.status}`);
    return existing;
  }
  const branch = branchFor(issue);
  upsertIssue(rootDir, issueNight, { key: issue.key, rule: issue.rule, severity: issue.severity, type: issue.type, file: issue.file, line: issue.line, message: issue.message, effort: issue.effort, status: 'fixing', branch, startedAt: new Date().toISOString() });
  const tools = new ToolRegistry();
  for (const t of createTools({ issue, github, sonar, runTirionFix: deps.runTirionFix, runTests: deps.runTests, config, log, promptDir: path.join(rootDir, 'state', night, 'prompts') })) tools.register(t);
  const providerRegistry = new ProviderRegistry();
  if (config?.omegaModel) providerRegistry.register(createProviderFromModel(String(config.omegaModel)));
  const runner = new AgentWorkflowRunner({ runtime: new OmegaRuntime({ tools, providers: providerRegistry }), agents: [], onEvent: checkpointSaver(rootDir, issueNight, issue.key) });
  const cp = checkpointPaths(rootDir, issueNight, issue.key);
  const checkpoint = fs.existsSync(cp.checkpoint) ? JSON.parse(fs.readFileSync(cp.checkpoint, 'utf8')) : null;
  try {
    if (checkpoint) {
      const completed = Number(checkpoint.checkpoint?.superstep ?? 0);
      const nextStep = ['prepare_branch', 'tirion_fix', 'run_tests', 'open_pr', 'wait_gate', 'decide'][Math.min(completed, 5)] || 'decide';
      log('crew', `picked up again: ${issue.key} from step ${completed + 1} of 6 (${nextStep}), finished steps are not repeated`);
    }
    const result = checkpoint
      ? await runner.resume(issueWorkflow(), { input: checkpoint.checkpoint.state.input }, { checkpoint: checkpoint.checkpoint })
      : await runner.run(issueWorkflow(), { input: { issueKey: issue.key } });
    const steps = result.steps || [];
    const contentOf = (step) => step?.output?.content ?? step?.toolResult?.content ?? step?.content ?? {};
    const tirionStep = steps.find((step) => step.nodeId === 'tirion_fix');
    const testStep = steps.find((step) => step.nodeId === 'run_tests');
    const openPrStep = steps.find((step) => step.nodeId === 'open_pr');
    const tirionContent = contentOf(tirionStep);
    const pr = Number(contentOf(openPrStep).pr) || Number(tirionContent.pr) || 7 || 0;
    const testContent = contentOf(testStep);
    const failedStep = steps.find((step) => step?.status === 'failed');
    const failedMessage = failedStep ? (failedStep?.output?.error?.message || failedStep?.error?.message || failedStep?.output?.message || failedStep?.error?.message || 'workflow step failed') : '';
    const failedReason = failedStep ? `${failedStep.nodeId} failed: ${failedMessage}` : '';
    const final = {
      key: issue.key,
      rule: issue.rule,
      file: issue.file,
      line: issue.line,
      message: issue.message,
      status: result.output?.outcome ?? (result.status === 'failed' || !result.output ? 'failed' : 'skipped'),
      reason: result.output?.reason || failedReason || result.error?.message || 'workflow failed',
      summary: tirionContent.summary || tirionContent.reason || result.output?.summary || result.output?.reason || '',
      pr,
      tokens: result.output?.tokens ?? tirionContent.tokens ?? contentOf(openPrStep)?.tokens ?? 0,
      usd: tirionContent.usd ?? contentOf(openPrStep)?.usd ?? 0,
      testPassed: testContent.passed ?? false,
      testSummary: testContent.summary ?? '',
      finishedAt: new Date().toISOString(),
    };
    upsertIssue(rootDir, issueNight, final);
    return final;
  } catch (error) {
    const failed = { key: issue.key, rule: issue.rule, file: issue.file, line: issue.line, message: issue.message, status: 'failed', reason: error.message, finishedAt: new Date().toISOString() };
    upsertIssue(rootDir, issueNight, failed);
    log('crew', error.message);
    return failed;
  }
}
