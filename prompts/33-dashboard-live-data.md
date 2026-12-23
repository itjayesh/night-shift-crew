Work in the repository at C:\Users\Jayesh\night-shift (absolute path). Do not touch .env, state/, runs/ or reports/. Change only files in dashboard/ (and test/server.test.mjs if needed). Keep building DOM with createElement/textContent (no innerHTML with data). Keep the current look.

The dashboard is being recorded for the demo video tonight with real data from a live run. Fix these, using the real API shapes below:

1. dashboard/app.css: elements with the hidden attribute still show as an empty bordered box (#empty-state on the Control Room, #report-empty on the report) because .empty-state sets display. Add [hidden] { display: none !important; }.
2. Control Room top chip #repo-chip says "Waiting for tonight's shift" even while a shift runs. When /api/state returns a night, show the repo and night, e.g. "itjayesh/jsonschema · night 2026-12-23". Keep the waiting text only when there is no state.
3. Run log: show the newest entries at the top (reverse order), at most the latest 60 lines.
4. ON SHIFT timer (#elapsed-time): compute elapsed from state.shift.startedAt to now (HH:MM:SS) and tick every second; if state.shift.finishedAt exists show the shift length and switch the pill to off.
5. Quality gate panel: when state.gate is empty, show the most recent ledger entry with status merged (gate PASSED, link https://github.com/<repo>/pull/<pr>) or closed with a reason starting "SonarQube quality gate failed" (gate FAILED), instead of WAITING. Keep WAITING only when no PR has been decided yet.
6. Fixer card status line says "Waiting for tonight's shift" during the shift. Show the latest fixer log message instead (shortened to ~80 chars), and similarly the latest message per agent (planner, fixer, verifier, crew/reporter) on each card.
7. Morning report stats all show 0 because dashboard/report.js reads data.counts.merged and data.costUsd, but /api/report returns top-level fields. Real shape: { night, startedAt, finishedAt, merged, closed, skipped, failed, crashesSurvived, debtBefore, debtAfter, debtMinutesBurned, tokens, usd, ledger: [...], markdown, preview }. Read those (keep the old counts.* names as fallbacks). Show Rejected = closed + failed. Add a "Debt burned" tile: "<debtMinutesBurned> min".
8. In the report's "What went wrong" list, reasons can contain multi-line test output (stack traces). Show only the first meaningful line of each reason (e.g. "tests failed after the fix"), trimmed to 120 chars, plus the issue's rule and file instead of the raw issue key when the ledger has them.

Then run: node --test --test-timeout=120000 test/workflow.test.mjs test/planner.test.mjs test/reporter.test.mjs test/crew.test.mjs test/log.test.mjs test/server.test.mjs test/github.integration.test.mjs
All tests must pass, none skipped. Reply with one line per item.
