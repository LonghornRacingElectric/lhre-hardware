export const hosted = Boolean(document.querySelector('meta[name="lhre-hosted"]'));

const paths = {
  boards: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  activity: 'M2 12h5l3-9 5 18 3-9h4',
  branch: 'M6 3v12 M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6 M18 9c0 6-9 3-11 7',
  down: 'm6 9 6 6 6-6',
  arrow: 'M3 12h18m-7-7 7 7-7 7',
  right: 'm9 6 6 6-6 6',
  link: 'M15 3h6v6 M21 3l-10 10 M10 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5',
  refresh: 'M21 4v6h-6 M3 20v-6h6 M4 9a8.5 8.5 0 0 1 15-3l2 4 M20 15a8.5 8.5 0 0 1-15 3l-2-4',
  check: 'm5 12 4 4L19 6',
  checks: 'm3 6 2 2 4-4 M13 6h8 M3 13l2 2 4-4 M13 13h8 M3 20l2 2 4-4 M13 20h8',
  watch: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  schematic: 'M2 4h7v6H2z M15 14h7v6h-7z M9 7h9v7 M6 10v7h9 M4 17h4',
  review: 'M3 3h18v14H9l-6 4z M7 8h10 M7 12h6',
  board: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 8h5v8h5 M12 3v5h5v5 M13 16a1 1 0 1 1 2 0 1 1 0 0 1-2 0 M17 13h.1',
  history: 'M3 12a9 9 0 1 0 2-6l-2 3 M3 3v6h6 M12 7v5l3 2',
  doc: 'M5 2h9l5 5v15H5z M14 2v6h5 M9 12h6 M9 16h5',
  commit: 'M2 12h5m10 0h5 M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
  expand: 'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',
  collapse: 'M9 3v6H3 M21 9h-6V3 M15 21v-6h6 M3 15h6v6',
  close: 'M5 5l14 14 M5 19 19 5',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0 M12 12v5 M12 7v.5',
  connector: 'M3 5h18v14H3z M8 10h.2 M12 10h.2 M16 10h.2 M8 14h.2 M12 14h.2 M16 14h.2',
  target: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M12 2v5 M12 17v5 M2 12h5 M17 12h5',
  github: 'M9 21v-3a4 4 0 0 1 .8-2.7C6 15 2.8 14 2.8 8.8A5.3 5.3 0 0 1 4.3 5a5 5 0 0 1 .2-3s1.3-.5 4.2 1.5a13 13 0 0 1 6.6 0C18.2 1.5 19.5 2 19.5 2a5 5 0 0 1 .2 3 5.3 5.3 0 0 1 1.5 3.8c0 5.2-3.2 6.2-7 6.5A4 4 0 0 1 15 18v3 M9 19c-4 1.5-5-1-5-1-1-2-2-2-2-2'
};

export function icon(name, size = 16) {
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}

export const github = 'https://github.com/LonghornRacingElectric/lhre-hardware';
export const short = sha => sha?.slice(0, 7) ?? '';
export const h = text => String(text ?? '').replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
export const date = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
export const time = iso => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
export const ext = (url, label, css = '') =>
  `<a class="${css}" href="${h(url)}" target="_blank" rel="noopener">${label}</a>`;
export const commit = sha => ext(github + '/commit/' + sha, short(sha) + icon('link', 12), 'hash');
export const blob = (sha, file) => github + '/blob/' + sha + '/' + file.split('/').map(encodeURIComponent).join('/');
export const options = (items, active) => items.map(([value, label]) =>
  `<option value="${h(value)}"${active === value ? ' selected' : ''}>${h(label)}</option>`).join('');

export async function api(path, params = {}, post = false) {
  if (hosted) {
    if (post) throw new Error('Published reviews are read-only.');
    const { hostedApi } = await import('./hosted.js');
    return hostedApi(path, params);
  }
  const response = await fetch('/api/' + path + '?' + new URLSearchParams(params),
    post ? { method: 'POST', headers: { 'X-LHRE-Check': '1' } } : {});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Could not load this snapshot.');
  return data;
}
