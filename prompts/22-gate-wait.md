You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives).
Read src/sonar.mjs, src/github.mjs, src/workflow.mjs.

Real run (trial 5): tests passed, PR #1 opened, then the workflow FAILED at wait_gate because SonarQube had not analysed the PR yet:
`GET /api/qualitygates/project_status?pullRequest=1` returned 404. runIssue then recorded status 'skipped' with an empty reason.

1. sonar.prGate: on HTTP 404 return { status: 'PENDING', conditions: [] } (analysis not ready yet) instead of throwing. Also treat a
   'NONE' status as PENDING. Other errors still throw.
2. wait_gate: keep polling while PENDING until GATE_TIMEOUT_MIN; log under 'verifier' once 'waiting for SonarQube to analyse PR #<n>'
   and every 5 minutes 'still waiting for SonarQube on PR #<n> (<m> min)'. If a poll throws (network), log it and keep polling.
3. github.prChecks: `gh pr checks` exits non-zero with 'no checks reported' when there are none yet; return [] in that case instead
   of throwing (catch, inspect stderr).
4. runIssue: if the Omega workflow result.status is 'failed' (or result.output is missing), record status 'failed' and reason =
   the failing step's error message (from result.steps: the step with status 'failed', its output.error?.message or error message),
   prefixed with the step name, e.g. 'wait_gate failed: ...'. Never record an empty reason.
5. Tests: prGate 404 -> PENDING; wait_gate polls PENDING then OK -> merged; a failing step -> status failed with a non-empty reason.

Run `npm test` until all pass. Do not commit. Reply in two lines.
