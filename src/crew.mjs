import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import config from './config.mjs';
import { createGitHub } from './github.mjs';
import { createSonar } from './sonar.mjs';
import { loadLedger, saveLedger, upsertIssue } from './ledger.mjs';
import { nightId, writeLog } from './log.mjs';
import { planNight } from './planner.mjs';
import { buildReportData, writeMorningReport } from './reporter.mjs';
import { runIssue } from './workflow.mjs';
import { runTirionFix } from './tirion.mjs';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function readJson(file, fallback = null) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

function hasStop(rootDir) {
  return fs.existsSync(path.join(rootDir, 'STOP'));
}

function issueKeySet(items) {
  return new Set(items.map((item) => item.key));
}

async function defaultExec(cmd, args, opts) {
  const { execFile } = await import('node:child_process');
  return new Promise((resolve, reject) => {
    execFile(cmd, args, opts, (error, stdout, stderr) => {
      if (error) reject(Object.assign(error, { stdout, stderr }));
      else resolve({ stdout, stderr });
    });
  });
}

export async function runShift({ rootDir, config: cfg = config, deps } = {}) {
  const night = nightId(deps?.now ? new Date(deps.now()) : new Date());
  const stateDir = path.join(rootDir, 'state', night);
  const shiftFile = path.join(stateDir, 'shift.json');
  const planFile = path.join(stateDir, 'plan.json');
  const ledgerFile = path.join(stateDir, 'ledger.json');
  const now = deps?.now || (() => Date.now());
  const sleepFn = deps?.sleep || sleep;
  const exec = deps?.exec || defaultExec;
  const github = deps?.github || createGitHub({ cwd: cfg.targetDir, repo: cfg.targetRepo, baseBranch: cfg.baseBranch, execFn: exec });
  const sonar = deps?.sonar || createSonar({ token: cfg.sonarToken, projectKey: cfg.sonarTargetProject, org: cfg.sonarOrg });
  const runAgentFn = deps?.runAgentFn;
  const runTirion = deps?.runTirionFix || runTirionFix;
  const log = (actor, message, extra = {}) => writeLog(rootDir, { night, actor, message, ...extra });

  fs.mkdirSync(stateDir, { recursive: true });
  if (!fs.existsSync(shiftFile)) writeJson(shiftFile, { startedAt: new Date(now()).toISOString(), resumes: 0 });
  const shift = readJson(shiftFile, { startedAt: new Date(now()).toISOString(), resumes: 0 });
  const startedAt = new Date(shift.startedAt).getTime();

  const report = async () => {
    const ledger = loadLedger(rootDir, night);
    const data = buildReportData({ ledger, night, startedAt: shift.startedAt, finishedAt: new Date(now()).toISOString(), debtBefore: shift.debtBefore || 0, debtAfter: await sonar.debtMinutes(), tokens: shift.tokens || 0, usd: shift.usd || 0, resumes: shift.resumes || 0 });
    await writeMorningReport({ data: { ...data, repo: cfg.targetRepo }, model: cfg.omegaModel, runAgentFn, rootDir });
    log('crew', `shift over, report at reports/${night}.md`);
  };

  const stopIfNeeded = async () => {
    if (hasStop(rootDir)) {
      log('crew', 'STOP file found, ending shift');
      await report();
      return true;
    }
    return false;
  };

  log('crew', 'preflight: gh auth status');
  await exec('gh', ['auth', 'status'], { cwd: rootDir });
  if (!cfg.dryRun) {
    log('crew', 'preflight: tirion --version');
    await exec('tirion', ['--version'], { cwd: rootDir });
  }
  log('crew', 'preflight: sonar listIssues');
  await sonar.listIssues();
  if (await stopIfNeeded()) return;

  const planExists = fs.existsSync(planFile);
  let plan = planExists ? readJson(planFile) : null;
  if (planExists) {
    log('crew', 'plan already made, reusing it');
  } else {
    const issues = await sonar.listIssues();
    shift.debtBefore = await sonar.debtMinutes();
    const planned = await planNight({ issues, maxIssues: cfg.maxIssuesPerNight, model: cfg.omegaModel, runAgentFn });
    plan = { picked: planned.picked, skipped: planned.skipped, tokens: planned.tokens || 0, traceId: planned.traceId };
    writeJson(planFile, plan);
    shift.tokens = (shift.tokens || 0) + (planned.tokens || 0);
    saveLedger(rootDir, night, issues.map((issue) => ({ ...issue, status: plan.picked.some((picked) => picked.key === issue.key) ? 'planned' : 'skipped' })));
  }

  const pickedKeys = issueKeySet(plan?.picked || []);
  const plannedIssues = loadLedger(rootDir, night).filter((issue) => pickedKeys.has(issue.key));
  for (const issue of plannedIssues) {
    if (await stopIfNeeded()) return;
    if ((shift.tokens || 0) >= cfg.nightTokenCap) {
      log('crew', 'token cap reached, no new issues tonight');
      break;
    }
    const result = await runIssue({ issue, night, rootDir, deps: { github, sonar, config: cfg, log, runTirionFix: runTirion, runAgentFn } });
    shift.tokens = (shift.tokens || 0) + (result.tokens || 0);
    shift.usd = (shift.usd || 0) + (result.usd || 0);
    const current = readJson(shiftFile, shift);
    current.resumes = (current.resumes || 0) + (result.reason && String(result.reason).includes('RESUMED') ? 1 : 0);
    writeJson(shiftFile, current);
  }

  const until = startedAt + cfg.shiftHours * 60 * 60 * 1000;
  while (now() < until) {
    if (await stopIfNeeded()) return;
    const elapsed = now() - startedAt;
    const hours = Math.floor(elapsed / 3600000);
    const minutes = Math.floor((elapsed % 3600000) / 60000);
    log('crew', `on shift, ${loadLedger(rootDir, night).filter((x) => x.status === 'merged' || x.status === 'closed' || x.status === 'skipped').length}/${plan?.picked?.length || 0} issues done, ${hours}h${minutes}m elapsed`);
    await sleepFn(600000);
    if (await stopIfNeeded()) return;
  }

  await report();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runShift({ rootDir: process.cwd(), config, deps: { github: null, sonar: null, runTirionFix, runAgentFn: undefined, sleep, now: () => Date.now(), exec: defaultExec } }).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
