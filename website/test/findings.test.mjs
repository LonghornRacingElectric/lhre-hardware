import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFindings } from '../lib/findings.mjs';

const first = '11111111-1111-1111-1111-111111111111';
const second = '22222222-2222-2222-2222-222222222222';
const layout = {
  footprints: [
    { ref: 'U8', pads: [{ number: '3', net: '/sense/EN', x: 22, y: 27 }] },
    { ref: 'R117', pads: [{ number: '1', net: '/sense/EN', x: 30, y: 31 }] },
    { ref: 'U1', pads: [
      { number: '30', net: 'GND', x: 19, y: 20, w: 0.2, h: 0.2 },
      { number: '30', net: 'GND', x: 20, y: 20, w: 3.12, h: 1.58 },
    ] },
  ],
  tracks: [{ net: '/other/EN' }],
};
const sheets = {
  'Top.kicad_sch': { sheets: [
    { id: first, name: 'other', file: 'switch.kicad_sch' },
    { id: second, name: 'sense', file: 'switch.kicad_sch' },
  ] },
  'switch.kicad_sch': {
    symbols: [
      { ref: 'R76', instances: { [first]: 'R76', [second]: 'R117' }, pins: [{ number: '1', x: 6, y: 8 }] },
      { ref: 'U7', instances: { [first]: 'U7', [second]: 'U8' }, pins: [{ number: '3', name: 'VIN', x: 14, y: 8 }] },
    ],
    labels: [{ type: 'hierarchical_label', text: 'EN', x: 3, y: 7 }],
  },
  'unused.kicad_sch': { symbols: [{ ref: 'R117', pins: [] }] },
};

function targets(source, finding, nets = {}) {
  return normalizeFindings({ [source]: { findings: [finding], nets } }, layout, sheets).findings[0].targets;
}

test('power and pull-up checks use the right repeated sheet, pin name and number', () => {
  for (const pin of ['U8.3 (VIN)', { ref: 'U8', pin: 'VIN' }, { component: 'U8', pin_number: 3 }]) {
    const [sch, pcb] = targets('schematic', { rule_id: 'PP-001', components: ['U8'], pins: [pin] });
    assert.equal(sch.file, 'switch.kicad_sch');
    assert.equal(sch.instanceName, 'sense');
    assert.equal(sch.instanceId, second);
    assert.equal(sch.number, '3');
    assert.equal(sch.x, 14);
    assert.equal(pcb.net, '/sense/EN');
    assert.equal(pcb.x, 22);
  }
});

test('label aliases resolve through matching net pins and sheet paths', () => {
  const name = '/' + second + '/EN';
  const results = targets('schematic', { rule_id: 'LB-001', nets: [name] },
    { [name]: { pins: [{ component: 'R117', pin_number: '1' }], labels: [{ name }] } });
  assert.equal(results[0].instanceId, second);
  assert.deepEqual([results[0].x, results[0].y], [3, 7]);
  assert.equal(results.at(-1).net, '/sense/EN');
  assert.ok(!results.some(t => t.instanceId === first));
  // Two aliases can share a physical label across multiple findings.
  const rows = normalizeFindings({ schematic: { findings: [
    { nets: [name] }, { nets: ['/sense/EN', name] }
  ] } }, layout, sheets);
  assert.equal(rows.findings[1].targets.filter(t => t.view === 'schematic').length, 1);
});

test('foreign copper and thermal pad checks distinguish the reported pad from nearby copper', () => {
  const cp = targets('pcb', { rule_id: 'CP-001', component: 'U8', pins: ['3'],
    pads: [{ pad: '3', position: [22, 27] }], nets: ['GND'] });
  assert.equal(cp[0].number, '3');
  assert.equal(cp[0].net, '/sense/EN');
  assert.equal(cp[1].net, 'GND');
  const tv = targets('pcb', { rule_id: 'TV-001', component: 'U1', pad_number: '30', pad_size_mm: [3.12, 1.58] });
  assert.equal(tv[0].number, '30');
  assert.equal(tv[0].x, 20);
});

test('routing and narrow traces use exact nets, placement groups retain every component', () => {
  const net = '/sense/EN';
  const rt = targets('pcb', { rule_id: 'RT-001', nets: [net], pads: ['R117.1', 'U8.3'] });
  assert.equal(rt[0].net, net);
  assert.equal(rt[0].ref, undefined);
  assert.deepEqual(rt.filter(t => t.view === 'pcb' && t.number).map(t => t.ref), ['R117', 'U8']);
  assert.equal(targets('pcb', { rule_id: 'CC-002', nets: ['/other/EN'] })[0].net, '/other/EN');
  for (const rule_id of ['OR-001', 'PM-001']) {
    const rows = targets('pcb', { rule_id, components: ['U8', 'R117'] });
    assert.deepEqual(rows.filter(t => t.view === 'pcb').map(t => t.ref), ['U8', 'R117']);
    assert.deepEqual(rows.filter(t => t.view === 'schematic').map(t => t.instanceId), [second, second]);
  }
});

test('project-wide findings, incidental text and ambiguous suffixes get no location', () => {
  assert.deepEqual(targets('schematic', { rule_id: 'SS-001', components: ['R117'] }), []);
  assert.deepEqual(targets('pcb', { summary: 'Check R117.1 and U8', nets: ['EN'] }), []);
});

test('only identical payloads coalesce, and IDs survive key order and repeat runs', () => {
  const a = { rule_id: 'RT-001', summary: 'Unrouted', finding_id: 'shared', severity: 'error', pads: ['U8.3'] };
  const b = { ...a, pads: ['R117.1'] };
  const copy = Object.fromEntries(Object.entries(a).reverse());
  const run = findings => normalizeFindings({ pcb: { findings, diagnostics: [{ message: 'Incomplete input' }] } }, layout, sheets);
  const result = run([a, copy, b]);
  assert.equal(result.rawCount, 3);
  assert.deepEqual(result.findings.map(f => f.occurrences), [2, 1]);
  assert.notEqual(result.findings[0].id, result.findings[1].id);
  assert.equal(result.findings[0].id, run([b, copy]).findings[1].id);
  assert.match(result.diagnostics[0], /Incomplete input/);
});
