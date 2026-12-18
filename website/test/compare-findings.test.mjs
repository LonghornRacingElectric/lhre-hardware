import test from 'node:test';
import assert from 'node:assert/strict';
import { compareFindings } from '../lib/compare-findings.mjs';
import { normalizeFindings } from '../lib/findings.mjs';

const compare = (now, old) => compareFindings({ findings: now }, {
  sha: 'a'.repeat(40), when: '2026-12-17T12:00:00Z', findings: old,
});

test('a reused detector ID cannot hide a different pin or a different named net', () => {
  const pin = (id, number, net, instanceId = 'one') => ({
    id, source: 'schematic', rule: 'PU-001', title: 'Missing pull-up on ' + net,
    targets: [{ view: 'schematic', ref: 'U2', number, instanceId, net }],
  });
  const first = pin('shared', '1', '__unnamed_7');
  const old = [first, pin('shared#1', '2', 'SCL1'), pin('shared#2', '3', 'SDA1')];
  const now = [pin('shared', '4', '__unnamed_7'), pin('shared#1', '1', '__unnamed_15'),
    pin('shared#2', '2', 'SCL2'), pin('shared#3', '3', 'SDA1', 'two')];
  const { findings, comparison } = compare(now, old);
  assert.deepEqual(findings.map(t => t.change), ['new', 'unchanged', 'new', 'new']);
  assert.deepEqual(comparison, {
    sha: 'a'.repeat(40), when: '2026-12-17T12:00:00Z',
    newCount: 3, unchangedCount: 1, resolvedCount: 2, resolved: old.slice(1),
  });
});

test('moving a part or changing a measurement retains the condition on the same subjects', () => {
  const overlap = (a, b, x) => ({
    id: 'same', source: 'pcb', rule: 'PM-001', title: a + ' and ' + b + ' overlap ' + x,
    targets: [{ view: 'pcb', ref: a, x }, { view: 'pcb', ref: b }, { view: 'schematic', ref: b }],
  });
  const old = overlap('R1', 'R2', 5);
  const { findings } = compare([overlap('R1', 'R3', 5), overlap('R2', 'R1', 6)], [old]);
  assert.deepEqual(findings.map(t => t.change), ['new', 'unchanged']);
  const net = { id: 'A', rule: 'CC-DET', source: 'pcb', title: '0.2 mm', targets: [{ net: '/a/EN' }] };
  const after = [{ ...net, targets: [{ net: '/b/EN' }] }, { ...net, id: 'B', title: '0.5 mm' }];
  assert.deepEqual(compare(after, [net]).findings.map(f => f.change), ['new', 'unchanged']);
});

test('different layers and fabrication parameters are tracked separately across changed counts', () => {
  const scope = (side, parameter, n) => normalizeFindings({ pcb: { findings: [
    { side, rule_id: 'OR-001', summary: n + ' passives' },
    { parameter, rule_id: 'DFM-001', summary: n + ' mm' },
  ] } }, {}).findings;
  const old = scope('F.Cu', 'track_spacing', 4);
  assert.equal(compare(scope('F.Cu', 'track_spacing', 5), old).comparison.unchangedCount, 2);
  assert.equal(compare(scope('B.Cu', 'board_size', 4), old).comparison.newCount, 2);
});

test('duplicates consume one previous row each, exact IDs first, without editing cached objects', () => {
  const row = Object.freeze({ id: 'A', source: 'pcb', rule: 'PM-002', targets: [{ ref: 'J1' }] });
  const other = Object.freeze({ ...row, id: 'B' });
  const after = compare([other, row], [row]);
  assert.deepEqual(after.findings.map(t => t.change), ['new', 'unchanged']);
  assert.deepEqual(compare([row], [other, row]).comparison.resolved, [other]);
  assert.equal(compare([], [row]).comparison.resolvedCount, 1);
  assert.equal(compare([row], []).comparison.newCount, 1);
  assert.equal(compare([{ ...row, source: 'schematic' }], [row]).comparison.newCount, 1);
});
