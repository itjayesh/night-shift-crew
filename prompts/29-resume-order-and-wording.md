You are working in the project folder C:\Users\Jayesh\night-shift. The official overnight run showed two more things to fix
(the running crew is not affected; do not touch state/, runs/ or reports/):

1. src/crew.mjs: the sort that should put interrupted issues FIRST does the opposite:
   `return Number(aInterrupted) - Number(bInterrupted);` puts them last. Change to `Number(bInterrupted) - Number(aInterrupted)`.
   In the run they were still resumed correctly, but only after the remaining planned issues.
2. src/tirion.mjs prompt: Tirion declined one issue saying 'you explicitly prohibited any file reads or shell commands'. Reword:
   'You may read any file in the repository and edit files. Do not run tests, builds or other shell commands (the crew's verifier
   runs the 2,700+ tests right after you). Do not commit or push.' Keep the NO CHANGE: false-positive instruction.
3. test/crew.test.mjs 'verifying issue with checkpoint resumes first after restart' is set up wrong (its first shift finishes, so the
   second run opens a new night). Rewrite it: write state/<night>/shift.json (startedAt = now, no finishedAt), a ledger with issue B
   'planned' and issue A 'verifying', and a checkpoint for A; run runShift once with tiny shiftHours; assert the first runIssue /
   Tirion-or-resume call is for A (record order in the fakes) and shift.json resumes === 1.
Run `npm test` until all pass. Do not commit. Reply in one line.
