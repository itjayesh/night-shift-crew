import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import config from './config.mjs';
import { createGitHub } from './github.mjs';
import { createSonar } from './sonar.mjs';
import { loadLedger, saveLedger, upsertIssue } from './ledger.mjs';
import { nightId, writeLog, timestampLocal } from './log.mjs';
import { planNight } from './planner.mjs';
import { buildReportData, writeMorningReport } from './reporter.mjs';
import { runBranchScan } from './scan.mjs';
import { runIssue, safeKey } from './workflow.mjs';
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

function shiftFileFor(rootDir, night) {
  return path.join(rootDir, 'state', night, 'shift.json');
}

function issueCheckpointFile(rootDir, night, issueKey) {
  return path.join(rootDir, 'state', night, 'issues', safeKey(issueKey), 'checkpoint.json');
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
  const now = deps?.now || (() => Date.now());
  if (process.platform === 'win32') {
    const tirionDir = path.join(process.env.LOCALAPPDATA || '', 'Programs', 'tirion');
    if (tirionDir && !process.env.PATH?.split(path.delimiter).includes(tirionDir)) {
      process.env.PATH = `${tirionDir}${path.delimiter}${process.env.PATH || ''}`;
    }
  }
  const currentNow = () => now();
  const currentDate = new Date(currentNow());
  let night = nightId(currentDate);
  let stateDir = path.join(rootDir, 'state', night);
  let shiftFile = shiftFileFor(rootDir, night);
  const planFile = path.join(stateDir, 'plan.json');
  const sleepFn = deps?.sleep || sleep;
  const exec = deps?.exec || defaultExec;
  const github = deps?.github || createGitHub({ cwd: cfg.targetDir, repo: cfg.targetRepo, baseBranch: cfg.baseBranch, execFn: exec });
  const sonar = deps?.sonar || createSonar({ token: cfg.sonarToken, projectKey: cfg.sonarTargetProject, org: cfg.sonarOrg });
  const runAgentFn = deps?.runAgentFn;
  const runTirion = deps?.runTirionFix || runTirionFix;
  const log = (actor, message, extra = {}) => writeLog(rootDir, { night, actor, message, ...extra });

  fs.mkdirSync(path.join(rootDir, 'state'), { recursive: true });
  const nights = fs.existsSync(path.join(rootDir, 'state')) ? fs.readdirSync(path.join(rootDir, 'state')).filter((entry) => fs.existsSync(path.join(rootDir, 'state', entry, 'shift.json'))) : [];
  const candidates = nights.map((entry) => ({ night: entry, shift: readJson(path.join(rootDir, 'state', entry, 'shift.json')) })).filter(({ shift }) => shift && !shift.finishedAt);
  candidates.sort((a, b) => new Date(b.shift.startedAt).getTime() - new Date(a.shift.startedAt).getTime());
  const active = candidates.find(({ shift }) => currentNow() - new Date(shift.startedAt).getTime() < cfg.shiftHours * 60 * 60 * 1000);
  if (active) {
    night = active.night;
    stateDir = path.join(rootDir, 'state', night);
    shiftFile = shiftFileFor(rootDir, night);
    log('crew', `continuing the shift that started at ${timestampLocal(new Date(active.shift.startedAt))}`);
  }
  fs.mkdirSync(stateDir, { recursive: true });
  const initialShift = readJson(shiftFile, null) || { startedAt: new Date(currentNow()).toISOString(), resumes: 0 };
  if (!fs.existsSync(shiftFile)) writeJson(shiftFile, initialShift);
  const shift = initialShift;
  process.env.OPENAI_API_KEY ||= cfg.openaiApiKey;
  process.env.TIRION_SETTINGS_PATH ||= path.join(rootDir, 'config', 'tirion-settings.toml');
  const startedAt = new Date(shift.startedAt).getTime();

  const report = async () => {
    const ledger = loadLedger(rootDir, night);
    const mergedCount = ledger.filter((item) => item.status === 'merged').length;
    let debtAfter = await sonar.debtMinutes();
    if (mergedCount > 0) {
      await github.checkoutBase();
      await github.pullBase();
      await runBranchScan({ targetDir: cfg.targetDir, branch: cfg.baseBranch, config: cfg });
      log('reporter', `SonarQube re-analysed ${cfg.baseBranch} after the merges`);
      const deadline = Date.now() + 3 * 60 * 1000;
      while (Date.now() < deadline) {
        debtAfter = await sonar.debtMinutes();
        if (debtAfter !== shift.debtBefore) break;
        await sleepFn(5000);
      }
    }
    const data = buildReportData({ ledger, night, startedAt: shift.startedAt, finishedAt: new Date(now()).toISOString(), debtBefore: shift.debtBefore || 0, debtAfter, tokens: shift.tokens || 0, usd: shift.usd || 0, resumes: shift.resumes || 0, planSkipped: loadLedger(rootDir, night).filter((item) => item.status === 'planner-skipped') });
    await writeMorningReport({ data: { ...data, repo: cfg.targetRepo }, model: cfg.omegaModel, runAgentFn, rootDir });
    shift.finishedAt = data.finishedAt;
    writeJson(shiftFile, shift);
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
    log('crew', `preflight: tirion found at ${path.join(process.env.LOCALAPPDATA || '', 'Programs', 'tirion', 'tirion.exe')}`);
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
    log('planner', `looked at ${issues.length} open SonarQube issues`);
    const planned = await planNight({ issues, maxIssues: cfg.maxIssuesPerNight, model: cfg.omegaModel, runAgentFn });
    plan = { picked: planned.picked, skipped: planned.skipped, summary: planned.summary, tokens: planned.tokens || 0, traceId: planned.traceId };
    writeJson(planFile, plan);
    shift.tokens = (shift.tokens || 0) + (planned.tokens || 0);
    writeJson(shiftFile, shift);
    for (const issue of planned.picked) log('planner', `picked ${issue.rule} in ${issue.file}:${issue.line} — ${issue.reason}`);
    if (planned.summary) log('planner', planned.summary);
    log('planner', `planned ${planned.picked.length} fixes for tonight, left ${planned.skipped.length} for a human`);
    saveLedger(rootDir, night, [...planned.picked.map((issue) => ({ key: issue.key, rule: issue.rule, severity: issue.severity, type: issue.type, file: issue.file, line: issue.line, message: issue.message, effort: issue.effort, reason: issue.reason, status: 'planned' })), ...planned.skipped.map((issue) => ({ key: issue.key, rule: issue.rule, severity: issue.severity, type: issue.type, file: issue.file, line: issue.line, message: issue.message, effort: issue.effort, reason: issue.reason, status: 'planner-skipped' }))]);
  }

  const finishedNotice = loadLedger(rootDir, night).filter((x) => ['merged', 'closed', 'failed'].includes(x.status)).length;
  if (finishedNotice) log('crew', `skipping ${finishedNotice} finished issues from earlier in this shift`);
  const plannedIssues = loadLedger(rootDir, night).filter((issue) => ['planned', 'fixing', 'verifying'].includes(issue.status)).sort((a, b) => { const aInterrupted = a.status === 'fixing' || a.status === 'verifying'; const bInterrupted = b.status === 'fixing' || b.status === 'verifying'; return Number(bInterrupted) - Number(aInterrupted); });
  for (const issue of plannedIssues) {
    if (await stopIfNeeded()) return;
    if ((shift.tokens || 0) >= cfg.nightTokenCap) {
      log('crew', 'token cap reached, no new issues tonight');
      break;
    }
    const checkpointFile = issueCheckpointFile(rootDir, night, issue.key);
    if (fs.existsSync(checkpointFile) && !issue.finishedAt) {
      shift.resumes = (shift.resumes || 0) + 1;
      writeJson(shiftFile, shift);
    }
    const result = await runIssue({ issue, night, rootDir, deps: { github, sonar, config: cfg, log, runTirionFix: runTirion, runAgentFn } });
    shift.tokens = (shift.tokens || 0) + (result.tokens || 0);
    shift.usd = (shift.usd || 0) + (result.usd || 0);
    writeJson(shiftFile, shift);
  }

  const until = startedAt + cfg.shiftHours * 60 * 60 * 1000;
  let nextRefresh = now() + 30 * 60 * 1000;
  while (now() < until) {
    if (await stopIfNeeded()) return;
    if (now() >= nextRefresh) {
      const freshIssues = await sonar.listIssues();
      const used = new Set(loadLedger(rootDir, night).map((item) => item.key));
      const remaining = freshIssues.filter((item) => !used.has(item.key));
      if (remaining.length) {
        const planned = await planNight({ issues: remaining, maxIssues: cfg.maxIssuesPerNight, model: cfg.omegaModel, runAgentFn });
        if (planned.picked.length) {
          plan.picked.push(...planned.picked);
          plan.skipped.push(...planned.skipped);
          if (planned.summary) plan.summary = planned.summary;
          writeJson(planFile, plan);
          saveLedger(rootDir, night, [...loadLedger(rootDir, night).filter((item) => item.status !== 'planned'), ...planned.picked.map((issue) => ({ key: issue.key, rule: issue.rule, severity: issue.severity, type: issue.type, file: issue.file, line: issue.line, message: issue.message, effort: issue.effort, reason: issue.reason, status: 'planned' })), ...planned.skipped.map((issue) => ({ key: issue.key, rule: issue.rule, severity: issue.severity, type: issue.type, file: issue.file, line: issue.line, message: issue.message, effort: issue.effort, reason: issue.reason, status: 'planner-skipped' }))]);
          log('crew', `planned ${planned.picked.length} more issues from a fresh wave`);
          for (const issue of planned.picked) {
            if ((shift.tokens || 0) >= cfg.nightTokenCap) break;
            const result = await runIssue({ issue, night, rootDir, deps: { github, sonar, config: cfg, log, runTirionFix: runTirion, runAgentFn } });
            shift.tokens = (shift.tokens || 0) + (result.tokens || 0);
            shift.usd = (shift.usd || 0) + (result.usd || 0);
            writeJson(shiftFile, shift);
          }
        }
      }
      nextRefresh = now() + 30 * 60 * 1000;
    }
    const elapsed = now() - startedAt;
    const hours = Math.floor(elapsed / 3600000);
    const minutes = Math.floor((elapsed % 3600000) / 60000);
    log('crew', `on shift, ${loadLedger(rootDir, night).filter((x) => x.status === 'merged' || x.status === 'closed' || x.status === 'failed').length}/${plan?.picked?.length || 0} issues done, ${hours}h${minutes}m elapsed`);
    await sleepFn(600000);
    if (await stopIfNeeded()) return;
  }

  await report();
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stop = async (name) => {
    console.log(`stopped by signal ${name}; checkpoints are saved, next start resumes`);
    process.exit(130);
  };
  process.on('SIGINT', () => {
    void stop('SIGINT').catch((error) => {
      console.error(error);
      process.exit(1);
    });
  });
  process.on('SIGTERM', () => {
    void stop('SIGTERM').catch((error) => {
      console.error(error);
      process.exit(1);
    });
  });
  void runShift({ rootDir: process.cwd(), config, deps: { github: null, sonar: null, runTirionFix, runAgentFn: undefined, sleep, now: () => Date.now(), exec: defaultExec } }).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
