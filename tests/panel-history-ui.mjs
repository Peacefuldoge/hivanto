import {strict as assert} from 'node:assert';
import {join} from 'node:path';
import {sidePanel} from '../host/card.mjs';

// Reproduce the old A → B transition and the next batch in a local browser.
// No credentials, transcripts or database mutations are involved.
export async function checkHistory(browser){
  const sample=(id,start,count,status,provider)=>{
    const events=Array.from({length:count},(_,i)=>({who:'/root',kind:'progress',text:'检查',t:start+i,seq:i+1}));
    const member='/root/M3',agent={name:provider,parent:'/root',role:'M3 · 测试'};
    const event=(n,data)=>Object.assign(events[n-1],data);
    event(1,{kind:'start'});
    const rejected={member:'M3',code:'DELIVERY_UNKNOWN'};
    if(id==='A'){
      for(const n of [65,71])if(n<=count)event(n,{who:member,kind:'resume'});
      for(const n of [66,72])if(n<=count)event(n,{kind:'failed',rejection:rejected});
      if(count>=67)event(67,{kind:'resume'});
    }else{
      event(17,{who:member,kind:'start'});
      if(count>=19)event(19,{who:member,kind:'done'});
      if(status==='done')event(count,{kind:'done'});
    }
    const completed=status!=='running';
    const tree={id:'M3',kind:'worker',status:status==='failed'?'failed':completed?'submitted':'working',
      files:1,commits:1,after:[],branch:'swarm/'+id.repeat(12)};
    const run={id,title:'批次 '+id,kind:'code',status,start,end:completed?events.at(-1).t:null,
      agents:{'/root':{name:'codex',role:'主控'},[member]:agent},stages:[],metrics:{pending:0},events,
      worktrees:[tree],rejections:id==='A'?[rejected]:[],pendingJobs:completed&&id!=='A'?[]:['M3']};
    const card={run,lead:'codex',phase:'work',status,checks:[],
      nodes:[{id:'M3',provider,count:1,after:[],waiting:run.pendingJobs.length>0}]};
    if(id==='B'&&count>=23){
      card.checks.push({sha:'aaaa0001',passed:true,approved:false,issues:3});
      run.worktrees.push({kind:'candidate',id:'C1',status:'rejected',head:'aaaa0001',commits:3});
      if(completed)card.checks.push({sha:'bbbb0002',passed:true,approved:true});
    }
    return card;
  };
  const a=n=>sample('A',1000,n,n===67?'running':'failed','deepseek');
  const b=n=>sample('B',2000,n,n===43?'done':'running','codex');
  let data=a(66),offline=false;
  const panel=await sidePanel(()=>{
    if(offline)throw Error('offline');
    const card=structuredClone(data);
    if(process.env.HIVANTOJI_STUDIO_SHOTS&&card.run.id==='A'){
      const now=Date.now()-72000;
      card.run.start=now;
      card.run.events.forEach((e,i)=>e.t=now+i*1000);
    }
    card.space={name:'Atlas Web',kind:'folder'};
    card.sidebar={id:'atlas',groups:[{name:'Atlas',id:'example'}]};
    card.run.agents['/root'].model='gpt-6.3-astra';
    card.run.agents['/root'].effort='low';
    return card;
  });
  const page=await browser.newPage({viewport:{width:320,height:860}});
  page.setDefaultTimeout(5000);
  const has=(key,text)=>page.locator(key).filter({hasText:text}).waitFor();
  const pick=id=>page.selectOption('#runPicker',id);
  const checkMode=async(id,mode,action)=>{
    assert.equal(await page.inputValue('#runPicker'),id);
    assert.equal(await page.innerText('#followStatus'),mode);
    assert.ok(await page.getByRole('button',{name:action,exact:true}).isVisible());
    assert.equal(await page.getAttribute('#follow','aria-pressed'),null);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  const send=(anchor,...others)=>{
    data={...anchor,history:others,currentId:others.at(-1)?.run.id??anchor.run.id};
    panel.notify();
  };
  const anchorCurrent=(anchor,...others)=>{
    data={...anchor,history:others,currentId:anchor.run.id};
    panel.notify();
  };
  try{
    await page.goto(panel.url);
    await has('#projectStatus','项目空闲');
    await has('#sideGroups','Atlas');
    await has('#sideProject','Atlas Web');
    await has('#sideModel','gpt-6.3 astra · low');
    await page.locator('#sideBuddy[data-health=attention] svg').waitFor();
    await has('#roster','deepseek · 失败');
    await checkMode('A','自动跟随','固定此批次');
    send(a(67));
    await has('#projectStatus','运行中');
    await page.locator('#sideBuddy[data-health=normal]').waitFor();
    if(process.env.HIVANTOJI_STUDIO_SHOTS){
      for(const width of [320,440]){
        await page.setViewportSize({width,height:860});
        await page.screenshot({path:join(process.env.HIVANTOJI_STUDIO_SHOTS,'client-'+width+'.png')});
      }
      await page.setViewportSize({width:320,height:860});
    }
    send(a(72));
    await has('#now','72 / 72');
    await page.click('[data-tab=delivery]');
    await has('#deliveryView','具体原因未记录');
    await has('#deliveryView','交付被拒');
    await page.click('#prev');
    send(a(72),b(17));
    await has('#batchStatus','批次 B');
    await has('#historyNote','正在查看历史 A');
    await has('#now','71 / 72');
    await checkMode('A','暂停跟随','固定此批次');
    await page.click('#goCurrent');
    await has('#roster','codex · 运行中');
    await checkMode('B','自动跟随','固定此批次');
    assert.doesNotMatch(await page.innerText('#deliveryView'),/交付被拒/);
    send(a(72),b(23));
    await has('#projectStatus','返工中');
    await has('#deliveryView','退回');
    await has('#deliveryView','测试通过');
    await pick('A');
    await checkMode('A','已固定','跟随最新批次');
    await has('#deliveryView','交付被拒');
    await page.click('[data-tab=worktrees]');
    await has('#wtGraph','deepseek');
    offline=true;
    panel.notify();
    await has('#alert','最后同步');
    offline=false;
    send(a(72),b(43));
    await has('#projectStatus','项目空闲');
    await has('#historyNote','正在查看历史 A');
    await page.click('#goCurrent');
    await has('#wtGraph','codex');
    await page.click('[data-tab=delivery]');
    await has('#deliveryView','审查通过');
    await page.getByRole('button',{name:'固定此批次'}).click();
    await checkMode('B','已固定','跟随最新批次');
    send(a(72),b(43),sample('C',3000,17,'running','antigravity'));
    await has('#batchStatus','批次 C');
    await has('#historyNote','正在查看历史 B');
    await has('#deliveryView','审查通过');
    await checkMode('B','已固定','跟随最新批次');
    assert.notEqual(panel.rendered()?.runId,'C');
    await page.getByRole('button',{name:'跟随最新批次'}).click();
    await has('#roster','antigravity · 运行中');
    await checkMode('C','自动跟随','固定此批次');
    for(let i=0;i<40&&panel.rendered()?.runId!=='C';i++)await new Promise(resolve=>setTimeout(resolve,50));
    assert.equal(panel.rendered()?.runId,'C');
    // The same side panel must update in place through a live handoff.
    const initial=sample('D',4000,17,'running','deepseek');
    send(initial);
    await has('#roster','deepseek · 运行中');
    const handoff=sample('D',4000,21,'running','codex');
    const parent='/root/M3',child='/root/H1';
    handoff.run.agents[child]={name:'codex',parent,role:'H1 · 移交子成员',handoffChild:true};
    const receipt={id:'M3',from:'deepseek',to:'codex',live:true,seq:18,t:4017,units:2,completed:1,
      decisions:[{action:'keep',count:1},{action:'rewrite',child:'H1',count:1}]};
    handoff.run.reassignments=[receipt];
    for(const [i,e] of [
      {kind:'reassign',to:parent},{kind:'resume',who:parent},
      {kind:'message',who:parent,to:child},{kind:'start',who:child}
    ].entries())Object.assign(handoff.run.events[i+17],e);
    send(handoff);
    await has('#roster','H1');
    await has('#deliveryView','保留 1 个文件 → 重写 1 个文件（H1）');
    await has('#deliveryView','1/2 步');
    assert.equal(await page.inputValue('#runPicker'),'D');
    const finish=structuredClone(handoff);
    finish.run.reassignments[0].completed=2;
    finish.run.events.push({seq:22,t:4021,who:child,kind:'done',text:'子成员交付完成'});
    send(finish);
    await has('#deliveryView','2/2 步');
    for(let i=0;i<5;i++)await page.click('#prev');
    await has('#now','17 / 22');
    assert.doesNotMatch(await page.innerText('#roster'),/H1/);
    await has('#roster','deepseek · 运行中');
    console.log('Live handoff, child progress and historical roster verified');
    console.log('Project activity, historical failure, replay, pin, rework, reconnect and current delivery verified');
    const home='codex:'+'a'.repeat(24),away='codex:'+'b'.repeat(24);
    function bind(card,sessionId){
      card.run.sessionId=sessionId;
      card.run.sessionStats={batches:2,measured:1,durationMs:92000,tokens:13579};
      return card;
    }
    const origin=bind(b(43),home);
    const other=bind(sample('Z',9900,17,'running','codex'),away);
    const follow=bind(sample('F',5000,43,'done','codex'),home);
    Object.assign(follow.run,{previousRunId:'B',inheritedFrom:'B'});
    await page.click('#goCurrent');
    send(origin,other,follow);
    await has('#batchStatus','最近批次 F');
    await checkMode('F','自动跟随','固定此批次');
    assert.equal(await page.inputValue('#sessionPicker'),home);
    assert.equal(await page.locator('#sessionPicker option').count(),2);
    assert.equal(await page.locator('#runPicker option').count(),2);
    await has('#sessionStats','1 分 32 秒');
    await has('#sessionStats','13,579 Token（1/2 批）');
    await has('#inheritance summary','已继承 · B');
    await page.click('#inheritance summary');
    await has('#inheritance [data-batch="B"]','首批');
    await has('#inheritance [data-batch="F"]','B → F');
    await page.click('#inheritance [data-batch="B"]');
    await checkMode('B','已固定','跟随最新批次');
    await page.click('#follow');
    await checkMode('F','自动跟随','固定此批次');
    await page.selectOption('#sessionPicker',away);
    assert.equal(await page.locator('#inheritance li').count(),1);
    await checkMode('Z','自动跟随','固定此批次');
    assert.equal(await page.locator('#runPicker option').count(),1);
    const next=bind(sample('G',10000,17,'running','deepseek'),home);
    next.run.previousRunId='F';
    send(origin,other,follow,next);
    await page.click('#refresh');
    await page.locator('#refresh:not(.pending)').waitFor();
    await checkMode('Z','自动跟随','固定此批次');
    assert.notEqual(panel.rendered()?.runId,'G');
    await page.click('#homeSession');
    await has('#batchStatus','批次 G');
    await checkMode('G','自动跟随','固定此批次');
    await has('#inheritance summary','未继承 · 独立批次');
    await has('#inheritance [data-batch="G"]','F → G');
    assert.deepEqual(await page.locator('#inheritance button').evaluateAll(nodes=>nodes.map(n=>n.dataset.batch)),['B','F','G']);
    next.run.inheritanceRequested=true;
    send(origin,other,follow,next);
    await has('#inheritance summary','未继承 · 无可用摘要');
    await pick('F');
    send(origin,other,next);
    await has('#historyNote','正在查看历史 F');
    await checkMode('F','已固定','跟随最新批次');
    await page.click('#follow');
    const pending=sample('P',12000,17,'running','codex');
    anchorCurrent(pending,other,origin);
    await has('#batchStatus','批次 P');
    await has('#inheritance summary','未绑定 · 未继承');
    assert.equal(await page.inputValue('#sessionPicker'),'');
    await page.click('#follow');
    bind(pending,home);
    anchorCurrent(pending,other,origin);
    await page.waitForFunction(id=>document.querySelector('#sessionPicker').value===id,home);
    await checkMode('P','已固定','跟随最新批次');
    console.log('Session follow, scoped history, partial usage, previous summary, late binding and pin verified');
  }finally{
    await page.close();
    panel.close();
  }
}
