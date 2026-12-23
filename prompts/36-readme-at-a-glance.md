Edit only C:\Users\Jayesh\night-shift\README.md. Change no other file. Do not run tests or shell commands.

1. Replace the line `<!-- demo video link -->` with the block below, exactly (keep the Markdown):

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

2. Change nothing else in the README.