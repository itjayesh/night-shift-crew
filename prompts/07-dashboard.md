You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives). Read SPEC.md, src/log.mjs, src/ledger.mjs, src/reporter.mjs and look at the design image design/control-room.png and design/stitch-prompt.md.

Build the live dashboard: two pages that show ONLY real data from the crew's files (never sample numbers).

1. src/server.mjs: a tiny HTTP server with node:http, no dependencies, `npm run dashboard` (add the script), port from
   DASHBOARD_PORT (default 4600), bound to 127.0.0.1.
   - GET /              -> dashboard/control-room.html
   - GET /report        -> dashboard/report.html
   - GET /api/state     -> JSON for the current (latest) night: { night, repo, baseBranch, shift: {startedAt, elapsedSec, onShift},
                           counts: {planned, merged, closed, skipped, failed, fixing, verifying}, ledger: [...],
                           current: the issue with status fixing or verifying (or null), lastCheckpoint: {issueKey, superstep, at}
                           from the newest state/<night>/issues/*/checkpoints.jsonl, resumes, tokens, usd, gate: latest gate result }
   - GET /api/log?n=200 -> the last n events from runs/<night>.jsonl
   - GET /api/report    -> reports/<night>.json and the markdown text of reports/<night>.md (or 404 with a friendly JSON message)
   - Static files from dashboard/. Nothing else. Never return .env or anything outside the project.
   Latest night = the newest folder name in state/.

2. dashboard/control-room.html (+ dashboard/app.css, dashboard/control-room.js): plain HTML/CSS/JS, no framework, no build.
   Follow design/control-room.png closely: dark ink-navy (#0B1020 bg, #121A2E panels, #1F2A44 hairline borders), desk-lamp amber
   #F5B544 only for active/working, green #4ADE80 success, coral #F87171 failure, moonlight blue #8FA8D8 info. Space Grotesk
   headings, Inter body, JetBrains Mono for logs/code (Google Fonts link). 8px radius, no gradients, no shadows.
   Layout as in the image: top bar (moon mark, "Night Shift Crew", repo chip, ON SHIFT / OFF SHIFT pill with elapsed time and a pulsing
   amber dot when on shift, "checkpoint saved Ns ago"); four stat tiles (Issues picked, Fixed & merged, Rejected by gate, Skipped);
   "The crew" pipeline of four agent cards (Planner, Fixer (Tirion), Verifier, Reporter) with state badges derived from the ledger and
   log (Working card gets an amber top border); "Current job" panel with branch, file, rule, message and a checklist
   (Tirion fix, draft PR, SonarQube gate, merged) — show the PR link when there is one; right column "Run log" from /api/log with
   time, actor and message, RESUMED lines highlighted with an amber RESUMED tag, closed/failed lines in coral, merged in green;
   bottom "Crash safety" card (last checkpoint, resumes count, the sentence "If this machine dies, the crew picks up from the last
   saved step.") and "Quality gate" card (latest gate status in green/coral and its conditions).
   Fix these issues the design image has: the top nav must not wrap ("Run log" on one line, the checkpoint note must not collide with
   the tabs — drop the tabs if needed); the gate PASSED badge is green; never show a tick next to "pending".
   Poll /api/state and /api/log every 5 seconds. Empty states must look intentional ("Waiting for tonight's shift").
   Make it look great at 1440px wide for a screen recording, and stay usable at 1024px.

3. dashboard/report.html (+ dashboard/report.js): the Morning Report page, same design system, max width 880px centered, rendered
   from /api/report: header with date and shift times, the one-line summary, big numbers row (Merged, Rejected, Skipped, Crashes
   survived, Cost), then the markdown sections rendered as styled cards in the same order as the markdown ('What went wrong' first,
   coral accent; merged items with green "gate passed" badge and PR link). Write a small safe markdown renderer (headings, lists,
   links, bold, code) that escapes HTML. If no report yet: "The night shift hasn't clocked out yet."

4. test/server.test.mjs (node:test): start the server on a random port against a temp rootDir with a fake night (ledger, log,
   checkpoints, report) and check /api/state counts, /api/log ordering, /api/report, and that /.env and /../package.json are 404.

Run `npm test` until it passes. Reply with a short summary.
