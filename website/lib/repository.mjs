import { execFile } from 'node:child_process';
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

async function git(...args) {
  const { stdout } = await run('git', args, {
    cwd: root, windowsHide: true, timeout: 30_000, maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_TERMINAL_PROMPT: '0' },
  });
  return stdout;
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

async function historyFor(sha, board, project) {
  const paths = stems(board, project).map(p => path.dirname(p) + '/*.kicad_*');
  const log = await git('log', '-z', '--no-show-signature', '--format=%H%x00%P%x00%an%x00%aI%x00%s',
    sha, '--', ...paths);
  const fields = log.split('\0');
  const history = [];
  for (let i = 0; i + 4 < fields.length; i += 5) {
    const [commit, parents, author, date, subject] = fields.slice(i, i + 5);
    history.push({ sha: commit, parent: parents.split(' ')[0] || null, author, date, subject });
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
  const refs = await git('for-each-ref', '--format=%(refname) %(objectname) %(objecttype) %(*objectname) %(*objecttype)',
    'refs/heads', 'refs/remotes/origin', 'refs/tags');
  const result = [];
  for (const row of refs.trim().split('\n')) {
    const [full, oid, type, peeled, target] = row.split(' ');
    if (type !== 'commit' && target !== 'commit') continue;
    const ref = full.replace(/^refs\/(heads|remotes|tags)\//, '');
    const kind = full.startsWith('refs/tags/') ? 'tag' : ref === 'main' ? 'main' : 'branch';
    const allBoards = kind === 'main' || ref === 'origin/main';
    const boards = catalog.filter(b => allBoards || new RegExp('(^|[-_/])' + b.id + '($|[-_/])', 'i').test(ref));
    if (!boards.length) continue;
    const order = kind === 'main' ? 0 : ref === 'origin/main' ? 1 : ref === 'origin/arav/pdu-revb' ? 2 : 3;
    result.push({ ref, sha: peeled || oid, kind, boards, order });
  }
  return result.sort((a, b) => a.order - b.order);
}

export async function getIndex() {
  // Resolve refs once. All following reads use immutable commit IDs so a fetch
  // during refresh cannot mix unrelated snapshots, metadata and history.
  const refs = await localRefs();
  const trees = new Map();
  for (const { sha } of refs) if (!trees.has(sha)) trees.set(sha, await treeAt(sha));
  const boards = [];
  for (const board of catalog) {
    const revisions = [];
    const seen = new Map();
    for (const { ref, sha, kind, boards: matches } of refs) {
      if (!matches.includes(board)) continue;
      const tree = trees.get(sha);
      for (const project of board.projects) {
        const design = findDesign(tree, board, project);
        if (!design) continue;
        const key = tree.get(path.dirname(design.pcb));
        // Keep tags separate. A branch name alone is no evidence of another revision.
        if (kind !== 'tag' && seen.has(key)) {
          if (ref !== 'origin/main' && board.projects.filter(p => findDesign(tree, board, p)).length === 1) {
            seen.get(key).aliases.push(ref);
          }
          continue;
        }
        const [info, history] = await Promise.all([
          metadata(sha, tree, board, project, design), historyFor(sha, board, project),
        ]);
        let id = [board.id, kind, ref.replace(/[^\w-]/g, '-'), project.key].join('-');
        if (kind === 'main' && !revisions.length) id = board.id + '-main';
        if (ref === 'origin/arav/pdu-revb' && project.key === 'revb') id = 'pdu-revb';
        const revision = { id, ref, kind, sha, ...design, ...info, aliases: [], history };
        if (kind !== 'tag') seen.set(key, revision);
        if (id === 'pdu-revb') revisions.unshift(revision);
        else revisions.push(revision);
      }
    }
    if (revisions.length) boards.push({ id: board.id, name: board.name, revisions });
  }
  return { boards };
}
