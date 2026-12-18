import { api, commit, date, h, hosted, icon, time } from './ui.js';

const dialog = document.getElementById('checks');
let context, busy;
const reports = new Map();

function details(result) {
  const { totals, groups, comparison } = result;
  const rows = list => list.map(group => `<details class="violations">
    <summary><span class="${h(group.severity)}">${h(group.severity)}</span>
      ${h(group.type.replaceAll('_', ' '))} (${group.issues.length})</summary>
      ${group.issues.map(v => `<div class="issue">${v.change === 'new' ? '<span class="delta new">New</span>' : ''}<b>${h(v.message)}</b>
        ${v.sheet ? `<span>Sheet ${h(v.sheet)}</span>` : ''}
        ${v.items.map(i => `<span>${h(i.text)}${Number.isFinite(i.x) ? ` · ${i.x.toFixed(2)}, ${i.y.toFixed(2)} mm` : ''}</span>`).join('')}
      </div>`).join('')}
    </details>`).join('');
  const current = `<div class="totals">${totals.error} errors · ${totals.warning} warnings</div>`;
  if (!comparison) return current + rows(groups);
  const added = groups.map(g => ({ ...g, issues: g.issues.filter(v => v.change === 'new') })).filter(g => g.issues.length);
  const changes = (label, count, list) => count ?
    `<details class="review-diff"><summary>${count} ${label}</summary>${rows(list)}</details>` :
    `<div class="review-diff">0 ${label}</div>`;
  return current + `<div class="review-diff">Since ${commit(comparison.sha)} · ${comparison.unchangedCount} still present</div>` +
    changes('new', comparison.newCount, added) +
    changes('resolved in this report', comparison.resolvedCount, comparison.resolved) +
    `<details class="review-diff"><summary>All current issues</summary>${rows(groups)}</details>`;
}

function summary(result) {
  if (!result) return '';
  if (result.error) return `<p class="error">${h(result.error)}</p>`;
  if (result.parts) {
    const number = result.parts.reduce((sum, p) => sum + p.pins.length, 0);
    return `<p>${result.parts.length} connectors · ${number} numbered pins. ${result.comparable
      ? `${result.changed} assignments changed since ${commit(result.base)}.`
      : 'No previous populated layout for comparison.'}</p>`;
  }
  return `<p>Completed ${hosted ? date(result.when) + ' ' : ''}at ${time(result.when)} with KiCad ${h(result.version)}</p>${details(result)}
    ${result.parity ? `<h3>Schematic parity</h3>${details(result.parity)}` :
      result.kind === 'drc' ? '<p>No schematic parity report available.</p>' : ''}`;
}

function reportKey(kind) {
  return context.params.board + context.params.rev + context.params.sha + kind + (kind === 'pins' ? context.base : '');
}

function render() {
  const { params, title, kicad, loading, loadError } = context;
  const checks = [
    ['pins', 'Connector assignments', 'Compare numbered connector pads against the selected baseline.'],
    ['erc', 'Electrical rules (ERC)', 'Run KiCad on the full schematic hierarchy.'],
    ['drc', 'Design rules (DRC)', 'Includes layout rules and saved zones. Missing connections are compared by count per net because KiCad can vary the endpoints.']
  ];
  const report = context.report;
  const download = source => '/api/report?' + new URLSearchParams({ ...params, source });
  dialog.innerHTML = `<div class="dialog-title"><h2 id="check-title">Run checks</h2>
    <button class="plain square" id="close-checks" aria-label="Close checks">${icon('close', 20)}</button></div>
    <div class="check-body">
    <div class="meta"><b>${h(title)}</b>${commit(params.sha)}</div>
    <p>${kicad ? 'KiCad ' + h(kicad) + ' runs on a temporary copy of this commit. Library settings can affect findings.' :
    'KiCad CLI unavailable. Set KICAD_CLI to the executable path and restart to enable ERC and DRC.'}</p>
    ${loading ? '<p>Loading saved checks…</p>' : loadError ? '<p class="error">Could not load saved checks.</p>' : ''}
    ${checks.map(([kind, heading, description]) => {
      const key = reportKey(kind);
      const result = reports.get(key);
      return `<section class="check-section"><div class="check-start"><div>
        <h3>${heading}</h3><p>${description}</p></div>
        <button class="btn" data-check="${kind}" ${busy || (['erc', 'drc'].includes(kind) && (!kicad || loading)) ? 'disabled' : ''}>
          ${busy === key ? 'Running…' : result ? 'Rerun' : 'Run'}</button></div>
          ${busy === key ? '<div class="progress"></div>' : summary(result)}</section>`;
    }).join('')}
    <section class="check-section">
      <div class="check-start"><div><h3>KiCad Happy</h3>
      <p>Inspect or rerun the advisory findings for this design.</p></div>
      <button class="btn" id="open-findings">Findings ${icon('right', 14)}</button></div>
      ${report?.state === 'ready' ? `<p>Saved locally at ${time(report.when)} ·
        <a class="inline" href="${h(download('schematic'))}">Schematic JSON</a> ·
        <a class="inline" href="${h(download('pcb'))}">PCB JSON</a></p>` : ''}
    </section>
    <p>Checks are saved on this computer. Resolved means the issue was absent from this run. These checks do not grant design approval.</p>
    </div>`;
}

async function showPublished(data) {
  const {params, title, base} = data;
  dialog.innerHTML = `<div class="dialog-title"><h2 id="check-title">Saved checks</h2>
    <button class="plain square" id="close-checks" aria-label="Close checks">${icon('close', 20)}</button></div>
    <div class="check-body">
      <div class="meta"><b>${h(title)}</b>${commit(params.sha)}</div>
      <div id="published-checks" aria-live="polite"><p>Loading saved checks…</p></div>
    </div>`;
  dialog.showModal();
  dialog.scrollTop = 0;
  // A missing native report must not hide available advisory or connector results.
  const [native, pins, advisory] = await Promise.allSettled([
    api('checks', params),
    api('review', {...params, ...(base ? {base} : {})}),
    data.report || api('findings', params)
  ]);
  if (context !== data || !dialog.open) return;
  const check = kind => {
    const result = native.value?.[kind];
    return result?.sha === params.sha ? summary(result) : '<p>No report published for this commit.</p>';
  };
  const report = advisory.value;
  const ready = report?.sha === params.sha && report.state === 'ready';
  dialog.querySelector('#published-checks').innerHTML = `
    <section class="check-section">
      <div class="check-start"><h3>KiCad Happy</h3>
        <button class="btn" id="open-findings">Findings ${icon('right',14)}</button></div>
      ${ready ? `<p>${report.findings.length} findings · ${date(report.when)} at ${time(report.when)}</p>
        ${report.comparison ? `<div class="review-diff">Since ${commit(report.comparison.sha)} ·
          ${report.comparison.newCount} new · ${report.comparison.resolvedCount} resolved</div>` : ''}`
        : '<p>No advisory report published for this commit.</p>'}
    </section>
    <section class="check-section">
      <div class="check-start"><h3>Connector assignments</h3>
        <button class="btn" id="open-connectors">Connectors ${icon('right',14)}</button></div>
      ${pins.value?.sha === params.sha ? summary(pins.value) : '<p>No connector comparison available.</p>'}
    </section>
    <section class="check-section"><h3>Electrical rules (ERC)</h3>${check('erc')}</section>
    <section class="check-section"><h3>Design rules (DRC)</h3>${check('drc')}</section>
    <p>GitHub Actions publishes these reports. Resolved means the issue was absent from this run. Checks do not grant design approval.</p>`;
}

dialog.addEventListener('click', async e => {
  if (e.target.closest('#close-checks')) dialog.close();
  if (e.target.closest('#open-findings, #open-connectors')) {
    dialog.close();
    context.openFindings(e.target.closest('#open-connectors') ? 'connectors' : 'findings');
    return;
  }
  if (hosted) return;
  const kind = e.target.closest('[data-check]')?.dataset.check;
  if (!kind || busy) return;
  const { params, base } = context;
  const key = reportKey(kind);
  busy = key;
  render();
  try {
    const result = kind === 'pins' ? await api('review', { ...params, ...(base ? { base } : {}) }) :
      await api('check', { ...params, kind }, true);
    reports.set(key, result);
  } catch (err) {
    reports.set(key, { error: err.message });
  } finally {
    busy = null;
    if (dialog.open) {
      render();
      if (reportKey(kind) === key) {
        const section = dialog.querySelector('[data-check="' + kind + '"]').closest('section');
        dialog.scrollTop = section.offsetTop - 66;
      }
    }
    else context.notify('Check finished. Open Run checks to view the result.');
  }
});

export async function showChecks(data) {
  context = data;
  if (hosted) return showPublished(data);
  data.loading = Boolean(data.kicad);
  render();
  dialog.showModal();
  dialog.scrollTop = 0;
  if (!data.loading) return;
  try {
    const saved = await api('checks', data.params);
    if (context !== data) return;
    for (const kind of ['erc', 'drc']) {
      if (saved[kind]?.sha === data.params.sha) reports.set(reportKey(kind), saved[kind]);
      else reports.delete(reportKey(kind));
    }
  } catch { data.loadError = true; }
  finally {
    data.loading = false;
    if (context === data && dialog.open) render();
  }
}

export async function nativePlot(button, params, notify) {
  if (hosted) return;
  const label = button.innerHTML;
  button.disabled = true;
  button.textContent = 'Plotting…';
  const preview = window.open('', '_blank');
  if (preview) {
    preview.opener = null;
    preview.document.title = 'LHRE · KiCad';
    preview.document.body.textContent = 'Plotting all schematic sheets with KiCad…';
  }
  try {
    const response = await fetch('/api/plot?' + new URLSearchParams(params), {
      method: 'POST', headers: { 'X-LHRE-Check': '1' }
    });
    if (!response.ok) throw new Error((await response.json()).error);
    const url = URL.createObjectURL(await response.blob());
    if (preview) preview.location.replace(url);
    else {
      const link = document.createElement('a');
      link.href = url;
      link.download = params.board + '-' + params.sha.slice(0, 7) + '.pdf';
      link.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 120000);
  } catch (err) {
    preview?.close();
    notify(err.message);
  } finally {
    button.disabled = false;
    button.innerHTML = label;
  }
}
