You are working in the project folder C:\Users\Jayesh\night-shift. The real pull-the-plug test found a bug in src/crew.mjs:
after a kill during sonar_scan, the restarted crew only works issues whose ledger status is 'planned', so the INTERRUPTED issue
(status 'fixing' or 'verifying', with a checkpoint) was never resumed.

Fix: when choosing issues to work (both the first plan and later waves), take ledger issues with status 'planned', 'fixing' or
'verifying', and put interrupted ones (fixing/verifying) FIRST so the crew finishes what it was doing before starting new work.
runIssue already resumes from the checkpoint. Also make the 'continuing the shift that started at ...' log line show local time
(use the same local timestamp formatter as log.mjs, exported if needed). Add a crew test: an issue with status 'verifying' and a
checkpoint is worked first after restart and counted as a resume. Run `npm test` until all pass. Do not commit. Reply in one line.
