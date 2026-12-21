# Night Shift Crew: build spec

This is the spec Tirion builds from. Plain Node.js 22.18+, ES modules (`.mjs`), no TypeScript, no build step.
Omega packages: import ONLY from `@future-agi/omega-core` (never `@omega/*`). Reference examples are in
`reference/` (they import `@omega/core`; rewrite those imports to `@future-agi/omega-core`).

## What it does

Overnight, a crew of agents works through SonarQube issues in a TARGET repo (a fork we are allowed to change):

1. **Planner** (Omega agent, LLM): reads open SonarQube issues for the target project and picks tonight's list
   (low-risk, small, clearly fixable first). Writes `state/<night>/plan.json` with a reason per issue.
2. **Fixer** (Tirion, headless, supervised by Omega as a CLI subagent): one issue at a time, on its own branch
   `nightshift/<rule>-<short-key>`, makes the smallest fix, runs the tests, commits.
3. **Verifier** (Omega workflow steps): pushes the branch, opens a DRAFT PR, waits for the SonarQube quality gate
   on that PR. Gate OK and tests pass: mark ready and squash-merge. Otherwise close the PR with a comment saying why.
   Nothing ever merges unless the SonarQube gate for that PR says OK.
4. **Reporter** (Omega agent, LLM): at the end of the shift writes the morning report from the ledger:
   what went wrong FIRST, then what merged, what needs a human, debt minutes burned, cost. Honest, short, a bit fun.

## Crash safety (the pull-the-plug test)

- Each issue is processed by an Omega workflow (`defineWorkflow` + `AgentWorkflowRunner`, like reference cookbook 39).
- Every `workflow.checkpointed` event is written to `state/<night>/issues/<issueKey>/checkpoint.json`
  (write `.tmp` then rename) BEFORE the next step runs.
- On start, the crew loads the night's ledger. Issues with status `merged`, `closed` or `skipped` are never
  touched again. An issue with a checkpoint is RESUMED with `runner.resume(...)`, not restarted.
- Every side-effecting step is idempotent: before creating a branch/PR/merge it checks whether it already exists
  (`git` / `gh`) and reuses it.
- Log line on resume: `RESUMED <issueKey> from checkpoint superstep <n>; skipping <k> finished issues`.

## Safety rails

- Never push to `main` or `master` of the target. Only `nightshift/*` branches. Draft PRs only until the gate passes.
- Kill switch: if a file named `STOP` exists in the project root, finish the current step, log, and exit cleanly.
- Caps: `MAX_ISSUES_PER_NIGHT` (default 12), `NIGHT_TOKEN_CAP` (default 1,000,000 tokens, summed from Tirion's
  `result-json` usage and Omega agent usage). Over cap: stop picking new issues, still write the report.
- Tirion runs with `--prompt-permission-mode fail-on-ask` so it can never block waiting for a human, and a timeout.
- Secrets only from `.env`; never logged. Log lines must not contain tokens.

## Configuration (`.env`, loaded by `src/config.mjs` with a tiny parser, no dependency)

```
OPENAI_API_KEY=            # used by Omega agents (model openai:gpt-5.4-mini) and by Tirion
OMEGA_MODEL=openai:gpt-5.4-mini
SONAR_TOKEN=
SONAR_ORG=itjayesh
SONAR_TARGET_PROJECT=      # SonarQube project key of the TARGET repo
TARGET_REPO=               # owner/name of the target fork on GitHub
TARGET_DIR=                # absolute path of the local clone of the target
MAX_ISSUES_PER_NIGHT=12
NIGHT_TOKEN_CAP=1000000
SHIFT_HOURS=8              # crew keeps its shift open this long, polling for new work, heartbeat every 10 min
GATE_TIMEOUT_MIN=20
TIRION_TIMEOUT_SEC=900
```

## Files

```
src/config.mjs      load .env + defaults, validate, export frozen config
src/log.mjs         runs/<night>.jsonl (one JSON event per line) + runs/<night>.log (human line:
                    "2026-12-22T23:14:05+05:30  fixer     opened branch nightshift/S1854-ab12")
src/ledger.mjs      state/<night>/ledger.json: per issue {key, rule, file, line, message, status, branch, pr,
                    gate, reason, tokens, startedAt, finishedAt}; atomic writes; statuses:
                    planned | fixing | verifying | merged | closed | skipped | failed
src/sonar.mjs       fetch with Bearer token against https://sonarcloud.io:
                    listIssues()  -> GET /api/issues/search?componentKeys=<proj>&issueStatuses=OPEN,CONFIRMED&ps=100
                    prGate(n)     -> GET /api/qualitygates/project_status?projectKey=<proj>&pullRequest=<n>
                    debtMinutes() -> GET /api/measures/component?component=<proj>&metricKeys=sqale_index
src/github.mjs      wraps `git` and `gh` with child_process.execFile (no shell): ensureBranch, commitAll,
                    pushBranch, findOrCreateDraftPr, markReady, squashMerge, closePr(comment), prChecks
src/tirion.mjs      runs Tirion through Omega's CommandSubagentRunner + createShellSubagentProfile
                    (see reference/52-supervise-cli-subagents__index.mjs). Writes the prompt to a file and calls
                    `tirion --cd <TARGET_DIR> --prompt @<file> --mode build --format result-json
                     --prompt-permission-mode fail-on-ask --timeout <TIRION_TIMEOUT_SEC>`.
                    The prompt states the absolute TARGET_DIR. Parses result-json: outcome, usage tokens, cost,
                    session_id. Returns {ok, summary, tokens, usd, sessionId}.
src/workflow.mjs    the per-issue Omega workflow: input -> prepare_branch -> tirion_fix -> run_tests -> open_pr
                    -> wait_gate -> decide (merge or close) -> output. Tools registered in a ToolRegistry.
                    Checkpoint persistence + resume as described above.
src/planner.mjs     Omega agent (runAgent) that returns JSON {picked:[{key, reason}], skipped:[{key, reason}]}.
src/reporter.mjs    Omega agent that writes reports/<night>.md from the ledger + log; also writes
                    reports/<night>.json (numbers) for the dashboard.
src/crew.mjs        entry point: preflight (gh auth status, sonar token valid, tirion --version), open night,
                    plan (skip if plan.json exists), process issues one by one, honour STOP and caps, heartbeat,
                    keep the shift open for SHIFT_HOURS polling for new issues every 15 min, then report.
test/*.test.mjs     node:test unit tests with fakes (no network): ledger idempotency, resume skips finished
                    issues, sonar response parsing, caps and STOP handling, report ordering (failures first).
```

`npm start` runs `node src/crew.mjs`. `npm test` runs `node --test`.
