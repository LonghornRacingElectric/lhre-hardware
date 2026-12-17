import test from 'node:test';
import assert from 'node:assert/strict';
import { getIndex, getSnapshot, readFileAt } from '../lib/repository.mjs';

const { boards } = await getIndex();
const pdu = boards.find(b => b.id === 'pdu');
const bevo = boards.find(b => b.id === 'bevo');

test('project history references real commits with pinned source documents', async () => {
  for (const board of [pdu, bevo]) {
    const main = board.revisions.find(r => r.kind === 'main');
    assert.ok(main);
    assert.ok(main.documents.some(d => d.url.endsWith('/docs/review-process.md')));
    for (const revision of board.revisions) {
      assert.ok(revision.history.length);
      for (const change of revision.history) {
        assert.match(change.sha, /^[a-f0-9]{40}$/);
        assert.ok(change.author);
        assert.ok(Number.isFinite(Date.parse(change.date)));
      }
      for (const doc of revision.documents) assert.ok(doc.url.includes('/blob/' + revision.sha + '/'));
      const snapshot = await getSnapshot(revision, revision.sha);
      assert.ok(snapshot.schematic.endsWith('/' + snapshot.files[0]));
      assert.match(await readFileAt(revision.sha, snapshot.schematic), /^\(kicad_sch/);
    }
  }
});

test('BEVO initial design has no parent design, even on a similarly named branch', async t => {
  const rev = bevo.revisions.find(r => r.kind === 'main');
  const initial = rev.history.find(c => c.sha.startsWith('3a82e45'));
  if (!initial?.parent) return t.skip('Initial BEVO history absent in this checkout');
  const snapshot = await getSnapshot(rev, initial.sha);
  assert.equal(snapshot.files[0], 'BEVO.kicad_sch');
  assert.ok(snapshot.files.includes('CM5.kicad_sch'));
  await assert.rejects(getSnapshot(rev, initial.parent), /No matching KiCad project/);
  if (rev.sha.startsWith('640e371')) {
    assert.equal(rev.label, 'Rev A');
    assert.equal(rev.owner, 'Zohaib Sheikh');
    assert.equal(rev.status, 'In progress');
  }
});

test('separate PDU revisions stay isolated across the Rev A directory rename', async t => {
  const revB = pdu.revisions.find(r => r.history.some(c => c.sha.startsWith('42fe690')));
  if (!revB) return t.skip('PDU Rev B branch not present in this checkout');
  const change = revB.history.find(c => c.sha.startsWith('42fe690'));
  assert.ok(change.parent.startsWith('6aafddd'));
  const revA = pdu.revisions.find(r => r.pcb.endsWith('/Power Distribution Unit.kicad_pcb'));
  const a = await getSnapshot(revA, change.sha);
  const b = await getSnapshot(revB, change.parent);
  assert.ok(a.pcb.includes('/PDU_RevA/'));
  assert.equal(a.files[0], 'Power Distribution Unit.kicad_sch');
  assert.equal(b.files[0], 'PDU_RevB.kicad_sch');
  assert.ok(b.files.includes('harness.kicad_sch'));
  assert.ok(!a.files.includes('harness.kicad_sch'));
});

test('blob reads require a full commit ID and a relative Git path', async () => {
  await assert.rejects(readFileAt('HEAD', 'README.md'), /full Git commit ID/);
  await assert.rejects(readFileAt(pdu.revisions[0].sha, '../README.md'), /repository-relative/);
});
