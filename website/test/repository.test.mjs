import test from 'node:test';
import assert from 'node:assert/strict';
import { getIndex, getSnapshot, readFileAt, rankRefs, projectGroups } from '../lib/repository.mjs';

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

function source(full, sha) {
  return {full, ref: full.replace(/^refs\/(heads|remotes|tags)\//, ''), sha, tag: full.startsWith('refs/tags/')};
}

test('remote main advances while arbitrary local and remote branches remain discoverable', () => {
  const graph = new Map([
    ['remote',['old']], ['docs',['remote']], ['edit',['old']],
    ['revert',['edit']], ['same-tree',['old']], ['local-tip',['remote']],
  ]);
  const refs = [source('refs/heads/main','old'), source('refs/remotes/origin/main','remote'),
    source('refs/remotes/origin/lighting','docs'), source('refs/heads/misc','revert'),
    source('refs/remotes/origin/unrelated-name','same-tree'), source('refs/heads/copied','revert')];
  const ranked = rankRefs(refs,graph);
  assert.equal(ranked[0].kind,'main');
  assert.equal(ranked[0].ref,'origin/main');
  const changes = ['revert','same-tree','remote','edit','old'].map(sha => ({sha}));
  const groups = projectGroups(ranked,changes,'bevo');
  const current = groups.find(g => g.kind === 'main');
  assert.deepEqual(current.aliases,['origin/lighting']);
  assert.deepEqual(current.history.map(c => c.sha),['remote','old']);
  assert.deepEqual(groups.find(g => g.ref === 'misc').history.map(c => c.sha), ['revert','edit','old']);
  assert.deepEqual(groups.find(g => g.ref === 'misc').aliases,['copied']);
  assert.ok(groups.some(g => g.ref === 'origin/unrelated-name'));
  const ahead = rankRefs([source('refs/heads/main','local-tip'), refs[1]],graph);
  assert.equal(ahead[0].ref,'main');
});

test('project identity, unique IDs and child-before-parent order', () => {
  assert.equal(pdu.revisions.find(r => r.id === 'pdu-main')?.project, 'reva');
  assert.equal(bevo.revisions.find(r => r.id === 'bevo-main')?.project, 'bevo');
  const revB = pdu.revisions.find(r => r.id === 'pdu-revb');
  if (revB) assert.equal(revB.project,'revb');
  for (const board of boards) {
    assert.equal(new Set(board.revisions.map(r => r.id)).size, board.revisions.length);
    for (const {history} of board.revisions) {
      const positions = new Map(history.map((c,i) => [c.sha,i]));
      assert.equal(positions.size, history.length);
      history.forEach(({parent},i) => {
        if (positions.has(parent)) assert.ok(positions.get(parent) > i);
      });
    }
  }
});
