import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createApp } from '../server.mjs';
import { compareConnectors } from '../lib/connectors.mjs';
import { summarize } from '../lib/checks.mjs';
import { parse, child, children, value } from '../lib/sexpr.mjs';

test('reader preserves IDs, escapes and nested labels', () => {
  const root = parse('(a (pin "01" (net "power \\"B\\"")) (pin 2))');
  assert.equal(value(root, 'pin'), '01');
  assert.equal(value(child(root, 'pin'), 'net'), 'power "B"');
  assert.equal(children(root, 'pin').length, 2);
  for (const bad of ['() ()', '(a (b)', '(a))', '(a "']) assert.throws(() => parse(bad), SyntaxError);
});

test('pin comparison distinguishes absent pads from empty nets and skips mechanical holes', () => {
  const board = pins => ({ footprints: [{ ref: 'J1', pads: pins.map(([number, net]) => ({ number, net })) }] });
  const a = board([['2', ''], ['SH', 'GND'], ['SH', 'GND'], ['', '']]);
  const b = board([['1', 'VDD'], ['SH', 'GND']]);
  const result = compareConnectors(b, a);
  assert.equal(result.changed, 2);
  assert.deepEqual(result.parts[0].pins.map(p => [p.number, p.before, p.after]),
    [['1', null, 'VDD'], ['2', '', null], ['SH', 'GND', 'GND']]);
  assert.equal(compareConnectors(b, null).comparable, false);
  assert.equal(compareConnectors(b, { footprints: [] }).changed, 0);
});

test('layout results separate parity, include unrouted connections and exclude suppressed findings', () => {
  const report = {
    violations: [{ severity: 'error', type: 'clearance' }, { severity: 'warning', type: 'silk', excluded: true }],
    unconnected_items: [{ severity: 'error', type: 'unconnected_items' }],
    schematic_parity: [{ severity: 'warning', type: 'footprint_filters_mismatch' }]
  };
  assert.deepEqual(summarize('drc', report).totals, { error: 2, warning: 0 });
  assert.deepEqual(summarize('drc', report, true).totals, { error: 0, warning: 1 });
  assert.throws(() => summarize('erc', {}), /Missing/);
});

test('HTTP review reads immutable Git snapshots and limits file and check requests', async t => {
  const server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const url = 'http://127.0.0.1:' + server.address().port + '/api/';
  const request = (route, params = {}, options) => fetch(url + route + '?' + new URLSearchParams(params), options);
  const { boards, monitor } = await (await request('index')).json();
  assert.equal(monitor.enabled, false);
  assert.equal((await request('sync')).status, 403);
  assert.equal((await request('sync', {}, { method: 'POST' })).status, 403);
  assert.equal((await request('sync', {}, { method: 'POST',
    headers: { origin: 'https://example.invalid', 'x-lhre-check': '1' } })).status, 403);
  assert.ok(boards.length);
  for (const board of boards) {
    for (const rev of board.revisions.filter(r => ['pdu-revb','pdu-main','bevo-main'].includes(r.id))) {
      await t.test(rev.id, async () => {
        const sha = rev.history[0].sha;
        const params = { board: board.id, rev: rev.id, sha };
        const { snapshot, layout } = await (await request('pcb', params)).json();
        assert.ok(layout.footprints.length);
        const schematic = await (await request('schematic', { ...params, file: snapshot.files[0] })).json();
        assert.ok(schematic.sheets.length || schematic.symbols.length);
        assert.equal((await request('schematic', { ...params, file: '../README.md' })).status, 404);
        assert.equal((await request('pcb', { ...params, sha: 'HEAD' })).status, 404);
        assert.equal((await request('review', { ...params, base: '--all' })).status, 404);
        assert.equal((await request('check', params)).status, 403);
        assert.equal((await request('plot', params, { method: 'POST' })).status, 403);
        const findings = await (await request('findings', params)).json();
        assert.equal(findings.sha, sha);
        assert.ok(['ready', 'missing', 'error'].includes(findings.state));
        assert.equal((await request('report', { ...params, source: '../settings.json' })).status, 404);
        assert.equal((await request('findings', { ...params, sha: 'main' })).status, 404);
        const saved = await (await request('checks', params)).json();
        for (const check of [saved.erc, saved.drc].filter(Boolean)) {
          assert.equal(check.sha, sha);
          const diff = check.comparison;
          if (diff) {
            assert.equal(diff.newCount + diff.unchangedCount, check.totals.error + check.totals.warning);
            assert.equal(diff.resolvedCount, diff.resolved.reduce((n, g) => n + g.issues.length, 0));
          }
        }
        if (findings.comparison) {
          const diff = findings.comparison;
          assert.notEqual(diff.sha, sha);
          assert.ok(rev.history.some(c => c.sha === diff.sha));
          const previous = await (await request('findings', { ...params, sha: diff.sha })).json();
          assert.equal(diff.newCount, findings.findings.filter(f => f.change === 'new').length);
          assert.equal(diff.newCount + diff.unchangedCount, findings.findings.length);
          assert.equal(diff.resolvedCount + diff.unchangedCount, previous.findings.length);
          assert.equal(diff.resolved.length, diff.resolvedCount);
          assert.ok(diff.resolved.every(item => previous.findings.some(old => old.id === item.id)));
        }
        if (findings.state === 'ready') {
          let total = 0;
          for (const source of ['pcb', 'schematic']) {
            const res = await request('report', { ...params, source });
            assert.match(res.headers.get('content-disposition'), /attachment/);
            const raw = await res.json();
            assert.equal(raw.analyzer_type, source);
            total += raw.findings.length;
          }
          assert.equal(total, findings.rawCount);
          assert.equal(total, findings.findings.reduce((sum, f) => sum + f.occurrences, 0));
          for (const { targets } of findings.findings) {
            assert.equal(new Set(targets.map(t => JSON.stringify(t))).size, targets.length);
            for (const target of targets) {
              if (target.view === 'schematic') assert.ok(snapshot.files.includes(target.file));
              if (target.view === 'pcb' && target.ref) assert.ok(layout.footprints.some(p => p.ref === target.ref));
            }
          }
        } else assert.deepEqual(findings.findings, []);
        const review = await (await request('review', params)).json();
        if (sha.startsWith('3a82e45')) {
          assert.equal(review.comparable, false);
          assert.ok(review.parts.some(p => p.ref === 'J7'));
        }
      });
    }
  }

  const r = boards.find(b => b.id === 'pdu')?.revisions.find(r => r.id === 'pdu-revb');
  const sha = r?.history.find(c => c.sha.startsWith('42fe690'))?.sha;
  await t.test('PDU J9 at 42fe690 compared with its first parent', { skip: !sha && 'PDU Rev B history not available' }, async () => {
    const review = await (await request('review', { board: 'pdu', rev: r.id, sha })).json();
    assert.match(review.base, /^6aafddd/);
    assert.equal(review.changed, 4);
    const j9 = review.parts.find(p => p.ref === 'J9');
    assert.deepEqual(j9.pins.map(p => [p.number, p.before, p.after, p.changed]), [
      ['1', '/EMeter_CANH', '/Crit_CANH', true], ['2', 'GND', 'GND', false],
      ['3', '/Crit_CANL', '/EMeter_CANL', true], ['4', '/EMeter_CANL', '/Crit_CANL', true],
      ['5', 'GND', 'GND', false], ['6', '/Crit_CANH', '/EMeter_CANH', true],
    ]);
  });
});
