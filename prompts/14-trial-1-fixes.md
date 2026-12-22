You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives). Read src/crew.mjs, src/planner.mjs, src/log.mjs, src/workflow.mjs and the tests.

The first real trial run (archived in runs/trial-1/) showed four bugs. Fix all and add tests:

1. Ledger loses issue details. Ledger entries only have key, reason, status. The workflow then builds the branch
   'nightshift/undefined-...' and would title the PR 'fix undefined'. When crew.mjs writes picked (and planner-skipped) issues to the
   ledger, store the full SonarQube issue fields: key, rule, severity, type, file, line, message, effort, plus the planner's reason.
   runIssue must get the full issue. Add an assertion in the workflow test that the branch never contains 'undefined' and that
   crew passes rule/file/line/message through.
2. Wrong log timestamps. log.mjs builds the time from toISOString() (UTC) and then appends the LOCAL offset, so 05:15 IST is written
   as 23:45+05:30 on the previous day. Build the timestamp from local getFullYear/getMonth/getDate/getHours/getMinutes/getSeconds
   with the real offset. nightId must also use the local date. Add a test with a fixed Date and TZ-independent assertions (compare
   against the Date's own local getters).
3. Planner is too cautious. It skipped safe mechanical one-line fixes (e.g. javascript:S7773 "Prefer Number.isNaN", S7727, S7739)
   as "low priority". Overnight we WANT those. New planner rules in the instructions: good picks are small, mechanical, single-file
   fixes in source or test files, including style and modernisation rules; skip only (a) anything under test/suite/ or
   .github/ (vendored/CI files, not ours to change), (b) issues that need a design decision or behaviour change that tests may not
   cover, (c) security hotspots that need a human. Order picks safest first. Keep reasons to one sentence.
4. Planning is invisible in the log. Log under actor 'planner': 'looked at <n> open SonarQube issues', then one line per pick
   'picked <rule> in <file>:<line> — <reason>', and a summary 'planned <p> fixes for tonight, left <s> for a human'. Log the
   reporter's start/finish too under actor 'reporter'.

Run `npm test` until everything passes. Reply with a short summary.
