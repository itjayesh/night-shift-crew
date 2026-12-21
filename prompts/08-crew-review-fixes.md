You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives). Read src/crew.mjs, src/workflow.mjs, src/ledger.mjs, src/reporter.mjs and test/crew.test.mjs.

Code review of src/crew.mjs found bugs that would break the overnight run. Fix all of them and extend test/crew.test.mjs:

1. Midnight bug. The night id is today's date, so a restart after midnight starts a NEW night and loses the shift (this breaks the
   pull-the-plug test). Fix: on start, look at state/*/shift.json; if the newest one has no `finishedAt` and its startedAt is less than
   SHIFT_HOURS ago, CONTINUE that night (log 'continuing the shift that started at <time>'). Only otherwise open a new night.
   Test: a shift started 23:30 on night A, restarted at 01:00 the next day, continues night A.
2. Persist shift numbers. shift.debtBefore, shift.tokens, shift.usd and shift.resumes are kept only in memory and get lost on restart.
   Write shift.json (atomic) every time any of them changes, and read them back on start. On a normal end set finishedAt.
3. Ledger noise. Issues the planner did not pick must NOT go into the ledger as 'skipped' (the report would list hundreds of
   "failures"). Put only picked issues in the ledger as 'planned', and planner-skipped ones in plan.json only. The report's
   'Needs a human' section should list the planner's skipped issues with the planner's reason (cap at 10, then "and N more").
4. Resume counting. Before calling runIssue, check whether state/<night>/issues/<safe key>/checkpoint.json exists and the issue is
   not finished; if so that is a resume: increment shift.resumes and persist it. Remove the 'reason includes RESUMED' check.
   (Export the safe-key helper from workflow.mjs so both use the same one.)
5. Resume log wording. In workflow.mjs change the resume log to:
   `picked up again: <issueKey> from step <completed+1> of 5 (<next step name>), finished steps are not repeated`
   where steps are prepare_branch, tirion_fix, open_pr, wait_gate, decide. Also on a fresh crew start that finds finished issues log
   `skipping <k> finished issues from earlier in this shift`.
6. API key. At startup set process.env.OPENAI_API_KEY = config.openaiApiKey if it is not already set (Omega agents and Tirion read it).
   Also set process.env.TIRION_SETTINGS_PATH to <rootDir>/config/tirion-settings.toml if not set.
7. More work in waves. After the planned list is done, while the shift is open and the token cap and MAX_ISSUES_PER_NIGHT allow it,
   every 30 minutes fetch open issues again, drop keys already in the ledger or plan, and if any remain run planNight on them for the
   remaining budget; append picks to plan.json and the ledger and work them. Keep the 10-minute heartbeat.
8. Signals. On SIGINT and SIGTERM: log 'stopped by signal <name>; checkpoints are saved, next start resumes' and exit(130). Do not
   write the report on a signal.
9. Errors. If one issue throws outside runIssue, log it and continue with the next. If SonarQube or GitHub is unreachable during the
   shift, log 'cannot reach <service>, retrying in 5 minutes' and retry instead of crashing (preflight may still fail fast).
10. Every human log line must be meaningful to a judge reading runs/<night>.log; keep actors planner / fixer / verifier / reporter / crew.

Run `npm test` until everything passes. Do NOT run src/crew.mjs for real. Reply with a short summary.
