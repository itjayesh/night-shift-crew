You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives). Read src/tirion.mjs and src/workflow.mjs.

Probe result (real run through Omega's CommandSubagentRunner): Tirion ran `npm test` inside the Omega LocalSandbox, the test run
failed there, Tirion then tried an unbounded shell command to debug, `--prompt-permission-mode fail-on-ask` refused it, and Tirion
exited 1 — so a good one-line fix was thrown away. Our own run_tests step already runs the tests reliably outside Tirion.

Change the division of labour so roles are clean (fixer fixes, verifier verifies):
1. src/tirion.mjs prompt: tell Tirion to ONLY edit files to fix the one issue: read the file, make the smallest correct change,
   do NOT run tests, builds or any shell command (the crew's verifier runs the 2,700+ tests right after), do NOT commit or push,
   and if the SonarQube finding looks like a false positive (for example a rule flagging intended behaviour), change nothing and
   reply starting with 'NO CHANGE:' and one sentence explaining why. Otherwise reply with one line saying what changed.
2. src/tirion.mjs result: ok = Tirion completed (outcome.status 'completed') OR (exit code 1 AND the error is only a refused
   permission) — in the second case still report the summary. Always fill `summary` from final_text when present, otherwise from the
   last 'error:' line of stderr, never the generic 'Subagent ... exited with code 1'. Return `declined: true` and the reason when
   the reply starts with 'NO CHANGE:'.
3. src/workflow.mjs: when Tirion declined, outcome is 'skipped' with reason 'Tirion declined: <reason>' (this is an honest report
   line, e.g. a likely SonarQube false positive), logged under actor 'fixer'. Also record Tirion's tokens/usd in the ledger even when
   it declines or fails (currently they are 0).
4. Tests for: declined -> skipped with the reason; summary taken from final_text; tokens recorded on failure.

Run `npm test` until it passes. Reply with a short summary.
