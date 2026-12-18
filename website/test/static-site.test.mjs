import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { exportSite } from '../lib/static-site.mjs';
import { compareConnectors } from '../lib/connectors.mjs';

const [a,b,c,d] = ['a','b','c','d'].map(ch => ch.repeat(40));
const history = [{sha:a,parent:b},{sha:b,parent:c},{sha:c,parent:d},{sha:d,parent:null}];
const revision = {id:'branch/../work',project:'revb',sha:a,history};
const hosted = {runUrl:'https://github.com/example/hw/actions/runs/1',workflowUrl:'https://github.com/example/hw/actions'};
const index = {
  hosted, boards:[{id:'pdu',revisions:[
    revision, {...revision,id:'alias'}, {...revision,id:'other',project:'reva',history:[history[0]]}
  ]}],
  monitor:{results:{['revb:'+a]:{connectors:{changed:1}}, stale:{error:'private'}},signature:'private'},
  settings:{python:'private'}
};
const sheet = 'Power Distribution Unit.kicad_sch';
const layout = net => ({footprints:[{ref:'J9',value:'Header',pads:[{number:'1',net}]}]});

test('hosted project handles nested paths, shared commits, alternate bases and read-only reports', async t => {
  const tmp = await mkdtemp(join(tmpdir(),'lhre-pages-test-'));
  t.after(() => rm(tmp,{recursive:true,force:true}));
  await writeFile(join(tmp,'package.json'), '{"type":"module"}');
  const directory = join(tmp,'organization','lhre-hardware');
  const calls = [];
  async function api(path, params) {
    const sha = params.get('sha'), base = history.find(change => change.sha === sha).parent;
    const net = params.get('rev') === 'other' ? 'GND' : sha;
    calls.push(path);
    if (sha === d) throw Object.assign(new Error('Deleted project'),{status:404});
    switch (path) {
      case 'pcb': return {snapshot:{files:[sheet]}, layout:layout(net)};
      case 'review': return {sha,base,...compareConnectors(layout(net),base === d ? null : layout(base))};
      case 'schematic':
        assert.equal(params.get('file'),sheet);
        return {symbols:[{ref:'J9'}]};
      case 'findings': return {sha,state:'ready',findings:[],diagnostics:['/home/private/tmp'],reports:{raw:'private'}};
      case 'checks': return {drc:null,erc:{sha,groups:[{message:'C:\\Users\\private\\report'}]}};
      default: assert.fail('Unexpected endpoint ' + path);
    }
  }
  const stats = await exportSite({directory,index,api});
  assert.equal(stats.snapshots,4);
  assert.equal(calls.filter(p=>p==='review').length,4);
  const html = await readFile(join(directory,'index.html'),'utf8');
  assert.match(html, /name="lhre-hosted" content="true"/);
  assert.match(html, /Content-Security-Policy/);
  assert.doesNotMatch(html, /(?:src|href)="\//);
  const folder = join(directory,'data');
  const hashes = await readdir(folder);
  assert.ok(hashes.every(f=>f==='index.json' || /^[a-f0-9]{64}\.(js|json)$/.test(f)));
  for (const file of hashes.filter(f=>f.endsWith('.json'))) {
    assert.doesNotMatch(await readFile(join(folder,file),'utf8'), /private/);
  }

  const requests = [];
  t.mock.method(globalThis,'fetch',async (url,options) => {
    assert.ok(url.href.startsWith(pathToFileURL(folder).href+'/'));
    requests.push({url,options});
    return new Response(await readFile(url));
  });
  const {hostedApi} = await import(pathToFileURL(join(directory,'hosted.js')).href);
  const params = {board:'pdu',rev:revision.id,sha:a};
  const catalog = await hostedApi('index');
  assert.deepEqual(catalog.hosted, hosted);
  assert.deepEqual(Object.keys(catalog.monitor.results),['revb:'+a]);
  assert.deepEqual((await hostedApi('pcb',params)).layout,layout(a));
  assert.deepEqual((await hostedApi('pcb',{...params,rev:'other'})).layout,layout('GND'));
  assert.equal((await hostedApi('schematic',{...params,file:sheet})).symbols[0].ref,'J9');
  assert.equal((await hostedApi('checks',params)).erc.sha,a);
  assert.equal((await hostedApi('findings',params)).state,'ready');
  assert.equal((await hostedApi('review',params)).base,b);
  assert.deepEqual(await hostedApi('review',{...params,base:c}),{sha:a,base:c,...compareConnectors(layout(a),layout(c))});
  await assert.rejects(hostedApi('review',{...params,sha:b,base:a}), /Comparison/);
  await assert.rejects(hostedApi('pcb',{...params,sha:d}), /No published/);
  await assert.rejects(hostedApi('schematic',{...params,file:'../../index.html'}), /Sheet/);
  await assert.rejects(hostedApi('report',params), /read-only/);
  await assert.rejects(hostedApi('sync',{},true), /read-only/);
  await hostedApi('index',{refresh:1});
  assert.equal(requests.at(-1).options.cache,'no-store');
  assert.ok(requests.at(-1).url.searchParams.has('refresh'));
  await assert.rejects(exportSite({directory,index,api}), /empty/);
});
