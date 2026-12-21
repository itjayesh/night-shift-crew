You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives). Read SPEC.md and the existing src/ files first.

Part A. Bug fix in src/github.mjs: `gh` rejects `--repo` before the subcommand. ghArgs must put `--repo <repo>` AFTER the
subcommand words, e.g. ['pr','list','--repo',repo,'--head',...]. Fix every gh call.

Part B. Create src/tirion.mjs.
- Read reference/52-supervise-cli-subagents__index.mjs to see how Omega supervises a CLI coding agent. Use the same API from
  `@future-agi/omega-core`: createShellSubagentProfile, LocalSandbox, CommandSubagentRunner (types are in
  node_modules/@future-agi/omega-core/dist/subagents.d.ts and dist/sandbox.d.ts; read the relevant parts if unsure).
- export async function runTirionFix({ issue, targetDir, timeoutSec, promptDir, tirionBin = 'tirion', env = process.env, runner })
  1. Writes a prompt file to promptDir/<issue.key>.md that says: you are fixing exactly one SonarQube issue in the repo at
     <absolute targetDir>; rule <rule>, file <file>, line <line>, message <message>; make the smallest correct change,
     change nothing else, do not reformat, do not touch tests unless the fix needs it, run the project's tests
     (`npm test`) and make sure they pass, do NOT commit, do NOT push, reply with one line saying what you changed.
  2. Builds a shell subagent profile with command = tirionBin and args
     ['--cd', targetDir, '--prompt', '@' + promptFile, '--mode', 'build', '--format', 'result-json',
      '--prompt-permission-mode', 'fail-on-ask', '--timeout', String(timeoutSec)], timeoutMs = (timeoutSec + 60) * 1000.
     Pass through env vars OPENAI_API_KEY, TIRION_SETTINGS_PATH, PATH, and any TIRION_VORTEX_* that are set
     (LocalSandbox with inheritEnv false + the profile env, like the reference).
  3. Runs it with CommandSubagentRunner and parses the JSON that Tirion prints on stdout (the last line that parses as JSON
     with a `schema_version` field).
  4. Returns { ok, summary: final_text, tokens: input+output tokens from usage.session, usd: usage.session.estimated_usd_micros/1e6,
     sessionId, vortex: any Vortex/SonarQube check info you can find in the JSON (or null), exitStatus }.
  `runner` is injectable for tests (default: new CommandSubagentRunner()).

Part C. Create src/workflow.mjs: the per-issue Omega workflow.
- Read reference/39-crash-safe-workflow__index.mjs and copy its pattern: tool(), ToolRegistry, OmegaRuntime, ProviderRegistry,
  defineWorkflow with inputStep / toolStep / outputStep, AgentWorkflowRunner with an onEvent checkpoint saver, and
  runner.resume(workflow, { input }, { checkpoint }).
- Steps, in order, each a toolStep calling a tool of the same name with arguments templated from {{input.*}} and earlier
  node outputs:
  prepare_branch  -> github.checkoutBase(); github.ensureBranch(branch)
  tirion_fix      -> if the branch already has a commit ahead of base, skip Tirion (idempotent) and return {skipped:true};
                     else runTirionFix(...) then github.commitAll('fix(<rule>): <message> [nightshift]').
                     If Tirion changed nothing, return {changed:false}.
  open_pr         -> if nothing changed: return {pr:null}. Else github.pushBranch(branch) and findOrCreateDraftPr
                     (title 'Night Shift: fix <rule> in <file>', body explaining the issue, Tirion's summary, and
                     'Opened by Night Shift Crew. Merges only if the SonarQube quality gate passes.').
  wait_gate       -> poll sonar.prGate(pr) every 30s until status is OK or ERROR, or GATE_TIMEOUT_MIN passes
                     (then status TIMEOUT). Also read github.prChecks(pr). Return {status, conditions, checks}.
  decide          -> if gate OK: markReady + squashMerge, outcome 'merged'. Otherwise closePr with a comment that quotes the
                     failed gate conditions or the timeout, outcome 'closed'. If no PR: outcome 'skipped' with the reason.
- export function createIssueWorkflow(deps) where deps = { github, sonar, runTirionFix, config, log } so tests can pass fakes.
- export async function runIssue({ issue, night, rootDir, deps }):
  checkpoint file = state/<night>/issues/<safe issue key>/checkpoint.json (atomic .tmp+rename, plus checkpoints.jsonl history).
  If the checkpoint exists: log 'RESUMED <key> from checkpoint superstep <n>' and runner.resume(...); else run fresh.
  Update the ledger (upsertIssue) at start (status fixing), after open_pr (verifying, pr number) and at the end
  (merged / closed / skipped / failed, gate status, reason, tokens, usd). Catch errors: status failed with the message.
  Log each step through the log module with actor names planner / fixer / verifier / reporter / crew.
  Return the final ledger entry.
- The workflow has no LLM step, so the runtime's ProviderRegistry may be empty; if the API requires a provider, register the
  model from createProviderFromModel(config.omegaModel).

Smoke-import every new or changed file and fix errors. Reply with a short list of what you built and anything you were unsure about.
