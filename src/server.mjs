import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import config from './config.mjs';

function readJson(file, fallback = null) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function newestNight(rootDir) {
  const stateDir = path.join(rootDir, 'state');
  if (!fs.existsSync(stateDir)) return null;
  const nights = fs.readdirSync(stateDir).filter((entry) => fs.existsSync(path.join(stateDir, entry)) && fs.statSync(path.join(stateDir, entry)).isDirectory()).sort();
  return nights.at(-1) || null;
}

function mimeType(file) {
  if (file.endsWith('.html')) return 'text/html; charset=utf-8';
  if (file.endsWith('.css')) return 'text/css; charset=utf-8';
  if (file.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (file.endsWith('.json')) return 'application/json; charset=utf-8';
  if (file.endsWith('.md')) return 'text/markdown; charset=utf-8';
  if (file.endsWith('.svg')) return 'image/svg+xml';
  return 'application/octet-stream';
}

function dataRoot(rootDir, preview) {
  return preview ? path.join(rootDir, 'test', 'fixtures', 'preview') : rootDir;
}

function loadLogLines(rootDir, night, n) {
  const file = path.join(rootDir, 'runs', `${night}.jsonl`);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).filter(Boolean).slice(-n).map((line) => JSON.parse(line));
}

function readLatestCheckpoint(rootDir, night) {
  const issuesDir = path.join(rootDir, 'state', night, 'issues');
  if (!fs.existsSync(issuesDir)) return null;
  const issueDirs = fs.readdirSync(issuesDir).map((issueKey) => {
    const history = path.join(issuesDir, issueKey, 'checkpoints.jsonl');
    return { issueKey, history, mtime: fs.existsSync(history) ? fs.statSync(history).mtimeMs : 0 };
  }).filter((item) => fs.existsSync(item.history)).sort((a, b) => b.mtime - a.mtime);
  const latest = issueDirs[0];
  if (!latest) return null;
  const lines = fs.readFileSync(latest.history, 'utf8').trim().split(/\r?\n/).filter(Boolean);
  if (!lines.length) return null;
  const last = JSON.parse(lines.at(-1));
  return { issueKey: latest.issueKey, superstep: last.superstep ?? null, at: new Date(fs.statSync(latest.history).mtimeMs).toISOString() };
}

function latestGate(ledger = []) {
  const gated = [...ledger].reverse().find((issue) => issue.gate);
  return gated?.gate ?? null;
}

function countByStatus(ledger = []) {
  const counts = { planned: 0, merged: 0, closed: 0, skipped: 0, failed: 0, fixing: 0, verifying: 0 };
  for (const item of ledger) if (counts[item.status] !== undefined) counts[item.status] += 1;
  return counts;
}

function latestLogTime(rootDir, night) {
  const latest = loadLogLines(rootDir, night, 1)[0];
  return latest?.ts ?? null;
}

function shiftFromLedger(rootDir, night, ledger, { preview = false } = {}) {
  const shift = readJson(path.join(rootDir, 'state', night, 'shift.json'), { startedAt: null, resumes: 0, tokens: 0, usd: 0 });
  const startedAt = shift.startedAt || (ledger.find((item) => item.startedAt)?.startedAt ?? null);
  const elapsedBase = preview ? latestLogTime(rootDir, night) : new Date().toISOString();
  const elapsedSec = startedAt ? Math.max(0, Math.floor((new Date(elapsedBase).getTime() - new Date(startedAt).getTime()) / 1000)) : 0;
  return { startedAt, elapsedSec, onShift: !shift.finishedAt };
}

function currentIssue(ledger = []) {
  return ledger.find((item) => item.status === 'fixing' || item.status === 'verifying') || null;
}

function readReport(rootDir, night) {
  const jsonPath = path.join(rootDir, 'reports', `${night}.json`);
  const mdPath = path.join(rootDir, 'reports', `${night}.md`);
  if (!fs.existsSync(jsonPath) || !fs.existsSync(mdPath)) return null;
  return { json: readJson(jsonPath, null), markdown: fs.readFileSync(mdPath, 'utf8') };
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers });
  res.end(JSON.stringify(body));
}

function dashboardFile(rootDir, pathname) {
  const dashboardRoot = path.resolve(rootDir, 'dashboard');
  let fileName = null;
  if (pathname === '/') fileName = 'control-room.html';
  else if (pathname === '/report') fileName = 'report.html';
  else if (pathname.startsWith('/dashboard/')) fileName = pathname.slice('/dashboard/'.length);
  if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName === '.' || fileName === '..') return null;
  const file = path.resolve(dashboardRoot, fileName);
  return file.startsWith(`${dashboardRoot}${path.sep}`) ? file : null;
}

export function createServer({ rootDir = process.cwd(), preview = false } = {}) {
  const dataDir = dataRoot(rootDir, preview);
  return http.createServer((req, res) => {
    const parsed = new URL(req.url || '/', 'http://127.0.0.1');
    const night = newestNight(dataDir);
    if (!night && parsed.pathname !== '/' && parsed.pathname !== '/api/report') {
      return send(res, 404, { error: 'Waiting for tonight\'s shift' });
    }
    if (parsed.pathname === '/api/state') {
      if (!night) return send(res, 404, { error: 'Waiting for tonight\'s shift' });
      const ledger = readJson(path.join(dataDir, 'state', night, 'ledger.json'), []);
      const shiftMeta = readJson(path.join(dataDir, 'state', night, 'shift.json'), {});
      const shift = shiftFromLedger(dataDir, night, ledger, { preview });
      return send(res, 200, {
        night,
        repo: config.targetRepo || shiftMeta.repo || ledger.find((item) => item.repo)?.repo || null,
        baseBranch: shiftMeta.baseBranch || 'main',
        shift,
        counts: countByStatus(ledger),
        ledger,
        current: currentIssue(ledger),
        lastCheckpoint: readLatestCheckpoint(dataDir, night),
        resumes: shiftMeta.resumes || 0,
        tokens: shiftMeta.tokens || 0,
        usd: shiftMeta.usd || 0,
        gate: latestGate(ledger),
        sonarProject: shiftMeta.sonarProject || config.sonarTargetProject || null,
        preview,
      });
    }
    if (parsed.pathname === '/api/log') {
      if (!night) return send(res, 404, { error: 'Waiting for tonight\'s shift' });
      const n = Math.max(1, Math.min(1000, Number(parsed.searchParams.get('n') || 200)));
      return send(res, 200, loadLogLines(dataDir, night, n));
    }
    if (parsed.pathname === '/api/report') {
      if (!night) return send(res, 404, { error: 'The night shift hasn\'t clocked out yet.' });
      const report = readReport(dataDir, night);
      if (!report) return send(res, 404, { error: 'The night shift hasn\'t clocked out yet.' });
      return send(res, 200, { ...report.json, markdown: report.markdown, preview });
    }
    const file = dashboardFile(rootDir, parsed.pathname);
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'content-type': mimeType(file) });
    res.end(fs.readFileSync(file));
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.DASHBOARD_PORT || 4600);
  const preview = process.argv.includes('--preview');
  createServer({ rootDir: process.cwd(), preview }).listen(port, '127.0.0.1');
}
