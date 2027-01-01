'use strict';
// Only the foreground batch mounts a live panel. Tabs retain opaque run ids,
// not transcripts, message contents, local addresses, or Dot capabilities.
const workspace=(()=>{
  const health={normal:'巡检正常',decision:'等待决策',attention:'需要关注',offline:'监控连接中断',paused:'已暂停',done:'批次完成'};
  const vendors={codex:'Codex',antigravity:'Antigravity',deepseek:'DeepSeek',workbuddy:'WorkBuddy',kimi:'Kimi Code',opencode:'OpenCode'};
  const text=s=>window.hivantojiLanguage.text(s);
  const key=r=>r.sessionId||r.id;
  const chosen=r=>r.id===(selected||currentId);
  const short=r=>r.id.slice(0,8);
  const src=r=>vendors[r.lead]||r.lead||'Hivantoji';
  const aliases=new Map();
  let indexed=false,source='',indexState;
  const modes={native:'原生',solo:'独立',homogeneous:'同厂商',federated:'跨厂商'};
  const originOf=r=>r.desktop?src(r):text('空间任务');
  const identity=r=>r.sessionId?.startsWith('workspace:')?'工作台对话':r.ambiguous?'归属待确认':r.recovered?'历史已恢复':r.sessionId?'已绑定':r.desktop?'未绑定对话':'空间任务';
  const caption=r=>r.sessionId?r.alias||aliases.get(r.sessionId)||(r.sessionId.startsWith('workspace:')&&r.workspaceTitle)||r.nativeTitle||src(r)+' · '+r.sessionId.split(':')[1].slice(0,8):
    r.desktop?src(r)+' · '+short(r):r.title||short(r);
  const watched=r=>!!r.watch?.enabled;
  const mood=rows=>priority
    .find(h=>rows.some(r=>watched(r)&&r.watch.health===h));
  const priority=['decision','attention','offline','normal','paused','done'];
  const groupBy=rows=>Map.groupBy(rows,key);
  const latest=group=>group.find(r=>r.sessionStats?.currentId===r.id)||group[0];
  const clock=t=>new Date(t).toLocaleString(document.documentElement.lang,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'});
  let page='home',records=[],tabs=new Map(),storageKey,last='',lastState;
  const deepLink=new URLSearchParams(location.search);
  const el=(tag,cls='',value='')=>{
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(value)n.textContent=value;
    return n;
  };
  const literal=(tag,value)=>{
    const n=el(tag,'',value);
    n.translate=false;
    return n;
  };
  function paintBunny(node,tint){
    for(let i=0;i<5;i++){
      const color=tint?.[i];
      node.style.setProperty('--bunny-'+i,/^#[0-9a-f]{6}$/i.test(color)?color:'');
    }
  }
  function bunny(h,tint){
    const b=el('span','watch-bunny task-flower');
    paintBunny(b,tint);
    b.dataset.health=h;
    b.append($('watchBunny').content.cloneNode(true));
    b.title=health[h];
    return b;
  }
  function conversationFlower(group){
    const h=mood(group);
    if(!h)return;
    const batch=group.find(row=>watched(row)&&row.watch.health===h);
    const icon=bunny(h,batch.watch.tint);
    icon.title=health[h]+' · '+short(batch);
    return icon;
  }
  function status(r){
    const dot=el('span','state');
    dot.dataset.state=r.status;
    dot.title=names[r.status];
    return dot;
  }
  function save(){
    try{sessionStorage.setItem(storageKey,JSON.stringify([...tabs.values()]));}catch{/* Storage is optional. */}
  }
  const narrow=matchMedia('(max-width:780px)');
  function nav(open){
    document.body.classList.toggle('navClosed',!open);
    $('navigation').setAttribute('aria-expanded',String(open));
    $('shade').hidden=!open||!narrow.matches;
  }
  function closeDrawers(){
    for(const drawer of document.querySelectorAll('dialog[open]'))drawer.close();
    if(narrow.matches)nav(false);
  }
  function openDrawer(id,file){
    closeDrawers();
    if(id==='branches')$('inventory').open=true;
    if(id==='create'){
      const box=$('autoWatch');
      box.checked=true;
      delete box.dataset.chosen;
      box.onchange=()=>box.dataset.chosen='yes';
    }
    if(id==='create'&&!$('conversationRow').hidden){
      const picker=$('conversation');
      picker.replaceChildren(new Option(text('新建对话'),'new'));
      const available=workspace.isHubView()?workspace.conversationRows():records;
      for(const group of groupBy(available).values()){
        const r=latest(group);
        if(!r.desktop&&r.sessionId?.startsWith('workspace:'))picker.add(new Option(caption(r),r.sessionId));
      }
      $('conversationNote').hidden=true;
      picker.onchange=()=>{
        $('conversationNote').hidden=picker.value==='new';
        const box=$('autoWatch');
        box.checked=picker.value==='new'||available.find(r=>r.sessionId===picker.value)?.autoWatch!==false;
        delete box.dataset.chosen;
      };
    }
    if(id==='details'){
      const row=workspace.isHubView()?null:records.find(chosen);
      $('alias').hidden=!row?.sessionId;
      $('chatName').value=row?.alias||aliases.get(row?.sessionId)||'';
    }
    const dialog=$(id);
    dialog.showModal();
    if(id==='spaceDrawer')loadSpace(file).catch(e=>$('spaceMessage').textContent=e.message);
    dialog.scrollTop=0;
  }
  function switchPage(next){
    if(next!==page){source='';$('dashboard').scrollTop=0;}
    page=next;
    closeDrawers();
    for(const id of ['home','monitor'])$(id).setAttribute('aria-current',String(id===page));
    $('error').textContent='';
    $('dashboard').hidden=page==='batch';
    $('batch').hidden=page!=='batch';
    last='';
  }
  function overview(next='home'){
    if(workspace.isHubView())return workspace.showHubDashboard(next).catch(fail);
    version++;
    selected=followSession='';
    switchPage(next);
    if(frame.hasAttribute('src'))frame.removeAttribute('src');
    $('filter').value='';
    history.replaceState(null,'',location.pathname);
    render(records,lastState);
  }
  function locationFor(id,session,tab){
    const query=new URLSearchParams();
    if(session)query.set('session',session);
    else if(id)query.set('id',id);
    if(tab)query.set('tab',tab);
    history.replaceState(null,'',location.pathname+(query.size?'?'+query:''));
  }
  function enter(id,session,tab){
    switchPage('batch');
    $('watchButton').hidden=true;
    $('separate').hidden=true;
    $('info').disabled=true;
    locationFor(id,session,tab);
  }
  function choose(r){
    const old=tabs.get(key(r));
    const pinned=old&&!old.follow&&records.find(x=>x.id===old.id);
    view(pinned?pinned.id:r.id,pinned?'':r.sessionId||'').catch(fail);
  }
  function renderTabs(){
    const bar=$('tabs');
    const rows=new Map(records.map(r=>[r.id,r]));
    bar.replaceChildren();
    for(const [k,entry] of tabs){
      const row=rows.get(entry.id);
      if(!row)continue;
      const item=el('div','openTab'),link=el('button'),close=el('button','','×');
      const active=page==='batch'&&chosen(row);
      item.classList.toggle('active',active);
      link.append(status(row),literal('span',caption(row)));
      link.setAttribute('aria-current',String(active));
      link.onclick=()=>choose(latest(records.filter(r=>key(r)===k)));
      close.setAttribute('aria-label',text('关闭标签页')+' '+caption(row));
      close.onclick=()=>{
        tabs.delete(k);
        save();
        if(active)overview();else renderTabs();
      };
      item.append(link,close);
      bar.append(item);
    }
    bar.hidden=!bar.childElementCount;
    bar.querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
  }
  let leadFilter='all',chatPageLimit=20;
  function sidebar(groups){
    const list=$('sessions'),q=$('search').value.trim().toLowerCase();
    const parts=new Map();
    let totalMatched=0;
    for(const group of groups.values()){
      const r=latest(group);
      const leadId=(r.lead||'').toLowerCase();
      if(leadFilter!=='all'&&leadId!==leadFilter)continue;
      const match=group.find(x=>[x.id,x.sessionId,src(x),caption(x),x.nativeTitle,x.title].join(' ').toLowerCase().includes(q));
      if(!match)continue;
      totalMatched++;
      if(totalMatched>chatPageLimit)continue;
      const label=r.sessionId?(group.some(x=>x.status==='running')?'进行中':'最近对话'):r.desktop?'未绑定对话':'空间任务';
      if(!parts.has(label))parts.set(label,[]);
      const button=el('button','conversation');
      const title=literal('b',caption(r));
      button.title=caption(r);
      const flower=conversationFlower(group);
      button.append(status(r),title);
      if(flower)button.append(flower);
      const metaRow=el('small');
      if(vendors[leadId]){
        metaRow.append(el('span','hub-tag hub-tag-'+leadId,vendors[leadId]),' ');
      }
      const isNative=Boolean(r.desktop);
      metaRow.append(el('span','hub-tag '+(isNative?'hub-tag-native':'hub-tag-cli'),isNative?'桌面原生':'CLI 托管'),' ');
      metaRow.append(document.createTextNode([r.sessionId?text(group.length+' 个批次'):short(r),
        text(r.ambiguous?'归属待确认':names[r.status])].join(' · ')));
      button.append(metaRow);
      button.setAttribute('aria-current',String(page==='batch'&&group.some(chosen)));
      button.onclick=()=>q&&match.id!==r.id?view(match.id).catch(fail):choose(r);
      parts.get(label).push(button);
    }
    const offset=list.scrollTop;
    list.replaceChildren();
    for(const label of ['进行中','最近对话','未绑定对话','空间任务']){
      const items=parts.get(label);
      if(items)list.append(el('h4','',label+' · '+items.length),...items);
    }
    list.scrollTop=offset;
    if(!list.childElementCount)list.append(el('p','',q?'没有匹配记录':'暂无对话'));
    const moreBtn=$('hubChatsMore');
    if(moreBtn){
      moreBtn.hidden=totalMatched<=chatPageLimit;
      moreBtn.textContent='加载更多对话（已显示 '+Math.min(totalMatched,chatPageLimit)+' / '+totalMatched+'）';
    }
  }
  function stats(rows){
    const measured=rows.filter(r=>Number.isSafeInteger(r.tokens));
    const sum=measured.reduce((n,r)=>n+r.tokens,0);
    const partial=measured.length!==rows.length||measured.some(r=>r.partial);
    const total=$('totals');
    total.replaceChildren();
    const figures=[
      ['对话',new Set(rows.map(r=>r.sessionId).filter(Boolean)).size],
      ['批次',rows.length],['协作中',rows.filter(r=>r.status==='running').length],
      ['需关注',rows.filter(r=>['failed','paused'].includes(r.status)||['decision','attention','offline'].includes(mood([r]))).length],
      [partial?'已知 Token':'Token',measured.length?sum.toLocaleString():'—']
    ];
    for(const [label,value] of figures){
      const item=el('div');
      item.append(el('span','',label),el('strong','',String(value)));
      total.append(item);
    }
  }
  function duration(r){
    const ms=(r.end??(r.status==='running'?Date.now():NaN))-r.start;
    if(!Number.isFinite(ms)||ms<0)return '—';
    const s=Math.round(ms/1000);
    return (s>=3600?Math.floor(s/3600)+'h ':'')+(s>=60?Math.floor(s/60)%60+'m ':'')+s%60+'s';
  }
  function sources(rows){
    const bar=$('sources'),counts=new Map([['',rows.length]]);
    for(const row of rows){
      const id=row.desktop?row.lead:'local';
      counts.set(id,(counts.get(id)||0)+1);
    }
    if(!counts.has(source))source='';
    bar.replaceChildren();
    for(const id of ['',...Object.keys(vendors),'local']){
      if(!counts.has(id))continue;
      const b=el('button');
      b.dataset.source=id;
      b.append(el('span','',vendors[id]||(id?'空间任务':'全部来源')),el('b','',String(counts.get(id))));
      b.setAttribute('aria-pressed',String(source===id));
      b.onclick=()=>{source=id;dashboard();};
      bar.append(b);
    }
    bar.hidden=counts.size<3;
  }
  function dashboard(){
    const all=workspace.isHubView()?workspace.remoteRows:records;
    const monitor=page==='monitor',rows=monitor?all.filter(watched):all;
    $('sectionTitle').textContent=monitor?'监控中心':'空间总览';
    $('hint').textContent=monitor?'按批次查看巡检结果。选择一行可查看监控和 Dot 设置。':'查看空间中的对话和批次，回放协作或查看交付。';
    $('listTitle').textContent=monitor?'监控记录':'最近活动';
    const h=mood(rows);
    $('pulse').replaceChildren(...(h?[bunny(h,rows.find(r=>watched(r)&&r.watch.health===h).watch.tint)]:[]),el('b','',h?health[h]:'未开启监控'));
    $('pulse').hidden=monitor;
    stats(rows);
    sources(rows);
    const box=$('activityList');
    box.replaceChildren();
    const shown=rows.filter(r=>(!source||(r.desktop?r.lead:'local')===source)&&
      (!$('filter').value||r.status===$('filter').value));
    $('empty').hidden=monitor||rows.length>0;
    if(!shown.length&&$('empty').hidden)box.append(el('p','',rows.length?'没有匹配记录':'暂无监控记录'));
    for(const r of shown){
      const item=el('button','activity'),title=el('div'),badge=el('span','badge');
      badge.append(status(r),text(names[r.status]));
      const local=r.sessionId?.startsWith('workspace:');
      const heading=literal('b',local&&r.title||caption(r));
      heading.title=heading.textContent;
      const origin=local?caption(r):originOf(r);
      title.append(heading,literal('small',[origin,modes[r.mode]?text(modes[r.mode]):'',short(r)].filter(Boolean).join('  ·  ')));
      const time=el('div','when');
      time.append(literal('span',clock(r.activity||r.end||r.start)),literal('small',duration(r)));
      const usage=el('div','usage');
      usage.append(el('span','',Number.isSafeInteger(r.tokens)?(r.partial?'≥ ':'')+r.tokens.toLocaleString():'—'),el('small','','Token'));
      const note=el('span','note'),h=mood([r]);
      if(h)note.append(bunny(h,r.watch.tint),text(health[h]));
      else note.textContent=text(identity(r));
      item.append(title,time,usage,badge,note,el('span','arrow','›'));
      item.onclick=async()=>{
        try{
          await view(r.id);
          if(monitor)window.openBatchWatch(r.id);
        }catch(e){fail(e);}
      };
      box.append(item);
    }
  }
  function render(rows,state){
    const byId=new Map(rows.map(r=>[r.id,r]));
    for(const [k,entry] of [...tabs]){
      const row=byId.get(entry.id);
      if(row&&k!==key(row)){
        tabs.delete(k);
        // A newly linked standalone tab has never pinned a conversation.
        if(!tabs.has(key(row)))tabs.set(key(row),{id:row.id,follow:true});
      }
    }
    records=rows;
    lastState=state;
    if(!state)return;
    workspace.observeWatches(rows,true);
    $('recover').hidden=!state.recoverable;
    const row=rows.find(chosen);
    $('current').hidden=!rows.some(r=>!r.desktop&&r.status!=='archive');
    if(page==='batch'){
      $('info').disabled=!state.id;
      $('identity').textContent=row?[originOf(row),text(identity(row)),row.nativeTitle?text('原生标题')+' · '+row.nativeTitle:''].filter(Boolean).join(' · '):'';
      $('detailTitle').textContent=row?caption(row)+' · '+short(row):'';
      $('separate').hidden=!state.id;
      if(state.id){
        const link=$('separate');
        link.href='?id='+encodeURIComponent(state.id);
        link.onclick=()=>{
          const tab=frame.contentDocument?.querySelector('[data-tab][aria-pressed=true]')?.dataset.tab;
          link.href='?id='+encodeURIComponent(state.id)+(tab?'&tab='+encodeURIComponent(tab):'');
        };
      }
      if(row){
        const old=tabs.get(key(row));
        if(old?.id!==row.id||old.follow!==!!followSession){
          tabs.set(key(row),{id:row.id,follow:!!followSession});
          save();
        }
      }
    }
    // Keep keyboard focus and animations intact across unchanged polls.
    const signature=JSON.stringify([page,selected,currentId,followSession,rows.map(r=>[r.id,r.title,r.sessionId,r.alias,r.nativeTitle,r.ambiguous,r.recovered,r.status,r.watch?.health,r.watch?.tint,r.watch?.enabled,r.tokens,r.activity,r.end])]);
    if(signature===last)return;
    last=signature;
    $('watchCount').textContent=String(rows.filter(watched).length);
    sidebar(groupBy(rows));
    renderTabs();
    if(page!=='batch')dashboard();
  }
  function describe(project){
    if($('projectName').textContent!==(project.name||''))$('projectName').textContent=project.name||'';
    const label={free:'自由空间',folder:'文件夹',unborn:'Git 项目',git:'Git 项目'}[project.kind]||'工作空间';
    const brand=document.querySelector('.brandLabel');
    if(brand.dataset.kind!==label){brand.dataset.kind=label;brand.textContent=label;}
    $('spaceManage').hidden=!project.capabilities?.files;
    $('conversationRow').hidden=!project.id;
    $('watchOption').hidden=!project.watchAvailable;
  }
  function boot(project){
    describe(project);
    storageKey='hivantoji.workspace.'+(project.projectId||'local');
    $('navigation').onclick=()=>nav(document.body.classList.contains('navClosed'));
    $('shade').onclick=()=>nav(false);
    nav(!narrow.matches);
    narrow.onchange=()=>nav(!narrow.matches);
    indexed=!!project.index;
    $('historySettings').hidden=!indexed;
    $('nativeTitles').onchange=()=>configure({action:'titles',value:$('nativeTitles').checked}).catch(fail);
    $('rebuild').onclick=()=>configure({action:'rebuild'}).catch(fail);
    $('saveName').onclick=async()=>{
      const row=records.find(chosen);
      if(!row?.sessionId)return;
      const value=$('chatName').value.trim();
      if(indexed&&row.desktop){
        try{
          await configure({action:'alias',id:row.id,value});
          $('details').close();
        }catch(e){fail(e);}
        return;
      }
      if(value)aliases.set(row.sessionId,value);
      else aliases.delete(row.sessionId);
      try{sessionStorage.setItem(storageKey+'.aliases',JSON.stringify([...aliases]));}catch{/* Optional. */}
      translate();
      $('details').close();
    };
    $('search').oninput=()=>workspace.isHubView()?workspace.searchChats():sidebar(groupBy(records));
    $('filter').onchange=dashboard;
    $('monitor').onclick=$('pulse').onclick=()=>overview('monitor');
    $('home').onclick=()=>overview();
    $('current').onclick=()=>view('').catch(fail);
    $('recover').onclick=async()=>{
      if(!currentId||!confirm(text('确认原调度器已退出？仅整理此批次的中断状态，不启动任务。')))return;
      try{await api('recover',{id:currentId});await refresh();}catch(e){fail(e);}
    };
    $('sync').onclick=()=>{
      frame.contentDocument?.getElementById('refresh')?.click();
      refresh().catch(offline);
    };
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&narrow.matches)nav(false);});
    for(const btn of document.querySelectorAll('[data-open]'))btn.onclick=()=>openDrawer(btn.dataset.open);
    for(const dlg of document.querySelectorAll('dialog')){
      dlg.querySelector('[data-close]').onclick=()=>dlg.close();
      dlg.addEventListener('close',()=>{
        if(dlg.id==='branches')$('inventory').open=false;
        if(dlg.contains($('error')))document.body.append($('error'));
      });
      dlg.addEventListener('click',e=>{if(e.target===dlg&&e.clientX<dlg.getBoundingClientRect().left)dlg.close();});
    }
  }
  async function locate(rows){
    try{
      for(const [id,name] of JSON.parse(sessionStorage.getItem(storageKey+'.aliases')||'[]')){
        if(typeof name==='string'&&rows.some(r=>r.sessionId===id&&(!indexed||!r.desktop)))aliases.set(id,name.slice(0,36));
      }
      const saved=JSON.parse(sessionStorage.getItem(storageKey)||'[]');
      for(const entry of saved){
        const row=rows.find(r=>r.id===entry.id);
        if(row)tabs.set(key(row),{id:row.id,follow:entry.follow===true});
      }
    }catch{/* Empty, disabled, or stale storage. */}
    const id=deepLink.get('id'),session=deepLink.get('session'),tab=deepLink.get('tab');
    const row=id?rows.find(r=>r.id===id):session?latest(rows.filter(r=>r.sessionId===session)):null;
    if(row)return view(row.id,session||'',['delivery','flow','map','messages','resources','worktrees'].includes(tab)?tab:'');
    overview();
    if(id||session)error('本项目中找不到指定批次');
  }
  // The panel owns the event stream. A drawer may open before that frame loads.
  window.updateWatchGarden=id=>{
    const icon=$('watchHeadline').querySelector('.watch-bunny');
    if(!icon||icon.dataset.batch!==id)return;
    const box=frame.contentDocument?.getElementById('watch');
    const stage=box?.dataset.batch===id&&!box.hidden&&box.dataset.garden;
    if(stage)icon.dataset.garden=stage;
    else delete icon.dataset.garden;
  };
  function watch(state){
    const w=state.watch;
    $('watchButton').hidden=!state.watchAvailable||!!w?.enabled;
    const headline=$('watchHeadline');
    $('incidentLog').replaceChildren();
    if(!state.id){headline.replaceChildren();return;}
    let icon=headline.querySelector('.watch-bunny');
    if(!w?.enabled||icon?.dataset.batch!==state.id){
      headline.replaceChildren();
      if(w?.enabled){
        icon=bunny(w.health);
        icon.dataset.batch=state.id;
        headline.append(icon);
      }
      headline.append(el('b'));
    }
    if(w?.enabled){
      paintBunny(icon,w.tint);
      icon.dataset.health=w.health;
      icon.title=health[w.health];
      icon.toggleAttribute('data-record',state.status==='done'&&!w.active);
      window.updateWatchGarden(state.id);
    }
    const label=w?.manualOff?'已关闭监控，已停止识别':w?.health==='waiting'?'等待识别，可手动选择监控状态':health[w?.health];
    headline.querySelector('b').textContent=(label||'未开启监控')+' · '+short(state);
    const panel=frame.contentDocument;
    if(panel?.getElementById('watch')?.dataset.batch===state.id&&panel.getElementById('watchRecords')){
      $('incidentLog').append(panel.getElementById('watchRecords').cloneNode(true));
      return;
    }
    for(const incident of w?.incidents||[]){
      $('incidentLog').append(el('p','',[incident.at?clock(incident.at):'',incident.member,incident.code].filter(Boolean).join(' · ')));
    }
  }
  window.openBatchWatch=(id,log)=>{
    if(page==='batch'&&id===currentId){
      if(log)$('incidentLog').replaceChildren(log);
      openDrawer('watchDrawer');
    }
  };
  function error(message){
    const node=$('error');
    (document.querySelector('dialog[open]')||document.body).append(node);
    node.textContent=message;
  }
  function offline(){
    $('connection').dataset.offline='true';
    $('connection').textContent='连接中断';
  }
  async function configure(data){
    const result=await api('history-index',data);
    online(result);
    if(result.error)throw Error(text('无法更新对话索引'));
    await refresh();
  }
  function online(index){
    if(index){
      $('nativeTitles').checked=index.titles;
      $('rebuild').disabled=index.busy;
      $('scanStatus').textContent=text(index.error?'无法更新对话索引':index.busy?'正在读取本机历史':'已就绪')+
        (index.busy?' · '+index.progress:'');
      if(index.busy&&!indexState?.busy){
        const check=async()=>{
          if(!indexState?.busy)return;
          try{online((await api('workspace')).index);}catch{return;}
          if(indexState?.busy)setTimeout(check,800);
        };
        setTimeout(check,800);
      }
      indexState=index;
    }
    $('connection').dataset.offline='false';
    $('connection').textContent='已连接';
  }
  function translate(){last='';if(!workspace.isHubView())render(records,lastState);}
  function setLeadFilter(next){
    leadFilter=next||'all';
    chatPageLimit=20;
    sidebar(groupBy(records));
  }
  function loadMoreLocalChats(){
    chatPageLimit+=20;
    sidebar(groupBy(records));
  }
  return {caption,boot,describe,enter,render,translate,watch,locate,locationFor,error,offline,online,setLeadFilter,loadMoreLocalChats,getRecords:()=>records,
    dashboard,overview,switchPage,closeDrawers,openDrawer,conversationFlower,remoteRows:[],currentPage:()=>page};
})();

// --- Phase 4: Unified Single-Page Workspace <-> Project -> Chat -> Batch Controller ---
(()=>{
  let sseClientId=null,pendingSub=null;
  workspace.connectEvents=events=>events.addEventListener('ready',e=>{
    try{
      sseClientId=JSON.parse(e.data).clientId||null;
      if(pendingSub&&sseClientId)subscribeSse(pendingSub.scope,pendingSub.projectId);
    }catch{}
  });

  const controllers=new Map();
  function abortSlot(slot){
    const prev=controllers.get(slot);
    if(prev)prev.abort();
    const ctrl=new AbortController();
    controllers.set(slot,ctrl);
    return ctrl.signal;
  }
  function abortAllInFlight(){
    for(const ctrl of controllers.values())ctrl.abort();
    controllers.clear();
  }

  async function hubFetch(path,data,slot){
    const signal=slot?abortSlot(slot):undefined;
    const init=data!==undefined
      ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal}
      : {signal};
    try{
      const res=await fetch(path,init);
      const body=await res.json();
      signal?.throwIfAborted();
      if(!res.ok)throw Error(body.error||'请求失败');
      return body;
    }finally{
      if(slot&&controllers.get(slot)?.signal===signal)controllers.delete(slot);
    }
  }

  async function localReply(payload,onDelta){
    const stop=$('stopLocalReply'),ctrl=new AbortController();
    stop.hidden=false;
    const cancel=()=>ctrl.abort();
    stop.onclick=cancel;
    try{
      const r=await fetch('hub/chat-reply',{method:'POST',body:JSON.stringify(payload),signal:ctrl.signal,
        headers:{'Content-Type':'application/json',Accept:'application/x-ndjson'}});
      if(!r.headers.get('content-type')?.startsWith('application/x-ndjson')){
        const body=await r.json();
        if(!r.ok)throw Error(body.error);
        return body;
      }
      let buf='';
      for await(const chunk of r.body.pipeThrough(new TextDecoderStream())){
        const lines=(buf+chunk).split('\n');
        buf=lines.pop();
        for(const line of lines){
          const item=JSON.parse(line);
          if(item.result){
            if(item.status>=400)throw Error(item.result.error);
            return item.result;
          }
          if(item.delta)onDelta(item.delta);
        }
      }
      throw Error('本机模型流式回复中断或不完整');
    }finally{if(stop.onclick===cancel){stop.hidden=true;stop.onclick=null;}}
  }

  async function subscribeSse(scope,projectId){
    pendingSub={scope,projectId:projectId||null};
    if(!sseClientId)return;
    try{
      await fetch('events/subscribe',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({clientId:sseClientId,scope,projectId:projectId||null})
      });
    }catch{}
  }

  const mk=(tag,cls='',txt='')=>{
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(txt)n.textContent=txt;
    return n;
  };
  const LEAD_OPTIONS=[['all','全部'],['codex','Codex'],['antigravity','Antigravity'],['deepseek','DeepSeek'],['workbuddy','WorkBuddy'],['kimi','Kimi Code'],['opencode','OpenCode'],['local','本机模型']];
  const SCOPE_OPTIONS=[['','全部'],['projects','项目'],['chats','对话'],['tasks','批次'],['spaces','自由空间'],['artifacts','产物'],['external','外部源']];

  let viewMode='project'; // 'workspace' | 'project'
  let serverProjectId=null;
  let localProject=null;
  let activeProjectId=null;
  let activeProjectName='';
  let activeChat=null; // {chatId, origin, lead, nativeSessionId, title, continuedFromNative}
  let batchSubView='panel'; // 'chat' | 'panel'
  let skeletonData=null;
  let remoteChats=[];
  let remoteChatsLimit=20;
  let remoteChatsHasMore=false;
  let remoteLeadFilter='all';
  let searchScope='';
  let searchTimer=null;
  let bunnyTarget=null; // {projectId, groupId}
  let sidebarGroupMode=false;
  const selectedGroupMembers=new Map(); // `${type}:${key}` -> {type, key, name}
  const collapsedGroups=new Set(),filteredCollapsed=new Set(),editingGroups=new Set();
  const unlockedNativeChats=new Set();

  function renderInlineMd(parent,text){
    const re=/(`[^`\n]+`|\*\*[^*\n]+\*\*|~~[^~\n]+~~|\*[^*\n]+\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
    let last=0,m;
    while((m=re.exec(text))!==null){
      if(m.index>last)parent.append(document.createTextNode(text.slice(last,m.index)));
      const tok=m[0];
      if(tok.startsWith('`')){
        parent.append(mk('code','',tok.slice(1,-1)));
      }else if(tok.startsWith('**')){
        parent.append(mk('strong','',tok.slice(2,-2)));
      }else if(tok.startsWith('~~')){
        parent.append(mk('del','',tok.slice(2,-2)));
      }else if(tok.startsWith('*')){
        parent.append(mk('em','',tok.slice(1,-1)));
      }else if(m[2]&&m[3]){
        const a=mk('a','',m[2]);
        a.href=m[3];
        a.target='_blank';
        a.rel='noopener noreferrer';
        parent.append(a);
      }
      last=m.index+tok.length;
    }
    if(last<text.length)parent.append(document.createTextNode(text.slice(last)));
  }

  function renderRichText(container,raw){
    container.classList.add('chat-msg-body');
    const lines=String(raw||'').replace(/\r\n?/g,'\n').split('\n');
    let i=0;
    while(i<lines.length){
      const line=lines[i];
      // Fenced code block
      const fence=/^```([a-zA-Z0-9_+-]*)\s*$/.exec(line);
      if(fence){
        const codeLines=[];
        i++;
        while(i<lines.length&&!/^```\s*$/.test(lines[i])){codeLines.push(lines[i]);i++;}
        if(i<lines.length)i++;
        const pre=mk('pre');
        const code=mk('code','',codeLines.join('\n'));
        if(fence[1])code.dataset.lang=fence[1];
        pre.append(code);
        container.append(pre);
        continue;
      }
      // Blank line
      if(!line.trim()){i++;continue;}
      // Horizontal rule
      if(/^(?:---+|\*\*\*+|___+)\s*$/.test(line)){
        container.append(document.createElement('hr'));
        i++;
        continue;
      }
      // Headings # - ####
      const hd=/^(#{1,4})\s+(.+)$/.exec(line);
      if(hd){
        const h=mk('h'+Math.min(4,hd[1].length+1));
        renderInlineMd(h,hd[2].trim());
        container.append(h);
        i++;
        continue;
      }
      // Markdown table
      if(line.includes('|')&&i+1<lines.length&&/^\s*\|?\s*:?-{2,}:?(?:\s*\|\s*:?-{2,}:?)+\s*\|?\s*$/.test(lines[i+1])){
        const parseRow=r=>r.trim().replace(/^\|/,'').replace(/\|$/,'').split('|').map(c=>c.trim());
        const tbl=mk('table','chat-md-table');
        const thead=document.createElement('thead');
        const trH=document.createElement('tr');
        for(const cell of parseRow(line)){
          const th=document.createElement('th');
          renderInlineMd(th,cell);
          trH.append(th);
        }
        thead.append(trH);
        tbl.append(thead);
        const tbody=document.createElement('tbody');
        i+=2;
        while(i<lines.length&&lines[i].includes('|')&&lines[i].trim()){
          const tr=document.createElement('tr');
          for(const cell of parseRow(lines[i])){
            const td=document.createElement('td');
            renderInlineMd(td,cell);
            tr.append(td);
          }
          tbody.append(tr);
          i++;
        }
        tbl.append(tbody);
        container.append(tbl);
        continue;
      }
      // Blockquote
      if(/^>\s?/.test(line)){
        const bq=document.createElement('blockquote');
        const bqLines=[];
        while(i<lines.length&&/^>\s?/.test(lines[i])){bqLines.push(lines[i].replace(/^>\s?/,''));i++;}
        renderInlineMd(bq,bqLines.join('\n'));
        container.append(bq);
        continue;
      }
      // Unordered list
      if(/^\s*[-*+]\s+/.test(line)){
        const ul=document.createElement('ul');
        while(i<lines.length&&/^\s*[-*+]\s+/.test(lines[i])){
          const li=document.createElement('li');
          renderInlineMd(li,lines[i].replace(/^\s*[-*+]\s+/,''));
          ul.append(li);
          i++;
        }
        container.append(ul);
        continue;
      }
      // Ordered list
      if(/^\s*\d+\.\s+/.test(line)){
        const ol=document.createElement('ol');
        while(i<lines.length&&/^\s*\d+\.\s+/.test(lines[i])){
          const li=document.createElement('li');
          renderInlineMd(li,lines[i].replace(/^\s*\d+\.\s+/,''));
          ol.append(li);
          i++;
        }
        container.append(ol);
        continue;
      }
      // Paragraph
      const pLines=[line];
      i++;
      while(i<lines.length&&lines[i].trim()&&!/^(?:```|#{1,4}\s|>\s?|\s*[-*+]\s+|\s*\d+\.\s+|(?:---+|\*\*\*+)\s*$)/.test(lines[i])){
        pLines.push(lines[i]);
        i++;
      }
      const p=document.createElement('p');
      pLines.forEach((pl,idx)=>{
        if(idx>0)p.append(document.createElement('br'));
        renderInlineMd(p,pl);
      });
      container.append(p);
    }
  }

  function updateComposerVisibility(chat){
    const isNative=Boolean(chat&&chat.origin==='native'&&!chat.continuedFromNative);
    const isNativeUnlocked=isNative&&unlockedNativeChats.has(chat.chatId);
    const isNativeLocked=isNative&&!isNativeUnlocked;
    const nativeBar=$('nativeContinueBar'),form=$('chatReplyForm'),openBtn=$('openNativeClientBtn'),st=$('nativeContinueStatus'),cancelBtn=$('cancelNativeReplyBtn');
    if(nativeBar)nativeBar.hidden=!isNativeLocked;
    if(form)form.hidden=!chat||isNativeLocked;
    if(cancelBtn)cancelBtn.hidden=!isNativeUnlocked;
    if(openBtn&&chat){
      const label=chat.leadLabel||({codex:'Codex',antigravity:'Antigravity',deepseek:'DeepSeek',workbuddy:'WorkBuddy',kimi:'Kimi Code',opencode:'OpenCode'})[chat.lead]||chat.lead||'客户端';
      openBtn.textContent='打开 '+label;
    }
    if(st)st.textContent='';
  }

  function $(id){return document.getElementById(id);}

  function updateBreadcrumb(){
    const sep=$('crumbSep'),switcher=$('projectSwitcherBtn'),nameEl=$('projectName');
    const inWs=viewMode==='workspace';
    if(sep)sep.hidden=inWs;
    if(switcher)switcher.hidden=inWs;
    const group=$('crumbGroup');
    const parents=inWs?[]:(skeletonData?.groups||[]).filter(g=>g.members.some(m=>m.id===activeProjectId));
    group.hidden=!parents.length;
    group.textContent=group.title=parents.map(g=>g.name).join(' · ');
    if(nameEl&&activeProjectName)nameEl.textContent=activeProjectName;
  }

  function renderLeadFilters(){
    const bar=$('leadFilterBar');
    if(!bar)return;
    bar.replaceChildren();
    for(const [id,label] of LEAD_OPTIONS){
      const btn=mk('button','',label);
      btn.type='button';
      btn.setAttribute('aria-pressed',String(remoteLeadFilter===id));
      btn.onclick=()=>{
        remoteLeadFilter=id;
        renderLeadFilters();
        if(activeProjectId&&activeProjectId===serverProjectId){
          workspace.setLeadFilter(id);
        }else if(activeProjectId){
          workspace.searchChats();
        }
      };
      bar.append(btn);
    }
  }

  const BUNNY_HEALTH_MAP={running:'normal','needs-decision':'decision',error:'attention',disconnected:'offline',done:'done',idle:'paused'};
  const STATUS_ZH={idle:'待命',running:'协作中',done:'已汇总',failed:'执行失败',stop:'已取消',paused:'已暂停',archive:'只读快照',needs_input:'等待决策'};

  function animatedProjectBunny(seed,bunnyData){
    const wrap=mk('span','watch-bunny project-bunny');
    const {hash,tint}=companionTint(seed);
    for(let i=0;i<5;i++)wrap.style.setProperty('--bunny-'+i,tint[i]);
    // Give adjacent companions independent timing, stable across Hub refreshes.
    wrap.style.setProperty('--phase',-(hash%9600)+'ms');
    const st=bunnyData?.status||'idle';
    wrap.dataset.health=BUNNY_HEALTH_MAP[st]||'paused';
    const tpl=$('watchBunny');
    if(tpl?.content)wrap.append(tpl.content.cloneNode(true));
    wrap.title=(bunnyData?.label||'空闲')+(bunnyData?.badgeCount?' · '+bunnyData.badgeCount:'');
    return wrap;
  }

  function updateTopBunnyButton(){
    const btn=$('projectBunnyBtn');
    if(!btn)return;
    let companion=$('sidebarBunny');
    if(viewMode==='workspace'||!activeProjectId){
      btn.hidden=true;
      if(companion)companion.hidden=true;
      return;
    }
    btn.hidden=false;
    const proj=(skeletonData?.projects||[]).find(p=>p.id===activeProjectId)||(skeletonData?.spaces||[]).find(s=>s.id===activeProjectId);
    const label=activeProjectName||proj?.name||'项目';
    const observed=activeBunnyStatus();
    const bunny=observed||proj?.bunny;
    if(!companion){
      companion=mk('button');
      companion.type='button';
      companion.id='sidebarBunny';
      companion.onclick=()=>openProjectBunny({projectId:activeProjectId,name:activeProjectName});
      $('backToWorkspace').after(companion);
    }
    companion.hidden=false;
    const parent=skeletonData?.groups?.find(g=>g.members.some(m=>m.id===activeProjectId));
    const signature=JSON.stringify([activeProjectId,label,parent?.id,parent?.name,bunny?.status,bunny?.label,bunny?.badgeCount]);
    if(companion.bunnyKey===signature)return;
    companion.bunnyKey=signature;
    const copy=mk('span','bunny-caption');
    if(parent){
      companion.style.setProperty('--group-color',groupColor(parent.id));
      copy.append(mk('small','project-parent',$('crumbGroup').textContent));
    }else companion.style.removeProperty('--group-color');
    copy.append(mk('b','',label),mk('small','',bunny?.label||'空闲'));
    companion.replaceChildren(animatedProjectBunny(activeProjectId,bunny),copy,mk('span','bunny-more','›'));
    companion.title='查看项目简报';
    btn.replaceChildren(animatedProjectBunny(activeProjectId,bunny),mk('span','',label+' · 小兔'));
    btn.title=label+' · 项目小兔监控与汇报';
  }

  // Store only status values and opaque routing ids for this view. The notice
  // never reads titles, paths, incident messages, chat content or Dot feeds.
  const bunnyStates={
    attention:['error','需要关注','error'],offline:['disconnected','监控连接中断','disconnected'],
    decision:['needs-decision','等待决策','needsDecision'],normal:['running','进行中','running'],
    done:['done','批次完成','done'],paused:['idle','已暂停','idle']
  };
  const noticePriority=['attention','offline','decision','done'];
  const watchHealth=new Map(),projectSignals=new Map();
  let fullWatchSnapshot=false;
  let currentNotice,pendingNotice,noticeTimer,hideTimer,nextNoticeAt=0;
  function activeBunnyStatus(){
    if(!watchHealth.size)return fullWatchSnapshot?{status:'idle',label:'空闲'}:undefined;
    const moods=new Set(watchHealth.values());
    for(const [health,[status,label]] of Object.entries(bunnyStates)){
      if(moods.has(health))return {status,label};
    }
  }
  function dismissNotice(){
    clearTimeout(hideTimer);
    currentNotice=null;
    $('bunnyNotice')?.remove();
    scheduleNotice();
  }
  function scheduleNotice(){
    clearTimeout(noticeTimer);
    if(!pendingNotice||currentNotice||document.hidden||document.querySelector('dialog[open]'))return;
    noticeTimer=setTimeout(showNotice,Math.max(0,nextNoticeAt-Date.now()));
  }
  function showNotice(){
    if(currentNotice||!pendingNotice||document.hidden||document.querySelector('dialog[open]'))return;
    const notice=currentNotice=pendingNotice;
    pendingNotice=null;
    nextNoticeAt=Date.now()+8000;
    const {pid,runId,health}=notice;
    const [status,label]=bunnyStates[health];
    const card=mk('div','bunny-notice');
    card.id='bunnyNotice';
    card.dataset.health=health;
    const copy=mk('div','bunny-notice-copy');
    copy.setAttribute('role','status');
    copy.setAttribute('aria-atomic','true');
    copy.append(mk('small','','项目小兔提醒'),mk('strong','',label));
    const open=mk('button','bunny-notice-open',runId?'查看监控':'查看项目简报');
    const close=mk('button','bunny-notice-close','×');
    open.type=close.type='button';
    close.setAttribute('aria-label','关闭提醒');
    close.onclick=dismissNotice;
    open.onclick=async()=>{
      dismissNotice();
      if(!runId)return openProjectBunny({projectId:pid});
      if(activeProjectId!==pid)return;
      try{
        await view(runId);
        if(activeProjectId===pid)window.openBatchWatch(runId);
      }catch(e){handleError(e);}
    };
    card.append(animatedProjectBunny(pid,{status,label}),copy,open,close);
    document.body.append(card);
    const expire=()=>{
      clearTimeout(hideTimer);
      if(!card.matches(':hover,:focus-within'))hideTimer=setTimeout(dismissNotice,14000);
    };
    card.onmouseenter=card.onfocusin=()=>clearTimeout(hideTimer);
    card.onmouseleave=expire;
    card.onfocusout=()=>queueMicrotask(()=>{if(card.isConnected)expire();});
    expire();
  }
  function queueNotice(pid,health,runId){
    const rank=noticePriority.indexOf(health);
    if(rank<0||pendingNotice&&noticePriority.indexOf(pendingNotice.health)<rank)return;
    pendingNotice={pid,health,runId};
    scheduleNotice();
  }
  function dropNotices(matches){
    if(pendingNotice&&matches(pendingNotice))pendingNotice=null;
    if(currentNotice&&matches(currentNotice))dismissNotice();
  }
  document.addEventListener('visibilitychange',scheduleNotice);
  document.addEventListener('close',scheduleNotice,true);
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&currentNotice&&!document.querySelector('dialog[open]'))dismissNotice();
  });

  // Snapshot one baseline per navigation. Count increases still trigger a
  // notice when a more severe existing incident masks the project's new mood.
  function observeProjectBunnies(data){
    if(viewMode!=='workspace')return;
    const seen=new Set();
    for(const {id,archived,bunny} of [...(data.projects||[]),...(data.spaces||[])]){
      if(archived||!bunny?.noticeCounts)continue;
      seen.add(id);
      const prev=projectSignals.get(id);
      projectSignals.set(id,{noticeCounts:bunny.noticeCounts,counts:bunny.counts});
      if(!prev)continue;
      for(const h of noticePriority){
        const count=bunny.noticeCounts[h],metric=bunnyStates[h][2];
        if(!count)dropNotices(n=>n.pid===id&&n.health===h);
        else if(count>prev.noticeCounts[h]&&bunny.counts[metric]>prev.counts[metric])queueNotice(id,h);
      }
    }
    for(const id of projectSignals.keys())if(!seen.has(id))projectSignals.delete(id);
    dropNotices(n=>!seen.has(n.pid));
  }
  workspace.observeWatches=(rows,replace=false)=>{
    if(!activeProjectId||viewMode!=='project')return;
    const previous=replace?new Map(watchHealth):watchHealth;
    if(replace){
      watchHealth.clear();
      fullWatchSnapshot=true;
    }
    for(const {id,watch:w} of rows){
      if(!id)continue;
      const before=previous.get(id);
      if(!w?.enabled||!Object.hasOwn(bunnyStates,w.health)){
        watchHealth.delete(id);
        continue;
      }
      watchHealth.set(id,w.health);
      if(w.muted||w.bunnyNotice===false)dropNotices(n=>n.runId===id);
      else if(before&&before!==w.health)queueNotice(activeProjectId,w.health,id);
    }
    dropNotices(n=>watchHealth.get(n.runId)!==n.health);
    if(fullWatchSnapshot)$('watchCount').textContent=String(watchHealth.size);
    updateTopBunnyButton();
  };

  function bunnyBadge(b,onClick){
    const badge=mk('button','bunny-badge');
    badge.type='button';
    const st=b?.status||'idle';
    badge.dataset.status=st;
    badge.textContent=(b?.label||'空闲')+(b?.badgeCount?' · '+b.badgeCount:'');
    badge.title='项目小兔（0 Token）· 点击查看简报';
    if(onClick){
      badge.onclick=e=>{e.stopPropagation();onClick();};
    }
    return badge;
  }

  // Group membership is visual. Every destination remains an individual,
  // authorized project/space. An item can belong to more than one group.
  function projectSections(data){
    const items=[...(data.projects||[]),...(data.spaces||[])].filter(t=>!t.archived);
    const byId=new Map(items.map(t=>[t.id,t]));
    const grouped=new Set();
    const groups=(data.groups||[]).map(g=>{
      const children=g.members.map(m=>byId.get(m.id)).filter(Boolean);
      for(const child of children)grouped.add(child.id);
      return {...g,children};
    });
    const loose=items.filter(t=>!grouped.has(t.id));
    return {groups,loose,items};
  }
  const groupColor=id=>companionTint(id).tint[1];
  function groupBlock(g,cls){
    const block=mk('section','hub-group-wrap '+cls);
    block.dataset.group=g.id;
    block.setAttribute('aria-label',g.name);
    block.style.setProperty('--group-color',groupColor(g.id));
    return block;
  }
  const itemKind=t=>t.kind==='free'?'自由空间':t.kind==='git'?'Git 项目':'文件夹';
  const groupMember=t=>({type:t.kind==='free'?'space':'project',key:t.kind==='free'?t.id:t.root,name:t.name});

  function renderSwitcherMenu(sections){
    const menu=$('projectSwitcherMenu');
    if(!menu||!skeletonData)return;
    menu.replaceChildren();
    const wsBtn=mk('button','','🏠 总控工作台');
    wsBtn.type='button';
    wsBtn.setAttribute('aria-selected',String(viewMode==='workspace'));
    wsBtn.onclick=()=>{menu.hidden=true;enterWorkspaceView();};
    menu.append(wsBtn);

    const {groups,loose}=sections||projectSections(skeletonData);
    const addTarget=(parent,t)=>{
      const b=mk('button');
      b.type='button';
      b.setAttribute('aria-selected',String(viewMode==='project'&&activeProjectId===t.id));
      b.append(mk('span','',t.name),mk('small','',itemKind(t)));
      b.onclick=()=>{menu.hidden=true;enterProjectView(t.id,t.name);};
      parent.append(b);
    };
    for(const g of groups){
      const section=groupBlock(g,'switcher-group');
      section.append(mk('h4','',g.name));
      for(const t of g.children)addTarget(section,t);
      menu.append(section);
    }
    if(loose.length)menu.append(mk('h4','',groups.length?'未分组':'项目与空间'));
    for(const t of loose)addTarget(menu,t);
  }

  function renderWorkspaceSkeleton(data){
    skeletonData=data;
    const sections=projectSections(data),{groups,loose,items}=sections;
    const picker=$('quickProject'),selection=picker.value;
    const option=t=>new Option(t.name,t.id);
    picker.replaceChildren(new Option(window.hivantojiLanguage.text('新建自由空间'),''));
    for(const g of groups){
      if(!g.children.length)continue;
      const bucket=mk('optgroup');
      bucket.label=g.name;
      bucket.append(...g.children.map(option));
      picker.append(bucket);
    }
    if(groups.length&&loose.length){
      const bucket=mk('optgroup');
      bucket.label=window.hivantojiLanguage.text('未分组');
      bucket.append(...loose.map(option));
      picker.append(bucket);
    }else picker.append(...loose.map(option));
    if(items.some(t=>t.id===selection))picker.value=selection;
    renderSwitcherMenu(sections);
    updateBreadcrumb();

    // Pending decisions badge & rollup bar
    const pending=data.pendingDecisions||[];
    const badge=$('pendingDecisionsBadge');
    if(badge){
      badge.hidden=!pending.length;
      badge.textContent='⚠ 待决策 · '+pending.length;
    }
    const bar=$('pendingDecisionsBar');
    if(bar){
      bar.hidden=!pending.length;
      bar.replaceChildren();
      if(pending.length){
        bar.append(mk('strong','','⚠ 等待决策 ('+pending.length+')'));
        for(const item of pending.slice(0,8)){
          const row=mk('div','hub-banner-row');
          row.append(mk('span','',(item.projectName||item.projectId)+' · '+(item.lead||'')+' · '+item.summary));
          const go=mk('button','','前往处理');
          go.type='button';
          go.onclick=()=>enterProjectView(item.projectId,item.projectName,{runId:item.runId});
          row.append(go);
          bar.append(row);
        }
      }
    }

    // Sidebar and overview use the same membership and colour.
    const side=$('hubProjectList');
    const q=($('hubSidebarSearch')?.value||'').trim().toLowerCase();
    const groupBar=$('sidebarGroupBar'),groupHint=$('sidebarGroupHint');
    if(groupBar)groupBar.hidden=!sidebarGroupMode;
    if(groupHint){
      groupHint.textContent=selectedGroupMembers.size>=2
        ?`已选 ${selectedGroupMembers.size} 项，输入组名后点击「合并为组」`
        :`勾选 2 个及以上项目/空间合并为组（已选 ${selectedGroupMembers.size} 项）`;
    }
    const wireDraggableMember=(node,member)=>{
      const memId=`${member.type}:${member.key}`;
      node.draggable=!sidebarGroupMode;
      node.addEventListener('dragstart',e=>{
        e.dataTransfer.setData('application/x-hivantoji-member',JSON.stringify(member));
        e.dataTransfer.effectAllowed='move';
      });
      node.addEventListener('dragover',e=>{
        if(!node.closest('.hub-group-wrap')&&e.dataTransfer.types.includes('application/x-hivantoji-member')){
          e.preventDefault();
          node.classList.add('is-drop-target');
        }
      });
      node.addEventListener('dragleave',()=>node.classList.remove('is-drop-target'));
      node.addEventListener('drop',e=>{
        node.classList.remove('is-drop-target');
        if(node.closest('.hub-group-wrap'))return;
        const raw=e.dataTransfer.getData('application/x-hivantoji-member');
        if(!raw)return;
        e.preventDefault();
        try{
          const dragged=JSON.parse(raw);
          const dragId=`${dragged.type}:${dragged.key}`;
          if(dragId===memId)return;
          sidebarGroupMode=true;
          selectedGroupMembers.clear();
          selectedGroupMembers.set(dragId,dragged);
          selectedGroupMembers.set(memId,member);
          if(skeletonData)renderWorkspaceSkeleton(skeletonData);
          $('sidebarGroupName')?.focus();
        }catch{}
      });
    };
    function allowMemberDrop(wrap,g){
      wrap.addEventListener('dragover',e=>{
        if(e.dataTransfer.types.includes('application/x-hivantoji-member')){
          e.preventDefault();wrap.classList.add('is-drop-target');
        }
      });
      wrap.addEventListener('dragleave',()=>wrap.classList.remove('is-drop-target'));
      wrap.addEventListener('drop',async e=>{
        wrap.classList.remove('is-drop-target');
        const raw=e.dataTransfer.getData('application/x-hivantoji-member');
        if(!raw)return;
        e.preventDefault();
        try{
          const {type,key}=JSON.parse(raw);
          await hubFetch('hub/groups',{action:'add-member',id:g.id,member:{type,key}});
          collapsedGroups.delete(g.id);
          filteredCollapsed.delete(g.id);
          await loadWorkspaceSkeleton();
        }catch(err){workspace.error(err.message);}
      });
    }
    const buildMemberItem=(member,id,name,subLabel,bunnyData)=>{
      const memId=`${member.type}:${member.key}`;
      const item=mk('button','hub-side-item'+(sidebarGroupMode?' is-pick-mode':''));
      item.type='button';
      if(sidebarGroupMode){
        const cb=mk('input','hub-side-check');
        cb.type='checkbox';
        cb.checked=selectedGroupMembers.has(memId);
        cb.onclick=e=>e.stopPropagation();
        cb.onchange=()=>{
          if(cb.checked)selectedGroupMembers.set(memId,member);
          else selectedGroupMembers.delete(memId);
          if(skeletonData)renderWorkspaceSkeleton(skeletonData);
        };
        item.append(cb);
      }
      item.append(
        animatedProjectBunny(id,bunnyData),
        mk('b','',name),
        bunnyBadge(bunnyData,()=>openProjectBunny({projectId:id,name})),
        mk('small','',subLabel)
      );
      item.onclick=()=>{
        if(sidebarGroupMode){
          if(selectedGroupMembers.has(memId))selectedGroupMembers.delete(memId);
          else selectedGroupMembers.set(memId,member);
          if(skeletonData)renderWorkspaceSkeleton(skeletonData);
        }else{
          enterProjectView(id,name);
        }
      };
      wireDraggableMember(item,member);
      return item;
    };

    if(side){
      side.replaceChildren();
      const matches=t=>!q||t.name.toLowerCase().includes(q);
      const archivedProjects=(data.projects||[]).filter(p=>p.archived&&matches(p));
      const memberItem=t=>buildMemberItem(groupMember(t),t.id,t.name,itemKind(t),t.bunny);
      if(items.length||groups.length){
        const head=mk('div','hub-side-head');
        head.append(mk('h4','','项目与空间 · '+items.length));
        const grpBtn=mk('button','',sidebarGroupMode?'完成':'分组');
        grpBtn.type='button';
        grpBtn.setAttribute('aria-pressed',String(sidebarGroupMode));
        grpBtn.onclick=()=>{
          sidebarGroupMode=!sidebarGroupMode;
          filteredCollapsed.clear();
          if(!sidebarGroupMode)selectedGroupMembers.clear();
          renderWorkspaceSkeleton(data);
        };
        head.append(grpBtn);
        side.append(head);
      }
      for(const g of groups){
        const children=matches(g)?g.children:g.children.filter(matches);
        if(!matches(g)&&!children.length)continue;
        const wrap=groupBlock(g,'sidebar-cluster');
        const collapsed=q||sidebarGroupMode?filteredCollapsed:collapsedGroups;
        const isOpen=!collapsed.has(g.id);
        const header=mk('div','hub-group-row'),toggle=mk('button','group-toggle');
        toggle.type='button';
        toggle.setAttribute('aria-expanded',String(isOpen));
        toggle.append(mk('span','',isOpen?'▾':'▸'),mk('b','',g.name),mk('small','',String(children.length)));
        toggle.onclick=()=>{
          if(isOpen)collapsed.add(g.id);else collapsed.delete(g.id);
          renderWorkspaceSkeleton(data);
        };
        header.append(toggle,bunnyBadge(g.bunny,()=>openProjectBunny({groupId:g.id,name:g.name})));
        wrap.append(header);
        if(isOpen){
          for(const t of children)wrap.append(memberItem(t));
          if(!children.length)wrap.append(mk('small','group-empty','拖入项目或空间'));
        }
        allowMemberDrop(wrap,g);
        side.append(wrap);
      }
      const standalone=loose.filter(matches);
      if(standalone.length&&groups.length)side.append(mk('h4','','未分组'));
      for(const t of standalone)side.append(memberItem(t));
      if(q&&!side.querySelector('.hub-side-item,.hub-group-wrap')&&!archivedProjects.length)
        side.append(mk('p','','无匹配结果'));
      if(archivedProjects.length){
        const det=mk('details');
        det.append(mk('summary','','已归档 ('+archivedProjects.length+')'));
        for(const p of archivedProjects){
          const item=mk('button','hub-side-item');
          item.type='button';
          item.append(mk('b','',p.name),bunnyBadge(p.bunny));
          item.onclick=()=>enterProjectView(p.id,p.name);
          det.append(item);
        }
        side.append(det);
      }
      if(!side.childElementCount)side.append(mk('p','','暂无项目，点击下方新建或导入'));
    }

    // Main workspace cards
    const grid=$('workspaceCards');
    if(grid){
      grid.replaceChildren();
      async function editGroup(g,action,extra={}){
        try{
          await hubFetch('hub/groups',{action,id:g.id,...extra});
          if(action==='delete'){collapsedGroups.delete(g.id);editingGroups.delete(g.id);}
          await loadWorkspaceSkeleton();
        }catch(err){workspace.error(err.message);}
      }
      function memberCard(t,g){
        const card=mk('div','hub-card');
        card.tabIndex=0;
        const head=mk('div','hub-card-head');
        const title=mk('div','hub-card-title');
        title.append(mk('b','',t.name),mk('small','',t.kind==='free'?'自由空间 · 策略 '+(t.policy||'auto'):itemKind(t)));
        head.append(animatedProjectBunny(t.id,t.bunny),title,bunnyBadge(t.bunny,()=>openProjectBunny({projectId:t.id,name:t.name})));
        const meta=mk('div','hub-card-meta');
        for(const lead of (t.bunny?.leads||[]))meta.append(mk('span','hub-tag hub-tag-'+lead,lead));
        if(g){
          const remove=mk('button','hub-group-remove','移出');
          remove.type='button';
          remove.title='将 '+t.name+' 移出组';
          remove.onclick=e=>{
            e.stopPropagation();
            const {type,key}=groupMember(t);
            editGroup(g,'remove-member',{member:{type,key}});
          };
          meta.append(remove);
        }
        card.append(head,meta);
        card.onclick=()=>enterProjectView(t.id,t.name);
        card.onkeydown=e=>{
          if(e.target===card&&(e.key==='Enter'||e.key===' ')){e.preventDefault();card.click();}
        };
        return card;
      }
      for(const g of groups){
        const block=groupBlock(g,'workspace-cluster');
        allowMemberDrop(block,g);
        const header=mk('div','cluster-heading');
        const name=mk('button','cluster-name',g.name);
        name.type='button';
        name.onclick=()=>openProjectBunny({groupId:g.id,name:g.name});
        const manage=mk('button','cluster-manage','管理');
        manage.type='button';
        const actions=mk('div','hub-group-actions');
        const rename=mk('button','','重命名'),dissolve=mk('button','hub-group-dissolve','解散组');
        rename.type=dissolve.type='button';
        rename.onclick=()=>{
          const next=prompt('输入新的组名',g.name)?.trim();
          if(next&&next!==g.name)editGroup(g,'rename',{name:next});
        };
        dissolve.onclick=()=>{
          if(confirm('确认解散组「'+g.name+'」？（不会删除任何项目或文件）'))editGroup(g,'delete');
        };
        actions.append(rename,dissolve);
        const setEditing=value=>{
          block.classList.toggle('editing',value);
          manage.setAttribute('aria-expanded',String(value));
          manage.textContent=value?'完成':'管理';
          actions.hidden=!value;
        };
        setEditing(editingGroups.has(g.id));
        manage.onclick=()=>{
          if(editingGroups.has(g.id))editingGroups.delete(g.id);else editingGroups.add(g.id);
          setEditing(editingGroups.has(g.id));
        };
        header.append(name,mk('span','group-count',String(g.children.length)),bunnyBadge(g.bunny,name.onclick),manage);
        const body=mk('div','hub-card-grid');
        for(const child of g.children)body.append(memberCard(child,g));
        if(!g.children.length)body.append(mk('small','group-empty','从左侧拖入项目或空间'));
        block.append(header,actions,body);
        grid.append(block);
      }
      if(groups.length&&loose.length)grid.append(mk('h3','loose-heading','未分组'));
      for(const t of loose)grid.append(memberCard(t));
    }
    updateTopBunnyButton();

    if(data.quotas?.items?.length)renderQuotas(data.quotas);
  }

  function renderSuggestions(list){
    const banner=$('groupSuggestionsBanner');
    if(!banner)return;
    banner.replaceChildren();
    if(!list?.length){banner.hidden=true;return;}
    banner.hidden=false;
    banner.append(mk('strong','','发现可能关联的项目（弱信号建议，需您确认归组）'));
    for(const sug of list.slice(0,5)){
      const row=mk('div','hub-banner-row');
      const names=(sug.members||[]).map(m=>m.name||m.key).join(' + ');
      const reasons=(sug.signals||[]).map(s=>s.type).join(', ');
      row.append(mk('span','','建议归组「'+sug.suggestedName+'」：'+names+'（依据：'+reasons+'）'));
      const actions=mk('div','row');
      const confirmBtn=mk('button','','确认归组');
      confirmBtn.type='button';
      confirmBtn.onclick=async()=>{
        confirmBtn.disabled=true;
        try{
          await hubFetch('hub/groups',{action:'confirm-suggestion',suggestion:sug});
          await loadWorkspaceSkeleton();
          loadSuggestionsLazy();
        }catch(e){workspace.error(e.message);}
        finally{confirmBtn.disabled=false;}
      };
      const ignoreBtn=mk('button','','暂不');
      ignoreBtn.type='button';
      ignoreBtn.onclick=()=>{row.remove();if(banner.children.length<=1)banner.hidden=true;};
      actions.append(confirmBtn,ignoreBtn);
      row.append(actions);
      banner.append(row);
    }
  }

  function renderQuotas(qData){
    const grid=$('quotaGrid'),ts=$('quotaUpdatedAt');
    if(!grid)return;
    grid.replaceChildren();
    if(ts)ts.textContent=qData?.updatedAt?('更新于 '+new Date(qData.updatedAt).toLocaleTimeString()+(qData.cached?'（5 分钟缓存）':'')):'正在读取…';
    const items=Array.isArray(qData?.items)?qData.items:[];
    if(!items.length){
      grid.append(mk('small','hub-quota-err','正在读取账户额度…'));
      return;
    }
    for(const item of items){
      const box=mk('div','hub-quota-item');
      const head=mk('div','hub-quota-head');
      head.append(mk('strong','',item.label||item.client));
      if(item.plan)head.append(mk('span','hub-tag',item.plan));
      if(item.stale)head.append(mk('span','hub-tag hub-tag-handover','缓存'));
      box.append(head);

      if(item.noLimits){
        head.append(mk('span','hub-tag','已连接'));
        box.append(mk('small','hub-quota-err','账户未返回套餐额度。'));
      }else if(item.stats){
        head.append(mk('span','hub-tag','近 7 天 · 本机'));
        const {sessions,input,output}=item.stats;
        for(const [label,value] of [['会话',sessions],['输入 Token',input],['输出 Token',output]]){
          const row=mk('div','hub-quota-row');
          row.append(mk('span','',label),mk('b','',value.toLocaleString('en-US')));
          box.append(row);
        }
        box.append(mk('small','hub-quota-err','未获取到 Go 额度，仅显示本机用量。'));
      }else if(Array.isArray(item.balances)&&item.balances.length){
        for(const b of item.balances){
          const row=mk('div','hub-quota-row');
          const totalStr=Number(b.total??0).toFixed(2).replace(/\.00$/,'');
          const bonusNote=Number(b.bonus)>0?`（含赠金 ${Number(b.bonus).toFixed(2).replace(/\.00$/,'')}）`:'';
          row.append(mk('span','',b.currency),mk('b','',totalStr+bonusNote));
          box.append(row);
        }
      }else if(Array.isArray(item.windows)&&item.windows.length){
        for(const w of item.windows.slice(0,item.client==='kimi'?5:4)){
          const pct=Number.isFinite(w.remaining)?Math.max(0,Math.min(100,Math.round(w.remaining))):null;
          const row=mk('div','hub-quota-row');
          const title=w.group&&w.group.toLowerCase()!==(item.client||'').toLowerCase()?`${w.group} · ${w.label||'额度'}`:(w.label||w.group||'额度');
          row.append(mk('span','',title),mk('b','',w.detail||(pct!==null?pct+'%':'—')));
          box.append(row);
          if(pct!==null){
            const bar=mk('div','hub-quota-bar');
            const fill=mk('div','hub-quota-fill');
            fill.style.width=pct+'%';
            if(pct<=15)fill.dataset.low='true';
            bar.append(fill);
            box.append(bar);
          }
          if(w.resetsAt){
            box.append(mk('small','','重置于 '+new Date(w.resetsAt).toLocaleString(document.documentElement.lang,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})));
          }
        }
      }else{
        box.append(mk('small','hub-quota-err',item.error||item.summary||'额度暂不可用，请检查客户端登录状态'));
      }
      grid.append(box);
    }
  }

  async function loadWorkspaceSkeleton(background=false){
    const data=await hubFetch('hub/skeleton',undefined,'skeleton');
    observeProjectBunnies(data);
    const summary=d=>JSON.stringify([d?.projects,d?.groups,d?.spaces,d?.pendingDecisions,d?.quotas?.updatedAt]);
    if(!background||summary(data)!==summary(skeletonData)){
      const offset=$('hubProjectList').scrollTop;
      renderWorkspaceSkeleton(data);
      $('hubProjectList').scrollTop=offset;
    }
    return data;
  }

  function loadSuggestionsLazy(){
    hubFetch('hub/suggestions',undefined,'suggestions')
      .then(d=>renderSuggestions(d.suggestions||[]))
      .catch(e=>{if(e.name!=='AbortError')console.debug(e);});
  }

  function loadQuotasLazy(force=false){
    const btn=$('wsRefreshQuotas'),ts=$('quotaUpdatedAt');
    if(btn)btn.disabled=true;
    if(ts&&force)ts.textContent='正在刷新额度…';
    else if(!skeletonData?.quotas?.items?.length)renderQuotas({items:[]});
    hubFetch('hub/quotas'+(force?'?force=1':''),undefined,'quotas')
      .then(renderQuotas)
      .catch(e=>{
        if(e.name!=='AbortError'){
          const grid=$('quotaGrid');
          if(ts)ts.textContent='刷新失败';
          if(grid&&!grid.querySelector('.hub-quota-item'))grid.replaceChildren(mk('small','hub-quota-err','无法读取账户额度，请点击“刷新额度”重试。'));
        }
      })
      .finally(()=>{if(btn&&!controllers.has('quotas'))btn.disabled=false;});
  }

  const scopedRoutes=new Set(['space','space-input','worktrees','inventory-enabled','history','status',
    'start','resume','cancel','pause','recover','decision','review','review-rework','watch','metrics','mobile']);
  const isRemote=()=>viewMode==='project'&&!!activeProjectId&&activeProjectId!==serverProjectId;
  workspace.isHubView=()=>viewMode==='workspace'||isRemote();
  workspace.scopePath=path=>{
    const [route,query]=path.split('?');
    if(!isRemote()||!scopedRoutes.has(route)||new URLSearchParams(query).has('projectId'))return path;
    return path+(query?'&':'?')+'projectId='+encodeURIComponent(activeProjectId);
  };
  workspace.setProjectName=name=>{
    activeProjectName=name;
    updateBreadcrumb();
    updateTopBunnyButton();
  };
  workspace.conversationRows=()=>remoteChats.filter(c=>c.origin==='cli').map(c=>({
    sessionId:c.chatId,workspaceTitle:c.title,lead:c.lead,id:c.batches[0]?.id||c.chatId
  }));

  let navigation=0,chatSearchTimer,remoteRefresh;
  let skillEpoch=0,drawerEpoch=0;
  function chatScope(){
    return activeChat&&{projectId:activeProjectId||serverProjectId,chatId:activeChat.chatId,title:activeChat.title||activeChat.chatId};
  }
  function skillTags(meta,names,native=false){
    for(const name of names||[]){
      const tag=mk('span','hub-tag skillTag',(native?'原生记录 · ':'指定 Skill · ')+name);
      tag.title=native?'原生客户端的 Skill 读取或调用记录':'该轮已发送的 Skill 说明';
      meta.append(tag);
    }
  }
  async function refreshSkills(){
    const epoch=++skillEpoch,button=$('chatSkills'),scope=chatScope();
    button.hidden=!scope;
    button.textContent='Skills';
    button.title='管理对话 Skills';
    if(!scope)return;
    try{
      const {names,nativeSkills=[]}=await api('hub/chat-files',{...scope,action:'skill-names'});
      if(epoch!==skillEpoch)return;
      const summary=[];
      if(nativeSkills.length)summary.push('原生 · '+nativeSkills.join('、'));
      if(names.length)summary.push('指定 · '+names.map(n=>n.split(' / ').pop()).join('、'));
      button.textContent=summary.length?'Skills '+summary.join(' / '):'＋ Skills';
      button.title=summary.join('\n')||'管理对话 Skills';
    }catch(e){if(epoch===skillEpoch)button.title=e.message;}
  }
  workspace.manageSkills=async scope=>{
    if(!scope)return;
    const {projectId,chatId,title}=scope,epoch=++drawerEpoch;
    const dialog=$('skillsDrawer'),picker=$('localSkills'),upload=$('skillUpload'),inspect=$('skillInspect');
    const status=$('skillStatus'),bound=$('boundSkills'),name=$('skillName'),body=$('skillBody');
    const current=()=>epoch===drawerEpoch&&dialog.open;
    const request=(action,extra)=>api('hub/chat-files',{projectId,chatId,action,...extra});
    let revision=0;
    function preview(label,value){
      name.value=label;
      body.textContent=value;
      inspect.hidden=false;
    }
    function run(fn){
      return async()=>{
        status.textContent='';
        try{await fn();}catch(e){if(current())status.textContent=e.message;}
      };
    }
    async function render(){
      revision++;
      inspect.hidden=true;
      upload.value='';
      const data=await request('skills');
      if(!current())return;
      picker.replaceChildren(new Option('选择项目 Skill…',''),...data.available.map(n=>new Option(n,n)));
      const observed=$('observedSkills');
      observed.replaceChildren();
      if(!data.nativeSkills?.length)observed.textContent='未检测到可用记录';
      else skillTags(observed,data.nativeSkills,true);
      bound.replaceChildren();
      if(!data.bound.length)bound.textContent='暂无绑定';
      for(const skill of data.bound){
        const row=mk('div','skillRow'),label=mk('button','',skill.name),remove=mk('button','','解绑');
        label.onclick=()=>{revision++;preview(skill.name,skill.body);};
        remove.onclick=run(async()=>{
          await request('skill-remove',{name:skill.name});
          void refreshSkills();
          await render();
        });
        row.append(label,remove);bound.append(row);
      }
    }
    $('skillTarget').textContent=title+' · '+chatId.slice(-8);
    $('observedSkills').replaceChildren();bound.replaceChildren();picker.replaceChildren();inspect.hidden=true;upload.value='';
    picker.onchange=run(async()=>{
      const ticket=++revision,label=picker.value;
      upload.value='';inspect.hidden=true;
      if(!label)return;
      const result=await request('skill-preview',{name:label});
      if(current()&&ticket===revision)preview(label,result.body);
    });
    upload.onchange=run(async()=>{
      const ticket=++revision,file=upload.files[0];
      picker.value='';inspect.hidden=true;
      if(!file)return;
      if(file.size>96000)throw Error('Skill 文件过大');
      const value=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      const label=/^name:\s*([^\r\n]+)/m.exec(value)?.[1]?.trim()||file.name.replace(/\.md$/i,'');
      if(current()&&ticket===revision)preview(label,value);
    });
    $('bindSkill').onclick=run(async()=>{
      await request('skill-bind',{name:name.value.trim(),body:body.textContent});
      void refreshSkills();
      await render();
      if(current())status.textContent='已绑定，下次续聊生效';
    });
    dialog.showModal();
    await run(render)();
  };
  $('chatSkills').onclick=()=>workspace.manageSkills(chatScope());
  const replyFiles=new Map();
  function showAttachments(key){
    const bar=$('replyAttachments');
    bar.replaceChildren();
    const files=replyFiles.get(key);
    bar.hidden=!files?.size;
    if(!files)return;
    for(const [id,name] of files){
      const chip=mk('button','',name+' ×');
      chip.type='button';
      chip.onclick=()=>{files.delete(id);showAttachments(key);};
      bar.append(chip);
    }
  }
  const pendingReplies=new Set(),drafts=new Map();
  let streamSignature='',listSignature='',dashboardSignature='';
  const chatKey=chat=>chat&&JSON.stringify([activeProjectId,chat.chatId]);
  const handleError=e=>{if(e.name!=='AbortError')workspace.error(e.message);};
  function resetChat(){
    const key=chatKey(activeChat),input=$('chatReplyInput');
    if(key&&input.value)drafts.set(key,input.value);
    else if(key)drafts.delete(key);
    input.value='';
    input.disabled=$('chatReplySend').disabled=false;
    $('chatReplyStatus').textContent='';
    $('chatStreamWarning').hidden=true;
    $('chatHandoverBadge').hidden=true;
    workspace.clearReplyModel?.();
    $('chatStreamHeader').replaceChildren();
    $('chatStreamMessages').replaceChildren();
    controllers.get('stream')?.abort();
    unlockedNativeChats.clear();
    activeChat=null;
    void refreshSkills();
    streamSignature='';
    updateComposerVisibility(null);
  }
  function selectChat(chat){
    const key=chatKey(chat);
    if(key!==chatKey(activeChat)){
      resetChat();
      $('replyTools').inert=pendingReplies.has(key);
      $('chatReplyInput').value=drafts.get(key)||'';
      $('chatReplyInput').disabled=$('chatReplySend').disabled=pendingReplies.has(key);
      if(pendingReplies.has(key))$('chatReplyStatus').textContent='正在等待回复…';
    }else if(activeChat?.continuedFromNative)chat={...chat,continuedFromNative:true};
    const changed=key!==chatKey(activeChat);
    activeChat=chat;
    if(changed)void refreshSkills();
    showAttachments(key);
  }
  function clearBatch(){
    controllers.get('hubstatus')?.abort();
    activeHubBatchId=null;
    currentId=undefined;
    selected=followSession='';
    frame.removeAttribute('src');
    $('history').replaceChildren();
    delete $('history').dataset.version;
    $('historySession').hidden=true;
    $('info').disabled=true;
    for(const id of ['reviewOpen','phoneOpen','watchButton','separate','guardOpen','watchControls','recover','current'])$(id).hidden=true;
    document.querySelector('fieldset').disabled=false;
    $('status').textContent='待命';
    $('status').dataset.status='idle';
  }
  function changeContext(){
    ++navigation;
    watchHealth.clear();
    fullWatchSnapshot=false;
    projectSignals.clear();
    dropNotices(()=>true);
    ++version; // Invalidate any pending single-project refresh.
    abortAllInFlight();
    clearTimeout(chatSearchTimer);
    chatSearchTimer=null;
    remoteRefresh=null;
    workspace.closeDrawers();
    resetChat();
    clearBatch();
    $('error').textContent='';
    $('search').value='';
    $('watchCount').textContent='';
    $('sessions').replaceChildren();
    $('hubChatsMore').hidden=true;
    $('tabs').hidden=true;
    remoteChats=[];
    remoteChatsHasMore=false;
    remoteLeadFilter='all';
    remoteChatsLimit=20;
    listSignature=dashboardSignature='';
    workspace.remoteRows=[];
    mountInventory(false);
    return navigation;
  }

  async function enterWorkspaceView(){
    changeContext();
    viewMode='workspace';
    activeProjectId=null;
    activeProjectName='';
    history.replaceState(null,'',location.pathname+'?view=workspace');
    updateBreadcrumb();
    updateTopBunnyButton();
    $('workspaceSidebar').hidden=false;
    $('projectSidebar').hidden=true;
    $('workspaceView').hidden=false;
    workspace.prepareQuick?.();
    $('dashboard').hidden=true;
    $('batch').hidden=true;
    subscribeSse('workspace',null);
    try{
      await loadWorkspaceSkeleton();
      if(viewMode!=='workspace')return;
      workspace.online();
      loadSuggestionsLazy();
      loadQuotasLazy(false);
    }catch(e){handleError(e);}
  }

  function renderRemoteChatsList(){
    const list=$('sessions');
    if(!list)return;
    const signature=JSON.stringify([remoteLeadFilter,$('search').value,remoteChatsHasMore,activeChat?.chatId,
      remoteChats.map(c=>[c.chatId,c.title,c.fullTitle,c.status,c.lead,c.origin,c.batchCount,
        c.batches.filter(b=>b.watch?.enabled).map(b=>[b.id,b.watch.health,b.watch.tint])])]);
    if(listSignature===signature)return;
    listSignature=signature;
    const offset=list.scrollTop;
    list.replaceChildren();
    if(!remoteChats.length){
      list.append(mk('p','',remoteLeadFilter!=='all'||$('search').value.trim()?'没有匹配记录':'该项目暂无对话记录'));
    }else{
      list.append(mk('h4','','多主控对话 · '+remoteChats.length));
      for(const chat of remoteChats){
        const btn=mk('button','conversation');
        btn.type='button';
        const dot=mk('span','state');
        dot.dataset.state=chat.status||'idle';
        btn.title=chat.fullTitle||chat.title||chat.chatId;
        btn.append(dot,mk('b','',chat.title||chat.chatId));
        const flower=workspace.conversationFlower(chat.batches);
        if(flower)btn.append(flower);
        const meta=mk('small','chat-tags');
        meta.append(
          mk('span','hub-tag hub-tag-'+chat.lead,chat.leadLabel||chat.lead),' ',
          mk('span','hub-tag '+(chat.origin==='native'?'hub-tag-native':'hub-tag-cli'),chat.originLabel),' ',
          mk('span','chat-count',(chat.batchCount||0)+' 个批次')
        );
        btn.append(meta);
        btn.setAttribute('aria-current',String(activeChat?.chatId===chat.chatId));
        btn.onclick=()=>openRemoteChat(chat).catch(handleError);
        list.append(btn);
      }
    }
    list.scrollTop=offset;
    const moreBtn=$('hubChatsMore');
    if(moreBtn){
      moreBtn.hidden=!remoteChatsHasMore;
      moreBtn.textContent='加载更多对话';
    }
  }

  let activeHubBatchId=null;
  function formatBatchClock(ts){
    if(!Number.isFinite(ts)||ts<=0)return '';
    const d=new Date(ts);
    const pad=n=>String(n).padStart(2,'0');
    return `${pad(d.getMonth()+1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function highlightActiveBatchInChat(batchId,shouldScroll=false){
    const bar=$('chatBatchIndicator');
    const batchObj=activeChat?.batches?.find(b=>b.id===batchId);
    if(bar){
      if(batchId){
        const st=batchObj?.status||'idle';
        const stLabel=STATUS_ZH[st]||st;
        bar.hidden=false;
        bar.textContent=`当前批次：${batchId.slice(0,8)} · ${stLabel} · 切换批次可查看对应批次动态与卡片`;
      }else{
        bar.hidden=true;
      }
    }
    const cards=document.querySelectorAll('#chatStreamMessages .chat-batch-card');
    let matched=null;
    for(const card of cards){
      const active=Boolean(batchId&&card.dataset.batchId===batchId);
      card.classList.toggle('is-active',active);
      if(active)matched=card;
    }
    if(shouldScroll&&matched){
      matched.scrollIntoView({behavior:'smooth',block:'center'});
    }
  }

  function refreshBatchStatus(batchId){
    return hubFetch(workspace.scopePath('status?id='+encodeURIComponent(batchId)),undefined,'hubstatus').then(st=>{
      if(activeHubBatchId!==batchId||!isRemote())return;
      if(!st.id)throw Error('本项目中找不到指定批次');
      workspace.observeWatches([st]);
      $('info').disabled=false;
      $('detailTitle').textContent=(activeChat?.title||'')+' · '+batchId.slice(0,8);
      $('identity').textContent=activeChat?.originLabel||'';
      renderBatchStatus(st,{projectId:activeProjectId});
    });
  }
  function projectLocation(query){
    history.replaceState(null,'',location.pathname+'?'+new URLSearchParams({projectId:activeProjectId,...query}));
  }
  function loadHubBatchPanel(batchId,tab=''){
    if(!batchId||!activeProjectId)return;
    if(batchId!==activeHubBatchId){
      $('info').disabled=true;
      for(const id of ['reviewOpen','watchButton','guardOpen','watchControls'])$(id).hidden=true;
    }
    activeHubBatchId=batchId;
    currentId=batchId;
    const phoneBtn=$('phoneOpen');
    if(phoneBtn)phoneBtn.hidden=!batchId||batchId.startsWith('bridge-');
    const iframe=document.querySelector('#batch iframe');
    const params=new URLSearchParams({id:batchId,projectId:activeProjectId});
    if(tab)params.set('tab',tab);
    const nextSrc='panel/?'+params.toString();
    if(iframe&&iframe.getAttribute('src')!==nextSrc)iframe.src=nextSrc;
    const sep=$('separate');
    if(sep){sep.hidden=false;sep.onclick=null;sep.href='?'+params.toString();}
    projectLocation({id:batchId,...(tab?{tab}:{}),...(batchSubView==='chat'?{pane:'chat'}:{})});
    const hist=$('history');
    if(hist&&[...hist.options].some(o=>o.value===batchId))hist.value=batchId;
    const batchObj=activeChat?.batches?.find(b=>b.id===batchId);
    const stEl=$('status');
    if(stEl&&batchObj){
      const st=batchObj.status||'idle';
      stEl.textContent=STATUS_ZH[st]||st;
      stEl.dataset.status=st;
    }
    highlightActiveBatchInChat(batchId,batchSubView==='chat');
    return refreshBatchStatus(batchId);
  }

  function populateHubHistoryPicker(chat){
    const hist=$('history');
    if(!hist)return;
    const signature=JSON.stringify(chat?.batches?.map(b=>[b.id,b.status,b.activity,b.start,b.end])||[]);
    if(hist.dataset.version===signature)return;
    hist.dataset.version=signature;
    const batches=Array.isArray(chat?.batches)?chat.batches:[];
    hist.replaceChildren();
    if(!batches.length){
      hist.add(new Option('暂无批次',''));
      return;
    }
    batches.forEach((b,idx)=>{
      const num=batches.length-idx;
      const shortId=b.id?b.id.slice(0,8):'batch';
      const stLabel=STATUS_ZH[b.status]||b.status||'待命';
      const ts=formatBatchClock(b.activity||b.end||b.start);
      const label=`批次 ${num} · ${shortId} · ${stLabel}`+(ts?` · ${ts}`:'');
      hist.add(new Option(label,b.id));
    });
    if(activeHubBatchId&&batches.some(b=>b.id===activeHubBatchId))hist.value=activeHubBatchId;
    else hist.value=batches[0].id;
  }

  async function loadRemoteProjectChats(append=false){
    const q=$('search').value.trim(),pid=activeProjectId;
    const count=append?remoteChats.length+20:remoteChatsLimit;
    let chats=append?[...remoteChats]:[],hasMore=false;
    do{
      const params=new URLSearchParams({projectId:pid,lead:remoteLeadFilter,
        offset:String(chats.length),limit:String(Math.min(100,count-chats.length))});
      if(q)params.set('q',q);
      const data=await hubFetch('hub/project-chats?'+params,undefined,'chats');
      if(!isRemote()||pid!==activeProjectId)return;
      const more=data.chats||[];
      chats.push(...more);
      hasMore=!!data.hasMore&&more.length>0;
    }while(hasMore&&chats.length<count);
    remoteChats=[...new Map(chats.map(c=>[c.chatId,c])).values()];
    const allChats=!q&&remoteLeadFilter==='all'&&!hasMore;
    const batches=remoteChats.flatMap(c=>c.batches);
    workspace.observeWatches(activeHubBatchId?batches.filter(b=>b.id!==activeHubBatchId):batches,allChats&&!activeHubBatchId);
    remoteChatsLimit=count;
    remoteChatsHasMore=hasMore;
    renderRemoteChatsList();
    if(activeChat){
      const match=remoteChats.find(c=>c.chatId===activeChat.chatId);
      if(match){
        selectChat(match);
        populateHubHistoryPicker(activeChat);
      }
    }
  }
  workspace.searchChats=()=>{
    controllers.get('chats')?.abort();
    clearTimeout(chatSearchTimer);
    remoteChatsLimit=20;
    $('sessions').scrollTop=0;
    $('hubChatsMore').hidden=true;
    chatSearchTimer=setTimeout(()=>{
      chatSearchTimer=null;
      if(isRemote())loadRemoteProjectChats().catch(handleError);
    },160);
  };

  async function loadDashboard(){
    const rows=await hubFetch(workspace.scopePath('history'),undefined,'overview');
    if(!isRemote()||workspace.currentPage()==='batch')return;
    const signature=JSON.stringify([workspace.currentPage(),rows]);
    if(signature===dashboardSignature)return;
    dashboardSignature=signature;
    workspace.remoteRows=rows;
    workspace.observeWatches(rows,true);
    $('watchCount').textContent=String(rows.filter(r=>r.watch?.enabled).length);
    workspace.dashboard();
  }
  workspace.showHubDashboard=async(next='home')=>{
    if(!isRemote())return;
    controllers.get('target')?.abort();
    resetChat();
    clearBatch();
    workspace.switchPage(next);
    renderRemoteChatsList();
    $('filter').value='';
    workspace.remoteRows=[];
    dashboardSignature='';
    workspace.dashboard();
    projectLocation({view:next});
    await loadDashboard();
  };
  async function openRemoteChat(chat,{runId,tab='',pane='panel'}={}){
    controllers.get('overview')?.abort();
    controllers.get('target')?.abort();
    workspace.switchPage('batch');
    selectChat(chat);
    renderRemoteChatsList();
    populateHubHistoryPicker(activeChat);
    setBatchSubView(pane);
    const batchId=runId||chat.batches.find(b=>b.id===activeHubBatchId)?.id||chat.batches[0]?.id;
    if(batchId)await loadHubBatchPanel(batchId,tab);
    else{
      clearBatch();
      setBatchSubView('chat');
      projectLocation({session:chat.chatId,pane:'chat'});
    }
    if(batchSubView==='chat')await openChatStreamView();
  }
  async function locateHubBatch(runId,chatId,tab='',pane='panel'){
    if(!isRemote())return;
    const pid=activeProjectId;
    let target=runId?remoteChats.find(c=>c.batches.some(b=>b.id===runId)):
      chatId?remoteChats.find(c=>c.chatId===chatId):remoteChats[0];
    if(!target&&(runId||chatId)){
      const params=new URLSearchParams({projectId:pid,...(runId?{runId}:{chatId})});
      const data=await hubFetch('hub/project-chats?'+params,undefined,'target');
      target=data.chats?.find(c=>runId?c.batches.some(b=>b.id===runId):c.chatId===chatId);
    }
    if(!isRemote()||activeProjectId!==pid)return;
    if(!target){
      await workspace.showHubDashboard();
      if(runId||chatId)throw Error('本项目中找不到指定批次');
      return;
    }
    await openRemoteChat(target,{runId,tab,pane});
  }
  workspace.openHubBatch=async(runId,session,tab)=>{
    if(!isRemote())return;
    workspace.closeDrawers();
    await locateHubBatch(runId,session,tab);
    if(isRemote())loadRemoteProjectChats().catch(handleError);
  };
  workspace.changeHistory=async id=>{
    if(!isRemote())return view(id);
    if(id)await loadHubBatchPanel(id);
  };
  const origEnter=workspace.enter;
  workspace.enter=function(id,session,tab){
    resetChat();
    setBatchSubView('panel');
    return origEnter(id,session,tab);
  };

  workspace.refreshHub=async()=>{
    if(remoteRefresh)return remoteRefresh;
    const epoch=navigation;
    const refresh=async()=>{
      if(viewMode==='workspace'){
        if(!sidebarGroupMode&&!controllers.has('skeleton'))await loadWorkspaceSkeleton(true);
      }else if(isRemote()){
        const jobs=[];
        if(!chatSearchTimer&&!controllers.has('chats'))jobs.push(loadRemoteProjectChats());
        if(workspace.currentPage()!=='batch'&&!controllers.has('overview'))jobs.push(loadDashboard());
        else if(activeHubBatchId&&!controllers.has('hubstatus'))jobs.push(refreshBatchStatus(activeHubBatchId));
        if(activeChat&&batchSubView==='chat'&&!controllers.has('stream'))jobs.push(refreshStream(true));
        await Promise.all(jobs);
      }
      if(navigation===epoch)workspace.online();
    };
    remoteRefresh=refresh().catch(e=>{
      if(e.name!=='AbortError'&&navigation===epoch)throw e;
    }).finally(()=>{if(navigation===epoch)remoteRefresh=null;});
    return remoteRefresh;
  };

  async function enterProjectView(pid,name,target={}){
    if(!pid)return;
    const epoch=changeContext();
    viewMode='project';
    activeProjectId=pid;
    const member=[...(skeletonData?.projects||[]),...(skeletonData?.spaces||[])].find(m=>m.id===pid);
    workspace.setProjectName(name||member?.name||'');
    renderLeadFilters();
    $('workspaceSidebar').hidden=true;
    $('projectSidebar').hidden=false;
    $('workspaceView').hidden=true;
    $('dashboard').hidden=true;
    $('batch').hidden=true;
    $('historySettings').hidden=isRemote()||!localProject?.index;
    $('codePlan').hidden=isRemote()||!workspace.hasCodePlan;
    subscribeSse('project',activeProjectId);
    try{
      if(!isRemote()){
        workspace.setLeadFilter('all');
        workspace.overview();
        await refresh();
        if(navigation!==epoch)return;
        if(target.runId||target.session){
          const row=workspace.getRecords().find(r=>target.runId?r.id===target.runId:r.sessionId===target.session);
          if(!row)throw Error('本项目中找不到指定批次');
          await view(row.id,'',target.tab);
          if(target.pane==='chat')await openChatStreamView();
        }
      }else{
        projectLocation({});
        const [meta]=await Promise.all([
          hubFetch('workspace?projectId='+encodeURIComponent(pid),undefined,'wsmeta'),
          loadRemoteProjectChats()
        ]);
        if(navigation!==epoch)return;
        workspace.describe(meta);
        workspace.setProjectName(meta.name||name||pid);
        mountInventory(Boolean(meta.capabilities?.worktrees));
        $('stopSharing').hidden=!meta.sharing;
        if(target.view==='monitor'||target.view==='home')await workspace.showHubDashboard(target.view);
        else await locateHubBatch(target.runId,target.session,target.tab,target.pane);
      }
      if(navigation!==epoch)return;
      workspace.online();
      if(target.file)workspace.openDrawer('spaceDrawer',target.file);
    }catch(e){
      if(e.name==='AbortError'||navigation!==epoch)return;
      if($('batch').hidden&&$('dashboard').hidden)await enterWorkspaceView();
      handleError(e);
    }
  }

  // --- Unified Chat View + Bottom Reply Box ---
  function setBatchSubView(next){
    batchSubView=next==='chat'?'chat':'panel';
    const isChat=batchSubView==='chat';
    const tabChat=$('tabChatStream'),tabPanel=$('tabBatchPanel');
    if(tabChat)tabChat.setAttribute('aria-selected',String(isChat));
    if(tabPanel)tabPanel.setAttribute('aria-selected',String(!isChat));
    const pane=$('chatStreamPane'),iframe=document.querySelector('#batch iframe');
    if(pane)pane.hidden=!isChat;
    if(iframe)iframe.hidden=isChat;
  }

  function resolveCurrentChatDescriptor(){
    if(activeChat)return activeChat;
    if(workspace.isHubView())return null;
    const rows=workspace.getRecords?.()||[];
    const row=rows.find(r=>r.id===(selected||currentId));
    if(!row)return null;
    const origin=row.origin||((row.desktop||row.sessionId&&!row.sessionId.startsWith('workspace:'))?'native':'cli');
    const lead=row.lead||'codex';
    return {
      chatId:row.sessionId||[origin,lead,row.id].join(':'),
      origin,
      lead,
      nativeSessionId:row.nativeSessionId||null,
      title:workspace.caption(row),
      continuedFromNative:false
    };
  }

  function renderChatStream(stream){
    const header=$('chatStreamHeader'),warn=$('chatStreamWarning'),box=$('chatStreamMessages');
    if(!header||!box)return;
    const indicator=mk('div','chat-batch-indicator');
    indicator.id='chatBatchIndicator';
    indicator.hidden=true;
    header.replaceChildren(
      mk('strong','',activeChat?.title||stream.chatId),
      mk('span','hub-tag hub-tag-'+stream.lead,stream.leadLabel||stream.lead),
      mk('span','hub-tag '+(stream.origin==='native'?'hub-tag-native':'hub-tag-cli'),stream.origin==='native'?'桌面原生':'CLI 托管'),
      indicator
    );
    skillTags(header,stream.nativeSkills,true);
    if(warn){
      warn.hidden=!stream.warning;
      warn.textContent=stream.warning||'';
    }
    workspace.showReplyModel(stream);
    const hint=$('chatReplyHint'),badge=$('chatHandoverBadge');
    if(hint){
      hint.textContent=stream.origin==='cli'
        ?'CLI 托管会话 · 续聊时携带近期对话上下文'
        :'桌面原生会话 · 携带历史摘要通过 CLI 续聊，不会写入原桌面会话';
    }
    if(badge)badge.hidden=!activeChat?.continuedFromNative;
    updateComposerVisibility(activeChat||{chatId:stream.chatId,origin:stream.origin});

    box.replaceChildren();
    if(!stream.items?.length){
      box.append(mk('p','','暂无对话消息或批次卡片，可在下方输入新消息继续协作。'));
      return;
    }
    for(const item of stream.items){
      if(item.kind==='batch_card'){
        const card=mk('div','chat-batch-card');
        card.dataset.batchId=item.batchId;
        const head=mk('div','chat-batch-card-head');
        head.append(
          mk('strong','','批次 · '+(item.mode||'solo')+' ('+(item.status||'idle')+')'),
          mk('span','hub-tag',item.batchId.slice(0,8))
        );
        card.append(head);
        if(item.goal)card.append(mk('div','',item.goal));
        if(item.summary)card.append(mk('small','',item.summary));
        const actions=mk('div','chat-batch-card-actions');
        const openPanel=mk('button','','查看协作面板');
        openPanel.type='button';
        openPanel.onclick=()=>{
          setBatchSubView('panel');
          if(activeProjectId===serverProjectId&&typeof window.view==='function')window.view(item.batchId).catch(workspace.error);
          else loadHubBatchPanel(item.batchId).catch(handleError);
        };
        actions.append(openPanel);
        if(item.delivery?.hasDiff){
          const openDiff=mk('button','','查看交付 Diff');
          openDiff.type='button';
          openDiff.onclick=()=>{
            setBatchSubView('panel');
            if(activeProjectId===serverProjectId&&typeof window.view==='function')window.view(item.batchId,'','delivery').catch(workspace.error);
            else loadHubBatchPanel(item.batchId,'delivery').catch(handleError);
          };
          actions.append(openDiff);
        }
        card.append(actions);
        box.append(card);
      }else{
        const msg=mk('div','chat-msg '+(item.role==='user'?'chat-msg-user':'chat-msg-assistant'));
        const meta=mk('div','chat-msg-meta');
        meta.append(mk('strong','',item.role==='user'?'你':(stream.leadLabel||'主控')));
        if(item.time)meta.append(mk('span','',new Date(item.time).toLocaleTimeString()));
        for(const name of item.filesRead||[])meta.append(mk('span','hub-tag','已读取 · '+name));
        skillTags(meta,item.skills);
        skillTags(meta,item.nativeSkills,true);
        if(item.continuedFromNative)meta.append(mk('span','hub-tag hub-tag-handover','已从原生对话续接'));
        const body=mk('div');
        renderRichText(body,item.text||'');
        msg.append(meta,body);
        box.append(msg);
      }
    }
    highlightActiveBatchInChat(activeHubBatchId||currentId||activeChat?.batches?.[0]?.id,false);
    box.scrollTop=box.scrollHeight;
  }

  async function refreshStream(background=false){
    const chat=activeChat,key=chatKey(chat);
    if(!chat||pendingReplies.has(key))return;
    const params=new URLSearchParams({
      projectId:activeProjectId||serverProjectId||'',
      chatId:chat.chatId,
      origin:chat.origin||'cli',
      lead:chat.lead||'codex'
    });
    if(chat.nativeSessionId)params.set('nativeSessionId',chat.nativeSessionId);
    const stream=await hubFetch('hub/chat-stream?'+params,undefined,'stream');
    if(key!==chatKey(activeChat)||pendingReplies.has(key))return;
    const signature=JSON.stringify([stream.warning,stream.nativeSkills,stream.items,stream.origin,stream.selection,activeChat.title]);
    if(background&&streamSignature===signature)return;
    const box=$('chatStreamMessages');
    const scroll=box.scrollTop,atEnd=box.scrollHeight-box.clientHeight-scroll<16;
    streamSignature=signature;
    if(stream.continuedFromNative)activeChat.continuedFromNative=true;
    renderChatStream(stream);
    if(background&&!atEnd)box.scrollTop=scroll;
  }

  async function openChatStreamView(){
    const chat=resolveCurrentChatDescriptor();
    if(!chat)return;
    selectChat(chat);
    setBatchSubView('chat');
    if(isRemote()&&activeHubBatchId)projectLocation({id:activeHubBatchId,pane:'chat'});
    try{
      await refreshStream();
      highlightActiveBatchInChat(activeHubBatchId||currentId,true);
    }catch(e){handleError(e);}
  }
  workspace.refreshLocalChat=async()=>{
    if(!activeChat||workspace.currentPage()!=='batch'||batchSubView!=='chat'||workspace.isHubView())return;
    try{await refreshStream(true);}catch(e){handleError(e);}
  };

  // --- Project Bunny Drawer (0-token status + briefing + explicit manual narrative button) ---
  async function openProjectBunny(target){
    bunnyTarget=target||(activeProjectId?{projectId:activeProjectId}:(serverProjectId?{projectId:serverProjectId}:null));
    const dlg=$('projectBunnyDrawer');
    if(!dlg||!bunnyTarget)return;
    $('projectBunnyNarrative').hidden=true;
    $('projectBunnyNarrative').textContent='';
    $('projectBunnySummary').textContent='正在汇总项目小兔状态（0 Token）…';
    $('projectBunnyBriefing').replaceChildren();
    dlg.showModal();
    try{
      const params=new URLSearchParams(bunnyTarget.groupId?{groupId:bunnyTarget.groupId}:{projectId:bunnyTarget.projectId});
      const {bunny:b,briefing}=await hubFetch('hub/project-bunny?'+params.toString(),undefined,'bunny');
      const projTitle=bunnyTarget.name||b.project?.name||'项目';
      $('projectBunnyTitle').textContent=projTitle+' · 项目小兔监控与汇报';
      const summaryText=mk('div','bunny-summary-text');
      summaryText.append(
        mk('strong','',b.label+'（'+b.status+' · 计数 '+b.badgeCount+'）'),
        mk('small','','0 Token 实时聚合 · 进行中 '+b.counts.running+' · 待决策 '+b.counts.needsDecision+' · 异常/失联 '+(b.counts.error+b.counts.disconnected)+' · 已交付 '+b.counts.done)
      );
      $('projectBunnySummary').replaceChildren(
        animatedProjectBunny(bunnyTarget.groupId||bunnyTarget.projectId||projTitle,b),
        summaryText
      );
      const wrap=$('projectBunnyBriefing');
      wrap.replaceChildren();

      const sec1=mk('section','bunny-section');
      sec1.append(mk('strong','','各主控动态'));
      if(!briefing.sections.leadActivity.length)sec1.append(mk('small','','当前暂无主控活动'));
      for(const l of briefing.sections.leadActivity){
        sec1.append(mk('div','',l.lead+' · '+l.label+'（共 '+l.totalCount+' 条，活跃 '+l.activeCount+' 条）'));
      }
      wrap.append(sec1);

      const sec2=mk('section','bunny-section');
      sec2.append(mk('strong','','待你介入 / 告警'));
      if(!briefing.sections.pendingDecisionsAndIncidents.length)sec2.append(mk('small','','暂无待决策或异常告警'));
      for(const a of briefing.sections.pendingDecisionsAndIncidents){
        sec2.append(mk('div','','['+(a.kind==='decision'?'待决策':'告警')+'] '+a.lead+' · '+a.summary));
      }
      wrap.append(sec2);

      const sec3=mk('section','bunny-section');
      sec3.append(mk('strong','','近期交付与自由空间新产物'));
      const {batches,spaceOutputs}=briefing.sections.recentDeliveries;
      if(!batches.length&&!spaceOutputs.length)sec3.append(mk('small','','暂无近期交付或自由空间新产物'));
      for(const item of batches)sec3.append(mk('div','','批次 ('+item.lead+')：'+(item.title||item.runId)));
      for(const f of spaceOutputs)sec3.append(mk('div','','空间产物 ('+f.spaceName+')：'+f.file));
      wrap.append(sec3);
    }catch(e){
      if(e.name!=='AbortError')$('projectBunnySummary').textContent=e.message;
    }
  }

  // --- Ctrl+K Global Search Modal ---
  function renderSearchScopes(){
    const bar=$('globalSearchScopes');
    if(!bar)return;
    bar.replaceChildren();
    for(const [id,label] of SCOPE_OPTIONS){
      const b=mk('button','',label);
      b.type='button';
      b.setAttribute('aria-pressed',String(searchScope===id));
      b.onclick=()=>{searchScope=id;renderSearchScopes();runSearchNow();};
      bar.append(b);
    }
  }

  async function runSearchNow(){
    const q=($('globalSearchInput')?.value||'').trim();
    const statusEl=$('globalSearchStatus'),list=$('globalSearchResults');
    if(!list)return;
    if(!q){
      controllers.get('search')?.abort();
      statusEl.textContent='输入关键词跨项目、对话、批次、自由空间与外部只读源检索';
      list.replaceChildren();
      return;
    }
    statusEl.textContent='检索中…';
    try{
      const data=await hubFetch('hub/search',{
        query:q,
        scopes:searchScope?[searchScope]:undefined,
        limit:30
      },'search');
      if(q!==$('globalSearchInput').value.trim())return;
      statusEl.replaceChildren(mk('span','','共 '+data.total+' 条结果（'+data.tookMs+'ms）'));
      for(const st of (data.sourcesStatus||[])){
        statusEl.append(mk('span','hub-tag',st.sourceId+': '+(st.ok?st.count+' 条':(st.error||'失败'))));
      }
      list.replaceChildren();
      if(!data.results?.length){list.append(mk('p','','未找到匹配结果'));return;}
      for(const hit of data.results){
        const btn=mk('button','search-hit');
        btn.type='button';
        const top=mk('div','hub-card-head');
        top.append(mk('b','',hit.title||hit.id),mk('span','hub-tag',hit.scope));
        btn.append(top,mk('small','',hit.snippet||''));
        const a=hit.anchor||{},pid=a.spaceId||a.projectId;
        if(!pid){
          // External sources have no authorized project route. Show the source and file as copyable text.
          const detail=mk('article','search-hit');
          detail.append(...btn.childNodes,mk('code','',[a.sourceId,a.file].filter(Boolean).join(' · ')));
          list.append(detail);
          continue;
        }
        btn.onclick=()=>{
          $('globalSearchModal').close();
          enterProjectView(pid,null,{runId:a.runId,session:a.sessionId,
            pane:!a.runId&&a.sessionId?'chat':'panel',file:a.file});
        };
        list.append(btn);
      }
    }catch(e){
      if(e.name!=='AbortError')statusEl.textContent=e.message;
    }
  }

  function openGlobalSearch(){
    const dlg=$('globalSearchModal');
    if(!dlg)return;
    renderSearchScopes();
    if(!dlg.open)dlg.showModal();
    $('globalSearchInput')?.focus();
  }

  // --- + 新建 / 导入 Project Drawer ---
  function openProjectCreate(){
    const dlg=$('projectCreateDrawer');
    if(!dlg)return;
    $('projectCreateStatus').textContent='';
    async function location(path){
      try{
        const info=await hubFetch('hub/projects',{action:'space-location',path});
        $('spaceParent').value=info.path;
        if(path!==undefined)$('projectCreateStatus').textContent='新空间位置已更新';
      }catch(e){$('projectCreateStatus').textContent=e.message;}
    }
    $('saveParent').onclick=()=>location($('spaceParent').value.trim());
    $('resetParent').onclick=()=>location('');
    void location();
    const pick=$('newGroupMembersList');
    if(pick&&skeletonData){
      pick.replaceChildren();
      for(const p of (skeletonData.projects||[])){
        const lbl=mk('label','row');
        const cb=mk('input');cb.type='checkbox';cb.dataset.type='project';cb.value=p.root;
        lbl.append(cb,document.createTextNode(' [项目] '+p.name));
        pick.append(lbl);
      }
      for(const s of (skeletonData.spaces||[]).filter(x=>!x.archived)){
        const lbl=mk('label','row');
        const cb=mk('input');cb.type='checkbox';cb.dataset.type='space';cb.value=s.id;
        lbl.append(cb,document.createTextNode(' [空间] '+s.name));
        pick.append(lbl);
      }
    }
    dlg.showModal();
  }

  // --- External Sources Whitelist Drawer ---
  async function loadSourcesDrawer(){
    const dlg=$('sourcesDrawer');
    if(!dlg)return;
    $('sourcesStatus').textContent='';
    dlg.showModal();
    try{
      const {sources}=await hubFetch('hub/sources');
      const list=$('sourcesList');
      list.replaceChildren();
      if(!sources.length)list.append(mk('small','','尚未配置外部只读源'));
      for(const src of sources){
        const row=mk('div','source-row');
        row.append(mk('span','',src.id+' ('+src.type+') · '+(src.name||src.path||src.command)));
        const actions=mk('div','row');
        const toggle=mk('button','',src.enabled===false?'启用':'停用');
        toggle.type='button';
        toggle.onclick=async()=>{
          await hubFetch('hub/sources',{action:'toggle',id:src.id,enabled:src.enabled===false});
          await loadSourcesDrawer();
        };
        const del=mk('button','','删除');
        del.type='button';
        del.onclick=async()=>{
          await hubFetch('hub/sources',{action:'delete',id:src.id});
          await loadSourcesDrawer();
        };
        actions.append(toggle,del);
        row.append(actions);
        list.append(row);
      }
    }catch(e){$('sourcesStatus').textContent=e.message;}
  }

  async function loadHubSettings(){
    try{
      const data=await hubFetch('hub/settings');
      const cfgBox=$('hubConfigSummary');
      if(cfgBox){
        cfgBox.replaceChildren();
        const c=data.config||{};
        cfgBox.append(
          mk('div','','已配置客户端：'+(c.clients?.length?c.clients.join(' / '):'自动检测')),
          mk('div','','默认成员上限：'+(c.maxMembers??4)+' · 自动打开工作台：'+(c.autoOpen!==false?'开启':'关闭'))
        );
        if(c.allowDirs?.length){
          const dirWrap=mk('div');
          dirWrap.append(document.createTextNode('已授权目录 (allowDirs)：'));
          for(const d of c.allowDirs)dirWrap.append(mk('code','',d),' ');
          cfgBox.append(dirWrap);
        }
      }
      const srcBox=$('settingsSourcesSummary');
      if(srcBox){
        srcBox.replaceChildren();
        const list=data.sources||[];
        if(!list.length)srcBox.append(mk('small','','尚未配置外部只读源'));
        else{
          const enabled=list.filter(s=>s.enabled!==false).length;
          srcBox.append(mk('div','','共 '+list.length+' 个外部源（已启用 '+enabled+' 个）：'+list.map(s=>s.name||s.id).join('、')));
        }
      }
      if(typeof window.updateView==='function')window.updateView();
    }catch{}
  }

  // Wire all Phase 4 UI listeners once DOM is ready
  function wireHubUi(){
    $('crumbWorkspace')?.addEventListener('click',()=>enterWorkspaceView());
    $('backToWorkspace')?.addEventListener('click',()=>enterWorkspaceView());
    $('projectSwitcherBtn')?.addEventListener('click',e=>{
      e.stopPropagation();
      const menu=$('projectSwitcherMenu');
      const opening=menu.hidden;
      menu.hidden=!opening;
      $('projectSwitcherBtn').setAttribute('aria-expanded',String(opening));
      if(opening&&!skeletonData)loadWorkspaceSkeleton().catch(()=>{});
      else if(opening)renderSwitcherMenu();
    });
    document.addEventListener('click',()=>{
      const menu=$('projectSwitcherMenu');
      if(menu&&!menu.hidden){menu.hidden=true;$('projectSwitcherBtn')?.setAttribute('aria-expanded','false');}
    });

    $('globalSearchBtn')?.addEventListener('click',openGlobalSearch);
    $('globalSearchInput')?.addEventListener('input',()=>{
      clearTimeout(searchTimer);
      searchTimer=setTimeout(runSearchNow,180);
    });
    document.addEventListener('keydown',e=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
        e.preventDefault();
        openGlobalSearch();
      }
    });

    $('pendingDecisionsBadge')?.addEventListener('click',()=>enterWorkspaceView());
    $('projectBunnyBtn')?.addEventListener('click',()=>openProjectBunny());
    $('sourcesConfigBtn')?.addEventListener('click',()=>loadSourcesDrawer());
    $('settingsManageSources')?.addEventListener('click',()=>{
      $('settings')?.close();
      loadSourcesDrawer();
    });
    document.querySelector('[data-open="settings"]')?.addEventListener('click',()=>{
      loadHubSettings();
    });
    $('wsOpenSources')?.addEventListener('click',()=>loadSourcesDrawer());
    $('wsRefreshQuotas')?.addEventListener('click',()=>loadQuotasLazy(true));
    $('openProjectCreate')?.addEventListener('click',openProjectCreate);
    $('quickForm').onsubmit=async e=>{
      e.preventDefault();
      const field=$('quickGoal'),output=$('quickStatus'),id=$('quickClient').value;
      const goal=wakeGoal(field.value)??field.value.trim();
      if(!goal){field.value='';field.focus();return;}
      if(localOnly(goal)&&id!=='local'){
        output.textContent='仅使用本机模型时，请在工作台选择本机模型作为主控';
        $('quickClient').focus();return;
      }
      if(!id){output.textContent='请先连接一个客户端';return;}
      const epoch=navigation,project=$('quickProject').value;
      if($('quickSend').disabled)return;
      const form=e.currentTarget;
      form.inert=true;
      $('quickSend').disabled=true;
      try{
        const selection=await workspace.quickSelection();
        if(epoch!==navigation)return;
        output.textContent='正在启动…';
        const target=project||((await hubFetch('hub/projects',{action:'create-space'})).space.id);
        if(epoch!==navigation)return;
        if(!project){
          await loadWorkspaceSkeleton();
          $('quickProject').value=target;
          if(epoch!==navigation)return;
        }
        const started=await hubFetch('start?projectId='+encodeURIComponent(target),{
          goal,mode:'solo',conversation:'new',team:[{...selection,role:'分工与汇总'}]
        });
        field.value='';
        output.textContent='仅发送上面的文字给所选模型，可能产生费用。';
        if(epoch===navigation)await enterProjectView(target,null,{runId:started.id,pane:'chat'});
      }catch(e){if(epoch===navigation)output.textContent=e.message;}
      finally{form.inert=false;$('quickSend').disabled=false;}
    };
    $('quickGoal').onkeydown=e=>{
      if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('quickForm').requestSubmit();}
    };
    $('hubSidebarSearch')?.addEventListener('input',()=>{
      filteredCollapsed.clear();
      if(skeletonData)renderWorkspaceSkeleton(skeletonData);
    });

    $('hubChatsMore')?.addEventListener('click',()=>{
      if(activeProjectId&&activeProjectId===serverProjectId){
        workspace.loadMoreLocalChats();
      }else if(activeProjectId){
        loadRemoteProjectChats(true).catch(handleError);
      }
    });

    $('tabChatStream')?.addEventListener('click',openChatStreamView);
    $('tabBatchPanel')?.addEventListener('click',()=>{
      setBatchSubView('panel');
      if(isRemote()&&activeHubBatchId)projectLocation({id:activeHubBatchId});
    });

    $('openNativeClientBtn')?.addEventListener('click',async()=>{
      if(!activeChat)return;
      const btn=$('openNativeClientBtn'),st=$('nativeContinueStatus');
      btn.disabled=true;
      if(st)st.textContent='正在打开…';
      try{
        const res=await hubFetch('hub/open-client',{
          lead:activeChat.lead,
          projectId:activeProjectId||serverProjectId
        });
        if(st)st.textContent='已打开 '+(res.label||activeChat.lead);
      }catch(err){
        if(st)st.textContent=err.message||'无法打开桌面客户端';
      }finally{
        btn.disabled=false;
      }
    });

    $('unlockNativeReplyBtn')?.addEventListener('click',()=>{
      if(!activeChat)return;
      unlockedNativeChats.add(activeChat.chatId);
      updateComposerVisibility(activeChat);
      $('chatReplyInput')?.focus();
    });
    $('cancelNativeReplyBtn')?.addEventListener('click',()=>{
      if(!activeChat)return;
      unlockedNativeChats.delete(activeChat.chatId);
      if($('chatReplyInput'))$('chatReplyInput').value='';
      if($('chatReplyStatus'))$('chatReplyStatus').textContent='';
      updateComposerVisibility(activeChat);
    });

    $('chatReplyForm')?.addEventListener('submit',async e=>{
      e.preventDefault();
      const input=$('chatReplyInput'),status=$('chatReplyStatus'),box=$('chatStreamMessages');
      const prompt=(input?.value||'').trim();
      const chat=activeChat,key=chatKey(chat);
      if(!prompt||!chat||pendingReplies.has(key)||$('chatReplyForm').hidden)return;
      const goal=wakeGoal(prompt);
      if(goal!==null){
        if(replyFiles.get(key)?.size){status.textContent='仅当前对话的资料不能转给协作任务';return;}
        if(goal.length>$('goal').maxLength){status.textContent='协作目标请限制在 1200 字以内';return;}
        workspace.openDrawer('create');
        $('goal').value=goal;
        $('goal').focus();
        if(Array.from($('primaryClient').options).some(o=>o.value===chat.lead)){
          $('primaryClient').value=chat.lead;
          $('primaryClient').onchange();
        }
        $('runMode').value='solo';
        $('runMode').onchange();
        if($('conversation').querySelector('option')&&Array.from($('conversation').options).some(o=>o.value===chat.chatId)){
          $('conversation').value=chat.chatId;
          $('conversation').onchange();
        }
        drafts.delete(key);
        input.value='';
        return;
      }
      const projectId=activeProjectId||serverProjectId;
      controllers.get('stream')?.abort();
      let selection;
      try{selection=workspace.replySelection();}catch(err){status.textContent=err.message;return;}
      $('replyTools').inert=true;
      pendingReplies.add(key);
      drafts.delete(key);
      $('chatReplySend').disabled=true;
      if(input)input.disabled=true;
      const leadName=chat.leadLabel||chat.lead||'主控';
      status.textContent='正在等待 '+leadName+' 回复…';

      // Immediately append user bubble + live pending bubble
      const userBubble=mk('div','chat-msg chat-msg-user');
      const uMeta=mk('div','chat-msg-meta');
      uMeta.append(mk('strong','','你'),mk('span','',new Date().toLocaleTimeString()));
      const uBody=mk('div');renderRichText(uBody,prompt);
      userBubble.append(uMeta,uBody);
      const pendingBubble=mk('div','chat-msg chat-msg-assistant chat-msg-pending');
      pendingBubble.textContent='正在等待 '+leadName+' 回复…';
      if(box){
        box.append(userBubble,pendingBubble);
        box.scrollTop=box.scrollHeight;
      }
      if(input)input.value='';

      try{
        const payload={
          projectId,
          chatId:chat.chatId,
          ...(replyFiles.get(key)?.size?{fileIds:[...replyFiles.get(key).keys()]}:{}),
          origin:chat.origin,
          lead:chat.lead,
          nativeSessionId:chat.nativeSessionId,
          title:chat.title,
          continuedFromNative:chat.continuedFromNative,
          ...selection,
          prompt
        };
        let partial='';
        const res=['local','kimi','opencode'].includes(chat.lead)?await localReply(payload,token=>{
          if(key!==chatKey(activeChat))return;
          partial+=token;
          pendingBubble.textContent=partial;
          if(box)box.scrollTop=box.scrollHeight;
        }):await hubFetch('hub/chat-reply',payload);
        replyFiles.delete(key);
        if(key===chatKey(activeChat))showAttachments(key);
        if(key!==chatKey(activeChat))return;
        pendingBubble.classList.remove('chat-msg-pending');
        pendingBubble.replaceChildren();
        const aMeta=mk('div','chat-msg-meta');
        aMeta.append(mk('strong','',leadName),mk('span','',new Date().toLocaleTimeString()));
        for(const name of res.reply?.filesRead||[])aMeta.append(mk('span','hub-tag','已读取 · '+name));
        skillTags(aMeta,res.reply?.skills);
        if(res.reply?.model)workspace.showReplyModel({lead:chat.lead,selection:res.reply});
        if(res.prepared?.continuedFromNative){
          aMeta.append(mk('span','hub-tag hub-tag-handover','已从原生对话续接'));
        }
        const aBody=mk('div');
        renderRichText(aBody,res.reply?.text||'');
        pendingBubble.append(aMeta,aBody);
        if(box)box.scrollTop=box.scrollHeight;

        if(res.prepared?.continuedFromNative){
          // Keep the native origin for merged history. Only the CLI continuation is writable.
          activeChat.continuedFromNative=true;
          $('chatHandoverBadge').hidden=false;
          updateComposerVisibility(activeChat);
        }
        status.textContent=res.prepared?.badge?('已回复 · '+res.prepared.badge):'已回复';
      }catch(err){
        if(key!==chatKey(activeChat)){
          drafts.set(key,prompt);
          return;
        }
        pendingBubble.classList.remove('chat-msg-pending');
        pendingBubble.classList.add('chat-msg-error');
        pendingBubble.textContent='回复失败：'+(err.message||'未知错误');
        status.textContent=err.message;
        input.value=prompt;
      }finally{
        pendingReplies.delete(key);
        if(key===chatKey(activeChat)){
          $('replyTools').inert=false;
          $('chatReplySend').disabled=input.disabled=false;
          if(!pendingBubble.isConnected)refreshStream().catch(handleError);
          else if(batchSubView==='chat'&&!document.querySelector('dialog[open]'))input.focus();
        }
      }
    });

    $('generateNarrativeBtn')?.addEventListener('click',async()=>{
      if(!bunnyTarget)return;
      const target=bunnyTarget;
      const btn=$('generateNarrativeBtn'),out=$('projectBunnyNarrative');
      btn.disabled=true;
      out.hidden=false;
      out.textContent='正在按需生成阶段汇报…';
      try{
        const res=await hubFetch('hub/project-bunny/narrative',{
          explicit:true,client:$('narrativeClient').value,
          ...(bunnyTarget.groupId?{groupId:bunnyTarget.groupId}:{projectId:bunnyTarget.projectId})
        });
        if(target===bunnyTarget)out.textContent=res.text||'（空）';
      }catch(e){
        if(target===bunnyTarget)out.textContent=e.message;
      }finally{btn.disabled=false;}
    });

    for(const [button,field] of [['goalFiles','goal'],['replyFiles','chatReplyInput'],['quickFiles','quickGoal']]){
      $(button).onclick=async()=>{
        const quick=field==='quickGoal';
        let project=quick?$('quickProject').value:'';
        $(button).disabled=true;
        try{
          if(quick&&!project){
            if(!confirm('先创建自由空间以保存资料？'))return;
            project=(await hubFetch('hub/projects',{action:'create-space'})).space.id;
            await loadWorkspaceSkeleton();
            $('quickProject').value=project;
          }
          $('spaceDrawer').showModal();
          const key=chatKey(activeChat);
          if(field==='chatReplyInput'&&!activeChat)throw Error('请选择对话');
          const chat=field==='chatReplyInput'&&activeChat?{
            projectId:activeProjectId||serverProjectId,chatId:activeChat.chatId,
            title:activeChat.title||activeChat.chatId,
            update(id,name){
              if(key!==chatKey(activeChat)||pendingReplies.has(key))throw Error('请回到原对话，等待回复完成');
              const files=replyFiles.get(key)||new Map();
              if(name)files.set(id,name);else files.delete(id);
              replyFiles.set(key,files);
              showAttachments(key);
            }
          }:null;
          await loadSpace(null,$(field),project,chat);
        }catch(e){$($('spaceDrawer').open?'spaceMessage':'quickStatus').textContent=e.message;}
        finally{$(button).disabled=false;}
      };
    }
    $('createSpaceBtn')?.addEventListener('click',async()=>{
      try{
        const res=await hubFetch('hub/projects',{action:'create-space',name:$('newSpaceNameInput').value.trim()});
        $('projectCreateStatus').textContent='已创建自由空间：'+res.space.name;
        $('newSpaceNameInput').value='';
        await loadWorkspaceSkeleton();
        $('projectCreateDrawer')?.close();
        enterProjectView(res.space.id,res.space.name);
      }catch(e){$('projectCreateStatus').textContent=e.message;}
    });
    $('openFolderBtn')?.addEventListener('click',async()=>{
      try{
        const res=await hubFetch('hub/projects',{action:'open-folder',path:$('importProjectPathInput').value.trim()});
        $('projectCreateStatus').textContent='已授权项目：'+res.project.name;
        $('importProjectPathInput').value='';
        await loadWorkspaceSkeleton();
      }catch(e){$('projectCreateStatus').textContent=e.message;}
    });
    $('importGitBtn')?.addEventListener('click',async()=>{
      try{
        const res=await hubFetch('hub/projects',{action:'import-git',path:$('importProjectPathInput').value.trim()});
        $('projectCreateStatus').textContent='已导入 Git 项目：'+res.project.name;
        $('importProjectPathInput').value='';
        await loadWorkspaceSkeleton();
      }catch(e){$('projectCreateStatus').textContent=e.message;}
    });
    $('sidebarGroupCancel')?.addEventListener('click',()=>{
      sidebarGroupMode=false;
      selectedGroupMembers.clear();
      if($('sidebarGroupName'))$('sidebarGroupName').value='';
      if(skeletonData)renderWorkspaceSkeleton(skeletonData);
    });
    $('sidebarGroupMerge')?.addEventListener('click',async()=>{
      const name=($('sidebarGroupName')?.value||'').trim();
      if(!name){if($('sidebarGroupHint'))$('sidebarGroupHint').textContent='请输入组名';$('sidebarGroupName')?.focus();return;}
      if(selectedGroupMembers.size<2){if($('sidebarGroupHint'))$('sidebarGroupHint').textContent='请至少勾选 2 个项目或自由空间';return;}
      const members=[...selectedGroupMembers.values()].map(m=>({type:m.type,key:m.key}));
      try{
        const res=await hubFetch('hub/groups',{action:'create',name,members});
        sidebarGroupMode=false;
        selectedGroupMembers.clear();
        if($('sidebarGroupName'))$('sidebarGroupName').value='';
        if(res.group?.id)collapsedGroups.delete(res.group.id);
        await loadWorkspaceSkeleton();
      }catch(err){
        if($('sidebarGroupHint'))$('sidebarGroupHint').textContent=err.message;
      }
    });

    $('createGroupBtn')?.addEventListener('click',async()=>{
      try{
        const members=[...document.querySelectorAll('#newGroupMembersList input:checked')].map(cb=>({type:cb.dataset.type,key:cb.value}));
        const res=await hubFetch('hub/projects',{action:'create-group',name:$('newGroupNameInput').value.trim(),members});
        $('projectCreateStatus').textContent='已创建组：'+res.group.name;
        $('newGroupNameInput').value='';
        await loadWorkspaceSkeleton();
      }catch(e){$('projectCreateStatus').textContent=e.message;}
    });

    $('srcTypeSelect')?.addEventListener('change',()=>{
      const t=$('srcTypeSelect').value;
      $('srcArgsInput').hidden=t==='directory';
      $('srcToolsInput').hidden=t!=='mcp';
    });
    $('saveSourceBtn')?.addEventListener('click',async()=>{
      try{
        const type=$('srcTypeSelect').value;
        const source={
          id:$('srcIdInput').value.trim(),
          name:$('srcNameInput').value.trim()||undefined,
          type,
          enabled:true,
          allowNativeMcp:$('srcAllowMcp').checked
        };
        const target=$('srcTargetInput').value.trim();
        if(type==='directory')source.path=target;
        else{
          source.command=target;
          source.args=$('srcArgsInput').value.trim()?JSON.parse($('srcArgsInput').value.trim()):[];
          if(type==='mcp')source.tools=$('srcToolsInput').value.trim()?JSON.parse($('srcToolsInput').value.trim()):[];
        }
        await hubFetch('hub/sources',{action:'upsert',source});
        $('sourcesStatus').textContent='已保存外部源：'+source.id;
        await loadSourcesDrawer();
      }catch(e){$('sourcesStatus').textContent=e.message;}
    });

    const origBoot=workspace.boot;
    workspace.boot=async function(project){
      origBoot(project);
      localProject=project;
      serverProjectId=project?.projectId||null;
      activeProjectId=serverProjectId;
      activeProjectName=project?.name||'Workspace';
      renderLeadFilters();
      const params=new URLSearchParams(location.search);
      const deepProject=params.get('projectId')||params.get('project');
      if(deepProject&&deepProject!==serverProjectId){
        await enterProjectView(deepProject,null,{runId:params.get('id'),session:params.get('session'),
          tab:params.get('tab')||'',pane:params.get('pane'),view:params.get('view')});
      }else if(project?.mode==='hub'||params.get('view')==='workspace'){
        await enterWorkspaceView();
      }else{
        updateBreadcrumb();
        updateTopBunnyButton();
        subscribeSse('project',serverProjectId);
        loadWorkspaceSkeleton().catch(()=>{});
      }
    };
  }

  // A pair of lightweight wave surfaces. Only the two groups animate,
  // leaving the paths static and keeping all geometry independent of user input.
  const signal=document.querySelector('.signal-art');
  const lines=Array.from({length:23},(_,i)=>
    '<path d="M0 '+(138+i)+' C165 '+(32+3*i)+' 173 '+(198-4*i)+' 298 '+(72+2*i)+' S460 '+(30+6*i)+' 590 '+(122-5*i)+'"/>').join('');
  const ribbon=Array.from({length:18},(_,i)=>
    '<path d="M0 '+(122-i)+' Q95 '+(77+i*5)+' 206 '+(95+i*2)+' T385 '+(88-i*2)+' T590 '+(48+i*6)+'"/>').join('');
  signal.innerHTML='<svg viewBox="0 0 550 175" preserveAspectRatio="none" fill="none"><defs>'+
    '<linearGradient id="spectrum"><stop stop-color="#908aff"/><stop offset=".52" stop-color="#795aff"/><stop offset=".84" stop-color="#499ddc"/><stop offset="1" stop-color="#0dc2b9"/></linearGradient></defs>'+
    '<g opacity=".46" stroke="url(#spectrum)" stroke-width="1">'+lines+'</g>'+
    '<g opacity=".68" stroke="white" stroke-width=".95">'+ribbon+'</g></svg>';
  wireHubUi();
})();
