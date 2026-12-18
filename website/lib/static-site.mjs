import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const frontend = join(root, 'website', 'public');
const policy = "default-src 'self'; base-uri 'none'; object-src 'none'; frame-src 'none'; " +
  "form-action 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:";
const meta = '<meta name="lhre-hosted" content="true">\n  ' +
  '<meta http-equiv="Content-Security-Policy" content="' + policy + '">\n  ' +
  '<meta name="referrer" content="no-referrer">';

function outside(directory) {
  const path = relative(root, directory);
  if (!isAbsolute(path) && path !== '..' && !path.startsWith('..' + sep)) {
    throw new Error('Export to an empty directory outside the repository.');
  }
}

async function copyFrontend(directory) {
  for (const entry of await readdir(frontend, {withFileTypes: true})) {
    if (!entry.isFile() || !/^(?:index\.html|[\w-]+\.(?:svg|js|css))$/.test(entry.name)) continue;
    let text = await readFile(join(frontend, entry.name), 'utf8');
    if (entry.name === 'index.html') {
      text = text.replace('<head>', '<head>\n  ' + meta)
        .replace(/\b(href|src)=(["'])\/(?!\/)/g, '$1=$2./');
    }
    await writeFile(join(directory, entry.name), text, {flag: 'wx'});
  }
}

// Export normalized view models only. A diagnostic from a system tool can
// contain a staging directory or an absolute user path even after parsing.
const localPath = /(?:\b[a-z]:[\\/]|\\\\[^\\]+\\|\/(?:home|Users|tmp|var|private|opt|runner|github\/workspace)\/)/i;
const hidden = new Set(['raw', 'reports', 'rawReport', 'tools', 'engine', 'settings', 'env',
  'root', 'bin', 'scripts', 'python', 'command', 'stdout', 'stderr', 'token', 'signature']);
function serialize(data) {
  return JSON.stringify(data, (key, value) => {
    if (hidden.has(key)) return undefined;
    if (typeof value === 'string' && localPath.test(value)) return '[local path omitted]';
    return value;
  });
}

function publishedIndex(index, snapshots) {
  const {boards, checked, advisory, kicad, hosted} = index;
  const results = Object.fromEntries(Object.entries(index.monitor?.results || {})
    .filter(([key]) => Object.hasOwn(snapshots, key)));
  return {boards, checked, advisory, kicad,
    hosted: {runUrl: hosted.runUrl, workflowUrl: hosted.workflowUrl},
    monitor: {enabled: false, remote: false, queued: [], results}};
}

// Retain just the inputs used by compareConnectors for custom baselines.
// Even a populated layout with no connectors must remain distinguishable
// from a completely empty layout.
function pins(layout) {
  return {footprints: (layout?.footprints || []).map(({ref, value, pads}) => ({
    ref, value, pads: pads.map(({number, net}) => ({number, net}))
  }))};
}

export async function exportSite({directory, index, api}) {
  outside(resolve(directory));
  await mkdir(directory, {recursive: true});
  directory = await realpath(directory);
  outside(directory);
  if ((await readdir(directory)).length) throw new Error('Export directory must be empty.');
  await copyFrontend(directory);
  const data = join(directory, 'data');
  await mkdir(data);
  const blobs = new Set();
  let bytes = 0;
  async function save(value, ext = 'json') {
    const body = ext === 'json' ? serialize(value) : value;
    const hash = createHash('sha256').update(body).digest('hex');
    const file = hash + '.' + ext;
    if (!blobs.has(file)) {
      blobs.add(file);
      bytes += Buffer.byteLength(body);
      await writeFile(join(data, file), body, {flag: 'wx'});
    }
    return hash;
  }

  // The comparator has no Node dependencies. Reuse it in the browser so the
  // data set grows linearly even when every previous baseline is selectable.
  const comparator = await save(await readFile(new URL('./connectors.mjs', import.meta.url), 'utf8'), 'js');
  const snapshots = Object.create(null);
  for (const board of index.boards) {
    for (const rev of board.revisions) {
      for (const {sha} of [...rev.history, rev]) {
        const key = rev.project + ':' + sha;
        if (Object.hasOwn(snapshots, key)) continue;
        const get = (endpoint, extra) => api(endpoint, new URLSearchParams({
          board: board.id, rev: rev.id, sha, ...extra
        }));
        let design;
        try {
          design = await get('pcb');
        } catch (error) {
          // A path history can include a deletion with no remaining design.
          if (error.status !== 404) throw error;
          snapshots[key] = null;
          continue;
        }
        const [review, findings, checks] = await Promise.all([get('review'), get('findings'), get('checks')]);
        const item = {
          pcb: await save(design), pins: await save(pins(design.layout)),
          review: await save(review), base: review.base,
          findings: await save(findings), checks: await save(checks), sheets: []
        };
        const files = design.snapshot.files;
        for (let i = 0; i < files.length; i += 4) {
          const batch = await Promise.all(files.slice(i, i + 4).map(async file =>
            [file, await save(await get('schematic', {file}))]));
          item.sheets.push(...batch);
        }
        snapshots[key] = item;
      }
    }
  }

  const manifest = serialize({index: publishedIndex(index, snapshots), snapshots, comparator});
  await writeFile(join(data, 'index.json'), manifest, {flag: 'wx'});
  return {snapshots: Object.values(snapshots).filter(Boolean).length, blobs: blobs.size,
    bytes: bytes + Buffer.byteLength(manifest)};
}
