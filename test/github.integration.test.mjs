import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { createGitHub } from '../src/github.mjs';

function tempRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'night-shift-github-'));
}

function git(args, cwd) {
  execFileSync('git', args, { cwd, stdio: 'pipe', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' } });
}

function gitText(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' } });
}

test('commitAll uses working tree changes, restores lockfiles, and can report ahead branches', async () => {
  const root = tempRoot();
  const work = path.join(root, 'work');
  fs.mkdirSync(work, { recursive: true });
  git(['init'], work);
  git(['config', 'user.email', 'tester@example.com'], work);
  git(['config', 'user.name', 'Tester'], work);
  fs.writeFileSync(path.join(work, 'file.txt'), 'one\n');
  fs.writeFileSync(path.join(work, 'yarn.lock'), 'lock-one\n');
  git(['add', 'file.txt', 'yarn.lock'], work);
  git(['commit', '-m', 'init'], work);
  git(['branch', '-M', 'main'], work);
  const github = createGitHub({ cwd: work, repo: 'x/y', baseBranch: 'main' });
  fs.writeFileSync(path.join(work, 'file.txt'), 'two\n');
  fs.writeFileSync(path.join(work, 'yarn.lock'), 'lock-two\n');
  const committed = await github.commitAll('change file', 'src/issue.js');
  assert.equal(committed, true);
  const log = gitText(['log', '--oneline', '--decorate', '-1'], work);
  assert.match(log, /change file/);
  assert.equal(fs.readFileSync(path.join(work, 'yarn.lock'), 'utf8'), 'lock-one\n');
  assert.equal(await github.hasCommitsAhead('feature'), false);

  fs.writeFileSync(path.join(work, 'file.txt'), 'three\n');
  assert.equal(await github.commitAll('noop', 'src/issue.js'), false);
});




