import test from 'node:test';
import assert from 'node:assert/strict';
import { compareNative } from '../lib/compare-native.mjs';

const group = (type, ...issues) => ({ type, severity: 'error', issues });
const report = (...groups) => ({ kind: 'drc', groups, sha: 'a'.repeat(40) });
const row = (message, ...items) => ({ message, items, sheet: '/a' });

test('native checks follow stable UUIDs across movement while respecting sheet, rule and affected objects', () => {
  const a = { uuid: 'a', text: 'R4', x: 1 }, b = { uuid: 'b', text: 'U2' };
  const old = row('Gap 0.02', a, b);
  const current = row('Gap 0.04', b, { ...a, x: 25 });
  const input = report(
    group('gap', { ...old, sheet: '/b' }, current, row('Gap 0.02', a)),
    group('overlap', old),
  );
  const saved = structuredClone(input);
  const result = compareNative(input, report(group('gap', old)));
  assert.deepEqual(result.groups.flatMap(g => g.issues.map(i => i.change)), ['new', 'unchanged', 'new', 'new']);
  assert.deepEqual(input, saved);
  assert.equal(result.comparison.newCount, 3);
  assert.equal(result.comparison.resolvedCount, 0);
  assert.equal(result.comparison.unchangedCount, 1);
});

test('native checks use text without UUIDs, preserve duplicate counts and return previous evidence grouped', () => {
  const a = row('Power', { text: 'U4.1', uuid: '00000000-0000-0000-0000-000000000000' });
  const b = row('Power', { text: 'U4.2' });
  const previous = report(group('pin', a, a, b), group('text', row('Missing label')));
  const current = report(group('pin', a), group('text', row('Other label')));
  const { comparison } = compareNative(current, previous);
  assert.deepEqual(comparison, {
    sha: previous.sha, newCount: 1, unchangedCount: 1, resolvedCount: 3,
    resolved: [group('pin', a, b), group('text', row('Missing label'))],
  });
});

test('parity compares independently with the same baseline and requires a previous parity report', () => {
  const issue = group('pin', row('Missing pin'));
  const current = { ...report(), parity: { groups: [issue] } };
  const previous = { ...report(issue), parity: { groups: [] } };
  const result = compareNative(current, previous);
  assert.equal(result.comparison.resolvedCount, 1);
  assert.equal(result.parity.comparison.newCount, 1);
  assert.equal(result.parity.comparison.sha, previous.sha);
  assert.equal(result.parity.groups[0].issues[0].change, 'new');
  assert.equal(compareNative(current, report()).parity.comparison, undefined);
  assert.equal(compareNative(current, { ...previous, kind: 'erc' }).comparison, undefined);
});

test('ERC matches the affected net or flag even if KiCad picks different example items', () => {
  const conflict = (alias, net) => row('Both ' + net + ' and ' + alias +
    ' are attached to the same items; ' + net + ' will be used in the netlist', { uuid: alias });
  const flag = (uuid, pin) => row('A marked pin is connected', { uuid, text: 'No Connect' }, { uuid: pin });
  const erc = (...groups) => ({ ...report(...groups), kind: 'erc' });
  const old = erc(
    group('multiple_net_names', conflict('CFG1', 'GND'), conflict('VCC', '+5V')),
    group('no_connect_connected', flag('aa', 'p1'), flag('bb', 'p2')),
  );
  const now = erc(
    group('multiple_net_names', conflict('CFG3', 'GND'), conflict('VCC', '+3V3')),
    group('no_connect_connected', flag('aa', 'p3'), flag('cc', 'p2')),
  );
  const result = compareNative(now, old);
  assert.deepEqual(result.groups.map(g => g.issues.map(i => i.change)),
    [['unchanged', 'new'], ['unchanged', 'new']]);
  assert.equal(result.comparison.resolvedCount, 2);
});

test('DRC tracks missing connections by net, matching exact endpoints before alternatives', () => {
  const missing = (net, name) => row('Missing connection',
    { uuid: name, text: 'Track [' + net + '] on F.Cu' },
    { uuid: 'pad', text: 'Pad 1 [' + net + '] of J2 on B.Cu' });
  const groupOf = (...rows) => report(group('unconnected_items', ...rows));
  const previous = groupOf(missing('/a/EN', 't1'), missing('/a/EN', 't2'));
  const current = groupOf(missing('/a/EN', 't3'), missing('/a/EN', 't2'), missing('/b/EN', 't2'));
  const diff = compareNative(current, previous);
  assert.equal(diff.comparison.resolvedCount, 0);
  assert.equal(diff.comparison.newCount, 1);
  assert.deepEqual(diff.groups[0].issues.map(i => i.change), ['unchanged', 'unchanged', 'new']);
  const fewer = compareNative(groupOf(missing('/a/EN', 't2')), previous);
  assert.equal(fewer.comparison.resolved[0].issues[0].items[0].uuid, 't1');
});
