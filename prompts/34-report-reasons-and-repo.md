Work in the repository at C:\Users\Jayesh\night-shift (absolute path). Do not touch .env, state/, runs/ or reports/. Keep DOM building with createElement/textContent.

1. src/reporter.mjs: in the morning report (both the template fallback and the data passed to the Reporter agent), each ledger reason can contain multi-line test output such as "tests failed after the fix:       at process.processImmediate (node:internal/timers:485:21)\n  2) i18n\n  Formats". Write each reason as one clean line: take the text before the first newline, cut anything from "   at " (a stack frame) onward, collapse whitespace, trim to 120 chars. Write items as "<rule> in <file>: <reason> (<PR link if any>)" instead of the raw issue key. Do this for "What went wrong" and "Needs a human". Add/adjust a test in test/reporter.test.mjs.
2. src/server.mjs /api/state returns repo as null, so the Control Room chip shows "unknown repo". Use the configured target repo (config.targetRepo, env TARGET_REPO) for repo, falling back to the report/ledger data if present. Add/adjust a test in test/server.test.mjs if one covers /api/state.

Then run: node --test --test-timeout=120000 test/workflow.test.mjs test/planner.test.mjs test/reporter.test.mjs test/crew.test.mjs test/log.test.mjs test/server.test.mjs test/github.integration.test.mjs
All tests must pass, none skipped. Reply with one line per item.
