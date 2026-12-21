You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives).

Code review: src/workflow.mjs does not work. It never calls defineWorkflow, never registers tools in a ToolRegistry, passes a
plain object of tools to runner.run, and tirion_fix calls github.commitAll('noop'), which would commit junk. Rewrite
src/workflow.mjs completely following this exact shape (it mirrors reference/39-crash-safe-workflow__index.mjs).
Omega workflow templates only carry simple values, so tools receive just `issueKey` and read everything else from a
closure (`issue`, deps) and from earlier node outputs passed as template values.

```js
// Per-issue Omega workflow: prepare branch -> Tirion fix -> open draft PR -> wait for SonarQube gate -> merge or close.
import fs from 'node:fs';
import path from 'node:path';
import { AgentWorkflowRunner, OmegaRuntime, ProviderRegistry, ToolRegistry, createProviderFromModel,
  defineWorkflow, inputStep, outputStep, tool, toolStep } from '@future-agi/omega-core';
import { upsertIssue, loadLedger } from './ledger.mjs';

export function branchFor(issue) { /* `nightshift/${rule with ':' replaced by '-'}-${last 8 chars of key}` */ }

export function createTools({ issue, github, sonar, runTirionFix, config, log, promptDir }) {
  const branch = branchFor(issue);
  return [
    tool({ name: 'prepare_branch', description: 'Create or reuse the fix branch from the base branch.',
      inputSchema: { issueKey: 'string' },
      execute: async () => { await github.checkoutBase(); await github.ensureBranch(branch); log('fixer', `on branch ${branch}`); return { branch }; } }),
    tool({ name: 'tirion_fix', description: 'Ask Tirion to fix the issue, then commit.',
      inputSchema: { issueKey: 'string' },
      execute: async () => {
        if (await github.hasCommitsAhead(branch)) { log('fixer', `fix already committed on ${branch}, not calling Tirion again`); return { changed: true, reused: true, summary: 'reused earlier commit', tokens: 0, usd: 0 }; }
        const r = await runTirionFix({ issue, targetDir: config.targetDir, timeoutSec: config.tirionTimeoutSec, promptDir });
        const changed = r.ok ? await github.commitAll(`fix(${issue.rule}): ${issue.message} [nightshift]`) : false;
        if (!changed) await github.discardChanges();
        log('fixer', changed ? `Tirion fixed ${issue.rule} in ${issue.file}: ${r.summary}` : `Tirion made no usable change for ${issue.key}`);
        return { changed, summary: r.summary, tokens: r.tokens, usd: r.usd, sessionId: r.sessionId };
      } }),
    tool({ name: 'open_pr', ... inputSchema: { issueKey: 'string', changed: 'boolean', summary: 'string' }, ... }),
    tool({ name: 'wait_gate', ... inputSchema: { issueKey: 'string', pr: 'number' }, ... }),
    tool({ name: 'decide', ... inputSchema: { issueKey: 'string', pr: 'number', gateStatus: 'string', gateDetail: 'string' }, ... }),
  ];
}

export function issueWorkflow() {
  return defineWorkflow({ id: 'night-shift-issue', name: 'Fix one SonarQube issue', steps: [
    inputStep(),
    toolStep('prepare_branch', 'prepare_branch', { arguments: { issueKey: '{{input.issueKey}}' } }),
    toolStep('tirion_fix', 'tirion_fix', { arguments: { issueKey: '{{input.issueKey}}' } }),
    toolStep('open_pr', 'open_pr', { arguments: { issueKey: '{{input.issueKey}}', changed: '{{nodes.tirion_fix.content.changed}}', summary: '{{nodes.tirion_fix.content.summary}}' } }),
    toolStep('wait_gate', 'wait_gate', { arguments: { issueKey: '{{input.issueKey}}', pr: '{{nodes.open_pr.content.pr}}' } }),
    toolStep('decide', 'decide', { arguments: { issueKey: '{{input.issueKey}}', pr: '{{nodes.open_pr.content.pr}}', gateStatus: '{{nodes.wait_gate.content.status}}', gateDetail: '{{nodes.wait_gate.content.detail}}' } }),
    outputStep('final', { inputFrom: 'nodes.decide.content' }),
  ] }).workflow;
}

export async function runIssue({ issue, night, rootDir, deps }) { ... }
```

Details to implement:
- Template values may arrive as strings: in tools, treat changed as `changed === true || changed === 'true'`, and pr as
  `Number(pr) || null`. Use 0 to mean "no PR" if a number is required.
- open_pr: no change -> { pr: 0 }. Else pushBranch + findOrCreateDraftPr(branch, title, body) -> { pr: number, url }.
  Title: `Night Shift: fix ${issue.rule} in ${issue.file}`. Body: what the issue was (rule, file:line, message), Tirion's summary,
  and the line 'Opened by Night Shift Crew. This merges only if the SonarQube quality gate on this PR passes.'
- wait_gate: pr 0 -> { status: 'SKIPPED', detail: 'no change to check' }. Else poll sonar.prGate(pr) every
  config.gatePollSec (default 30) seconds until OK or ERROR or config.gateTimeoutMin minutes -> 'TIMEOUT'. detail = short text
  listing failed conditions as `metricKey actual vs threshold`, or 'all conditions passed'.
- decide: SKIPPED -> { outcome: 'skipped', reason }. OK -> markReady, squashMerge -> { outcome: 'merged', reason: 'quality gate passed' }.
  ERROR/TIMEOUT -> closePr(pr, comment explaining the gate result) -> { outcome: 'closed', reason }.
  github.markReady/squashMerge/closePr are already idempotent.
- runIssue:
  - if the ledger already has this issue as merged/closed/skipped, log 'skipping <key>, already <status>' and return it.
  - tools registry: `const tools = new ToolRegistry(); for (const t of createTools(...)) tools.register(t);`
  - providers: `new ProviderRegistry().register(createProviderFromModel(config.omegaModel))`
  - `const runner = new AgentWorkflowRunner({ runtime: new OmegaRuntime({ tools, providers }), agents: [], onEvent: checkpointSaver })`
  - checkpoint file state/<night>/issues/<safe key>/checkpoint.json, atomic, plus checkpoints.jsonl, exactly like the reference.
  - if a checkpoint exists: log('crew', `RESUMED ${issue.key} from checkpoint superstep ${n}`) and
    `runner.resume(issueWorkflow(), { input: checkpoint.state.input }, { checkpoint })`; else
    `runner.run(issueWorkflow(), { input: { issueKey: issue.key } })`.
  - ledger updates via upsertIssue: start {status:'fixing', branch, startedAt}; end {status: outcome, reason, pr, finishedAt,
    tokens, usd} (read tokens/usd/pr from result.steps where nodeId is tirion_fix / open_pr if available).
  - on exception: status 'failed', reason = error.message, and log it. Never throw out of runIssue.
  - `log` in deps is a function (actor, message) — not an object.
- Add to src/github.mjs: hasCommitsAhead(branch) (`git rev-list --count origin/<base>..<branch>` > 0, false if the branch
  does not exist) and discardChanges() (`git checkout -- .` then `git clean -fd`, only inside cwd).
- Fix src/tirion.mjs: ok must be `json?.outcome?.status === 'completed'`; exitStatus = json?.exit_code ?? result.exitCode.

Then write test/workflow.test.mjs with node:test using fake github/sonar/runTirionFix (no network, no real git) that checks:
1. a fresh issue whose fake gate returns OK ends 'merged' and calls Tirion once;
2. gate ERROR ends 'closed' with a reason;
3. no change from Tirion ends 'skipped' and opens no PR;
4. an issue already 'merged' in the ledger is skipped without calling anything.
Use a temp dir (fs.mkdtempSync in os.tmpdir()) as rootDir. Set gatePollSec to 0 in the test config.
Run `npm test` and fix until it passes. Reply with a short summary.
