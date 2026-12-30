// Explicit opt-in only: one small text batch using existing client logins.
import assert from 'node:assert/strict';
import {providers} from '../host/providers.mjs';
import {serve} from '../host/server.mjs';

if(process.argv[2]!=='--live')throw Error('实际调用会消耗额度，请显式使用 --live');
const rt=await providers();
const ids=['deepseek','antigravity','codex'];
const team=await Promise.all(ids.map(async(id,i)=>{
  const {model,efforts}=await rt.probe(id);
  console.log(id,model);
  return {id,model,role:['主控','加法','乘法'][i],effort:efforts.includes('low')?'low':''};
}));
const seen=new Map(),open=rt.open;
rt.open=(spec,connected,files,update)=>open(spec,connected,files,snapshot=>{
  const {sessionId,...numbers}=snapshot;
  console.log(spec.id,numbers);
  seen.set(spec.id,numbers);
  update(snapshot);
  update(snapshot); // Exercise duplicate delivery against real snapshots.
});
const host=await serve(rt);
try{
  const r=await fetch(host.url+'start',{method:'POST',
    headers:{Origin:new URL(host.url).origin,'Content-Type':'application/json'},
    body:JSON.stringify({goal:'文字验收。M1 计算 7+8，M2 计算 7×8，分别报告数字即可。无需互发消息，messages 必须为空数组。主控汇总两项结果。',team})});
  const {id,error}=await r.json();
  assert.ok(id,error);
  const read=async route=>{
    const res=await fetch(host.url+'panel/'+route+'?id='+id,{headers:{'X-Swarm-View':'1'}});
    assert.ok(res.ok);
    return res.json();
  };
  const [quotas]=await Promise.all([read('quota'),host.finished]);
  for(const key of ids)console.log(key,'额度窗口或钱包数',quotas[key]?.windows?.length??quotas[key]?.balances?.length);
  const {runs:[run]}=await read('state');
  const resources=run.resources;
  console.log(run.status,resources);
  assert.equal(run.status,'done',host.snapshot().run.result.slice(0,150));
  assert.equal(resources.partial,false);
  assert.equal(Object.keys(resources.agents).length,3);
  for(const [i,key] of ids.entries()){
    const agent=resources.agents[i?'/root/M'+i:'/root'];
    assert.equal(agent.provider,key);
    assert.ok(agent.total>0&&agent.used>0&&agent.size>=agent.used,key);
    assert.equal(agent.total,seen.get(key).total);
    assert.ok(quotas[key]?.updatedAt&&!quotas[key]?.error,key);
  }
  assert.equal(resources.total,[...seen.values()].reduce((n,a)=>n+a.total,0));
  assert.deepEqual((await read('state')).runs[0].resources,resources);
  // A slow run may have outlived the quota cache. A new query must never
  // change the recorded usage even when the account figures have moved.
  await read('quota');
  assert.equal((await read('state')).runs[0].resources.total,resources.total);
}finally{await host.close();}
