# Night Shift Crew

A crew of AI agents that pays down tech debt overnight, and nothing merges unless SonarQube says it is safe.

Target fork: https://github.com/itjayesh/jsonschema

SonarQube Cloud project for the target fork: https://sonarcloud.io/project/overview?id=itjayesh_jsonschema

SonarQube Cloud project for this repo: https://sonarcloud.io/project/overview?id=itjayesh_night-shift-crew

**Demo video (2 min):** https://youtu.be/eiLjxLKceYI

## At a glance

| | |
| --- | --- |
| **Result** | 12 PRs merged on the target fork, each only after all 2,764 tests and a passing SonarQube quality gate |
| **Stopped, not merged** | 4 unsafe changes: PR #12 and PR #14 closed because the quality gate failed, 2 fixes dropped because the tests caught a behaviour change |
| **Pull-the-plug test** | Killed twice mid SonarQube scan; both resumed from step 5 of 7 without calling Tirion again (`runs/run1-2026-12-23-0213/2026-12-23.log`, lines 65 to 70) |
| **6-hour unattended run** | `runs/2026-12-23.log`, 17:35 to about 23:41 IST on 2026-12-23 |
| **Morning report** | `reports/run1-2026-12-23.md` ("What went wrong" comes first), plus `reports/2026-12-23.md` after tonight's run |
| **Built with Tirion** | Every source file, test and the dashboard, from the prompts in `prompts/`, session results in `runs/build/` |
| **Quality gate on this repo** | Passing on `main` |

## What happens at night

```mermaid
flowchart LR
  Planner --> prepare_branch
  prepare_branch --> tirion_fix
  tirion_fix --> run_tests
  run_tests --> open_pr
  open_pr --> sonar_scan
  sonar_scan --> wait_gate
  wait_gate --> decide
  decide -->|merge| Merge
  decide -->|close| Close
  decide -->|skip| Skip
  Reporter
  Planner --> Reporter
  decide --> Reporter
```

Planner (Omega agent): reads the open SonarQube issues for the target fork and picks a short list of low-risk fixes for the night.

Fixer (Tirion headless, supervised by Omega as a CLI subagent, edits only): takes one issue, makes the smallest safe change, and does not run shell commands or commit.

Verifier (runs the 2,764 target tests, opens a draft PR, runs the SonarQube scanner on the PR, merges only when the quality gate passes): checks the change, opens the PR, scans it, waits for the gate, and only then allows merge.

Reporter (Omega agent, morning report with what went wrong first): writes the morning report from the real ledger and log, starting with the first problem the crew hit.

## Proof it works

| Evidence | What it shows |
| --- | --- |
| https://github.com/itjayesh/jsonschema/pull/2 | Merged PR from the target fork. |
| https://sonarcloud.io/dashboard?id=itjayesh_jsonschema&pullRequest=2 | Quality gate passed for PR #2. |
| PR #1 gate passed | The run logs in `runs/run1-2026-12-23-0213/2026-12-23.log` show `SonarQube quality gate PASSED for PR #1`. |
| trial 1 | The first trial only reached branch setup; the log shows the run stopped before any fix was completed. |
| trial 2 | Planner output was still broken (`undefined` fields), and Tirion made no usable change. |
| trial 3 | The planner picked a single source-file fix, but Tirion again made no usable change. |
| trial 4 | The planner picked two mechanical fixes, but Tirion made no usable change for both issues. |
| trial 5 | A real fix landed in `lib/helpers.js`, but the run ended before the PR gate step completed. |
| trial 6 | The crew fixed `examples/coercion.js`, ran the SonarQube scan, and PR #2 passed the gate. |
| `runs/2026-12-23.log` (official unattended run) | Started 2026-12-23 17:35 IST and runs unattended for 6 hours (shift end about 23:41 IST). Planner picked 5 issues: PR #11 and PR #13 merged, PR #12 and PR #14 closed because the SonarQube quality gate failed, and one fix was dropped before any PR because the tests caught a behaviour change (`isNaN` to `Number.isNaN`). Heartbeat every 10 minutes, new plan wave every 30 minutes. |
| `runs/run1-2026-12-23-0213/2026-12-23.log` (first overnight run) | 9 PRs merged (#1, #3 to #10) after all 2,764 tests and a passing quality gate, 1 closed, 1 declined. It ended at 04:23 IST when the laptop battery died; since then the launcher keeps Windows awake and restarts the crew after a crash. |
| Pull-the-plug test | In run 1 the crew was killed twice in the middle of a SonarQube scan. On restart, log line 65 reads `picked up again: AaKaz5ALPz3OZibHOmd9 from step 5 of 7 (sonar_scan), finished steps are not repeated` and line 68 the same for `AaKaz5B8Pz3OZibHOmeJ`; Tirion was not called again and PR #3 and PR #7 then passed their gates (lines 67 and 70). |
| `reports/run1-2026-12-23.md` | Morning report for run 1, with "What went wrong" first: debt 146 to 134 minutes, 2 crashes survived, 293,298 tokens, about $0.05. |

## How each tool is used

| Feature | Where | Proof |
| --- | --- | --- |
| Tirion headless fixer | `src/tirion.mjs` | `runTirionFix` writes a prompt file, runs Tirion through Omega subagent supervision, and returns JSON usage data. |
| Tirion as the build tool for this whole repo | `prompts/01-foundation.md`, `prompts/03-fixer-and-workflow.md`, `prompts/05-planner-reporter-crew.md`, `prompts/10-verify-step.md`, `prompts/13-windows-spawn.md`, `prompts/22-gate-wait.md`, `prompts/23-sonar-scan-step.md`, `prompts/28-resume-interrupted.md`, `prompts/29-resume-order-and-wording.md`; `runs/*.log` | The prompts and run logs show Tirion building and fixing the repo in repeated trial runs. |
| Omega durable checkpointed workflow | `src/workflow.mjs` | `checkpointSaver`, `runner.resume(...)`, and `state/<night>/issues/<key>/checkpoint.json`. |
| Omega CLI-subagent supervision of Tirion | `src/tirion.mjs` | `CommandSubagentRunner`, `LocalSandbox`, and `createShellSubagentProfile`. |
| Omega agents `runAgent` | `src/planner.mjs`, `src/reporter.mjs` | Planner and reporter are both Omega agents driven by `runAgent`. |
| SonarQube issues API | `src/sonar.mjs` | `listIssues()` reads open issues from SonarQube Cloud for planning. |
| SonarQube scanner per PR + quality gate API | `src/scan.mjs`, `src/sonar.mjs` | `runSonarScan()` runs the scanner per PR; `prGate()` checks the gate status. |
| SonarQube quality gate on this repo | `runs/run1-2026-12-23-0213/2026-12-23.log` | The log shows PR #1 and PR #2 gate results for the target repo. |

## Crash safety (pull the plug)

Checkpoints are written to `state/<night>/issues/<key>/checkpoint.json` before the next step runs, with the file updated atomically through a `.tmp` rename.

The log line `picked up again: ... from step X of 7` means the crew resumed an interrupted issue from its saved checkpoint instead of starting over.

To try it, start the crew, kill the window in the middle of an issue, then start it again. It should resume from the saved checkpoint.

## Safety rails

- Draft PRs only.
- Never pushes to `main` or `master`; the code refuses those targets.
- Tests and the SonarQube gate run before merge.
- Tirion can only edit; the crew does the shell work.
- `fail-on-ask` keeps Tirion from waiting for a human.
- `STOP` in the repo root acts as a kill switch.
- The nightly token cap stops new work when the budget is reached.
- Lockfiles are not committed unless the issue is about that lockfile.
- Secrets belong only in `.env`, and logs must not print them.

## Run it

Prerequisites:
- Node 22.18+
- Java 17+ for the SonarQube scanner
- GitHub CLI logged in
- Tirion installed
- `OPENAI_API_KEY`
- SonarQube Cloud token

`.env` keys from `src/config.mjs`:
- `OPENAI_API_KEY`
- `OMEGA_MODEL`
- `SONAR_TOKEN`
- `SONAR_ORG`
- `SONAR_TARGET_PROJECT`
- `TARGET_REPO`
- `TARGET_DIR`
- `MAX_ISSUES_PER_NIGHT`
- `NIGHT_TOKEN_CAP`
- `SHIFT_HOURS`
- `GATE_TIMEOUT_MIN`
- `GATE_POLL_SEC`
- `TIRION_TIMEOUT_SEC`
- `BASE_BRANCH`
- `DRY_RUN`

Commands:
- `npm install`
- `npm test`
- `npm start`
- `npm run dashboard`
- `npm run dashboard:preview`
- `scripts/shift-detached.ps1`

## Dashboard

The Control Room page shows the current shift, the planned issues, progress, checkpoints, and live status.

The Morning Report page shows what merged, what failed first, what the crew skipped, and the final numbers.

<!-- screenshots -->

## Honest limits

SonarQube automatic analysis never analysed our PRs, so the crew runs the scanner itself.

Windows needs a few workarounds, including running npm through Node and passing the right environment through to Tirion.

The planner is deliberately conservative.

Known rough edges in the code include repeated resume handling, trial-only logs, and fallback paths for parser or agent failures.

## Built with

Tirion (main build tool: every file in `src/`, `test/`, `dashboard/` was written by Tirion from the prompts in `prompts/`)

Omega

SonarQube Cloud

Other AI tools used:
- Claude Code (planning, specs/prompts, code review, debugging, running trials)
- Google Stitch (dashboard design mock-up in `design/`)

License: MIT
