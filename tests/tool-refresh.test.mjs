import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {join} from 'node:path';
import {mkdtemp,cp,rm,readFile,writeFile} from 'node:fs/promises';
import {syncTools} from '../bridge/src/native.js';

test('catalog diff preserves unchanged registrations and updates changed input schemas',()=>{
  const events=[],installed=new Map();
  const server={registerTool(key){
    events.push(['register',key]);
    return {remove:()=>events.push(['remove',key]),update:o=>events.push(['update',o.paramsSchema])};
  }};
  const entry=n=>({signature:n,options:{inputSchema:n}});
  const sync=rows=>syncTools(server,installed,new Map(rows));
  sync([['x',entry(1)],['y',entry(1)]]);
  sync([['x',entry(1)],['y',entry(2)]]);
  sync([['y',entry(2)]]);
  assert.deepEqual(events,[['register','x'],['register','y'],['update',2],['remove','x']]);
});

test('an idle live MCP upgrades its actual tool list and notifies the same client',{timeout:30000},async t=>{
  const home=await mkdtemp(join(process.cwd(),'.test-mcp-'));
  t.after(()=>rm(home,{recursive:true,force:true,maxRetries:5}));
  for(const path of ['package.json','bridge/package.json','bridge/src','host','tools','native-swarm/assets/panel'])
    await cp(path,join(home,path),{recursive:true});
  const file=join(home,'bridge/src/native.js'),src=await readFile(file,'utf8');
  await writeFile(file,src.replace("tool('workspace',","tool('legacyworkspace',"));
  const child=spawn(process.execPath,[join(home,'host/native.mjs'),'codex','--registered','--allow-dir',process.cwd(),
    '--scope','host/metrics.mjs'],{windowsHide:true,env:{...process.env,SWARM_BRIDGE_HOME:join(home,'bridge')}});
  t.after(()=>child.kill());
  const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
  let n=0,notifications=0;
  async function call(method,params){
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:++n,method,params})+'\n');
    for(;;){
      const msg=JSON.parse((await lines.next()).value);
      if(msg.method==='notifications/tools/list_changed'){notifications++;continue;}
      assert.equal(msg.id,n);
      assert.ok(msg.result&&!msg.result.isError);
      return msg.result;
    }
  }
  const start=await call('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'test',version:'1'}});
  assert.ok(start.capabilities.tools.listChanged);
  child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
  const list=async()=>(await call('tools/list',{})).tools.map(x=>x.name);
  assert.ok((await list()).includes('swarm_legacyworkspace'));
  await writeFile(file,src);
  await call('tools/call',{name:'swarm_context',arguments:{project:process.cwd()}});
  const tools=await list();
  assert.ok(notifications>0);
  assert.ok(tools.includes('swarm_workspace')&&!tools.includes('swarm_legacyworkspace'));
  child.stdin.end();
});
