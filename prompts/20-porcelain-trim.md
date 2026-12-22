You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives).

The integration test fails with `git add -- ile.txt`. Cause: `git status --porcelain` lines look like ' M file.txt' (leading space is
part of the 2-char status). commitAll trims the WHOLE stdout before splitting, which removes the first line's leading space, so
line.slice(3) cuts off the 'f'.

Fix in src/github.mjs commitAll: use `git status --porcelain=v1 -z --untracked-files=all` and parse the NUL-separated output without
trimming: entries = stdout.split('\0').filter(Boolean); for each entry the status is entry.slice(0, 2) and the path is entry.slice(3);
when the status starts with 'R' or 'C' the NEXT entry is the old path — skip it. Never call .trim() on the porcelain output.

Run `npm test` until all pass. Do not commit. Reply in one line.
