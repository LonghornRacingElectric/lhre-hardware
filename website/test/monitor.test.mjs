import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { createMonitor, fetchOrigin, plan } from '../lib/monitor.mjs';

const run = promisify(execFile);
const branch = (project, ...shas) => ({
  project, kind: 'branch', id: 'arbitrary-name', history: shas.map(sha => ({ sha }))
});
const boards = (...revisions) => [{ id: 'pdu', revisions }];

async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), 'lhre-monitor-'));
  t.after(async () => {
    if (dirname(dir) === tmpdir() && basename(dir).startsWith('lhre-monitor-')) {
      await rm(dir, { recursive: true, force: true, maxRetries: 4 });
    }
  });
  return dir;
}

test('bootstrap the last pair only, deduplicate aliases and keep projects independent', () => {
  const state = { results: {} };
  const rev = branch('revb', 'b', 'a', 'old');
  const tag = { ...branch('revb', 'tag'), kind: 'tag' };
  const jobs = plan(boards(rev, { ...rev, id: 'clone' }, branch('reva', 'b'), tag), state);
  assert.deepEqual(jobs.map(j => j.key), ['revb:a', 'revb:b', 'reva:b']);
  assert.deepEqual(state.deferred, ['revb:old']);
  state.results['revb:a'] = { when: 'previous scan' };
  assert.deepEqual(plan(boards(rev), state).map(j => j.key), ['revb:b']);
});

test('offline fetch keeps local reviews running and overlapping sync requests share a scan', async t => {
  const directory = await temporary(t);
  let attempts = 0, checks = 0;
  const monitor = createMonitor({
    directory,
    fetch: async () => { attempts++; if (attempts === 1) throw new Error('sensitive remote details'); },
    discover: async () => ({ boards: boards(branch('bevo', 'a')) }),
    review: async () => { checks++; return { advisory: { count: 4 } }; }
  });
  await Promise.all([monitor.sync(), monitor.sync(), monitor.sync()]);
  await monitor.idle();
  assert.equal(attempts, 1);
  assert.match(monitor.status().error, /Using local refs/);
  assert.doesNotMatch(monitor.status().error, /sensitive/);
  await monitor.sync();
  await monitor.idle();
  assert.equal(monitor.status().error, null);
  assert.ok(monitor.status().lastFetch);
  assert.equal(checks, 1);
});

test('a failed check does not stall the next commit or erase successful state', async t => {
  const directory = await temporary(t);
  const monitor = createMonitor({
    directory, fetch: null,
    discover: async () => ({ boards: boards(branch('bevo', 'b', 'a')) }),
    review: async job => job.change.sha === 'a' ? { error: 'Tool unavailable' } : { advisory: { count: 3 } }
  });
  await monitor.sync();
  await monitor.idle();
  const result = monitor.status().results;
  assert.ok(result['bevo:a'].retry);
  assert.equal(result['bevo:b'].advisory.count, 3);
  assert.equal(monitor.status().active, null);
  assert.equal(monitor.status().queued.length, 0);
});

test('fetch catches a batch on an unrelated branch name after restart without changing a checkout', async t => {
  const dir = await temporary(t);
  const git = async (cwd, ...args) => (await run('git', ['-c', 'user.name=Test', '-c',
    'user.email=review@example.invalid', ...args], { cwd, windowsHide: true })).stdout.trim();
  const source = join(dir, 'source'), local = join(dir, 'review');
  await git(dir, 'init', '-b', 'main', source);
  const add = async (path, label) => {
    await writeFile(join(source, path), label);
    await git(source, 'add', '--', path);
    await git(source, 'commit', '-m', label);
    return git(source, 'rev-parse', 'HEAD');
  };
  const file = 'BEVO.kicad_sch';
  const first = await add(file, 'initial');
  await git(dir, 'clone', '--no-local', source, local);
  await writeFile(join(local, file), 'keep this edit');
  const reviewed = [];
  const start = () => createMonitor({
    directory: join(dir, 'state'),
    fetch: () => fetchOrigin(local),
    discover: async () => {
      const log = await git(local, 'log', '--all', '--topo-order', '--format=%H', '--', file);
      return { boards: boards(branch('bevo', ...log.split('\n'))), signature: 'test' };
    },
    review: async job => { reviewed.push(job.change.sha); return {}; }
  });
  const once = async monitor => { await monitor.sync(); await monitor.idle(); };
  await once(start());
  assert.deepEqual(reviewed, [first]);
  await git(source, 'switch', '-c', 'team/routing');
  const second = await add(file, 'routing');
  await add('notes.txt', 'non-design change');
  const third = await add(file, 'pin change');
  const running = start();
  await once(running);
  await once(running);
  await once(start());
  assert.deepEqual(reviewed, [first, second, third]);
  assert.equal(await git(local, 'rev-parse', 'origin/team/routing'), third);
  assert.equal(await git(local, 'rev-parse', 'HEAD'), first);
  assert.equal(await readFile(join(local, file), 'utf8'), 'keep this edit');
});
