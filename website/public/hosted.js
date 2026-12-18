// The index is the only mutable data URL. Each request keeps the manifest
// it started with, so a refresh cannot mix files from different deployments.
let pending;
function asset(hash, extension = 'json') {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw new Error('This snapshot was not published.');
  return new URL('./data/' + hash + '.' + extension, import.meta.url);
}

async function read(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error('Published data unavailable. Refresh to load the latest deployment.');
  return response.json();
}

function manifest(refresh) {
  if (!pending || refresh) {
    const url = new URL('./data/index.json', import.meta.url);
    if (refresh) url.searchParams.set('refresh', Date.now());
    const task = read(url, {cache: 'no-store'});
    pending = task;
    task.catch(() => { if (pending === task) pending = null; });
  }
  return pending;
}

export async function hostedApi(path, params = {}, post = false) {
  if (post || !['index','pcb','schematic','checks','findings','review'].includes(path)) {
    throw new Error('The published dashboard is read-only.');
  }
  const query = new URLSearchParams(params);
  const {index, snapshots, comparator} = await manifest(path === 'index' && query.get('refresh') === '1');
  if (path === 'index') return index;
  const board = index.boards.find(b => b.id === query.get('board'));
  const rev = board?.revisions.find(r => r.id === query.get('rev'));
  const sha = query.get('sha');
  const position = rev?.history.findIndex(c => c.sha === sha);
  if (!rev || (position < 0 && rev.sha !== sha)) throw new Error('Unknown project or commit.');
  const item = snapshots[rev.project + ':' + sha];
  if (!item) throw new Error('No published KiCad sources for this commit.');
  if (path === 'schematic') {
    const pair = item.sheets.find(([file]) => file === query.get('file'));
    if (!pair) throw new Error('Sheet unavailable at this commit.');
    return read(asset(pair[1]));
  }
  const base = query.get('base');
  if (path !== 'review' || !base || base === item.base) return read(asset(item[path]));

  // Compare alternate historical bases with the same pure function as the
  // server. Each layout contributes one compact connector map, not N diffs.
  const previous = snapshots[rev.project + ':' + base];
  if (!previous || !rev.history.slice(position + 1).some(c => c.sha === base)) {
    throw new Error('Comparison commit unavailable for this revision.');
  }
  const [{compareConnectors}, current, baseline] = await Promise.all([
    import(asset(comparator, 'js').href), read(asset(item.pins)), read(asset(previous.pins))
  ]);
  return {base, sha, ...compareConnectors(current, baseline)};
}
