// Talks to SonarCloud for issues, gates, and debt.
const baseUrl = 'https://sonarcloud.io';

function fail(res, path) {
  throw new Error(`Sonar request failed: ${res.status} ${path}`);
}

async function jsonOrFail(fetchFn, url, headers) {
  const res = await fetchFn(url, { headers });
  if (!res.ok) fail(res, url.pathname);
  return res.json();
}

export function createSonar({ fetchFn = fetch, token, projectKey, org }) {
  const headers = { Authorization: `Bearer ${token}` };
  return {
    async listIssues() {
      const url = new URL('/api/issues/search', baseUrl);
      url.searchParams.set('organization', org);
      url.searchParams.set('componentKeys', projectKey);
      url.searchParams.set('issueStatuses', 'OPEN,CONFIRMED');
      url.searchParams.set('ps', '100');
      const data = await jsonOrFail(fetchFn, url, headers);
      return (data.issues || []).map((issue) => ({
        key: issue.key,
        rule: issue.rule,
        severity: issue.severity,
        type: issue.type,
        file: issue.component?.split(':').slice(1).join(':'),
        line: issue.line,
        message: issue.message,
        effort: issue.effort,
      }));
    },
    async prGate(n) {
      const url = new URL('/api/qualitygates/project_status', baseUrl);
      url.searchParams.set('projectKey', projectKey);
      url.searchParams.set('pullRequest', String(n));
      const res = await fetchFn(url, { headers });
      if (res.status === 404) return { status: 'PENDING', conditions: [] };
      if (!res.ok) fail(res, url.pathname);
      const data = await res.json();
      const status = data.projectStatus?.status;
      return { status: status === 'NONE' ? 'PENDING' : status, conditions: data.projectStatus?.conditions || [] };
    },
    async debtMinutes() {
      const url = new URL('/api/measures/component', baseUrl);
      url.searchParams.set('component', projectKey);
      url.searchParams.set('metricKeys', 'sqale_index');
      const data = await jsonOrFail(fetchFn, url, headers);
      return Number(data.component?.measures?.[0]?.value || 0);
    },
  };
}
