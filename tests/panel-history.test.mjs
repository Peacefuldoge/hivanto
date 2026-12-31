import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {binding,router} from '../host/native.mjs';
import {documentCard} from '../host/card.mjs';

test('side panel follows authorized project activity without retargeting status, leaking goals or reviving tasks',async t=>{
  const dir=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji-history-')));
  const config={...binding(['codex','--root',dir]),file:join(dir,'archive.sqlite')};
  const rt={list:[{id:'codex'}],scrub:String,probe(){assert.fail('read-only operation called provider');}};
  const first=await router(config,rt),second=await router(config,rt);
  t.after(async()=>{
    await Promise.all([first.close(),second.close()]);
    rmSync(dir,{force:true,recursive:true,maxRetries:4});
  });
  const a=await first.invoke('start',{mode:'solo',goal:'private goal A'});
  await first.invoke('observe',{id:a.id,status:'failed'});
  const read=async history=>fetch(a.sideUrl+'snapshot',{headers:history?{'X-Hivantoji-History':'1'}:{}});
  const old=await read(true);
  assert.equal((await old.json()).currentId,a.id);
  const b=await second.invoke('start',{mode:'solo',goal:'private goal B'});
  const archive=new DatabaseSync(config.file);
  try{
    // Simulate records sharing the SQLite file but outside this authorization.
    const state=JSON.parse(archive.prepare('SELECT data FROM tasks WHERE id=?').get(b.id).data);
    for(const [id,patch] of [['different-root',{root:dir+'/other'}],['different-lead',{lead:'antigravity'}],
        ['higher-limit',{maxMembers:9}],['different-scope',{kind:'code',plan:{team:[{id:'codex'}],scope:['src'],maxMembers:1}}]]){
      archive.prepare('INSERT INTO tasks VALUES(?,?)').run(id,JSON.stringify({...state,...patch,run:{...state.run,id}}));
    }
    const legacy=await read(false);
    const single=await legacy.json();
    assert.equal(single.run.id,a.id);
    assert.equal(single.history,undefined);
    const response=await read(true);
    const snapshot=await response.json();
    assert.equal(snapshot.run.id,a.id);
    assert.equal(snapshot.currentId,b.id);
    assert.deepEqual(snapshot.history.map(c=>c.run.id),[b.id]);
    assert.doesNotMatch(JSON.stringify(snapshot),/different-|private goal|higher-limit|archive\.sqlite/);
    const ack=async r=>(await fetch(a.sideUrl+'rendered',{headers:{'X-Swarm-Frame':r.headers.get('X-Swarm-Frame')}})).status;
    assert.equal(await ack(response),204);
    assert.equal(await ack(old),404);
    assert.equal(archive.prepare('SELECT id FROM panel_frames').get().id,b.id);
    const result=await first.invoke('status',{includeHistory:true});
    assert.equal(result.id,a.id);
    assert.ok(!JSON.stringify(result).includes(b.id));
    assert.equal(first.cardData(result).currentId,b.id);
    assert.equal(first.cardData(await first.invoke('status',{})).history,undefined);
    assert.equal(first.cardData(await first.invoke('panel',{})).currentId,b.id);
    assert.equal((await second.invoke('status',{})).status,'running');
    await second.invoke('observe',{id:b.id,status:'done'});
    assert.equal((await first.invoke('status',{})).status,'failed');
    assert.equal((await (await read(true)).json()).history.at(-1).status,'done');
  }finally{archive.close();}
});

test('delivery report separates receipts, pending work, member rejections, reassignment and artifact scope',()=>{
  const rejection={member:'M3',attempt:2,code:'DELIVERY_TOO_LONG',file:'F1',actualCount:1,allowedCount:1,length:32001,limit:32000};
  const card={phase:'work',status:'failed',lead:'codex',nodes:[{id:'M3',provider:'codex',count:1,after:[],waiting:true}],
    checks:[{sha:'abcd0123',passed:false,contractPassed:false,suites:[{kind:'node',passed:false,failures:[{id:6,code:'ERR_ACCESS_DENIED',location:'T1:42:3'}]}]}],
    run:{kind:'code',status:'failed',metrics:{pending:0},pendingJobs:['M3'],rejections:[rejection],
      reassignments:[{id:'M3',from:'deepseek',to:'codex',t:10,seq:2}],
      events:[{who:'/root/M3',kind:'failed',t:15,rejection}],
      acceptance:{contract:true,families:3,passed:false,artifacts:'unverified',merged:false}}};
  const report=documentCard(card);
  for(const text of ['消息待回执 0','待提交任务 1（M3）','交付被拒','32001/32000','DELIVERY_TOO_LONG',
    'deepseek → codex','#6 · ERR_ACCESS_DENIED · T1:42:3','独立验收 ×','尚未核验','未合入'])assert.ok(report.includes(text),text);
  card.run.acceptance.artifacts='verified';
  assert.ok(documentCard(card).includes('产物样本通过'));
  card.run.acceptance={contract:false,merged:false};
  delete card.checks[0].contractPassed;
  const ordinary=documentCard(card);
  assert.match(ordinary,/仅运行计划内测试/);
  assert.doesNotMatch(ordinary,/指定样本|产物样本|独立验收|任务契约/);
});
