You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives).

Verified by printing a real Omega workflow result: a step's tool result is at `step.output.content` (step keys are
nodeId, kind, status, superstep, startedAt, endedAt, input, output, toolResult). src/workflow.mjs runIssue reads `step.content`,
which is always undefined, so the ledger silently loses pr, tokens, usd, summary and testSummary (the dashboard would show no PR links).

Fix runIssue: add `const contentOf = (step) => step?.output?.content ?? step?.toolResult?.content ?? step?.content ?? {};` and use it
for tirion_fix, run_tests and open_pr. summary = tirion content summary || reason. Then test 13 ('no change from Tirion ...') passes
because summary is Tirion's own reply. Add one assertion in the merged test that result.pr === 7 and result.tokens === 3.

Run `npm test` until all pass. Do not commit. Reply in one line.
