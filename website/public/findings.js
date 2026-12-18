import { date, h, hosted, icon, options, short, time } from './ui.js';

const sources = {pcb: 'PCB', schematic: 'Schematic'};
const levels = {all: 'All', error: 'Errors', warning: 'Warnings', info: 'Info'};
const marks = {
  error: 'M7 2h10l5 5v10l-5 5H7l-5-5V7z M12 7v6 M12 17h.01',
  warning: 'M10.3 4.2a2 2 0 0 1 3.4 0l8.4 14.1a1.8 1.8 0 0 1-1.6 2.7h-17a1.8 1.8 0 0 1-1.6-2.7z M12 9v5 M12 17.3h.01',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0 M16 16l5 5',
};
const mark = key => marks[key]
  ? `<svg class="ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
       stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${marks[key]}"/></svg>`
  : icon('info');
const count = n => n.toLocaleString();
const occurrences = n => `${count(n)} occurrence${n === 1 ? '' : 's'}`;
const badge = item => `<span class="kh-severity kh-${h(item.severity)}">${mark(item.severity)}<span>${h(item.severity)}</span></span>`;
const source = code => `<span class="kh-source">${icon(code === 'pcb' ? 'board' : 'schematic', 14)}${h(sources[code])}</span>`;

function status(report) {
  const {state, when, version, sha, available} = report;
  const stamp = when && new Date(when);
  const date = stamp && !isNaN(stamp)
    ? stamp.toLocaleDateString([], {month:'short', day:'numeric'}) + ', ' + time(stamp) : '';
  const label = state === 'running' ? 'Running…' : state === 'ready' ? 'Rerun' : state === 'error' ? 'Retry' : 'Run';
  const versionText = version ? ' ' + (/^\d/.test(version) ? 'v' : '') + version : '';
  const detail = state === 'ready' ? date : state === 'error' ? 'Unavailable' :
    state === 'running' ? 'Analyzing' : available ? 'No report' : 'Unavailable';
  return `<div class="kh-status">
    <div><h3>KiCad Happy<span>${h(versionText)}</span></h3>
      <small title="${h([sha,stamp?.toString()].filter(Boolean).join(' · '))}">Advisory${detail ? ' · ' + h(detail) : ''}</small>
    </div>
    ${!hosted && available ? `<button type="button" class="btn" data-kh="run" ${state === 'running' ? 'disabled' : ''}>
      ${icon('refresh',14)}${label}</button>` : ''}
  </div>`;
}

function notes(report) {
  const messages = report.diagnostics || [];
  if (!messages.length && !(report.state === 'ready' && report.message)) return '';
  return `<details class="kh-notes"><summary>${icon('info', 14)} Analysis notes</summary>
    ${[report.state === 'ready' && report.message, ...messages].filter(Boolean).map(text=>`<p>${h(text)}</p>`).join('')}</details>`;
}

function empty(title, detail, action = '') {
  return `<div class="kh-empty" role="status"><b>${h(title)}</b><p>${h(detail)}</p>${action}</div>`;
}

function changes(report) {
  const previous = report.comparison;
  if (!previous) return '';
  return `<div class="kh-changes" role="group" aria-label="Compare with previous review">
    <button data-change="all" title="${count(previous.unchangedCount)} unchanged">All current <b>${count(report.findings.length)}</b></button>
    <button data-change="new">New <b>${count(previous.newCount)}</b></button>
    <button data-change="resolved" title="Present in the previous report and absent now">Resolved <b>${count(previous.resolvedCount)}</b></button>
  </div>`;
}

function baseline(previous, resolved, incomplete) {
  if (!previous) return incomplete ? '<span>Incomplete report</span>' : '<span>No earlier review found</span>';
  const stamp = previous.when ? ' · ' + date(previous.when) + ', ' + time(previous.when) : '';
  return `<span title="${h('Previous review ' + previous.sha + stamp)}">
    ${resolved ? 'Open at' : 'Previous review'} <code>${h(short(previous.sha))}</code></span>`;
}

function row(item, index, previousSha) {
  const primary = item.targets[0];
  const lead = primary && primary.view !== item.source
    ? sources[primary.view] + ' · ' + primary.label : primary?.label;
  const prefix = previousSha ? 'Open at ' + short(previousSha) : item.severity;
  return `<li><button class="kh-row" data-index="${index}" title="${h(prefix + ' · ' + item.title)}">
    ${badge(item)}
    <span class="kh-text">
      <b>${h(item.title || item.rule)}</b>
      <span class="kh-meta">${source(item.source)}<code>${h(item.rule)}</code>
        ${!previousSha && item.change === 'new' ? '<span class="kh-new">New</span>' : ''}
        ${item.occurrences > 1 ? `<span class="kh-times" title="${occurrences(item.occurrences)}">×${count(item.occurrences)}</span>` : ''}
      </span>
      ${lead && !(item.title || '').includes(lead) ? `<span class="kh-place">${icon('target',12)}<span>${h(lead)}</span>
        ${item.targets.length > 1 ? `<span>+${item.targets.length-1}</span>` : ''}</span>` : ''}
    </span>
    ${icon(previousSha ? 'history' : 'right',15)}
  </button></li>`;
}

function destination(t, index) {
  const point = Number.isFinite(t.x) && Number.isFinite(t.y) ? `${t.x.toFixed(2)}, ${t.y.toFixed(2)} mm` : '';
  const sub = [t.instanceName, t.file, t.net, point].filter(s => s && !t.label?.includes(s)).join(' · ');
  const name = t.label || [t.ref, t.number].filter(Boolean).join(' · ') || sources[t.view];
  return `<button class="kh-target" data-destination="${index}">
    ${source(t.view)}<span><b>${h(name)}</b>${sub ? `<small>${h(sub)}</small>` : ''}</span>${icon('target')}
  </button>`;
}

function destinations(targets) {
  if (!targets.length) return `<p class="kh-unlocated">${icon('info',15)} No specific location for this finding.</p>`;
  if (targets.length <= 5) return `<h4>Show in viewer</h4>${targets.map(destination).join('')}`;
  const items = targets.map((t,i) => {
    const position = Number.isFinite(t.x) && Number.isFinite(t.y) ? `${t.x.toFixed(2)}, ${t.y.toFixed(2)} mm` : '';
    return [String(i), [sources[t.view],t.label,t.instanceName,t.file,position].filter(Boolean).join(' · ')];
  });
  return `<h4>Show in viewer · ${count(targets.length)} locations</h4>
    <div class="kh-pick">
      <select aria-label="Finding location">${options(items,'0')}</select>
      <button class="btn" data-kh="show">${icon('target',14)}Show</button>
    </div>`;
}

export function mountFindings(container, report, {onJump, onSelect, onPrevious, onFilter, onRun, selectedId, filters}) {
  const shell = document.createElement('section');
  shell.className = 'kh';
  shell.setAttribute('aria-label','KiCad Happy advisories');
  container.replaceChildren(shell);
  const result = report.findings || [];
  const previous = report.comparison;
  const destroy = () => shell.remove();
  shell.innerHTML = status(report);
  const run = shell.querySelector('[data-kh="run"]');
  if (run) run.onclick = () => onRun();
  if (report.state !== 'ready' || (!result.length && !previous)) {
    const [heading, explanation] = report.state === 'running'
      ? ['Analyzing this commit…', 'Checking the schematic and PCB.']
      : report.state === 'ready'
      ? ['No findings reported', 'This advisory report does not establish design approval.']
      : report.state === 'error' ? ['Analysis failed', 'No usable report was returned.']
      : hosted ? ['No published findings report', 'Check the GitHub Actions run in Activity for details.']
      : report.available ? ['No report for this commit', 'Run a local analysis to review PCB and schematic findings.']
      : ['KiCad Happy unavailable', 'Check the Python and scripts paths in your local settings.json. Setup steps are in website/README.md.'];
    shell.insertAdjacentHTML('beforeend', `<div class="kh-scroll">${report.state === 'running' ? '<div class="progress"></div>' : ''}
      ${empty(heading, report.message || explanation)}${notes(report)}</div>`);
    return {destroy};
  }

  const groups = {all: result, new: result.filter(item => item.change === 'new'), resolved: previous?.resolved || []};
  const bySeverity = Object.keys(levels).map(level => {
    return `<button data-level="${level}" aria-pressed="${level === 'all'}" class="kh-${level}" title="${levels[level]}">
      ${level !== 'all' ? mark(level) : ''}<span>${levels[level]}</span><b></b></button>`;
  });
  shell.insertAdjacentHTML('beforeend', `
    <div class="kh-index">
      <div class="kh-filters">
        ${changes(report)}
        <div class="kh-levels" role="group" aria-label="Filter by severity">${bySeverity.join('')}</div>
        <div class="kh-fields">
          <label>${mark('search')}<input type="search" placeholder="Find ref, net or rule" aria-label="Search findings"></label>
          <select aria-label="Filter by source">
            <option value="all">All sources</option><option value="pcb">PCB</option><option value="schematic">Schematic</option>
          </select>
        </div>
      </div>
      <div class="kh-summary" aria-live="polite"></div>
      <div class="kh-scroll">${notes(report)}<ol aria-label="Findings"></ol></div>
    </div>
    <div class="kh-detail" hidden></div>`);
  const list = shell.querySelector('.kh-index');
  const scroll = list.querySelector('.kh-scroll');
  const rows = list.querySelector('ol');
  const detail = shell.querySelector('.kh-detail');
  const summary = list.querySelector('.kh-summary');
  const input = list.querySelector('input');
  const sourceFilter = list.querySelector('select');
  const levelsBar = list.querySelector('.kh-levels');
  const changeBar = list.querySelector('.kh-changes');
  const texts = new Map([...result, ...groups.resolved].map(item => [item, [
    item.source, item.severity, item.rule, item.title, item.detail,
    ...item.targets.flatMap(t => [t.label, t.ref, t.net, t.number, t.file, t.instanceName]),
  ].join(' ').toLowerCase()]));
  let severity = filters?.severity || 'all', filtered, current, savedTop = 0;
  let change = previous && Object.hasOwn(groups, filters?.change) ? filters.change : 'all';
  input.value = filters?.query || '';
  sourceFilter.value = filters?.source || 'all';

  function refresh() {
    const scope = groups[change];
    const resolved = change === 'resolved';
    const terms = input.value.toLowerCase().trim().split(/\s+/);
    filtered = scope.filter(item =>
      (severity === 'all' || item.severity === severity) &&
      (sourceFilter.value === 'all' || sourceFilter.value === item.source) &&
      terms.every(term => texts.get(item).includes(term)));
    const all = filtered.length === scope.length;
    const n = change === 'all' && all && Number.isInteger(report.rawCount)
      ? report.rawCount : filtered.reduce((sum,item) => sum + (item.occurrences || 1), 0);
    const label = change === 'all' ? 'finding' + (scope.length === 1 ? '' : 's') : change;
    summary.innerHTML = `<span>${count(filtered.length)}${all ? '' : ' of ' + count(scope.length)} ${label}` +
      (n > filtered.length ? ' · ' + occurrences(n) : '') + '</span>' + baseline(previous, resolved, report.diagnostics?.length);
    for (const button of changeBar?.children || []) {
      button.setAttribute('aria-pressed', String(change === button.dataset.change));
    }
    for (const button of levelsBar.children) {
      const level = button.dataset.level;
      button.setAttribute('aria-pressed', String(severity === level));
      button.querySelector('b').textContent = count(level === 'all' ? scope.length : scope.filter(f => f.severity === level).length);
    }
    if (!scope.length) {
      const title = change === 'all' ? 'No current findings' : 'No ' + change + ' findings';
      rows.innerHTML = `<li>${empty(title, 'Compared with the review at ' + short(previous.sha) + '.')}</li>`;
    } else if (!filtered.length) {
      rows.innerHTML = `<li>${empty('No matching findings','Try another search or clear your filters.',
        '<button class="inline" data-kh="reset">Clear filters</button>')}</li>`;
    } else {
      rows.innerHTML = filtered.map((item, i) => row(item, i, resolved ? previous.sha : null)).join('');
    }
    scroll.scrollTop = 0;
  }

  function open(index, focus = 'back') {
    const item = filtered[index];
    if (!item) return;
    // Resolved locations belong to the previous design.
    if (change === 'resolved') return onPrevious(previous.sha, item.id);
    if (!list.hidden) savedTop = scroll.scrollTop;
    current = index;
    list.hidden = true;
    detail.hidden = false;
    detail.innerHTML = `
      <div class="kh-nav">
        <button class="inline" data-kh="back" title="Return to findings (Esc)">${icon('right',14)}Findings</button>
        <span>${count(index+1)} of ${count(filtered.length)}</span>
        <button class="plain square" aria-label="Previous finding" data-kh="prev" ${index === 0 ? 'disabled' : ''}>${icon('right')}</button>
        <button class="plain square" aria-label="Next finding" data-kh="next" ${index === filtered.length-1 ? 'disabled' : ''}>${icon('right')}</button>
      </div>
      <div class="kh-scroll kh-body" tabindex="0" aria-label="Finding details">
        <div class="kh-meta">${badge(item)}${source(item.source)}
          ${item.change === 'new' ? '<span class="kh-new">New</span>' : ''}
          ${item.confidence ? `<span class="kh-method">${h(item.confidence)}</span>` : ''}
          ${item.occurrences > 1 ? `<span>${occurrences(item.occurrences)}</span>` : ''}
        </div>
        <h3>${h(item.title || item.rule)}</h3>
        <code>${h(item.rule)}</code>
        ${destinations(item.targets)}
        ${item.detail && item.detail !== item.title ? `<p>${h(item.detail)}</p>` : ''}
      </div>`;
    if (focus) {
      const button = detail.querySelector('[data-kh="' + focus + '"]:enabled') || detail.querySelector('[data-kh="back"]');
      button.focus({preventScroll:true});
    }
    onSelect(item.id);
    if (item.targets.length) jump(0);
  }

  function markTarget(target) {
    if (detail.hidden) return;
    const index = filtered[current].targets.indexOf(target);
    detail.querySelectorAll('[data-destination]').forEach((button,i) => button.setAttribute('aria-current', String(index === i)));
    const picker = detail.querySelector('select');
    if (picker && index >= 0) picker.value = String(index);
  }

  function jump(index) {
    const target = filtered[current].targets[index];
    markTarget(target);
    onJump(target);
  }

  function back() {
    detail.hidden = true;
    list.hidden = false;
    scroll.scrollTop = savedTop;
    const button = rows.children[current].querySelector('button');
    button.focus({preventScroll:true});
    if (button.offsetTop + button.offsetHeight <= savedTop || button.offsetTop >= savedTop + scroll.clientHeight) {
      scroll.scrollTop = button.offsetTop;
    }
    onSelect(null);
  }

  input.oninput = sourceFilter.onchange = refresh;
  if (changeBar) changeBar.onclick = event => {
    const button = event.target.closest('[data-change]');
    if (button) { change = button.dataset.change; refresh(); onFilter?.(); }
  };
  levelsBar.onclick = event => {
    const button = event.target.closest('[data-level]');
    if (button) { severity = button.dataset.level; refresh(); }
  };
  rows.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.kh === 'reset') {
      severity = sourceFilter.value = 'all';
      input.value = '';
      refresh();
      input.focus({preventScroll:true});
    } else open(+button.dataset.index);
  };
  detail.onclick = event => {
    const button = event.target.closest('button');
    if (!button) return;
    const action = button.dataset.kh;
    if (action === 'back') back();
    else if (action === 'next' || action === 'prev') open(current + (action === 'next' ? 1 : -1), action);
    else if (action === 'show') jump(+detail.querySelector('select').value);
    else jump(+button.dataset.destination);
  };
  shell.onkeydown = event => {
    if (!detail.hidden && event.key === 'Escape') { event.preventDefault(); back(); return; }
    const row = event.target.closest('[data-index]');
    if (!row) return;
    const index = +row.dataset.index;
    const to = {ArrowUp:index-1, ArrowDown:index+1, Home:0, End:filtered.length-1}[event.key];
    if (to !== undefined) {
      event.preventDefault();
      rows.children[to]?.querySelector('button').focus();
    }
  };
  refresh();
  if (filters?.scrollTop > 0) scroll.scrollTop = filters.scrollTop;
  if (selectedId != null && result.some(item => item.id === selectedId)) {
    let index = change === 'resolved' ? -1 : filtered.findIndex(item => item.id === selectedId);
    if (index < 0) {
      change = 'all';
      severity = sourceFilter.value = 'all';
      input.value = '';
      refresh();
      index = filtered.findIndex(item => item.id === selectedId);
    }
    if (index >= 0) open(index, false);
  }
  return {destroy, markTarget, getFilters: () => ({
    severity, query: input.value, source: sourceFilter.value, change,
    scrollTop: list.hidden ? savedTop : scroll.scrollTop
  })};
}
