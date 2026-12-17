import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePCB } from '../lib/pcb.mjs';
import { getIndex, readFileAt, getSnapshot } from '../lib/repository.mjs';

test('KiCad 10 named nets, legacy net IDs and footprint rotations', () => {
  const board = parsePCB('(kicad_pcb (net 17 "/bus/CANL") ' +
    '(footprint "hdr" (at 10 20 -90) (layer "B.Cu") (property "Reference" "X1") ' +
    '(pad "01" smd rect (at 3 2 270) (size 2 1) (layers "B.Cu") (net 17)) ' +
    '(pad "2" thru_hole oval (at 4 1 90) (size 2 1) (drill oval 1 .5) (layers "*.Cu") (net "/bus/CANH"))))');
  const [a,b] = board.footprints[0].pads;
  assert.deepEqual([a.number,a.x,a.y,a.angle,a.net,a.layer], ['01',8,23,270,'/bus/CANL','B.Cu']);
  assert.deepEqual([b.x,b.y,b.angle,b.net,b.hole], [9,24,90,'/bus/CANH',[1,.5]]);
  assert.equal(parsePCB('(kicad_pcb (version 20260206))').footprints.length, 0);
  assert.throws(() => parsePCB('(kicad_sch)'), /not a KiCad PCB/);
});

test('arc geometry follows the midpoint and preserves endpoints', () => {
  const { edges } = parsePCB('(kicad_pcb (gr_arc (layer "Edge.Cuts") (start -1 0) (mid 0 1) (end 1 0)))');
  const points = edges[0];
  assert.deepEqual(points.slice(0,2), [-1,0]);
  assert.deepEqual(points.slice(-2), [1,0]);
  assert.ok(Math.max(...points.filter((_,i) => i%2)) > .999);
});

test('PDU and BEVO cross-probing targets actual J9 pads in opposite orientations', async t => {
  const {boards} = await getIndex();
  for (const [id, commit, expected] of [
    ['pdu', '42fe690', ['harness.kicad_sch', 100.499999, 178.500001, '/EMeter_CANH']],
    ['bevo', '3a82e45', ['BEVO.kicad_sch', 206.725, 96.75, '/Compute Module/HDMI0_TX1_N']],
  ]) {
    await t.test(id, async sub => {
      const rev = boards.find(b => b.id === id).revisions.find(r => r.history.some(c => c.sha.startsWith(commit)));
      if (!rev) return sub.skip('Historical revision absent from this checkout');
      const sha = rev.history.find(c => c.sha.startsWith(commit)).sha;
      const {pcb} = await getSnapshot(rev,sha);
      const layout = parsePCB(await readFileAt(sha,pcb));
      const part = layout.footprints.find(f => f.ref === 'J9');
      const pad = part.pads.find(p => p.number === '6');
      assert.deepEqual([part.sheetfile, pad.x, pad.y, pad.net], expected);
      for (const key of ['edges', 'layers', 'tracks', 'vias', 'zones', 'silk']) assert.ok(layout[key].length);
    });
  }
});
