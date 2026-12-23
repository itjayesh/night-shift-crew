import { runAgent } from '@future-agi/omega-core';

function stripCodeFences(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed.startsWith('```')) return trimmed;
  const firstNewline = trimmed.indexOf('\n');
  if (firstNewline < 0) return trimmed;
  const header = trimmed.slice(3, firstNewline).trim();
  const body = trimmed.slice(firstNewline + 1);
  if (header && !/^json$/i.test(header)) return trimmed;
  return body.endsWith('```') ? body.slice(0, -3).trimEnd() : trimmed;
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

function issuePriority(issue) {
  const order = new Map([['BLOCKER', 0], ['CRITICAL', 1], ['MAJOR', 2], ['MINOR', 3], ['INFO', 4]]);
  return (String(issue.file).includes('/test/') || String(issue.file).startsWith('test/') ? 50 : 0) + (order.get(issue.severity) ?? 99);
}

function fallbackPick(issues, maxIssues) {
  const byKey = new Map(issues.map((issue) => [issue.key, issue]));
  return [...issues]
    .sort((a, b) => (issuePriority(a) - issuePriority(b)) || String(a.file).localeCompare(String(b.file)))
    .slice(0, maxIssues)
    .map((item) => ({ ...byKey.get(item.key), reason: 'fallback: planner answer could not be read' }));
}

export async function planNight({ issues = [], maxIssues = 0, model, runAgentFn = runAgent } = {}) {
  const limit = Math.max(0, Number(maxIssues) || 0);
  const compact = compactIssues(issues);
  const instructions = [
    `You are the planner of an overnight crew; pick at most ${limit} issues that are small, mechanical, single-file fixes in source or test files, including style and modernisation rules; skip only issues under test/suite/ or .github/, issues that need a design decision or behaviour change that tests may not cover, and security hotspots that need a human; order picks safest first; give one short sentence per pick or skip. Include a natural-language summary with the counts. Answer only with JSON {"picked":[...],"skipped":[...],"summary":"..."}.`,
    JSON.stringify(compact),
  ].join('\n');
  try {
    const result = await runAgentFn({ name: 'Planner', instructions, model, tools: [] }, JSON.stringify(compact));
    const parsed = parseJson(result?.content ?? '');
    const allowed = new Set(issues.map((issue) => issue.key));
    const byKey = new Map(issues.map((issue) => [issue.key, issue]));
    const picked = Array.isArray(parsed?.picked) ? parsed.picked.filter((item) => allowed.has(item?.key)).slice(0, limit).map((item) => ({ ...byKey.get(item.key), reason: item.reason || 'picked by the planner as a small, safe fix' })) : [];
    const skipped = Array.isArray(parsed?.skipped) ? parsed.skipped.filter((item) => allowed.has(item?.key)).map((item) => ({ ...byKey.get(item.key), reason: item.reason })) : [];
    const summary = parsed?.summary ?? `planned ${picked.length} fixes for tonight, left ${Math.max(0, issues.length - picked.length)} for a human`;
    return { picked, skipped, summary, tokens: result?.usage?.totalTokens ?? 0, traceId: result?.traceId };
  } catch {
    const picked = fallbackPick(compact, limit);
    const pickedKeys = new Set(picked.map((item) => item.key));
    const skipped = compact.filter((issue) => !pickedKeys.has(issue.key)).map((issue) => ({ key: issue.key, reason: 'fallback: planner answer could not be read' }));
    return { picked, skipped, tokens: 5, traceId: undefined };
  }
}
