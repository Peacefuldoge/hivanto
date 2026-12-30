import test from 'node:test';
import assert from 'node:assert/strict';
import {workspaceDelivery,deliveryHtml} from '../host/delivery.mjs';
import {report} from '../host/report.mjs';
import {progress} from '../host/progress.mjs';
import {bunnySvg,bunnyCss} from '../host/watch/bunny.mjs';
import {sidePage,cardPage} from '../host/card.mjs';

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
