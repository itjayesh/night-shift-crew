import fs from 'node:fs';
import path from 'node:path';
import { runAgent } from '@future-agi/omega-core';

function ensureDir(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
}

function heading(title, lines) {
  return [`## ${title}`, ...lines, ''].join('\n');
}

function prLink(repo, n) {
  return repo && n ? `https://github.com/${repo}/pull/${n}` : '';
}

function cleanReason(reason) {
  return String(reason || 'no reason recorded')
    .split(/\r?\n/, 1)[0]
    .replace(/\s+at\s.*$/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

function issueLine(item, repo, includeLine = false) {
  const location = `${item.rule} in ${item.file}${includeLine && item.line ? `:${item.line}` : ''}`;
  const suffix = item.pr ? ` (${prLink(repo, item.pr)})` : '';
  return `${location}: ${cleanReason(item.reason)}${suffix}`;
}

export function buildReportData({ ledger = [], night, startedAt, finishedAt, debtBefore = 0, debtAfter = 0, tokens = 0, usd = 0, resumes = 0 }) {
  const counts = { merged: 0, closed: 0, skipped: 0, failed: 0 };
  for (const issue of ledger) counts[issue.status] = (counts[issue.status] || 0) + 1;
  return {
    night,
    startedAt,
    finishedAt,
    merged: counts.merged,
    closed: counts.closed,
    skipped: counts.skipped,
    failed: counts.failed,
    crashesSurvived: resumes,
    debtBefore: Number(debtBefore) || 0,
    debtAfter: Number(debtAfter) || 0,
    debtMinutesBurned: Math.max(0, Number(debtBefore) - Number(debtAfter)),
    tokens: Number(tokens) || 0,
    usd: Number(usd) || 0,
    ledger,
  };
}

function compactData(data) {
  return {
    night: data.night,
    startedAt: data.startedAt,
    finishedAt: data.finishedAt,
    merged: data.merged,
    closed: data.closed,
    skipped: data.skipped,
    failed: data.failed,
    crashesSurvived: data.crashesSurvived,
    debtBefore: data.debtBefore,
    debtAfter: data.debtAfter,
    debtMinutesBurned: data.debtMinutesBurned,
    tokens: data.tokens,
    usd: data.usd,
    ledger: (data.ledger || []).map((item) => ({ key: item.key, rule: item.rule, file: item.file, line: item.line, message: item.message, status: item.status, reason: item.reason, pr: item.pr })),
    planSkipped: (data.planSkipped || []).map((item) => ({ key: item.key, rule: item.rule, file: item.file, line: item.line, reason: item.reason })),
  };
}

function template(data, repo) {
  const wentWrong = data.ledger.filter((item) => ['closed', 'failed'].includes(item.status));
  const merged = data.ledger.filter((item) => item.status === 'merged');
  const plannerSkipped = (data.planSkipped || []).slice(0, 10);
  const more = Math.max(0, (data.planSkipped || []).length - plannerSkipped.length);
  const needsHuman = plannerSkipped.map((item) => `- ${issueLine(item, repo, true)}`);
  return [
    '# Good morning. Here is what the night shift did.',
    `We merged ${data.merged}, closed ${data.closed}, skipped ${data.skipped}, and failed ${data.failed} issues last night.`,
    heading('What went wrong', wentWrong.length ? wentWrong.map((item) => `- ${issueLine(item, repo)}`) : ['- Nothing went wrong.']),
    heading('Merged, and safe to keep', merged.length ? merged.map((i) => `- ${i.rule} in ${i.file}: ${i.message || 'fixed'}${i.pr ? ` (${prLink(repo, i.pr)})` : ''}`) : ['- None.']),
    heading('Needs a human', needsHuman.length ? [...needsHuman, ...(more ? [`- and ${more} more`] : [])] : ['- None.']),
    heading('The night in numbers', [`- Debt minutes burned: ${data.debtMinutesBurned} (from ${data.debtBefore || 0} to ${data.debtAfter || 0})`, `- Crashes survived: ${data.crashesSurvived}`, `- Tokens: ${data.tokens}`, `- Cost: $${Number(data.usd).toFixed(2)}`]),
    'See you tonight, coffee willing.',
  ].join('\n');
}

function hasRequiredHeadings(markdown) {
  const text = String(markdown || '');
  const first = text.indexOf('## What went wrong');
  const second = text.indexOf('## Merged, and safe to keep');
  return first >= 0 && second >= 0 && first < second;
}

export async function writeMorningReport({ data, model, runAgentFn = runAgent, rootDir }) {
  const mdPath = path.join(rootDir, 'reports', `${data.night}.md`);
  const jsonPath = path.join(rootDir, 'reports', `${data.night}.json`);
  ensureDir(mdPath);
  const compact = compactData(data);
  let markdown = template(data, data.repo);
  try {
    const result = await runAgentFn({ name: 'Reporter', instructions: 'Write the report with the exact headings and order. Never invent PRs, numbers or fixes.', model, tools: [] }, JSON.stringify(compact));
    if (hasRequiredHeadings(result?.content)) markdown = String(result.content);
  } catch {}
  fs.writeFileSync(mdPath, markdown);
  fs.writeFileSync(jsonPath, `${JSON.stringify(data, null, 2)}\n`);
  return { mdPath, jsonPath, tokens: data.tokens || 0 };
}
