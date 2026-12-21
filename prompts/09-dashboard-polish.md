You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives). Read src/server.mjs, everything in dashboard/, prompts/07-dashboard.md, design/stitch-prompt.md and look closely at the design image design/control-room.png.

1. BUG: static files 404. In src/server.mjs, `rel` is '/dashboard/app.css' and dashboardFile() joins it onto <root>/dashboard again,
   giving dashboard/dashboard/app.css. Fix the mapping so '/', '/report', and '/dashboard/<file>' all resolve to files directly inside
   <root>/dashboard (reject '..', reject anything not directly in that folder). Add a test that GET /dashboard/app.css returns 200
   with content-type text/css and /dashboard/control-room.js returns application/javascript.

2. Preview mode for design review: `node src/server.mjs --preview` (and npm script "dashboard:preview") serves the APIs from
   test/fixtures/preview/ instead of the real state/, runs/ and reports/ folders. Create that fixture: a night with 8 issues in the
   ledger (4 merged with PR numbers, 2 closed by the gate with realistic reasons, 1 fixing, 1 planned), 40 log events across 4 hours
   including a 'process stopped' line and a 'picked up again: ... from step 3 of 5 (open_pr), finished steps are not repeated' line,
   checkpoints.jsonl, shift.json, and a finished report (md + json). In preview mode every page shows a fixed, impossible-to-miss
   coral banner at the top: "PREVIEW DATA — not a real run". The real mode never shows sample data.

3. Make the UI genuinely beautiful and close to design/control-room.png. Rewrite dashboard/app.css properly (expect 400+ lines) and
   improve the HTML/JS so it renders every part of the design:
   - Design tokens as CSS variables: --bg #0B1020, --panel #121A2E, --panel-2 #0E1528, --line #1F2A44, --text #E6EAF5, --muted #8C97B2,
     --amber #F5B544, --green #4ADE80, --coral #F87171, --blue #8FA8D8. Fonts: Space Grotesk (headings, big numbers), Inter (UI),
     JetBrains Mono (log, code, ids). font-variant-numeric: tabular-nums for all numbers and times.
   - 1440px layout with 32px page margin, 24px gaps, 12-column grid. Panels: --panel background, 1px --line border, 8px radius, 24px
     padding, no shadows, no gradients.
   - Top bar: crescent moon icon (inline SVG, amber), "Night Shift Crew" in Space Grotesk 22px, repo chip in mono with a subtle border,
     right side: shift pill (ON SHIFT with a softly pulsing amber dot and elapsed hh:mm:ss ticking every second client-side; OFF SHIFT
     in muted), and the note "checkpoint saved 12s ago" (ticking). One line, never wraps at 1280px+.
   - Four stat tiles: label (muted, 13px), big number (Space Grotesk 44px), a small inline SVG sparkline built from the log events
     (cumulative count over the shift), and a percentage in the corner. Colors: picked blue, merged green, rejected coral, skipped muted.
   - "The crew": four agent cards in a row connected by small arrow chips. Each card: inline SVG icon, name, state badge (Idle muted,
     Working amber, Waiting blue, Done green), a one-line job description, a divider, and the current task in mono. The working card
     has a 2px amber top border and its badge pulses gently.
   - "Current job": branch chip, file path, rule id chip, the issue message, Tirion's one-line summary, and a vertical checklist with
     four steps (Tirion fix, Draft PR, SonarQube gate, Merged) using proper states: done = green check, active = amber spinner, waiting =
     hollow circle, failed = coral cross. PR link opens GitHub.
   - "Run log": mono 13px, fixed-width time column (HH:MM), actor in a small colored tag (planner blue, fixer amber, verifier green,
     reporter purple-ish #C4A7F5, crew muted), message. 'picked up again' lines get a full-width amber-tinted row with a RESUMED tag;
     'process stopped' / 'stopped by signal' lines coral; merged lines green. Auto-scrolls to the newest line unless the user scrolled up.
   - Bottom: "Crash safety" card (checkpoint dots timeline: one dot per checkpoint of the current issue, last one amber and larger,
     resumes count, the sentence "If this machine dies, the crew picks up from the last saved step.") and "Quality gate" card (big
     PASSED in green or FAILED in coral, conditions list, link to the SonarQube project
     https://sonarcloud.io/project/overview?id=<SONAR_TARGET_PROJECT> — expose sonarProject in /api/state).
   - Small header link "Morning report →" to /report.
   - Empty state (no night yet): a calm centered card with the moon, "Waiting for tonight's shift", and one line on how to start
     (npm start). Not a broken-looking page.
   - Responsive: at <1200px the log moves below the crew; at <800px everything stacks.
4. dashboard/report.html: same tokens; centered 880px; a masthead ("Good morning." in Space Grotesk 40px, date and shift window), the
   summary sentence, a big-numbers row (Merged green, Rejected coral, Skipped muted, Crashes survived amber, Cost blue), then each markdown
   section as a card: 'What went wrong' first with a coral left border, 'Merged, and safe to keep' with a green left border and a
   "gate passed" badge per item, 'Needs a human' blue, 'The night in numbers' as a compact table, and the closing line in italics.
   Link back to the Control Room. Empty state: "The night shift hasn't clocked out yet."
5. Run `npm test` until it passes. Reply with a short summary.
