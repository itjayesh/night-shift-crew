You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives).
Read the whole repo first (src/, test/, dashboard/, scripts/, prompts/, runs/trial-*/ logs and reports, SPEC.md, package.json).

Rewrite README.md as a judge-friendly hackathon README for "Night Shift Crew" (WeMakeDevs Night Shift, Dec 2026). Plain clear English,
no emojis, no marketing fluff, and NEVER claim results that are not in the repo. Sections in this order:

1. Title + one-line pitch: a crew of AI agents that pays down tech debt overnight, and nothing merges unless SonarQube says it is safe.
   Under it: links to the target fork https://github.com/itjayesh/jsonschema , its SonarQube Cloud project
   https://sonarcloud.io/project/overview?id=itjayesh_jsonschema , and this repo's SonarQube project
   https://sonarcloud.io/project/overview?id=itjayesh_night-shift-crew . Leave a placeholder line '<!-- demo video link -->'.
2. "What happens at night": a mermaid flowchart of the 7 steps per issue (prepare_branch -> tirion_fix -> run_tests -> open_pr ->
   sonar_scan -> wait_gate -> decide: merge / close / skip) plus Planner before and Reporter after; one short paragraph per agent:
   Planner (Omega agent), Fixer (Tirion headless, supervised by Omega as a CLI subagent, edits only), Verifier (runs the 2,764
   target tests, opens a draft PR, runs the SonarQube scanner on the PR, merges only when the quality gate passes), Reporter (Omega
   agent, morning report with what went wrong first).
3. "Proof it works": a table of real evidence from this repo: the merged PR https://github.com/itjayesh/jsonschema/pull/2 (gate
   passed https://sonarcloud.io/dashboard?id=itjayesh_jsonschema&pullRequest=2), PR #1 gate passed, the trial run logs in
   runs/trial-1 .. trial-6 and what each trial found and fixed (read the logs and the prompts/ files to get this right), and a
   placeholder row for the official overnight run log runs/<date>.log (6+ hours) and the pull-the-plug test.
4. "How each tool is used" table: Feature | Where | Proof — rows for Tirion headless fixer (src/tirion.mjs), Tirion as the build tool
   for this whole repo (prompts/01..NN and runs/build/*.json session results), Omega durable checkpointed workflow (src/workflow.mjs),
   Omega CLI-subagent supervision of Tirion (CommandSubagentRunner + LocalSandbox in src/tirion.mjs), Omega agents runAgent (planner,
   reporter), SonarQube issues API (planner input), SonarQube scanner per PR + quality gate API (src/scan.mjs, src/sonar.mjs),
   SonarQube quality gate on this repo.
5. "Crash safety (pull the plug)": how checkpoints work (state/<night>/issues/<key>/checkpoint.json written before the next step),
   what the 'picked up again: ... from step X of 7' log line means, and how to try it (start, kill the window mid-issue, start again).
6. "Safety rails": draft PRs, never pushes to main/master (code refuses), tests + gate before merge, Tirion can only edit (no shell),
   fail-on-ask, STOP file kill switch, nightly token cap, lockfiles never committed, secrets only in .env and never logged.
7. "Run it": prerequisites (Node 22.18+, Java 17+ for the SonarQube scanner, gh logged in, Tirion installed, OpenAI key, SonarQube Cloud
   token), .env keys (list them from src/config.mjs, with no values), commands: npm install, npm test, npm start, npm run dashboard,
   npm run dashboard:preview, and scripts/shift-detached.ps1 for an unattended Windows run.
8. "Dashboard": what the Control Room and Morning Report pages show; screenshots placeholder '<!-- screenshots -->'.
9. "Honest limits": SonarQube automatic analysis never analysed our PRs, so the crew runs the scanner itself; the Windows-specific
   workarounds (npm via node, env passthrough); the planner is deliberately conservative; known rough edges you see in the code.
10. "Built with": Tirion (main build tool: every file in src/, test/, dashboard/ was written by Tirion from the prompts in prompts/),
    Omega, SonarQube Cloud. "Other AI tools used": Claude Code (planning, specs/prompts, code review, debugging, running trials),
    Google Stitch (dashboard design mock-up in design/). License: MIT.

Write it now. Do not change any other file. Do not commit. Reply in one line.
