You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives). Read src/workflow.mjs and test/workflow.test.mjs. Two tests fail (13 and 15).

Root cause: the `decide` step only receives the gate's `gateDetail`, so when Tirion declines or makes no change it reports the
wait_gate placeholder 'no change to check'. Also when tests fail it returns 'skipped' but the spec says 'closed'.

1. In issueWorkflow(), give decide these extra template arguments:
   declined: '{{nodes.tirion_fix.content.declined}}', tirionReason: '{{nodes.tirion_fix.content.reason}}',
   tirionSummary: '{{nodes.tirion_fix.content.summary}}', changed: '{{nodes.tirion_fix.content.changed}}'
   and add them to decide's inputSchema (declined/changed 'boolean', the others 'string').
2. Replace the start of decide.execute with this precedence (values may arrive as strings):
```js
const isTrue = (v) => v === true || v === 'true';
if (isTrue(declined)) return { outcome: 'skipped', reason: `Tirion declined: ${tirionReason || tirionSummary || 'no reason given'}` };
if (!isTrue(changed)) return { outcome: 'skipped', reason: `Tirion made no usable change${tirionSummary ? `: ${tirionSummary}` : ''}` };
if (testPassed === false || testPassed === 'false') return { outcome: 'closed', reason: `tests failed after the fix: ${firstLines(testSummary, 3)}` };
if (gateStatus === 'SKIPPED') return { outcome: 'skipped', reason: gateDetail };
```
   (add a small firstLines helper), then keep the existing OK / ERROR / TIMEOUT handling.
3. In runIssue, remove the special-case override around `status: tirionContent.declined ? ...` / `reason: tirionContent.declined ? ...`
   so the ledger simply uses result.output.outcome and result.output.reason. Keep the summary (from tirion_fix content.summary),
   tokens and usd fields.
4. If a test expectation conflicts with this spec, update the test to the spec: declined -> skipped 'Tirion declined: ...';
   tests failing -> closed 'tests failed after the fix: ...'.

Run `npm test` until all pass. Do not commit; the maintainer commits. Reply in two lines.
