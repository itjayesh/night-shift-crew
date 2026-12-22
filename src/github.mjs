// Wraps git and gh commands for branches and PRs.
import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

const defaultExec = promisify(execFileCb);

function run(execFn, cmd, args, cwd) {
  return execFn(cmd, args, { cwd });
}

function forbidMain(branch) {
  if (branch === 'main' || branch === 'master') throw new Error(`Refusing target branch: ${branch}`);
}

function ghArgs(repo, args) {
  return [...args, '--repo', repo];
}

export function createGitHub({ execFn = defaultExec, cwd, repo, baseBranch = 'main' }) {
  return {
    async ensureBranch(branch) {
      forbidMain(branch);
      const { stdout } = await run(execFn, 'git', ['branch', '--list', branch], cwd);
      if ((stdout || '').trim()) {
        await run(execFn, 'git', ['checkout', branch], cwd);
        return;
      }
      await run(execFn, 'git', ['fetch', 'origin'], cwd);
      await run(execFn, 'git', ['checkout', '-b', branch, `origin/${baseBranch}`], cwd);
    },
    async checkoutBase() {
      await run(execFn, 'git', ['checkout', baseBranch], cwd);
      await run(execFn, 'git', ['pull', '--ff-only'], cwd);
    },
    async hasCommitsAhead(branch) {
      try {
        const { stdout } = await run(execFn, 'git', ['rev-list', '--count', `origin/${baseBranch}..${branch}`], cwd);
        return Number(stdout || 0) > 0;
      } catch {
        return false;
      }
    },
    async discardChanges() {
      await run(execFn, 'git', ['checkout', '--', '.'], cwd);
      await run(execFn, 'git', ['clean', '-fd'], cwd);
    },
    async commitAll(message, issueFile = null) {
      const { stdout } = await run(execFn, 'git', ['status', '--porcelain=v1', '-z', '--untracked-files=all'], cwd);
      const entries = (stdout || '').split('\0').filter(Boolean);
      const changed = [];
      for (const entry of entries) {
        const status = entry.slice(0, 2);
        changed.push(entry.slice(3));
        if (status.startsWith('R') || status.startsWith('C')) continue;
      }
      const lockfiles = new Set(['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']);
      for (const file of changed) {
        if (lockfiles.has(path.basename(file)) && !(issueFile && path.normalize(file) === path.normalize(issueFile))) {
          await run(execFn, 'git', ['checkout', '--', file], cwd);
        }
      }
      const allowed = changed.filter((file) => !lockfiles.has(path.basename(file)) || (issueFile && path.normalize(file) === path.normalize(issueFile)));
      if (!allowed.length) return false;
      await run(execFn, 'git', ['add', '--', ...allowed], cwd);
      await run(execFn, 'git', ['commit', '-m', message], cwd);
      return true;
    },
    async pushBranch(branch, remote = 'origin') {
      forbidMain(branch);
      await run(execFn, 'git', ['push', remote, branch], cwd);
    },
    async findOrCreateDraftPr(branch, title, body) {
      forbidMain(branch);
      const listArgs = ghArgs(repo, ['pr', 'list', '--head', branch, '--state', 'open', '--json', 'number,url']);
      const { stdout: listed } = await run(execFn, 'gh', listArgs, cwd);
      const existing = JSON.parse(listed || '[]')[0];
      if (existing) return existing;
      await run(execFn, 'gh', ghArgs(repo, ['pr', 'create', '--draft', '--head', branch, '--base', baseBranch, '--title', title, '--body', body]), cwd);
      const { stdout } = await run(execFn, 'gh', listArgs, cwd);
      return JSON.parse(stdout || '[]')[0];
    },
    async markReady(pr) {
      await run(execFn, 'gh', ghArgs(repo, ['pr', 'ready', String(pr)]), cwd);
    },
    async squashMerge(pr) {
      const state = await this.prState(pr);
      if (state !== 'OPEN') return;
      await run(execFn, 'gh', ghArgs(repo, ['pr', 'merge', String(pr), '--squash', '--delete-branch']), cwd);
    },
    async closePr(pr, comment) {
      const state = await this.prState(pr);
      if (state !== 'OPEN') return;
      await run(execFn, 'gh', ghArgs(repo, ['pr', 'close', String(pr), '--comment', comment]), cwd);
    },
    async prChecks(pr) {
      try {
        const { stdout } = await run(execFn, 'gh', ghArgs(repo, ['pr', 'checks', String(pr), '--json', 'name,state,bucket']), cwd);
        return JSON.parse(stdout || '[]');
      } catch (error) {
        const stderr = String(error?.stderr || error?.message || '');
        if (stderr.includes('no checks reported')) return [];
        throw error;
      }
    },
    async prState(pr) {
      const { stdout } = await run(execFn, 'gh', ghArgs(repo, ['pr', 'view', String(pr), '--json', 'state,mergedAt,isDraft']), cwd);
      const data = JSON.parse(stdout || '{}');
      return data.state;
    },
  };
}




