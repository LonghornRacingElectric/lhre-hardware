import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { compareFindings } from './compare-findings.mjs';
import { compareNative } from './compare-native.mjs';
import { writeJson } from './monitor.mjs';
import { analyze, configuration, readReport } from './report-store.mjs';
import { runCheck } from './checks.mjs';

export const NO_PROJECT = 'No matching KiCad project.';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../../', import.meta.url));
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Unlike a date sort or "the next row" in a log, this cannot cross to a
// sibling branch. Prefer the first parent lineage when reviewing a merge.
async function ancestorOrder(sha) {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(sha)) throw new Error('Invalid commit');
  const { stdout } = await run('git', ['rev-list', '--parents', '--topo-order', sha], {
    cwd: root, windowsHide: true, timeout: 15_000, maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' }
  });
  const parents = new Map(stdout.trim().split('\n').map(line => line.split(' ', 2)));
  const order = new Set();
  for (let parent = parents.get(sha); parent; parent = parents.get(parent)) order.add(parent);
  for (const id of parents.keys()) if (id !== sha) order.add(id);
  return order;
}

function nativePath(config, kind, sha, snapshot, version) {
  const key = hash([1, snapshot.pcb, snapshot.schematic, kind, version]).slice(0, 24);
  return join(config.root, 'native', sha + '-' + key + '.json');
}

async function readNative(config, kind, sha, snapshot, version) {
  try {
    const result = JSON.parse(await readFile(nativePath(config, kind, sha, snapshot, version), 'utf8'));
    if (result.sha === sha && result.version === version && result.kind === kind &&
        result.totals && Array.isArray(result.groups)) return result;
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('Cannot read saved', kind, sha, err.message);
  }
  return null;
}

export function toolSignature(config, cli) {
  return hash([2, config.version, config.engine, Boolean(config.tools), cli?.version]);
}

export function createReviews({ snapshotAt, pcb, findingsFor, connectors, cli }) {
  // A manual command can run between scheduled checks, never concurrently.
  let tail = Promise.resolve();
  function exclusive(task) {
    const result = tail.then(task);
    tail = result.catch(() => {});
    return result;
  }

  async function previous(config, rev, sha, folder, read) {
    const names = await readdir(join(config.root, folder)).catch(err => {
      if (err.code === 'ENOENT') return [];
      throw err;
    });
    const saved = new Set(names.map(name => name.split('-')[0]));
    const candidates = new Set(rev.history.map(c => c.sha).filter(id => id !== sha && saved.has(id)));
    if (!candidates.size) return null;
    for (const id of await ancestorOrder(sha)) {
      if (!candidates.has(id)) continue;
      const snapshot = await snapshotAt(rev.pcb, id);
      if (!snapshot) continue;
      try {
        const result = await read(id, snapshot);
        if (result) return result;
      } catch (err) { console.error('Skipping unreadable baseline', id, err.message); }
    }
    return null;
  }

  async function advisory(config, rev, sha, snapshot, record) {
    const result = await findingsFor(config, sha, snapshot, record);
    if (!record || result.diagnostics.length) return { ...result, comparison: null };
    const baseline = await previous(config, rev, sha, 'reports', async (id, old) => {
      const before = await readReport(config, id, old);
      if (!before) return;
      const parsed = await findingsFor(config, id, old, before);
      if (!parsed.diagnostics.length) return parsed;
    });
    return baseline ? { ...result, ...compareFindings(result, baseline) } : { ...result, comparison: null };
  }

  async function native(config, rev, sha, snapshot, kind, rerun = false) {
    const tool = await cli;
    if (!tool) return null;
    const read = (id, old) => readNative(config, kind, id, old, tool.version);
    let result;
    if (rerun) {
      result = await exclusive(() => runCheck(tool, kind, sha, snapshot));
      await writeJson(nativePath(config, kind, sha, snapshot, tool.version), result);
    } else result = await read(sha, snapshot);
    if (!result) return null;
    const baseline = await previous(config, rev, sha, 'native', read);
    return baseline ? compareNative(result, baseline) : result;
  }

  const delta = report => {
    const c = report.comparison;
    return c ? { base: c.sha, newCount: c.newCount, resolvedCount: c.resolvedCount } : {};
  };

  async function review({ rev, change }) {
    const { sha, parent } = change;
    const config = await configuration();
    const snapshot = await snapshotAt(rev.pcb, sha);
    if (!snapshot) return { skipped: NO_PROJECT };
    const result = {};
    const failed = [];
    async function attempt(name, task) {
      try { await task(); }
      catch (err) {
        console.error(name, sha, err.message);
        failed.push(name);
      }
    }
    const populated = (await pcb(sha, snapshot.pcb)).footprints.length > 0;
    if (populated) {
      await attempt('Connectors', async () => {
        const pins = await connectors(rev, sha, snapshot, parent);
        result.connectors = { base: pins.base, comparable: pins.comparable, changed: pins.changed };
      });
      await attempt('KiCad Happy', async () => {
        let record = await readReport(config, sha, snapshot).catch(() => null);
        if (!record && config.tools) record = await exclusive(() => analyze(config, sha, snapshot));
        if (!record) return;
        const report = await advisory(config, rev, sha, snapshot, record);
        result.advisory = { count: report.findings.length, when: report.when,
          diagnostics: report.diagnostics.length, ...delta(report) };
      });
    } else result.skipped = 'Empty layout. Only schematic ERC applies.';
    const tool = await cli;
    if (tool) {
      for (const kind of populated ? ['erc', 'drc'] : ['erc']) {
        await attempt(kind.toUpperCase(), async () => {
          const report = await native(config, rev, sha, snapshot, kind)
            || await native(config, rev, sha, snapshot, kind, true);
          result[kind] = { ...report.totals, ...delta(report) };
          if (report.parity) result.parity = { ...report.parity.totals, ...delta(report.parity) };
        });
      }
    }
    if (failed.length) result.error = failed.join(', ') + ' could not finish.';
    return result;
  }

  return { exclusive, advisory, native, review };
}
