// Exercise the desktop controls, decode the real QR and pair on loopback only.
import {chromium} from 'playwright-core';
import jsQR from 'jsqr';
import assert from 'node:assert/strict';
import {mkdtempSync,realpathSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {serve} from '../host/server.mjs';
import {startTeam} from '../host/team.mjs';
import {execFileSync} from 'node:child_process';
import {readFileSync,existsSync} from 'node:fs';
import {setDefaultCACertificates} from 'node:tls';
import {store} from '../host/store.mjs';

const root=realpathSync.native(mkdtempSync(join(tmpdir(),'phone-ui-')));
process.env.HIVANTOJI_HOME=root;
const gitSSL='C:/Program Files/Git/usr/bin/openssl.exe';
const tls={cert:join(root,'phone.pem'),key:join(root,'key.pem')};
execFileSync(existsSync(gitSSL)?gitSSL:'openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1','-keyout',tls.key,'-out',tls.cert],{stdio:'pipe'});
setDefaultCACertificates([readFileSync(tls.cert,'utf8')]);
const file=join(root,'test.sqlite'),db=store(file);
let now=Date.now();
const id=randomUUID(),run={id,mode:'federated',status:'running',sessions:{},start:now,stages:[],sequence:2,
  agents:{'/root':{name:'codex'},'/root/M1':{name:'deepseek'},'/root/M2':{name:'antigravity'}},
  events:[{who:'/root',kind:'start',t:now},{who:'/root/M1',kind:'start',t:now},{who:'/root/M2',kind:'start',t:now},
    {who:'/root/M1',to:'/root/M2',kind:'message',text:'CSV · 12 tests passed',messageId:'1',source:'visible',t:now}]};
const save=()=>db.save({root,run,goal:'example',team:[{id:'codex'}]});
save();
const host=await serve({list:[{id:'codex',name:'Codex'}],scrub:String},file,null,null,null,root,null,{phoneOptions:{
  tls,interfaces:()=>[{name:'Test',address:'127.0.0.1'}],allowed:(_,ip)=>ip==='127.0.0.1',now:()=>now
}});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
try{
  const desk=await browser.newPage(),errors=[];
  desk.setDefaultTimeout(6500);
  desk.on('pageerror',e=>errors.push(e.message));
  await desk.goto(host.url+'?id='+id);
  await desk.locator('#phoneOpen').click();
  await desk.locator('#ttl').waitFor();
  assert.deepEqual(await desk.locator('#ttl option').evaluateAll(options=>options.map(o=>o.value)),['15','30','60','120','unlimited']);
  assert.equal(await desk.inputValue('#ttl'),'15');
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
  const second=await browser.newPage();
  second.setDefaultTimeout(6500);
  await second.goto(host.url+'?id='+id);
  await second.click('#phoneOpen');
  await second.locator('#shareStart').waitFor();
  const address=await scan();
  await second.locator('#shareStop').waitFor();
  assert.equal(address.protocol,'https:');
  assert.equal(address.hostname,'127.0.0.1');
  const get=(route,token,method='GET')=>fetch(address.origin+route,{method,headers:{Authorization:'Bearer '+token}});
  const ticket=address.hash.slice(1);
  assert.equal((await get('/snapshot',ticket)).status,403);
  const page=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:360,height:780},locale:'zh-CN',isMobile:true,reducedMotion:'reduce'});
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
  if(process.env.HIVANTOJI_DOC_SHOTS)await page.screenshot({path:'docs/phone-25-zh.png'});
  await page.emulateMedia({colorScheme:'dark'});
  await page.reload();
  await page.getByText('1 / 3',{exact:false}).waitFor();
  // Stress long unbroken messages and localized timestamps without reusing the pairing ticket.
  for(const locale of ['zh-TW','en-US','zh-CN']){
    const narrow=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:320,height:650},locale,isMobile:true,colorScheme:locale==='zh-TW'?'dark':'light'});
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
  await second.locator('#shareStart').waitFor();
  await second.close();
  const again=await scan();
  const pair=await fetch(again.origin+'/pair',{headers:{Authorization:'Bearer '+again.hash.slice(1)}});
  const {session}=await pair.json();
  now+=16*60*1000;
  assert.equal((await fetch(again.origin+'/snapshot',{headers:{Authorization:'Bearer '+session}})).status,403);
  for(const minutes of [30,60,120]){
    await desk.selectOption('#ttl',String(minutes));
    const link=await scan();
    const {session}=await (await fetch(link.origin+'/pair',{headers:{Authorization:'Bearer '+link.hash.slice(1)}})).json();
    const snapshot=()=>fetch(link.origin+'/snapshot',{headers:{Authorization:'Bearer '+session}});
    assert.equal((await (await snapshot()).json()).expires,now+minutes*60000);
    now+=minutes*60000-1;
    assert.equal((await snapshot()).status,200);
    now++;
    assert.equal((await snapshot()).status,403);
  }
  await desk.selectOption('#ttl','unlimited');
  await desk.locator('#ttlHint').waitFor();
  const unlimited=await scan();
  await page.goto(unlimited.href);
  await page.getByText('只读 · 无限制').waitFor();
  now+=7*86400000;
  await page.reload();
  await page.getByText('只读 · 无限制').waitFor();
  await desk.click('#shareStop');
  await page.locator('main:empty').waitFor({state:'attached'});
  await assert.rejects(fetch(unlimited.origin));
  const job=startTeam({goal:'demo',decisions:true,team:['codex','deepseek','antigravity'].map(id=>({id,model:'test',role:id}))},
    {validate(){},scrub:String,turn:async(spec,p)=>p.includes('给每名成员')?'{"M1":"按原有列顺序导出 CSV。","M2":"测试空报表并核对列名。"}':spec.id==='codex'?'done':'{"report":"ok","messages":[]}'},
    state=>db.save({...state,root}));
  try{
    await desk.goto(host.url+'?id='+job.run.id);
    await desk.click('#phoneOpen');
    await desk.check('#approvePhone');
    const link=await scan();
    await page.goto(link.href);
    const action=page.getByText('批准继续',{exact:true});
    await action.waitFor();
    if(process.env.HIVANTOJI_DOC_SHOTS)await page.screenshot({path:'docs/phone-approval-25-zh.png'});
    const token=await page.evaluate(()=>sessionStorage.getItem('session'));
    const g=job.run.guard;
    const body=JSON.stringify({epoch:g.epoch,request:g.pending[0].id,action:'continue'});
    const submit=origin=>fetch(link.origin+'/decision',{method:'POST',headers:{Authorization:'Bearer '+token,Origin:origin,'Content-Type':'application/json'},body});
    assert.equal((await submit('https://other.invalid')).status,403);
    page.on('dialog',d=>d.accept());
    await action.click();
    await page.getByText('已投递').waitFor();
    assert.equal((await submit(link.origin)).status,409);
    await job.finished;
    assert.equal(job.run.status,'done');
    assert.equal(job.run.guard.audit.length,1);
  }finally{job.cancel();await job.finished;}
  assert.deepEqual(errors,[]);
  console.log('Phone: QR, pairing, refresh, read-only boundary, disconnect and expiry passed.');
}finally{
  await browser.close();await host.close();db.close();rmSync(root,{recursive:true,force:true,maxRetries:4});
}
