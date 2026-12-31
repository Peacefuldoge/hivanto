'use strict';
// Only the foreground batch mounts a live panel. Tabs retain opaque run ids,
// not transcripts, message contents, local addresses, or Dot capabilities.
const workspace=(()=>{
  const health={normal:'巡检正常',decision:'等待决策',attention:'需要关注',offline:'监控连接中断',paused:'已暂停',done:'批次完成'};
  const vendors={codex:'Codex',antigravity:'Antigravity',deepseek:'DeepSeek'};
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
    const b=el('span','watch-bunny');
    paintBunny(b,tint);
    b.dataset.health=h;
    b.append($('watchBunny').content.cloneNode(true));
    b.title=health[h];
    return b;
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
  function openDrawer(id){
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
      for(const group of groupBy(records).values()){
        const r=latest(group);
        if(!r.desktop&&r.sessionId?.startsWith('workspace:'))picker.add(new Option(caption(r),r.sessionId));
      }
      $('conversationNote').hidden=true;
      picker.onchange=()=>{
        $('conversationNote').hidden=picker.value==='new';
        const box=$('autoWatch');
        box.checked=picker.value==='new'||records.find(r=>r.sessionId===picker.value)?.autoWatch!==false;
        delete box.dataset.chosen;
      };
    }
    if(id==='details'){
      const row=records.find(chosen);
      $('alias').hidden=!row?.sessionId;
      $('chatName').value=row?.alias||aliases.get(row?.sessionId)||'';
    }
    const dialog=$(id);
    dialog.showModal();
    if(id==='spaceDrawer')loadSpace().catch(e=>$('spaceMessage').textContent=e.message);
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
  function sidebar(groups){
    const list=$('sessions'),q=$('search').value.trim().toLowerCase();
    const parts=new Map();
    for(const group of groups.values()){
      const r=latest(group);
      const match=group.find(x=>[x.id,x.sessionId,src(x),caption(x),x.nativeTitle,x.title].join(' ').toLowerCase().includes(q));
      if(!match)continue;
      const label=r.sessionId?(group.some(x=>x.status==='running')?'进行中':'最近对话'):r.desktop?'未绑定对话':'空间任务';
      if(!parts.has(label))parts.set(label,[]);
      const button=el('button','conversation');
      const title=literal('b',caption(r));
      button.title=caption(r);
      const h=mood(group);
      button.append(status(r),title);
      if(h){
        const batch=group.find(row=>watched(row)&&row.watch.health===h);
        const icon=bunny(h,batch.watch.tint);
        icon.title=health[h]+' · '+short(batch);
        button.append(icon);
      }
      const subtitle=literal('small',[originOf(r),r.sessionId?text(group.length+' 个批次'):short(r),
        text(r.ambiguous?'归属待确认':names[r.status])].join(' · '));
      button.append(subtitle);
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
    const monitor=page==='monitor',rows=monitor?records.filter(watched):records;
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
    $('search').oninput=()=>sidebar(groupBy(records));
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
  function translate(){last='';render(records,lastState);}
  return {caption,boot,describe,enter,render,translate,watch,locate,locationFor,error,offline,online};
})();
