You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives).

Read SPEC.md first. Then implement ONLY these files, exactly as SPEC.md describes:

- src/config.mjs
- src/log.mjs
- src/ledger.mjs
- src/sonar.mjs
- src/github.mjs

Rules:
- Node.js 22.18+, ES modules, no new npm dependencies, no TypeScript.
- Use node:fs, node:path, node:child_process (execFile, never a shell string), global fetch.
- The night id is the local date when the shift started, format YYYY-MM-DD; export a helper for it in log.mjs.
- Timestamps in logs are ISO 8601 with the local offset (e.g. 2026-12-22T23:14:05+05:30).
- All file writes that hold state use write-to-.tmp-then-rename.
- Never log the value of any env var that contains KEY, TOKEN or SECRET.
- sonar.mjs and github.mjs take their dependencies as parameters (fetch function, exec function) with real
  defaults, so tests can pass fakes.
- github.mjs must refuse (throw) any push or merge whose target branch is main or master.
- Keep each file small and readable, with a short comment at the top saying what it is for.

Also add to package.json: "scripts": {"start": "node src/crew.mjs", "test": "node --test"}.

When done, run `node -e "import('./src/config.mjs')"` style smoke imports for each file to make sure they load, and fix any error.
Reply with a short list of what you created.
