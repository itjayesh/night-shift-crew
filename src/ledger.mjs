// Stores per-night issue ledger state safely.
import fs from 'node:fs';
import path from 'node:path';

function atomicWrite(file, data) {
  const tmp = `${file}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}

function ledgerFile(rootDir, night) {
  return path.join(rootDir, 'state', night, 'ledger.json');
}

export function loadLedger(rootDir, night) {
  const file = ledgerFile(rootDir, night);
  if (!fs.existsSync(file)) return [];
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function saveLedger(rootDir, night, ledger) {
  atomicWrite(ledgerFile(rootDir, night), `${JSON.stringify(ledger, null, 2)}\n`);
}

export function getIssue(ledger, key) {
  return ledger.find((issue) => issue.key === key);
}

export function upsertIssue(rootDir, night, issue) {
  const ledger = loadLedger(rootDir, night);
  const existing = getIssue(ledger, issue.key);
  if (existing) Object.assign(existing, issue);
  else ledger.push(issue);
  saveLedger(rootDir, night, ledger);
  return getIssue(ledger, issue.key);
}
