import { api, hosted, icon } from './ui.js';
import { mountFindings } from './findings.js';

// A job belongs to a project snapshot, even if the user navigates while it runs.
const jobs = new Map();

export function reviewPane(host, params, { initialPanel, initialIssue, initialFilters, onPrevious, onLocation, onSelect, notify }) {
  const key = new URLSearchParams(params).toString();
  let disposed = false, list, report, request = 0;
  let selectedId = initialIssue, panel = initialPanel, lastTarget, filters = initialFilters;
  const findings = host.querySelector('#findings');
  const connectors = host.querySelector('#inspector');
  const status = host.querySelector('#run-status');
  const count = host.querySelector('#issue-count');

  function updateLink() {
    const query = new URLSearchParams(location.search);
    if (panel === 'connectors') query.set('panel', panel);
    else query.delete('panel');
    if (selectedId && panel === 'findings') query.set('issue', selectedId);
    else query.delete('issue');
    const change = list?.getFilters?.().change ?? filters?.change;
    if (panel === 'findings' && (change === 'new' || change === 'resolved')) query.set('change', change);
    else query.delete('change');
    history.replaceState(null, '', '?' + query);
  }

  function show(next) {
    if (disposed) return;
    const returning = panel !== next;
    panel = next;
    findings.hidden = next !== 'findings';
    connectors.hidden = next !== 'connectors';
    host.querySelectorAll('[data-panel]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.panel === panel));
    });
    status.hidden = !status.textContent || findings.hidden;
    updateLink();
    if (returning && panel === 'findings' && selectedId) {
      const target = lastTarget || report?.findings.find(f => f.id === selectedId)?.targets[0];
      if (target) onLocation(target);
    }
  }

  function render(result) {
    filters = list?.getFilters?.() || filters;
    list?.destroy();
    report = result;
    count.textContent = result.state === 'ready' ? result.findings.length : '';
    if (result.state === 'ready' && selectedId && !result.findings.some(f => f.id === selectedId)) {
      selectedId = lastTarget = null;
      onSelect(null);
      updateLink();
      notify('This finding is absent from the current report.');
    }
    list = mountFindings(findings, result, {
      selectedId, filters, onPrevious, onFilter: updateLink,
      onSelect(id) {
        if (disposed || findings.hidden) return;
        selectedId = id;
        lastTarget = null;
        updateLink();
        onSelect(id ? result.findings.find(f => f.id === id) : null);
      },
      onJump(target) {
        if (!disposed && !findings.hidden) onLocation(target);
      },
      onRun() { load(true); }
    });
    updateLink();
  }

  async function load(run) {
    const token = ++request;
    const saved = report?.state === 'ready' ? report : null;
    const empty = { ...params, available: report?.available ?? true, version: report?.version,
      findings: [], diagnostics: [], rawCount: 0 };
    try {
      if (!hosted && run && !jobs.has(key)) {
        const job = api('check', { ...params, kind: 'advisory' }, true).finally(() => jobs.delete(key));
        jobs.set(key, job);
      }
      const pending = jobs.get(key);
      status.textContent = '';
      status.hidden = true;
      if (pending) render({ ...empty, state: 'running' });
      const data = await (pending || api('findings', params));
      if (disposed || token !== request) return;
      if (data.sha !== params.sha) throw new Error('The report did not match this commit.');
      render(data);
      if (run) notify('KiCad Happy finished. Findings updated.');
    } catch (err) {
      if (disposed || token !== request) return;
      if (saved) {
        render(saved);
        status.textContent = err.message + ' Showing the last successful run.';
        status.hidden = findings.hidden;
      } else render({ ...empty, state: 'error', message: err.message });
    }
  }

  const changePanel = event => {
    const button = event.target.closest('[data-panel]');
    if (button) show(button.dataset.panel);
  };
  host.addEventListener('click', changePanel);
  show(panel);
  load(false);
  return {
    show,
    getFilters: () => list?.getFilters?.() || filters,
    refresh() {
      if (!jobs.has(key)) load(false);
    },
    markTarget(target) {
      if (target) lastTarget = target;
      list?.markTarget?.(target);
    },
    get report() { return report; },
    destroy() {
      disposed = true;
      list?.destroy();
      host.removeEventListener('click', changePanel);
    }
  };
}

export function sidebar() {
  return `<section class="panel review-side" id="review-side" aria-label="Review tools">
    <nav class="review-switch" aria-label="Inspect design">
      <button data-panel="findings">${icon('checks')} Findings <span id="issue-count"></span></button>
      <button data-panel="connectors">${icon('connector')} Connectors</button>
    </nav>
    <div id="run-status" role="status" hidden></div>
    <div id="findings"><div class="waiting">Reading review findings…</div></div>
    <div class="inspector" id="inspector" aria-label="Connector inspection" hidden></div>
  </section>`;
}
