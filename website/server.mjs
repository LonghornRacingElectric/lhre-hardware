import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getIndex, getSnapshot, readFileAt } from './lib/repository.mjs';
import { parsePCB } from './lib/pcb.mjs';
import { parseSchematic } from './lib/schematic.mjs';
import { compareConnectors } from './lib/connectors.mjs';
import { findKiCad, runCheck, plotSchematic } from './lib/checks.mjs';
import { configuration, analyze, readReport } from './lib/report-store.mjs';
import { normalizeFindings } from './lib/findings.mjs';

const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml' };
const cli = findKiCad();
let running = false;
const problem = (status, message) => Object.assign(new Error(message), { status });

// Cache immutable snapshots and join simultaneous requests for the same object.
// Limit the number of detailed layouts held in memory when browsing history.
function memo(size, load) {
  const entries = new Map();
  return (...args) => {
    const key = JSON.stringify(args);
    let pending = entries.get(key);
    if (pending) entries.delete(key);
    else pending = load(...args).catch(err => { entries.delete(key); throw err; });
    entries.set(key, pending);
    if (entries.size > size) entries.delete(entries.keys().next().value);
    return pending;
  };
}

const pcb = memo(4, async (sha, file) => parsePCB(await readFileAt(sha, file)));
const snapshotAt = memo(80, async (pcb, sha) => {
  try {
    return await getSnapshot({ pcb }, sha);
  } catch (err) {
    if (err.message.startsWith('No matching KiCad project')) return null;
    throw err;
  }
});
const sheet = memo(18, async (sha, file) => parseSchematic(await readFileAt(sha, file)));
// Keep only small review objects hot. The full, unmodified analyzer envelopes
// remain on disk for downloads and for resolving links after a server restart.
const normalized = new Map();
async function findingsFor(config, sha, snapshot, record) {
  const info = { available: Boolean(config.tools), version: config.version, sha };
  if (!record) {
    return { ...info, state: config.message ? 'error' : 'missing', message: config.message,
      rawCount: 0, findings: [], diagnostics: [] };
  }
  const { key, reports, when } = record;
  let result = normalized.get(key);
  if (result?.when !== when) {
    const [layout, ...pages] = await Promise.all([
      pcb(sha, snapshot.pcb),
      ...snapshot.files.map(file => sheet(sha, posix.join(posix.dirname(snapshot.schematic), file)))
    ]);
    const sheets = Object.fromEntries(snapshot.files.map((file, i) => [file, pages[i]]));
    result = { when, ...normalizeFindings(reports, layout, sheets) };
    normalized.set(key, result);
    if (normalized.size > 6) normalized.delete(normalized.keys().next().value);
  }
  return { state: 'ready', ...info, ...result };
}

let index, refreshing;
async function catalog(refresh) {
  if (index && !refresh) return index;
  refreshing ??= Promise.all([getIndex(), cli, configuration()]).then(([data, installed, { tools }]) => {
    if (!data.boards.length) throw problem(404, 'No supported KiCad designs in local Git refs.');
    index = { ...data, advisory: Boolean(tools), checked: new Date().toISOString(), kicad: installed?.version || null };
    return index;
  }).finally(() => { refreshing = null; });
  return refreshing;
}

async function api(endpoint, params) {
  const data = await catalog(endpoint === 'index' && params.get('refresh') === '1');
  if (endpoint === 'index') return data;
  const board = data.boards.find(b => b.id === params.get('board'));
  const rev = board?.revisions.find(r => r.id === params.get('rev'));
  const sha = params.get('sha');
  const change = rev?.history.find(c => c.sha === sha);
  if (!rev || (!change && rev.sha !== sha)) throw problem(404, 'This snapshot is unavailable. Refresh local refs.');
  const snapshot = await snapshotAt(rev.pcb, sha);
  if (!snapshot) throw problem(404, 'No KiCad sources found for this commit.');

  if (endpoint === 'schematic') {
    const file = params.get('file');
    if (!snapshot.schematic || !snapshot.files.includes(file)) throw problem(404, 'Sheet unavailable at this commit.');
    return sheet(sha, posix.join(posix.dirname(snapshot.schematic), file));
  }
  if (endpoint === 'findings' || endpoint === 'report') {
    const config = await configuration();
    let record;
    try {
      record = await readReport(config, sha, snapshot);
    } catch {
      throw problem(422, 'Could not verify the saved report. Rerun KiCad Happy for this snapshot.');
    }
    if (endpoint === 'report') {
      const source = params.get('source');
      if (!record || !['schematic', 'pcb'].includes(source)) throw problem(404, 'No matching report.');
      return record.reports[source];
    }
    return findingsFor(config, sha, snapshot, record);
  }
  if (endpoint === 'check' || endpoint === 'plot') {
    const kind = endpoint === 'plot' ? 'plot' : params.get('kind');
    if (endpoint === 'check' && !['erc', 'drc', 'advisory'].includes(kind)) throw problem(400, 'Unknown check.');
    const config = kind === 'advisory' ? await configuration() : null;
    const installed = config ? config.tools : await cli;
    if (!installed) throw problem(503, kind === 'advisory' ? 'Local analysis tools are not configured.' :
      'KiCad CLI was not found. Set KICAD_CLI and restart the server.');
    if (running) throw problem(409, 'A local check is already running. Try again after it finishes.');
    running = true;
    try {
      if (kind === 'advisory') {
        const layout = await pcb(sha, snapshot.pcb);
        if (!layout.footprints.length) throw problem(422, 'This commit has no populated layout for paired analysis.');
        const record = await analyze(config, sha, snapshot);
        return await findingsFor(config, sha, snapshot, record);
      }
      if (kind === 'plot') return await plotSchematic(installed, sha, snapshot);
      return await runCheck(installed, kind, sha, snapshot);
    } catch (err) {
      if (err.status) throw err;
      console.error(kind, 'failed', err.message);
      if (kind === 'advisory') throw problem(422, 'Local advisory analysis failed. Check the configured scripts and Python version.');
      throw problem(422, 'KiCad could not complete the check. Verify the selected design, libraries and CLI version.');
    } finally { running = false; }
  }
  if (endpoint === 'pcb') {
    return { snapshot, layout: snapshot.pcb ? await pcb(sha, snapshot.pcb) : null };
  }
  if (endpoint !== 'review') throw problem(404, 'Request not found.');
  const base = params.get('base') || change?.parent || null;
  if (base && base !== change?.parent && !rev.history.some(c => c.sha === base)) {
    throw problem(404, 'Comparison commit unavailable for this revision.');
  }
  const previous = base ? await snapshotAt(rev.pcb, base) : null;
  const [layout, baseline] = await Promise.all([
    snapshot.pcb ? pcb(sha, snapshot.pcb) : null,
    previous?.pcb ? pcb(base, previous.pcb) : null
  ]);
  return { base, sha, ...compareConnectors(layout, baseline) };
}

export function createApp() {
  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
    function send(status, body, mime = 'application/json') {
      res.writeHead(status, { 'Content-Type': mime === 'application/pdf' ? mime : mime + '; charset=utf-8' });
      res.end(mime === 'application/json' ? JSON.stringify(body) : body);
    }
    try {
      const host = req.headers.host;
      if (!['127.0.0.1', 'localhost'].some(h => host === h + ':' + req.socket.localPort)) {
        throw problem(403, 'Local requests only.');
      }
      const { pathname, searchParams } = new URL(req.url, 'http://' + host);
      if (pathname === '/api/check' || pathname === '/api/plot') {
        if (req.method !== 'POST' || req.headers['x-lhre-check'] !== '1' ||
          (req.headers.origin && req.headers.origin !== 'http://' + host)) throw problem(403, 'Use the local check controls.');
      } else if (req.method !== 'GET') throw problem(405, 'Read-only endpoint.');
      if (pathname.startsWith('/api/')) {
        const result = await api(pathname.slice(5), searchParams);
        if (pathname === '/api/report') {
          const name = [searchParams.get('board'), searchParams.get('sha').slice(0, 7), searchParams.get('source')].join('-');
          res.setHeader('Content-Disposition', 'attachment; filename="' + name + '.json"');
        }
        if (pathname === '/api/plot') return send(200, result, 'application/pdf');
        return send(200, result);
      }
      const file = pathname === '/' ? 'index.html' : pathname.slice(1);
      if (!/^[\w-]+\.(html|js|css|svg)$/.test(file)) throw problem(404, 'File not found.');
      const body = await readFile(new URL('./public/' + file, import.meta.url));
      send(200, body, types[file.split('.').at(-1)]);
    } catch (err) {
      if (err.code === 'ENOENT') return send(404, { error: 'File not found.' });
      if (!err.status) console.error(err);
      send(err.status || 500, { error: err.status ? err.message : 'Could not read this Git snapshot. See the server log for details.' });
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8765);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  createApp().listen(port, '127.0.0.1', () => console.log('LHRE Hardware  http://127.0.0.1:' + port));
}
