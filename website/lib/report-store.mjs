import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { findAdvisory, runAdvisory } from './advisory.mjs';
import { withSnapshot } from './checks.mjs';

// Only read tools from an explicit environment or this user's settings. Never
// resolve executables relative to a Git revision, an HTTP request or the CWD.
export const home = resolve(process.env.LHRE_HARDWARE_HOME || (process.platform === 'win32'
  ? join(homedir(), 'AppData', 'Local', 'LHRE Hardware')
  : join(homedir(), '.local', 'share', 'lhre-hardware')));

export async function configuration(root = home, env = process.env) {
  let user = {};
  const override = env.KICAD_HAPPY_SCRIPTS || env.KICAD_HAPPY_PYTHON;
  if (!override) {
    try {
      const raw = await readFile(join(root, 'settings.json'), 'utf8');
      user = JSON.parse(raw.replace(/^\uFEFF/, ''));
      if (!user || typeof user !== 'object' || Array.isArray(user) ||
          ['python', 'scripts', 'version', 'commit'].some(k => k in user && typeof user[k] !== 'string')) {
        return { root, message: 'Expected a settings.json object with text paths and version.' };
      }
    } catch (err) {
      if (err.code !== 'ENOENT') return { root, message: 'Cannot read local settings.json. Check its permissions and JSON syntax.' };
    }
  }
  const version = override ? env.KICAD_HAPPY_VERSION : user.version;
  const tools = await findAdvisory(override ? env : { KICAD_HAPPY_PYTHON: user.python, KICAD_HAPPY_SCRIPTS: user.scripts });
  const engine = user.commit || user.scripts || env.KICAD_HAPPY_SCRIPTS || '';
  return { root, version: version || 'custom', engine, tools };
}

const hash = text => createHash('sha256').update(text).digest('hex');

export function reportKey(config, sha, snapshot) {
  if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(sha)) throw new Error('Expected a full commit ID');
  const inputs = {
    format: 1, sha, pcb: snapshot.pcb, schematic: snapshot.schematic,
    version: config.version, engine: config.engine,
    options: { hierarchy: true, lifecycle: false, schematicEnrichment: true, full: false }
  };
  return sha + '-' + hash(JSON.stringify(inputs)).slice(0, 24);
}

export function validateReports(reports) {
  for (const name of ['schematic', 'pcb']) {
    const report = reports?.[name];
    if (report?.analyzer_type !== name || !Array.isArray(report.findings) ||
      report.findings.some(item => !item || typeof item !== 'object' || Array.isArray(item))) {
      throw new Error('Invalid ' + name + ' report');
    }
  }
}

export async function readReport(config, sha, snapshot) {
  const key = reportKey(config, sha, snapshot);
  const file = join(config.root, 'reports', key + '.json');
  try {
    const result = JSON.parse(await readFile(file, 'utf8'));
    if (result.key !== key || result.sha !== sha || result.version !== config.version ||
        result.pcb !== snapshot.pcb || result.schematic !== snapshot.schematic || !Number.isFinite(Date.parse(result.when))) {
      throw new Error('Report metadata does not match the selected design');
    }
    validateReports(result.reports);
    return result;
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
}

export async function saveReport(config, sha, snapshot, reports) {
  validateReports(reports);
  const key = reportKey(config, sha, snapshot);
  const { pcb, schematic } = snapshot;
  const record = { key, sha, version: config.version, pcb, schematic, when: new Date().toISOString(), reports };
  const dir = join(config.root, 'reports');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, key + '.json');
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, JSON.stringify(record), { flag: 'wx', mode: 0o600 });
    await rename(temp, file);
  } finally {
    await unlink(temp).catch(err => { if (err.code !== 'ENOENT') throw err; });
  }
  return record;
}

export async function analyze(config, sha, snapshot) {
  if (!config.tools) throw new Error('KiCad Happy is not configured.');
  const reports = await withSnapshot(sha, snapshot.pcb, (dir, _file, opts) => {
    // Keep analysis local, with no inherited tokens, search paths or user caches.
    const env = {
      SYSTEMROOT: process.env.SYSTEMROOT, PATH: process.env.PATH, HOME: dir, USERPROFILE: dir,
      TEMP: dir, TMP: dir, TMPDIR: dir, LOCALAPPDATA: dir, PYTHONNOUSERSITE: '1',
      PYTHONUTF8: '1', PYTHONIOENCODING: 'utf8'
    };
    return runAdvisory(config.tools, dir, snapshot, { ...opts, env });
  });
  return saveReport(config, sha, snapshot, reports);
}
