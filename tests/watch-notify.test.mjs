import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {setup,channelId,enqueue,delivery,hasPending,drain,cancel,reconcile} from '../host/watch/notify.mjs';

const hook={url:'https://notify.invalid/secret?key=private',token:'private-token'};
const runId='ab12cd34-1122-4343-8080-001122334455',channel=channelId(hook);
const event={id:'one',runId,code:'W03',at:20,member:'M1',channel};
function fixture(t){
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  setup(db);
  return db;
}

test('Watch projects only approved metadata and never stores or relays task strings',async t=>{
  const db=fixture(t);
  const task={...event,id:'secret-task',text:'secret',path:'secret',mode:'native',phase:'test',lead:'codex'};
  assert.equal(enqueue(db,task,10),true);
  assert.equal(enqueue(db,task,10),false);
  assert.equal(delivery(db,runId),'queued');
  assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM outbox').all()),/secret|private|https:/);
  const posts=[];
  await drain(db,{...hook,now:15,fetch:async (...args)=>{posts.push(args);return {status:202};}});
  assert.equal(posts.length,1);
  const [[url,opts]]=posts;
  assert.equal(url,hook.url);
  assert.equal(opts.redirect,'error');
  assert.equal(opts.method,'POST');
  assert.equal(opts.headers.Authorization,'Bearer '+hook.token);
  assert.ok(opts.signal instanceof AbortSignal);
  const id=opts.headers['Idempotency-Key'];
  assert.match(id,/^[a-f0-9]{64}$/);
  assert.deepEqual(JSON.parse(opts.body),{id,run:'ab12cd34',member:'M1',code:'W03',at:20,mode:'native',phase:'test',lead:'codex'});
  assert.equal(delivery(db,runId),'accepted');
  assert.equal(hasPending(db),false);
  assert.equal(enqueue(db,task,40),false);
});

test('Watch rejects unsafe webhook settings and skips unexpected alert fields',async t=>{
  const db=fixture(t);
  for(const override of [{url:'http://notify.invalid'},{url:'https://a:secret@notify.invalid'},
    {url:'secret'},{url:hook.url+'#secret'},{token:'a\r\nsecret'}]){
    assert.throws(()=>channelId({...hook,...override}),e=>!String(e).includes('secret'));
  }
  assert.throws(()=>enqueue(db,{...event,code:'secret'}));
  assert.throws(()=>enqueue(db,{...event,at:'secret'}));
  enqueue(db,{...event,runId:'secret',mode:'secret',phase:'secret',member:'secret',lead:'secret'},1);
  db.prepare("UPDATE outbox SET payload=json_set(payload,'$.secret','secret')").run();
  let sent;
  await drain(db,{...hook,now:1,fetch:async (_,options)=>{sent=options.body;return {status:401};}});
  assert.doesNotMatch(sent,/secret/);
  assert.equal(delivery(db,'secret'),'failed');
});

test('Watch retries after restart with stable event identity and bounded backoff',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'hivantoji-watch-')),path=join(dir,'watch.sqlite');
  let db=new DatabaseSync(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  setup(db);enqueue(db,event,10);
  let calls=0;
  const ids=new Set();
  const fetch=async (_,options)=>{
    ids.add(options.headers['Idempotency-Key']);
    if(++calls===1)throw Error('private');
    return {status:calls===2?429:503};
  };
  let now=10;
  for(const [index,delay] of [30_000,120_000,600_000,1_800_000].entries()){
    await drain(db,{...hook,now,fetch});
    assert.equal(delivery(db,runId),'queued');
    db.close();db=new DatabaseSync(path);setup(db);
    now+=delay;
    await drain(db,{...hook,now:now-1,fetch});
    assert.equal(calls,index+1);
  }
  await drain(db,{...hook,now,fetch});
  assert.equal(delivery(db,runId),'failed');
  assert.equal(hasPending(db),false);
  assert.equal(calls,5);
  assert.equal(ids.size,1);
});

test('Watch prevents concurrent sends, stale acknowledgements and endpoint replay',async t=>{
  const db=fixture(t);
  const gate=Promise.withResolvers();
  let calls=0;
  const fetch=async()=>{calls++;await gate.promise;return {status:204};};
  enqueue(db,event,0);
  const first=drain(db,{...hook,now:0,fetch});
  const second=drain(db,{...hook,now:1,fetch});
  cancel(db,runId);
  gate.resolve();
  await Promise.all([first,second]);
  assert.equal(calls,1);
  assert.equal(delivery(db,runId),undefined);
  for(const change of [{token:'other'},{url:'https://other.invalid/'}]){
    enqueue(db,{...event,id:JSON.stringify(change)},10);
    await drain(db,{...hook,...change,now:11,fetch});
    assert.equal(delivery(db,runId),'failed');
  }
  assert.equal(calls,1);
});

test('Watch drops superseded incidents and preserves active ones',async t=>{
  const db=fixture(t);
  enqueue(db,event,0);
  enqueue(db,{...event,id:'two',at:30},1);
  reconcile(db,runId,[{...event,at:30,open:true},{...event,open:false}]);
  const sent=[];
  await drain(db,{...hook,now:31,fetch:async (_,opts)=>{sent.push(JSON.parse(opts.body).at);return {status:200};}});
  assert.deepEqual(sent,[30]);
});
