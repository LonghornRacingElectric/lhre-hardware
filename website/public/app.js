import { api, blob, commit, date, ext, github, h, hosted, icon, options, short, time } from './ui.js';
import { mountPCB } from './pcb.js';
import { mountSchematic } from './schematic.js';
import { reviewPane, sidebar } from './review-pane.js';
import { showChecks, nativePlot } from './checks.js';

const $ = id => document.getElementById(id);
const initial = new URLSearchParams(location.search);
let index, board, rev, change, layout, snapshot, review, connector, selection, viewer;
let page = ['history', 'requirements', 'activity'].includes(initial.get('page')) ? initial.get('page') : 'review';
let mode = 'pcb', file, instance, expanded = false;
let epoch = 0, drawing = 0, comparison = 0, refreshing = false;
let backToReview;
let initialFilters = page === 'review' && ['new', 'resolved'].includes(initial.get('change'))
  ? { change: initial.get('change') } : null;
let noticeTimeout, pane, issue, activeTarget, pendingTarget, focusing = false;
let panelToOpen = initial.get('panel') === 'connectors' ? 'connectors' : 'findings';
let issueToOpen = initial.get('issue');
const ids = () => ({ board: board.id, rev: rev.id, sha: change.sha });
const revisions = () => index.boards.flatMap(b => b.revisions.map(r => ({ b, r })));
const activity = () => {
  const unique = new Map();
  for (const { b, r } of revisions()) {
    for (const c of r.history) {
      const key = r.project + ':' + c.sha;
      if (!unique.has(key)) unique.set(key, { b, r, c });
    }
  }
  return [...unique.values()].sort((a, b) => new Date(b.c.date) - new Date(a.c.date));
};
const badge = id => id.toUpperCase();
const name = r => r.ref.replace(/^origin\//, '');
const linkRef = r => ext(github + '/tree/' + name(r).split('/').map(encodeURIComponent).join('/'),
  icon('branch', 15) + h(r.ref), 'ref');
const label = text => `<span class="eyebrow">${h(text)}</span>`;
const blank = text => `<div class="waiting">${h(text)}</div>`;
const tab = (id, glyph, text, active) =>
  `<button data-act="page" data-page="${id}" aria-pressed="${active}">${icon(glyph, 17)}${text}</button>`;

function notify(text) {
  clearTimeout(noticeTimeout);
  $('notice').textContent = text;
  noticeTimeout = setTimeout(() => { $('notice').textContent = ''; }, 2100);
}

function select(boardId, revId, sha) {
  board = index.boards.find(b => b.id === boardId) || index.boards[0];
  rev = board.revisions.find(r => r.id === revId) || board.revisions[0];
  change = rev.history.find(c => c.sha === sha) || rev.history[0] || { sha: rev.sha, subject: 'Ref tip' };
}

const outcome = (r, c) => index.monitor.results[r.project + ':' + c.sha];
const matches = (job, r, c) => job?.project === r.project && job.sha === c.sha;

function actionsLink(key, text, css = 'inline') {
  const url = index.hosted?.[key];
  return ext(url?.startsWith('https://github.com/') ? url : github + '/actions', text + icon('link', 13), css);
}

function syncButton() {
  if (hosted) return icon('activity') + 'GitHub Actions' + icon('right', 14);
  const m = index.monitor;
  const label = m.error ? 'Sync issue' : m.active ? 'Reviewing ' + short(m.active.sha)
    : m.enabled ? 'Auto review' : 'Local reviews';
  return `<span class="local-dot${m.error || !m.enabled ? ' paused' : ''}"></span>${h(label)}${icon('right',14)}`;
}

function syncInfo() {
  if (hosted) return `<div><h3>GitHub Actions reviews</h3>
    <p>Published ${date(index.checked)} at ${time(index.checked)}. This page checks for updates every three minutes.</p></div>
    <div class="sync-actions">${actionsLink('workflowUrl', 'Workflow history')}${actionsLink('runUrl', 'View run', 'btn')}
    <button class="btn" data-act="refresh">${icon('refresh',14)}Refresh</button></div>`;
  const m = index.monitor;
  const last = m.lastFetch ? 'Last fetch at ' + time(m.lastFetch) + '.' : '';
  const info = !m.enabled ? 'Automatic review is off. Refresh reads local branches.'
    : m.remote ? 'Fetching origin every ' + (m.interval / 1000) + ' seconds. ' + last
    : 'Reviewing local branches only. Remote fetching is off.';
  const job = m.active ? 'Reviewing ' + badge(m.active.board) + ' ' + short(m.active.sha) +
    ' · ' + m.queued.length + ' queued' : m.scanning ? 'Checking branches…' :
    m.queued.length ? m.queued.length + ' queued' : 'No reviews queued';
  return `<div><h3>${m.enabled ? 'Automatic review' : 'Local reviews'}</h3><p>${h(info)}</p>
    ${m.error ? `<p class="sync-error">${h(m.error)}</p>` : ''}</div>
    <div class="sync-actions">${m.enabled ? `<span>${h(job)}</span>` : ''}
    <button class="btn" data-act="refresh" ${refreshing || m.scanning ? 'disabled' : ''}>${icon('refresh',14)}${m.remote ? 'Fetch now' : 'Refresh'}</button></div>`;
}

function gitStatus() {
  const m = index.monitor;
  const text = m.error ? 'Sync issue' : m.scanning ? 'Checking refs…'
    : m.lastFetch ? 'Fetched ' + time(m.lastFetch) : 'Local Git';
  $('status').innerHTML = hosted
    ? actionsLink('runUrl', 'Published ' + date(index.checked).split(',')[0] + ' · ' + time(index.checked), 'published')
    : `<span class="local-dot${m.error ? ' paused' : ''}"></span>${h(text)}`;
  $('status').title = hosted ? 'GitHub Actions run · ' + date(index.checked) + ' at ' + time(index.checked)
    : m.error || 'Local refs read at ' + time(index.checked);
  $('refresh').title = hosted ? 'Check for published reviews' : m.remote ? 'Fetch origin and review new commits' : 'Refresh local Git refs';
  $('refresh').setAttribute('aria-label', $('refresh').title);
  if ($('auto')) $('auto').innerHTML = syncButton();
  if ($('sync-info')) $('sync-info').innerHTML = syncInfo();
}

function reviewStatus(b, r, c) {
  const m = index.monitor;
  if (matches(m.active, r, c)) return '<span class="pending">Reviewing…</span>';
  if (m.queued.some(job => matches(job, r, c))) return '<span class="pending">Queued</span>';
  const result = outcome(r, c);
  if (!result) return '';
  const a = result.advisory;
  const link = (filter, text) => `<button class="delta ${filter}" ${openAttrs(b,r,c)} data-delta="${filter}">${h(text)}</button>`;
  return `<div class="review-outcome">
    ${a?.base ? `${link('new',a.newCount + ' new')} ${link('resolved',a.resolvedCount + ' resolved')}
      <span>KiCad Happy vs ${short(a.base)}</span>`
     : a ? `<span>KiCad Happy · ${a.count} findings · ${a.diagnostics ? 'Incomplete report' : 'Baseline'}</span>` : ''}
    ${result.connectors?.changed ? `<span>${result.connectors.changed} changed pads</span>` : ''}
    ${['erc','drc','parity'].filter(key => result[key]).map(key => {
      const x = result[key];
      return `<span title="${x.base ? 'Since ' + short(x.base) + ' · ' + x.newCount + ' new · ' + x.resolvedCount + ' resolved' : 'First report'}">${key === 'parity' ? 'Parity' : key.toUpperCase()} ${x.error + x.warning}</span>`;
    }).join('')}
    ${result.skipped ? `<span>${h(result.skipped)}</span>` : ''}
    ${result.error ? `<span class="sync-error">${h(result.error)}${hosted ? '' : ' Retrying.'}</span>` : ''}
  </div>`;
}

function chrome() {
  gitStatus();
  $('nav').innerHTML = tab('review', 'boards', 'Boards', page !== 'activity') +
    tab('activity', 'activity', 'Activity', page === 'activity');
  $('rail').innerHTML = `<div class="rail-top">${label('Boards')}<div class="board-list">
    ${index.boards.map(b => {
      const active = board === b && page !== 'activity';
      const r = active ? rev : b.revisions[0];
      return `<button class="board-choice" data-act="board" data-board="${h(b.id)}" aria-pressed="${active}" title="${h(b.name)}">
        <span class="board-icon">${icon('board', 21)}</span>
        <span><b>${h(badge(b.id))}</b><small>${h(r.label)} <i>·</i> ${r.kind === 'main' ? 'Main' : r.kind === 'tag' ? 'Tag' : 'Branch'}</small></span>
        ${active ? icon('right', 15) : ''}</button>`;
    }).join('')}</div></div>
    <div class="recent">${label('Recent commits')}
      ${activity().slice(0, 3).map(({ b, r, c }) => `<button class="recent-item" ${openAttrs(b, r, c)} title="${h(c.subject)}">
        <span class="recent-heading"><b>${h(badge(b.id))}</b> · ${h(r.label)}<span>${date(c.date).split(',')[0]}</span></span>
        <span class="recent-subject">${h(c.subject)}</span>
        <span class="recent-by">${h(c.author)}</span>
      </button>`).join('')}
      <button class="inline" data-act="page" data-page="activity">All activity ${icon('arrow', 14)}</button>
    </div>`;
}

function openAttrs(b, r, c) {
  return `data-act="snapshot" data-board="${h(b.id)}" data-rev="${h(r.id)}" data-sha="${h(c.sha)}"`;
}

function heading() {
  const choices = board.revisions.map(r => [r.id, r.label + ' · ' + r.ref]);
  const older = rev.history.length && change !== rev.history[0];
  return `<div class="heading">
    <div class="identity">
      <div class="title-line"><h1>${h(board.name)}</h1>
        <span class="revision" title="${choices.length > 1 ? 'Switch board revision' : h(rev.ref)}">${h(rev.label)}${choices.length > 1 ? icon('down', 14) +
          `<select id="revision" aria-label="Board revision">${options(choices, rev.id)}</select>` : ''}</span>
      </div>
      <div class="meta">${linkRef(rev)}<i></i>${commit(change.sha)}
        ${backToReview ? `<button class="inline" data-act="back-review">${icon('arrow', 14)}Back to resolved · ${short(backToReview.sha)}</button>` :
          older ? `<button class="inline" data-act="latest">Back to latest</button>` :
          change.date ? `<span class="updated">${date(change.date)}</span>` : ''}
      </div>
    </div>
    <div class="actions">
      <button class="btn" data-act="page" data-page="activity" id="auto" title="See review activity and status">${syncButton()}</button>
      <button class="btn primary" data-act="checks">${icon('checks', 17)}${hosted ? 'Saved checks' : 'Run checks'}</button>
    </div>
  </div>
  <nav class="tabs" aria-label="Board details">
    ${tab('review', 'review', 'Review', page === 'review')}
    ${tab('history', 'history', 'History', page === 'history')}
    ${tab('requirements', 'doc', 'Requirements', page === 'requirements')}
  </nav>`;
}

function timeline(items, all) {
  return `<section class="panel timeline">
    <div class="timeline-title"><h2>${all ? 'Board commits' : 'Board history'}</h2><span>${items.length} commit${items.length === 1 ? '' : 's'}</span></div>
    ${items.map(({ b, r, c }) => `<article class="event">
      <div class="event-mark">${icon('commit', 19)}</div>
      <div>
        ${all ? `<div class="event-ref"><b>${h(badge(b.id))} · ${h(r.label)}</b>${linkRef(r)}</div>` : ''}
        <button class="subject" ${openAttrs(b, r, c)}>${h(c.subject)}</button>
        <div class="byline">${h(c.author)} <i>·</i> ${date(c.date)} at ${time(c.date)} ${commit(c.sha)}</div>
        ${reviewStatus(b, r, c)}
      </div>
      <button class="btn" ${openAttrs(b, r, c)}>${!all && c === change ? 'Selected' : 'Review'} ${icon('right', 14)}</button>
    </article>`).join('')}
    ${items.length ? '' : blank('No board history for this ref.')}
  </section>`;
}

function requirements() {
  const row = (field, value) => `<div><dt>${h(field)}</dt><dd>${value}</dd></div>`;
  const docs = rev.documents.map(d => ext(d.url, icon('doc') + h(d.name) + icon('link', 14), 'doc')).join('');
  return `<div class="details">
    <section class="panel info"><h2>Board record</h2>
      <p>Recorded at the ${h(rev.ref)} tip. Ownership and status come from the board’s status file when available.</p>
      <dl>
        ${row('Owner', h(rev.owner))}${row('Status', h(rev.status))}
        ${row('Ref tip', commit(rev.sha))}${row('Design commit', commit(change.sha))}
        ${row('Source', h(rev.kind === 'main' ? 'Main branch' : rev.kind === 'tag' ? 'Tag' : 'Development branch'))}
        ${rev.aliases?.length ? row('Same design', h(rev.aliases.join(', '))) : ''}
      </dl>
      <h3>Source documents</h3>${docs || '<p>No source documents recorded.</p>'}
    </section>
    <section class="panel info"><h2>Review requirements</h2>
      <p>Repository checklist from ${ext(github + '/blob/main/docs/review-process.md', 'review-process.md')}. Approval evidence and issue-specific requirements are not tracked here.</p>
      <h3>Schematic</h3><p>Match connector pinouts to the harness, verify power protection and ratings, and document ERC exceptions.</p>
      <h3>Layout</h3><p>Confirm connector orientation and pin 1, check clearances and return paths, and document DRC exceptions.</p>
      <h3>Fabrication</h3><p>Only a tagged GitHub Release is an official fabrication output. A branch, a commit on main or a local check alone cannot establish release status.</p>
      ${ext(github + '/releases', 'View GitHub Releases' + icon('link', 14), 'inline')}
    </section>
  </div>`;
}

function unmount() {
  drawing++;
  viewer?.destroy();
  viewer = null;
}

function render() {
  ++epoch;
  ++comparison;
  pane?.destroy();
  pane = issue = activeTarget = pendingTarget = null;
  unmount();
  expanded = false;
  document.body.classList.remove('expanded');
  document.title = (page === 'activity' ? 'Activity' : badge(board.id) + ' ' + rev.label) + ' · LHRE Hardware';
  history.replaceState(null, '', '?' + new URLSearchParams({ ...ids(), page }));
  chrome();
  if (page === 'activity') {
    $('main').innerHTML = `<div class="heading"><div><h1>Activity</h1>
      <p class="subtext">Design changes across branches · Shared commits appear once per project</p></div>
      <select class="field" aria-label="Filter activity" id="filter">${options([['all', 'All boards'], ...index.boards.map(b => [b.id, badge(b.id)])], 'all')}</select></div>
      <section class="panel" id="sync-info">${syncInfo()}</section>
      <div id="events">${timeline(activity(), true)}</div>`;
    return;
  }
  $('main').innerHTML = heading() + (page === 'history' ? '<div id="events">' + timeline(rev.history.map(c => ({ b: board, r: rev, c })), false) + '</div>'
    : page === 'requirements' ? requirements() : `<div class="review-grid">
    <section class="panel design" id="design" aria-label="Design viewer">
      <div id="bar"></div><div id="drawing">${blank('Loading design…')}</div><div id="selection"></div>
    </section>
    ${sidebar()}
  </div>`);
  if (page === 'review') {
    loadDesign();
    pane = reviewPane($('review-side'), ids(), {
      initialPanel: panelToOpen, initialIssue: issueToOpen,
      initialFilters, onPrevious: previousFinding, onLocation: jumpToFinding, onSelect: selectFinding, notify
    });
    panelToOpen = 'findings';
    initialFilters = issueToOpen = null;
  }
}

function bar() {
  const sch = mode === 'schematic';
  const source = !snapshot ? '' : sch
    ? (snapshot.schematic && file && snapshot.schematic.slice(0, snapshot.schematic.lastIndexOf('/') + 1) + file)
    : snapshot.pcb;
  $('bar').innerHTML = `<div class="seg" role="group" aria-label="Design view">
    <button data-act="pcb" aria-pressed="${!sch}">${icon('board')}PCB</button>
    <button data-act="schematic" aria-pressed="${sch}">${icon('schematic')}Schematic</button></div>
    <div class="bar-actions">
      ${!hosted && sch && index.kicad && snapshot?.schematic ? `<button class="plain" data-act="plot" title="Open all sheets plotted by KiCad ${h(index.kicad)}">${icon('doc', 15)}PDF</button>` : ''}
      ${source ? ext(blob(change.sha, source), '<span class="source-label">Source</span>' + icon('link', 15), 'plain') : ''}
      <button class="plain square" aria-label="${expanded ? 'Restore' : 'Expand'} viewer" title="${expanded ? 'Restore (Esc)' : 'Expand viewer'}" data-act="expand">${icon(expanded ? 'collapse' : 'expand', 17)}</button>
    </div>`;
}

async function loadDesign() {
  const token = epoch;
  mode = 'pcb';
  snapshot = layout = selection = file = instance = review = connector = null;
  bar();
  footer();
  compare();
  try {
    const data = await api('pcb', ids());
    if (token !== epoch) return;
    ({ snapshot, layout } = data);
    file = snapshot.files[0];
    if (!layout?.footprints.length && snapshot.schematic) mode = 'schematic';
    if (pendingTarget) jumpToFinding(pendingTarget);
    else draw();
  } catch (err) {
    if (token === epoch) $('drawing').innerHTML = blank(err.message);
  }
}

function currentSheet(ref) {
  const raw = layout?.footprints.find(fp => fp.ref === ref)?.sheetfile;
  return snapshot.files.find(path => path === raw || path.split('/').at(-1) === raw);
}

async function draw(target = null) {
  if (!snapshot) return;
  unmount();
  const token = drawing;
  const box = $('drawing');
  bar();
  footer();
  box.innerHTML = blank('Loading ' + (mode === 'pcb' ? 'layout' : 'sheet') + '…');
  try {
    if (mode === 'pcb') {
      if (!layout?.footprints.length) {
        box.innerHTML = blank('No populated PCB at this commit.');
        return;
      }
      box.replaceChildren();
      viewer = mountPCB(box, layout, { onSelect: picked });
    } else {
      if (!file) {
        box.innerHTML = blank('No schematic at this commit.');
        return;
      }
      const data = await api('schematic', { ...ids(), file });
      if (token !== drawing) return;
      box.replaceChildren();
      const refFiles = Object.fromEntries((layout?.footprints || []).filter(f => f.sheetfile).map(f => [f.ref, f.sheetfile]));
      viewer = mountSchematic(box, data, {
        file, refFiles, files: snapshot.files, instanceId: instance, onSelect: picked,
        onSheet(next, ref, number, id) {
          file = next;
          instance = id;
          picked(null);
          draw(ref ? { ref, number } : null);
        }
      });
    }
    if (target) focusPart(target);
  } catch (err) {
    if (token === drawing) box.innerHTML = blank(err.message);
  }
}

function focusPart(target) {
  if (!viewer) return;
  let ok;
  focusing = Boolean(target.view);
  try {
    ok = focusing ? viewer.focusTarget(target) : viewer.focus(target.ref, target.number);
    if (focusing && ok) pane?.markTarget(target);
  } finally { focusing = false; }
  if (ok === false) {
    activeTarget = null;
    picked(null);
    notify('Could not locate ' + (target.label || target.ref) + ' in this view.');
  }
}

function selectFinding(finding) {
  const wasFocused = activeTarget;
  issue = finding;
  activeTarget = pendingTarget = null;
  if (!issue?.targets.length && (wasFocused || issue) && snapshot) {
    picked(null);
    draw();
  }
}

function jumpToFinding(target) {
  if (!snapshot) { pendingTarget = target; return; }
  pendingTarget = null;
  activeTarget = target;
  const sch = target.view === 'schematic';
  const nextFile = sch && (target.file || currentSheet(target.ref));
  if (sch && !snapshot.files.includes(nextFile)) {
    notify('The linked sheet is unavailable in this snapshot.');
    activeTarget = null;
    return;
  }
  const same = viewer && mode === target.view && (!sch || (file === nextFile && instance === target.instanceId));
  if (sch) {
    file = nextFile;
    instance = target.instanceId;
  }
  mode = target.view;
  selection = null;
  if (same) focusPart(target);
  else draw(target);
  if (matchMedia('(max-width: 925px)').matches) $('design').scrollIntoView({ block: 'start' });
}

function picked(data) {
  if (!focusing && activeTarget) {
    activeTarget = null;
    pane?.markTarget(null);
  }
  if (data?.ref) {
    const fp = layout?.footprints.find(f => f.ref === data.ref);
    const pad = fp?.pads.find(p => data.number && p.number === String(data.number));
    selection = { ...data, number: data.number && String(data.number), value: data.value || fp?.value, net: data.net || pad?.net };
  } else selection = null;
  footer();
  const match = review?.parts.find(p => p.ref === selection?.ref);
  if (match && connector !== match) { connector = match; inspector(); }
  document.querySelectorAll('.pin').forEach(row => {
    const selected = selection?.ref === connector?.ref && row.dataset.pin === selection?.number;
    row.setAttribute('aria-pressed', String(selected));
    if (selected && (row.offsetTop < row.parentElement.scrollTop ||
      row.offsetTop + row.offsetHeight > row.parentElement.scrollTop + row.parentElement.clientHeight)) {
      row.parentElement.scrollTop = row.offsetTop - 15;
    }
  });
}

function crossProbe(next) {
  if (!activeTarget || !issue) return;
  const candidates = issue.targets.filter(t => t.view === next);
  if (!selection) return candidates.length === 1 ? candidates[0] : null;
  return candidates.find(t => t.ref === selection.ref && (!selection.number || t.number === selection.number));
}

function footer() {
  const target = mode === 'pcb' ? 'schematic' : 'pcb';
  const action = '<button class="inline" data-act="' + target + '">' +
    (target === 'pcb' ? 'Show on PCB' : 'Show on schematic') + ' ' + icon('arrow', 14) + '</button>';
  if (activeTarget && issue && !selection && activeTarget.view === mode) {
    $('selection').innerHTML = `<div class="chosen">${icon('target', 15)}<b>${h(issue.rule)}</b>
      <code title="${h(activeTarget.label)}">${h(activeTarget.label)}</code></div>
      ${crossProbe(target) ? action : `<button class="inline" data-act="return-finding">View finding ${icon('arrow', 14)}</button>`}`;
    return;
  }
  $('selection').innerHTML = !selection ?
    `${icon('target', 15)}<span>${mode === 'pcb' ? 'Select a pad or search for a reference or net' : 'Select a symbol or open a sheet'}</span>` :
    `<div class="chosen"><b>${h(selection.ref)}${selection.number ? (mode === 'pcb' ? ' · Pad ' : ' · Pin ') + h(selection.number) : ''}</b>
       <code title="${h(selection.net || selection.value)}">${h(selection.net || selection.value)}</code></div>
       ${action}`;
}

function switchMode(next) {
  if (mode === next || !snapshot) return;
  const alternate = crossProbe(next);
  if (alternate) return jumpToFinding(alternate);
  activeTarget = null;
  pane?.markTarget(null);
  mode = next;
  if (mode === 'schematic' && selection) {
    file = currentSheet(selection.ref) || snapshot.files[0];
    instance = undefined;
  }
  draw(selection);
}

async function compare(base) {
  const token = ++comparison;
  const box = $('inspector');
  box.innerHTML = blank('Reading connector assignments…');
  try {
    const data = await api('review', { ...ids(), ...(base ? { base } : {}) });
    if (token !== comparison) return;
    review = data;
    connector = review.parts.find(p => p.ref === selection?.ref) || review.parts[0];
    inspector();
  } catch (err) {
    if (token === comparison) box.innerHTML = blank(err.message);
  }
}

function inspector() {
  const { parts, changed, comparable, base } = review;
  const older = rev.history.slice(rev.history.indexOf(change) + 1);
  const bases = new Map(older.map(c => [c.sha, short(c.sha) + ' · ' + c.subject.slice(0, 52)]));
  if (change.parent && !bases.has(change.parent)) bases.set(change.parent, short(change.parent) + ' · Parent');
  const comparisonRow = base && (comparable || bases.size > 1) ? `<div class="compare">
    <span class="base">${short(base)}${bases.size > 1 ? icon('down', 13) +
    `<select aria-label="Compare against" id="base">${options([...bases], base)}</select>` : ''}</span>
    ${icon('arrow', 15)}${commit(change.sha)}</div>` : '';
  const net = s => s === null ? '—' : h(s.replace(/^\//, '')) || 'No net';
  const title = comparable ? 'Pin changes' : 'Connector pinout';
  const count = parts.filter(p => p.changed).length;
  const subtitle = comparable
    ? (changed ? `${changed} pad${changed === 1 ? '' : 's'} changed across ${count} connector${count === 1 ? '' : 's'}` : 'No connector assignments changed')
    : 'No earlier populated layout for this comparison.';
  $('inspector').innerHTML = `<div class="inspector-head">
    <div class="title-line"><h2>${title}</h2></div>
    ${comparisonRow}
    ${!comparable || !changed || count > 1 ? `<p class="note">${subtitle}</p>` : ''}
  </div>
  ${!connector ? blank('No numbered connector pads in this snapshot.') : `
  <div class="part">
    <label class="part-select">
      <b>${h(connector.ref)}</b><span>${h(connector.value)}</span>${icon('down', 15)}
      <select aria-label="Connector" id="part">${options(parts.map(p => [p.ref, p.ref + ' · ' + p.value + (p.changed ? ' (' + p.changed + ' changed)' : '')]), connector.ref)}</select>
    </label>
    <div class="part-meta">${comparable && connector.changed
      ? `<span class="changed-dot"></span>${connector.changed} of ${connector.pins.length} pads changed`
      : `${connector.pins.length} pads${comparable ? ' · Unchanged' : ''}`}
      ${connector.pins.some(p => p.after !== null) ? `<button class="inline" data-act="locate">${icon('target', 14)}Locate</button>` : ''}</div>
  </div>
  <div class="pin-grid${comparable ? '' : ' single'}">
    <div class="pin-heading"><span>Pad</span>${comparable ? '<span>Before</span><span></span><span>After</span>' : '<span>Net assignment</span>'}</div>
    <div class="pins">${connector.pins.map(p =>
      `<button class="pin${p.changed ? ' modified' : ''}" data-act="pin" data-pin="${h(p.number)}"
        aria-pressed="${selection?.ref === connector.ref && selection.number === p.number}"
        title="${h(p.after === null ? 'Removed from selected commit' : 'Locate ' + connector.ref + ' pad ' + p.number + ' · ' + (p.after || 'No net'))}" ${p.after === null ? 'disabled' : ''}>
        <b>${h(p.number)}</b>${comparable ? `<span>${net(p.before)}</span>${p.changed ? icon('arrow', 13) : '<span></span>'}` : ''}
        <span>${net(p.after)}</span></button>`).join('')}</div>
  </div>
  <div class="advice">${icon('info', 17)}<span>${connector.changed
    ? 'Check the changed assignments against the harness pinout before sign-off.'
    : 'Select a pad to locate it in the design.'}</span></div>`}`;
}

function expand() {
  expanded = !expanded;
  document.body.classList.toggle('expanded', expanded);
  bar();
}

async function refresh(manual = false) {
  if (refreshing) return;
  refreshing = true;
  let failed = false;
  $('refresh').disabled = true;
  try {
    const next = !hosted && manual && index?.monitor.enabled ? await api('sync', {}, true)
      : await api('index', manual || hosted ? { refresh: 1 } : {});
    const first = !index;
    const published = hosted && !first && index.checked !== next.checked;
    const same = index && JSON.stringify(next.boards) === JSON.stringify(index.boards);
    const oldResult = rev && outcome(rev, change);
    const monitorChanged = JSON.stringify(index?.monitor) !== JSON.stringify(next.monitor);
    const current = board?.id || initial.get('board');
    const revision = rev?.id || initial.get('rev');
    const pinned = change && (change !== rev.history[0] || issue || backToReview) ? change.sha : null;
    const previous = change?.sha;
    index = next;
    select(current, revision, first ? initial.get('sha') : pinned);
    if (first && (issueToOpen || initialFilters) && ((initial.get('sha') && change.sha !== initial.get('sha')) ||
      board.id !== initial.get('board') || rev.id !== initial.get('rev'))) {
      issueToOpen = initialFilters = null;
      notify('The linked snapshot is unavailable. Showing the latest design.');
    }
    if (first || change.sha !== previous || rev.id !== revision || (!same && page === 'requirements')) {
      backToReview = null;
      render();
    } else {
      if (!same) {
        chrome();
        if (page !== 'activity') {
          $('main').querySelector('.heading').remove();
          $('main').querySelector('.tabs').remove();
          $('main').insertAdjacentHTML('afterbegin', heading());
        }
      }
      if (!same || monitorChanged || published) {
        if (page === 'activity') {
          const filter = $('filter').value;
          $('events').innerHTML = timeline(activity().filter(({b}) => filter === 'all' || b.id === filter), true);
        }
        if (page === 'history') $('events').innerHTML = timeline(rev.history.map(c => ({ b: board, r: rev, c })), false);
        const result = outcome(rev, change);
        if (published || (result?.when && result.when !== oldResult?.when)) pane?.refresh();
      }
    }
    if (!first && (!same || manual || published)) {
      if (hosted) notify(published || !same ? 'Published reviews updated.' : 'No newer review published.');
      else notify(next.monitor.error || (same ? 'Branches checked. No new designs.' : 'Branch history updated.'));
    }
  } catch (err) {
    if (!board) $('main').innerHTML = blank(err.message + ' Use Refresh to retry.');
    failed = true;
    $('status').textContent = 'Refresh failed';
    notify(err.message);
  } finally {
    refreshing = false;
    $('refresh').disabled = false;
    if (index && !failed) gitStatus();
  }
}

function previousFinding(sha, id) {
  if (!rev.history.some(c => c.sha === sha)) {
    notify('The earlier commit is no longer available.');
    return;
  }
  backToReview = { ...ids(), filters: pane.getFilters() };
  issueToOpen = id;
  select(board.id, rev.id, sha);
  navigate('review', true);
}

function openFindings(panel = 'findings') {
  if (page !== 'review') navigate('review');
  pane?.show(panel);
  $('review-side')?.scrollIntoView({ block: 'nearest' });
}

function navigate(next, keepReturn = false) {
  if (!keepReturn) backToReview = null;
  page = next;
  render();
  window.scrollTo(0, 0);
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-act]');
  if (!button) return;
  const d = button.dataset;
  switch (d.act) {
    case 'refresh': refresh(true); break;
    case 'page': navigate(d.page); break;
    case 'latest': select(board.id, rev.id); navigate('review'); break;
    case 'board':
    case 'snapshot':
      initialFilters = d.delta ? { change: d.delta } : null;
      select(d.board, d.rev, d.sha);
      navigate('review');
      break;
    case 'back-review':
      initialFilters = backToReview.filters;
      select(backToReview.board, backToReview.rev, backToReview.sha);
      navigate('review');
      break;
    case 'return-finding':
      if (expanded) expand();
      openFindings();
      break;
    case 'checks':
      showChecks({ params: ids(), title: badge(board.id) + ' ' + rev.label, kicad: index.kicad, openFindings, report: pane?.report,
        base: page === 'review' && review?.sha === change.sha ? review.base : null, notify });
      break;
    case 'plot': nativePlot(button, ids(), notify); break;
    case 'pcb':
    case 'schematic': switchMode(d.act); break;
    case 'expand': expand(); break;
    case 'pin':
    case 'locate': {
      activeTarget = pendingTarget = null;
      pane?.markTarget(null);
      const target = { ref: connector.ref, number: d.pin };
      const next = currentSheet(target.ref);
      if (mode === 'schematic' && next && next !== file) {
        file = next;
        instance = undefined;
        draw(target);
      } else focusPart(target);
      if ($('design').getBoundingClientRect().top < -20) $('design').scrollIntoView({ block: 'start' });
      break;
    }
  }
});

document.addEventListener('change', ({ target }) => {
  if (target.id === 'revision') {
    select(board.id, target.value);
    navigate(page);
  } else if (target.id === 'base') {
    compare(target.value);
  } else if (target.id === 'part') {
    connector = review.parts.find(p => p.ref === target.value);
    inspector();
  } else if (target.id === 'filter') {
    $('events').innerHTML = timeline(activity().filter(({ b }) => target.value === 'all' || b.id === target.value), true);
  }
});
document.addEventListener('keydown', e => { if (expanded && e.key === 'Escape') expand(); });
$('refresh').innerHTML = icon('refresh', 16);
$('repo').innerHTML = icon('github', 21);
setInterval(() => { if (!document.hidden) refresh(); }, hosted ? 180000 : 6000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
refresh(false);
