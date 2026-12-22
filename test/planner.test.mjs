import assert from 'node:assert/strict';
import test from 'node:test';
import { planNight } from '../src/planner.mjs';

const issues = [
  { key: 'A', rule: 'r:A', type: 'BUG', severity: 'MAJOR', file: 'b.js', line: 2, message: 'a' },
  { key: 'B', rule: 'r:B', type: 'CODE_SMELL', severity: 'BLOCKER', file: 'a.js', line: 1, message: 'b' },
  { key: 'C', rule: 'r:C', type: 'BUG', severity: 'INFO', file: 'c.js', line: 3, message: 'c' },
];

test('junk answer falls back', async () => {
  const out = await planNight({ issues, maxIssues: 2, model: 'm', runAgentFn: async () => ({ content: 'nope', usage: { totalTokens: 5 }, traceId: 't' }) });
  assert.equal(out.picked.length, 2);
  assert.equal(out.picked[0].key, 'B');
  assert.equal(out.tokens, 5);
});

test('respects maxIssues and drops unknown keys', async () => {
  const out = await planNight({
    issues,
    maxIssues: 1,
    model: 'm',
    runAgentFn: async () => ({ content: JSON.stringify({ picked: [{ key: 'A', reason: 'ok' }, { key: 'NOPE', reason: 'x' }], skipped: [{ key: 'Z', reason: 'bad' }] }), usage: { totalTokens: 9 } }),
  });
  assert.deepEqual(out.picked, [{ key: 'A', rule: 'r:A', type: 'BUG', severity: 'MAJOR', file: 'b.js', line: 2, message: 'a', reason: 'ok' }]);
  assert.deepEqual(out.skipped, []);
  assert.equal(out.tokens, 9);
});

test('planner restores full issue fields from minimal agent answers', async () => {
  const out = await planNight({
    issues,
    maxIssues: 1,
    model: 'm',
    runAgentFn: async () => ({ content: JSON.stringify({ picked: [{ key: 'A', reason: 'ok' }], skipped: [] }), usage: { totalTokens: 9 } }),
  });
  assert.equal(out.picked[0].rule, 'r:A');
  assert.equal(out.picked[0].file, 'b.js');
  assert.equal(out.picked[0].line, 2);
  assert.equal(out.picked[0].message, 'a');
});
