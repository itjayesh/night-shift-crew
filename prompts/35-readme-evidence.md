Edit only C:\Users\Jayesh\night-shift\README.md. Change no other file. Do not run tests or shell commands.

In the evidence table, replace these two rows:
| `runs/<date>.log` (6+ hours) | Placeholder for the official overnight run log. |
| Pull-the-plug test | Placeholder for the shutdown/resume proof. |

with exactly these rows (keep the table format):
| `runs/2026-12-23.log` (official unattended run) | Started 2026-12-23 17:35 IST and runs unattended for 6 hours (shift end about 23:41 IST). Planner picked 5 issues: PR #11 and PR #13 merged, PR #12 and PR #14 closed because the SonarQube quality gate failed, and one fix was dropped before any PR because the tests caught a behaviour change (`isNaN` to `Number.isNaN`). Heartbeat every 10 minutes, new plan wave every 30 minutes. |
| `runs/run1-2026-12-23-0213/2026-12-23.log` (first overnight run) | 9 PRs merged (#1, #3 to #10) after all 2,764 tests and a passing quality gate, 1 closed, 1 declined. It ended at 04:23 IST when the laptop battery died; since then the launcher keeps Windows awake and restarts the crew after a crash. |
| Pull-the-plug test | In run 1 the crew was killed twice in the middle of a SonarQube scan. On restart, log line 65 reads `picked up again: AaKaz5ALPz3OZibHOmd9 from step 5 of 7 (sonar_scan), finished steps are not repeated` and line 68 the same for `AaKaz5B8Pz3OZibHOmeJ`; Tirion was not called again and PR #3 and PR #7 then passed their gates (lines 67 and 70). |
| `reports/run1-2026-12-23.md` | Morning report for run 1, with "What went wrong" first: debt 146 to 134 minutes, 2 crashes survived, 293,298 tokens, about $0.05. |