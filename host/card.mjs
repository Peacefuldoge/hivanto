import {companionTint} from './watch/bunny.mjs';
import {quotasFor} from './resources.mjs';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {cardData} from './progress.mjs';
import {report} from './report.mjs';
import {deliveryClient,deliveryHtml} from './delivery.mjs';
import {desktopStatus} from './desktop-update.mjs';
export {cardData};

const asset=file=>readFileSync(new URL(file,import.meta.url),'utf8');
const panel='../native-swarm/assets/panel/';
const release=JSON.parse(asset('../package.json')).version;
const template=deliveryHtml(asset(panel+'index.html'));
const mark=template.match(/<svg data-brand-mark\b[\s\S]*?<\/svg>/)?.[0]||'';
const sheet=asset(panel+'panel.css').replace(/\/\* watch-bunny:start \*\/[\s\S]*?\/\* watch-bunny:end \*\//,
  block=>block.replaceAll('#watch',':is(#watch,#sideBuddy)'));
const styles='<style>'+sheet+'\n'+asset('report.css')+'\n'+asset('history-view.css')+'</style>';
const client=asset(panel+'labels.js')+'\n'+asset(panel+'language.js')+'\n'+deliveryClient+asset('history-view.js')+'\n'+companionTint.toString()+'\n'+asset('embedded.js')+'\n'+asset(panel+'panel.js')
  .replace('若服务已退出，请让 Codex 重新打开蜂群视窗。','请在当前对话中重新打开工作台。');

// Package the original graph, inspector, message filters, workflow and replay
// as one offline resource. Neither transport carries the private host URL.
function embedded(inline){
  return template
    .replace('</header>','</header><div id="releaseLine" role="status" data-release="'+release+'"></div>')
    .replace(/<link rel="icon"[^>]*>/,'')
    .replace('<html ','<html data-embedded '+(inline?'data-mcp ':''))
    .replace('<link rel="stylesheet" href="panel.css">',()=>styles)
    .replace('<script src="labels.js" defer></script>','')
    .replace('<script src="language.js" defer></script>','')
    .replace('<script src="panel.js" defer></script>','')
    .replace(/<section id="about"[^>]*>[\s\S]*?<\/section>/,
      '<section id="about" hidden class="info"><strong>本机只读工作台</strong> · <span id="checked"></span>'+
      '<p>仅显示同项目、同主控授权范围内的协作和交付摘要。请在原生对话中查询任务状态或继续已暂停的任务。</p>'+
      '<button id="closeAbout">收起</button><button hidden id="shutdown"></button></section>')
    .replace('<section id="sessionBar"', '<section id="sideContext">'+
      '<section id="activity" aria-label="当前项目协作">'+
      '<div id="sideIdentity"><span id="sideBuddy" class="project-bunny" aria-hidden="true" hidden></span>'+
      '<div id="sideScope"><small id="sideGroups" translate="no" hidden></small><strong id="sideProject" translate="no" hidden></strong>'+
      '<b id="projectStatus"></b><span id="batchStatus"></span></div></div>'+
      '<div id="historyNote" hidden><span id="pinnedStatus"></span><button id="goCurrent" type="button">回到当前</button></div>'+
      '</section><section id="sessionBar"')
    .replace('<details id="inheritance"', '<div id="sideFooter"><div id="sideModel" translate="no" hidden></div><button id="openWorkbench" type="button" hidden>在工作台打开 →</button></div></section><details id="inheritance"')
    .replace('</body>',()=>'<script>'+client+'</script></body>');
}
export const sidePage=embedded(false);
export const cardPage=embedded(true);

export function documentCard(card){
  return '<!doctype html><html lang="zh-CN"><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta name="referrer" content="no-referrer"><title>Hivantoji · 蜂群工作台</title>'+styles+
    '<body><main id="app"><header class="mast"><div class="brand">'+mark+'<h1>Hivantoji <span>蜂群工作台</span></h1></div><small>本机快照</small></header>'+
    report(card,true)+'</main></body></html>';
}

export function saveDocument(file,summary){
  const temp=file+'.'+randomBytes(8).toString('hex');
  writeFileSync(temp,documentCard(cardData(summary)),{flag:'wx',mode:0o600});
  renameSync(temp,file);
}

export async function sidePanel(snapshot,onFrame,readQuota,readOutcome,decisionApi,mobileApi,workbenchApi){
  const prefix='/'+randomBytes(18).toString('hex')+'/';
  const peers=new Set();
  const frames=new Map();
  let address,rendered=null,page=sidePage,loaded=release;
  const server=createServer(async(req,res)=>{
    if(req.headers.host!==address||!req.url.startsWith(prefix)||
      (req.method!=='GET'&&!(req.method==='POST'&&[prefix+'decision',prefix+'mobile',prefix+'open-workbench'].includes(req.url)))){
      res.writeHead(404);res.end();return;
    }
    if(req.method==='POST'&&req.url===prefix+'open-workbench'){
      if(req.headers['x-swarm-view']!=='1'||req.headers.origin!=='http://'+address||
        !String(req.headers['content-type']||'').startsWith('application/json')||
        typeof workbenchApi?.open!=='function'){
        res.writeHead(403);res.end();return;
      }
      try{
        let body='';
        req.setEncoding('utf8');
        for await(const chunk of req){body+=chunk;if(body.length>4096){res.writeHead(413);res.end();return;}}
        const data=body?JSON.parse(body):{};
        await workbenchApi.open(typeof data.id==='string'?data.id:undefined);
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
        res.end(JSON.stringify({opened:true}));
      }catch(e){
        res.writeHead(400,{'Content-Type':'application/json','Cache-Control':'no-store'});
        res.end(JSON.stringify({error:e?.message||'无法打开工作台'}));
      }
      return;
    }
    if(req.url===prefix+'mobile'){
      if(req.headers['x-swarm-view']!=='1'||!mobileApi||(req.method==='POST'&&
        (req.headers.origin!=='http://'+address||!String(req.headers['content-type']||'').startsWith('application/json')))){
        res.writeHead(403);res.end();return;
      }
      try{
        let out;
        if(req.method==='GET')out=await mobileApi.info();
        else{
          let body='';
          req.setEncoding('utf8');
          for await(const chunk of req){body+=chunk;if(body.length>4096){res.writeHead(413);res.end();return;}}
          const data=body?JSON.parse(body):{};
          out=data.action==='start'?await mobileApi.start(data):data.action==='stop'?await mobileApi.stop():await mobileApi.info();
        }
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
        res.end(JSON.stringify(out));
      }catch(e){
        res.writeHead(400,{'Content-Type':'application/json','Cache-Control':'no-store'});
        res.end(JSON.stringify({error:e?.message||'手机共享操作失败'}));
      }
      return;
    }
    if(req.method==='POST'&&req.url===prefix+'decision'){
      if(req.headers['x-swarm-view']!=='1'||req.headers.origin!=='http://'+address||
        !String(req.headers['content-type']||'').startsWith('application/json')||
        typeof decisionApi?.submit!=='function'){
        res.writeHead(403);res.end();return;
      }
      try{
        let body='';
        req.setEncoding('utf8');
        for await(const chunk of req){body+=chunk;if(body.length>8192){res.writeHead(413);res.end();return;}}
        const data=JSON.parse(body);
        await decisionApi.submit(data.id,data);
        res.writeHead(202,{'Content-Type':'application/json','Cache-Control':'no-store'});
        res.end('{}');
      }catch(e){
        res.writeHead(409,{'Content-Type':'application/json','Cache-Control':'no-store'});
        res.end(JSON.stringify({error:e?.message||'决策提交失败'}));
      }
      return;
    }
    if(req.url.startsWith(prefix+'decision?')&&req.headers['x-swarm-view']==='1'){
      const params=new URLSearchParams(req.url.split('?')[1]);
      try{
        const data=typeof decisionApi?.read==='function'?await decisionApi.read(params.get('id')):null;
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store',
          'X-Content-Type-Options':'nosniff'});
        res.end(JSON.stringify(data||{pending:[]}));
      }catch{res.writeHead(503);res.end();}
      return;
    }
    if(req.url.startsWith(prefix+'outcome?')&&req.headers['x-swarm-view']==='1'){
      const params=new URLSearchParams(req.url.split('?')[1]);
      try{
        const data=typeof readOutcome==='function'?await readOutcome(params.get('id'),params.get('raw')==='1'):null;
        if(!data){res.writeHead(404);res.end();return;}
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store',
          'X-Content-Type-Options':'nosniff'});
        res.end(JSON.stringify(data));
      }catch{res.writeHead(503);res.end();}
      return;
    }
    if(req.url.startsWith(prefix+'quota?')&&req.headers['x-swarm-view']==='1'){
      const params=new URLSearchParams(req.url.split('?')[1]);
      try{
        const dataView=snapshot(true);
        const run=[dataView,...(dataView.history||[])].find(c=>c.run?.id===params.get('id'))?.run;
        if(!run){res.writeHead(404);res.end();return;}
        const data=await quotasFor(run,readQuota,params.get('force')==='1');
        res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store',
          'X-Content-Type-Options':'nosniff'});
        res.end(JSON.stringify(data));
      }catch{res.writeHead(503);res.end();}
      return;
    }
    if(![prefix,prefix+'snapshot',prefix+'events',prefix+'rendered'].includes(req.url)){
      res.writeHead(404);res.end();return;
    }
    // One-time receipt for a *served* view. No client-provided status, URLs,
    // commands or task data are accepted. Only record server-derived counters.
    if(req.url===prefix+'rendered'){
      const key=req.headers['x-swarm-frame'],frame=frames.get(key);
      const at=Date.now();
      if(!frame||at-frame.sent>10000){frames.delete(key);res.writeHead(404);res.end();return;}
      const changed=rendered?.runId!==frame.view.runId||rendered?.events!==frame.view.events||rendered?.status!==frame.view.status;
      rendered={...frame.view,at};
      if(changed&&onFrame){
        try{onFrame({...rendered});}catch{/* A busy archive must not interrupt the live panel. */}
      }
      // A delayed receipt from another view must not rewind the last render.
      for(const token of frames.keys()){
        frames.delete(token);
        if(token===key)break;
      }
      res.writeHead(204,{'Cache-Control':'no-store'});res.end();return;
    }
    if(req.url===prefix+'events'){
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-store'});
      res.write(': connected\n\n');
      peers.add(res);
      res.on('close',()=>peers.delete(res));
      return;
    }
    const json=req.url!==prefix;
    let body,card;
    try{
      const update=desktopStatus();
      if(update.current&&loaded!==update.current&&update.phase!=='installing'){
        const fresh=await import('./card.mjs?release='+encodeURIComponent(update.current));
        page=fresh.sidePage;
        loaded=update.current;
      }
      if(json)card={...snapshot(req.headers['x-hivantoji-history']==='1'),update,viewVersion:loaded,
        ...(typeof workbenchApi?.open==='function'&&{workbenchAvailable:true}),
        ...(/^v\d+\.\d+\.\d+$/.test(process.env.HIVANTOJI_PREVIEW)&&{preview:process.env.HIVANTOJI_PREVIEW})};
      body=json?JSON.stringify(card):page;
    }
    catch{res.writeHead(503);res.end();return;}
    const live=card?.history?.find(c=>c.run.id===card.currentId)??card;
    if(live?.run?.events?.length){
      const key=randomBytes(16).toString('hex');
      if(frames.size>=64)frames.delete(frames.keys().next().value);
      frames.set(key,{sent:Date.now(),view:{runId:live.run.id,phase:live.phase,
        status:live.status,events:live.run.events.length}});
      res.setHeader('X-Swarm-Frame',key);
    }
    res.writeHead(200,{'Content-Type':json?'application/json':'text/html;charset=utf-8',
      'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"});
    res.end(body);
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(0,'127.0.0.1',ok));
  address='127.0.0.1:'+server.address().port;
  return {url:'http://'+address+prefix,
    rendered:()=>rendered&&{...rendered},
    notify(){for(const res of peers)res.write('data: update\n\n');},
    close(){for(const res of peers)res.end();server.close();server.closeAllConnections();}};
}
