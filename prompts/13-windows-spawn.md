You are working in the project folder C:\Users\Jayesh\night-shift (this is the folder to change; ignore where this prompt file lives).

Verified on this machine (Node 22.18, Windows): `execFile('npm.cmd', ['test'])` throws `spawn EINVAL` (Node refuses to spawn .cmd
files without a shell since the 2024 security fix). So runTargetTests in src/workflow.mjs can never run on Windows.

1. In runTargetTests, do not spawn npm.cmd. Run npm through node itself, cross-platform:
   `execFile(process.execPath, [npmCliPath, 'test'], ...)` where npmCliPath =
   path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'); if that file does not exist (Linux installs),
   fall back to execFile('npm', ['test']). Keep the existing error/timeout handling.
2. In src/crew.mjs at startup, if process.platform is win32 and %LOCALAPPDATA%\Programs\tirion is not on PATH, prepend it, so the
   preflight and the Tirion subagent find tirion.exe. Log 'preflight: tirion found at <path>'.
3. Add a unit test for npmCliPath resolution (export a small helper `npmCommand()` that returns { command, args } and test it).

Run `npm test` until it passes. Reply with a short summary.
