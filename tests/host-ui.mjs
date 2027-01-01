// Run with npm dev dependencies installed. No model calls.
import {chromium} from 'playwright-core';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {strict as assert} from 'node:assert';
import {serve} from '../host/server.mjs';
import {cardPage,documentCard,sidePanel} from '../host/card.mjs';
import {progress,visual,cardData} from '../host/progress.mjs';
const isolated=process.env.HIVANTOJI_HOME=await mkdtemp(join(tmpdir(),'hivantoji-ui-'));
const errors=[];
const host=await serve({
  list:['deepseek','antigravity','codex','local'].map(id=>({id,name:id})),
  probe:async(id,model)=>({models:['one','two'],model:model||'one',efforts:model==='two'?['high']:['low'],source:id}),
  scrub:String,validate(){},
  async native(rt,{limit,nested},signal,emit){
    assert.equal(nested,true);
    assert.equal(limit,2);
    emit({kind:'spawn',id:'M1',parent:'lead'});
    emit({kind:'spawn',id:'M2',parent:'M1'});
    emit({kind:'message',id:'M2',to:'M1'});
    emit({kind:'broadcast',id:'M2'});
    emit({kind:'done',id:'M2'});
    emit({kind:'done',id:'M1'});
    return {result:'原生验收完成',count:2,missing:0};
  },
  async turn(spec,prompt){
    const body=JSON.parse(prompt.split('\n').find(line=>line.startsWith('{"goal":')));
    if(body.members)return '{"M1":"分析","M2":"验证"}';
    if(body.reports)return '已同步';
    if(body.job==='分析')return '{"report":"结论","messages":[{"to":"M2","text":"请核算"}]}';
    return '{"report":"已验证","messages":[]}';
  }
},':memory:',undefined,undefined,undefined,process.cwd());
let browser,codeHost;
try {
  browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_EXECUTABLE});
  const page=await browser.newPage({viewport:{width:1360,height:930}});
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(host.url);
  await page.click('#trees');
  await page.locator('#treeList li').first().waitFor();
  await page.fill('#treeQuery','a-nonexistent-branch-for-inventory-test');
  await page.getByText('没有匹配的工作树').waitFor();
  await page.fill('#treeQuery','');
  await page.click('#treeRefresh');
  await page.locator('#treeList li').first().waitFor();
  await page.keyboard.press('Escape');
  await page.click('#newTeam');
  await page.click('[data-mode=federated]');
  await page.locator('#advancedTeam > summary').click();
  await page.fill('#goal','对照验证');
  for(const button of await page.locator('#team button').all())await button.click();
  await page.locator('[aria-label="模型"]').first().selectOption('two');
  await page.locator('[aria-label="思考强度"]').first().selectOption('high');
  assert.equal(await page.isChecked('#decisions'),true);
  await page.click('#start');
  await page.click('#guardOpen');
  const approve=page.locator('#requests [data-action="continue"]');
  await approve.waitFor();
  assert.equal(await page.locator('#requests .plan-row').count(),2);
  const approveDialog=d=>d.accept();
  page.on('dialog',approveDialog);
  try{
    await Promise.all([page.waitForResponse(r=>r.url()===host.url+'decision'&&r.ok()),approve.click()]);
  }finally{page.off('dialog',approveDialog);}
  await page.keyboard.press('Escape');
  await page.click('#info');
  await page.getByText('已同步',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  const panel=page.frameLocator('iframe');
  await panel.locator('.edge.peer').first().waitFor();
  await panel.locator('#roster .direct').first().click();
  assert.ok(await panel.locator('#roster [data-agent]').count()>=3);
  await panel.locator('#roster [data-agent]').nth(1).click();
  await panel.locator('.node.selected').waitFor();
  await panel.locator('.edge.peer').first().click();
  await panel.locator('#messagesView').getByText('请核算',{exact:false}).first().waitFor();
  await panel.locator('#messagesView').getByText('已处理',{exact:true}).first().waitFor();
  await panel.locator('[data-tab="flow"]').click();
  await panel.locator('[data-tab="worktrees"]').click();
  await panel.locator('#wtGraph [data-tree="W1"]').waitFor();
  await panel.locator('[data-tab="flow"]').click();
  assert.equal(await panel.locator('.bar').count(),3);
  await panel.locator('[data-tab="resources"]').click();
  await panel.getByText(/部分用量缺失/).waitFor();
  assert.equal(await panel.locator('.member-usage').count(),3);
  assert.equal(await panel.locator('.usage-total b').textContent(),'—');
  await page.selectOption('#history',{index:1});
  await panel.locator('[data-tab=map]').click();
  await panel.locator('.edge.peer').first().waitFor();
  assert.match(await page.locator('#history').inputValue(),/^[a-f0-9-]{36}$/);
  const download=page.waitForEvent('download');
  await page.click('#info');
  await page.click('#export');
  await page.keyboard.press('Escape');
  const report=await download;
  assert.equal(report.suggestedFilename(),'swarm-metrics.json');
  assert.deepEqual(JSON.parse(await readFile(await report.path(),'utf8')),
    {members:2,sessions:0,messages:5,peerMessages:1,pending:0});
  assert.deepEqual(errors,[]);
  console.log('Model change, peer message and timeline verified');
  await page.click('#newTeam');
  await page.selectOption('#runMode','homogeneous');
  const clients=page.locator('[aria-label="客户端"]');
  assert.equal(await clients.nth(1).isDisabled(),true);
  assert.equal(await clients.nth(1).inputValue(),await clients.first().inputValue());
  await clients.first().selectOption('codex');
  assert.equal(await clients.nth(2).inputValue(),'codex');
  await page.selectOption('#runMode','solo');
  assert.equal(await page.locator('#team section:visible').count(),1);
  await page.locator('#team button').first().click();
  await page.click('#start');
  await panel.getByText('本次没有启动其他智能体').waitFor();
  assert.equal(await panel.locator('#roster [data-agent]').count(),1);
  await page.click('#newTeam');
  await page.selectOption('#runMode','native');
  await page.check('#nativeNested');
  await page.click('#start');
  await page.click('#info');
  await page.getByText('原生验收完成',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  const tree=panel.locator('.agent-tree');
  await tree.locator('ul ul [data-member="/root/M2"]').waitFor();
  assert.equal(await tree.locator('[data-member]').count(),3);
  for(const width of [320,480,980]){
    await page.setViewportSize({width,height:900});
    await tree.locator('[data-member="/root/M2"]').waitFor();
    assert.ok(await tree.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  }
  await tree.locator('.edge.peer').first().click();
  await panel.locator('#messagesView').getByText('原生定向消息',{exact:false}).first().waitFor();
  assert.equal(await panel.locator('#matches').textContent(),'2 条');
  await panel.locator('#roster [data-link="/root/M2~/root/M1"]').click();
  assert.equal(await panel.locator('#matches').textContent(),'1 条');
  await panel.locator('#messagesView').getByText('原生定向消息',{exact:false}).first().waitFor();
  await panel.locator('#roster [data-link="/root/M1~/root/M2"]').click();
  assert.equal(await panel.locator('#matches').textContent(),'1 条');
  await panel.locator('#messagesView').getByText('原生委派',{exact:false}).first().waitFor();
  await panel.locator('#roster [data-action="board"]').click();
  assert.equal(await panel.locator('#matches').textContent(),'1 条');
  await panel.locator('#messagesView').getByText('原生公告板发言',{exact:false}).first().waitFor();
  await panel.locator('#routes [data-route="peer"]').click();
  assert.equal(await panel.locator('#matches').textContent(),'2 条');
  await page.setViewportSize({width:320,height:900});
  assert.ok(await panel.locator('body').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await page.setViewportSize({width:1360,height:930});
  assert.deepEqual(errors,[]);
  console.log('Mode switch, solo, nested native graph and member routes verified');
  // Give existing sample batches two conversation identities. A resumed
  // earlier batch is the latest activity, even with a newer sibling present.
  const rows=await (await fetch(host.url+'history')).json();
  const [a,b,c]=rows;
  Object.assign(a,{previousRunId:b.id,inheritedFrom:b.id});
  for(const row of [a,b,c]){
    row.sessionId='codex:'+(row===c?'c':'a').repeat(24);
    row.sessionStats={currentId:row===c?c.id:b.id,batches:row===c?1:2,measured:1,tokens:8321,durationMs:14000};
  }
  await page.route(host.url+'history',route=>route.fulfill({json:rows}));
  await page.click('#sync');
  await page.locator('#sessions .conversation').first().waitFor();
  await page.selectOption('#history',a.id);
  await page.click('#info');
  await page.locator('#historyStats').filter({hasText:'8,321 Token（1/2 批）'}).waitFor();
  await page.locator('#inheritance summary').filter({hasText:'已继承'}).click();
  assert.equal(await page.locator('#inheritance li').count(),2);
  await page.locator('#inheritance [data-batch="'+b.id+'"]').click();
  await page.click('#info');
  await page.locator('#inheritance summary').filter({hasText:'首批'}).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.inputValue('#history'),b.id);
  await page.selectOption('#history',a.id);
  await page.click('#info');
  await page.locator('#inheritance summary').filter({hasText:'已继承'}).waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#history optgroup').count(),1);
  assert.equal(await page.locator('#sessions .conversation').count(),2);
  await page.click('#followSession');
  await page.locator('#followSession').filter({hasText:'固定此批次'}).waitFor();
  assert.equal(await page.inputValue('#history'),b.id);
  await page.locator('#sessions .conversation').filter({hasText:'cccccccc'}).click();
  await page.waitForFunction(()=>document.getElementById('historyScope').textContent.includes('cccccccc'));
  assert.equal(await page.innerText('#followSession'),'固定此批次');
  await page.unroute(host.url+'history');
  await page.click('#current');
  await page.locator('#historySession').waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('Standalone history grouping, scoped follow and selection verified');
  const file='tests/probe.test.mjs';
  const team=['antigravity','codex','deepseek'].map(id=>({id,name:id}));
  codeHost=await serve({
    list:team,scrub:String,probe:async()=>({model:'one'}),validate(){},
    open:()=>({close(){},async ask(prompt){
      const context=JSON.parse(prompt.split('\n').at(-1));
      if(context.index)return JSON.stringify({read:['host/metrics.mjs']});
      assert.ok(context.sources['host/metrics.mjs']);
      return JSON.stringify({jobs:[
        {id:'M1',provider:'codex',task:'write',files:['host/metrics.mjs'],dependsOn:[]},
        {id:'M2',provider:'deepseek',task:'test',files:[file],dependsOn:['M1']}
      ],tests:[file]});
    }})
  },':memory:',{plan:{goal:'check UI',scope:['host/metrics.mjs',file],team,maxMembers:2},
    root:process.cwd(),pauseAfter:'plan'});
  await page.goto(codeHost.url);
  page.once('dialog',dialog=>dialog.accept());
  await page.click('#newTeam');
  await page.click('#develop');
  await page.click('#info');
  await page.locator('#dependencies svg').waitFor();
  await page.locator('#resume').waitFor();
  assert.equal(await page.locator('#status').innerText(),'已暂停');
  assert.equal(await page.locator('#team select').first().inputValue(),'antigravity');
  assert.match(await page.locator('#dependencies').innerText(),/M1 → M2 · deepseek/);
  await panel.locator('[data-tab="worktrees"]').waitFor();
  await page.click('#showTrees');
  await panel.locator('#worktreesView').waitFor();
  assert.equal(await panel.locator('#wtGraph [data-tree]').count(),4);
  await panel.locator('[data-tree="M2"]').click();
  assert.match(await panel.locator('#wtInfo').innerText(),/任务依赖\s*M1/);
  await panel.locator('[data-trace="M2"]').click();
  await panel.locator('#flowView').waitFor();
  assert.deepEqual(errors,[]);
  console.log('Code lead, dependency graph and resume control verified');
  const saved=codeHost.snapshot();
  const {run}=saved;
  run.adaptive=true;
  run.assessments=1;
  run.revisions=[{t:Date.now(),afterCommits:1,added:['M2'],removed:[],changed:[],
    previousEdges:[{id:'M1',dependsOn:[]}],edges:run.graph.map(({id,dependsOn})=>({id,dependsOn}))}];
  Object.assign(run,{status:'running',end:null});
  run.events.push({t:Date.now(),who:'/root/M1',to:'/root/M2',kind:'message',text:'依赖交付 abcdef12'});
  const card=cardData({lead:'antigravity',status:'running',phase:'work',commits:[],
    graph:run.graph,pending:['M1','M2'],checks:[],[visual]:progress(saved)});
  assert.doesNotMatch(JSON.stringify(card),/probe.test.mjs|metrics.mjs|check UI/);
  const quotaRequests=[];
  const side=await sidePanel(()=>card,undefined,(ids,force)=>{
    quotaRequests.push({ids,force});
    return {
      codex:{plan:'Plus',windows:[{group:'Codex',label:'每周',remaining:42,resetsAt:Date.now()+3600000}]},
      antigravity:{windows:[{group:'Gemini Models',label:'5 小时',remaining:75,resetsAt:null}]},
      deepseek:{balances:[{currency:'CNY',normal:70,bonus:1.25,total:71.25}]}
    };
  });
  const view=await browser.newPage({viewport:{width:360,height:840}});
  const rendered=page=>page.waitForResponse(r=>r.url()===side.url+'rendered'&&r.status()===204);
  view.setDefaultTimeout(8000);
  view.on('pageerror',e=>errors.push(e.message));
  try{
    await fetch(side.url+'snapshot');
    assert.equal(side.rendered(),null);
    assert.equal((await fetch(side.url+'rendered',{headers:{'X-Swarm-Frame':'unknown'}})).status,404);
    const initial=rendered(view);
    await view.goto(side.url);
    const receipt=await initial;
    const {at,...visible}=side.rendered();
    assert.ok(at>0);
    assert.deepEqual(visible,{runId:run.id,phase:'work',status:'running',events:run.events.length});
    const token=receipt.request().headers()['x-swarm-frame'];
    assert.ok(token);
    assert.equal((await fetch(side.url+'rendered',{headers:{'X-Swarm-Frame':token}})).status,404);
    await view.locator('.edge.peer').first().click();
    await view.locator('#messages').getByText('依赖交接').first().waitFor();
    await view.locator('[data-tab="flow"]').click();
    await view.locator('#stages .phase-step').first().waitFor();
    await view.click('#prev');
    await view.getByText('历史回放').waitFor();
    card.phase='test';
    const replayUpdate=view.waitForResponse(side.url+'snapshot');
    side.notify();
    await replayUpdate;
    await view.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
    assert.equal(side.rendered().phase,'work');
    const caughtUp=rendered(view);
    await view.click('#latest');
    await caughtUp;
    assert.equal(side.rendered().phase,'test');
    assert.equal(quotaRequests.length,0);
    card.run.resources={total:6000,partial:false,agents:{
      '/root':{provider:'antigravity',model:'Gemini',total:1000,used:50,size:1000},
      '/root/M1':{provider:'codex',model:'<b>test</b>',total:2000,input:1800,cached:1700,output:200,
        reasoning:150,used:800,size:1000,estimated:true},
      '/root/M2':{provider:'deepseek',model:'deepseek-flash',total:3000,used:1100,size:1000}
    }};
    const data=rendered(view);
    side.notify();
    await data;
    await view.click('[data-tab="resources"]');
    await view.getByText(/Harness 登录账户/).waitFor();
    assert.deepEqual(quotaRequests,[{ids:['codex','deepseek','antigravity'],force:false}]);
    assert.equal(await view.locator('.usage-total b').textContent(),'4,300');
    assert.equal(await view.locator('.usage-sub b').textContent(),'6,000');
    assert.match(await view.locator('.usage-sub').innerText(),/缓存读取 1,700/);
    assert.equal(await view.locator('.provider').count(),3);
    assert.match(await view.locator('[data-provider="deepseek"]').innerText(),/71\.25/);
    assert.match(await view.locator('[data-provider="codex"]').innerText(),/42%/);
    assert.match(await view.locator('[data-provider="codex"]').innerText(),/≈ 20%/);
    assert.match(await view.locator('[data-provider="codex"]').innerText(),/其中缓存 1,700/);
    assert.match(await view.locator('[data-provider="codex"]').innerText(),/<b>test<\/b>/);
    assert.match(await view.locator('[data-provider="antigravity"]').innerText(),/Gemini Models/);
    assert.equal(await view.locator('[data-provider="deepseek"] .capacity strong').textContent(),'0%');
    await view.click('[data-provider="codex"] summary');
    const quotaRefresh=view.waitForResponse(r=>r.url().includes('force=1'));
    await view.click('#refresh');
    await quotaRefresh;
    assert.equal(quotaRequests.length,2);
    assert.ok(quotaRequests.at(-1).force);
    assert.ok(await view.locator('[data-provider="codex"] .member-usage').isHidden());
    for(const width of [320,420,481,570,620,900,360]){
      await view.setViewportSize({width,height:840});
      assert.ok(await view.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    }
    const usage=card.run.resources;
    usage.agents['/root/M2@previous']={...usage.agents['/root/M2'],path:'/root/M2',label:'M2 · 交接前'};
    usage.agents['/root/M2']={provider:'codex',model:'replacement',total:3000};
    usage.total=9000;
    side.notify();
    await view.locator('.member-usage').getByText('M2 · 交接前').waitFor();
    assert.equal(await view.locator('.usage-total b').textContent(),'7,300');
    assert.equal(await view.locator('.usage-sub b').textContent(),'9,000');
    assert.match(await view.locator('.usage-sub').innerText(),/缓存读取 1,700/);
    assert.equal(await view.locator('.member-usage').count(),4);
    assert.match(await view.locator('.task-usage').innerText(),/3 名成员/);
    usage.agents['/root/M4']={provider:'deepseek',model:'old',label:'M4 · 历史',total:null};
    usage.partial=true;
    side.notify();
    await view.locator('.member-usage').getByText('M4 · 历史').waitFor();
    await view.locator('.task-usage').getByText(/部分用量缺失/).waitFor();
    delete usage.agents['/root/M4'];
    usage.partial=false;
    delete usage.agents['/root/M2@previous'];
    usage.total=6000;
    side.notify();
    await view.locator('.usage-total b').filter({hasText:'4,300'}).waitFor();
    await view.locator('[data-provider="codex"] summary').getByText(/5,000/).waitFor();
    assert.equal(await view.locator('.provider').count(),2);
    const target=card.run.worktrees.at(-1);
    Object.assign(target,{branch:'swarm/12abcdef3456',head:'ab12cd34',status:'ready'});
    const candidate={kind:'candidate',id:'C1',head:'12345678',status:'testing',branch:'swarm/789abc456def',commits:2};
    card.run.worktrees.splice(-1,0,candidate);
    side.notify();
    await view.locator('[data-tab="worktrees"]').click();
    await view.locator('#wtPlan').getByText('新增 M2').waitFor();
    assert.equal(await view.locator('#wtPlan svg text').count(),2);
    await view.locator('#wtPlan [data-plan="0"]').click();
    assert.equal(await view.locator('#wtPlan svg text').count(),1);
    await view.locator('#wtPlan [data-plan="1"]').click();
    assert.equal(await view.locator('#wtPlan svg text').count(),2);
    await view.locator('#wtGraph [data-tree="C1"]').click();
    await view.locator('#wtInfo').getByText(candidate.branch).waitFor();
    await view.locator('#wtGraph').getByText('测试中').waitFor();
    for(const width of [320,360,420,481,500,720,940]){
      await view.setViewportSize({width,height:840});
      assert.ok(await view.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'worktree overflow at '+width);
    }
    Object.assign(candidate,{status:'approved'});
    Object.assign(target,{status:'merged',head:'12345678'});
    side.notify();
    await view.locator('#wtGraph [data-tree="target"]').getByText('已合并').waitFor();
    assert.equal(await view.locator('[data-tree="C1"]').getAttribute('aria-pressed'),'true');
    await view.setViewportSize({width:360,height:840});
    await view.locator('[data-tab="delivery"]').click();
    assert.equal(await view.getByText('待交付').count(),2);
    for(const node of card.nodes)node.waiting=false;
    Object.assign(card.run,{status:'done',end:Date.now()});
    Object.assign(card,{phase:'done',status:'done',commits:2,checks:[{sha:'12345678',passed:true,approved:true}]});
    const finished=rendered(view);
    side.notify();
    await view.locator('#deliveryView').getByText('审查通过').waitFor();
    await finished;
    assert.equal(side.rendered().status,'done');
    const count=side.rendered().events;
    assert.equal(count,card.run.events.length);
    assert.ok((await view.locator('#now').textContent()).endsWith(count+' / '+count));
    assert.ok(await view.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    // Simulate an embedded client that cannot construct an EventSource.
    await view.addInitScript(()=>{window.EventSource=undefined;});
    await view.reload();
    await view.locator('[data-tab="delivery"]').click();
    await view.locator('#deliveryView').getByText('审查通过').waitFor();
    card.checks[0].sha='abcdef01';
    await view.getByText(/第 1 次 · abcdef01/).waitFor();
    await view.goto('about:blank');
    await view.setContent(documentCard(card));
    await view.getByText('已交付').first().waitFor();
    assert.equal(await view.locator('.vertex').count(),3);
    assert.equal(await view.locator('.trail .entry').count(),run.events.length);
    assert.equal(await view.locator('script').count(),0);
    await view.setContent('<iframe title="card"></iframe>');
    await view.evaluate(({html,card})=>{
      window.addEventListener('message',event=>{
        if(event.data.method==='tools/call'){
          window.pollArgs=event.data.params.arguments;
          event.source.postMessage({jsonrpc:'2.0',id:event.data.id,result:{structuredContent:{card,project:'demo'}}},'*');
          return;
        }
        if(event.data.method!=='ui/initialize')return;
        event.source.postMessage({jsonrpc:'2.0',id:1,result:{}},'*');
        event.source.postMessage({jsonrpc:'2.0',method:'ui/notifications/tool-result',
          params:{structuredContent:{card,project:'demo'}}},'*');
      });
      document.querySelector('iframe').srcdoc=html;
    },{html:cardPage,card});
    await view.frameLocator('iframe').locator('.edge.peer').first().waitFor();
    await view.frameLocator('iframe').locator('#refresh').click();
    await view.waitForFunction(()=>!!window.pollArgs);
    assert.deepEqual(await view.evaluate(()=>window.pollArgs),{project:'demo',includeHistory:true,anchorId:card.run.id});
    await view.frameLocator('iframe').locator('[data-tab="worktrees"]').click();
    await view.frameLocator('iframe').locator('#wtGraph').getByText('已合并').waitFor();
    await view.frameLocator('iframe').locator('[data-tab="resources"]').click();
    await view.frameLocator('iframe').getByText('请在本机侧栏查看账户额度').first().waitFor();
    await view.frameLocator('iframe').locator('[data-tab="delivery"]').click();
    await view.frameLocator('iframe').locator('#deliveryView').getByText('审查通过').waitFor();
    assert.deepEqual(errors,[]);
    console.log('Read-only side panel refresh, Git worktrees, HTML preview and embedded card verified');
  }finally{side.close();}
} finally {await browser?.close();await host.close();await codeHost?.close();await rm(isolated,{recursive:true,force:true,maxRetries:3});}
