import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {ensureSpace,saveArtifact} from '../host/spaces.mjs';
import {connect as connectWatch} from '../host/watch/service.mjs';
import {
  aggregateWatchStatus,
  buildNarrativePrompt,
  buildProjectBriefing,
  classifyWatchItem,
  generateNarrativeSummary,
  getProjectBriefing,
  getProjectBunny,
  scrubBriefingText,
  watchNoticeCounts,
  withWatchFlowers,
  STATUS_PRIORITY,
} from '../host/project-bunny.mjs';

test('bunny notices honor Watch mute and alert policies without leaking incidents',()=>{
  const flags=watchNoticeCounts([
    {health:'attention',muted:true},
    {health:'attention',alerts:'important',incidents:[{code:'W07'}]},
    {health:'attention',alerts:'completion',incidents:[{code:'W02',open:true,reason:'private'}]},
    {health:'offline',alerts:'completion'},
    {health:'offline',alerts:'important'},
    {health:'decision',alerts:'important'},
    {health:'decision',enabled:false},
    {health:'done',alerts:'completion'},
    {health:'normal'}, {health:'paused'}
  ]);
  assert.deepEqual(flags,{attention:1,decision:1,offline:1,done:1});
});

test('chat flowers match the current execution, omit incidents and do not mutate cached chats',()=>{
  const root=join(process.env.HIVANTOJI_HOME,'flowers');
  mkdirSync(root);
  const db=connectWatch(root);
  try{
    db.prepare('INSERT INTO subscriptions VALUES(?,?,?,?,?,?,?,?,?)').run(
      'batch','private-source','current',null,0,1,Date.now(),Date.now(),
      JSON.stringify({health:'decision',incidents:[{code:'W03',reason:'private'}]}));
    const chats=[{batches:[{id:'batch'}]}];
    const show=executionId=>withWatchFlowers(root,chats,[{id:'batch',executionId}])[0].batches[0];
    assert.deepEqual(show('current').watch,{enabled:true,health:'decision',tint:undefined,bunnyNotice:false});
    assert.equal(show('past').watch,undefined);
    assert.equal(chats[0].batches[0].watch,undefined);
  }finally{db.close();}
});

test('Watch status priority ordering: error/disconnected > needs-decision > running > done > idle',()=>{
  assert.ok(STATUS_PRIORITY.error>STATUS_PRIORITY['needs-decision']);
  assert.ok(STATUS_PRIORITY.disconnected>STATUS_PRIORITY['needs-decision']);
  assert.ok(STATUS_PRIORITY['needs-decision']>STATUS_PRIORITY.running);
  assert.ok(STATUS_PRIORITY.running>STATUS_PRIORITY.done);
  assert.ok(STATUS_PRIORITY.done>STATUS_PRIORITY.idle);

  // Empty -> idle
  const empty=aggregateWatchStatus([]);
  assert.equal(empty.status,'idle');
  assert.equal(empty.mood,'nap');
  assert.equal(empty.badgeCount,0);
  assert.equal(empty.tokenCost,0);

  // done > idle
  const done=aggregateWatchStatus([
    {id:'1',lead:'codex',status:'idle'},
    {id:'2',lead:'antigravity',status:'done',updatedAt:100},
  ]);
  assert.equal(done.status,'done');
  assert.equal(done.mood,'wave');
  assert.equal(done.badgeCount,1);

  // running > done
  const running=aggregateWatchStatus([
    {id:'1',lead:'codex',status:'done'},
    {id:'2',lead:'deepseek',status:'running',watch:{health:'normal',active:true}},
  ]);
  assert.equal(running.status,'running');
  assert.equal(running.mood,'blink');
  assert.equal(running.badgeCount,1);

  // needs-decision > running
  const decision=aggregateWatchStatus([
    {id:'1',lead:'deepseek',status:'running'},
    {id:'2',lead:'codex',status:'paused',guardReason:'需确认合并',watch:{health:'decision',incidents:[{code:'W03',open:true,at:200}]}},
  ]);
  assert.equal(decision.status,'needs-decision');
  assert.equal(decision.mood,'tilt');
  assert.equal(decision.badgeCount,1);

  // disconnected > needs-decision
  const disconnected=aggregateWatchStatus([
    {id:'1',lead:'codex',watch:{health:'decision',incidents:[{code:'W03',open:true}]}},
    {id:'2',lead:'workbuddy',watch:{health:'offline',incidents:[{code:'W11',open:true}]}},
  ]);
  assert.equal(disconnected.status,'disconnected');
  assert.equal(disconnected.mood,'droop');
  assert.equal(disconnected.badgeCount,1);

  // error > needs-decision, and error+disconnected combine in critical badgeCount
  const critical=aggregateWatchStatus([
    {id:'1',lead:'codex',watch:{health:'decision',incidents:[{code:'W03',open:true}]}},
    {id:'2',lead:'antigravity',watch:{health:'offline',incidents:[{code:'W12',open:true}]}},
    {id:'3',lead:'deepseek',status:'failed',watch:{health:'attention',incidents:[{code:'W02',open:true}]}},
    {id:'4',lead:'workbuddy',status:'running'},
  ]);
  assert.equal(critical.status,'error');
  assert.equal(critical.mood,'ears-up');
  assert.equal(critical.badgeCount,2);
  assert.equal(critical.counts.error,1);
  assert.equal(critical.counts.disconnected,1);
  assert.equal(critical.counts.needsDecision,1);
  assert.equal(critical.counts.running,1);
  assert.equal(critical.counts.total,4);
  assert.equal(Object.keys(critical.leads).length,4);
  assert.equal(critical.leads.codex.status,'needs-decision');
  assert.equal(critical.leads.workbuddy.status,'running');
});

test('classifyWatchItem handles Watch rules health codes accurately',()=>{
  assert.equal(classifyWatchItem({health:'offline'}),'disconnected');
  assert.equal(classifyWatchItem({incidents:[{code:'W11',open:true}]}),'disconnected');
  assert.equal(classifyWatchItem({health:'attention'}),'error');
  assert.equal(classifyWatchItem({incidents:[{code:'W07',open:true}]}),'error');
  assert.equal(classifyWatchItem({incidents:[{code:'W07',open:false}],status:'done'}),'done');
  assert.equal(classifyWatchItem({health:'decision'}),'needs-decision');
  assert.equal(classifyWatchItem({needsInput:true,status:'running'}),'needs-decision');
  assert.equal(classifyWatchItem({health:'normal',active:true}),'running');
  assert.equal(classifyWatchItem({health:'done'}),'done');
  assert.equal(classifyWatchItem({health:'paused',active:false}),'idle');
});

test('0-token structured project briefing lists per-lead activity, pending decisions/incidents, deliveries, and scrubs secrets',()=>{
  const briefing=buildProjectBriefing({
    project:{id:'proj-1',name:'Unified Hub',roots:['C:/work/hub'],spaceIds:['sp-1']},
    items:[
      {
        id:'run-1',
        lead:'codex',
        mode:'code',
        title:'Deploy with Bearer supersecrettoken123456',
        status:'paused',
        guardReason:'等待批准发布 api_key=sk-live1234567890abcdef',
        updatedAt:3000,
        watch:{health:'decision',incidents:[{code:'W03',open:true,at:3000}]},
      },
      {
        id:'run-2',
        lead:'antigravity',
        mode:'discussion',
        title:'Phase 3 backend tests',
        status:'done',
        updatedAt:2500,
        watch:{health:'done',incidents:[]},
      },
      {
        id:'run-3',
        lead:'deepseek',
        mode:'code',
        title:'Index worker',
        status:'failed',
        updatedAt:2800,
        watch:{health:'attention',incidents:[{code:'W07',member:'M2',open:true,at:2800}]},
      },
    ],
    spaceOutputs:[
      {spaceId:'sp-1',spaceName:'Design Scratch',file:'outputs/run-2/summary.md',bytes:512},
    ],
  },{now:4000});

  assert.equal(briefing.kind,'structured');
  assert.equal(briefing.tokenCost,0);
  assert.equal(briefing.bunny.status,'error');
  assert.equal(briefing.sections.leadActivity.length,3);
  assert.equal(briefing.sections.pendingDecisionsAndIncidents.length,2);
  assert.equal(briefing.sections.pendingDecisionsAndIncidents[0].kind,'incident');
  assert.equal(briefing.sections.pendingDecisionsAndIncidents[0].code,'W07');
  assert.equal(briefing.sections.pendingDecisionsAndIncidents[0].member,'M2');
  assert.equal(briefing.sections.pendingDecisionsAndIncidents[1].kind,'decision');
  assert.equal(briefing.sections.pendingDecisionsAndIncidents[1].code,'W03');

  assert.equal(briefing.sections.recentDeliveries.batches.length,1);
  assert.equal(briefing.sections.recentDeliveries.batches[0].runId,'run-2');
  assert.equal(briefing.sections.recentDeliveries.spaceOutputs.length,1);

  // Secret scrubbing verified
  assert.ok(!briefing.text.includes('supersecrettoken123456'));
  assert.ok(!briefing.text.includes('sk-live1234567890abcdef'));
  assert.ok(briefing.text.includes('[REDACTED]'));
  assert.equal(scrubBriefingText('token=ghp_1234567890abcdef1234'), 'token=[REDACTED]');
});

test('explicit on-demand narrative summary hook is NEVER auto-triggered and requires explicit confirmation',async()=>{
  const briefing=buildProjectBriefing({
    project:{id:'proj-2',name:'Demo'},
    items:[{id:'r1',lead:'codex',status:'running',updatedAt:1000}],
    spaceOutputs:[],
  });

  let called=0;
  const mockGenerator=async prompt=>{
    called++;
    return `阶段进展：${prompt.facts.projectName} 当前状态为 ${prompt.facts.statusLabel}。`;
  };

  // Without explicit: true / confirmed: true -> must reject and never invoke generator.
  await assert.rejects(generateNarrativeSummary(briefing,{generate:mockGenerator}),/显式触发/);
  await assert.rejects(generateNarrativeSummary(briefing,{explicit:false,generate:mockGenerator}),/显式触发/);
  assert.equal(called,0);

  // Without generator -> must reject.
  await assert.rejects(generateNarrativeSummary(briefing,{explicit:true}),/generate/);

  // Pure prompt builder works with 0 model calls.
  const prompt=buildNarrativePrompt(briefing);
  assert.equal(prompt.facts.projectName,'Demo');
  assert.equal(called,0);

  // Explicit user trigger invokes generator once.
  const result=await generateNarrativeSummary(briefing,{
    explicit:true,
    client:'codex',
    generate:mockGenerator,
    now:5000,
  });
  assert.equal(called,1);
  assert.equal(result.kind,'narrative');
  assert.equal(result.explicit,true);
  assert.equal(result.client,'codex');
  assert.equal(result.generatedAt,5000);
  assert.match(result.text,/Demo/);
});

test('live read-only collection from watch.sqlite, tasks.sqlite, and free space outputs',()=>{
  const root=realpathSync.native(mkdirSync(join(process.env.HIVANTOJI_HOME,'live-proj'),{recursive:true})||join(process.env.HIVANTOJI_HOME,'live-proj'));
  const swarmDir=join(root,'.swarm-local');
  mkdirSync(swarmDir,{recursive:true});

  const runDoneId=randomUUID();
  const runDecisionId=randomUUID();
  const tasksFile=join(swarmDir,'tasks.sqlite');
  const tdb=new DatabaseSync(tasksFile);
  try{
    tdb.exec('CREATE TABLE tasks(id TEXT PRIMARY KEY,data TEXT NOT NULL)');
    const insert=tdb.prepare('INSERT INTO tasks(id,data) VALUES(?,?)');
    insert.run(runDoneId,JSON.stringify({
      root,
      lead:'antigravity',
      goal:'Ship grouping backend',
      run:{id:runDoneId,status:'done',mode:'code',start:1000,end:2000,events:[{t:2000,kind:'done'}]},
    }));
    insert.run(runDecisionId,JSON.stringify({
      root,
      lead:'codex',
      goal:'Approve migration',
      run:{id:runDecisionId,status:'paused',mode:'code',start:2100,events:[{t:2200,kind:'start'}]},
    }));
  }finally{tdb.close();}

  // Seed watch.sqlite with a decision snapshot for runDecisionId
  const wdb=connectWatch(root);
  try{
    wdb.prepare('INSERT INTO subscriptions VALUES(?,?,?,?,?,?,?,?,?)').run(
      runDecisionId,
      tasksFile,
      null,
      null,
      0,
      0,
      Date.now(),
      Date.now()+10000,
      JSON.stringify({
        health:'decision',
        incidents:[{code:'W03',open:true,at:Date.now()}],
        digest:{lead:'codex',mode:'code'},
      }),
    );
  }finally{wdb.close();}

  // Seed a free space output artifact
  const space=ensureSpace(null,'Delivery Space');
  saveArtifact(space,{run:runDoneId,member:'lead',file:'report.md',text:'# Done\n'});

  const target={id:'group-live',name:'Live Group',roots:[root],spaceIds:[space.id]};
  const bunny=getProjectBunny(target);
  assert.equal(bunny.status,'needs-decision');
  assert.equal(bunny.tokenCost,0);
  assert.equal(bunny.counts.needsDecision,1);
  assert.equal(bunny.counts.done,1);

  const briefing=getProjectBriefing(target);
  assert.equal(briefing.kind,'structured');
  assert.equal(briefing.tokenCost,0);
  assert.equal(briefing.sections.pendingDecisionsAndIncidents.length,1);
  assert.equal(briefing.sections.recentDeliveries.batches.length,1);
  assert.equal(briefing.sections.recentDeliveries.spaceOutputs.length,1);
  assert.equal(briefing.sections.recentDeliveries.spaceOutputs[0].file,`outputs/${runDoneId}/report.md`);
});
