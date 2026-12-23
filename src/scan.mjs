import fs from 'node:fs';
import path from 'node:path';
import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';

const execFile = promisify(execFileCb);
const qualityGateRe = /QUALITY GATE STATUS:\s*(PASSED|FAILED)/i;
const dashboardUrlRe = /(https:\/\/sonarcloud\.io\/dashboard\?id=[^\s)]+(?:&pullRequest=\d+)?)/i;

function tokenFree(text, token) {
  return String(text || '')
    .replaceAll(String(token || ''), token ? '[redacted]' : '')
    .replace(/SONAR_TOKEN=[^\s]+/g, 'SONAR_TOKEN=[redacted]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/g, 'Bearer [redacted]');
}

function lastLines(output, token, count = 10) {
  return tokenFree(output, token).trim().split(/\r?\n/).filter(Boolean).slice(-count).join('\n');
}

function resolveNpxCommand() {
  const npmCliPath = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
  const npxCliPath = path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
  if (fs.existsSync(npxCliPath)) return { command: process.execPath, args: [npxCliPath] };
  if (fs.existsSync(npmCliPath)) return { command: process.execPath, args: [npmCliPath, 'npx'] };
  return { command: 'npx', args: [] };
}

export async function runSonarScan({ targetDir, branch, pr, baseBranch, config, execFn }) {
  const token = config?.sonarToken;
  const { command, args } = resolveNpxCommand();
  const scanArgs = [...args, '--yes', '@sonar/scan', '-Dsonar.scanner.skipJreProvisioning=true', '-Dsonar.host.url=https://sonarcloud.io', '-Dsonar.organization=' + config.sonarOrg, '-Dsonar.projectKey=' + config.sonarTargetProject, '-Dsonar.sources=.', '-Dsonar.exclusions=node_modules/**,test/suite/**', '-Dsonar.pullrequest.key=' + String(pr), '-Dsonar.pullrequest.branch=' + String(branch), '-Dsonar.pullrequest.base=' + String(baseBranch), '-Dsonar.qualitygate.wait=true', '-Dsonar.qualitygate.timeout=300'];
  const runner = execFn || execFile;
  const childEnv = { ...process.env, SONAR_TOKEN: token };
  try {
    const result = await runner(command, scanArgs, { cwd: targetDir, timeout: 10 * 60 * 1000, maxBuffer: 10 * 1024 * 1024, env: childEnv });
    const output = `${result?.stdout || ''}${result?.stderr || ''}`;
    const gateMatch = output.match(qualityGateRe);
    const urlMatch = output.match(dashboardUrlRe);
    const status = gateMatch?.[1]?.toUpperCase() === 'PASSED' ? 'OK' : gateMatch?.[1]?.toUpperCase() === 'FAILED' ? 'GATE_FAILED' : 'ERROR';
    return { status, url: urlMatch?.[1] || null, summary: lastLines(output, token) };
  } catch (error) {
    const output = `${error?.stdout || ''}${error?.stderr || ''}`;
    const gateMatch = output.match(qualityGateRe);
    const urlMatch = output.match(dashboardUrlRe);
    const status = gateMatch?.[1]?.toUpperCase() === 'FAILED' ? 'GATE_FAILED' : 'ERROR';
    return { status, url: urlMatch?.[1] || null, summary: lastLines(output, token) };
  } finally {
    fs.rmSync(path.join(targetDir, '.scannerwork'), { recursive: true, force: true });
  }
}

export async function runBranchScan({ targetDir, branch, config, execFn }) {
  const token = config?.sonarToken;
  const { command, args } = resolveNpxCommand();
  const scanArgs = [...args, '--yes', '@sonar/scan', '-Dsonar.scanner.skipJreProvisioning=true', '-Dsonar.host.url=https://sonarcloud.io', '-Dsonar.organization=' + config.sonarOrg, '-Dsonar.projectKey=' + config.sonarTargetProject, '-Dsonar.sources=.', '-Dsonar.exclusions=node_modules/**,test/suite/**', '-Dsonar.branch.name=' + String(branch)];
  const runner = execFn || execFile;
  const childEnv = { ...process.env, SONAR_TOKEN: token };
  try {
    const result = await runner(command, scanArgs, { cwd: targetDir, timeout: 10 * 60 * 1000, maxBuffer: 10 * 1024 * 1024, env: childEnv });
    const output = `${result?.stdout || ''}${result?.stderr || ''}`;
    const urlMatch = output.match(dashboardUrlRe);
    return { status: 'OK', url: urlMatch?.[1] || null, summary: lastLines(output, token) };
  } catch (error) {
    const output = `${error?.stdout || ''}${error?.stderr || ''}`;
    const urlMatch = output.match(dashboardUrlRe);
    return { status: 'ERROR', url: urlMatch?.[1] || null, summary: lastLines(output, token) };
  } finally {
    fs.rmSync(path.join(targetDir, '.scannerwork'), { recursive: true, force: true });
  }
}
