You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives). Read dashboard/*, src/server.mjs and compare with design/control-room.png.

A screenshot review of `npm run dashboard:preview` at 1440px found these problems. Fix every one:

1. Both pages: a large EMPTY panel (about 150px tall) sits above the stat tiles / big-numbers row. Remove it (probably the stats
   wrapper is styled as a panel or a sparkline container renders empty). The tiles must sit directly under the top bar.
2. "The crew" agent cards are cramped and uneven: the cards have different heights and vertical offsets, titles wrap
   ("Fixer (Tirion)" on two lines), badges sit under the title and push content down, and the description wraps to 4 short lines.
   Fix: the crew panel spans 8 of 12 columns; the four cards are an equal-width CSS grid (grid-template-columns: repeat(4, 1fr)
   with the arrow chips absolutely positioned between cards, or a 7-column grid card/arrow/card...), all cards align-items: stretch
   to equal height and start at the same top; title row = icon + name on one line (white-space: nowrap, 16px), badge on its own
   line under the name only if it cannot fit; description 14px max 3 lines; the bottom task area in mono 12px pinned to the card
   bottom (margin-top: auto in a flex column).
3. Shift pill: show a small pulsing amber dot before "ON SHIFT" (CSS animation, respects prefers-reduced-motion) and format as
   "ON SHIFT · 04:12:33". Elapsed comes from shift.startedAt (in preview mode compute it from the fixture's startedAt relative to the
   fixture's last log time so it shows a realistic value, not 00:00:01).
4. Run log rows are too tall: each entry is a separate boxed card with big padding. Make it a compact list like a terminal:
   one row per event, 8px vertical padding, hairline separators, time column 48px, actor tag fixed width 72px, message wraps under
   itself. Only the RESUMED row gets the amber-tinted background + amber left border; merged rows a thin green left border; closed/
   failed/stopped a thin coral left border. The log panel has a fixed height matching the crew + current job column and scrolls
   internally; it opens scrolled to the newest line.
5. Current job: put the four or five checklist steps in a horizontal stepper on wide screens (icons connected by a line, labels
   under), keep the details table on the left. Make 'Status fixing' a colored badge.
6. Report page: section headings ('What went wrong' etc.) should be Space Grotesk 20px; the 'gate passed' badge sits inline after the
   PR link on the same line (no wrapping onto its own line); bullets get 10px vertical rhythm.
7. Keep everything else. Do not add sample data to real mode.

Run `npm test` until it passes. Reply with a short summary.
