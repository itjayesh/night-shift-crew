// Loads and validates environment config.
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const envPath = path.join(root, '.env');
const defaults = {
  MAX_ISSUES_PER_NIGHT: '12',
  NIGHT_TOKEN_CAP: '1000000',
  SHIFT_HOURS: '8',
  GATE_TIMEOUT_MIN: '20',
  TIRION_TIMEOUT_SEC: '900',
  BASE_BRANCH: 'main',
  GATE_POLL_SEC: '30',
  DRY_RUN: 'false',
};

function parseEnv(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    out[key] = value;
  }
  return out;
}

const fileEnv = fs.existsSync(envPath) ? parseEnv(fs.readFileSync(envPath, 'utf8')) : {};
const env = { ...defaults, ...fileEnv, ...process.env };
const required = ['OPENAI_API_KEY', 'OMEGA_MODEL'];
for (const key of required) if (!env[key]) throw new Error(`Missing required env var: ${key}`);
for (const key of ['SONAR_TOKEN', 'SONAR_TARGET_PROJECT', 'TARGET_REPO', 'TARGET_DIR']) {
  if (!env.DRY_RUN && !env[key]) throw new Error(`Missing required env var: ${key}`);
}

const config = Object.freeze({
  openaiApiKey: env.OPENAI_API_KEY,
  omegaModel: env.OMEGA_MODEL,
  sonarToken: env.SONAR_TOKEN,
  sonarOrg: env.SONAR_ORG,
  sonarTargetProject: env.SONAR_TARGET_PROJECT,
  targetRepo: env.TARGET_REPO,
  targetDir: env.TARGET_DIR,
  maxIssuesPerNight: Number(env.MAX_ISSUES_PER_NIGHT),
  nightTokenCap: Number(env.NIGHT_TOKEN_CAP),
  shiftHours: Number(env.SHIFT_HOURS),
  gateTimeoutMin: Number(env.GATE_TIMEOUT_MIN),
  gatePollSec: Number(env.GATE_POLL_SEC),
  tirionTimeoutSec: Number(env.TIRION_TIMEOUT_SEC),
  baseBranch: env.BASE_BRANCH,
  dryRun: String(env.DRY_RUN).toLowerCase() === 'true',
});

export default config;
export { config };
