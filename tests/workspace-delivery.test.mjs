import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceDelivery,deliveryHtml} from '../host/delivery.mjs';
import {buildOutcome} from '../host/outcome.mjs';
import {report} from '../host/report.mjs';
import {progress} from '../host/progress.mjs';
import {bunnySvg,bunnyCss} from '../host/watch/bunny.mjs';
import {sidePage,cardPage,sidePanel} from '../host/card.mjs';

test('the same Delivery tab is installed once on both chat surfaces and on workspace panels',()=>{
  for(const html of [sidePage,cardPage,deliveryHtml('<nav></nav><div id="mapView"></div>')]){
    assert.equal(html.match(/data-tab="delivery"/g)?.length,1);
    assert.equal(html.match(/id="deliveryView"/g)?.length,1);
  }
  assert.ok(cardPage.includes(bunnySvg));
  for(const mood of ['normal','done','paused','offline','attention','decision']){
    assert.ok(bunnyCss.includes('.watch-bunny[data-health='+mood+']'));
    assert.ok(bunnySvg.includes('class="'+mood+'"'));
  }
  assert.ok(bunnyCss.includes('prefers-reduced-motion'));
});

test('workspace delivery uses abbreviated commits, dependency edges and safe verdicts, not a second checkpoint',()=>{
  const sha='fc001abc'+'3'.repeat(32);
  const state={kind:'code',lead:'codex',target:'swarm/abcdefabcdef',phase:'review',
    root:'private path',goal:'private goal',commits:[{id:'M1',sha}],pending:{M2:{task:'private'}},
    checks:[{sha,test:{passed:false,log:'private stdout',acceptance:{passed:false},suites:[
      {kind:'node',passed:false,failures:[{id:3,code:'ERR_ASSERTION',location:'T1:23:5',message:'private'}]}]},
      review:{approved:false,issues:[{file:'private',reason:'private evidence'}]}}],
    run:{id:'demo',kind:'code',mode:'federated',status:'running',start:1,
      graph:[{id:'M1',provider:'codex',dependsOn:[],task:'private task',files:['private.js']},
        {id:'M2',provider:'deepseek',dependsOn:['M1'],files:['private.py']}],
      agents:{'/root':{name:'codex'},'/root/M1':{name:'codex'},'/root/M2':{name:'deepseek'}},
      events:[{kind:'start',text:'private prompt',t:1,who:'/root'}]}};
  const delivery=workspaceDelivery(state);
  assert.equal(delivery.run,undefined);
  assert.doesNotMatch(JSON.stringify(delivery),/private|33333333/);
  const html=report({...delivery,run:progress(state)});
  for(const text of ['M1 → M2','待提交任务 1（M2）','已交付','fc001abc','ERR_ASSERTION','T1:23:5','退回 · 1 项','独立验收 ×']){
    assert.ok(html.includes(text),text);
  }
  assert.doesNotMatch(html,/private|33333333/);
});

test('non-code workspace records use the roster and event counters without inferring code checks',()=>{
  const state={phase:'done',run:{agents:{'/root':{name:'codex',role:'主控'}},events:[],status:'done',sessions:{lead:2}}};
  const delivery=workspaceDelivery(state);
  assert.equal(delivery.metrics.sessions,2);
  const html=report({...delivery,run:state.run});
  assert.match(html,/会话成员/);
  assert.doesNotMatch(html,/等待主控分配任务|测试通过|已合并/);
});

test('outcome summary redacts secrets by default, reveals raw on demand, and sits above members card',async t=>{
  const state={
    kind:'discussion',phase:'done',
    goal:'核查 C:\\Users\\secret\\repo 的配置，联系 user@example.com，token=mysecretvalue123',
    jobs:{M1:'审计文档',M2:'核对输出'},
    reports:{M1:'已完成文档核查，确认 https://internal.example.com/doc 一致。第二句细节',M2:'已验证输出无缺失。'},
    run:{id:'batch-outcome-1',mode:'homogeneous',status:'done',start:1,end:2,
      result:'全部检查通过，无阻塞问题。路径 C:\\Users\\secret\\out.json',
      agents:{'/root':{name:'antigravity',role:'主控'},'/root/M1':{name:'antigravity',role:'M1 · doc_auditor'},'/root/M2':{name:'antigravity',role:'M2 · output_verifier'}},
      events:[{t:1,who:'/root',kind:'done',text:'已汇总'}],sessions:{lead:1,M1:1,M2:1}}
  };
  const redacted=buildOutcome(state,{raw:false});
  assert.equal(redacted.redacted,true);
  assert.doesNotMatch(JSON.stringify(redacted),/secret|example\.com|mysecretvalue123/);
  assert.equal(redacted.members.length,2);
  assert.equal(redacted.artifacts.kind,'readonly');
  const raw=buildOutcome(state,{raw:true});
  assert.equal(raw.redacted,false);
  assert.match(raw.goal,/C:\\Users\\secret\\repo/);
  assert.match(raw.result,/out\.json/);

  const delivery=workspaceDelivery(state);
  const html=report({...delivery,run:progress(state),outcome:redacted,canReveal:true});
  const pendingIdx=html.indexOf('消息待回执');
  const outcomeIdx=html.indexOf('本批成果摘要');
  const membersIdx=html.indexOf('会话成员');
  assert.ok(pendingIdx>=0&&outcomeIdx>pendingIdx&&membersIdx>outcomeIdx,'outcome card sits between pending line and members card');
  assert.match(html,/role="switch" aria-checked="true"/);
  const docHtml=report({...delivery,run:progress(state),outcome:redacted,canReveal:true},true);
  assert.doesNotMatch(docHtml,/role="switch"/);

  const side=await sidePanel(()=>({...delivery,run:progress(state)}),undefined,undefined,(id,wantRaw)=>id===state.run.id?buildOutcome(state,{raw:wantRaw}):null);
  t.after(()=>side.close());
  assert.equal((await fetch(side.url+'outcome?id=batch-outcome-1')).status,404);
  const resRedacted=await fetch(side.url+'outcome?id=batch-outcome-1',{headers:{'X-Swarm-View':'1'}});
  assert.equal(resRedacted.status,200);
  const bodyRedacted=await resRedacted.json();
  assert.equal(bodyRedacted.redacted,true);
  assert.doesNotMatch(JSON.stringify(bodyRedacted),/secret/);
  const resRaw=await fetch(side.url+'outcome?id=batch-outcome-1&raw=1',{headers:{'X-Swarm-View':'1'}});
  assert.equal(resRaw.status,200);
  const bodyRaw=await resRaw.json();
  assert.equal(bodyRaw.redacted,false);
  assert.match(bodyRaw.goal,/secret/);
});
