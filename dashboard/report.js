const root = document.getElementById('report-body');
const headline = document.getElementById('report-headline');
const dateLine = document.getElementById('report-date');
const stats = document.getElementById('report-stats');
const content = document.getElementById('report-content');
const empty = document.getElementById('report-empty');
const previewBanner = document.getElementById('preview-banner');

function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

function inline(text) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[(.+?)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>');
}

function parseSections(markdown) {
  const lines = String(markdown || '').split(/\r?\n/);
  const sections = [];
  let current = null;
  for (const line of lines) {
    if (/^##\s+/.test(line)) {
      current = { title: line.replace(/^##\s+/, ''), lines: [] };
      sections.push(current);
      continue;
    }
    if (current) current.lines.push(line);
  }
  return sections;
}

function renderList(lines, badge) {
  const items = [];
  let open = false;
  let badgeUsed = false;
  for (const line of lines) {
    if (/^-\s+/.test(line)) {
      if (!open) {
        items.push('<ul class="report-list">');
        open = true;
      }
      const itemBadge = !badgeUsed ? badge : '';
      badgeUsed = badgeUsed || Boolean(itemBadge);
      items.push(`<li>${inline(line.replace(/^-\s+/, ''))}${itemBadge}</li>`);
      continue;
    }
    if (open) {
      items.push('</ul>');
      open = false;
    }
    if (line.trim()) items.push(`<p>${inline(line)}</p>`);
  }
  if (open) items.push('</ul>');
  return items.join('');
}

function sectionClass(title) {
  if (title === 'What went wrong') return 'report-card accent-coral';
  if (title === 'Merged, and safe to keep') return 'report-card accent-green';
  if (title === 'Needs a human') return 'report-card accent-blue';
  if (title === 'The night in numbers') return 'report-card numbers-card';
  return 'report-card';
}

function renderSections(markdown) {
  return parseSections(markdown).map((section) => {
    if (section.title === 'The night in numbers') {
      const rows = section.lines.filter((line) => /^-\s+/.test(line)).map((line) => line.replace(/^-\s+/, '').split(':'));
      return `
        <section class="${sectionClass(section.title)}">
          <h2>${esc(section.title)}</h2>
          <table class="numbers-table"><tbody>${rows.map(([label, value]) => `<tr><th>${esc((label || '').trim())}</th><td class="mono">${esc((value || '').trim())}</td></tr>`).join('')}</tbody></table>
        </section>
      `;
    }
    const badge = section.title === 'Merged, and safe to keep' ? ' <span class="inline-badge good">gate passed</span>' : '';
    return `
      <section class="${sectionClass(section.title)}">
        <h2>${esc(section.title)}</h2>
        ${renderList(section.lines, badge)}
      </section>
    `;
  }).join('');
}

function fmtWindow(iso) {
  if (!iso) return '--:--';
  const date = new Date(iso);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function fmtDate(iso) {
  if (!iso) return 'Unknown date';
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso));
}

function showEmpty(preview = false) {
  previewBanner.hidden = !preview;
  content.hidden = true;
  empty.hidden = false;
  empty.innerHTML = `
    <div class="empty-moon" aria-hidden="true">
      <svg viewBox="0 0 48 48"><path d="M30 6a16 16 0 1 0 10 28.5A17.5 17.5 0 1 1 30 6Z" fill="currentColor"/></svg>
    </div>
    <h2>The night shift hasn't clocked out yet.</h2>
  `;
}

async function load() {
  const res = await fetch('/api/report');
  if (!res.ok) {
    headline.textContent = 'The night shift hasn\'t clocked out yet.';
    dateLine.textContent = 'The night shift hasn\'t clocked out yet.';
    showEmpty();
    return;
  }
  const data = await res.json();
  previewBanner.hidden = !data.preview;
  empty.hidden = true;
  content.hidden = false;
  dateLine.textContent = `${fmtDate(data.startedAt)} · shift ${fmtWindow(data.startedAt)} → ${fmtWindow(data.finishedAt)}`;
  headline.textContent = data.summary || 'The crew made progress overnight.';
  stats.innerHTML = [
    ['Merged', data.counts?.merged ?? 0, 'green'],
    ['Rejected', data.counts?.rejected ?? 0, 'coral'],
    ['Skipped', data.counts?.skipped ?? 0, 'muted'],
    ['Crashes survived', data.counts?.crashesSurvived ?? 0, 'amber'],
    ['Cost', `$${Number(data.costUsd ?? 0).toFixed(2)}`, 'blue'],
  ].map(([label, value, tone]) => `
    <article class="panel report-stat tone-${tone}">
      <p class="report-stat-label">${esc(label)}</p>
      <p class="report-stat-value">${esc(value)}</p>
    </article>
  `).join('');
  root.innerHTML = renderSections(data.markdown || '');
  const paragraphs = (data.markdown || '').trim().split(/\r?\n\r?\n/);
  const closing = paragraphs.at(-1) || '';
  root.insertAdjacentHTML('beforeend', `<p class="report-closing">${inline(closing.replace(/^\*/, '').replace(/\*$/, ''))}</p>`);
}

load();
