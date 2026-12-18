import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publishedState, reviewBranches } from '../ci/pages.mjs';

const sha = digit => digit.repeat(40);
const boards = digits => [{ id: 'bevo', revisions: [
  { project: 'bevo', kind: 'main', history: digits.split('').map(d => ({ sha: sha(d) })) },
  { project: 'bevo', kind: 'branch', history: [{ sha: sha(digits[0]) }] }
] }];
const quiet = () => {};
const reviewed = { advisory: { count: 1 }, erc: { error: 0 }, drc: { error: 0 } };

test('Pages state accepts a clean first deployment and rejects errors or malformed manifests', async () => {
  assert.equal(await publishedState(async () => ({ status: 404 })), null);
  await assert.rejects(publishedState(async () => ({ status: 500 })), /HTTP 500/);
  const fetchState = data => publishedState(async () => Response.json(data));
  const state = { version: 1, fingerprint: 'a'.repeat(64), deferred: ['bevo:' + sha('a')] };
  assert.deepEqual(await fetchState(state), state);
  await assert.rejects(fetchState({ ...state, deferred: ['outside'] }), /Invalid/);
  await assert.rejects(fetchState({ ...state, version: 2 }), /Invalid/);
});

test('a fresh Pages runner catches intermediate commits after the first review even if the cache was evicted', async () => {
  const seen = [];
  const review = async job => {
    seen.push(job.change.sha[0]);
    return reviewed;
  };
  const initial = await reviewBranches(boards('321'), null, review, quiet);
  assert.deepEqual(seen, ['2', '3']);
  assert.deepEqual(initial.deferred, ['bevo:' + sha('1')]);
  seen.length = 0;
  const second = await reviewBranches(boards('54321'), { deferred: initial.deferred }, review, quiet);
  assert.deepEqual(seen, ['2', '3', '4', '5']);
  assert.equal(Object.keys(second.results).length, 4);
});

test('Pages blocks incomplete tool runs while actual rule violations remain publishable', async () => {
  await assert.rejects(reviewBranches(boards('1'), null, async () => ({ erc: {} }), quiet), /Incomplete/);
  await assert.rejects(reviewBranches(boards('1'), null, async () => ({ ...reviewed, error: 'failed' }), quiet), /Incomplete/);
  const actual = await reviewBranches(boards('1'), null, async () => ({ ...reviewed, erc: { error: 55 } }), quiet);
  assert.equal(actual.results['bevo:' + sha('1')].erc.error, 55);
});
