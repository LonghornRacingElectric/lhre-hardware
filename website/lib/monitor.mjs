import { execFile } from 'node:child_process';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../../', import.meta.url));
const now = () => new Date().toISOString();

// Restrict writes to origin's tracking namespace. Do not reconcile branches,
// touch FETCH_HEAD, follow submodules or open a credentials prompt.
export async function fetchOrigin(cwd = root) {
  await run('git', [
    'fetch', '--no-tags', '--no-write-fetch-head', '--no-recurse-submodules',
    '--no-auto-maintenance', 'origin', '+refs/heads/*:refs/remotes/origin/*'
  ], {
    cwd, timeout: 45_000, windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never',
      GIT_SSH_COMMAND: 'ssh -o BatchMode=yes -o ConnectTimeout=15' }
  });
}

export async function writeJson(file, data) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, JSON.stringify(data), { flag: 'wx', mode: 0o600 });
    await rename(temp, file);
  } finally {
    await unlink(temp).catch(err => { if (err.code !== 'ENOENT') throw err; });
  }
}

export function reviewKey(rev, sha) {
  if (!rev.project) throw new Error('Missing project identity');
  return rev.project + ':' + sha;
}

// Histories are newest-first topological lists. A project can be present on
// dozens of refs, or several projects can change in the same commit.
export function plan(boards, state) {
  const reachable = new Map();
  const seeds = new Set();
  for (const board of boards) {
    for (const rev of board.revisions) {
      if (rev.kind === 'tag') continue;
      for (const change of rev.history.slice(0, 2)) seeds.add(reviewKey(rev, change.sha));
      for (const change of [...rev.history].reverse()) {
        const key = reviewKey(rev, change.sha);
        if (!reachable.has(key)) reachable.set(key, { key, board: board.id, rev, change });
      }
    }
  }

  // Bootstrap just the current designs and their predecessors. Only mark old
  // history once. Any later unseen commit stays eligible, even after a crash.
  if (!state.deferred) state.deferred = [...reachable.keys()].filter(k => !seeds.has(k));
  state.deferred = state.deferred.filter(k => !seeds.has(k));
  const deferred = new Set(state.deferred);
  const jobs = [];
  for (const [key, job] of reachable) {
    if (deferred.has(key)) continue;
    const result = state.results[key];
    if (!result || (result.retry && Date.parse(result.retry) <= Date.now())) jobs.push(job);
  }
  return jobs;
}

const publicJob = job => job && ({
  project: job.rev.project, rev: job.rev.id, ref: job.rev.ref, board: job.board, sha: job.change.sha
});

export function createMonitor({ directory, discover, review, fetch = fetchOrigin, interval = 60_000 }) {
  const file = join(directory, 'monitor.json');
  let state, timer, scan, active, worker, lastFetch, lastScan, fetchError, scanError;
  let queue = [], writing = Promise.resolve();
  async function load() {
    try {
      const data = JSON.parse(await readFile(file, 'utf8'));
      if (data.version !== 2 || !Array.isArray(data.deferred) || !data.results) throw new Error('Invalid monitor state');
      return data;
    } catch (err) {
      if (err.code === 'ENOENT') return { version: 2, results: {} };
      throw err;
    }
  }

  function persist() {
    // Scans and the worker may finish at the same time. Order their writes.
    writing = writing.catch(() => {}).then(() => writeJson(file, state));
    return writing;
  }

  async function drain() {
    while (queue.length) {
      active = queue.shift();
      const { key } = active;
      const signature = state.signature;
      let outcome;
      try {
        outcome = await review(active);
      } catch (err) {
        console.error('Review failed', key, err.message);
        outcome = { error: 'Could not review this snapshot.' };
      }
      if (signature === state.signature) {
        state.results[key] = { ...outcome, when: now(),
          ...(outcome.error ? { retry: new Date(Date.now() + 300_000).toISOString() } : {}) };
        await persist();
      }
      active = null;
    }
  }

  async function poll() {
    if (fetch) {
      try {
        await fetch();
        lastFetch = now();
        fetchError = null;
      } catch {
        fetchError = 'Origin fetch failed. Using local refs and retrying on the next scan.';
      }
    }
    const { boards, signature } = await discover();
    state ??= await load();
    if (state.signature && state.signature !== signature) {
      // Old counts cannot describe results from a different tool version.
      state.results = {};
    }
    state.signature = signature;
    const planned = plan(boards, state);
    queue = planned.filter(job => job.key !== active?.key);
    const firstScan = !lastScan;
    lastScan = now();
    scanError = null;
    if (firstScan || queue.length) await persist();
    if (!worker && queue.length) {
      worker = drain().catch(failure).finally(() => { worker = active = null; });
    }
  }

  function failure(err) {
    console.error('Review monitor', err.message);
    scanError = 'Review scan failed. Check the server log and local data directory.';
  }

  function sync() {
    scan ??= poll().catch(failure).finally(() => { scan = null; });
    return scan;
  }

  return {
    sync,
    async idle() { await scan; await worker; },
    start() {
      if (timer) return;
      sync();
      timer = setInterval(sync, interval);
      timer.unref();
    },
    stop() { clearInterval(timer); timer = null; },
    status() {
      return { enabled: true, remote: Boolean(fetch), interval, lastFetch, lastScan,
        scanning: Boolean(scan), error: scanError || fetchError, active: publicJob(active),
        queued: queue.map(publicJob), results: state?.results || {} };
    }
  };
}
