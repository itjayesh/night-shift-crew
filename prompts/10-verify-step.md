You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives). Read src/tirion.mjs, src/workflow.mjs, src/github.mjs, src/crew.mjs and the tests.

A real smoke test (Omega supervising Tirion on a real SonarQube issue in the target repo, on Windows) found three problems:

1. Tirion could not run `npm test` inside the Omega LocalSandbox: "could not determine the Node.js install directory". With
   inheritEnv:false only PATH and a few vars reach the child. In src/tirion.mjs also pass through these when set: SystemRoot, windir,
   ComSpec, PATHEXT, APPDATA, LOCALAPPDATA, USERPROFILE, HOMEDRIVE, HOMEPATH, HOME, ProgramFiles, ProgramFiles(x86), ProgramData,
   TEMP, TMP, NODE_PATH, npm_config_cache. Never pass secrets other than OPENAI_API_KEY and TIRION_VORTEX_*.
   Also: treat `ok` as true when Tirion completed and made a change even if its own test run failed; our verifier decides.
2. The crew must not trust Tirion's claim that tests pass. Add a new workflow step `run_tests` between tirion_fix and open_pr
   (6 steps now: prepare_branch, tirion_fix, run_tests, open_pr, wait_gate, decide). run_tests runs `npm test` in TARGET_DIR with
   execFile (on Windows use `npm.cmd`), timeout 10 minutes, and returns { passed, summary } where summary is the last 15 lines of
   output (for mocha, the 'N passing' / 'N failing' lines). If changed is false it returns { passed: false, summary: 'nothing to test' }.
   If the tests fail: do not open a PR; the branch is kept locally, the working tree is reset to the base branch, and decide records
   outcome 'closed' with reason 'tests failed after the fix: <summary first failing lines>'. Log it under actor 'verifier'.
   Update the resume log wording to 'of 6'. Make checkpoints, tests and the dashboard's checklist work with the new step (the
   dashboard checklist becomes: Tirion fix, Tests, Draft PR, SonarQube gate, Merged).
3. Unrelated files leak into commits (a lockfile changed by an earlier `npm install`). In github.commitAll, stage only files that
   differ from the base branch AND are not lockfiles (package-lock.json, yarn.lock, pnpm-lock.yaml) unless the issue's own file is a
   lockfile. Before committing, restore any changed lockfile with `git checkout -- <file>`. If nothing remains, return false.
   Pass the issue's file to commitAll so it can make that exception.

Update/add tests: run_tests failing closes the issue without a PR; lockfiles are not committed; Windows env passthrough includes
SystemRoot and APPDATA but never SONAR_TOKEN. Run `npm test` until it passes. Reply with a short summary.
