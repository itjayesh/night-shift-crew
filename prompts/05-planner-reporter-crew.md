You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives). Read SPEC.md and the existing src/ and test/ files first.

Small cleanups first:
- Delete the stray file test-import.mjs.
- In src/workflow.mjs the Tirion prompt files go to `<rootDir>/prompts`, which is where our build prompts live. Change it to
  `<rootDir>/state/<night>/prompts`.
- src/config.mjs: add BASE_BRANCH (default 'main'), GATE_POLL_SEC (default 30), DRY_RUN (default false; 'true' means: plan and
  report only, never call Tirion, never push, never open PRs). Export them as baseBranch, gatePollSec, dryRun. Make SONAR_TOKEN,
  SONAR_TARGET_PROJECT, TARGET_REPO and TARGET_DIR required unless dryRun.

Then build these three files.

1. src/planner.mjs — the Planner agent.
   - Uses Omega `runAgent` from '@future-agi/omega-core' with `createProviderFromModel(config.omegaModel)` (look at
     reference/46-planner-solver-verifier-team__index.mjs for how an agent is defined and run; read
     node_modules/@future-agi/omega-core/dist/run-agent.d.ts or search dist/*.d.ts for `runAgent` if you need the exact options).
   - export async function planNight({ issues, maxIssues, runAgentFn }) -> { picked: [{key, reason}], skipped: [{key, reason}] }.
   - Instructions to the agent: you are the planner of an overnight crew; pick at most N issues that are small, low-risk and
     clearly fixable by changing a few lines in one file; prefer bugs and code smells with a specific line; avoid issues that need
     design decisions, test rewrites or touching many files; give a one-sentence reason for each pick and each skip. Answer only
     with JSON {"picked":[...],"skipped":[...]}.
   - Send the agent a compact list (key, rule, type, severity, file, line, message). Parse the JSON robustly (strip code fences).
     If parsing fails or the agent errors, fall back to a deterministic pick: sort by severity (BLOCKER, CRITICAL, MAJOR, MINOR,
     INFO), then by file, take the first N, reason 'fallback: planner answer could not be read'.
   - Return also the token usage if runAgent's result has it.

2. src/reporter.mjs — the Reporter agent and the morning report.
   - export function buildReportData({ ledger, night, startedAt, finishedAt, debtBefore, debtAfter, tokens, usd, resumes })
     -> numbers for reports/<night>.json: merged, closed, skipped, failed, crashesSurvived (= resumes), debtMinutesBurned,
     tokens, usd, shift start/end, and the issue lists.
   - export async function writeMorningReport({ data, runAgentFn, rootDir }) writes reports/<night>.md and reports/<night>.json.
     The agent writes the prose from the data. Required order and headings:
       '# Good morning. Here is what the night shift did.' then one summary sentence with the real numbers;
       '## What went wrong' FIRST (closed, failed, skipped, with the honest reason for each; if nothing went wrong, say so plainly);
       '## Merged, and safe to keep' (rule, file, one plain-English line, PR link);
       '## Needs a human' (anything the crew chose not to touch, with why);
       '## The night in numbers' (debt minutes burned, crashes survived, tokens, cost);
       one short light-hearted closing line.
     It must never invent PRs, numbers or fixes that are not in the data. If the agent fails, write the same sections from a
     plain template so a report always exists.

3. src/crew.mjs — the entry point (`npm start`).
   - Preflight: config loads; `gh auth status` works; `tirion --version` works (skip in dryRun); sonar.listIssues() works.
     Log each check. Exit with a clear message if one fails.
   - Night: night id from log.mjs. Write state/<night>/shift.json {startedAt} if missing (so a restart keeps the original start).
   - If a file named STOP exists in the project root at any check point: log 'STOP file found, ending shift', write the report,
     exit 0.
   - Plan: if state/<night>/plan.json exists, reuse it (log 'plan already made, reusing it'); else fetch issues, record
     debtBefore, run planNight, save plan.json, add picked issues to the ledger as 'planned'.
   - Work: for each picked issue in order call runIssue (from workflow.mjs) with real deps (createGitHub with repo TARGET_REPO,
     cwd TARGET_DIR, baseBranch; createSonar; runTirionFix; config; log). Before each issue check STOP and the token cap
     (sum of ledger tokens + planner tokens >= NIGHT_TOKEN_CAP -> log 'token cap reached, no new issues tonight' and stop
     picking). Count a resume each time runIssue logs RESUMED (or check for an existing checkpoint before calling it) and store
     the count in state/<night>/shift.json.
   - Shift: after the planned list is done, while less than SHIFT_HOURS since startedAt: every 10 minutes log a heartbeat line
     'on shift, <done>/<planned> issues done, <h>h<m>m elapsed'; every 30 minutes re-check SonarQube for new issues created on
     the base branch since the plan and plan up to the remaining budget (append to plan.json). Sleep in small steps so STOP is
     noticed within 30 seconds.
   - End: debtAfter, buildReportData, writeMorningReport, log 'shift over, report at reports/<night>.md', exit 0.
   - Process signals: on SIGINT/SIGTERM log 'stopped by signal' and exit; the checkpoints make the next start resume.
   - Every log call uses writeLog(rootDir, { night, actor, message, ...extra }).

Tests (node:test, no network): test/planner.test.mjs (fallback when the agent returns junk; respects maxIssues),
test/reporter.test.mjs (report puts 'What went wrong' before 'Merged'; template fallback works; numbers match ledger).
Pass fake runAgentFn functions.

Run `npm test` until it passes, and run `node -e "import('./src/crew.mjs')"` is NOT allowed (it would start a shift); instead
smoke-import planner.mjs and reporter.mjs only. Reply with a short summary.
