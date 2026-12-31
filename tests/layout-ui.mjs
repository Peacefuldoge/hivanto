// Exercise the real drawers without opening a LAN port or starting providers.
import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
import {serve} from '../host/server.mjs';
const host=await serve({list:['codex','antigravity','deepseek'].map(id=>({id,name:id})),scrub:String});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE});
const issues=new Set();
try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  page.setDefaultTimeout(4000);
  await page.route(host.url+'workspace',r=>r.fulfill({json:{name:'LongProject'.repeat(12),projectId:'demo',watchAvailable:true,sharing:true,index:{titles:true}}}));
  await page.route(host.url+'update',r=>r.fulfill({json:{current:'2.1.1',label:'已是最新'}}));
  await page.goto(host.url);
  await page.locator('#home[aria-current=true]').waitFor();
  for(const lang of ['en','zh-CN','zh-TW']){
    await page.selectOption('#language',lang);
    const watchLabels={en:'Start Watch automatically','zh-CN':'自动开启监控','zh-TW':'自動開啟監控'};
    await page.locator('#watchOption span').filter({hasText:watchLabels[lang]}).waitFor({state:'attached'});
    await page.emulateMedia({colorScheme:lang==='zh-TW'?'dark':'light'});
    for(const width of [320,390,540,768,820,1366]){
      await page.setViewportSize({width,height:700});
      const failures=await page.evaluate(()=>{
        const errors=[];
        const get=id=>document.getElementById(id);
        const check=root=>{
          for(const el of [root,...root.querySelectorAll('*')]){
            if(!el.clientWidth||el instanceof SVGElement||el.matches('input,textarea,select,iframe'))continue;
            if(el.scrollWidth>el.clientWidth+2&&getComputedStyle(el).textOverflow!=='ellipsis')
              errors.push((root.id||root.tagName)+' / '+(el.id||el.className||el.tagName)+' +'+(el.scrollWidth-el.clientWidth));
          }
        };
        check(document.querySelector('header'));check(get('dashboard'));
        for(const id of ['phoneForm','watchControls','watchFilter','watchDot','dotShare','alias','updates','historySettings'])get(id).hidden=false;
        get('nic').replaceChildren(new Option('192.168.100.100 · '+'Virtual network adapter '.repeat(5)));
        get('refs').textContent='swarm/'+('abcdef'.repeat(30));
        get('scanStatus').textContent='Reading local history · 123456 / 123456';
        get('watchHeadline').textContent='LongTitle'.repeat(16);
        get('comments').textContent='source/'.repeat(36);
        for(const dlg of document.querySelectorAll('dialog')){
          dlg.showModal();
          for(const d of dlg.querySelectorAll('details'))d.open=true;
          if(dlg.id==='guardDrawer'){
            const sample={epoch:'test',pause:'p',pending:[
              {id:'1',member:'lead',question:'M1 · '+'task '.repeat(18)+'\nM2 · check'},
              {id:'2',member:'M2',question:'Which?',options:['A'.repeat(140),'B'.repeat(120)]}
            ],limits:{tokens:60000,calls:4},used:{tokens:25000,calls:2},audit:[{at:Date.now(),member:'lead',action:'continue'}]};
            showGuard({guard:sample,id:'test',status:'running',routing:{M1:{by:'lead',model:'["account","demo-mini"]',effort:'low'},M2:{by:'lead',model:'long'.repeat(50),effort:'low'}}});
            const card=get('requests').querySelector('section');
            const styles=getComputedStyle(card);
            if(parseFloat(styles.paddingLeft)<12||parseFloat(styles.paddingRight)<12)errors.push('Decision card lacks padding');
            if(!get('routes')||get('routes').children.length!==2||get('audit').children.length!==1)errors.push('Missing separate routing and audit rows');
            if(get('routes')?.textContent.includes('["account"'))errors.push('Raw model ID');
            for(const button of card.querySelectorAll('button')){
              const r=button.getBoundingClientRect(),box=card.getBoundingClientRect();
              if(r.left-box.left<12||box.right-r.right<12)errors.push('Action against edge');
            }
          }
          check(dlg);
          for(const box of dlg.querySelectorAll('input[type=checkbox]')){
            if(box.getClientRects().length&&box.getBoundingClientRect().width<14)errors.push(box.id+' collapsed');
          }
          if(dlg.id==='create'){
            get('nativeOptions').hidden=false;
            check(dlg);
          }
          dlg.close();
        }
        return errors;
      });
      for(const error of failures)issues.add(lang+' '+width+' '+error);
      if(process.env.HIVANTOJI_LAYOUT_SHOTS&&width===320&&lang==='en'){
        for(const id of ['phoneDrawer','create','settings']){
          await page.evaluate(id=>document.getElementById(id).showModal(),id);
          await page.screenshot({path:'.swarm-local/'+id+'.png'});
          await page.keyboard.press('Escape');
        }
      }
    }
  }
  assert.deepEqual([...issues],[]);
  console.log('Workspace drawers and toolbar passed at six widths in three languages.');
}finally{await browser.close();await host.close();}
