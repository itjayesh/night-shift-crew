You are working in the project folder C:\Users\Jayesh\night-shift. In src/workflow.mjs runIssue, the createTools(...) call (around line 259)
passes runTirionFix and runTests from deps but NOT runSonarScan, so tests run the real SonarQube scanner and test 15 fails.
Add `runSonarScan: deps.runSonarScan` to that createTools call. Change nothing else. Run `npm test`. Do not commit. Reply in one line.
