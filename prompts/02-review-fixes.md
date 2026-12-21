You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives). Read SPEC.md.

Code review of src/github.mjs, src/sonar.mjs and src/ledger.mjs found these bugs. Fix all of them:

1. github.mjs ensureBranch uses `git checkout -B`, which RESETS an existing branch and would throw away a fix after a
   crash. Change to: if the branch exists locally, `git checkout <branch>`; otherwise fetch origin, then
   `git checkout -b <branch> origin/<base>` where base is a `baseBranch` option (default "main").
   Add `checkoutBase()` that checks out the base branch and pulls (`git pull --ff-only`).
2. createGitHub must take a `repo` option ("owner/name"). EVERY `gh` call must pass `--repo <repo>`, because on a fork
   gh otherwise targets the upstream parent repo.
3. findOrCreateDraftPr must first look for an open PR for that head branch
   (`gh pr list --repo <repo> --head <branch> --state open --json number,url`) and reuse it. Otherwise create it with
   `--base <baseBranch>` and then read the number back the same way. Return {number, url}.
4. commitAll must return false (and not throw) when there is nothing to commit (check `git status --porcelain` first);
   true after a commit.
5. prChecks: use `gh pr checks <n> --repo <repo> --json name,state,bucket` (bucket is pass/fail/pending/skipping/cancel).
6. Add `prState(n)` using `gh pr view <n> --repo <repo> --json state,mergedAt,isDraft` so steps can tell if a PR is
   already merged or closed (idempotency after a crash).
7. squashMerge and closePr must be no-ops if prState says the PR is already MERGED / CLOSED.
8. sonar.mjs: every request must check `res.ok`; on failure throw an Error with the status and the API path
   (never the token). listIssues returns the `issues` array mapped to
   {key, rule, severity, type, file (component after the first ':'), line, message, effort}. prGate returns
   {status, conditions}. debtMinutes returns a number (0 if missing).
9. ledger.mjs: add `upsertIssue(rootDir, night, issue)` (merge by key, keep existing fields, atomic save) and
   `getIssue(ledger, key)`.

Keep the same style. Smoke-import each changed file after editing and fix any error. Reply with a short list of changes.
