You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives).
Read src/crew.mjs, src/reporter.mjs, src/scan.mjs, src/planner.mjs. Trial 6 merged a real PR; the morning report has three gaps:

1. 'Needs a human' says 'None' although the planner left 20 issues (ledger status 'planner-skipped'). List them there: '<rule> in
   <file>:<line> — <planner reason>' (max 10, then 'and N more'). Never 'None' when planner-skipped issues exist.
2. 'Debt minutes burned: 0'. SonarQube automatic analysis is off, so master is never re-analysed after merges. At the end of the
   shift, if at least one PR merged: checkout the base branch, pull, and run a branch analysis of the base branch with the scanner
   (add `runBranchScan({ targetDir, branch, config })` to src/scan.mjs: same as runSonarScan but with -Dsonar.branch.name=<base>
   instead of the pullrequest params, and without waiting for the gate), log 'reporter: SonarQube re-analysed <base> after the merges',
   then read debtAfter = sonar.debtMinutes() (poll up to 3 minutes until the analysis shows up). debtBefore is read at planning time
   (already). The report shows 'Debt minutes burned: <before - after> (from <before> to <after>)'.
3. Planner log line 'picked ... — undefined': when the agent gives no reason, use 'picked by the planner as a small, safe fix'.

Keep all tests passing and add tests for 1 and 3 (2 can use a fake runBranchScan). Run `npm test` until all pass. Do not commit.
Reply in two lines.
