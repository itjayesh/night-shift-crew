import { runAgent } from '@future-agi/omega-core';

function stripCodeFences(text) {
  return String(text ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '');
}

function parseJson(text) {
  const cleaned = stripCodeFences(text);
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  return JSON.parse(start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned);
}

function compactIssues(issues = []) {
  return issues.map((issue) => ({ key: issue.key, rule: issue.rule, type: issue.type, severity: issue.severity, file: issue.file, line: issue.line, message: issue.message }));
}

function fallbackPick(issues, maxIssues) {
  const order = new Map([['BLOCKER', 0], ['CRITICAL', 1], ['MAJOR', 2], ['MINOR', 3], ['INFO', 4]]);
  return [...issues]
    .sort((a, b) => (order.get(a.severity) ?? 99) - (order.get(b.severity) ?? 99) || String(a.file).localeCompare(String(b.file)))
    .slice(0, maxIssues)
    .map((issue) => ({ key: issue.key, reason: 'fallback: planner answer could not be read' }));
}

export async function planNight({ issues = [], maxIssues = 0, model, runAgentFn = runAgent } = {}) {
  const limit = Math.max(0, Number(maxIssues) || 0);
  const compact = compactIssues(issues);
  const instructions = [
    `You are the planner of an overnight crew; pick at most ${limit} issues that are small, low-risk and clearly fixable by changing a few lines in one file; prefer bugs and code smells with a specific line; avoid issues that need design decisions, test rewrites or touching many files; give a one-sentence reason for each pick and each skip. Answer only with JSON {"picked":[...],"skipped":[...]}.`,
    JSON.stringify(compact),
  ].join('\n');
  try {
    const result = await runAgentFn({ name: 'Planner', instructions, model, tools: [] }, JSON.stringify(compact));
    const parsed = parseJson(result?.content ?? '');
    const allowed = new Set(issues.map((issue) => issue.key));
    const picked = Array.isArray(parsed?.picked) ? parsed.picked.filter((item) => allowed.has(item?.key)).slice(0, limit).map((item) => ({ key: item.key, reason: item.reason })) : [];
    const skipped = Array.isArray(parsed?.skipped) ? parsed.skipped.filter((item) => allowed.has(item?.key)).map((item) => ({ key: item.key, reason: item.reason })) : [];
    return { picked, skipped, tokens: result?.usage?.totalTokens ?? 0, traceId: result?.traceId };
  } catch {
    const picked = fallbackPick(compact, limit);
    const pickedKeys = new Set(picked.map((item) => item.key));
    const skipped = compact.filter((issue) => !pickedKeys.has(issue.key)).map((issue) => ({ key: issue.key, reason: 'fallback: planner answer could not be read' }));
    return { picked, skipped, tokens: 5, traceId: undefined };
  }
}
