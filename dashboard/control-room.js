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
  $('stats').innerHTML = statCards(data).map((card) => `
    <article class="stat-card tone-${card.tone}">
      <div class="stat-topline">
        <p class="stat-label">${esc(card.label)}</p>
        <p class="stat-pct mono">${card.pct}</p>
      </div>
      <div class="stat-bottomline">
        <p class="stat-value">${esc(card.value)}</p>
      </div>
    </article>
  `).join('');
}

function crewState(data) {
  const current = data.current;
  const hasMerged = data.counts.merged > 0;
  return [
    {
      name: 'Planner',
      tone: current ? 'done' : 'idle',
      state: current ? 'Done' : 'Idle',
      job: 'Reads SonarQube issues, picks tonight\'s list',
      task: `${data.ledger.length ? `Picked ${data.ledger.length} issues from ${data.baseBranch}` : 'Waiting for tonight\'s shift'}`,
      icon: '<svg viewBox="0 0 24 24"><path d="M7 4h10a2 2 0 0 1 2 2v14H5V6a2 2 0 0 1 2-2Z"/><path d="M9 2v4M15 2v4M8 10h8M8 14h8M8 18h5"/></svg>'
    },
    {
      name: 'Fixer (Tirion)',
      tone: current?.status === 'fixing' ? 'working' : hasMerged ? 'done' : 'idle',
      state: current?.status === 'fixing' ? 'Working' : hasMerged ? 'Done' : 'Idle',
      job: 'Writes the fix on a branch',
      task: current ? `${current.status === 'fixing' ? 'Fixing' : 'Last touch'} ${current.rule || current.key} · ${current.file || 'repo files'}` : 'Waiting for tonight\'s shift',
      icon: '<svg viewBox="0 0 24 24"><path d="m14 7 3-3 3 3-3 3"/><path d="M11 10 4 17v3h3l7-7"/><path d="m13 8 3 3"/></svg>'
    },
    {
      name: 'Verifier',
      tone: current?.status === 'verifying' ? 'working' : current ? 'waiting' : 'idle',
      state: current?.status === 'verifying' ? 'Working' : current ? 'Waiting' : 'Idle',
      job: 'Runs tests + SonarQube quality gate',
      task: data.gate ? `${data.gate.status === 'OK' ? 'Latest gate passed' : 'Latest gate failed'} · ${data.gate.conditions?.[0]?.metricKey || 'awaiting details'}` : 'Queued for the next PR',
      icon: '<svg viewBox="0 0 24 24"><path d="M12 3 5 6v6c0 5 3.4 8.7 7 9 3.6-.3 7-4 7-9V6l-7-3Z"/><path d="m9 12 2 2 4-4"/></svg>'
    },
    {
      name: 'Reporter',
      tone: !data.shift.onShift && hasMerged ? 'done' : current ? 'waiting' : 'idle',
      state: !data.shift.onShift && hasMerged ? 'Done' : current ? 'Waiting' : 'Idle',
      job: 'Writes the morning report',
      task: data.shift.onShift ? 'Standing by for a finished shift' : 'Clocked out with the final report',
      icon: '<svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v6h5"/><path d="M10 13h6M10 17h6"/></svg>'
    },
  ];
}

function renderCrew(data) {
  const items = crewState(data);
  $('crew').innerHTML = items.map((card, index) => `
    <article class="crew-card ${card.tone === 'working' ? 'working' : ''}">
      <div class="crew-card-head">
        <div class="crew-title-row">
          <div class="crew-icon">${card.icon}</div>
          <h3>${esc(card.name)}</h3>
        </div>
        <span class="state-badge ${card.tone}">${esc(card.state)}</span>
      </div>
      <p class="crew-job">${esc(card.job)}</p>
      <div class="crew-divider"></div>
      <p class="crew-task mono">${esc(card.task)}</p>
      ${index < items.length - 1 ? '<div class="crew-arrow mono" aria-hidden="true">→</div>' : ''}
    </article>
  `).join('');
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

function checklistIcon(status) {
  if (status === 'done') return '<span class="check-icon done">✓</span>';
  if (status === 'active') return '<span class="check-icon active"></span>';
  if (status === 'failed') return '<span class="check-icon failed">×</span>';
  return '<span class="check-icon waiting"></span>';
}

function statusBadge(status) {
  return `<span class="job-status-badge ${esc(status || 'idle')}">${esc(status || 'idle')}</span>`;
}

function renderCurrentJob(data) {
  const current = data.current;
  if (!current) {
    $('current-job').innerHTML = '';
    return;
  }
  const prLink = current.pr ? `https://github.com/${data.repo}/pull/${current.pr}` : null;
  $('current-job').innerHTML = `
    <div class="current-header-row">
      <div class="chip-row">
        <span class="code-chip mono">${esc(current.branch || 'no branch yet')}</span>
        <span class="code-chip mono">${esc(current.file || 'repo')}</span>
        <span class="code-chip mono">${esc(current.rule || current.key)}</span>
      </div>
      ${prLink ? `<a class="pr-link mono" href="${prLink}" target="_blank" rel="noreferrer">PR #${current.pr}</a>` : ''}
    </div>
    <p class="issue-message">${esc(current.message || 'No issue details yet.')}</p>
    <p class="issue-summary">${esc(current.summary || 'Tirion is moving the current issue forward one safe step at a time.')}</p>
    <div class="current-layout">
      <div class="current-meta">
        <div class="meta-pair"><span class="meta-label">Issue</span><span class="mono">${esc(current.key || '—')}</span></div>
        <div class="meta-pair"><span class="meta-label">Line</span><span class="mono">${esc(current.line ?? '—')}</span></div>
        <div class="meta-pair"><span class="meta-label">Status</span>${statusBadge(current.status)}</div>
      </div>
      <div class="checklist" aria-label="Current issue progress">
        ${checklistState(data).map((item, index, items) => `<div class="check-step ${item.state}">${checklistIcon(item.state)}${index < items.length - 1 ? '<span class="check-step-line" aria-hidden="true"></span>' : ''}<span class="check-label">${esc(item.label)}</span></div>`).join('')}
      </div>
    </div>
  `;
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
  const shouldStick = state.logPinnedBottom;
  root.innerHTML = log.map((item) => `
    <article class="log-row ${logClass(item)}">
      <div class="log-time mono">${fmtClock(item.ts)}</div>
      <div class="actor-tag ${actorTone[item.actor] || 'crew'} mono">${esc(item.actor || 'crew')}</div>
      <div class="log-message-wrap">
        ${/picked up again:/i.test(item.message || '') ? '<span class="resume-tag mono">RESUMED</span>' : ''}
        <p class="log-message">${esc(item.message || '')}</p>
      </div>
    </article>
  `).join('');
  if (shouldStick) root.scrollTop = root.scrollHeight;
}

function checkpointDots(data) {
  const current = data.current;
  const points = Math.max(1, Number(data.lastCheckpoint?.superstep || 0));
  const offset = Math.max(1, points - 3);
  return Array.from({ length: 4 }, (_, index) => {
    const step = offset + index;
    const active = step === points;
    return `<div class="checkpoint-node ${active ? 'active' : ''}"><span class="checkpoint-dot"></span><span class="checkpoint-label mono">#${step}</span></div>`;
  }).join('');
}

function renderCrash(data) {
  $('crash').innerHTML = `
    <div class="crash-topline">
      <p class="crash-sentence">If this machine dies, the crew picks up from the last saved step.</p>
      <p class="mono crash-resumes">resumes ${esc(data.resumes)}</p>
    </div>
    <div class="checkpoint-line">${checkpointDots(data)}</div>
    <p class="checkpoint-detail mono">${data.lastCheckpoint ? `${esc(data.lastCheckpoint.issueKey)} · step ${esc(data.lastCheckpoint.superstep)}` : 'No checkpoint yet'}</p>
  `;
}

function renderGate(data) {
  const tone = data.gate?.status === 'OK' ? 'good' : data.gate?.status ? 'bad' : 'idle';
  const project = data.sonarProject ? `https://sonarcloud.io/project/overview?id=${encodeURIComponent(data.sonarProject)}` : null;
  $('gate').innerHTML = `
    <div class="gate-topline">
      <div>
        <p class="gate-label">${data.gate?.status === 'OK' ? 'PASSED' : data.gate?.status === 'ERROR' ? 'FAILED' : 'WAITING'}</p>
        <p class="gate-caption">SonarQube automated verification</p>
      </div>
      <div class="gate-badge ${tone}">${data.gate?.status === 'OK' ? 'PASSED' : data.gate?.status === 'ERROR' ? 'FAILED' : 'WAITING'}</div>
    </div>
    <div class="gate-conditions">
      ${(data.gate?.conditions || []).map((condition) => `<div class="condition-row"><span>${esc(condition.metricKey)}</span><span class="mono">${esc(condition.actual)} / ${esc(condition.threshold)}</span></div>`).join('') || '<p class="muted-copy">Waiting for the latest PR gate result.</p>'}
    </div>
    ${project ? `<a class="sonar-link mono" href="${project}" target="_blank" rel="noreferrer">Open SonarQube project</a>` : ''}
  `;
}

function renderEmpty() {
  $('dashboard-content').hidden = true;
  $('empty-state').hidden = false;
  $('empty-state').innerHTML = `
    <div class="empty-moon" aria-hidden="true">
      <svg viewBox="0 0 48 48"><path d="M30 6a16 16 0 1 0 10 28.5A17.5 17.5 0 1 1 30 6Z" fill="currentColor"/></svg>
    </div>
    <h2>Waiting for tonight's shift</h2>
    <p>The control room will wake up when the crew starts a run. Kick it off with <span class="mono">npm start</span>.</p>
  `;
}

function showDashboard() {
  $('dashboard-content').hidden = false;
  $('empty-state').hidden = true;
}

function applyHeader(data) {
  $('repo-chip').textContent = data.repo ? `${data.repo} · ${data.baseBranch}` : 'Waiting for tonight\'s shift';
  $('preview-banner').hidden = !data.preview;
  const pill = $('shift-pill');
  pill.className = `shift-pill ${data.shift?.onShift ? 'on' : 'off'}`;
  pill.querySelector('.shift-label').textContent = data.shift?.onShift ? 'ON SHIFT' : 'OFF SHIFT';
  $('elapsed-time').textContent = `· ${fmtElapsed(data.shift?.elapsedSec || 0)}`;
  $('checkpoint-note').textContent = `checkpoint saved ${fmtAgo(data.lastCheckpoint?.at)}`;
}

function startTickers() {
  clearInterval(state.elapsedTimer);
  clearInterval(state.checkpointTimer);
  state.elapsedTimer = setInterval(() => {
    if (!state.data?.shift) return;
    if (state.data.shift.onShift) state.data.shift.elapsedSec += 1;
    $('elapsed-time').textContent = fmtElapsed(state.data.shift.elapsedSec || 0);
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
  const log = logRes.ok ? await logRes.json() : [];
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

refresh();
state.pollTimer = setInterval(refresh, 5000);
