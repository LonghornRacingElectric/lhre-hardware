import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, dirname, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { configuration, readReport, reportKey, saveReport, validateReports } from '../lib/report-store.mjs';

const sha = 'a'.repeat(40);
const snapshot = { pcb: 'PDU/B.kicad_pcb', schematic: 'PDU/B.kicad_sch' };
const reports = {
  pcb: { analyzer_type: 'pcb', findings: [] },
  schematic: { analyzer_type: 'schematic', findings: [{ summary: 'Check this pin' }] }
};

test('cache keys distinguish commit, project files and analyzer release', () => {
  const config = { version: '3.0.2', engine: 'pinned' };
  const key = reportKey(config, sha, snapshot);
  assert.notEqual(key, reportKey(config, 'b'.repeat(40), snapshot));
  assert.notEqual(key, reportKey(config, sha, { ...snapshot, pcb: 'PDU/A.kicad_pcb' }));
  assert.notEqual(key, reportKey({ ...config, version: '3.1.0' }, sha, snapshot));
  assert.notEqual(key, reportKey({ ...config, engine: 'other' }, sha, snapshot));
  assert.throws(() => reportKey(config, 'main', snapshot));
});

test('report cache preserves the most recent valid pair and rejects mismatched or corrupted data', async t => {
  const root = await mkdtemp(join(tmpdir(), 'lhre-reports-'));
  t.after(async () => {
    if (dirname(root) === tmpdir() && basename(root).startsWith('lhre-reports-')) {
      await rm(root, { recursive: true, force: true, maxRetries: 3 });
    }
  });
  const file = join(root, 'settings.json');
  assert.equal((await configuration(root, {})).tools, null);
  for (const invalid of ['not valid', 'null', '{"scripts":123}']) {
    await writeFile(file, invalid);
    assert.ok((await configuration(root, {})).message);
  }
  await writeFile(file, '\uFEFF' + JSON.stringify({ version: '3.0.2', commit: 'pinned' }));
  const config = await configuration(root, {});
  assert.equal(config.tools, null);
  assert.equal(await readReport(config, sha, snapshot), null);
  const saved = await saveReport(config, sha, snapshot, reports);
  const again = await configuration(root, {});
  assert.deepEqual(await readReport(again, sha, snapshot), saved);
  assert.equal(await readReport(again, 'b'.repeat(40), snapshot), null);
  await assert.rejects(saveReport(config, sha, snapshot, { pcb: reports.pcb }));
  assert.deepEqual(await readReport(again, sha, snapshot), saved);
  const location = join(root, 'reports', saved.key + '.json');
  const original = JSON.parse(await readFile(location, 'utf8'));
  await writeFile(location, JSON.stringify({ ...original, sha: 'b'.repeat(40) }));
  await assert.rejects(readReport(config, sha, snapshot), /metadata/);
  await writeFile(location, '{');
  await assert.rejects(readReport(config, sha, snapshot), SyntaxError);
});

test('empty findings are valid but swapped or incomplete reports are not', () => {
  validateReports({ ...reports, schematic: { analyzer_type: 'schematic', findings: [] } });
  assert.throws(() => validateReports({ ...reports, pcb: reports.schematic }));
  assert.throws(() => validateReports({ ...reports, pcb: { analyzer_type: 'pcb', findings: [null] } }));
});
