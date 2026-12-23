const $ = (id) => document.getElementById(id);

const state = {
  data: null,
  log: [],
  elapsedTimer: null,
  checkpointTimer: null,
  pollTimer: null,
  logPinnedBottom: true,
};

const actorTone = {
  planner: 'planner',
  fixer: 'fixer',
  verifier: 'verifier',
  reporter: 'reporter',
  crew: 'crew',
};

function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function clear(node) {
  node.replaceChildren();
  return node;
}

function appendIcon(container, svg) {
  const template = document.createElement('template');
  template.innerHTML = svg;
  container.append(template.content.cloneNode(true));
}

function safeHref(url) {
  if (!url) return '#';
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '#';
  } catch {
    return '#';
  }
}

function fmtElapsed(totalSeconds) {
  const seconds = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = String(Math.floor(seconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  const secs = String(seconds % 60).padStart(2, '0');
  return `${hours}:${minutes}:${secs}`;
}

function fmtAgo(iso) {
  if (!iso) return '--s ago';
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ago`;
}

function fmtClock(iso) {
  if (!iso) return '--:--';
  const date = new Date(iso);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function trimMessage(text, max = 80) {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!clean) return 'Waiting for tonight\'s shift';
  return clean.length > max ? `${clean.slice(0, Math.max(0, max - 1)).trimEnd()}…` : clean;
}

function latestActorMessages(log = []) {
  const latest = {};
  for (const item of log) {
    if (!item?.actor || latest[item.actor]) continue;
    latest[item.actor] = item.message || '';
  }
  return latest;
}

function latestDecision(ledger = []) {
  return [...ledger].reverse().find((item) => item?.status === 'merged' || (item?.status === 'closed' && /^SonarQube quality gate failed/i.test(item.reason || ''))) || null;
}

function elapsedInfo(shift = {}) {
  const startedAt = shift?.startedAt ? new Date(shift.startedAt).getTime() : NaN;
  const finishedAt = shift?.finishedAt ? new Date(shift.finishedAt).getTime() : NaN;
  if (!Number.isFinite(startedAt)) return { onShift: false, elapsedSec: 0 };
  const end = Number.isFinite(finishedAt) ? finishedAt : Date.now();
  return {
    onShift: !Number.isFinite(finishedAt),
    elapsedSec: Math.max(0, Math.floor((end - startedAt) / 1000)),
  };
}

function pct(value, total) {
  if (!total) return '0%';
  return `${((value / total) * 100).toFixed(1)}%`;
}


function statCards(data) {
  const total = data.ledger.length;
  return [
    { label: 'Issues picked', value: total, pct: pct(total, Math.max(total, 1)), tone: 'blue' },
    { label: 'Fixed & merged', value: data.counts.merged, pct: pct(data.counts.merged, total), tone: 'green' },
    { label: 'Rejected by gate', value: data.counts.closed, pct: pct(data.counts.closed, total), tone: 'coral' },
    { label: 'Skipped', value: data.counts.skipped + data.counts.failed, pct: pct(data.counts.skipped + data.counts.failed, total), tone: 'muted' },
  ];
}

function renderStats(data) {
  const root = clear($('stats'));
  for (const card of statCards(data)) {
    const article = el('article', `stat-card tone-${card.tone}`);
    const topline = el('div', 'stat-topline');
    topline.append(el('p', 'stat-label', card.label), el('p', 'stat-pct mono', card.pct));
    const bottomline = el('div', 'stat-bottomline');
    bottomline.append(el('p', 'stat-value', String(card.value)));
    article.append(topline, bottomline);
    root.append(article);
  }
}

function crewState(data) {
  const current = data.current;
  const hasMerged = data.counts.merged > 0;
  const messages = latestActorMessages(state.log);
  return [
    {
      name: 'Planner',
      tone: current ? 'done' : 'idle',
      state: current ? 'Done' : 'Idle',
      job: 'Reads SonarQube issues, picks tonight\'s list',
      task: messages.planner ? trimMessage(messages.planner) : `${data.ledger.length ? `Picked ${data.ledger.length} issues from ${data.baseBranch}` : 'Waiting for tonight\'s shift'}`,
      icon: '<svg viewBox="0 0 24 24"><path d="M7 4h10a2 2 0 0 1 2 2v14H5V6a2 2 0 0 1 2-2Z"/><path d="M9 2v4M15 2v4M8 10h8M8 14h8M8 18h5"/></svg>'
    },
    {
      name: 'Fixer (Tirion)',
      tone: current?.status === 'fixing' ? 'working' : hasMerged ? 'done' : 'idle',
      state: current?.status === 'fixing' ? 'Working' : hasMerged ? 'Done' : 'Idle',
      job: 'Writes the fix on a branch',
      task: messages.fixer ? trimMessage(messages.fixer) : current ? `${current.status === 'fixing' ? 'Fixing' : 'Last touch'} ${current.rule || current.key} · ${current.file || 'repo files'}` : 'Waiting for tonight\'s shift',
      icon: '<svg viewBox="0 0 24 24"><path d="m14 7 3-3 3 3-3 3"/><path d="M11 10 4 17v3h3l7-7"/><path d="m13 8 3 3"/></svg>'
    },
    {
      name: 'Verifier',
      tone: current?.status === 'verifying' ? 'working' : current ? 'waiting' : 'idle',
      state: current?.status === 'verifying' ? 'Working' : current ? 'Waiting' : 'Idle',
      job: 'Runs tests + SonarQube quality gate',
      task: messages.verifier ? trimMessage(messages.verifier) : data.gate ? `${data.gate.status === 'OK' ? 'Latest gate passed' : 'Latest gate failed'} · ${data.gate.conditions?.[0]?.metricKey || 'awaiting details'}` : 'Queued for the next PR',
      icon: '<svg viewBox="0 0 24 24"><path d="M12 3 5 6v6c0 5 3.4 8.7 7 9 3.6-.3 7-4 7-9V6l-7-3Z"/><path d="m9 12 2 2 4-4"/></svg>'
    },
    {
      name: 'Reporter',
      tone: !data.shift.onShift && hasMerged ? 'done' : current ? 'waiting' : 'idle',
      state: !data.shift.onShift && hasMerged ? 'Done' : current ? 'Waiting' : 'Idle',
      job: 'Writes the morning report',
      task: trimMessage(messages.crew || messages.reporter || (data.shift.onShift ? 'Standing by for a finished shift' : 'Clocked out with the final report')),
      icon: '<svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v6h5"/><path d="M10 13h6M10 17h6"/></svg>'
    },
  ];
}

function renderCrew(data) {
  const items = crewState(data);
  const root = clear($('crew'));
  items.forEach((card, index) => {
    const article = el('article', `crew-card ${card.tone === 'working' ? 'working' : ''}`.trim());
    const head = el('div', 'crew-card-head');
    const titleRow = el('div', 'crew-title-row');
    const icon = el('div', 'crew-icon');
    appendIcon(icon, card.icon);
    titleRow.append(icon, el('h3', '', card.name));
    head.append(titleRow, el('span', `state-badge ${card.tone}`, card.state));
    article.append(head, el('p', 'crew-job', card.job), el('div', 'crew-divider'), el('p', 'crew-task mono', card.task));
    if (index < items.length - 1) {
      const arrow = el('div', 'crew-arrow mono', '→');
      arrow.setAttribute('aria-hidden', 'true');
      article.append(arrow);
    }
    root.append(article);
  });
}

function checklistState(data) {
  const current = data.current;
  const gateOk = current?.gate?.status === 'OK' || data.gate?.status === 'OK';
  const merged = current?.status === 'merged';
  const failed = current?.status === 'closed' || current?.status === 'failed';
  return [
    { label: 'Tirion fix', state: current ? 'done' : 'waiting' },
    { label: 'Draft PR', state: current?.pr ? 'done' : current ? 'active' : 'waiting' },
    { label: 'SonarQube gate', state: failed ? 'failed' : gateOk ? 'done' : current?.pr ? 'active' : 'waiting' },
    { label: 'Merged', state: failed ? 'failed' : merged ? 'done' : 'waiting' },
  ];
}

function renderCurrentJob(data) {
  const current = data.current;
  const root = $('current-job');
  if (!current) {
    clear(root);
    return;
  }
  const prLink = current.pr ? `https://github.com/${data.repo}/pull/${current.pr}` : null;
  clear(root);
  const headerRow = el('div', 'current-header-row');
  const chipRow = el('div', 'chip-row');
  chipRow.append(
    el('span', 'code-chip mono', current.branch || 'no branch yet'),
    el('span', 'code-chip mono', current.file || 'repo'),
    el('span', 'code-chip mono', current.rule || current.key),
  );
  headerRow.append(chipRow);
  if (prLink) {
    const link = el('a', 'pr-link mono', `PR #${current.pr}`);
    link.setAttribute('href', safeHref(prLink));
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noreferrer');
    headerRow.append(link);
  }
  const layout = el('div', 'current-layout');
  const meta = el('div', 'current-meta');
  const issuePair = el('div', 'meta-pair');
  issuePair.append(el('span', 'meta-label', 'Issue'), el('span', 'mono', current.key || '—'));
  const linePair = el('div', 'meta-pair');
  linePair.append(el('span', 'meta-label', 'Line'), el('span', 'mono', String(current.line ?? '—')));
  const statusPair = el('div', 'meta-pair');
  statusPair.append(el('span', 'meta-label', 'Status'));
  const badge = el('span', `job-status-badge ${current.status || 'idle'}`, current.status || 'idle');
  statusPair.append(badge);
  meta.append(issuePair, linePair, statusPair);
  const checklist = el('div', 'checklist');
  checklist.setAttribute('aria-label', 'Current issue progress');
  checklistState(data).forEach((item, index, items) => {
    const step = el('div', `check-step ${item.state}`);
    const icon = el('span', `check-icon ${item.state}`);
    if (item.state === 'done') icon.textContent = '✓';
    if (item.state === 'failed') icon.textContent = '×';
    step.append(icon);
    if (index < items.length - 1) {
      const line = el('span', 'check-step-line');
      line.setAttribute('aria-hidden', 'true');
      step.append(line);
    }
    step.append(el('span', 'check-label', item.label));
    checklist.append(step);
  });
  layout.append(meta, checklist);
  root.append(
    headerRow,
    el('p', 'issue-message', current.message || 'No issue details yet.'),
    el('p', 'issue-summary', current.summary || 'Tirion is moving the current issue forward one safe step at a time.'),
    layout,
  );
}

function logClass(item) {
  const message = item.message || '';
  if (/picked up again:/i.test(message)) return 'resumed';
  if (/closed PR|gate FAILED|process stopped|stopped by signal|failed/i.test(message)) return 'stopped';
  if (/merged PR|PASSED/i.test(message)) return 'good';
  return '';
}

function renderLog(log) {
  const root = $('log');
  clear(root);
  for (const item of log.slice(0, 60)) {
    const article = el('article', `log-row ${logClass(item)}`.trim());
    article.append(el('div', 'log-time mono', fmtClock(item.ts)));
    article.append(el('div', `actor-tag ${actorTone[item.actor] || 'crew'} mono`, item.actor || 'crew'));
    const wrap = el('div', 'log-message-wrap');
    if (/picked up again:/i.test(item.message || '')) wrap.append(el('span', 'resume-tag mono', 'RESUMED'));
    wrap.append(el('p', 'log-message', item.message || ''));
    article.append(wrap);
    root.append(article);
  }
  root.scrollTop = 0;
}

function checkpointDots(data) {
  const points = Math.max(1, Number(data.lastCheckpoint?.superstep || 0));
  const offset = Math.max(1, points - 3);
  return Array.from({ length: 4 }, (_, index) => {
    const step = offset + index;
    const active = step === points;
    const node = el('div', `checkpoint-node ${active ? 'active' : ''}`.trim());
    node.append(el('span', 'checkpoint-dot'), el('span', 'checkpoint-label mono', `#${step}`));
    return node;
  });
}

function renderCrash(data) {
  const root = clear($('crash'));
  const topline = el('div', 'crash-topline');
  topline.append(el('p', 'crash-sentence', 'If this machine dies, the crew picks up from the last saved step.'));
  topline.append(el('p', 'mono crash-resumes', `resumes ${data.resumes}`));
  const checkpointLine = el('div', 'checkpoint-line');
  checkpointLine.append(...checkpointDots(data));
  root.append(topline, checkpointLine, el('p', 'checkpoint-detail mono', data.lastCheckpoint ? `${data.lastCheckpoint.issueKey} · step ${data.lastCheckpoint.superstep}` : 'No checkpoint yet'));
}

function renderGate(data) {
  const fallback = latestDecision(data.ledger);
  const gate = data.gate || (fallback?.status === 'merged' ? { status: 'OK' } : fallback?.status === 'closed' ? { status: 'ERROR' } : null);
  const tone = gate?.status === 'OK' ? 'good' : gate?.status ? 'bad' : 'idle';
  const project = data.sonarProject ? `https://sonarcloud.io/project/overview?id=${encodeURIComponent(data.sonarProject)}` : null;
  const prLink = fallback?.pr ? `https://github.com/${data.repo}/pull/${fallback.pr}` : null;
  const root = clear($('gate'));
  const topline = el('div', 'gate-topline');
  const labelWrap = el('div');
  const status = gate?.status === 'OK' ? 'PASSED' : gate?.status === 'ERROR' ? 'FAILED' : 'WAITING';
  labelWrap.append(el('p', 'gate-label', status), el('p', 'gate-caption', 'SonarQube automated verification'));
  topline.append(labelWrap, el('div', `gate-badge ${tone}`, status));
  const conditions = el('div', 'gate-conditions');
  if ((data.gate?.conditions || []).length) {
    for (const condition of data.gate.conditions) {
      const row = el('div', 'condition-row');
      row.append(el('span', '', condition.metricKey), el('span', 'mono', `${condition.actual} / ${condition.threshold}`));
      conditions.append(row);
    }
  } else if (fallback?.status === 'merged') {
    conditions.append(el('p', 'muted-copy', 'Most recent decided PR passed the gate.'));
    if (fallback.pr) {
      const link = el('a', 'sonar-link mono', `Merged in PR #${fallback.pr}`);
      link.setAttribute('href', safeHref(prLink));
      link.setAttribute('target', '_blank');
      link.setAttribute('rel', 'noreferrer');
      conditions.append(link);
    }
  } else if (fallback?.status === 'closed') {
    conditions.append(el('p', 'muted-copy', trimMessage(fallback.reason, 120)));
  } else {
    conditions.append(el('p', 'muted-copy', 'Waiting for the latest PR gate result.'));
  }
  root.append(topline, conditions);
  if (project) {
    const link = el('a', 'sonar-link mono', 'Open SonarQube project');
    link.setAttribute('href', safeHref(project));
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noreferrer');
    root.append(link);
  }
}

function renderEmpty() {
  $('dashboard-content').hidden = true;
  const emptyState = $('empty-state');
  emptyState.hidden = false;
  clear(emptyState);
  const moon = el('div', 'empty-moon');
  moon.setAttribute('aria-hidden', 'true');
  appendIcon(moon, '<svg viewBox="0 0 48 48"><path d="M30 6a16 16 0 1 0 10 28.5A17.5 17.5 0 1 1 30 6Z" fill="currentColor"/></svg>');
  const paragraph = el('p');
  paragraph.append('The control room will wake up when the crew starts a run. Kick it off with ', el('span', 'mono', 'npm start'), '.');
  emptyState.append(moon, el('h2', '', "Waiting for tonight's shift"), paragraph);
}

function showDashboard() {
  $('dashboard-content').hidden = false;
  $('empty-state').hidden = true;
}

function applyHeader(data) {
  $('repo-chip').textContent = data.night ? `${data.repo || 'unknown repo'} · night ${data.night}` : 'Waiting for tonight\'s shift';
  $('preview-banner').hidden = !data.preview;
  const pill = $('shift-pill');
  const elapsed = elapsedInfo(data.shift);
  pill.className = `shift-pill ${elapsed.onShift ? 'on' : 'off'}`;
  pill.querySelector('.shift-label').textContent = elapsed.onShift ? 'ON SHIFT' : 'OFF SHIFT';
  $('elapsed-time').textContent = fmtElapsed(elapsed.elapsedSec);
  $('checkpoint-note').textContent = `checkpoint saved ${fmtAgo(data.lastCheckpoint?.at)}`;
  data.shift = { ...(data.shift || {}), ...elapsed };
}

function startTickers() {
  clearInterval(state.elapsedTimer);
  clearInterval(state.checkpointTimer);
  state.elapsedTimer = setInterval(() => {
    if (!state.data?.shift) return;
    const elapsed = elapsedInfo(state.data.shift);
    state.data.shift = { ...state.data.shift, ...elapsed };
    const pill = $('shift-pill');
    pill.className = `shift-pill ${elapsed.onShift ? 'on' : 'off'}`;
    pill.querySelector('.shift-label').textContent = elapsed.onShift ? 'ON SHIFT' : 'OFF SHIFT';
    $('elapsed-time').textContent = fmtElapsed(elapsed.elapsedSec);
  }, 1000);
  state.checkpointTimer = setInterval(() => {
    if (!state.data) return;
    $('checkpoint-note').textContent = `checkpoint saved ${fmtAgo(state.data.lastCheckpoint?.at)}`;
  }, 1000);
}

async function refresh() {
  const [stateRes, logRes] = await Promise.all([fetch('/api/state'), fetch('/api/log?n=200')]);
  if (!stateRes.ok) {
    renderEmpty();
    return;
  }
  const data = await stateRes.json();
  const log = (logRes.ok ? await logRes.json() : []).slice().reverse();
  state.data = data;
  state.log = log;
  showDashboard();
  applyHeader(data);
  renderStats(data);
  renderCrew(data);
  renderCurrentJob(data);
  renderLog(log);
  renderCrash(data);
  renderGate(data);
  startTickers();
}

$('log').addEventListener('scroll', () => {
  const root = $('log');
  state.logPinnedBottom = root.scrollTop + root.clientHeight >= root.scrollHeight - 24;
});

refresh().catch((error) => {
  console.error(error);
});
state.pollTimer = setInterval(() => {
  refresh().catch((error) => {
    console.error(error);
  });
}, 5000);
