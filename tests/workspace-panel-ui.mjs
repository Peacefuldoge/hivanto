// Exercise the real project panel and HTTP data projection against two stored
// conversations. No provider calls, scheduler, browser handoff or user data.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {serve} from '../host/server.mjs';

const root=realpathSync.native(mkdtempSync(join(tmpdir(),'hivantoji-delivery-')));
const a=randomUUID(),b=randomUUID();
const errors=[];
let browser,host;
try{
  const db=new DatabaseSync(join(root,'chat-'+'b'.repeat(24)+'.sqlite'));
  try{
    db.exec('CREATE TABLE tasks(id TEXT PRIMARY KEY,data TEXT)');
    for(const id of [a,b]){
      const first=id===a,sha=(first?'abc01234':'def56789')+'1'.repeat(32);
      const run={id,kind:'code',mode:'federated',start:1,status:'done',end:8,title:'代码交付',
        sessionId:'codex:'+(first?'a':'b').repeat(24),
        agents:{'/root':{name:'codex'},'/root/M1':{name:'deepseek',parent:'/root'}},
        graph:[{id:'M1',provider:'deepseek',files:['C:/private.js'],dependsOn:[],task:'CSV check token=private-task'}],
        events:[
          {kind:'start',who:'/root',seq:1,t:1},{kind:'start',who:'/root/M1',seq:2,t:2},
          {kind:'message',who:'/root/M1',to:'/root',seq:3,t:3,text:'交付 '+sha},
          {kind:'done',who:'/root/M1',seq:4,t:4},{kind:'done',who:'/root',seq:5,t:8}
        ]};
      if(!first){
        for(const i of [2,3]){
          const id='M'+i,who='/root/'+id;
          run.agents[who]={name:'codex',parent:'/root'};
          run.graph.push({id,provider:'codex',files:['C:/private.py'],dependsOn:['M1']});
          run.events.splice(-1,0,{kind:'message',who,to:'/root/M1',seq:3+i,t:3+i,text:'private'});
        }
        run.events.at(-1).seq=7;
      }
      const entry={root,kind:'code',lead:'codex',phase:'done',run,goal:'Export CSV password=private-goal',target:'swarm/abcdef123456',
        commits:[{id:'M1',sha}],checks:[{sha,test:{passed:true,log:'private log'},review:{approved:true,issues:[]}}],
        git:{target:{head:sha}}};
      db.prepare('INSERT INTO tasks VALUES(?,?)').run(id,JSON.stringify(entry));
    }
  }finally{db.close();}
  host=await serve({list:[],scrub:String},join(root,'tasks.sqlite'),undefined,undefined,undefined,root,root);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
  const page=await browser.newPage({viewport:{width:1100,height:920}});
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(host.url,route=>route.fulfill({contentType:'text/html',
    body:'<body style="margin:0"><iframe style="width:100%;height:100%;border:0"></iframe></body>'}));
  await page.goto(host.url);
  const panel=page.frameLocator('iframe');
  const load=async(id,tab)=>{
    const src='panel/?id='+id+(tab?'&tab='+tab:'');
    await page.locator('iframe').evaluate((el,url)=>new Promise(resolve=>{
      el.onload=()=>resolve(true);
      el.src=url;
    }),src);
    await panel.locator('#board').waitFor();
  };
  await load(a,'delivery');
  await panel.locator('#deliveryView').getByText('审查通过').waitFor();
  assert.equal(await panel.locator('.runbar').isVisible(),false);
  assert.equal(await panel.locator('.timebar').isVisible(),false);
  assert.equal(await panel.locator('#tabs button').count(),6);
  assert.match(await panel.locator('#deliveryView').innerText(),/abc01234/);
  // The summary is fetched separately. Check the panel's allow-listed projection
  // and wait for the summary itself before testing its default redaction.
  const state=await fetch(host.url+'panel/state?id='+a,{headers:{'X-Swarm-View':'1'}});
  assert.equal(state.status,200);
  const {runs}=await state.json();
  assert.equal(runs[0].id,a);
  assert.doesNotMatch(JSON.stringify(runs[0].delivery),/private|11111111|Export CSV|CSV check/);
  const redacted=panel.locator('[data-action="toggle-redact"][aria-checked="true"]');
  await redacted.waitFor();
  const summary=panel.locator('.outcome-sheet');
  assert.match(await summary.innerText(),/Export CSV/);
  assert.match(await summary.innerText(),/CSV check/);
  assert.doesNotMatch(await panel.locator('#board').innerText(),/private|11111111/);
  await redacted.click();
  const raw=panel.locator('[data-action="toggle-redact"][aria-checked="false"]');
  await raw.waitFor();
  const revealed=await summary.innerText();
  for(const value of ['private-goal','private-task','C:/private.js'])assert.ok(revealed.includes(value),value);
  assert.doesNotMatch(await panel.locator('#board').innerText(),/private log|11111111/);
  await raw.click();
  await redacted.waitFor();
  assert.doesNotMatch(await panel.locator('#board').innerText(),/private|11111111/);
  await panel.locator('[data-tab=map]').click();
  await panel.locator('[data-member="/root/M1"]').click();
  await panel.locator('#prev').click();
  await panel.locator('[data-tab=messages]').click();
  await panel.locator('#search').fill('abc01234');
  await panel.locator('#whoFilter').selectOption('/root/M1');
  await load(b);
  assert.equal(await panel.locator('#mapView').isVisible(),true);
  assert.equal(await panel.locator('#latest').isDisabled(),true);
  assert.equal(await panel.locator('#graph .edge.peer').count(),2);
  const y=await panel.locator('#graph [data-member^="/root/M"]').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().top));
  assert.equal(y.length,3);
  assert.equal(new Set(y).size,1);
  await panel.locator('[data-tab=delivery]').click();
  assert.match(await panel.locator('#deliveryView').innerText(),/def56789/);
  assert.doesNotMatch(await panel.locator('#deliveryView').innerText(),/abc01234/);
  await load(a);
  assert.equal(await panel.locator('#messagesView').isVisible(),true);
  assert.equal(await panel.locator('#search').inputValue(),'abc01234');
  assert.equal(await panel.locator('#whoFilter').inputValue(),'/root/M1');
  assert.equal(await panel.locator('#scrubber').inputValue(),'3');
  await panel.locator('#latest').click();
  assert.equal(await panel.locator('#scrubber').inputValue(),'4');
  await panel.locator('[data-tab=map]').click();
  await panel.locator('.node.selected[data-member="/root/M1"]').waitFor();
  await load(b);
  await panel.locator('#deliveryView').getByText('审查通过').waitFor();
  await load(a,'delivery');
  await panel.locator('#deliveryView').getByText('审查通过').waitFor();
  assert.match(await panel.locator('#deliveryView').innerText(),/abc01234/);
  await load(b);
  await page.setViewportSize({width:320,height:800});
  for(const lang of ['zh-CN','zh-TW','en']){
    await panel.locator('html').evaluate((el,id)=>el.ownerDocument.defaultView.hivantojiLanguage.apply(id),lang);
    for(const tab of ['map','messages','flow','worktrees','resources','delivery']){
      await panel.locator('[data-tab='+tab+']').click();
      assert.ok(await panel.locator('html').evaluate(el=>el.scrollWidth<=el.clientWidth),lang+' '+tab+' overflows');
    }
  }
  await page.addInitScript(()=>Object.defineProperty(window,'sessionStorage',{get(){throw Error('Disabled');}}));
  await load(a,'delivery');
  await panel.locator('#deliveryView').getByText('审查通过').waitFor();
  assert.deepEqual(errors,[]);
  console.log('Workspace delivery, conversation switching, replay, filters and narrow viewports verified');
}finally{
  await browser?.close();
  await host?.close();
  rmSync(root,{recursive:true,force:true,maxRetries:3});
}
