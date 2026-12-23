// Writes JSONL and human logs for a shift night.
import fs from 'node:fs';
import path from 'node:path';

export function nightId(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function timestampLocal(date = new Date()) {
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = String(Math.trunc(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}:${String(date.getSeconds()).padStart(2, '0')}${sign}${hh}:${mm}`;
}

export function writeLog(rootDir, event) {
  const night = event.night ?? nightId();
  const runsDir = path.join(rootDir, 'runs');
  fs.mkdirSync(runsDir, { recursive: true });
  fs.appendFileSync(path.join(runsDir, `${night}.jsonl`), `${JSON.stringify({ ...event, ts: timestampLocal(new Date()) })}\n`);
  const who = String(event.actor ?? '').padEnd(9).slice(0, 9);
  const msg = String(event.message ?? '');
  fs.appendFileSync(path.join(runsDir, `${night}.log`), `${timestampLocal(new Date())}  ${who} ${msg}\n`);
}
