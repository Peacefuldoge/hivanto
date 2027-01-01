// Workspace navigation with a real server, isolated demo data and no model calls.
// Set HIVANTOJI_DOC_SHOTS=1 to refresh the two bilingual README workspace views.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {serve} from '../host/server.mjs';
import {readFileSync} from 'node:fs';
import {aggregate} from '../host/sessions.mjs';
const {version}=JSON.parse(readFileSync('package.json'));
const vendors=['codex','antigravity','deepseek'];
const ids=['9b4fe78a','73c15d28','9a0ca10e','9d1c6ee9','c81ae207'].map(prefix=>prefix+'-578b-40c7-ab6d-545c43087b15');
const host=await serve({scrub:String,list:vendors.map(id=>({name:id,id}))});
const browser=await chromium.launch({ignoreDefaultArgs:['--hide-scrollbars'],executablePath:process.env.CHROMIUM_EXECUTABLE});
const errors=[];
try{
  for(const locale of ['zh-CN','en']){
    const en=locale==='en',suffix=en?'en':'zh';
    const page=await browser.newPage({viewport:{width:1360,height:880},colorScheme:'light',reducedMotion:'reduce'});
    const frame=page.frameLocator('iframe');
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
    const now=Date.now(),start=now-214000;
    const labels=en?['CSV export','Report layout','Data checks']:['导出 CSV 报表','报表页面布局','数据校验'];
    const sessions=vendors.map((v,i)=>v+':'+ids[i].replaceAll('-','').slice(0,24));
    const sample=ids.map((id,i)=>{
      const lead=vendors[i%3],sessionId=sessions[i%3],done=i>=2;
      const health=['normal','decision','done'][i];
      return {id,sessionId,lead,start:start-i*600000,activity:now-12000-i*600000,
        desktop:true,mode:'federated',status:done?'done':'running',tokens:7344-i*821,
        end:done?now-i*600000:undefined,
        watch:health?{tint:i===1?['#ffbfda','#df508e','#ffdaea','#f27caf','#ffabcf']:undefined,enabled:true,active:!done,alerts:'all',health,checkedAt:now-7000,incidents:[]}:undefined};
    });
    const history=aggregate(sample);
    const agents=Object.fromEntries(['codex','antigravity','deepseek','codex'].map((name,i)=>[
      i?'/root/M'+i:'/root',{name,role:(en?['Lead','M1 · Build','M2 · Tests','M3 · Review']:['主控','M1 · 实现','M2 · 测试','M3 · 审查'])[i],parent:i?'/root':''}]));
    const messages=en?['Export reports','Preserve column order','Test empty input','Review formatting','Headers are ready','All 12 tests passed','Checking line endings']:
      ['导出报表','保持原有列顺序','覆盖空数据','审查输出格式','已确定列名和顺序','12 项测试均通过','正在核对换行符'];
    const events=[[0],[1],[2],[3],[1,2],[2,0],[3,1]].map(([i,j],k)=>({
      kind:j===undefined?'start':'message',who:Object.keys(agents)[i],to:Object.keys(agents)[j],
      t:start+[0,13,29,58,105,165,202][k]*1000,seq:k+1,text:messages[k],source:'visible'}));
    for(const [path,json] of Object.entries({history,workspace:{name:'Orchard',projectId:'demo',kind:'git',capabilities:{files:true,worktrees:true}},
      update:{current:version,label:'已是最新'},'inventory-enabled':true})){
      await page.route(host.url+path,r=>r.fulfill({json}));
    }
    for(const path of ['status','panel/state']){
      await page.route(host.url+path+'*',route=>{
        const id=new URL(route.request().url()).searchParams.get('id');
        const row=history.find(x=>x.id===id);
        const run={...row,title:'Demo',kind:'code',agents,events,stages:[{t:start,label:en?'Implementation':'开发与测试'}],
          metrics:{members:3,messages:3,sessions:4,peerMessages:2},delivery:{lead:row?.lead,nodes:[],checks:[],commits:0,status:row?.status}};
        return route.fulfill({json:path==='status'?{...row,guard:{epoch:'demo',pause:'pause',pending:[{id:'plan',member:'lead',question:en?'M1 · Export CSV in column order.\nM2 · Test empty reports.\nM3 · Review the output format.':'M1 · 按原有列顺序导出 CSV。\nM2 · 测试空报表。\nM3 · 独立审查输出格式。'}],audit:[],used:{tokens:12480,calls:1,seconds:18},limits:{tokens:60000,calls:12,seconds:1800}},routing:{M2:{by:'lead',model:'deepseek-flash',effort:'low'}},readOnly:true,sessions:{},checks:[],watchAvailable:!!row?.watch}:{runs:row?[run]:[]}});
      });
    }
    const shot=async name=>{
      await page.evaluate(()=>document.fonts.ready);
      const body=await page.innerText('body');
      assert.doesNotMatch(body,/undefined|NaN|localhost|127\.0\.0\.1/);
      if(en)assert.doesNotMatch(body.replace('简体中文','').replace('繁體中文',''),/[一-鿿]/);
      if(process.env.HIVANTOJI_DOC_SHOTS==='1'){
        const file=name==='overview-tw-dark'?'overview-25-zh-TW':name+'-25-'+suffix;
        await page.screenshot({path:'docs/'+file+'.png',animations:'disabled'});
      }
    };
    await page.goto(host.url);
    await page.locator('#home[aria-current=true]').waitFor();
    assert.equal(await page.locator('.activity').count(),5);
    assert.equal(await page.locator('#sessions .conversation').count(),3);
    assert.equal(await page.locator('#pulse .watch-bunny').getAttribute('data-health'),'decision');
    assert.equal(await page.locator('#pulse .held-flower path').first().evaluate(el=>getComputedStyle(el).fill),'rgb(136, 89, 221)');
    await page.selectOption('#language',locale);
    for(const i of [2,1,0]){
      await page.locator('.conversation').nth(i).click();
      await page.click('#info');
      await page.fill('#chatName',labels[i]);
      await page.click('#saveName');
    }
    await frame.locator('.node').first().waitFor();
    await frame.locator('#watch[data-health=normal]').waitFor();
    assert.equal(await page.locator('#history option').count(),2);
    assert.equal(await page.locator('.brandZh').isVisible(),!en);
    assert.equal(await frame.locator('#watch').getAttribute('data-garden'),'stem');
    await shot('workspace');
    if(process.env.HIVANTOJI_DOC_SHOTS==='1'){
      await page.click('#guardOpen');
      await page.locator('#guardDrawer').screenshot({path:'docs/decision-25-'+suffix+'.png',animations:'disabled'});
      await page.keyboard.press('Escape');
    }
    await frame.locator('[data-tab=messages]').click();
    await page.click('#home');
    await shot('overview');
    assert.equal(await page.locator('.activity .watch-bunny .held-flower').first().evaluate(el=>getComputedStyle(el).animationName),'none');
    if(!en){
      await page.selectOption('#language','zh-TW');
      assert.equal(await page.innerText('.brandZh'),'萬朵嘰');
      await page.emulateMedia({colorScheme:'dark'});
      await shot('overview-tw-dark');
      await page.emulateMedia({colorScheme:'light'});
      await page.selectOption('#language','zh-CN');
      assert.equal(await page.innerText('.brandZh'),'万朵叽');
    }
    await page.click('[data-source=antigravity]');
    assert.equal(await page.locator('.activity').count(),2);
    await page.selectOption('#filter','running');
    assert.equal(await page.locator('.activity').count(),1);
    await page.selectOption('#filter','');
    await page.click('[data-source=""]');
    await page.click('#pulse');
    assert.equal(await page.locator('.activity').count(),3);
    await page.locator('.activity').first().click();
    await page.locator('#watchDrawer[open]').waitFor();
    await page.locator('#watchHeadline [data-garden=stem] .garden').waitFor();
    if(en)await page.emulateMedia({colorScheme:'dark'});
    await shot('monitor');
    if(en)await page.emulateMedia({colorScheme:'light'});
    await page.keyboard.press('Escape');
    await page.locator('.openTab').filter({hasText:labels[1]}).locator('button').first().click();
    await page.locator('.openTab').filter({hasText:labels[0]}).locator('button').first().click();
    await frame.locator('#messagesView').waitFor();
    await page.selectOption('#history',ids[3]);
    await page.locator('#separate[href="?id='+ids[3]+'"]').waitFor();
    await page.reload();
    await page.locator('.openTab.active').filter({hasText:labels[0]}).waitFor();
    assert.equal(await page.inputValue('#history'),ids[3]);
    await page.click('#followSession');
    await page.waitForFunction(id=>document.getElementById('history').value===id,ids[0]);
    await page.reload();
    await page.locator('#followSession').filter({hasText:en?'Pin batch':'固定此批次'}).waitFor();
    assert.equal(await page.inputValue('#history'),ids[0]);
    await page.click('#home');
    await page.click('#sync');
    await page.selectOption('#filter','running');
    assert.equal(await page.locator('.activity').count(),2);
    await page.fill('#search',labels[1]);
    assert.equal(await page.locator('.conversation').count(),1);
    await page.setViewportSize({width:320,height:760});
    await page.click('#navigation');
    await page.locator('.conversation').click();
    await frame.locator('#board').waitFor();
    assert.ok(await page.evaluate(()=>{
      const bar=document.querySelector('#batchBar'),open=document.querySelector('#separate').getBoundingClientRect();
      const picker=document.querySelector('#history').getBoundingClientRect();
      return bar.scrollWidth<=bar.clientWidth&&open.top<picker.bottom&&open.left>=picker.right;
    }),'narrow batch toolbar must keep the open button next to the picker');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.goto(host.url+'?session='+encodeURIComponent(sessions[0])+'&tab=delivery');
    await frame.locator('#deliveryView').waitFor();
    assert.equal(await page.inputValue('#history'),ids[0]);
    await page.goto(host.url+'?id=unknown');
    await page.locator('#error:not(:empty)').waitFor();
    assert.equal(await page.isVisible('#dashboard'),true);
    // Exercise native names, overflow and both independent scroll regions.
    await page.setViewportSize({width:1920,height:780});
    history.push(...Array.from({length:65},(_,i)=>({...sample[4],
      id:String(i).padStart(8,'0')+sample[4].id.slice(8),sessionId:'antigravity:'+String(i).padStart(24,'0'),
      nativeTitle:'Long native title '+i+' '+('W'.repeat(72)),recovered:true})));
    await page.goto(host.url);
    await page.locator('.activity').nth(60).waitFor({state:'attached'});
    assert.ok(await page.evaluate(()=>{
      const a=document.querySelector('#sessions'),b=document.querySelector('#dashboard');
      a.scrollTop=310;b.scrollTop=440;
      return a.scrollTop===310&&b.scrollTop===440&&b.getBoundingClientRect().right===innerWidth&&
        a.getBoundingClientRect().right===document.querySelector('#sidebar').getBoundingClientRect().right-1&&
        [a,b].every(x=>x.scrollWidth<=x.clientWidth);
    }));
    history[0].tokens++;
    await page.click('#sync');
    await page.waitForFunction(n=>document.querySelector('.usage span').textContent===n.toLocaleString(),history[0].tokens);
    assert.equal(await page.locator('#sessions').evaluate(e=>e.scrollTop),310);
    await page.fill('#search','Long native title 62');
    assert.equal(await page.locator('.conversation').count(),1);
    for(const width of [1024,790,390,320]){
      await page.setViewportSize({width,height:720});
      assert.ok(await page.evaluate(()=>['#dashboard','.activity'].every(s=>{
        const e=document.querySelector(s);return e.scrollWidth<=e.clientWidth;
      })),String(width));
    }
    await page.route(host.url+'workspace',r=>r.fulfill({json:{name:'Orchard',projectId:'demo',index:{titles:true,busy:false}}}));
    await page.goto(host.url);
    for(const language of [locale,...(en?[]:['zh-TW'])]){
      await page.selectOption('#language',language);
      await page.click('[data-open=settings]');
      await page.locator('#scanStatus:not(:empty)').waitFor();
      for(const width of [1024,320]){
        await page.setViewportSize({width,height:720});
        assert.ok(await page.locator('#historySettings').evaluate(section=>{
          const bounds=section.getBoundingClientRect();
          const box=section.querySelector('input').getBoundingClientRect();
          const help=section.querySelector('small').getBoundingClientRect();
          return box.width<=20&&help.left>box.right&&help.top>=box.bottom&&
            section.scrollWidth<=section.clientWidth&&
            [...section.querySelectorAll('h3,label,small,p,button')].every(el=>{
              const r=el.getBoundingClientRect();
              return r.left>=bounds.left+10&&r.right<=bounds.right-10;
            });
        }),language+' '+width);
      }
      await page.keyboard.press('Escape');
    }
    await page.close();
  }
  assert.deepEqual(errors,[]);
  console.log('Verified project navigation, aggregate Watch, aliases, pins, tab restoration, scoped deep links and mobile UI');
}finally{await browser.close();await host.close();}
