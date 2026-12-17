import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseSchematic } from '../lib/schematic.mjs';
import { readFileAt } from '../lib/repository.mjs';

const bevo = '640e37113ca98dde9fef314f392cbdb4e2e9dee2';
const pdu = '42fe690c8aad9473b31d649010088ed854c9bf43';
const root = fileURLToPath(new URL('../../', import.meta.url));
const read = async (sha, name) => parseSchematic(await readFileAt(sha,
  (sha === pdu ? 'Power-Distribution-Unit/PDU_RevB/' : 'Board-Emitting-Vehicle-Outputs/') + name + '.kicad_sch'));

function missing(sha) {
  try {
    execFileSync('git', ['cat-file', '-e', sha], {cwd: root, windowsHide:true, stdio:'ignore'});
    return false;
  } catch {
    return 'Git revision unavailable in this checkout';
  }
}

test('BEVO mirrored J7 and embedded symbol aliases', {skip: missing(bevo)}, async () => {
  const top = await read(bevo, 'BEVO');
  assert.equal(top.sheets.length, 5);
  const j7 = top.symbols.find(s => s.ref === 'J7');
  assert.deepEqual(j7.pins.map(p => p.x), Array(6).fill(41.91));
  assert.equal(j7.pins.find(p => p.number === '1').y, 59.69);
  const power = await read(bevo, 'power');
  const led = power.symbols.find(s => s.ref === 'D21');
  assert.equal(led.pins.length, 2);
  assert.ok(led.drawings.length > 0);
  assert.ok(!power.symbols.some(s => s.missing));
});

test('PDU hierarchy leads to J9 with each pin on a harness wire', {skip: missing(pdu)}, async () => {
  const top = await read(pdu, 'PDU_RevB');
  assert.equal(top.wires.length, 168);
  assert.equal(top.sheets.find(s => s.name === 'harness').file, 'harness.kicad_sch');
  const harness = await read(pdu, 'harness');
  const j9 = harness.symbols.find(s => s.ref === 'J9');
  assert.deepEqual(j9.pins.map(p => [p.number,p.x,p.y]), [
    ['1',91.44,48.26], ['2',104.14,48.26], ['3',91.44,50.8],
    ['4',104.14,50.8], ['5',91.44,53.34], ['6',104.14,53.34],
  ]);
  const endpoints = new Set(harness.wires.flatMap(w => w.points).map(String));
  assert.ok(j9.pins.every(p => endpoints.has(String([p.x,p.y]))));
});

test('repeated PDU sheets retain all instance-specific references', {skip: missing(pdu)}, async () => {
  const {sheets} = await read(pdu, 'power_distribution');
  const {symbols} = await read(pdu, 'highside_switch');
  const part = symbols.find(s => s.ref === 'R76');
  const references = sheets.map(s => part.instances[s.id]);
  assert.equal(references.length, 10);
  assert.equal(new Set(references).size, 10);
  assert.ok(references.includes('R76') && references.includes('R117'));
});

test('invalid input fails cleanly and empty sheets stay empty', () => {
  assert.throws(() => parseSchematic('(kicad_pcb)'), /schematic/);
  assert.deepEqual(parseSchematic('(kicad_sch (lib_symbols))').symbols, []);
});
