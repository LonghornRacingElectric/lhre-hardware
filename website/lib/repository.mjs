import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { posix as path } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../../', import.meta.url));
const github = 'https://github.com/LonghornRacingElectric/lhre-hardware';

// Rev A moved into PDU_RevA when the second design was added. Match its
// two paths without mixing A and B.
const catalog = [
  {
    id: 'pdu', name: 'Power Distribution Unit', dir: 'Power-Distribution-Unit',
    projects: [
      { key: 'revb', stems: ['PDU_RevB/PDU_RevB'], label: 'Rev B' },
      { key: 'reva', stems: ['Power Distribution Unit/Power Distribution Unit', 'PDU_RevA/Power Distribution Unit'] },
    ],
  },
  {
    id: 'bevo', name: 'Board Emitting Vehicle Outputs', dir: 'Board-Emitting-Vehicle-Outputs',
    projects: [{ key: 'bevo', stems: ['BEVO'] }],
  },
];

const git = (...args) => runGit(args);

async function runGit(args, input) {
  const result = run('git', args, {
    cwd: root, windowsHide: true, timeout: 30_000, maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
  });
  // Send resolved tips through stdin to avoid Windows command-line limits.
  if (input) await Promise.all([result, pipeline([input], result.child.stdin)]);
  return (await result).stdout;
}

function checkSha(sha) {
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha)) throw new Error('Expected a full Git commit ID');
}

export async function readFileAt(sha, repoPath) {
  checkSha(sha);
  if (/[\\:\0]/.test(repoPath) || repoPath.split('/').some(p => !p || p === '.' || p === '..')) {
    throw new Error('Expected a repository-relative file path');
  }
  return git('cat-file', 'blob', sha + ':' + repoPath);
}

async function treeAt(sha) {
  checkSha(sha);
  const entries = await git('ls-tree', '-rtz', sha, '--', ...catalog.map(b => b.dir),
    'docs/review-process.md', 'docs/release-process.md');
  const tree = new Map();
  for (const entry of entries.split('\0')) {
    if (!entry) continue;
    const tab = entry.indexOf('\t');
    tree.set(entry.slice(tab + 1), entry.slice(0, tab).split(' ')[2]);
  }
  return tree;
}

function stems(board, project) {
  return project.stems.map(stem => board.dir + '/' + stem);
}

function findDesign(tree, board, project) {
  const stem = stems(board, project).find(p => tree.has(p + '.kicad_pcb') && tree.has(p + '.kicad_sch'));
  if (stem) return { pcb: stem + '.kicad_pcb', schematic: stem + '.kicad_sch' };
}

export async function getSnapshot(revision, sha) {
  const tree = await treeAt(sha);
  for (const board of catalog) {
    const project = board.projects.find(p => stems(board, p).includes(revision.pcb.replace(/\.kicad_pcb$/, '')));
    if (!project) continue;
    const design = findDesign(tree, board, project);
    if (!design) break;
    const dir = path.dirname(design.pcb) + '/';
    const files = [...tree.keys()].filter(file =>
      file.startsWith(dir) && file.endsWith('.kicad_sch') && file !== design.schematic);
    return { ...design, files: [design.schematic, ...files].map(file => file.slice(dir.length)) };
  }
  throw new Error('No matching KiCad project at ' + sha.slice(0, 7));
}

async function historyFor(tips, parents, board, project) {
  const paths = stems(board, project).map(p => path.dirname(p) + '/*.kicad_*');
  // Include merged changes. --date-order keeps children ahead of parents.
  const log = await runGit(['log', '--stdin', '--full-history', '--simplify-merges', '--date-order',
    '-z', '--no-show-signature', '--format=%H%x00%an%x00%aI%x00%s', '--', ...paths], tips);
  const fields = log.split('\0');
  const history = [];
  for (let i = 0; i + 3 < fields.length; i += 4) {
    const [sha, author, date, subject] = fields.slice(i, i + 4);
    // Git rewrites %P during simplification. Use the actual parent instead.
    history.push({ sha, parent: parents.get(sha)?.[0] || null, author, date, subject });
  }
  return history;
}

async function metadata(sha, tree, board, project, design) {
  const statusPath = board.dir + '/BOARD_STATUS.md';
  const fields = {};
  if (tree.has(statusPath)) {
    for (const row of (await readFileAt(sha, statusPath)).split('\n')) {
      const [, key, value] = row.split('|');
      if (key && value) fields[key.replaceAll('*', '').trim()] = value.trim().replace(/^—\s*/, '');
    }
  }
  let label = project.label || fields['Current revision'];
  if (!label) {
    const sch = await readFileAt(sha, design.schematic);
    const rev = sch.match(/\(title_block[\s\S]*?\(rev "([^"]+)"/)?.[1];
    label = rev ? 'Rev ' + rev : 'Unspecified';
  }
  const documents = [
    ['Board status', statusPath],
    ['Requirements', board.dir + '/REQUIREMENTS.md'],
    ['Board README', board.dir + '/README.md'],
    ['Review process', 'docs/review-process.md'],
    ['Release process', 'docs/release-process.md'],
  ].filter(([, file]) => tree.has(file))
    .map(([name, file]) => ({ name, url: github + '/blob/' + sha + '/' + file }));
  return { label, status: fields.Status || 'Not recorded', owner: fields.Owner || 'Not recorded', documents };
}

async function localRefs() {
  const rows = await git('for-each-ref', '--sort=refname',
    '--format=%(refname) %(objectname) %(objecttype) %(*objectname) %(*objecttype) %(symref)',
    'refs/heads', 'refs/remotes/origin', 'refs/tags');
  const refs = [];
  for (const row of rows.trimEnd().split('\n')) {
    const [full, oid, type, peeled, target, symbolic] = row.split(' ');
    if (symbolic || (type !== 'commit' && target !== 'commit')) continue;
    const ref = full.replace(/^refs\/(heads|remotes|tags)\//, '');
    refs.push({ full, ref, sha: peeled || oid, tag: full.startsWith('refs/tags/') });
  }
  return refs;
}

// Traverse once per distinct tip. Fetched main takes precedence when ahead
// or divergent. Keep independent local work visible too.
export function rankRefs(refs, parents) {
  const seen = new Map();
  function ancestors(sha) {
    if (seen.has(sha)) return seen.get(sha);
    const stack = [sha], commits = new Set();
    while (stack.length) {
      const id = stack.pop();
      if (commits.has(id)) continue;
      commits.add(id);
      stack.push(...(parents.get(id) || []));
    }
    seen.set(sha, commits);
    return commits;
  }
  const local = refs.find(r => r.full === 'refs/heads/main');
  const remote = refs.find(r => r.full === 'refs/remotes/origin/main');
  const main = local && (!remote || ancestors(local.sha).has(remote.sha)) ? local : remote;
  return refs.map(r => ({ ...r, commits: ancestors(r.sha),
    kind: r.tag ? 'tag' : r === main ? 'main' : 'branch',
    order: r.tag ? 5 : r === main ? 0 : r.ref === 'origin/arav/pdu-revb' ? 1 :
      r.ref === 'arav/pdu-revb' ? 2 : r.full.startsWith('refs/remotes/') ? 3 : 4,
  })).sort((a,b) => a.order - b.order);
}

export function projectGroups(refs, changes, boardId) {
  const groups = [], byHistory = new Map();
  const tagName = new RegExp('(^|[-_/])' + boardId + '($|[-_/])', 'i');
  for (const source of refs) {
    if (source.tag && !tagName.test(source.ref)) continue;
    const history = changes.filter(c => source.commits.has(c.sha));
    if (!history.length) continue;
    // Reverts and independently authored identical trees remain reviewable.
    const key = history.map(c => c.sha).join(' ');
    if (!source.tag && byHistory.has(key)) {
      const group = byHistory.get(key);
      if (source.ref !== 'origin/main' && source.ref !== group.ref) group.aliases.push(source.ref);
      continue;
    }
    const group = { ...source, history, aliases: [] };
    if (!source.tag) byHistory.set(key, group);
    groups.push(group);
  }
  return groups;
}

export async function getIndex() {
  const refs = await localRefs();
  if (!refs.length) return { boards: [] };
  // Resolve refs once. One ancestry walk and one path log per project.
  const tips = [...new Set(refs.map(r => r.sha))].sort().join('\n') + '\n';
  const graph = await runGit(['rev-list', '--parents', '--stdin'], tips);
  const parents = new Map(graph.trim().split('\n').map(row => {
    const [sha, ...ids] = row.split(' ');
    return [sha, ids];
  }));
  const ranked = rankRefs(refs, parents);
  const trees = new Map();
  const logs = new Map(catalog.flatMap(b => b.projects.map(p =>
    [p.key, historyFor(tips, parents, b, p)])));
  await Promise.all(logs.values());
  const boards = [];
  for (const board of catalog) {
    const revisions = [];
    for (const project of board.projects) {
      const groups = projectGroups(ranked, await logs.get(project.key), board.id);
      let main;
      for (const group of groups) {
        const { full, ref, kind, sha, history, aliases } = group;
        if (kind === 'branch' && main && history.every(c => main.has(c.sha))) continue;
        if (!trees.has(sha)) trees.set(sha, await treeAt(sha));
        const tree = trees.get(sha);
        const design = findDesign(tree, board, project);
        if (!design) continue;
        if (kind === 'main') main = group.commits;
        const info = await metadata(sha, tree, board, project, design);
        let id = [board.id, kind, ref.replace(/[^\w-]/g, '-'), project.key].join('-');
        if (kind === 'main' && project.key !== 'revb') id = board.id + '-main';
        if (project.key === 'revb' && kind !== 'tag' && !revisions.some(r => r.project === 'revb')) id = 'pdu-revb';
        if (revisions.some(r => r.id === id)) id += '-' + createHash('sha256').update(full).digest('hex').slice(0, 10);
        revisions.push({ id, ref, kind, sha, project: project.key, ...design, ...info, aliases, history });
      }
    }
    revisions.sort((a,b) => {
      const order = r => r.id === 'pdu-revb' ? 0 : r.kind === 'main' ? 1 : r.kind === 'tag' ? 3 : 2;
      return order(a) - order(b);
    });
    if (revisions.length) boards.push({ id: board.id, name: board.name, revisions });
  }
  return { boards };
}
