You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives). Read SPEC.md, prompts/05-planner-reporter-crew.md and the existing src/ and test/ files first.

The last run did not finish prompts/05: src/crew.mjs, test/planner.test.mjs and test/reporter.test.mjs are missing, and
planner.mjs / reporter.mjs call Omega's runAgent wrongly. Verified facts about runAgent (tested live):

```js
import { runAgent } from '@future-agi/omega-core';
const r = await runAgent({ name: 'Planner', instructions: '...', model: 'openai:gpt-5.4-mini', tools: [] }, inputString);
r.content          // the answer as a string
r.usage            // { inputTokens, outputTokens, totalTokens }
r.traceId          // trace id
```
The model is the config.omegaModel STRING. No createProviderFromModel is needed for runAgent. OPENAI_API_KEY must be set in
process.env (crew.mjs sets process.env.OPENAI_API_KEY = config.openaiApiKey at startup if it is not set).

Do this:
1. planner.mjs: planNight({ issues, maxIssues, model, runAgentFn = runAgent }) calls
   runAgentFn({ name: 'Planner', instructions: <planner instructions with the max number>, model, tools: [] }, JSON.stringify(compactIssues)),
   parses r.content, returns { picked, skipped, tokens: r.usage?.totalTokens ?? 0, traceId: r.traceId }. Keep the fallback.
   Only keep picked keys that exist in the input issues.
2. reporter.mjs: writeMorningReport({ data, model, runAgentFn = runAgent, rootDir }) calls
   runAgentFn({ name: 'Reporter', instructions: <full report instructions from prompts/05, including the exact headings and order and
   "never invent PRs, numbers or fixes">, model, tools: [] }, JSON.stringify(compact data)). Use r.content only if it contains
   '## What went wrong' and '## Merged, and safe to keep' with 'What went wrong' first; otherwise use the template. Also write
   the PR links into the template ("https://github.com/<repo>/pull/<n>" when data.repo is set). Return { mdPath, jsonPath, tokens }.
3. Create src/crew.mjs exactly as prompts/05 part 3 describes (preflight, night/shift.json, STOP, plan reuse, work loop with token
   cap and resume counting, shift heartbeat loop with re-planning, end report, signal handling). Structure it as
   `export async function runShift({ rootDir, config, deps })` plus a tiny `if (import.meta.url === pathToFileURL(process.argv[1]).href)`
   main that builds the real deps and calls it. deps = { github, sonar, runTirionFix, runAgentFn, sleep, now, exec } so tests can fake
   everything, including time (sleep resolves immediately in tests; now() returns a fake clock).
4. Tests (node:test, no network, no real git):
   - test/planner.test.mjs: junk answer -> fallback; respects maxIssues; drops unknown keys.
   - test/reporter.test.mjs: 'What went wrong' comes before 'Merged'; template used when the agent answer lacks the headings;
     numbers match the ledger.
   - test/crew.test.mjs: with fakes and SHIFT_HOURS tiny, a shift plans, runs two issues (one merged, one closed), writes
     reports/<night>.md; a second runShift on the same rootDir reuses plan.json and does not call Tirion again; a STOP file ends
     the shift early but still writes the report.
5. Run `npm test` until everything passes. Do NOT run src/crew.mjs for real.
Reply with a short summary.
