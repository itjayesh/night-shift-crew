You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives).

Root cause of 'picked undefined in undefined:undefined' in the real run: src/planner.mjs (around line 41-42 and the fallback around
46-48) maps every picked and skipped item to only `{ key, reason }`, dropping the SonarQube issue fields. crew.mjs then reads
issue.rule / issue.file / issue.line from those slim objects.

Fix in planner.mjs: build `const byKey = new Map(issues.map((i) => [i.key, i]))` from the FULL input issues, and return picked and
skipped items as `{ ...byKey.get(item.key), reason: item.reason }` in both the agent path and the fallback path (skipped in the
fallback too). Keep the filter on unknown keys.

Add a planner test: given full issues and a fake agent answer with only {key, reason}, the returned picked[0] has rule, file, line
and message equal to the input issue. Run `npm test` until it passes. Reply in one line.
