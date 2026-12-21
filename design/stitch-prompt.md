# Stitch prompts — Night Shift Crew

Paste each into https://stitch.withgoogle.com (Desktop, dark mode). Generate screen 1 first, then screen 2 in the same project so it reuses the design system.

## Screen 1 — Control Room (live dashboard)

"Night Shift Crew — Control Room": a live dashboard for a team of AI agents that fixes code-quality issues in a GitHub repo overnight while the developer sleeps. Desktop, 1440px wide, dark mode.

Mood: a calm night-watch control room, not a neon hacker screen. Deep ink-navy background (#0B1020), slightly lighter panels (#121A2E), thin hairline borders (#1F2A44). One warm accent: desk-lamp amber (#F5B544), used sparingly for the active state. Success soft green (#4ADE80), failure coral (#F87171), info moonlight blue (#8FA8D8). Headings Space Grotesk, body Inter, logs and code JetBrains Mono. 8px radius, no gradients, no glassmorphism, no stock illustrations. Tiny crescent-moon mark beside the name.

Layout:
1. Top bar: moon + "Night Shift Crew", repo chip "target-repo · main", status pill "ON SHIFT · 03:42:18" with a pulsing amber dot, note "Checkpoint saved 12s ago".
2. Four stat tiles with sparklines: Issues picked 14, Fixed & merged 9, Rejected by gate 3, Skipped 2.
3. Left 2/3: "The crew" — four agent cards in a pipeline with arrows: Planner (picks SonarQube issues), Fixer (Tirion, writes the fix on a branch), Verifier (tests + SonarQube quality gate; nothing merges unless it passes), Reporter (writes the morning report). Each card: icon, name, one-line job, state badge (Idle/Working/Waiting/Done), current task, e.g. Fixer "Fixing S1854 · useless assignment in src/utils/date.js". Working card has an amber top border. Below: "Current job" panel with a red/green mono diff and a checklist (tests ✓, quality gate pending, merged ○).
4. Right 1/3: "Run log" timeline: 02:14 planner picked 14 issues · 02:41 fixer opened branch fix/S1854-date · 03:12 process stopped (plug pulled) · 03:13 resumed from checkpoint #27, no finished work repeated (highlighted, RESUMED tag) · 03:20 verifier: quality gate PASSED · 03:21 merged PR #18.
5. Bottom: "Crash safety" card (checkpoint dots timeline, "If this machine dies, the crew picks up from the last saved step.") and "Quality gate" card (PASSED, coverage 81.4%, new issues 0).

High contrast, strong hierarchy, readable in a screen recording.

## Screen 2 — Morning Report

Same design system. "Good morning. Here's what the night shift did." A readable report page, like a well-designed newspaper front page in dark mode, max width 880px centered.

1. Header: date "Wed 23 Dec · shift 21:04 → 05:12 (8h 08m)", moon mark, one-sentence headline summary: "9 fixes merged, 3 rejected by the quality gate, 1 crash survived."
2. Big numbers row: Merged 9 · Rejected 3 · Skipped 2 · Crashes survived 1 · Model cost $0.41.
3. "Merged — safe to keep": list of fix cards, each with rule id (e.g. S1854), file path, one-line plain-English explanation, PR link, small green "gate passed" badge.
4. "What went wrong (honestly)": coral-accented cards for rejected/skipped items, each with why (e.g. "Tests failed after fix — reverted, branch kept for you to look at").
5. "Needs a human": 2 items the crew didn't dare touch, with reasons.
6. "Night timeline": a horizontal strip 21:00–05:00 with dots for each merge, a red marker at the crash and a green "resumed" marker right after.
7. Footer: "The crew is off shift. Next shift starts 21:00." and links: full run log, SonarQube project, all PRs.

Warm, a little playful in copy, but scannable in 30 seconds.
