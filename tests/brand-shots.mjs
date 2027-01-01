// Optional documentation capture. Actual read-only renderers with a local sample batch.
import {chromium} from 'playwright-core';
import {cardPage,sidePanel} from '../host/card.mjs';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
const errors=[];
let card;
const side=await sidePanel(()=>card);
function sample(en){
  const start=Date.now()-214000;
  const providers=['codex','antigravity','deepseek','codex'];
  const roles=en?['Lead','M1 · Build','M2 · Tests','M3 · Review']:['主控','M1 · 实现','M2 · 测试','M3 · 审查'];
  const agents=Object.fromEntries(providers.map((name,i)=>[i?'/root/M'+i:'/root',{name,parent:i?'/root':'',role:roles[i]}]));
  const messages=en?['Export reports','Preserve column order','Test empty input','Review formatting','Headers are ready','All 12 tests passed','Checking line endings']:
    ['导出报表','保持原有列顺序','覆盖空数据','审查输出格式','已确定列名和顺序','12 项测试均通过','正在核对换行符'];
  const events=[[0],[1],[2],[3],[1,2],[2,0],[3,1],[1],[2],[3],[0]].map(([i,j],k)=>({
    kind:k<4?'start':k<7?'message':'done',who:Object.keys(agents)[i],to:Object.keys(agents)[j],
    t:start+[0,13,29,58,105,165,202,207,209,211,214][k]*1000,seq:k+1,text:messages[k]||'OK',source:'visible'}));
  const run={id:'9b4fe78a-578b-40c7-ab6d-545c43087b15',sessionId:'codex:9b4fe78a578b40c7ab6d545c',
    kind:'code',mode:'federated',start,end:start+214000,status:'done',agents,events,
    title:en?'Export reports as CSV':'为报表增加 CSV 导出',stages:[{t:start,label:en?'Implementation':'开发与测试'}],
    metrics:{members:3,messages:3,sessions:4,peerMessages:2},
    watch:{enabled:true,active:false,checkedAt:start+214000,health:'done',incidents:[{code:'W01',at:start+214000}]}};
  return {run,status:'done',phase:'done',lead:'codex',commits:3,branch:'swarm/abc012345678',
    nodes:providers.slice(1).map((provider,i)=>({provider,id:'M'+(i+1),count:1,after:i?['M1']:[],commits:[['9a7a5c38','d391be12','f5efaa62'][i]]})),
    checks:[{sha:'c140ac25',passed:true,approved:true}]};
}
try{
  for(const locale of ['zh-CN','zh-TW','en']){
    const suffix=locale==='zh-CN'?'zh':locale;
    const page=await browser.newPage({viewport:{width:440,height:930},deviceScaleFactor:1.5,reducedMotion:'reduce',colorScheme:locale==='zh-TW'?'dark':'light'});
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
    card=sample(locale==='en');
    card.space={name:'Orchard',kind:'folder'};
    card.sidebar={id:'orchard',groups:[{id:'atlas',name:locale==='en'?'Analytics':locale==='zh-TW'?'資料分析':'数据分析'}]};
    Object.assign(card.run.agents['/root'],{model:'gpt-6.3-astra',effort:'low'});
    await page.goto(side.url);
    await page.locator('#watch[data-garden=flower]').waitFor();
    await page.selectOption('#language',locale);
    if(!process.env.HIVANTOJI_DOC_SHOTS)await page.locator('.mast').screenshot({path:'docs/workbench-'+locale+'.png'});
    await page.click('#watch summary');
    await page.locator('#watch .garden').waitFor();
    if(!process.env.HIVANTOJI_DOC_SHOTS)await page.locator('#watch').screenshot({path:'docs/watch-'+locale+'.png'});
    await page.click('[data-tab=delivery]');
    await page.screenshot({path:'docs/delivery-28-'+suffix+'.png',fullPage:true,animations:'disabled'});
    if(locale!=='zh-TW'){
      await page.setViewportSize({width:840,height:980});
      await page.goto('about:blank');
      await page.setContent('<body style="margin:0"><iframe style="border:0;width:100%;height:100%"></iframe>');
      await page.evaluate(({src,card})=>{
        addEventListener('message',e=>{
          if(e.data?.method!=='ui/initialize')return;
          e.source.postMessage({jsonrpc:'2.0',id:1,result:{hostContext:{theme:'light'}}},'*');
          e.source.postMessage({jsonrpc:'2.0',method:'ui/notifications/tool-result',params:{structuredContent:{card,project:'demo'}}},'*');
        });
        document.querySelector('iframe').srcdoc=src;
      },{src:cardPage,card});
      const frame=page.frameLocator('iframe');
      await frame.locator('#watch').waitFor();
      await frame.locator('#language').selectOption(locale);
      await frame.locator('[data-tab=messages]').click();
      await frame.locator('#messagesView').waitFor();
      await page.locator('iframe').evaluate(f=>{f.style.height=f.contentDocument.body.scrollHeight+'px'});
      await page.locator('iframe').screenshot({path:'docs/card-28-'+suffix+'.png',animations:'disabled'});
    }
    await page.close();
  }
  assert.deepEqual(errors,[]);
}finally{await side.close();await browser.close();}
