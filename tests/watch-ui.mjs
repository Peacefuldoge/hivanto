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
  const snapshot={enabled:true,checkedAt:start,delivery:'accepted',incidents:[{code:'W04',member:'M1',at:start,open:false}]};
  for(const [health,name] of Object.entries({normal:'Breathe',attention:'Hop',decision:'Tilt',done:'Dance',paused:'Sleep',offline:'Sigh'})){
    run.watch={...snapshot,health};
    side.notify();
    await page.waitForSelector('#watch[data-health='+health+']');
    assert.equal(await page.locator('#watch .bunny').evaluate(el=>getComputedStyle(el).animationName),'watch'+name);
    assert.ok(await page.locator('#watch .'+health).first().isVisible());
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await page.click('#watch summary');
  await page.selectOption('#language','zh-TW');
  assert.match(await page.innerText('#watchRecords'),/M1 · 成員長時間無活動/);
  await page.selectOption('#language','en');
  await page.click('#prev');
  assert.match(await page.innerText('#watchMeta'),/Latest Watch snapshot.*abcd1234/);
  assert.match(await page.innerText('#watchMeta'),/Notification submitted/);
  assert.doesNotMatch(await page.innerText('#watch'),/[一-鿿]/);
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.equal(await page.locator('#watch .bunny').evaluate(el=>getComputedStyle(el).animationName),'none');
  const calls=[];
  delete run.watch;
  await page.route(host.url+'status',r=>r.fulfill({json:{...card,id:run.id,watchAvailable:true,watch:run.watch,running:true}}));
  await page.route(host.url+'panel/state',r=>r.fulfill({json:{runs:[run]}}));
  await page.route(host.url+'watch',r=>{
    const {id,action}=r.request().postDataJSON();
    calls.push([id,action]);
    run.watch=action==='stop'?undefined:{...snapshot,health:'normal',muted:action==='mute'};
    return r.fulfill({json:{}});
  });
  await page.goto(host.url);
  await page.click('#watchToggle');
  await page.frameLocator('iframe').locator('#watch').waitFor();
  await page.click('#watchMute');
  await page.waitForSelector('#watchMute:text("恢复通知")');
  await page.click('#watchMute');
  await page.click('#watchToggle');
  await page.frameLocator('iframe').locator('#watch').waitFor({state:'hidden'});
  assert.deepEqual(calls,['start','mute','unmute','stop'].map(action=>[run.id,action]));
  assert.deepEqual(errors,[]);
  console.log('Watch UI passed');
}finally{
  await browser.close();
  side.close();
  await host.close();
}
