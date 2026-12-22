import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { nightId, writeLog } from '../src/log.mjs';

function tempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'night-shift-log-'));
}

test('nightId and log timestamps use local date parts', () => {
  const date = new Date('2026-01-02T03:04:05.000Z');
  const rootDir = tempRoot();
  writeLog(rootDir, { night: nightId(date), actor: 'planner', message: 'hi' });
  const jsonl = fs.readFileSync(path.join(rootDir, 'runs', `${nightId(date)}.jsonl`), 'utf8').trim();
  const parsed = JSON.parse(jsonl);
  assert.equal(nightId(date), `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`);
  assert.equal(parsed.night, nightId(date));
  assert.match(parsed.ts, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
});
