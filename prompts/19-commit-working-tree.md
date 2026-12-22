You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives).

Real run (trial 4): Tirion correctly edited the files, but github.commitAll returned false and the fixes were thrown away.
Root cause: commitAll lists files with `git diff --name-only origin/<base>...HEAD`, which compares COMMITS; Tirion's edits are
uncommitted working-tree changes, so the list is always empty.

1. In src/github.mjs commitAll, get the changed files from the working tree instead:
   `git status --porcelain --untracked-files=all` and parse each line: path = line.slice(3); for renames ('R  old -> new') take the
   part after ' -> '; strip surrounding quotes. Keep the existing lockfile rule (restore lockfiles with `git checkout -- <file>` unless
   the issue's own file is that lockfile). If nothing allowed remains return false; else `git add -- <files>`, `git commit -m <message>`,
   return true.
2. Add test/github.integration.test.mjs that creates a REAL temporary git repo (git init -b main, set user.email/user.name locally,
   commit a file, add a fake origin by `git clone --bare` into another temp dir and `git remote add origin <bare>` + push), then:
   - edit a tracked file and change a yarn.lock -> commitAll returns true, the commit contains only the source file, yarn.lock is
     restored;
   - no changes -> commitAll returns false;
   - hasCommitsAhead('branch') is true after a commit on a branch created with ensureBranch.
   Use createGitHub({ cwd, repo: 'x/y', baseBranch: 'main' }) with the real exec. Skip gh-dependent functions.
3. Run `npm test` until everything passes. Do not commit. Reply in two lines.
