You are working in the project folder C:\Users\Jayesh\night-shift. Test 15 fails: when sonar_scan returns status 'SCAN_FAILED', decide still
uses the wait_gate detail. Fix in src/workflow.mjs:
1. In issueWorkflow(), add to decide's arguments: scanStatus: '{{nodes.sonar_scan.content.status}}', scanDetail: '{{nodes.sonar_scan.content.detail}}',
   and add both (type 'string') to decide's inputSchema.
2. In decide.execute, right after the testPassed check, add:
   `if (scanStatus === 'SCAN_FAILED') { if (prNumber) await github.closePr(prNumber, `Closing because the SonarQube scan did not complete: ${scanDetail}`); return { outcome: 'closed', reason: `SonarQube scan did not complete: ${scanDetail}` }; }`
Change nothing else. Run `npm test`. Do not commit. Reply in one line.
