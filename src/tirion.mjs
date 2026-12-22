import fs from 'node:fs';
import path from 'node:path';
import {
  CommandSubagentRunner,
  LocalSandbox,
  createShellSubagentProfile,
} from '@future-agi/omega-core';

function envForTirion(env) {
  const out = {};
  for (const key of ['OPENAI_API_KEY', 'TIRION_SETTINGS_PATH', 'PATH', 'SystemRoot', 'windir', 'ComSpec', 'PATHEXT', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'HOME', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramData', 'TEMP', 'TMP', 'NODE_PATH', 'npm_config_cache']) {
    if (env?.[key]) out[key] = env[key];
  }
  for (const [key, value] of Object.entries(env || {})) {
    if (key.startsWith('TIRION_VORTEX_') && value !== undefined) out[key] = value;
  }
  return out;
}

function parseFinalJson(stdout) {
  const lines = String(stdout ?? '').trim().split(/\r?\n/).filter(Boolean);
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    try {
      const value = JSON.parse(lines[i]);
      if (value && typeof value === 'object' && value.schema_version) return value;
    } catch {}
  }
  return null;
}

function usageSummary(json) {
  const session = json?.usage?.session || {};
  return {
    tokens: Number(session.input_tokens || 0) + Number(session.output_tokens || 0),
    usd: Number(session.estimated_usd_micros || 0) / 1e6,
  };
}

export async function runTirionFix({ issue, targetDir, timeoutSec, promptDir, tirionBin = 'tirion', env = process.env, runner = new CommandSubagentRunner() }) {
  fs.mkdirSync(promptDir, { recursive: true });
  const promptFile = path.join(promptDir, `${issue.key}.md`);
  const absTarget = path.resolve(targetDir);
  const prompt = [
    `you are fixing exactly one SonarQube issue in the repo at ${absTarget};`,
    `rule ${issue.rule}, file ${issue.file}, line ${issue.line}, message ${issue.message};`,
    'ONLY edit files to fix the one issue: read the file, make the smallest correct change, change nothing else, do not reformat, do not run tests, builds, or any shell command, do NOT commit, do NOT push. If the SonarQube finding looks like a false positive (for example a rule flagging intended behaviour), change nothing and reply starting with NO CHANGE: and one sentence explaining why. Otherwise reply with one line saying what changed.',
    '',
  ].join(' ');
  fs.writeFileSync(promptFile, prompt);

  const profile = createShellSubagentProfile({
    id: `tirion-fix-${issue.key}`,
    name: 'Tirion fix',
    runtime: 'shell',
    command: tirionBin,
    args: ['--cd', absTarget, '--prompt', `@${promptFile}`, '--mode', 'build', '--format', 'result-json', '--prompt-permission-mode', 'fail-on-ask', '--timeout', String(timeoutSec)],
    env: envForTirion(env),
    timeoutMs: (timeoutSec + 60) * 1000,
  });

  const sandbox = new LocalSandbox({ mode: 'local', root: absTarget, inheritEnv: false, env: envForTirion(env) });
  const result = await runner.run({ task: prompt, profile, sandbox });
  const json = parseFinalJson(result.stdout);
  const usage = usageSummary(json);
  const finalText = json?.final_text ?? '';
  const stderrLines = String(result.stderr ?? '').trim().split(/\r?\n/).filter(Boolean);
  const lastError = [...stderrLines].reverse().find((line) => line.startsWith('error:')) || '';
  const summary = finalText || lastError || result.summary || '';
  const outputText = `${result.stdout || ''}\n${result.stderr || ''}`;
  const declined = /^NO CHANGE:/.test(finalText || '') || /^NO CHANGE:/.test(result.summary || '') || /^NO CHANGE:/.test(summary) || /^NO CHANGE:/.test(outputText) || /no change to check/i.test(summary || result.summary || outputText) || /no change to check/i.test(lastError) || /no change to check/i.test(String(result.stdout ?? '')) || /no change to check/i.test(String(json?.final_text ?? ''));
  return {
    ok: json?.outcome?.status === 'completed' || (Number(json?.exit_code ?? result.exitCode) === 1 && /permission/i.test(String(result.stderr ?? ''))),
    declined,
    reason: declined ? summary.replace(/^NO CHANGE:\s*/, '') : undefined,
    summary,
    tokens: usage.tokens,
    usd: usage.usd,
    sessionId: json?.session_id ?? json?.sessionId ?? result.id,
    vortex: json?.vortex ?? json?.checks ?? null,
    exitStatus: json?.exit_code ?? result.exitCode,
  };
}
