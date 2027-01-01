// Synthetic watch snapshots only. No live provider, scheduler, or notification endpoint.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {sidePanel} from '../host/card.mjs';
import {serve} from '../host/server.mjs';

const start=Date.now()-60000;
const run={id:'abcd1234',title:'原生蜂群',mode:'native',kind:'observation',start,status:'running',
  agents:{'/root':{name:'codex',role:'主控'},'/root/M1':{name:'codex',role:'原生成员',parent:'/root'}},
  metrics:{members:1,messages:0,sessions:2,peerMessages:0},stages:[],
  events:[{t:start,kind:'start',who:'/root',text:'开始'},{t:start+1000,kind:'start',who:'/root/M1',text:'开始'}]};
const card={run,lead:'codex',commits:0,nodes:[],checks:[],status:run.status,phase:'observe'};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
const side=await sidePanel(()=>card);
const host=await serve({list:[{id:'codex',name:'Codex'}],scrub:String},':memory:');
try{
  const page=await browser.newPage({viewport:{width:340,height:880},colorScheme:'dark',reducedMotion:'no-preference'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(6000);
  await page.goto(side.url);
  await page.waitForSelector('#board');
  assert.equal(await page.isVisible('#watch'),false);
  assert.equal(await page.locator('#watchToggle').count(),0);
  assert.equal(await page.locator('#dotToggle').count(),0);
  run.watch={health:'waiting',enabled:false,active:false};
  side.notify();
  await page.locator('#watchWaiting').waitFor();
  assert.match(await page.innerText('#watchWaiting'),/等待识别/);
  assert.equal(await page.isVisible('#watch'),false);
  await page.selectOption('#language','en');
  await page.locator('#watchWaiting:text("Waiting for chat identification")').waitFor();
  await page.selectOption('#language','zh-CN');
  const snapshot={tint:['#ffbfda','#df508e','#ffdaea','#f27caf','#ffabcf'],enabled:true,active:true,checkedAt:start,delivery:'accepted',incidents:[{code:'W04',member:'M1',at:start,open:false}]};
  for(const [health,name] of Object.entries({normal:'Sway',attention:'Shake',decision:'Ponder',done:'Open',paused:'Rest',offline:'Droop'})){
    run.watch={...snapshot,health,dot:{enabled:true}};
    side.notify();
    await page.waitForSelector('#watch[data-health='+health+']');
    assert.equal(await page.isVisible('#watchWaiting'),false);
    assert.equal(await page.locator('#watch .held-flower').evaluate(el=>getComputedStyle(el).animationName),'flower'+name);
    assert.ok(await page.locator('#watch svg>.'+health).first().isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  const fills=await page.locator('#watch svg[data-watch-bunny]').evaluate(svg=>
    ['.ear path','.ear path+path','.held-flower path','.paws','.bloom','.bloom path'].map(q=>getComputedStyle(svg.querySelector(q)).fill));
  assert.deepEqual(fills,['rgb(255, 191, 218)','rgb(223, 80, 142)','rgb(136, 89, 221)',
    'rgb(255, 218, 234)','rgb(242, 124, 175)','rgb(223, 80, 142)']);
  await page.click('#watch summary');
  const garden=page.locator('#watch .garden');
  assert.equal(await garden.isVisible(),false,'compact panel keeps text space');
  await page.setViewportSize({width:440,height:880});
  await garden.waitFor();
  assert.equal(await page.getAttribute('#watch','data-garden'),'stem');
  const step=async(kind,who,stage)=>{
    run.events.push({kind,who,t:run.events.at(-1).t+100,text:'demo'});
    side.notify();
    await page.waitForSelector('#watch[data-garden='+stage+']');
  };
  await step('done','/root/M1','bud');
  await page.click('#prev');
  assert.equal(await page.getAttribute('#watch','data-garden'),'bud','Watch ignores playback position');
  await page.click('#latest');
  run.status='done';
  await step('done','/root','flower');
  run.status='running';
  await step('resume','/root','sprout');
  await page.selectOption('#language','zh-TW');
  assert.match(await page.innerText('#watchRecords'),/M1 · 成員長時間無活動/);
  await page.selectOption('#language','en');
  await page.click('#prev');
  assert.match(await page.innerText('#watchMeta'),/Latest Watch snapshot.*abcd1234/);
  assert.match(await page.innerText('#watchMeta'),/Notification submitted/);
  assert.match(await page.innerText('#watchMeta'),/Dot summary available/);
  assert.doesNotMatch(await page.innerText('#watch'),/[一-鿿]/);
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator('#watch .held-flower').evaluate(el=>getComputedStyle(el).animationName),'none');
  const calls=[];
  run.watch={health:'waiting',enabled:false,active:false,manual:true};
  const prompt='请只读摘要 · demo-A';
  await page.route(host.url+'status',r=>r.fulfill({json:{...card,sessions:{},id:run.id,watchAvailable:true,running:true,
    watch:run.watch?.dot?{...run.watch,dot:{enabled:true,feed:'demo-A',confirmation:run.watch.dot.confirmation,prompt,expiresAt:start+86400000}}:run.watch}}));
  await page.route(host.url+'panel/state',r=>r.fulfill({json:{runs:[run]}}));
  await page.route(host.url+'watch',r=>{
    const {id,action,alerts}=r.request().postDataJSON();
    calls.push([id,action]);
    if(action==='dot-enable')run.watch.dot={enabled:true};
    else if(action==='dot-confirm')run.watch.dot.confirmation=r.request().postDataJSON().confirmation;
    else if(action==='alerts')run.watch.alerts=alerts;
    else if(action==='dot-disable')delete run.watch.dot;
    else if(action==='start')run.watch={...snapshot,health:'normal'};
    else if(action==='stop'&&run.watch?.health==='waiting')run.watch={enabled:false,active:false,health:'off',manualOff:true};
    else if(action==='stop')delete run.watch;
    else run.watch.muted=action==='mute';
    return r.fulfill({json:{watch:run.watch}});
  });
  await page.goto(host.url);
  await page.waitForSelector('#home[aria-current=true]',{state:'attached'});
  await page.evaluate(()=>view(''));
  await page.click('#watchButton');
  await page.waitForSelector('#watchToggle:text("立即开启")');
  await page.click('#watchKeepOff');
  await page.locator('#watchHeadline b:text("已停止识别")').waitFor();
  assert.equal(await page.isVisible('#watchKeepOff'),false);
  assert.equal(await page.isVisible('#watchDot'),false);
  assert.equal(await page.isVisible('#watchAlerts'),false);
  await page.click('#watchToggle');
  const panel=page.frameLocator('iframe');
  await panel.locator('#watch').waitFor();
  assert.equal(await page.isVisible('#dotShare'),false);
  assert.equal(await page.inputValue('#watchAlerts'),'all');
  await page.selectOption('#watchAlerts','important');
  await page.waitForSelector('#watchImportant');
  assert.equal(run.watch.alerts,'important');
  await page.click('#dotToggle');
  await page.waitForSelector('#dotShare');
  await page.keyboard.press('Escape');
  await page.selectOption('#language','en');
  await page.frameLocator('iframe').locator('#watch summary').click();
  assert.equal(await page.inputValue('#dotPrompt'),prompt);
  assert.match(await page.innerText('#dotExpiry'),/Access expires/);
  assert.match(await page.innerText('#watchImportant'),/heartbeats/);
  assert.match(await page.innerText('#watchDot'),/hivantoji watch dot-install/);
  assert.doesNotMatch(await page.innerText('#watchDot'),/[一-鿿]/);
  await panel.locator('#watchMeta:text("Dot summary available")').waitFor({state:'attached'});
  assert.doesNotMatch(await panel.locator('#watch').innerText(),/demo-A/);
  await page.selectOption('#dotConfirmation','sent');
  await panel.locator('#watchMeta:text("phone delivery unknown")').waitFor({state:'attached'});
  assert.equal(run.watch.dot.confirmation,'sent');
  await page.waitForFunction(()=>document.getElementById('dotConfirmation').value==='sent');
  assert.equal(await page.inputValue('#dotConfirmation'),'sent');
  // Simulate both rejected and allowed clipboard access without touching the system clipboard.
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{},configurable:true}));
  await page.click('#dotCopy');
  await page.waitForSelector('#dotNotice:text("manually")');
  assert.equal(await page.locator('#dotPrompt').evaluate(t=>t.value.slice(t.selectionStart,t.selectionEnd)),prompt);
  await page.evaluate(()=>{navigator.clipboard.writeText=async text=>{window.copied=text;};});
  await page.click('#dotCopy');
  await page.waitForSelector('#dotNotice:text("Copied")');
  assert.equal(await page.evaluate(()=>window.copied),prompt);
  await page.keyboard.press('Escape');
  await page.selectOption('#language','zh-TW');
  await page.frameLocator('iframe').locator('#watch summary').click();
  assert.match(await page.innerText('#dotToggle'),/關閉本機摘要/);
  assert.match(await page.innerText('#watchFilter'),/通知條件/);
  await page.selectOption('#watchAlerts','completion');
  await page.waitForSelector('#watchImportant',{state:'hidden'});
  assert.equal(run.watch.alerts,'completion');
  await page.keyboard.press('Escape');
  await page.selectOption('#language','zh-CN');
  await page.frameLocator('iframe').locator('#watch summary').click();
  await page.selectOption('#watchAlerts','all');
  await page.click('#watchMute');
  assert.equal(run.watch.alerts,'all');
  await page.waitForSelector('#watchMute:text("恢复通知")');
  await page.click('#watchMute');
  await page.click('#dotToggle');
  await page.waitForSelector('#dotShare',{state:'hidden'});
  assert.equal(await page.inputValue('#dotPrompt'),'');
  await page.click('#watchToggle');
  await panel.locator('#watch').waitFor({state:'hidden'});
  assert.deepEqual(calls,['stop','start','alerts','dot-enable','dot-confirm','alerts','alerts','mute','unmute','dot-disable','stop'].map(action=>[run.id,action]));
  assert.deepEqual(errors,[]);
  console.log('Watch UI passed');
}finally{
  await browser.close();
  side.close();
  await host.close();
}
