import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getIndex } from '../lib/repository.mjs';
import { plan } from '../lib/monitor.mjs';
import { NO_PROJECT } from '../lib/reviews.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const repo = 'https://github.com/LonghornRacingElectric/lhre-hardware';
const pages = 'https://longhornracingelectric.github.io/lhre-hardware/';
const workflow = 'hardware-review.yml';
const workflowUrl = repo + '/actions/workflows/' + workflow;
const manifest = 'review-state.json';
const env = process.env;

// Compare with what was actually deployed. A successful build or a restored
// cache does not mean the team can see that build on Pages.
export function fingerprint(boards) {
  const source = execFileSync('git', ['rev-parse', 'HEAD:website', 'HEAD:.github/workflows/' + workflow],
    { cwd: root, encoding: 'utf8' });
  return createHash('sha256').update(source).update(JSON.stringify(boards)).digest('hex');
}

export async function publishedState(request = fetch) {
  const response = await request(pages + manifest + '?run=' + Date.now(), {
    signal: AbortSignal.timeout(15000), redirect: 'error'
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Could not verify the deployed dashboard, HTTP ' + response.status);
  const data = await response.json();
  if (data?.version !== 1 || !/^[a-f0-9]{64}$/.test(data.fingerprint) ||
    !Array.isArray(data.deferred) || data.deferred.some(k => !/^(bevo|reva|revb):[a-f0-9]{40}$/.test(k))) {
    throw new Error('Invalid Pages review state');
  }
  return data;
}

async function summary(line) {
  console.log(line);
  if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, line + '\n');
}

async function scan(file) {
  const [{ boards }, previous] = await Promise.all([getIndex(), publishedState()]);
  const digest = fingerprint(boards);
  const changed = env.GITHUB_EVENT_NAME !== 'schedule' || digest !== previous?.fingerprint;
  await writeFile(file, JSON.stringify({ digest, previous }), { flag: 'wx' });
  await appendFile(env.GITHUB_OUTPUT, `changed=${changed}\n`);
  await summary(changed ? 'Building the BEVO and PDU reviews.' :
    `No design or dashboard changes since the [last deployment](${pages}).`);
}

// Only defer commits predating the first scan. Persist this small list with
// the site so a cache eviction cannot drop intermediate commits in a push.
// The supported projects and SHAs always come from Git, never from Pages.
export async function reviewBranches(boards, previous, review, log = summary) {
  const state = { deferred: previous?.deferred, results: {} };
  const jobs = plan(boards, state);
  if (!jobs.length) throw new Error('No active BEVO or PDU design commits');
  await log('| Project | Commit | Happy | New | Resolved | ERC errors | DRC errors | Parity errors |');
  await log('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  const failed = [];
  for (const job of jobs) {
    const { key, change: { sha }, rev: { project } } = job;
    const result = await review(job);
    const a = result.advisory;
    state.results[key] = { ...result, when: new Date().toISOString() };
    // A deletion has no schematic to check. An empty PCB still requires ERC.
    const missingErc = !result.erc && result.skipped !== NO_PROJECT;
    const missingLayoutChecks = !result.skipped && (!result.drc || !a);
    if (result.error || missingErc || missingLayoutChecks) failed.push(key);
    const label = { bevo: 'BEVO', reva: 'PDU A', revb: 'PDU B' }[project];
    const values = [label, `[${sha.slice(0,7)}](${repo}/commit/${sha})`, a?.count ?? result.skipped, a?.newCount,
      a?.resolvedCount, result.erc?.error, result.drc?.error, result.parity?.error];
    await log('| ' + values.map(v => v ?? '—').join(' | ') + ' |');
  }
  if (failed.length) throw new Error('Incomplete reviews, keeping the previous deployment. ' + failed.join(', '));
  return state;
}

async function build(file, directory) {
  const { digest, previous } = JSON.parse(await readFile(file, 'utf8'));
  const { api, reviews } = await import('../server.mjs');
  const { exportSite } = await import('../lib/static-site.mjs');
  const index = await api('index', new URLSearchParams());
  if (fingerprint(index.boards) !== digest) throw new Error('Git refs changed during the build');
  if (!index.advisory || !/^10\./.test(index.kicad)) throw new Error('Expected KiCad 10 and KiCad Happy');
  await mkdir(directory, { recursive: true });
  if ((await readdir(directory)).length) throw new Error('Use an empty directory for the Pages artifact');
  const { deferred, results } = await reviewBranches(index.boards, previous, reviews.review);
  index.monitor.results = results;
  const runUrl = env.GITHUB_RUN_ID ? repo + '/actions/runs/' + env.GITHUB_RUN_ID : workflowUrl;
  index.hosted = { runUrl, workflowUrl };
  index.checked = new Date().toISOString();
  await exportSite({ directory, index, api });
  await writeFile(join(directory, manifest), JSON.stringify({ version: 1, fingerprint: digest, deferred }));
  await summary('\n[Open the team dashboard](' + pages + ') after deployment. A resolved finding is absent from the later report. Verify fixes against the design.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , mode, file, directory] = process.argv;
  if (mode === 'scan' && file) await scan(file);
  else if (mode === 'build' && file && directory) await build(file, resolve(directory));
  else throw new Error('Use scan <plan> or build <plan> <empty output directory>');
}
