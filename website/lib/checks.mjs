import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path, { posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const repo = fileURLToPath(new URL('../../', import.meta.url));
const options = {
  cwd: repo, windowsHide: true, timeout: 30000, maxBuffer: 64 * 1024 * 1024,
  env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' }
};

export async function findKiCad() {
  const bins = [process.env.KICAD_CLI, 'kicad-cli'].filter(Boolean);
  if (process.platform === 'win32') {
    for (const root of [process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'), process.env.ProgramFiles]) {
      if (!root) continue;
      const dir = path.join(root, 'KiCad');
      const versions = await readdir(dir).catch(() => []);
      versions.sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
      for (const version of versions) bins.push(path.join(dir, version, 'bin', 'kicad-cli.exe'));
    }
  }
  if (process.platform === 'darwin') bins.push('/Applications/KiCad/KiCad.app/Contents/MacOS/kicad-cli');
  for (const bin of bins) {
    try {
      const { stdout } = await run(bin, ['version'], { ...options, timeout: 8000 });
      return { bin, version: stdout.trim() };
    } catch { /* Try the next installation. */ }
  }
  return null;
}

// Only regular, text-based KiCad inputs. Read blobs in one Git process, preserving
// relative library references without checking out files or touching the index.
async function stageInputs(dir, sha, project) {
  const { stdout } = await run('git', ['ls-tree', '-rz', sha, '--', project + '/', 'libraries/footprints/', 'libraries/symbols/'], options);
  const blobs = [];
  for (const entry of stdout.split('\0')) {
    const match = /^100(?:644|755) blob ([0-9a-f]+)\t(.+)$/.exec(entry);
    if (!match) continue;
    const [, oid, file] = match;
    if (!/(?:\.kicad_(?:pcb|sch|dru|pro|sym|mod)|\/(?:fp|sym)-lib-table)$/.test(file)) continue;
    if (/[\\:]/.test(file) || !path.resolve(dir, file).startsWith(dir + path.sep)) throw new Error('Invalid input path');
    blobs.push({ oid, file });
  }
  const batch = run('git', ['cat-file', '--batch'], { ...options, encoding: 'buffer' });
  batch.child.stdin.end(blobs.map(b => b.oid + '\n').join(''));
  const { stdout: buf } = await batch;
  let offset = 0;
  for (const { oid, file } of blobs) {
    const nl = buf.indexOf(10, offset);
    const [id, type, size] = buf.toString('ascii', offset, nl).split(' ');
    if (id !== oid || type !== 'blob' || !/^\d+$/.test(size)) throw new Error('Unexpected Git object');
    offset = nl + 1;
    const dest = path.join(dir, file);
    await mkdir(path.dirname(dest), { recursive: true });
    await writeFile(dest, buf.subarray(offset, offset + Number(size)));
    offset += Number(size) + 1;
  }
}

export function summarize(kind, report, parity = false) {
  const groups = new Map();
  const totals = { error: 0, warning: 0 };
  function collect(items, sheet = '') {
    for (const v of items ?? []) {
      if (v.excluded || !Object.hasOwn(totals, v.severity)) continue;
      totals[v.severity]++;
      const key = v.severity + ':' + v.type;
      if (!groups.has(key)) groups.set(key, { severity: v.severity, type: v.type, issues: [] });
      groups.get(key).issues.push({
        sheet, message: v.description,
        items: (v.items ?? []).map(i => ({ uuid: i.uuid, text: i.description, x: i.pos?.x, y: i.pos?.y }))
      });
    }
  }
  if (kind === 'erc') {
    if (!Array.isArray(report.sheets)) throw new Error('Missing ERC sheets');
    for (const sheet of report.sheets) collect(sheet.violations, sheet.path || sheet.name);
  } else {
    if (!Array.isArray(report.violations)) throw new Error('Missing DRC results');
    if (!parity) {
      collect(report.violations);
      collect(report.unconnected_items);
    }
    if (parity) collect(report.schematic_parity);
  }
  return { totals, groups: [...groups.values()].sort((a, b) =>
    a.severity.localeCompare(b.severity) || b.issues.length - a.issues.length) };
}

export async function withSnapshot(sha, file, task) {
  if (!/^[a-f0-9]{40,64}$/.test(sha)) throw new Error('Invalid commit');
  if (!file) throw new Error('Missing design file');
  const temp = path.resolve(tmpdir());
  const dir = await mkdtemp(path.join(temp, 'lhre-review-'));
  try {
    await stageInputs(dir, sha, posix.dirname(file));
    const env = { ...process.env, KICAD_LHRE_LIB_DIR: path.join(dir, 'libraries') };
    return await task(dir, path.join(dir, file), { ...options, cwd: dir, timeout: 120000, env });
  } finally {
    if (path.dirname(dir) === temp && path.basename(dir).startsWith('lhre-review-')) {
      await rm(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  }
}

// A native multi-sheet plot preserves KiCad's hierarchy, symbols and title
// blocks alongside the interactive preview.
export async function plotSchematic(cli, sha, snapshot) {
  return withSnapshot(sha, snapshot.schematic, async (dir, input, opts) => {
    const output = path.join(dir, 'schematic.pdf');
    await run(cli.bin, ['sch', 'export', 'pdf', '--output', output, input], opts);
    return readFile(output);
  });
}

export async function runCheck(cli, kind, sha, snapshot) {
  if (!['erc', 'drc'].includes(kind)) throw new Error('Invalid check');
  return withSnapshot(sha, kind === 'erc' ? snapshot.schematic : snapshot.pcb, async (dir, input, opts) => {
    const output = path.join(dir, 'report.json');
    const parity = kind === 'drc' && snapshot.schematic && Number.parseInt(cli.version, 10) >= 10;
    await run(cli.bin, [kind === 'erc' ? 'sch' : 'pcb', kind, '--format', 'json', '--units', 'mm',
      '--severity-error', '--severity-warning', ...(parity ? ['--schematic-parity'] : []),
      '--output', output, input], opts);
    const report = JSON.parse(await readFile(output, 'utf8'));
    const matching = parity && Array.isArray(report.schematic_parity) ? summarize(kind, report, true) : null;
    return { kind, sha, version: cli.version, when: new Date().toISOString(), ...summarize(kind, report), parity: matching };
  });
}
