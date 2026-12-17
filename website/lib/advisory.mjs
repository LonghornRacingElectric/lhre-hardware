import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, lstat, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const maxReportBytes = 64 * 1024 * 1024;

// Opt in only via explicit trusted local paths. No PATH search, Git scripts,
// downloads or version probes. The command contract targets kicad-happy 3.0.2.
export async function findAdvisory(env = process.env) {
  const { KICAD_HAPPY_SCRIPTS: scripts, KICAD_HAPPY_PYTHON: python } = env;
  const local = file => file && path.isAbsolute(file) && !file.startsWith('//') &&
    (process.platform !== 'win32' || /^[a-z]:[\\/]/i.test(file));
  if (!local(scripts) || !local(python)) return null;
  try {
    await access(python, constants.X_OK);
    for (const file of [python, path.join(scripts, 'analyze_schematic.py'), path.join(scripts, 'analyze_pcb.py')]) {
      if (!(await stat(file)).isFile()) return null;
      await access(file, constants.R_OK);
    }
    return { scripts, python };
  } catch {
    return null;
  }
}

function inputPath(dir, file, extension) {
  if (!file?.endsWith(extension) || /[\\:\0]/.test(file) ||
    file.split('/').some(part => !part || part === '.' || part === '..')) {
    throw new Error('Invalid advisory input path');
  }
  return path.join(dir, file);
}

async function report(file, limit) {
  const info = await lstat(file);
  if (!info.isFile() || !info.size || info.size > limit) throw new Error('Invalid advisory report size or type');
  const data = JSON.parse(await readFile(file, 'utf8'));
  if (data === null) throw new Error('Missing advisory report');
  return data;
}

export async function runAdvisory(config, dir, snapshot, opts) {
  if (!config) throw new Error('Advisory tools are not configured');
  const schematicFile = inputPath(dir, snapshot.schematic, '.kicad_sch');
  const pcbFile = inputPath(dir, snapshot.pcb, '.kicad_pcb');
  const options = {
    ...opts, cwd: dir, shell: false,
    env: { ...opts.env, PYTHONDONTWRITEBYTECODE: '1' },
  };
  const limit = Math.min(opts.maxBuffer ?? maxReportBytes, maxReportBytes);
  const schPath = path.join(dir, 'sch.json');
  const pcbPath = path.join(dir, 'pcb.json');
  await run(config.python, [path.join(config.scripts, 'analyze_schematic.py'),
    schematicFile, '--output', schPath], options);
  const schematic = await report(schPath, limit);
  await run(config.python, [path.join(config.scripts, 'analyze_pcb.py'),
    pcbFile, '--schematic', schPath, '--output', pcbPath], options);
  return { schematic, pcb: await report(pcbPath, limit) };
}
