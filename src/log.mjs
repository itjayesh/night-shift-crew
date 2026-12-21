// Writes JSONL and human logs for a shift night.
import fs from 'node:fs';
import path from 'node:path';

export function nightId(date = new Date()) {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return shifted.toISOString().slice(0, 10);
}

function timestamp(date = new Date()) {
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = String(Math.trunc(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${date.toISOString().slice(0, 19)}${sign}${hh}:${mm}`;
}

export function writeLog(rootDir, event) {
  const night = event.night ?? nightId();
  const runsDir = path.join(rootDir, 'runs');
  fs.mkdirSync(runsDir, { recursive: true });
  fs.appendFileSync(path.join(runsDir, `${night}.jsonl`), `${JSON.stringify({ ...event, ts: timestamp() })}\n`);
  const who = String(event.actor ?? '').padEnd(9).slice(0, 9);
  const msg = String(event.message ?? '');
  fs.appendFileSync(path.join(runsDir, `${night}.log`), `${timestamp()}  ${who} ${msg}\n`);
}
