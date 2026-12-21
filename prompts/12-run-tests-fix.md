You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives). Read src/workflow.mjs and test/workflow.test.mjs.

Two bugs in the run_tests step of src/workflow.mjs cause the 2 failing tests:

1. run_tests ignores the injected `deps.runTests` and always runs real `npm test` (in tests that is config.targetDir '.', the wrong
   folder). Move the real implementation into an exported `async function runTargetTests({ targetDir })` and have createTools use
   `deps.runTests ?? runTargetTests`. runIssue must pass deps.runTests through to createTools.
2. When the tests fail, `npm test` exits non-zero, execFile REJECTS, and the step throws instead of reporting a failure. Catch the
   rejection: use error.stdout/error.stderr for the summary and return { passed: false, summary }. A timeout returns
   { passed: false, summary: 'tests timed out after 10 minutes' }.
3. When tests fail: run github.discardChanges() and github.checkoutBase() so the working tree is clean for the next issue
   (the branch stays locally for a human to look at), log under actor 'verifier': 'tests failed after the fix, not opening a PR:
   <first failing line>', and decide records outcome 'closed' with reason 'tests failed after the fix: ...'. Add a test for this path
   (fake runTests returning passed:false) asserting no PR is opened and the outcome is 'closed'.

Run `npm test` until all tests pass. Reply with a short summary.
