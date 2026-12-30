// Exercise the desktop controls, decode the real QR and pair on loopback only.
import {chromium} from 'playwright-core';
import jsQR from 'jsqr';
import assert from 'node:assert/strict';
import {mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {serve} from '../host/server.mjs';
import {store} from '../host/store.mjs';

const root=realpathSync.native(mkdtempSync(join(tmpdir(),'phone-ui-')));
process.env.HIVANTO_HOME=root;
const file=join(root,'test.sqlite'),db=store(file);
let now=Date.now();
const id=randomUUID(),run={id,mode:'federated',status:'running',sessions:{},start:now,stages:[],sequence:2,
  agents:{'/root':{name:'codex'},'/root/M1':{name:'deepseek'},'/root/M2':{name:'antigravity'}},
  events:[{who:'/root',kind:'start',t:now},{who:'/root/M1',kind:'start',t:now},{who:'/root/M2',kind:'start',t:now},
    {who:'/root/M1',to:'/root/M2',kind:'message',text:'CSV · 12 tests passed',messageId:'1',source:'visible',t:now}]};
const save=()=>db.save({root,run,goal:'example',team:[{id:'codex'}]});
save();
const host=await serve({list:[{id:'codex',name:'Codex'}],scrub:String},file,null,null,null,root,null,{phoneOptions:{
  interfaces:()=>[{name:'Test',address:'127.0.0.1'}],allowed:(_,ip)=>ip==='127.0.0.1',now:()=>now
}});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
try{
  const desk=await browser.newPage(),errors=[];
  desk.setDefaultTimeout(6500);
  desk.on('pageerror',e=>errors.push(e.message));
  await desk.goto(host.url+'?id='+id);
  await desk.locator('#phoneOpen').click();
  await desk.check('#messageBody');
  async function scan(){
    await desk.click('#shareStart');
    await desk.locator('#shareQR').waitFor();
    const {data,width,height}=await desk.locator('#shareQR').evaluate(async img=>{
      await img.decode();
      const canvas=document.createElement('canvas');
      const width=canvas.width=img.naturalWidth,height=canvas.height=img.naturalHeight;
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
      return {width,height,data:Array.from(ctx.getImageData(0,0,width,height).data)};
    });
    return new URL(jsQR(new Uint8ClampedArray(data),width,height).data);
  }
  const address=await scan();
  assert.equal(address.hostname,'127.0.0.1');
  const get=(route,token,method='GET')=>fetch(address.origin+route,{method,headers:{Authorization:'Bearer '+token}});
  const ticket=address.hash.slice(1);
  assert.equal((await get('/snapshot',ticket)).status,403);
  const page=await browser.newPage({viewport:{width:360,height:780},locale:'zh-CN',isMobile:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(7000);page.on('pageerror',e=>errors.push(e.message));
  await page.goto(address.href);
  await page.getByText('CSV · 12 tests passed').waitFor();
  assert.equal(page.url(),address.origin+'/');
  assert.equal((await get('/pair',ticket)).status,403);
  const key=await page.evaluate(()=>sessionStorage.getItem('session'));
  for(const route of ['/review','/history','/start','/admin/status','/snapshot?id=other','/mobile','/panel/state']){
    assert.equal((await get(route,key)).status,403);
    assert.equal((await get(route,key,'POST')).status,403);
  }
  assert.equal((await get('/snapshot',key,'POST')).status,403);
  assert.equal(await page.locator('input,button,a').count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  run.events.push({who:'/root/M1',kind:'done',t:now});save();now+=2500;
  await page.getByText('1 / 3',{exact:false}).waitFor();
  if(process.env.HIVANTO_DOC_SHOTS)await page.screenshot({path:'docs/phone-21-zh.png'});
  await page.emulateMedia({colorScheme:'dark'});
  await page.reload();
  await page.getByText('1 / 3',{exact:false}).waitFor();
  // Stress long unbroken messages and localized timestamps without reusing the pairing ticket.
  for(const locale of ['zh-TW','en-US','zh-CN']){
    const narrow=await browser.newPage({viewport:{width:320,height:650},locale,isMobile:true,colorScheme:locale==='zh-TW'?'dark':'light'});
    await narrow.route(address.origin+'/snapshot',r=>r.fulfill({json:{status:'running',phase:'review',tested:true,approved:null,total:1,
      agents:[{id:'M2',name:'antigravity',status:'running'}],expires:now+900000,
      messages:[{from:'M1',to:'M2',t:now,visible:true,text:'W'.repeat(320)}]}}));
    await narrow.addInitScript(()=>sessionStorage.setItem('session','fixture'));
    await narrow.goto(address.origin);
    await narrow.getByText('W'.repeat(320),{exact:true}).waitFor({timeout:4000});
    for(const [width,height] of [[320,650],[390,844],[844,390]]){
      await narrow.setViewportSize({width,height});
      assert.ok(await narrow.evaluate(()=>[document.documentElement,...document.querySelectorAll('header,article,section,section div,p')].every(e=>e.scrollWidth<=e.clientWidth+1)),locale+' '+width);
    }
    await narrow.close();
  }
  await desk.click('#shareStop');
  await page.locator('main:empty').waitFor({state:'attached'});
  await assert.rejects(get('/snapshot',key));
  const again=await scan();
  const pair=await fetch(again.origin+'/pair',{headers:{Authorization:'Bearer '+again.hash.slice(1)}});
  const {session}=await pair.json();
  now+=16*60*1000;
  assert.equal((await fetch(again.origin+'/snapshot',{headers:{Authorization:'Bearer '+session}})).status,403);
  assert.deepEqual(errors,[]);
  console.log('Phone: QR, pairing, refresh, read-only boundary, disconnect and expiry passed.');
}finally{
  await browser.close();await host.close();db.close();rmSync(root,{recursive:true,force:true,maxRetries:4});
}
