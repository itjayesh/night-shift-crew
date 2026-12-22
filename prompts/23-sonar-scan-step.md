You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives).
Read src/workflow.mjs, src/sonar.mjs, src/config.mjs and the tests.

SonarQube Cloud's automatic analysis never analysed our PRs (verified: only the initial import exists in api/ce/activity), so the
gate would always time out. We turned automatic analysis off and verified by hand that the official scanner works from this machine:

  SONAR_TOKEN=<token> npx --yes @sonar/scan -Dsonar.scanner.skipJreProvisioning=true -Dsonar.host.url=https://sonarcloud.io
    -Dsonar.organization=itjayesh -Dsonar.projectKey=itjayesh_jsonschema -Dsonar.sources=. -Dsonar.exclusions=node_modules/**,test/suite/**
    -Dsonar.pullrequest.key=1 -Dsonar.pullrequest.branch=<branch> -Dsonar.pullrequest.base=master
    -Dsonar.qualitygate.wait=true -Dsonar.qualitygate.timeout=300
  -> prints 'QUALITY GATE STATUS: PASSED - View details on https://sonarcloud.io/dashboard?id=...&pullRequest=1' (took 105 s)
  (exit code is non-zero when the gate FAILS.)

1. Add `src/scan.mjs` exporting `async function runSonarScan({ targetDir, branch, pr, baseBranch, config, execFn })`:
   runs the scanner through node itself (like npmCommand: process.execPath + the npx-cli.js next to npm-cli.js in
   <node dir>/node_modules/npm/bin/npx-cli.js, fallback 'npx'), with SONAR_TOKEN in the child env only (never in args or logs), cwd
   targetDir, timeout 10 minutes. Parse 'QUALITY GATE STATUS: (PASSED|FAILED)' and the dashboard URL from the output.
   Return { status: 'OK' | 'ERROR' | 'SCAN_FAILED', url, summary (last 10 lines, token-free) }. Remove the .scannerwork folder after.
2. New workflow step `sonar_scan` between open_pr and wait_gate (7 steps now: prepare_branch, tirion_fix, run_tests, open_pr,
   sonar_scan, wait_gate, decide). It runs only when there is a PR; logs under 'verifier': 'SonarQube is analysing PR #<n>' and then
   'SonarQube quality gate <PASSED|FAILED> for PR #<n>: <url>'. wait_gate then confirms through the API (prGate) as before and
   includes the url in its detail. deps.runSonarScan is injectable for tests.
3. Update every 'of 6' to 'of 7', the dashboard checklist (Tirion fix, Tests, Draft PR, SonarQube scan, Gate, Merged), and tests.
4. The PR stays a DRAFT until the gate passes; decide marks it ready and merges only on OK (keep).
5. Tests with fakes: scan PASSED -> merged; scan FAILED -> closed with the gate detail; SCAN_FAILED -> closed 'SonarQube scan
   did not complete: ...'. Never log the token (add an assertion on the log lines).

Run `npm test` until all pass. Do not commit. Reply in two lines.
