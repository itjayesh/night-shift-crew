Work in the repository at C:\Users\Jayesh\night-shift (absolute path). Do not touch .env, state/, runs/ or reports/. Change only src/scan.mjs, src/workflow.mjs and their tests.

Bug: when the SonarQube scanner prints "QUALITY GATE STATUS: FAILED" (the scan completed and the gate failed), src/scan.mjs returns status 'SCAN_FAILED', and the decide step in src/workflow.mjs then closes the PR with the reason "SonarQube scan did not complete". That reason is wrong and the morning report repeats it (PRs #12 and #14 tonight really failed the gate on new_security_rating and new_maintainability_rating).

Fix:
1. In src/scan.mjs, map "QUALITY GATE STATUS: FAILED" to a new status 'GATE_FAILED'. Keep 'SCAN_FAILED' only for a scan that did not finish (no QUALITY GATE STATUS line, scanner error, timeout).
2. In src/workflow.mjs decide step, for 'GATE_FAILED' close the PR (exactly as now, never merge) with the reason "SonarQube quality gate failed". If the wait_gate step or a sonar.prGate call gives the failed conditions (metric keys), append them, e.g. "SonarQube quality gate failed: new_security_rating, new_maintainability_rating". Keep every other branch of decide unchanged.
3. Add or update a test in test/workflow.test.mjs that a GATE_FAILED scan closes the PR with a reason starting "SonarQube quality gate failed" and never merges.

Then run: node --test --test-timeout=120000 test/workflow.test.mjs test/planner.test.mjs test/reporter.test.mjs test/crew.test.mjs test/log.test.mjs test/server.test.mjs test/github.integration.test.mjs
All tests must pass with none skipped. Reply with one line per change.
