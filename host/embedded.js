// The installed MCP App and local webview use the same panel renderer.
(()=>{
  const inline=document.documentElement.hasAttribute('data-mcp');
  let current,project,spaceKey,connected=false,serial=1,lastRequest=0,lastUpdate=0,poll;
  const send=(method,params,id)=>parent.postMessage({jsonrpc:'2.0',method,params,id},'*');
  let first,anchorId;
  if(inline){
    first=Promise.withResolvers();
    window.addEventListener('message',ev=>{
      if(ev.source!==parent||ev.data?.jsonrpc!=='2.0')return;
      const msg=ev.data;
      const theme=msg.method==='ui/notifications/host-context-changed'?msg.params?.theme:
        msg.id===1?msg.result?.hostContext?.theme:undefined;
      if(['dark','light'].includes(theme))document.documentElement.dataset.hostTheme=theme;
      if(msg.id===1&&msg.result){
        connected=true;
        send('ui/notifications/initialized',{});
        return;
      }
      // Only the initial notification binds this view. Later updates must
      // answer the outstanding read for exactly the same project.
      const payload=!current&&msg.method==='ui/notifications/tool-result'?msg.params:
        poll&&msg.id===poll.id?msg.result:null;
      const data=payload?.structuredContent;
      if(!data?.card||!data.project||project&&data.project!==project)return;
      project=data.project;
      spaceKey??=data.spaceKey;
      current=data.card;
      anchorId??=current.run?.id;
      lastUpdate=Date.now();
      if(!lastRequest)lastRequest=lastUpdate;
      first.resolve();
      poll?.resolve();
    });
    send('ui/initialize',{appInfo:{name:'hivantoji',version:document.getElementById('releaseLine').dataset.release},appCapabilities:{},protocolVersion:'2026-01-26'},1);
    new ResizeObserver(()=>send('ui/notifications/size-changed',{height:document.body.scrollHeight})).observe(document.body);
  }
  const cards=new WeakMap();
  let frame,paint,latest;
  function syncWorkbench(available){
    if(inline)return;
    const openBtn=document.getElementById('openWorkbench');
    if(!openBtn)return;
    openBtn.hidden=!available;
    if(!openBtn.dataset.bound){
      openBtn.dataset.bound='1';
      openBtn.addEventListener('click',async()=>{
        openBtn.disabled=true;
        const prev=openBtn.textContent;
        openBtn.textContent='正在打开…';
        try{
          const res=await fetch('open-workbench',{method:'POST',headers:{'X-Swarm-View':'1','Content-Type':'application/json'},
            body:JSON.stringify({id:current?.run?.id||''})});
          if(!res.ok)throw Error();
          openBtn.textContent='已在工作台打开';
        }catch{
          openBtn.textContent='打开失败';
        }finally{
          setTimeout(()=>{openBtn.textContent=prev;openBtn.disabled=false;},1800);
        }
      });
    }
  }
  function showContext(run){
    const byId=id=>document.getElementById(id);
    const set=(id,value)=>{
      const node=byId(id);
      node.hidden=!value;
      if(node.textContent!==value)node.title=node.textContent=value;
    };
    const groups=current.sidebar?.groups||[];
    const tone=companionTint(groups[0]?.id||current.sidebar?.id||'default').tint[1];
    byId('sideContext').style.setProperty('--group-color',tone);
    set('sideGroups',groups.map(g=>g.name).join(' · '));
    set('sideProject',current.space?.name||'');
    const lead=run.agents['/root']||{};
    const model=lead.model||run.resources?.agents?.['/root']?.model;
    const name=String(model||'').replace(/^(gpt-[0-9.]+)-/i,'$1 ');
    const client=({codex:'Codex',claude:'Claude Code',kimi:'Kimi Code',opencode:'OpenCode',deepseek:'DeepSeek',antigravity:'Antigravity',workbuddy:'WorkBuddy'})[lead.name]||lead.name;
    set('sideModel',[client,name,lead.effort].filter(Boolean).join('  ·  '));
    syncWorkbench(current.workbenchAvailable);
    if(inline)return;
    const buddy=byId('sideBuddy');
    if(!buddy.firstChild)buddy.append(byId('watch').querySelector('svg').cloneNode(true));
    buddy.hidden=false;
    const {tint}=companionTint(current.sidebar?.id||'default');
    tint.forEach((c,i)=>buddy.style.setProperty('--bunny-'+i,c));
    const latestRun=latest||run;
    const health=latestRun.watch?.enabled&&latestRun.watch.health;
    const fallback={running:'normal',failed:'attention',needs_input:'decision',done:'done'};
    buddy.dataset.health=byId('connection').dataset.net==='error'?'offline':
      ['normal','decision','attention','done','paused','offline'].includes(health)?health:
      fallback[latestRun.status]||'paused';
  }
  function afterRender(run,live){
    showContext(run);
    // Always render the report for the selected run, including a pinned one.
    renderDelivery(cards.get(run));
    if(inline)return;
    cancelAnimationFrame(paint);
    if(!live||!frame||run!==latest)return;
    const token=frame;
    // Let the browser paint the just-applied DOM. Never acknowledge loading,
    // failed renders, hidden tabs, or the historical cursor as a live view.
    paint=requestAnimationFrame(()=>{paint=requestAnimationFrame(()=>{
      if(token!==frame||document.hidden||!document.getElementById('board').offsetHeight)return;
      frame=null;
      fetch('rendered',{headers:{'X-Swarm-Frame':token},cache:'no-store'}).catch(()=>{});
    });});
  }
  window.workstation={afterRender,phaseFor:run=>cards.get(run)?.phase,async read(signal,manual){
    if(inline){
      const wait=promise=>Promise.race([promise,new Promise((_,reject)=>
        signal.addEventListener('abort',()=>reject(signal.reason),{once:true}))]);
      if(!current)await wait(first.promise);
      if(connected&&(manual||Date.now()-lastRequest>=5000)){
        poll={...Promise.withResolvers(),id:++serial};
        send('tools/call',{name:'swarm_status',arguments:{project,...(spaceKey?{spaceKey}:{}),includeHistory:true,anchorId}},poll.id);
        try{await wait(poll.promise);lastRequest=Date.now();}
        finally{poll=null;}
      }
      if(Date.now()-lastUpdate>20000)throw Error('状态更新超时');
    }else{
      frame=null;
      const response=await fetch('snapshot',{signal,cache:'no-store',headers:{'X-Hivantoji-History':'1'}});
      if(!response.ok)throw Error('连接失败');
      current=await response.json();
      lastUpdate=Date.now();
      frame=response.headers.get('X-Swarm-Frame');
      syncWorkbench(current.workbenchAvailable);
    }
    const line=document.getElementById('releaseLine');
    const update=current.update;
    if(!inline&&current.viewVersion&&line.dataset.release!==current.viewVersion){
      location.reload();
      return {runs:[]};
    }
    const label=current.preview?current.preview+' dev':update?.current?'v'+update.current+' · '+update.label+
      (update.auto?' · 自动更新已开启':' · 自动更新已关闭'):'v'+line.dataset.release;
    const space=current.space;
    const phase={PENDING:'项目待生效',CHANGED:'新目录已生效，请在下一轮核对',CONFLICT:'空间绑定冲突',DETACHED:'空间已解除关联'};
    const kind={free:'自由空间',folder:'文件夹',unborn:'Git 项目',git:'Git 项目'}[space?.kind];
    const tag=space?[kind||(space.execution==='free'?'自由空间':'项目空间'),phase[space.phase],space.next,space.temporary?'临时空间':''].filter(Boolean).join(' · '):'';
    const caption=tag?tag+' ｜ '+label:label;
    if(line.textContent!==caption)line.textContent=caption;
    if(update?.checkedAt)line.title='上次检查 '+new Date(update.checkedAt).toLocaleString();
    const valid=k=>/^\/root(?:\/[MH][1-8])?$/.test(k);
    const runs=[];
    for(const card of [current,...(current.history||[])]){
      const run=card.run;
      if(!run?.events?.length)continue;
      if(!Object.keys(run.agents).every(valid)||!run.events.every(e=>valid(e.who)&&(!e.to||valid(e.to))))
        throw Error('无效的成员标识');
      cards.set(run,card);
      runs.push(run);
    }
    latest=runs.find(r=>r.id===current.currentId)??current.run;
    // Keep the server's activity order, including resumptions of older batches.
    runs.sort((a,b)=>Number(a===latest)-Number(b===latest));
    return {runs,anchorId:anchorId??current.run?.id,receivedAt:lastUpdate};
  }};
})();
