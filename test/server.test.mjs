import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '../src/server.mjs';

function tempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'night-shift-server-'));
}

function request(port, target) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: target }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8'), headers: res.headers }));
    }).on('error', reject);
  });
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
}

test('dashboard server exposes the current night and keeps paths fenced', async () => {
  const root = tempRoot();
  const night = '2026-12-22';
  fs.mkdirSync(path.join(root, 'state', night, 'issues', 'S1854'), { recursive: true });
  fs.mkdirSync(path.join(root, 'runs'), { recursive: true });
  fs.mkdirSync(path.join(root, 'reports'), { recursive: true });
  fs.mkdirSync(path.join(root, 'dashboard'), { recursive: true });
  fs.writeFileSync(path.join(root, 'dashboard', 'control-room.html'), '<!doctype html><title>room</title>');
  fs.writeFileSync(path.join(root, 'dashboard', 'report.html'), '<!doctype html><title>report</title>');
  fs.writeFileSync(path.join(root, 'dashboard', 'app.css'), 'body { color: white; }');
  fs.writeFileSync(path.join(root, 'dashboard', 'control-room.js'), 'console.log("room")');
  writeJson(path.join(root, 'state', night, 'ledger.json'), [
    { key: 'S1854', rule: 'javascript:S1854', file: 'src/a.js', line: 1, message: 'fix', status: 'verifying', branch: 'b', pr: 18, gate: { status: 'OK', conditions: [{ metricKey: 'coverage', actual: '81.4', threshold: '80' }] }, startedAt: '2026-12-22T23:00:00.000Z' },
    { key: 'S100', rule: 'javascript:S100', file: 'src/b.js', line: 4, message: 'done', status: 'merged', pr: 21 },
    { key: 'S200', rule: 'javascript:S200', file: 'src/c.js', line: 8, reason: 'SonarQube quality gate failed\nAssertionError: boom', status: 'closed' },
    { key: 'S300', status: 'skipped' },
    { key: 'S400', status: 'failed' },
  ]);
  writeJson(path.join(root, 'state', night, 'shift.json'), { startedAt: '2026-12-22T23:00:00.000Z', finishedAt: '2026-12-23T05:12:00.000Z', resumes: 2, tokens: 42, usd: 0.41, sonarProject: 'preview-project', repo: 'itjayesh/jsonschema' });
  fs.writeFileSync(path.join(root, 'state', night, 'issues', 'S1854', 'checkpoints.jsonl'), `${JSON.stringify({ phase: 'fix', superstep: 27 })}\n`);
  fs.writeFileSync(path.join(root, 'runs', `${night}.jsonl`), [
    JSON.stringify({ night, actor: 'planner', message: 'picked 14 issues', ts: '2026-12-22T23:14:05+05:30' }),
    JSON.stringify({ night, actor: 'fixer', message: 'picked up again: S1854 from step 3 of 5 (open_pr), finished steps are not repeated', ts: '2026-12-22T23:13:00+05:30' }),
    JSON.stringify({ night, actor: 'verifier', message: 'quality gate PASSED', ts: '2026-12-22T23:20:00+05:30' }),
  ].join('\n') + '\n');
  writeJson(path.join(root, 'reports', `${night}.json`), { night, startedAt: '2026-12-22T23:00:00.000Z', finishedAt: '2026-12-23T05:12:00.000Z', merged: 1, closed: 1, skipped: 1, failed: 1, crashesSurvived: 1, debtBefore: 12, debtAfter: 5, debtMinutesBurned: 7, tokens: 42, usd: 0.41, summary: 'night summary', ledger: [{ key: 'S200', rule: 'javascript:S200', file: 'src/c.js', line: 8, reason: 'tests failed after the fix\n at stack', status: 'failed' }] });
  fs.writeFileSync(path.join(root, 'reports', `${night}.md`), '# report');

  const server = createServer({ rootDir: root });
  const port = await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

  const state = await request(port, '/api/state');
  assert.equal(state.status, 200);
  const data = JSON.parse(state.body);
  assert.equal(data.counts.merged, 1);
  assert.equal(data.counts.closed, 1);
  assert.equal(data.counts.skipped, 1);
  assert.equal(data.counts.failed, 1);
  assert.equal(data.current.status, 'verifying');
  assert.equal(data.repo, 'itjayesh/jsonschema');
  assert.equal(data.sonarProject, 'preview-project');

  const log = JSON.parse((await request(port, '/api/log?n=2')).body);
  assert.equal(log[0].message.includes('picked up again'), true);

  const report = await request(port, '/api/report');
  assert.equal(report.status, 200);
  assert.match(report.body, /report/);

  const css = await request(port, '/dashboard/app.css');
  assert.equal(css.status, 200);
  assert.match(css.headers['content-type'], /^text\/css/);

  const js = await request(port, '/dashboard/control-room.js');
  assert.equal(js.status, 200);
  assert.match(js.headers['content-type'], /^application\/javascript/);

  assert.equal((await request(port, '/.env')).status, 404);
  assert.equal((await request(port, '/../package.json')).status, 404);
  assert.equal((await request(port, '/dashboard/../app.css')).status, 404);

  server.close();
});

test('preview mode serves fixture data', async () => {
  const server = createServer({ rootDir: process.cwd(), preview: true });
  const port = await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

  const state = JSON.parse((await request(port, '/api/state')).body);
  assert.equal(state.preview, true);
  assert.equal(state.counts.merged, 4);
  assert.equal(state.counts.closed, 2);
  assert.equal(state.current.key, 'S905');
  assert.equal(state.repo, 'itjayesh/jsonschema');
  assert.equal(state.sonarProject, 'itjayesh_target-repo');

  const report = JSON.parse((await request(port, '/api/report')).body);
  assert.equal(report.preview, true);
  assert.match(report.markdown, /Merged, and safe to keep/);

  server.close();
});
