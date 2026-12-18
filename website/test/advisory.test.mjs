import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { findAdvisory, runAdvisory } from '../lib/advisory.mjs';

// Fixture scripts run under Node and validate argv. No Python or analyzer needed.
async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), 'lhre-advisory-'));
  t.after(async () => {
    if (path.dirname(root) === tmpdir() && path.basename(root).startsWith('lhre-advisory-')) {
      await rm(root, { recursive: true, force: true, maxRetries: 3 });
    }
  });
  const dir = path.join(root, 'extracted snapshot');
  const scripts = path.join(root, 'test scripts');
  await mkdir(scripts);
  await mkdir(path.join(dir, 'PDU Rev A'), { recursive: true });
  const snapshot = { schematic: 'PDU Rev A/project.kicad_sch', pcb: 'PDU Rev A/project.kicad_pcb' };
  for (const file of Object.values(snapshot)) await writeFile(path.join(dir, file), file);
  const env = { KICAD_HAPPY_SCRIPTS: scripts, KICAD_HAPPY_PYTHON: process.execPath };
  const opts = { cwd: dir, windowsHide: true, timeout: 10000, maxBuffer: 4096, env: process.env };
  return { dir, env, snapshot, opts, sch: path.join(scripts, 'analyze_schematic.py'), pcb: path.join(scripts, 'analyze_pcb.py') };
}

test('advisory is disabled without two absolute paths and both analyzers', async t => {
  const { env, sch, pcb } = await fixture(t);
  assert.equal(await findAdvisory({}), null);
  await writeFile(sch, '');
  assert.equal(await findAdvisory(env), null);
  await writeFile(pcb, '');
  assert.equal(await findAdvisory({ ...env, KICAD_HAPPY_PYTHON: 'python' }), null);
  assert.equal(await findAdvisory({ ...env, KICAD_HAPPY_SCRIPTS: '.' }), null);
  assert.ok(await findAdvisory(env));
});

test('schematic JSON feeds the PCB analyzer and both reports pass through unchanged', async t => {
  const { dir, env, snapshot, opts, sch, pcb } = await fixture(t);
  await writeFile(sch, [
    "const fs = require('node:fs');",
    "const [file, output, report] = process.argv.slice(2);",
    "if (output !== '--output') process.exit(1);",
    "fs.writeFileSync(report, JSON.stringify({raw:fs.readFileSync(file,'utf8')}));",
  ].join('\n'));
  await writeFile(pcb, [
    "const fs = require('node:fs');",
    "const [file, input, sch, output, report] = process.argv.slice(2);",
    "if (input !== '--schematic' || output !== '--output') process.exit(1);",
    "const parsed = JSON.parse(fs.readFileSync(sch,'utf8'));",
    "fs.writeFileSync(report, JSON.stringify([parsed.raw, fs.readFileSync(file,'utf8')]));",
  ].join('\n'));
  const result = await runAdvisory(await findAdvisory(env), dir, snapshot, opts);
  assert.deepEqual(result, { schematic: { raw: snapshot.schematic }, pcb: [snapshot.schematic, snapshot.pcb] });
});

test('missing, corrupt, oversized and failed analyses are rejected', async t => {
  const { dir, env, snapshot, opts, sch, pcb } = await fixture(t);
  await writeFile(sch, '');
  await writeFile(pcb, 'process.exit(9)');
  const config = await findAdvisory(env);
  const analyze = () => runAdvisory(config, dir, snapshot, opts);
  await assert.rejects(analyze, { code: 'ENOENT' });
  const emit = text => writeFile(sch, "require('node:fs').writeFileSync(process.argv.at(-1), " + JSON.stringify(text) + ")");
  await emit('bad json');
  await assert.rejects(analyze, SyntaxError);
  await emit(' '.repeat(opts.maxBuffer) + '{}');
  await assert.rejects(analyze, /size/);
  await emit('{}');
  await assert.rejects(analyze, { code: 9 });
});
