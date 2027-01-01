import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {sessionKey,sessionFields} from '../host/sessions.mjs';
import {discoverSession} from '../host/session-discovery.mjs';
import {scanHistory} from '../host/history-scan.mjs';
import {readChatStream} from '../host/chat-stream.mjs';

const temp=()=>mkdtempSync(join(process.env.HIVANTOJI_HOME,'client-'));
function fixture(lead){
  const root=temp(),home=temp(),id=randomUUID(),mode='native',start=Date.now()-50;
  const data=JSON.stringify({project:root,lead,mode,id});
  const native=lead==='kimi'?'session_'+randomUUID():'ses_'+randomUUID().replaceAll('-','');
  if(lead==='kimi'){
    const dir=join(home,'sessions','project',native);
    mkdirSync(join(dir,'agents','main'),{recursive:true});
    writeFileSync(join(dir,'state.json'),JSON.stringify({title:'Fixture'}));
    writeFileSync(join(home,'session_index.jsonl'),JSON.stringify({sessionId:native,workDir:root,sessionDir:dir})+'\n');
    const loop=event=>({type:'context.append_loop_event',event});
    const wire=[
      {type:'context.append_message',message:{role:'user',content:[{type:'text',text:'question'}],origin:{kind:'user'}}},
      loop({type:'content.part',part:{type:'thinking',text:'PRIVATE'}}),
      loop({type:'tool.call',name:'mcp__hivantoji__swarm_start',toolCallId:'c'}),
      loop({type:'tool.result',toolCallId:'c',result:{output:data,isError:false}}),
      {type:'subagent.spawned',subagentId:'worker',parentAgentId:'main'},
      {type:'subagent.completed',subagentId:'worker',usage:{inputOther:104,inputCacheRead:20,inputCacheCreation:0,output:11}},
      loop({type:'content.part',part:{type:'text',text:'answer'}}),
      {type:'turn.ended',reason:'completed'},
      {type:'subagent.spawned',subagentId:'other'}
    ];
    writeFileSync(join(dir,'agents','main','wire.jsonl'),wire.map((row,i)=>JSON.stringify({...row,agentId:'main',time:start+i})).join('\n')+'\n');
  }else{
    const db=new DatabaseSync(join(home,'opencode.db'));
    db.exec('CREATE TABLE session_v2(id TEXT PRIMARY KEY,parent_id TEXT,directory TEXT,title TEXT,time_created INTEGER,time_updated INTEGER,time_idle INTEGER,time_busy INTEGER,idle_outcome TEXT,tokens_input INTEGER,tokens_output INTEGER,tokens_cache_read INTEGER,tokens_cache_write INTEGER,tokens_reasoning INTEGER,fork_session_id TEXT);'+
      'CREATE TABLE session_message(id TEXT,session_id TEXT,type TEXT,seq INTEGER,time_created INTEGER,data TEXT);'+
      'CREATE TABLE session_part(session_id TEXT,message_id TEXT,ordinal INTEGER,type TEXT,time_created INTEGER,time_updated INTEGER,data TEXT)');
    const add=db.prepare("INSERT INTO session_v2 VALUES(?,?,?,'Fixture',?,?,?,?,'succeeded',104,11,20,0,0,NULL)");
    add.run(native,null,root,start,start+8,start+8,start);
    add.run('child',native,root,start+4,start+6,start+6,start+4);
    add.run('old',native,root,start-2000,start-1000,start-1000,start-2000);
    const message=db.prepare('INSERT INTO session_message VALUES(?,?,?,?,?,?)');
    message.run('u',native,'user',1,start,JSON.stringify({text:'question'}));
    message.run('a',native,'assistant',2,start+1,'{}');
    const part=db.prepare('INSERT INTO session_part VALUES(?,?,?,?,?,?,?)');
    part.run(native,'a',1,'reasoning',start+2,start+2,JSON.stringify({text:'PRIVATE'}));
    part.run(native,'a',2,'tool',start+3,start+3,JSON.stringify({name:'execute',state:{status:'completed',
      metadata:{toolCalls:[{tool:'hivantoji.swarm_start',status:'completed'}]},content:[{type:'text',text:data}]}}));
    part.run(native,'a',3,'text',start+7,start+7,JSON.stringify({text:'answer'}));
    db.close();
  }
  return {root,home,id,lead,mode,start,native};
}

for(const lead of ['kimi','opencode']){
  test(lead+' ignores forged text and failed tools, and requires a separate valid context receipt',async()=>{
    const opts=fixture(lead),{root,home,native,id}=opts;
    const data=JSON.stringify({lead,project:root,contextKey:id});
    const context={...opts,tool:'swarm_context'};
    if(lead==='kimi'){
      const path=join(home,'sessions','project',native,'agents','main','wire.jsonl');
      const wire=readFileSync(path,'utf8').trim().split('\n').map(JSON.parse);
      wire[2].event.name='mcp__unrelated__swarm_start';
      wire[0].message.content[0].text=wire[3].event.result.output;
      const save=()=>writeFileSync(path,wire.map(r=>JSON.stringify(r)).join('\n')+'\n');
      save();
      assert.equal(await discoverSession(opts),undefined);
      wire[2].event.name='mcp__hivantoji__swarm_context';
      wire[3].event.result={output:data,isError:true};
      save();
      assert.equal(await discoverSession(context),undefined);
      wire[3].event.result.isError=false;
      save();
    }else{
      const db=new DatabaseSync(join(home,'opencode.db'));
      const part=JSON.parse(db.prepare("SELECT data FROM session_part WHERE type='tool'").get().data);
      const save=()=>db.prepare("UPDATE session_part SET data=? WHERE type='tool'").run(JSON.stringify(part));
      part.state.input={code:'return await tools.hivantoji.swarm_start({})'};
      part.state.metadata.toolCalls=[];
      save();
      assert.equal(await discoverSession(opts),undefined);
      part.state.content[0].text=data;
      part.state.metadata.toolCalls=[{tool:'hivantoji.swarm_context',status:'failed'}];
      save();
      assert.equal(await discoverSession(context),undefined);
      part.state.metadata.toolCalls[0].status='completed';
      save();
      db.close();
    }
    assert.equal(await discoverSession(context),native);
    assert.equal(await discoverSession(opts),undefined);
  });

  test(lead+' links genuine receipts, reads only matching public text and observes one turn',async()=>{
    const opts=fixture(lead),{native,home,root,id,mode}=opts;
    const homes={[lead]:home},chatId=sessionKey(lead,native);
    assert.equal(await discoverSession(opts),native);
    assert.equal(await discoverSession({...opts,tool:'swarm_context'}),undefined);
    assert.equal(await discoverSession({...opts,root:temp()}),undefined);
    assert.equal(sessionFields({sessionId:chatId}).sessionId,chatId);
    const rows=[{lead,id,mode}],index=await scanHistory({homes,root,rows,titles:true});
    assert.equal(index.links[id],chatId);
    assert.equal(index.names[chatId],'Fixture');
    const stream=await readChatStream({homes,root,chatId,batches:[{lead,id,mode,sessionId:chatId}]});
    assert.equal(stream.source,'native-log');
    assert.deepEqual(stream.items.filter(x=>x.kind==='message').map(x=>[x.role,x.text]),[['user','question'],['assistant','answer']]);
    assert.equal(stream.items.find(x=>x.kind==='batch_card').time,opts.start+3);
    assert.equal((await readChatStream({homes,root:temp(),chatId})).messagesCount,0);
    const {createWatcher}=await import('../host/watch-'+lead+'.mjs');
    const events=[],watch=createWatcher({...opts,emit:event=>events.push(event),expectedSession:chatId});
    assert.equal((await watch.poll()).done,true);
    await watch.poll();
    assert.deepEqual(events.filter(e=>e.kind!=='usage'),[{kind:'spawn',id:'M1',parent:'lead'},{kind:'done',id:'M1'}]);
    assert.equal(events.filter(e=>e.kind==='usage'&&e.id==='M1'&&e.usage.total===135).length,1);
    assert.equal(JSON.stringify(events).includes('PRIVATE'),false);
    watch.close();
    assert.equal((await watch.poll()).bound,false);
    assert.equal((await createWatcher({...opts,expectedSession:sessionKey(lead,'other')}).poll()).bound,false);
  });
}

test('OpenCode ACP follows only descendants of the trusted live session',async()=>{
  const {createWatcher}=await import('../host/watch-opencode.mjs');
  const {home,root,native,start}=fixture('opencode'),events=[];
  const watcher=createWatcher({home,root,start,sessionId:native,emit:e=>events.push(e)});
  assert.equal(watcher.poll().done,true);
  assert.deepEqual(events.map(e=>[e.kind,e.id]),[['spawn','M1'],['usage','M1'],['done','M1']]);
  watcher.close();
});

test('Kimi never exposes first-prompt placeholder titles or inherited pre-fork receipts',async()=>{
  const opts=fixture('kimi'),{home,native,root,lead,id,mode}=opts;
  const state=join(home,'sessions','project',native,'state.json');
  const title={title:'PRIVATE',titleKind:'replaceable',id:native,cwd:root};
  writeFileSync(state,JSON.stringify(title));
  const result=await scanHistory({root,homes:{kimi:home},rows:[{lead,id,mode}],titles:true});
  assert.equal(result.links[id],sessionKey(lead,native));
  assert.ok(!JSON.stringify(result).includes('PRIVATE'));
  writeFileSync(state,JSON.stringify({...title,forkedFrom:'source',createdAt:Date.now()}));
  assert.equal(await discoverSession(opts),undefined);
});

test('OpenCode keeps pending children open and cannot credit a stale idle record or the next turn',async()=>{
  const {createWatcher}=await import('../host/watch-opencode.mjs');
  const opts=fixture('opencode'),{home,native,start}=opts,events=[];
  const db=new DatabaseSync(join(home,'opencode.db'));
  db.prepare("UPDATE session_v2 SET time_idle=? WHERE id='child'").run(start);
  db.prepare("INSERT INTO session_message VALUES('final',?,'assistant',3,?,?)")
    .run(native,start+5,JSON.stringify({time:{completed:start+7},finish:'stop'}));
  db.prepare("INSERT INTO session_message VALUES('next',?,'user',4,?,'{}')").run(native,start+10);
  db.prepare("UPDATE session_v2 SET time_created=? WHERE id='old'").run(start+15);
  const watcher=createWatcher({...opts,emit:e=>events.push(e)});
  try{
    assert.equal(watcher.poll().done,false);
    assert.equal(events.filter(e=>e.kind==='spawn').length,1);
    assert.equal(events.filter(e=>e.kind==='done').length,0);
    db.prepare("UPDATE session_v2 SET time_idle=?,idle_outcome='failed' WHERE id='child'").run(start+6);
    assert.equal(watcher.poll().failed,true);
    assert.equal(events.filter(e=>e.kind==='failed').length,1);
  }finally{watcher.close();db.close();}
});
