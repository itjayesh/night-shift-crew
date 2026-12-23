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

function safeHref(url) {
  if (!url) return '#';
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '#';
  } catch {
    return '#';
  }
}

function appendInline(parent, text) {
  const source = String(text ?? '');
  let index = 0;
  while (index < source.length) {
    const linkStart = source.indexOf('[', index);
    const codeStart = source.indexOf('`', index);
    const boldStart = source.indexOf('**', index);
    const starts = [linkStart, codeStart, boldStart].filter((value) => value >= 0);
    const next = starts.length ? Math.min(...starts) : -1;
    if (next < 0) {
      parent.append(document.createTextNode(source.slice(index)));
      break;
    }
    if (next > index) parent.append(document.createTextNode(source.slice(index, next)));
    if (next === boldStart) {
      const end = source.indexOf('**', next + 2);
      if (end > next + 1) {
        parent.append(el('strong', '', source.slice(next + 2, end)));
        index = end + 2;
        continue;
      }
    }
    if (next === codeStart) {
      const end = source.indexOf('`', next + 1);
      if (end > next + 1) {
        parent.append(el('code', '', source.slice(next + 1, end)));
        index = end + 1;
        continue;
      }
    }
    if (next === linkStart) {
      const labelEnd = source.indexOf('](', next + 1);
      if (labelEnd > next + 1) {
        const urlEnd = source.indexOf(')', labelEnd + 2);
        if (urlEnd > labelEnd + 2) {
          const url = source.slice(labelEnd + 2, urlEnd);
          if (/^https?:\/\//.test(url)) {
            const link = el('a', '', source.slice(next + 1, labelEnd));
            link.setAttribute('href', safeHref(url));
            link.setAttribute('target', '_blank');
            link.setAttribute('rel', 'noreferrer');
            parent.append(link);
            index = urlEnd + 1;
            continue;
          }
        }
      }
    }
    parent.append(document.createTextNode(source.slice(next, next + (next === boldStart ? 2 : 1))));
    index = next + (next === boldStart ? 2 : 1);
  }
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

function appendBadge(parent, badge) {
  if (!badge) return;
  parent.append(document.createTextNode(' '));
  parent.append(el('span', 'inline-badge good', badge));
}

function renderList(lines, badge) {
  const nodes = [];
  let list = null;
  let badgeUsed = false;
  for (const line of lines) {
    if (line.startsWith('- ')) {
      if (!list) {
        list = el('ul', 'report-list');
        nodes.push(list);
      }
      const item = el('li');
      appendInline(item, line.slice(2));
      if (!badgeUsed && badge) {
        appendBadge(item, badge);
        badgeUsed = true;
      }
      list.append(item);
      continue;
    }
    list = null;
    if (line.trim()) {
      const paragraph = el('p');
      appendInline(paragraph, line);
      nodes.push(paragraph);
    }
  }
  return nodes;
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
    const root = el('section', sectionClass(section.title));
    root.append(el('h2', '', section.title));
    if (section.title === 'The night in numbers') {
      const rows = section.lines.filter((line) => line.startsWith('- ')).map((line) => {
        const body = line.slice(2);
        const divider = body.indexOf(':');
        return divider >= 0 ? [body.slice(0, divider), body.slice(divider + 1)] : [body, ''];
      });
      const table = el('table', 'numbers-table');
      const tbody = el('tbody');
      rows.forEach(([label, value]) => {
        const row = el('tr');
        row.append(el('th', '', (label || '').trim()), el('td', 'mono', (value || '').trim()));
        tbody.append(row);
      });
      table.append(tbody);
      root.append(table);
      return root;
    }
    const badge = section.title === 'Merged, and safe to keep' ? 'gate passed' : '';
    root.append(...renderList(section.lines, badge));
    return root;
  });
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
  clear(empty);
  const moon = el('div', 'empty-moon');
  moon.setAttribute('aria-hidden', 'true');
  const template = document.createElement('template');
  template.innerHTML = '<svg viewBox="0 0 48 48"><path d="M30 6a16 16 0 1 0 10 28.5A17.5 17.5 0 1 1 30 6Z" fill="currentColor"/></svg>';
  moon.append(template.content.cloneNode(true));
  empty.append(moon, el('h2', '', "The night shift hasn't clocked out yet."));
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
  clear(stats);
  [
    ['Merged', data.counts?.merged ?? 0, 'green'],
    ['Rejected', data.counts?.rejected ?? 0, 'coral'],
    ['Skipped', data.counts?.skipped ?? 0, 'muted'],
    ['Crashes survived', data.counts?.crashesSurvived ?? 0, 'amber'],
    ['Cost', `$${Number(data.costUsd ?? 0).toFixed(2)}`, 'blue'],
  ].forEach(([label, value, tone]) => {
    const article = el('article', `panel report-stat tone-${tone}`);
    article.append(el('p', 'report-stat-label', label), el('p', 'report-stat-value', String(value)));
    stats.append(article);
  });
  clear(root).append(...renderSections(data.markdown || ''));
  const paragraphs = (data.markdown || '').trim().split(/\r?\n\r?\n/);
  const closing = paragraphs.at(-1) || '';
  const closingNode = el('p', 'report-closing');
  appendInline(closingNode, closing.replace(/^\*/, '').replace(/\*$/, ''));
  root.append(closingNode);
}

load().catch((error) => {
  console.error(error);
});
