import { api, commit, h, icon, time } from './ui.js';

const dialog = document.getElementById('checks');
let context, busy;
const reports = new Map();

function details(result) {
  const { totals, groups } = result;
  return `<div class="totals">${totals.error} errors · ${totals.warning} warnings</div>` +
    groups.map(group => `<details class="violations">
      <summary><span class="${h(group.severity)}">${h(group.severity)}</span>
        ${h(group.type.replaceAll('_', ' '))} (${group.issues.length})</summary>
        ${group.issues.map(v => `<div class="issue"><b>${h(v.message)}</b>
          ${v.sheet ? `<span>Sheet ${h(v.sheet)}</span>` : ''}
          ${v.items.map(i => `<span>${h(i.text)}${Number.isFinite(i.x) ? ` · ${i.x.toFixed(2)}, ${i.y.toFixed(2)} mm` : ''}</span>`).join('')}
        </div>`).join('')}
      </details>`).join('');
}

function summary(result) {
  if (!result) return '';
  if (result.error) return `<p class="error">${h(result.error)}</p>`;
  if (result.reports) {
    return `<p>Completed at ${time(result.when)}. Review the original kicad-happy reports.</p>
      <button class="inline" data-save="schematic">Schematic JSON</button> ·
      <button class="inline" data-save="pcb">PCB JSON</button>`;
  }
  if (result.parts) {
    const number = result.parts.reduce((sum, p) => sum + p.pins.length, 0);
    return `<p>${result.parts.length} connectors · ${number} numbered pins. ${result.comparable
      ? `${result.changed} assignments changed since ${commit(result.base)}.`
      : 'No previous populated layout for comparison.'}</p>`;
  }
  return `<p>Completed at ${time(result.when)} with KiCad ${h(result.version)}</p>${details(result)}
    ${result.parity ? `<h3>Schematic parity</h3>${details(result.parity)}` :
      result.kind === 'drc' ? '<p>No schematic parity report available.</p>' : ''}`;
}

function reportKey(kind) {
  return context.params.board + context.params.sha + kind + (kind === 'pins' ? context.base : '');
}

function render() {
  const { params, title, kicad } = context;
  const checks = [
    ['pins', 'Connector assignments', 'Compare numbered connector pads against the selected baseline.'],
    ['erc', 'Electrical rules (ERC)', 'Run KiCad on the full schematic hierarchy.'],
    ['drc', 'Design rules (DRC)', 'Check saved copper zones and layout rules. KiCad 10 also checks schematic parity.']
  ];
  if (context.advisory) checks.push(['advisory', 'kicad-happy analysis', 'Run the configured local scripts and export advisory JSON reports.']);
  dialog.innerHTML = `<div class="dialog-title"><h2 id="check-title">Run checks</h2>
    <button class="plain square" id="close-checks" aria-label="Close checks">${icon('close', 20)}</button></div>
    <div class="check-body">
    <div class="meta"><b>${h(title)}</b>${commit(params.sha)}</div>
    <p>${kicad ? 'KiCad ' + h(kicad) + ' runs on a temporary copy of this commit. Library settings can affect findings.' :
    'KiCad CLI unavailable. Set KICAD_CLI to the executable path and restart to enable ERC and DRC.'}</p>
    ${checks.map(([kind, heading, description]) => {
      const key = reportKey(kind);
      const result = reports.get(key);
      return `<section class="check-section"><div class="check-start"><div>
        <h3>${heading}</h3><p>${description}</p></div>
        <button class="btn" data-check="${kind}" ${busy || (['erc', 'drc'].includes(kind) && !kicad) ? 'disabled' : ''}>
          ${busy === key ? 'Running…' : result ? 'Rerun' : 'Run'}</button></div>
          ${busy === key ? '<div class="progress"></div>' : summary(result)}</section>`;
    }).join('')}
    <p>Reports stay in this tab. Checks do not grant design approval.</p>
    </div>`;
}

dialog.addEventListener('click', async e => {
  if (e.target.closest('#close-checks')) dialog.close();
  const save = e.target.closest('[data-save]')?.dataset.save;
  if (save) {
    const report = reports.get(reportKey('advisory')).reports[save];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    link.download = context.params.board + '-' + context.params.sha.slice(0, 7) + '-' + save + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    return;
  }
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

export function showChecks(data) {
  context = data;
  render();
  dialog.showModal();
  dialog.scrollTop = 0;
}

export async function nativePlot(button, params, notify) {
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
