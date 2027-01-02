(()=>{
  'use strict';
  const $=id=>document.getElementById(id);
  const ROOT='/root';
  const federated=document.documentElement.hasAttribute('data-federated');
  const project=federated&&new URLSearchParams(location.search).get('projectId');
  const scopedUrl=path=>project?path+(path.includes('?')?'&':'?')+'projectId='+encodeURIComponent(project):path;
  const embedded=document.documentElement.hasAttribute('data-embedded') && window.workstation;
  const glyphs={
    system:'M2 4h20v13H2z M12 17v4 M8 21h8',
    dark:'M21 13A9 9 0 1 1 11 3a7.5 7.5 0 0 0 10 10Z',
    light:'M17 12a5 5 0 1 1-10 0a5 5 0 1 1 10 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
    branch:'M6 3v12M6 15c0-6 12-2 12-8 M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    graph:'M5 10h14M12 5v5M5 10v5M19 10v5M12 10v5 M9 2h6v4H9z M2 15h6v6H2z M16 15h6v6h-6z M10 15h4v6h-4z',
    more:'M5 12h.1m6.9 0h.1m6.9 0h.1 M6 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0m7 0a1 1 0 1 1-2 0 1 1 0 1 1 2 0m7 0a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
    chat:'M21 14a4 4 0 0 1-4 4H9l-6 4V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4zM8 9h8m-8 4h5',
    flow:'M4 4h8v4H4zM12 10h8v4h-8zM6 16h8v4H6z M2 2v20',
    gauge:'M3 18a10 10 0 1 1 18 0H3z M12 15l5-6M6 12h1m5-6v1m5 5h1',
    signal:'M4 5a10 10 0 0 0 0 14 M20 5a10 10 0 0 1 0 14 M8 8a5.7 5.7 0 0 0 0 8m8-8a5.7 5.7 0 0 1 0 8 M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    refresh:'M20 11a8 8 0 0 0-14-5L3 9m0-5v5h5 M4 13a8 8 0 0 0 14 5l3-3m0 5v-5h-5',
    play:'M7 4l12 8-12 8Z',pause:'M8 5v14 M16 5v14',prev:'M17 5l-9 7 9 7z M5 5v14',next:'M7 5l9 7-9 7z M19 5v14',
    left:'M14 6l-6 6 6 6',right:'M9 6l6 6-6 6',chevron:'M6 9l6 6 6-6',
    arrow:'M4 12h16m-5-5 5 5-5 5',both:'M3 8h17m-4-4 4 4-4 4 M21 16H4m4-4-4 4 4 4',
    stack:'M12 3 2 8l10 5 10-5zM2 12l10 5 10-5 M2 16l10 5 10-5',
    search:'M18 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM16 16l5 5',
    lead:'M12 3l8 4.5v9L12 21l-8-4.5v-9z M4 7.5l8 4.5 8-4.5M12 12v9',
    code:'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
    test:'M8 3h8M10 3v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3 M8 14h8',
    verify:'M12 2l8 3v6c0 5-4 9-8 11-4-2-8-6-8-11V5z M8 11l3 3 5-5',
    person:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v2',
    cross:'M6 6l12 12M6 18 18 6',clock:'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0ZM12 6v6l4 2',
    check:'M4 12l5 5L20 6',inactive:'M2 2l20 20 M5 10a7 7 0 0 0 9 9M19 14A7 7 0 0 0 10 5',
    phone:'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z M11 18h2',
  };
  const icon=(key,size=16)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${key==='play'?'currentColor':'none'}" stroke="currentColor" stroke-width="${key==='pause'?3:1.8}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[key]||glyphs.person}"/></svg>`;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=num=>String(num).padStart(2,'0');
  const hh=t=>{const d=new Date(t);return [d.getHours(),d.getMinutes(),d.getSeconds()].map(pad).join(':')};
  const date=t=>{const d=new Date(t);return `${pad(d.getMonth()+1)}/${pad(d.getDate())}`};
  const elapsed=ms=>{const sec=Math.max(0,Math.round(ms/1000));return sec<60?`${sec} 秒`:sec<3600?`${Math.floor(sec/60)} 分 ${pad(sec%60)} 秒`:`${Math.floor(sec/3600)} 时 ${Math.floor(sec/60)%60} 分`};
  const names={ready:'未开始',running:'运行中',done:'已完成',failed:'失败',paused:'已暂停',stop:'已中止',unknown:'未确认',blocked:'阻塞中'};
  const kindName={start:'开始任务',resume:'唤回',done:'交付',message:'消息',progress:'进度',stop:'中止',failed:'失败',end:'本轮结束'};
  const stateBadge=key=>`<span class="state ${esc(key)}">${names[key]||'未确认'}</span>`;
  const direct=e=>e.kind==='message'&&!e.board&&e.who!==ROOT&&e.to!==ROOT;
  const state={data:null,run:null,tab:'map',follow:true,cursor:null,selected:'',route:'all',who:'',pair:null,q:'',msgLimit:24,logLimit:14};
  // A workspace can replace its iframe on every conversation switch. Persist
  // only viewing preferences within this browser tab, never events or grants.
  const workspace=federated&&window!==parent;
  const viewKey=id=>'hivantoji.panel.'+id;
  function rememberView(){
    if(!federated||!state.run||!snap)return;
    const {tab,cursor,selected,route,who,pair,oneWay,q,tree,treeScope,planIndex}=state;
    const seq=cursor===null?null:snap.steps[snap.idx]?.seq;
    try{
      sessionStorage.setItem(viewKey(state.run.id),JSON.stringify({
        tab,cursor,seq,selected,route,who,pair,oneWay,q:q.slice(0,1000),tree,treeScope,planIndex
      }));
    }catch{/* Storage is optional, e.g. in a restricted browser. */}
  }
  function restoreView(run){
    let saved;
    try{saved=JSON.parse(sessionStorage.getItem(viewKey(run.id)));}catch{}
    const validTab=tab=>Array.from($('tabs').children).some(b=>b.dataset.tab===tab);
    const requested=new URLSearchParams(location.search).get('tab');
    state.tab=validTab(requested)?requested:validTab(saved?.tab)?saved.tab:'map';
    if(!saved)return;
    const member=k=>typeof k==='string'&&Object.hasOwn(run.agents,k);
    if(member(saved.selected))state.selected=saved.selected;
    if(member(saved.who))state.who=saved.who;
    if(Array.isArray(saved.pair)&&saved.pair.length===2&&saved.pair.every(member)){
      state.pair=saved.pair;state.oneWay=saved.oneWay===true;
    }
    if(['all','peer','lead','board'].includes(saved.route))state.route=saved.route;
    if(typeof saved.q==='string')state.q=saved.q;
    if(typeof saved.tree==='string')state.tree=saved.tree;
    if(['run','repo'].includes(saved.treeScope))state.treeScope=saved.treeScope;
    if(Number.isSafeInteger(saved.planIndex))state.planIndex=saved.planIndex;
    if(state.tab!=='resources'&&Number.isSafeInteger(saved.cursor)){
      const i=saved.seq!=null?run.events.findIndex(e=>e.seq===saved.seq):saved.cursor;
      if(i>=0&&i<run.events.length)state.cursor=i;
    }
  }
  let snap=null,timer=null,etag='',loading=false,stopped=false,heartbeat=null,net='pending',lastReceived=0;
  let elements={};
  for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon);
  const theme=$('theme');
  if(workspace){
    // The same-origin workstation controls the iframe, including history reloads.
    theme.parentElement.hidden=true;
    document.documentElement.dataset.workspace='';
    $('footnote').before(document.querySelector('.timebar'));
    $('watch').querySelector('summary').onclick=e=>{
      if(typeof parent.openBatchWatch==='function'&&state.run){
        e.preventDefault();
        parent.openBatchWatch(state.run.id,$('watchRecords').cloneNode(true));
      }
    };
  }else{
    const apply=value=>{
      theme.value=['dark','light'].includes(value)?value:'system';
      document.documentElement.dataset.theme=theme.value;
      theme.previousElementSibling.innerHTML=icon(theme.value);
      theme.parentElement.title='外观主题 · '+({system:'跟随系统',light:'浅色',dark:'深色'})[theme.value];
    };
    try{apply(localStorage.getItem('hivantoji.theme'));}catch{apply('system');}
    theme.onchange=()=>{
      apply(theme.value);
      try{localStorage.setItem('hivantoji.theme',theme.value);}catch{/* Storage may be disabled by the native host. */}
    };
    window.addEventListener('storage',e=>{if(e.key==='hivantoji.theme')apply(e.newValue);});
  }
  if($('phoneBtn')&&!workspace&&!document.documentElement.hasAttribute('data-mcp')){
    const phoneBtn=$('phoneBtn'),phonePanel=$('phonePanel');
    let phoneBusy=false,phoneNet='';
    const syncPhoneTtl=()=>{
      const control=$('phoneApprove').checked;
      $('phoneStart').textContent=control?'开启审批共享':'开启只读共享';
      for(const opt of $('phoneTtl').options)opt.disabled=control&&!['30','60','unlimited'].includes(opt.value);
      if(control&&$('phoneTtl').selectedOptions[0]?.disabled)$('phoneTtl').value='30';
    };
    const updatePhone=async(payload)=>{
      if(phoneBusy&&payload?.action!=='stop')return;
      phoneBusy=true;
      $('phoneStart').disabled=true;
      try{
        const init=payload?{method:'POST',headers:{'X-Swarm-View':'1','Content-Type':'application/json'},body:JSON.stringify(payload)}
          :{headers:{'X-Swarm-View':'1'}};
        const res=await fetch(scopedUrl('mobile'),{...init,cache:'no-store'});
        if(res.status===403||res.status===404){phoneBtn.hidden=true;phonePanel.hidden=true;return;}
        const body=await res.json().catch(()=>({}));
        if(!res.ok)throw Error(body.error||'手机共享操作失败');
        phoneBtn.hidden=false;
        const {active,interfaces=[],configured,ephemeral}=body;
        phoneBtn.dataset.active=active?'true':'false';
        $('phoneQrBox').hidden=!active;
        $('phoneForm').hidden=!configured||!!active||!interfaces.length;
        $('phoneQr').hidden=!active?.qr;
        if(active?.qr)$('phoneQr').src=active.qr;
        else $('phoneQr').removeAttribute('src');
        if(active){
          const exp=active.expires===null?'无限制':hh(active.expires);
          const tag=active.id?active.id.slice(0,8):'待命';
          $('phoneStatus').textContent=(active.paired?'手机已连接':'请用手机相机扫码')+' · '+tag+' · '+active.address+' · '+exp+(active.ephemeral?' · 临时证书（断开即毁，首次打开请点继续访问）':'');
        }else{
          const sig=JSON.stringify(interfaces);
          if(phoneNet!==sig){
            phoneNet=sig;
            const prev=$('phoneNic').value;
            $('phoneNic').replaceChildren(...interfaces.map(x=>{const o=document.createElement('option');o.value=x.address;o.textContent=x.address+' · '+x.name;return o;}));
            if(interfaces.some(x=>x.address===prev))$('phoneNic').value=prev;
          }
          $('phoneStatus').textContent=!configured?'手机共享已关闭，请配置 HTTPS 证书与私钥（HIVANTOJI_PHONE_CERT / KEY）':
            interfaces.length?(ephemeral?'将自动生成临时内存 HTTPS 证书（断开即毁，不落盘）；手机首次打开请在证书提示页选择继续访问。':'仅限 HTTPS 私网，扫码凭据两分钟内一次有效。'):'未发现可用的私有 IPv4 地址';
        }
      }catch(e){$('phoneStatus').textContent=e.message||'手机共享暂不可用';}
      finally{phoneBusy=false;$('phoneStart').disabled=false;}
    };
    $('phoneApprove').onchange=syncPhoneTtl;
    syncPhoneTtl();
    phoneBtn.onclick=()=>{
      const open=phonePanel.hidden;
      phonePanel.hidden=!open;
      phoneBtn.setAttribute('aria-expanded',String(open));
      if(open){
        const running=state.run?.status==='running';
        if(!running)$('phoneApprove').checked=false;
        $('phoneApprove').disabled=!running;
        syncPhoneTtl();
        $('about').hidden=true;
        void updatePhone();
      }
    };
    $('closePhone').onclick=()=>{phonePanel.hidden=true;phoneBtn.setAttribute('aria-expanded','false');};
    $('phoneStart').onclick=()=>updatePhone({
      action:'start',id:state.run?.id,address:$('phoneNic').value,
      minutes:$('phoneTtl').value==='unlimited'?'unlimited':Number($('phoneTtl').value),
      control:$('phoneApprove').checked,includeText:$('phoneBody').checked
    });
    $('phoneStop').onclick=()=>updatePhone({action:'stop'});
    void updatePhone();
    setInterval(()=>{if(!phonePanel.hidden)void updatePhone();},2000);
  }
  const name=key=>elements[key]?.role||key.split('/').pop();
  const label=(k)=>esc(name(k));
  const nickname=k=>elements[k]?.name||k.split('/').pop();
  function config(key){
    if(key===ROOT)return ['lead','blue'];
    const role=name(key);
    if(/验收|审查|复核|审核/.test(role))return ['verify','purp'];
    if(/测试|验证|核查/.test(role))return ['test','amber'];
    if(/实现|开发|工程/.test(role))return ['code','green'];
    if(/研究|调查/.test(role))return ['search','purp'];
    return ['person',['blue','purp','green','amber'][Math.max(0,Object.keys(elements).indexOf(key))%4]];
  }
  const tint=key=>`--tone:var(--${config(key)[1]})`;
  const avatar=(key,size='')=>`<span class="avatar ${size}" style="${tint(key)}">${icon(config(key)[0],size==='mini'?14:size==='big'?22:17)}</span>`;
  function tag(what,cls=''){return `<span class="origin ${cls}">${esc(what)}</span>`}
  const noResults=(title,info='')=>`<div class="empty">${icon('graph',27)}<strong>${esc(title)}</strong>${esc(info)}</div>`;
  function scheduleText(){
    if(stopped)return '已停止';
    if(net==='error')return '连接中断';
    if(net==='pending')return '连接中';
    return '已连接';
  }
  function announce(str){$('announce').textContent=str}
  function showNet(n){
    net=n;
    $('net').textContent=scheduleText();
    $('connection').dataset.net=n;
    $('checked').textContent=lastReceived?`最近刷新 ${hh(lastReceived)}`:'未收到数据';
    const warn=$('alert');
    let issue='';
    if(stopped)issue='视窗服务已停止。保留最后一次数据，可以继续回看。';
    else if(n==='error')issue='暂时无法连接，正在重试。'+(lastReceived?'最后同步 '+hh(lastReceived)+'，记录可能已过期。':'');
    else if(state.data?.missing||state.data?.skipped)issue=`有 ${state.data.missing} 份成员记录未就绪，${state.data.skipped} 条记录未能读取。仅显示已确认事件。`;
    warn.hidden=!issue;warn.textContent=issue;
    $('refresh').disabled=stopped;
  }
  function allSteps(){
    const run=state.run;
    const steps=run.events.slice();
    // The workstation already persists the coordinator's terminal event.
    // Only the standalone transcript reader needs a synthetic end marker.
    if(run.end&&!embedded&&!federated)steps.push({t:Math.max(run.end,steps.at(-1).t),kind:'end',who:ROOT,to:'',text:''});
    return steps;
  }
  function snapshot(){
    const run=state.run,steps=allSteps(),last=steps.length-1;
    const idx=state.cursor===null?last:Math.min(last,state.cursor);
    const moment=steps[idx].t,events=steps.slice(0,idx+1);
    const status=Object.fromEntries(Object.keys(elements).map(k=>[k,k===ROOT?'running':'ready']));
    for(const e of events){
      if(e.rejection&&!e.rejection.retrying&&/^M[1-8]$/.test(e.rejection.member))
        status[ROOT+'/'+e.rejection.member]='failed';
      if(e.kind==='reassign'&&status[e.to])status[e.to]='ready';
      if(e.kind==='start'||e.kind==='resume')status[e.who]='running';
      else if(['done','failed','stop'].includes(e.kind))status[e.who]=e.kind;
      else if(e.kind==='progress'&&e.text.startsWith('【阻塞】'))status[e.who]='blocked';
      else if(e.kind==='progress'&&e.text.startsWith('【恢复】'))status[e.who]='running';
    }
    if(run.end&&idx===last){
      status[ROOT]=run.status;
      for(const k of Object.keys(status))if(k!==ROOT&&['running','blocked'].includes(status[k]))status[k]='unknown';
    }
    const phase=run.stages.filter(s=>s.t<=moment).at(-1);
    const messages=events.filter(e=>e.kind==='message');
    return {steps,idx,last,events,messages,phase,status,moment,atEnd:state.cursor===null};
  }
  function activity(){
    const live=state.data.runs.at(-1),selected=state.run;
    const past=selected.id!==live.id;
    const short=r=>r.id.slice(0,8);
    const active=live.status==='running';
    const rework=active&&(live.worktrees?.some(t=>t.status==='rework')||
      live.worktrees?.findLast(t=>t.kind==='candidate')?.status==='rejected'||
      live.events.at(-1)?.rejection?.retrying);
    $('activity').dataset.active=active&&net==='ok';
    $('projectStatus').textContent=net!=='ok'?'上次同步记录':
      !active?(live.sessionId?'对话空闲':state.data.grouped?'未绑定批次':'项目空闲'):rework?'当前协作 · 返工中':'当前协作 · 运行中';
    $('batchStatus').textContent=(active?'批次 ':'最近批次 ')+short(live)+' · '+
      (names[live.status]||'未确认')+' · '+hh(live.events.at(-1).t);
    $('historyNote').hidden=!past&&snap.atEnd;
    $('pinnedStatus').textContent=(past?'正在查看历史 ':'正在回放 ')+short(selected);
    inheritanceHistory(state.data.runs,selected,id=>{
      state.follow=false;
      choose(state.data.runs.find(r=>r.id===id),true);
    });
  }
  const watchHealth={normal:'巡检正常',attention:'需要关注',decision:'等待决策',done:'批次完成',paused:'已暂停',offline:'监控连接中断'};
  const watchCodes={
    W01:'批次完成',W02:'批次失败',W03:'等待用户输入',W04:'成员长时间无活动',W05:'长时间未确认进展',
    W06:'前置任务阻塞',W07:'测试连续失败',W08:'审查连续退回',W09:'额度耗尽',W10:'反复调整仍无交付',
    W11:'未收到心跳',W12:'实时采集不可用'
  };
  // Use only the selected execution's published events, never the replay cursor.
  // A root resume can reuse a batch id. Earlier deliveries belong to the old turn.
  function gardenStage(run){
    if(run.status==='done')return 'flower';
    if(run.status==='archive')return '';
    const phase=run.delivery?.phase??window.workstation?.phaseFor?.(run);
    if(['test','review'].includes(phase))return 'bud';
    let stage='';
    for(const event of run.events){
      if(event.who===ROOT){
        if(event.kind==='resume'||event.kind==='start')stage='sprout';
      }else if(event.who){
        if(event.kind==='done')stage='bud';
        else if(stage!=='bud'&&['start','resume'].includes(event.kind))stage='stem';
      }
    }
    if(phase==='work'&&stage!=='bud')return 'stem';
    return stage;
  }
  function showWatch(run){
    const box=$('watch'),watch=run.watch;
    $('watchWaiting').hidden=watch?.health!=='waiting';
    box.hidden=watch?.enabled!==true;
    if(box.hidden||box.dataset.batch!==run.id)box.open=false;
    if(box.hidden){
      delete box.dataset.batch;
      delete box.dataset.garden;
      return;
    }
    for(let i=0;i<5;i++){
      const color=watch.tint?.[i];
      box.style.setProperty('--bunny-'+i,/^#[0-9a-f]{6}$/i.test(color)?color:'');
    }
    const stage=gardenStage(run);
    const changed=box.dataset.batch!==run.id||(box.dataset.garden||'')!==stage;
    box.dataset.batch=run.id;
    if(changed){
      if(stage)box.dataset.garden=stage;
      else delete box.dataset.garden;
      if(workspace)parent.updateWatchGarden?.(run.id);
    }
    box.toggleAttribute('data-record',run.status==='done'&&!watch.active);
    // Watch is a separate snapshot. Never move the activity cursor or synthesize a roster member.
    const live=run.status==='running',unavailable=live&&net!=='ok';
    const health=unavailable||!Object.hasOwn(watchHealth,watch.health)?'offline':watch.health;
    if(box.dataset.health!==health){
      box.dataset.health=health;
      $('watchHealth').textContent=watchHealth[health];
    }
    const meta=[
      !snap.atEnd?'本批次最新监控快照':!live?'监控记录':'',
      run.id.slice(0,8),watch.checkedAt?'上次巡检 '+hh(watch.checkedAt):'',
      watch.dot?.enabled?'Dot 摘要已开放':'',
      watch.dot?.confirmation?'本人确认 · '+({read:'Dot 已读取',sent:'已发提醒，手机送达未知',mobile:'手机已收到通知'})[watch.dot.confirmation]:'',
      watch.muted?'通知已静默':'',
      ({queued:'通知排队中',accepted:'通知已提交',failed:'通知提交失败'})[watch.delivery]
    ].filter(Boolean).join(' · ');
    const sub=$('watchMeta');
    if(sub.source!==meta)sub.textContent=sub.source=meta;
    const rows=(Array.isArray(watch.incidents)?watch.incidents:[])
      .filter(i=>i&&Object.hasOwn(watchCodes,i.code)&&Number.isFinite(i.at))
      .sort((a,b)=>Number(b.open)-Number(a.open)||b.at-a.at).slice(0,8);
    const list=$('watchRecords');
    const html=rows.map(i=>'<p><time>'+hh(i.at)+'</time><span>'+
      (/^M[1-8]$/.test(i.member)?esc(i.member)+' · ':'')+watchCodes[i.code]+
      (i.code==='W02'&&run.failure?' · '+esc(run.failure):'')+'</span>'+
      (!i.open&&i.code!=='W01'?'<small>事件已关闭</small>':'')+'</p>').join('')||'暂无监控事件';
    if(list.source!==html)list.innerHTML=list.source=html;
  }
  const decisionState={runId:'',key:'',fetching:false,lastAt:0};
  function renderDecisionBox(data){
    const box=$('decisionBox');
    if(!box)return;
    const list=Array.isArray(data?.pending)?data.pending:[];
    if(!list.length){
      decisionState.key='';
      box.hidden=true;
      box.innerHTML='';
      return;
    }
    const key=(data.id||'')+'|'+(data.epoch||'')+'|'+list.map(q=>q.id).join(',');
    if(decisionState.key===key)return;
    decisionState.key=key;
    box.hidden=false;
    box.innerHTML='';
    for(const q of list){
      const wrap=document.createElement('div');
      const head=document.createElement('div');
      head.className='decision-head';
      head.textContent=Array.isArray(q.plan)?'派发前确认 · 核对分工、模型与思考强度':(q.member==='lead'?'主控':q.member)+' · 等待决策';
      wrap.append(head);
      const pickers=new Map();
      if(Array.isArray(q.plan)&&q.plan.length){
        const planEl=document.createElement('div');
        planEl.className='decision-plan';
        for(const m of q.plan){
          const item=document.createElement('div');
          item.className='decision-member';
          const top=document.createElement('div');
          top.className='decision-member-top';
          top.innerHTML=`<b>${esc(m.role||m.id)}</b><span>${esc(m.provider)}</span>`;
          const task=document.createElement('p');
          task.className='decision-task';
          task.textContent=m.task||'';
          const selects=document.createElement('div');
          selects.className='decision-selects';
          const mLabel=document.createElement('label');
          mLabel.textContent='模型 ';
          const mSel=document.createElement('select');
          const mOpts=[...new Set([...(m.models||[]),...(m.model?[m.model]:[])])];
          for(const v of mOpts.length?mOpts:['']){
            const opt=document.createElement('option');
            opt.value=v;opt.textContent=v||'默认';
            if(v===m.model)opt.selected=true;
            mSel.append(opt);
          }
          mLabel.append(mSel);
          const eLabel=document.createElement('label');
          eLabel.textContent='思考强度 ';
          const eSel=document.createElement('select');
          const eOpts=['',...new Set([...(m.efforts||[]),...(m.effort?[m.effort]:[])].filter(Boolean))];
          for(const v of eOpts){
            const opt=document.createElement('option');
            opt.value=v;opt.textContent=v||'默认强度';
            if(v===(m.effort||''))opt.selected=true;
            eSel.append(opt);
          }
          eLabel.append(eSel);
          selects.append(mLabel,eLabel);
          item.append(top,task,selects);
          planEl.append(item);
          pickers.set(m.id,{mSel,eSel});
        }
        wrap.append(planEl);
      }else{
        const p=document.createElement('p');
        p.className='decision-task';
        p.textContent=q.question||'';
        wrap.append(p);
      }
      const note=document.createElement('input');
      note.type='text';
      note.className='decision-note';
      note.maxLength=400;
      note.placeholder='打回修改时填写批注（批准时可选）';
      if(!q.hold)wrap.append(note);
      const err=document.createElement('div');
      err.className='decision-err';
      err.hidden=true;
      const actions=document.createElement('div');
      actions.className='decision-actions';
      const send=async(action,btn)=>{
        const text=note.value.trim();
        if(action==='return'&&!text){err.hidden=false;err.textContent='打回修改请先填写批注';return;}
        err.hidden=true;
        btn.disabled=true;
        try{
          const payload={id:data.id,epoch:data.epoch,request:q.id,action,note:text};
          if(action==='continue'&&pickers.size){
            payload.models=Object.fromEntries([...pickers.entries()].map(([id,{mSel,eSel}])=>[id,{model:mSel.value,effort:eSel.value}]));
          }
          const res=await fetch(scopedUrl('decision'),{method:'POST',headers:{'X-Swarm-View':'1','Content-Type':'application/json'},body:JSON.stringify(payload)});
          if(!res.ok){
            const j=await res.json().catch(()=>({}));
            throw Error(j.error||'提交失败，请刷新重试');
          }
          decisionState.key='';
          box.hidden=true;
          box.innerHTML='';
        }catch(e){
          btn.disabled=false;
          err.hidden=false;
          err.textContent=e.message||'提交失败';
        }
      };
      if(q.options){
        q.options.forEach((v,i)=>{
          const b=document.createElement('button');
          b.type='button';b.className='decision-btn'+(i===0?' primary':'');
          b.textContent=(i?'B · ':'A · ')+v;
          b.onclick=()=>send(i?'B':'A',b);
          actions.append(b);
        });
      }else if(q.hold){
        const b=document.createElement('button');
        b.type='button';b.className='decision-btn primary';
        b.textContent='继续派发';
        b.onclick=()=>send('resume',b);
        actions.append(b);
      }else{
        const rev=document.createElement('button');
        rev.type='button';rev.className='decision-btn';
        rev.textContent='打回修改';
        rev.onclick=()=>send('return',rev);
        const ok=document.createElement('button');
        ok.type='button';ok.className='decision-btn primary';
        ok.textContent='批准并开始';
        ok.onclick=()=>send('continue',ok);
        actions.append(rev,ok);
      }
      wrap.append(actions,err);
      box.append(wrap);
    }
  }
  function syncDecision(run,rootStatus){
    const box=$('decisionBox');
    if(!box||document.documentElement.hasAttribute('data-mcp'))return;
    if(!run||rootStatus!=='running'){
      decisionState.runId=run?.id||'';
      renderDecisionBox({pending:[]});
      return;
    }
    const now=Date.now();
    if(decisionState.fetching||(decisionState.runId===run.id&&now-decisionState.lastAt<1200))return;
    decisionState.runId=run.id;
    decisionState.fetching=true;
    decisionState.lastAt=now;
    fetch(scopedUrl('decision?id='+encodeURIComponent(run.id)),{headers:{'X-Swarm-View':'1'},cache:'no-store'})
      .then(r=>r.ok?r.json():null)
      .then(data=>{if(data&&state.run?.id===run.id)renderDecisionBox(data);})
      .catch(()=>{})
      .finally(()=>{decisionState.fetching=false;});
  }
  function frame(){
    const {run,tab}=state;
    const {status,idx,last,moment,atEnd,messages,phase}=snap;
    if(embedded)activity();
    showWatch(run);
    const children=Object.keys(elements).filter(k=>k!==ROOT);
    const working=children.filter(k=>status[k]==='running').length;
    const done=children.filter(k=>status[k]==='done').length;
    $('count').textContent=run.mode==='solo'?'单智能体 · 仅当前对话':`${children.length+1} 名成员 · ${working?working+' 名子成员执行中':'子成员完成 '+done+'/'+children.length}`;
    $('status').innerHTML=stateBadge(status[ROOT]);
    $('duration').textContent=elapsed((atEnd&&!run.end&&net==='ok'?Math.max(moment,Date.now()):moment)-run.start);
    $('mode').textContent=!atEnd?'历史回放':run.end?'历史批次':net==='ok'?'跟踪中':'上次记录';
    const modeNames={solo:'独立',native:'原生',homogeneous:'同厂商',federated:'跨厂商'};
    if(Object.hasOwn(modeNames,run.mode))$('mode').textContent=modeNames[run.mode]+' · '+$('mode').textContent;
    const failBox=$('failureNote');
    if(failBox){
      const failed=status[ROOT]==='failed';
      const failedEvent=failed?snap.events.findLast(e=>e.kind==='failed'&&e.text):null;
      const rawReason=failed?(run.failure||failedEvent?.text||'执行失败，请在主控对话查看原因'):'';
      const reason=rawReason.replace(/^执行失败：/,'');
      failBox.hidden=!failed;
      if(failed)failBox.innerHTML=`<strong>异常原因</strong><span>${esc(reason)}</span>`;
    }
    const doneBox=$('doneNote');
    if(doneBox){
      const hasDelivery=Boolean($('deliveryView'));
      const showDone=status[ROOT]==='done'&&hasDelivery&&tab!=='delivery';
      doneBox.hidden=!showDone;
      if(showDone&&!doneBox.dataset.ready){
        doneBox.dataset.ready='1';
        doneBox.innerHTML='<span>本批次已完成 · 可前往「交付」页查看本批成果汇总</span><button type="button" class="done-jump" data-action="go-delivery">查看交付摘要</button>';
        doneBox.onclick=ev=>{
          if(!ev.target.closest?.('[data-action="go-delivery"]'))return;
          state.tab='delivery';
          render();
          rememberView();
        };
      }
    }
    syncDecision(run,status[ROOT]);
    $('msgCount').textContent=messages.length;
    document.querySelector('.timebar').hidden=$('roster').hidden=tab==='resources'||federated&&tab==='delivery';
    $('footnote').hidden=federated&&tab==='delivery';
    if(workspace)$('board').dataset.view=tab;
    for(const b of $('tabs').querySelectorAll('button')){
      $(b.dataset.tab+'View').hidden=b.dataset.tab!==tab;
      b.setAttribute('aria-pressed',b.dataset.tab===tab);
    }
    $('scrubber').max=last;$('scrubber').value=idx;
    $('scrubber').style.setProperty('--pct',`${last?100*idx/last:100}%`);
    $('scrubber').setAttribute('aria-valuetext',`${hh(moment)}，第 ${idx+1} 个事件，共 ${last+1} 个`);
    $('phase').textContent=phase?.label||kindName[snap.steps[idx].kind]||'协作中';
    $('now').textContent=`${hh(moment)} · ${idx+1} / ${last+1}`;
    $('prev').disabled=idx===0;$('next').disabled=idx>=last;$('latest').disabled=atEnd;
    $('play').innerHTML=icon(timer?'pause':'play',15);$('play').disabled=last<1;
    $('play').setAttribute('aria-label',timer?'暂停回放':idx>=last?'从头回放':'继续回放');
    const following=atEnd&&run.id===state.data.runs.at(-1).id;
    $('followStatus').textContent=!state.follow?'已固定':following?'自动跟随':'暂停跟随';
    $('follow').textContent=state.follow?'固定此批次':'跟随最新批次';
    $('follow').title=state.follow?'保留所选批次，新批次开始时不切换':
      run.sessionId?'跟随所选对话的最新批次':'立即切换到最新批次，并自动跟随后续批次';
    $('footnote').textContent=stopped?'本地快照 · 视窗服务已停止':net==='error'?'上次连接的记录 · 暂未同步':
      tab==='resources'?'用量按本批次累计，包含缓存读取。上下文仅显示各成员最近一次会话的剩余量。':
      !atEnd?'回放期间固定在所选事件，点“最新”返回当前批次末尾。':
      state.data.waiting&&run.end?'本轮尚无新子任务，当前显示历史协作。':
      run.end&&(embedded||federated)?'本批次已结束 · 可回放事件和查看交付结果':
      run.end?'本批次已结束 · '+(state.follow?'新协作开始后自动切换':'手动选择批次'):'每 2 秒检查本机记录 · 可见性受事件落盘时间影响';
  }

  function linkCounts(){
    const groups=new Map();
    for(const k of Object.keys(elements))if(k!==ROOT)groups.set(`${ROOT}~${k}`,{a:ROOT,b:k,lead:true,n:0,out:0,back:0});
    for(const e of snap.messages){
      if(e.board)continue;
      const [a,b]=[e.who,e.to].sort();
      const k=`${a}~${b}`;
      const pair=groups.get(k)||{a,b,lead:a===ROOT,n:0,out:0,back:0};
      pair.n++;
      pair[e.who===a?'out':'back']++;
      pair.latest=e.who;groups.set(k,pair);
    }
    return [...groups.values()];
  }
  function compactTokens(n){
    if(!Number.isFinite(n))return '';
    if(n>=1e6)return (n/1e6).toFixed(n>=1e7?1:2).replace(/\.0+$/,'')+'M tok';
    if(n>=1e4)return (n/1e3).toFixed(1).replace(/\.0$/,'')+'k tok';
    if(n>=1e3)return (n/1e3).toFixed(2).replace(/\.?0+$/,'')+'k tok';
    return n+' tok';
  }
  const netTokens=a=>Number.isFinite(a?.total)?(Number.isFinite(a?.cached)?Math.max(0,a.total-a.cached):a.total):null;
  function nodeMeta(k){
    const meta=elements[k],id=k===ROOT?'lead':k.split('/').pop();
    const res=state.run?.resources?.agents?.[k];
    const route=state.run?.routing?.[id];
    let model=res?.model||'';
    if(!model&&typeof route?.model==='string'){
      model=route.model;
      if(model.startsWith('[')){try{const p=JSON.parse(model);if(typeof p?.[1]==='string')model=p[1];}catch{}}
    }
    if(!model&&meta?.duty&&!/^(原生|独立|同厂商|跨厂商|交接前|尚未公开)/.test(meta.duty))model=meta.duty;
    const effort=res?.effort||route?.effort||'';
    const hasCache=Number.isFinite(res?.total)&&Number.isFinite(res?.cached)&&res.cached>0;
    const net=netTokens(res);
    const tok=Number.isFinite(res?.total)?(res.partial?'≥':'')+(hasCache?'净 '+compactTokens(net):compactTokens(res.total)):'';
    const exact=hasCache?`净新增 ${tokens(net)} Token（含缓存总计 ${tokens(res.total)}，缓存 ${tokens(res.cached)}）`:
      Number.isFinite(res?.total)?tokens(res.total)+' Token':'';
    return {model,effort,tok,exact};
  }
  function nodeMarkup(k,style=''){
    const meta=elements[k],key=esc(k),sel=k===state.selected;
    const info=nodeMeta(k);
    const modelLine=[info.model,info.effort].filter(Boolean).join(' · ');
    const tip=[meta.role,nickname(k),modelLine||meta.duty||'尚未公开职责',info.exact].filter(Boolean).join(' · ');
    const extra=modelLine||info.tok?`<span class="node-meta" translate="no"><small class="node-model">${esc(modelLine||'—')}</small>${info.tok?`<small class="node-tok">${esc(info.tok)}</small>`:''}</span>`:'';
    return `<button class="node${sel?' selected':''}${snap.status[k]==='ready'?' dim':''}" aria-pressed="${sel}" data-member="${key}" style="${tint(k)};${style}" title="${esc(tip)}">
      <span class="node-top">${avatar(k)}<span class="node-name">${label(k)}</span></span>
      <span class="node-bottom"><small>${esc(nickname(k))}</small>${stateBadge(snap.status[k])}</span>${extra}
    </button>`;
  }
  function linkButton(pair,style='',verbose=false){
    const {a,b,n,out,back,lead}=pair;
    if(n===0)return '';
    const description=`${name(a)} → ${name(b)} ${out} 条，反向 ${back} 条`;
    const active=!state.selected||[a,b].includes(state.selected);
    const dir=out&&back?icon('both',13):out?icon('arrow',13):`<span style="transform:rotate(180deg)">${icon('arrow',13)}</span>`;
    return `<button class="edge${lead?'':' peer'}${active?' active':''}" data-link="${esc(a+'~'+b)}" style="${style}" aria-label="${esc(description)}，查看双方消息" title="${esc(description)}">${verbose?`<span>${label(a)}</span>`:''}${dir}${verbose?`<span>${label(b)}</span>`:''}${n}</button>`;
  }
  function treeMarkup(keys,links){
    const used=new Set(),lines=new Set();
    function node(k){
      if(used.has(k))return '';
      used.add(k);
      const parent=elements[k].parent;
      const pair=links.find(p=>p.a===parent&&p.b===k||p.a===k&&p.b===parent);
      if(pair)lines.add(pair);
      const kids=keys.filter(x=>elements[x].parent===k&&x!==k);
      const child=kids.map(node).join('');
      const meta=parent&&elements[parent]?'<small class="from-agent">'+label(parent)+' → '+label(k)+'</small>':'';
      const route=pair?.n&&!pair.lead?' class="has-peer-route"':'';
      return '<li'+route+'><div class="tree-row"><div>'+meta+nodeMarkup(k)+'</div>'+
        (pair?.n?linkButton(pair,''):'')+'</div>'+(child?'<ul>'+child+'</ul>':'')+'</li>';
    }
    const tree=node(ROOT)+keys.filter(k=>!used.has(k)).map(node).join('');
    const routes=links.filter(p=>p.n&&!lines.has(p)).map(p=>linkButton(p,'',true)).join('');
    return '<ul class="agent-tree" aria-label="智能体委派层级">'+tree+'</ul>'+
      (routes?'<div class="grid-links">'+routes+'</div>':'');
  }
  function draw(){
    const graph=$('graph'),w=graph.clientWidth;
    if(!w||!snap||state.tab!=='map')return;
    const keys=Object.keys(elements),links=linkCounts(),kids=keys.slice(1);
    const peers=links.filter(e=>!e.lead).sort((a,b)=>b.n-a.n);
    const total=peers.reduce((a,b)=>a+b.n,0);
    $('peerCount').textContent=`${total} 条直接通信`;
    const spread=workspace&&w>=522&&kids.length===3;
    if(!kids.length||keys.length>4||(!spread&&peers.length>1)||w<270||kids.some(k=>elements[k].parent&&elements[k].parent!==ROOT)){
      graph.style.height='auto';
      graph.innerHTML=treeMarkup(keys,links);
      return;
    }
    const compact=w<360;
    const side=spread?Math.round(w*.035):compact?10:Math.min(36,Math.round(w*.052));
    const cardW=spread?Math.min(184,Math.floor((w-side*2-108)/3)):
      kids.length===1?176:Math.max(98,Math.min(176,Math.floor((w-side*2-(compact?54:65))/2)));
    const cx=side+cardW/2,rx=w-cx;
    // Keep all three peers in a row on wide desktops. The outer pair shares a
    // lower arc, so its label never sits behind the middle agent.
    const outer=e=>spread&&!e.lead&&e.a!==kids[1]&&e.b!==kids[1];
    const arc=peers.some(outer);
    const h=Math.min(393,Math.max(262,Math.round(223+w*.205)))+(arc?40:0);
    const cy=h<300?65:77,by=h-cy-(arc?40:0);
    const coords={[ROOT]:[cx,cy]};
    if(spread){
      coords[ROOT]=[w/2,cy];
      kids.forEach((k,i)=>coords[k]=[[cx,w/2,rx][i],by]);
    }else if(kids.length===1){
      coords[ROOT]=[w/2,cy];coords[kids[0]]=[w/2,by];
    }else if(kids.length===2){
      coords[ROOT]=[w/2,cy];coords[kids[0]]=[cx,by];coords[kids[1]]=[rx,by];
    }else{
      const low=peers.length?[peers[0].a,peers[0].b]:kids.slice(1);
      coords[kids.find(k=>!low.includes(k))]=[rx,cy];coords[low[0]]=[cx,by];coords[low[1]]=[rx,by];
    }
    let wires='',buttons='';
    for(const edge of links){
      const {a,b,lead,n}=edge;
      const [x1,y1]=coords[a],[x2,y2]=coords[b];
      const lit=!state.selected||[a,b].includes(state.selected);
      const col=lead?'var(--connector)':'var(--green)';
      const stroke=!lit?'var(--line)':col;
      const midX=(x1+x2)/2,midY=outer(edge)?by+81:(y1+y2)/2;
      const isCurrent=!snap.atEnd&&snap.steps[snap.idx].kind==='message'&&[a,b].includes(snap.steps[snap.idx].who)&&[a,b].includes(snap.steps[snap.idx].to);
      const strength=isCurrent?2.8:lead?1.55:2;
      const path=outer(edge)?`M${x1} ${by} C${x1} ${by+108}, ${x2} ${by+108}, ${x2} ${by}`:
        (spread||kids.length===2)&&lead?`M${x1} ${y1} C${x1} ${midY+3}, ${x2} ${midY-3}, ${x2} ${y2}`:`M${x1} ${y1} L${x2} ${y2}`;
      wires+=`<path d="${path}" fill="none" stroke="${stroke}" stroke-width="${strength}" stroke-linecap="round" ${!lead?'stroke-dasharray="5 4"':!n?'stroke-dasharray="2 5"':''}/>`;
      if(isCurrent&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        wires+=`<circle r="4.5" fill="${lead?'var(--blue)':'var(--green)'}"><animateMotion dur="1.15s" repeatCount="indefinite" path="${path}" ${snap.steps[snap.idx].who===b?'keyPoints="1;0" keyTimes="0;1" calcMode="linear"':''}/></circle>`;
      }
      buttons+=linkButton(edge,`left:${midX}px;top:${midY}px`);
    }
    graph.style.height=h+'px';
    graph.innerHTML=`<svg id="wires" viewBox="0 0 ${w} ${h}" aria-hidden="true">${wires}</svg>${keys.map(k=>nodeMarkup(k,`left:${coords[k][0]}px;top:${coords[k][1]}px;width:${cardW}px`)).join('')}${buttons}`;
  }
  const isMember=(e,key)=>e.who===key||e.to===key||e.rejection&&ROOT+'/'+e.rejection.member===key;
  function eventText(e){
    if(e.published>snap.moment)e={...e,source:'metadata',text:''};
    const origin=e.messageId?tag(e.ack&&e.ack<=snap.moment?'已处理':'待确认','summary'):
      e.evidence==='declared'?tag('成员声明','summary'):e.source==='native'?tag('原生回执','summary'):e.source==='reported'?tag('对话回报','summary'):
      e.source==='handoff'?tag('成员摘要','summary'):e.source==='summary'?tag('协作摘要','summary'):e.source==='visible'?tag('公开节选'):'';
    const info=e.text||({message:'仅有收发记录，正文不可见。',start:'已接收分工，开始执行。',resume:'已唤回，继续执行任务。',done:'任务已结束，暂无公开交付文字。',stop:'此任务已中止。',failed:'任务执行失败。'}[e.kind]||'');
    const raw=e.text&&['visible','handoff'].includes(e.source);
    const content=value=>raw?'<span translate="no">'+esc(value)+'</span>':esc(value);
    if(info.length>98){
      return `<details class="event-text"><summary>${origin}<span class="preview">${content(info.slice(0,86))}…</span><span class="reduce">收起</span></summary>${content(info)}</details>`;
    }
    return `<div class="event-text">${origin}${content(info)}</div>`;
  }
  function eventCard(e,showJump=true){
    const msg=e.kind==='message';
    const to=msg?`${icon('arrow',14)}<strong>${e.board?'公告板':label(e.to)}</strong>`:'';
    const time=showJump?`<button class="jump" data-jump="${snap.steps.indexOf(e)}" aria-label="定位到 ${hh(e.t)} 的事件">${icon('clock',12)}${hh(e.t)}</button>`:`<time>${hh(e.t)}</time>`;
    return `<article class="event-block">
      <div class="event-head">${avatar(e.who,'mini')}<strong>${label(e.who)}</strong>${to}
        ${msg?(direct(e)?tag('直达','direct'):''):`<span class="mark">${kindName[e.kind]||''}</span>`}${time}
      </div>${eventText(e)}</article>`;
  }
  function inspector(){
    const box=$('inspector'),k=state.selected;
    const list=snap.events.filter(e=>e.kind!=='end'&&(!k||isMember(e,k)));
    const latest=list.slice(-3).reverse();
    if(!k){
      const last=snap.events.at(-1);
      const caption=(!snap.atEnd&&last?.kind!=='end')?'此刻动态':'最近动态';
      box.innerHTML=`<div class="sectionhead"><h2>${caption}</h2><button class="action-link" data-action="all">${icon('chat',14)}全部消息 ${icon('right',13)}</button></div>
        <div>${latest.map(e=>eventCard(e,false)).join('')}</div>`;
      return;
    }
    const a=elements[k],sent=list.filter(e=>e.kind==='message'&&e.who===k).length;
    const received=list.filter(e=>e.kind==='message'&&e.to===k).length;
    const work=list.filter(e=>e.kind==='start'||e.kind==='resume');
    const lastActivity=[...list].reverse().find(e=>e.who===k&&e.kind!=='message'&&e.text);
    const scope=work.at(-1)?.text;
    box.innerHTML=`<div class="role-head">${avatar(k,'big')}<div><h2>${label(k)} ${stateBadge(snap.status[k])}</h2><div class="dimtext">${esc(nickname(k))} · ${esc(k)}</div></div>
      <button class="icon-btn" data-action="clear" aria-label="关闭成员详情">${icon('cross')}</button></div>
      <p class="duty">${esc(a.duty||'职责尚未公开，等待成员交接。')}</p>
      ${scope&&work.length>1?`<p class="detail">${tag('本次职责')}${esc(scope)}</p>`:''}
      <div class="action-row"><button class="action-link" data-action="memberChat">${icon('chat',14)}发出 ${sent} · 收到 ${received}</button><button class="action-link" data-action="memberFlow">${icon('flow',14)}执行轨迹</button></div>
      ${lastActivity?eventCard(lastActivity,false):''}
      ${latest.filter(e=>e!==lastActivity).slice(0,2).map(e=>eventCard(e,false)).join('')}`;
  }
  function messages(){
    const selected=state.who,pair=state.pair,q=state.q.toLowerCase().trim();
    const list=snap.messages.filter(e=>{
      if(selected&&!isMember(e,selected))return false;
      if(pair&&!pair.every(k=>isMember(e,k)))return false;
      if(pair&&state.oneWay&&e.who!==pair[0])return false;
      if(state.route==='peer'&&!direct(e)||state.route==='lead'&&(direct(e)||e.board)||state.route==='board'&&!e.board)return false;
      const terms=[name(e.who),name(e.to),nickname(e.who),nickname(e.to),e.published>snap.moment?'':e.text,hh(e.t)];
      return !q||terms.some(t=>t&&(t.toLowerCase().includes(q)||window.hivantojiLanguage.text(t).toLowerCase().includes(q)));
    }).reverse();
    for(const b of $('routes').children)b.setAttribute('aria-pressed',state.route===b.dataset.route);
    $('routes').querySelector('[data-route="board"]').hidden=!snap.messages.some(e=>e.board)&&state.route!=='board';
    const filters='<option value="">全部成员</option>'+Object.keys(elements).map(k=>`<option value="${esc(k)}">${label(k)} · ${esc(nickname(k))}</option>`).join('');
    const filter=$('whoFilter');
    if(filter.sourceHTML!==filters){filter.innerHTML=filters;filter.sourceHTML=filters;}
    $('whoFilter').value=selected;$('search').value=state.q;
    $('pair').innerHTML=pair?`<button data-action="clearPair" aria-label="取消${state.oneWay?'单':'双'}向通信筛选">${label(pair[0])} ${icon(state.oneWay?'arrow':'both',14)} ${label(pair[1])}${icon('cross',14)}</button>`:'';
    $('matches').textContent=`${list.length} 条`;
    $('messages').innerHTML=list.length?`<div class="msg-list">${list.slice(0,state.msgLimit).map(e=>eventCard(e)).join('')}
      ${list.length>state.msgLimit?`<button class="load-more" data-action="moreMsg">展开更早的 ${list.length-state.msgLimit} 条消息</button>`:''}</div>`:
      noResults('暂无匹配消息',snap.atEnd?'可更改成员或消息类型。':'当前回放时点之前没有匹配消息。');
  }

  function intervals(key){
    const ranges=[];let open=null;
    for(const [i,e] of state.run.events.entries()){
      if(e.who!==key&&(!e.rejection||e.rejection.retrying||ROOT+'/'+e.rejection.member!==key))continue;
      if(e.kind==='start'||e.kind==='resume')open={i,from:e.t};
      else if(open&&['done','stop','failed'].includes(e.kind)){
        ranges.push({...open,to:e.t});open=null;
      }
    }
    if(open)ranges.push({...open,to:null});
    return ranges;
  }
  function workflow(){
    const r=state.run;
    const start=r.events[0].t;
    const stop=Math.max(start+1000,r.events.at(-1).t,r.end?r.events.at(-1).t:Math.min(Date.now(),r.events.at(-1).t+3600000));
    const pct=t=>Math.min(100,Math.max(0,(t-start)*100/(stop-start)));
    const keys=Object.keys(elements).slice(1);
    const total=keys.reduce((s,k)=>s+intervals(k).length,0);
    const tracks=keys.map(k=>{
      const bars=intervals(k).map(seg=>{
        const left=Math.min(99,pct(seg.from)),width=Math.min(100-left,Math.max(.8,pct(seg.to||stop)-left));
        const text=`${name(k)} · ${hh(seg.from)} – ${seg.to?hh(seg.to):r.end?'未确认':'执行中'}`;
        return `<button class="bar${seg.from>snap.moment?' dim-bar':''}" style="left:${left}%;width:${width}%" title="${esc(text)}" aria-label="${esc(text)}" data-seek="${seg.i}"></button>`;
      }).join('');
      return `<div class="trackline" style="${tint(k)}"><button class="trackname" title="${esc(name(k))}" data-track="${esc(k)}"><b></b><span>${label(k)}</span></button>
        <div class="track">${bars}${!snap.atEnd?`<i class="needle" style="left:${pct(snap.moment)}%"></i>`:''}</div></div>`;
    }).join('');
    $('timeline').innerHTML=`<div class="sectionhead"><h2>成员执行区间</h2><small>${keys.length} 名子成员 · ${total} 次执行</small></div>
      ${tracks}<div class="axes"><span>${hh(start)}</span><span>${hh(stop)}</span></div>`;
    $('stages').innerHTML=`<div class="stages-box"><div class="sectionhead"><h2>阶段与交接</h2><small>${r.stages.length} 个阶段</small></div>`+r.stages.map((phase,i)=>{
      const index=snap.steps.findIndex(e=>e.t>=phase.t);
      const current=phase===snap.phase,past=phase.t<snap.moment;
      const showDetail=snap.atEnd||(r.stages[i+1]&&snap.moment>=r.stages[i+1].t);
      return `<button class="phase-step ${current?'current':past?'past':''}" data-seek="${index===-1?snap.last:index}">
        <span class="bead"></span><span><strong>${esc(phase.label)}</strong>${phase.detail&&showDetail?`<small>${esc(phase.detail)}</small>`:''}</span><time>${hh(phase.t)}</time></button>`;
    }).join('')+'</div>';
    const k=state.selected;
    const trail=snap.events.filter(e=>e.kind!=='end'&&(!k||isMember(e,k))).reverse();
    $('log').innerHTML=`<div class="log-box"><div class="sectionhead"><h2>${k?label(k)+' · ':''}执行记录</h2>${k?'<button class="action-link" data-action="resetLog">全部成员</button>':`<small>${trail.length} 条</small>`}</div>
      <div>${trail.slice(0,state.logLimit).map(e=>eventCard(e)).join('')||'<div class="detail">此刻尚无执行记录。</div>'}</div>
      ${trail.length>state.logLimit?`<button class="load-more" data-action="moreLog">展开更早的 ${trail.length-state.logLimit} 条记录</button>`:''}</div>`;
  }
  const wtStatus={
    pending:'待分配',ready:'就绪',working:'开发中',submitted:'已提交',rework:'返工中',
    testing:'测试中',review:'审查中',rejected:'未通过',approved:'审查通过',merged:'已合并',
    paused:'已暂停',failed:'失败',stopped:'已停止',dirty:'有改动',unchanged:'无改动'
  };
  function wtTitle(tree){
    if(tree.kind==='base')return '项目基线';
    if(tree.kind==='target')return '集成目标';
    if(tree.kind==='candidate')return '候选集成 · '+tree.id;
    return tree.id+' · '+(state.run.agents['/root/'+tree.id]?.name||tree.id);
  }
  // The rail traces delivery stages, not chronological git log entries.
  // Each worker starts from the same base, even if it consumes another's output.
  function wtRail(tree){
    const worker=tree.kind==='worker';
    const start=tree.kind==='base',end=tree.kind==='target';
    const color=worker?'var(--blue)':tree.kind==='candidate'?'var(--purp)':'var(--green)';
    const dashed=tree.branch||start?'':'stroke-dasharray="3 4"';
    const trunk=`M12 ${start?30:0} V${end?30:60}`;
    return `<svg viewBox="0 0 48 60" width="48" height="60" aria-hidden="true" fill="none" stroke-width="2">
      <path d="${trunk}" stroke="var(--connector)"/>
      ${worker?`<path d="M12 5 C12 21 34 13 34 30" stroke="${color}" ${dashed}/>`:''}
      <circle cx="${worker?34:12}" cy="30" r="5.5" fill="var(--surface)" stroke="${color}"/>
      ${tree.head?`<circle cx="${worker?34:12}" cy="30" r="2.8" fill="${color}"/>`:''}
    </svg>`;
  }
  function wtTone(status){
    if(['failed','rejected'].includes(status))return 'bad';
    if(['merged','submitted','approved'].includes(status))return 'green';
    if(['working','testing','review'].includes(status))return 'blue';
    if(['rework','paused','stopped','dirty'].includes(status))return 'amber';
    return 'muted';
  }
  function wtLabel(tree){
    if(tree.native&&tree.kind==='worker'&&tree.status==='ready')return '已预留';
    if(tree.status==='pending'&&tree.branch)return '等待依赖';
    if(tree.kind==='target'&&tree.status==='ready')return '待合并';
    return wtStatus[tree.status]||'未确认';
  }
  let lastGraph='',lastDetail='';
  function renderTrees(html,detail){
    if(lastGraph!==html){
      const graph=$('wtGraph'),key=document.activeElement?.dataset.tree;
      graph.innerHTML=html;
      lastGraph=html;
      if(key)Array.from(graph.children).find(el=>el.dataset.tree===key)?.focus({preventScroll:true});
    }
    if(lastDetail!==detail){
      $('wtInfo').innerHTML=detail;
      lastDetail=detail;
    }
  }
  function repositoryTrees(){
    const {rows=[],stats,status}=state.run.repository||{};
    const selected=rows.find(t=>t.id===state.tree)||rows[0];
    $('wtCount').textContent=selected?stats.total+' 个工作树':'仓库概览';
    $('wtNote').textContent='当前仓库实时清单 · 名称已匿名化，完整分支和路径可在本机 CLI 查看。';
    if(!selected)return renderTrees(status==='loading'?'正在读取 Git…':'暂无可读取的仓库工作树',
      '<p>可在项目中运行 hivantoji worktrees 检查 Git 工作树。</p>');
    const label=t=>t.current?'当前目录':t.primary?'主工作树':t.managed?'蜂群工作树':'关联工作树';
    const flags=t=>[t.bare&&'裸仓库',t.detached&&'分离 HEAD',t.locked&&'已锁定',t.prunable&&'可清理'].filter(Boolean).join(' · ')||'已登记';
    const html=rows.map(t=>`<button type="button" class="wt-row" data-tree="${esc(t.id)}" aria-pressed="${selected===t}" aria-controls="wtInfo">
      ${icon('branch',20)}<span class="wt-text"><strong>${label(t)}</strong><code>${esc(t.id)}</code></span>
      <span class="wt-ref"><strong>${flags(t)}</strong><code>${esc(t.head||'—')}</code></span></button>`).join('');
    renderTrees(html,`<h2>${icon('branch')} ${esc(selected.id)} · ${label(selected)}</h2>
      <dl><div><dt>HEAD</dt><dd>${esc(selected.head||'—')}</dd></div><div><dt>状态</dt><dd>${flags(selected)}</dd></div>
      <div><dt>已锁定</dt><dd>${esc(stats.locked)}</dd></div><div><dt>可清理</dt><dd>${esc(stats.prunable)}</dd></div></dl>
      <p>这是当前 Git 登记状态，包含其他批次。选择「本次任务」可查看成员的交付快照。</p>`);
  }
  function dependencyMap(show){
    const host=$('wtPlan'),plans=state.run.plans||[];
    host.hidden=!show||!plans.length;
    if(host.hidden)return;
    const page=plans[state.planIndex]?state.planIndex:plans.length-1;
    const {layers,depth,roots,leaves,edges,forks,joins}=plans[page];
    const positions=new Map(),width=depth*88-28;
    const height=Math.max(...layers.map(col=>col.length))*40+46;
    let nodes='',links='';
    for(const [i,col] of layers.entries()){
      for(const [j,n] of col.entries()){
        const x=i*88+30,y=height/2+(j-(col.length-1)/2)*40;
        positions.set(n.id,{x,y});
        nodes+=`<g><title>${esc(n.id)} ← ${esc(n.dependsOn.join(' + ')||'主控')}</title>
          <rect x="${x-23}" y="${y-13}" width="46" height="26" rx="8" fill="var(--blue-soft)" stroke="var(--blue)"/>
          <text x="${x}" y="${y+4}" fill="currentColor" text-anchor="middle">${esc(n.id)}</text></g>`;
        for(const parent of n.dependsOn){
          const from=positions.get(parent);
          if(!from)continue;
          const a=from.x+24,b=x-26,via=i%2?height-7:7;
          const d=b-a<88?`M${a} ${from.y} C${a+20} ${from.y} ${b-20} ${y} ${b} ${y}`:
            `M${a} ${from.y} C${a+22} ${from.y} ${a+9} ${via} ${a+26} ${via} H${b-26} C${b-9} ${via} ${b-22} ${y} ${b} ${y}`;
          links+=`<path d="${d}" marker-end="url(#planArrow)"><title>${esc(parent)} → ${esc(n.id)}</title></path>`;
        }
      }
    }
    const change=page?state.run.revisions?.[page-1]:null;
    const diff=change?[['新增',change.added],['移除',change.removed],['调整',change.changed]]
      .filter(([,ids])=>ids.length).map(([verb,ids])=>verb+' '+esc(ids.join('、'))).join(' · '):'';
    const tabs=plans.length>1?plans.map((_,i)=>`<button type="button" data-plan="${i}" aria-pressed="${i===page}">${i===0?'初始':i===plans.length-1?'最新':'第 '+i+' 次'}</button>`).join(''):'';
    const html=`<div class="plan-head"><b>任务依赖</b>${tabs}</div>
      <div class="plan-map"><svg role="img" aria-label="任务依赖图，${depth} 层，${edges} 条依赖" width="${width}" height="${height}">
      <defs><marker id="planArrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path fill="var(--connector)" d="M0 0L6 3 0 6Z"/></marker></defs>
      <g fill="none" stroke="var(--connector)" stroke-width="1.5">${links}</g>${nodes}</svg></div>
      ${diff?'<small class="diff">'+diff+'</small>':''}
      <small>${depth} 层 · ${edges} 条依赖 · ${roots} 起点 · ${leaves} 终点 · ${forks} 分叉 · ${joins} 汇合</small>`;
    if(host.rendered!==html){host.innerHTML=html;host.rendered=html;}
  }
  function worktrees(){
    const rows=state.run.worktrees||[];
    const scope=state.treeScope||(rows.length?'run':'repo');
    dependencyMap(scope==='run');
    for(const b of $('wtScope').children)b.setAttribute('aria-pressed',String(scope===b.dataset.scope));
    if(scope==='repo')return repositoryTrees();
    if(!rows.length){
      $('wtCount').textContent='本次任务';
      $('wtNote').textContent='工作树清单可在「当前仓库」查看。';
      return renderTrees('本次没有独立工作树快照','<p>需要独立目录时，启动原生蜂群时指定「每位成员独立工作树」，或使用同厂商、跨厂商代码编排。</p>');
    }
    const workers=rows.filter(t=>t.kind==='worker');
    const submitted=workers.filter(t=>t.status==='submitted').length;
    const active=rows.find(t=>['working','dirty','rework','testing','review','failed'].includes(t.status));
    const tree=rows.find(t=>t.id===state.tree)||active||rows.find(t=>t.kind==='target')||rows[0];
    $('wtCount').textContent=workers.length?'成员提交 '+submitted+'/'+workers.length:'正在规划';
    $('wtNote').textContent=!snap.atEnd?'回放期间，工作树仍显示本批次最新快照。':
      '本批次交付快照 · 每个成员从项目基线独立开发。';
    if(rows[0].native){
      $('wtCount').textContent='原生隔离 · '+workers.length+' 个目录';
      $('wtNote').textContent='按分派顺序预留工作树。提交和未提交改动均保留在各自目录。';
    }
    const html=rows.map(t=>`<button type="button" class="wt-row" data-tree="${esc(t.id)}"
      aria-pressed="${tree===t}" aria-controls="wtInfo">${wtRail(t)}
      <span class="wt-text"><strong>${esc(wtTitle(t))}</strong>
        <code${t.branch?' translate="no"':''}>${esc(t.branch||(t.kind==='base'?'HEAD':'尚未建树'))}</code></span>
      <span class="wt-ref"><strong style="color:var(--${wtTone(t.status)})">${esc(wtLabel(t))}</strong>
      <code>${esc(t.head||'—')}</code></span></button>`).join('');
    const field=(label,value,raw=false)=>`<div><dt>${label}</dt><dd${raw?' translate="no"':''}>${esc(value)}</dd></div>`;
    const worker=tree.kind==='worker';
    const deps=tree.after?.length?tree.after.join(' + '):'无';
    const title=wtTitle(tree);
    const detail=`<h2>${icon('branch')} ${esc(title)}</h2><dl>
      ${field(tree.kind==='base'?'基线提交':'HEAD',tree.head||'尚未记录')}
      ${tree.kind!=='base'?field('分支',tree.branch||'尚未分配',!!tree.branch):''}
      ${worker?(tree.native?field('变更文件',tree.files+' 个')+field('未提交',tree.dirty+' 个'):field('任务依赖',deps)+field('分配文件',tree.files+' 个'))+field('提交次数',tree.commits):''}
      ${tree.kind==='candidate'?field('集成成员',tree.commits+' 人'):''}
    </dl>${worker&&!elements[ROOT+'/'+tree.id]?'<p>等待成员使用此工作树。</p>':worker?`<button type="button" class="action-link" data-trace="${esc(tree.id)}">查看成员工作流 ${icon('right',13)}</button>`:
      `<p>${tree.kind==='base'?'仅作为起点，开发和合并都在独立工作树中完成。':tree.kind==='target'?'只有测试和独立审查通过，才会合入此专用分支。':'汇集成员提交，在此运行测试和独立审查。'}</p>`}`;
    renderTrees(html,detail);
  }
  // The same event cursor drives the map, the route list and the message filter.
  function roster(){
    const box=$('roster');
    const keys=Object.keys(elements);
    const routes=new Map();
    for(const {who,to} of snap.messages){
      if(!elements[who]||!elements[to])continue;
      const key=who+'~'+to;
      routes.set(key,(routes.get(key)||0)+1);
    }
    const short=k=>k===ROOT?'主控':k.split('/').pop();
    const nodes=keys.map(k=>`<button type="button" data-agent="${esc(k)}" style="${tint(k)}" title="${esc(elements[k].duty||name(k))}">
      <b>${label(k)}</b><span>${esc(nickname(k))} · ${esc(names[snap.status[k]]||'等待')}</span></button>`).join('');
    const board=snap.messages.filter(e=>e.board).length;
    const links=[...routes].map(([route,n])=>{
      const [a,b]=route.split('~');
      return `<button type="button" data-link="${esc(route)}" data-direction="out" class="${a!==ROOT&&b!==ROOT?'direct':''}" title="查看此方向的消息">${esc(short(a))} → ${esc(short(b))} <b>${n}</b></button>`;
    }).join('')+(board?`<button type="button" data-action="board" title="查看公告板发言">公告板 <b>${board}</b></button>`:'');
    const {mode,driver,unattributed}=state.run;
    const note=mode==='solo'?'本次没有启动其他智能体':keys.length>1?'等待首条消息':mode==='native'?'尚未观测到原生成员':'尚无成员消息';
    const monitor={binding:'正在匹配当前对话',live:'当前对话 · 自动采集中',closed:'当前对话 · 自动采集已结束',unavailable:'未匹配到本次对话'};
    const notice=monitor[state.run.capture]||(['conversation','reported'].includes(driver)?'当前对话回报':driver==='session'?'原生工具回执':'');
    const unknown=keys.filter(k=>snap.status[k]==='unknown').length;
    const hint=[notice,unknown?unknown+' 名成员未公开结束状态':'',unattributed?unattributed+' 条事件无法定位成员':''].filter(Boolean).join(' · ');
    const html=`<div class="agents">${nodes}</div><div class="routes">${links||note}</div>`+(hint?'<small class="origin-note">'+esc(hint)+'</small>':'');
    if(box.dataset.batch!==state.run.id||box.renderedRoster!==html){
      box.renderedRoster=html;
      box.dataset.batch=state.run.id;
      box.innerHTML=html;
    }
  }
  const providers=new Map([['codex',['Codex','blue']],['deepseek',['DeepSeek','purp']],
    ['antigravity',['Antigravity','green']],['workbuddy',['WorkBuddy','amber']],['claude',['Claude Code','amber']],['kimi',['Kimi Code','blue']],['opencode',['OpenCode','green']],['local',['本机','amber']]]);
  const tokens=n=>Number.isFinite(n)?n.toLocaleString('en-US'):'—';
  const percent=n=>Number(n.toFixed(2))+'%';
  const usage=(n,partial)=>`<b>${tokens(n)}</b> Token${partial&&Number.isFinite(n)?' · 部分':''}`;
  function meter(title,remaining,detail='',estimated=false){
    if(!Number.isFinite(remaining))return `<div class="spread capacity">${esc(title)}<span>暂无数据</span></div>`;
    const pct=Math.max(0,Math.min(100,remaining));
    const color=pct<10?'bad':pct<20?'amber':pct<=50?'caution':'green';
    return `<div class="capacity" style="--level:var(--${color})">
      <div class="spread"><span>${esc(title)}${estimated?'（估算）':''}</span><strong>${estimated?'≈ ':''}${percent(pct)}</strong></div>
      <div class="capacity-bar"><i style="width:${pct}%"></i></div>${detail?`<small>${esc(detail)}</small>`:''}</div>`;
  }
  function account(id,q){
    if(id==='local')return '';
    if(!q)return `<div class="account">${quotaRequest?'正在查询账户额度…':inline?'请在本机侧栏查看账户额度':'账户额度暂不可用'}</div>`;
    let html='';
    if(q.noLimits)html+='<small>已连接，账户未返回套餐额度。</small>';
    if(q.stats){
      html+=`<div class="spread"><span>近 7 天 · 本机</span><b>${tokens(q.stats.sessions)} 个会话</b></div>
        <small>输入 ${tokens(q.stats.input)} Token · 输出 ${tokens(q.stats.output)} Token</small>
        <p class="usage-note">未获取到 Go 额度，仅显示本机用量。</p>`;
    }
    for(const b of q.balances||[]){
      const money=n=>new Intl.NumberFormat('zh-CN',{style:'currency',currency:b.currency}).format(n);
      html+=`<div class="spread"><span>可用余额 · ${esc(b.currency)}</span><b>${money(b.total)}</b></div>
        <small>普通钱包 ${money(b.normal)}　赠送 ${money(b.bonus)}</small>`;
    }
    let group;
    for(const w of q.windows||[]){
      if(w.group&&w.group!==group&&String(w.group).toLowerCase()!==id){group=w.group;html+=`<h3>${esc(group)}</h3>`;}
      const reset=w.resetsAt;
      const minutes=Math.ceil((reset-Date.now())/60000);
      const wait=minutes>=1440?`${Math.floor(minutes/1440)} 天 ${Math.floor(minutes/60)%24} 小时`:
        minutes>=60?`${Math.floor(minutes/60)} 小时 ${minutes%60} 分钟`:`${minutes} 分钟`;
      const detail=w.detail||(!reset?'':minutes<=0?'已到重置时间，等待刷新':
        `${wait}后重置 · ${date(reset)} ${hh(reset).slice(0,5)}`);
      if(w.remaining==null&&w.detail)html+=`<div class="spread"><span>${esc(w.label)}</span><b>${esc(w.detail)}</b></div>`;
      else html+=meter(w.label+'剩余',w.remaining,detail);
    }
    return `<div class="account"><div class="spread"><span>${id==='deepseek'?'Harness 登录账户':'账户额度'}${q.plan?' · '+esc(q.plan):''}</span>
      ${quotaRequest?'<small>正在更新…</small>':q.updatedAt?`<small>${date(q.updatedAt)} ${hh(q.updatedAt)} 更新</small>`:''}</div>
      ${q.stale||q.error?`<p class="usage-note">${q.stale?'上次记录 · ':''}${esc(q.error||'更新失败')}</p>`:''}
      ${html||(!q.error?'暂无数据':'')}</div>`;
  }
  function memberUsage([id,a]){
    const key=a.path||id;
    const status=!elements[key]?'<small>历史记录</small>':
      key!==id&&a.provider!==elements[key].name?'<small>已交接</small>':stateBadge(snap.status[key]);
    const size=a.size;
    const left=size>0&&Number.isFinite(a.used)?Math.max(0,size-a.used):null;
    const fields=[['输入',a.input],['其中缓存',a.cached],['输出',a.output],['其中思考',a.reasoning]];
    const hasCache=Number.isFinite(a.total)&&Number.isFinite(a.cached)&&a.cached>0;
    const net=netTokens(a);
    const usageRows=hasCache?`<div class="spread"><span>净新增（非缓存）</span><span>${usage(net,a.partial)}</span></div>
      <div class="spread"><span>含缓存总计</span><span>${usage(a.total,a.partial)}</span></div>`:
      `<div class="spread"><span>累计消耗</span><span>${usage(a.total,a.partial)}</span></div>`;
    return `<section class="member-usage">
      <div class="role-head">${avatar(key,'mini')}<div><h3>${a.label?esc(a.label):label(key)}</h3>${a.model?`<small>${esc(a.model)}</small>`:''}</div>
      ${status}</div>
      ${meter('上下文剩余',left===null?null:left/size*100,`${tokens(left)} / ${tokens(size)} Token`,a.estimated)}
      ${usageRows}
      <div class="usage-fields">${fields.filter(([,n])=>Number.isFinite(n)).map(([k,n])=>`<small>${k} ${tokens(n)}</small>`).join('')}</div>
    </section>`;
  }
  const inline=document.documentElement.hasAttribute('data-mcp');
  let quotaKey='',quotaRequest,quotaTime=0,quotas={},lastResources='';
  // Account data stays in the local view and is never sent through MCP or stored with a run.
  async function queryQuotas(key,force){
    const controller=new AbortController();
    quotaRequest=controller;
    const timeout=setTimeout(()=>controller.abort(),45000);
    const url='quota?id='+encodeURIComponent(state.run.id)+(force?'&force=1':'');
    try{
      const response=await fetch(scopedUrl(url),{headers:{'X-Swarm-View':'1'},cache:'no-store',signal:controller.signal});
      if(!response.ok)throw Error();
      const next=await response.json();
      if(quotaRequest===controller)quotas=next;
    }catch{
      if(quotaRequest===controller)quotas=Object.fromEntries([...providers.keys()].map(id=>
        [id,{...quotas[id],stale:!!quotas[id]?.updatedAt,error:'账户额度查询失败'}]));
    }finally{
      clearTimeout(timeout);
      if(quotaRequest===controller){
        quotaTime=Date.now();quotaRequest=null;
        if(state.run&&state.tab==='resources'&&key===quotaKey)resources();
      }
    }
  }
  function resources(force=false){
    const root=$('resourcesView'),r=state.run.resources;
    const groups=new Map(),paths=new Set();
    for(const [key,a] of Object.entries(r?.agents||{})){
      paths.add(a.path||key);
      if(!groups.has(a.provider))groups.set(a.provider,[]);
      groups.get(a.provider).push([key,a]);
    }
    const key=JSON.stringify([state.run.id,...groups.keys()]);
    if(quotaKey!==key){
      quotaRequest?.abort();quotaRequest=null;quotaTime=0;quotas={};quotaKey=key;
      lastResources='';root.replaceChildren();
    }
    if(!groups.size){
      root.innerHTML=noResults('暂无资源记录','此批次还没有收到成员用量。');
      return;
    }
    const canQuery=(side||federated)&&[...groups.keys()].some(id=>providers.has(id)&&id!=='local');
    if(canQuery&&!document.hidden&&!quotaRequest&&(force||Date.now()-quotaTime>=60000))queryQuotas(key,force);
    const cards=[],shares=[],legend=[];
    for(const [id,members] of groups){
      const [title,color]=providers.get(id)||[id,'sub'];
      const known=members.filter(([,a])=>Number.isFinite(a.total));
      const partial=known.length!==members.length||members.some(([,a])=>a.partial);
      const sum=known.length?known.reduce((n,[,a])=>n+a.total,0):null;
      if(sum>0)shares.push(`<i style="flex:${sum};background:var(--${color})"></i>`);
      const share=!r.partial&&sum!==null&&r.total>0?` · ${percent(sum/r.total*100)}`:'';
      legend.push(`<span><i class="dot" style="color:var(--${color})"></i>${esc(title)} ${tokens(sum)}${share}</span>`);
      cards.push(`<details class="provider" data-provider="${esc(id)}" open>
        <summary>${icon('chevron')}<div><h2>${esc(title)}</h2><small>${members.length} 名成员</small></div>
        <span>${usage(sum,partial)}</span></summary>
        ${account(id,(inline?null:r.quotas?.[id])||quotas[id])}
        ${members.map(memberUsage).join('')}</details>`);
    }
    const allAgents=Object.values(r?.agents||{});
    const totalCached=allAgents.reduce((n,a)=>n+(Number.isFinite(a.cached)?a.cached:0),0);
    const hasBatchCache=Number.isFinite(r.total)&&totalCached>0;
    const totalNet=hasBatchCache?Math.max(0,r.total-totalCached):r.total;
    const html=`<div class="task-usage">
      <div class="spread"><h2>${hasBatchCache?'本任务净新增（非缓存）':'本任务累计消耗'}</h2><small>${groups.size} 个厂商 · ${paths.size} 名成员</small></div>
      <div class="usage-total">${usage(totalNet,r.partial)}</div>
      ${hasBatchCache?`<div class="usage-sub">含缓存总计 ${usage(r.total,r.partial)} · 缓存读取 ${tokens(totalCached)} (${percent(totalCached/r.total*100)})</div>`:''}
      ${shares.length?`<div class="shares" aria-hidden="true">${shares.join('')}</div>`:''}
      <div class="usage-fields">${legend.join('')}</div>
      ${r.partial?'<p class="usage-note">部分用量缺失，合计仅包含已上报的 Token。</p>':''}
    </div><div class="providers">${cards.join('')}</div>`;
    if(html===lastResources)return;
    lastResources=html;
    const closed=new Set([...root.querySelectorAll('details:not([open])')].map(el=>el.dataset.provider));
    const focus=document.activeElement?.closest('details')?.dataset.provider;
    root.innerHTML=html;
    for(const el of root.querySelectorAll('details')){
      if(closed.has(el.dataset.provider))el.open=false;
      if(el.dataset.provider===focus)el.querySelector('summary').focus({preventScroll:true});
    }
  }
  function render(){
    if(!state.run)return;
    elements=state.run.agents;
    if(!elements[state.selected])state.selected='';
    snap=snapshot();
    if(!snap.atEnd){
      const visible=new Set(snap.events.flatMap(e=>[e.who,e.to]));
      elements=Object.fromEntries(Object.entries(elements).filter(([id,a])=>!(a.native||a.handoffChild)||visible.has(id)));
      // A reassignment changes the current owner, not historical attribution.
      const seq=snap.events.at(-1).seq??snap.idx+1;
      for(const change of [...(state.run.reassignments||[])].reverse()){
        const key=ROOT+'/'+change.id;
        if(elements[key]&&change.seq>seq)elements[key]={...elements[key],name:change.from,duty:'交接前 · '+change.from};
      }
      if(!elements[state.selected])state.selected='';
    }
    frame();roster();
    if(state.tab==='map'){draw();inspector()}
    if(state.tab==='messages')messages();
    if(state.tab==='flow')workflow();
    if(state.tab==='worktrees')worktrees();
    if(state.tab==='resources')resources();
    if(embedded)embedded.afterRender(state.run,snap.atEnd);
    if(federated&&state.tab==='delivery'){
      const run=state.run;
      renderDelivery(run.delivery&&{...run.delivery,run});
    }
  }
  function resetMessages(){
    state.q='';state.who='';state.pair=null;state.oneWay=false;state.route='all';state.msgLimit=24;
  }
  function switchTab(tab){
    state.tab=tab;
    if(federated&&tab==='delivery')stopPlaying();
    if(tab==='resources'){
      stopPlaying();
      if(state.cursor!==null&&state.run.id!==state.data.runs.at(-1).id)state.follow=false;
      state.cursor=null;
    }
    if(tab==='flow')state.logLimit=14;
    render();
  }
  function stopPlaying(){if(timer)clearInterval(timer);timer=null}
  function play(){
    if(timer){stopPlaying();frame();return}
    if(snap.idx===snap.last)state.cursor=0;
    timer=setInterval(()=>{
      if(snap.idx+1>=snap.last){
        state.cursor=null;stopPlaying();announce('已播放至最新事件');
      }else state.cursor=snap.idx+1;
      render();
    },1150);
    render();
  }
  function seek(i,announceTime=true){
    stopPlaying();
    state.cursor=i===null?null:Math.max(0,Math.min(snap.last,+i));
    render();
    if(announceTime)announce(`${hh(snap.moment)} ${$('phase').textContent}`);
  }
  function choose(run,clear){
    if(clear){
      rememberView();
      state.tree='';
      state.treeScope='';
      state.planIndex=null;
      stopPlaying();resetMessages();state.cursor=null;state.selected='';state.logLimit=14;
      if(federated)restoreView(run);
    }
    state.run=run;
    $('runPicker').value=run.id;
    render();
  }
  // Only the embedded panel receives multiple conversations. Scope the whole
  // timeline (including replay, follow and delivery) before choosing a run.
  let sessionChoice,allConversations;
  function conversationView(input){
    allConversations=input;
    const sessions=new Map();
    const add=r=>{
      const key=r.sessionId||'';
      if(!sessions.has(key))sessions.set(key,[]);
      sessions.get(key).push(r);
    };
    const anchor=input.runs.find(r=>r.id===input.anchorId);
    const home=anchor?.sessionId||'';
    const pinned=!state.follow||state.cursor!==null;
    const fresh=input.runs.find(r=>r.id===state.run?.id);
    // Discovery may complete while the user is replaying an unbound batch.
    if((pinned||sessionChoice==='')&&fresh?.sessionId&&!state.run?.sessionId)sessionChoice=fresh.sessionId;
    input.runs.forEach(add);
    if(sessionChoice===home)sessionChoice=undefined;
    const scope=sessionChoice??home;
    const dropped=!sessions.has(scope);
    // Retain a pin outside the history window and never jump to an unrelated
    // session if a manually selected conversation falls out of that window.
    if(!fresh&&state.run&&(state.run.sessionId||'')===scope&&(pinned||dropped)){
      if(dropped)sessions.set(scope,[]);
      sessions.get(scope).unshift(state.run);
    }
    const runs=sessions.get(scope);
    if(!runs)throw Error('对话暂不可用');
    // A manually selected conversation can have an older resumed batch.
    const current=runs.at(-1).sessionStats?.currentId;
    if(current)runs.sort((a,b)=>Number(a.id===current)-Number(b.id===current));
    const picker=$('sessionPicker');
    const labels={codex:'Codex',antigravity:'Antigravity',deepseek:'DeepSeek',claude:'Claude Code',kimi:'Kimi Code',opencode:'OpenCode',workbuddy:'WorkBuddy',local:'本机模型'};
    const ordered=[...sessions].reverse().sort(([a],[b])=>Number(b===home)-Number(a===home));
    const options=ordered.map(([id,batches])=>{
      const [provider,hash='']=id.split(':');
      const label=id?(id===home?'本对话':'对话')+' · '+(labels[provider]||provider)+' · '+hash.slice(0,8):'未绑定对话';
      const n=batches.at(-1).sessionStats?.batches;
      return new Option(label+(n?' · '+n+' 个批次':''),id);
    });
    const signature=JSON.stringify(options.map(o=>[o.value,o.text]));
    if(signature!==picker.dataset.options){
      picker.replaceChildren(...options);
      picker.dataset.options=signature;
    }
    picker.value=scope;
    $('sessionBar').hidden=false;
    $('homeSession').hidden=scope===home;
    $('homeSession').textContent=home?'回到本对话':'回到未绑定记录';
    const stats=$('sessionStats'),s=runs.at(-1).sessionStats;
    if(dropped)stats.textContent='超出近期对话范围，仅显示上次记录';
    else if(!scope)stats.textContent='仅显示未绑定的批次';
    else if(!s)stats.textContent='近期 '+runs.length+' 批次';
    else{
      const tokens=s.measured?s.tokens.toLocaleString('zh-CN')+' Token':'Token 未知';
      const partial=!s.measured?'':s.measured<s.batches?'（'+s.measured+'/'+s.batches+' 批）':s.partial?'（部分）':'';
      stats.innerHTML='<span>累计 <b>'+esc(elapsed(s.durationMs))+'</b></span><span>'+esc(tokens+partial)+'</span>';
    }
    return {...input,runs,grouped:sessions.size>1};
  }
  if(embedded){
    function switchSession(key){
      sessionChoice=key;
      state.follow=true;
      state.cursor=null;
      applyData(allConversations);
      announce('已切换对话，跟随最新批次');
    }
    $('sessionPicker').onchange=e=>switchSession(e.target.value);
    $('homeSession').onclick=()=>switchSession(undefined);
  }
  function applyData(input){
    if(embedded&&input.runs?.length)input=conversationView(input);
    state.data=input;
    if(!input.runs?.length){
      $('loading').hidden=false;$('board').hidden=true;
      $('loading').innerHTML=`${icon('signal',30)}<strong>等待本对话启动蜂群</strong><span>识别到子智能体后，将在这里显示分工和通信。</span>`;
      stopPlaying();state.run=null;snap=null;return;
    }
    $('loading').hidden=true;$('board').hidden=false;
    const picks=input.runs.slice().reverse();
    const opts=picks.map(r=>`<option value="${esc(r.id)}">${embedded?esc(r.id.slice(0,8))+' · ':''}${esc(r.title)} · ${date(r.start)} ${hh(r.events[0].t).slice(0,5)}</option>`).join('');
    const picker=$('runPicker');
    if(picker.sourceHTML!==opts){picker.innerHTML=opts;picker.sourceHTML=opts;}
    const same=input.runs.find(r=>r.id===state.run?.id);
    const run=(state.follow&&state.cursor===null)?picks[0]:same||picks[0];
    const change=run.id!==state.run?.id;
    if(!change&&state.cursor!==null&&snap){
      const prev=snap.steps[snap.idx];
      const pos=run.events.findIndex(e=>prev.seq!==undefined?e.seq===prev.seq:e.t===prev.t&&e.kind===prev.kind&&e.who===prev.who&&e.to===prev.to);
      if(pos>=0)state.cursor=pos;
    }
    if(change)announce('已载入 '+run.title);
    choose(run,change);
  }
  let pendingPush=false;
  const side=embedded&&!document.documentElement.hasAttribute('data-mcp');
  if((federated&&!location.search)||side){
    try{
      const events=new EventSource(side?'events':'../events');
      const sync=()=>{if(loading)pendingPush=true;else pull();};
      events.onmessage=sync;
      // Catch changes made while the stream was disconnected.
      events.onopen=()=>{if(lastReceived)sync();};
    }catch{/* Embedded webviews without EventSource still poll snapshots. */}
  }
  async function pull(manual=false){
    if(loading||stopped)return;
    loading=true;
    const abort=new AbortController(),expiry=setTimeout(()=>abort.abort(),6500);
    if(manual)$('refresh').classList.add('pending');
    try{
      const headers={'X-Swarm-View':'1'};
      if(etag&&!manual)headers['If-None-Match']=etag;
      if(embedded){
        const data=await embedded.read(abort.signal,manual);
        lastReceived=data.receivedAt||Date.now();showNet('ok');
        applyData(data);
        return;
      }
      const res=await fetch('state'+(federated?location.search:''),{headers,cache:'no-store',signal:abort.signal});
      if(res.status!==304&&!res.ok)throw new Error('Unavailable');
      if(stopped)return;
      if(res.status!==304){
        const data=await res.json();
        if(stopped)return;
        lastReceived=Date.now();showNet('ok');applyData(data);
        etag=res.headers.get('ETag')||'';
      }else{
        lastReceived=Date.now();
        if(snap&&state.run&&!state.run.end)frame();
        if(snap&&state.tab==='resources')resources();
      }
      showNet('ok');
      if(snap)frame();
      if(manual)announce('同步完成');
    }catch(_){
      if(stopped)return;
      showNet('error');
      if(!state.data)$('loading').innerHTML=`${icon('inactive',25)}<strong>尚未连接到本机会话</strong><span>若服务已退出，请让 Codex 重新打开蜂群视窗。</span>`;
      if(snap)frame();
    }finally{
      clearTimeout(expiry);loading=false;$('refresh').classList.remove('pending');
      if(pendingPush){pendingPush=false;queueMicrotask(()=>pull());}
    }
  }
  function about(show){
    $('about').hidden=!show;
    $('connection').setAttribute('aria-expanded',show);$('settings').setAttribute('aria-expanded',show);
  }
  $('refresh').onclick=()=>{
    if(state.tab==='resources'&&state.run)resources(true);
    pull(true);
  };
  $('connection').onclick=$('settings').onclick=()=>about($('about').hidden);
  $('closeAbout').onclick=()=>about(false);
  $('shutdown').onclick=()=>$('confirm').showModal();
  $('cancel').onclick=()=>$('confirm').close();
  $('stop').onclick=async()=>{
    $('confirm').close();
    try{
      const result=await fetch('stop',{method:'POST',headers:{'X-Swarm-View':'1'}});
      if(!result.ok)throw new Error();
      stopped=true;clearInterval(heartbeat);stopPlaying();about(false);showNet('paused');
      $('shutdown').disabled=true;
      if(snap)frame();
    }catch(_){showNet('error')}
  };
  $('runPicker').onchange=e=>{
    state.follow=false;
    choose(state.data.runs.find(r=>r.id===e.target.value),true);
  };
  function followLatest(){
    state.follow=true;
    choose(state.data.runs.at(-1),true);
    announce('已回到最新批次，自动跟随');
  }
  if(embedded)$('goCurrent').onclick=followLatest;
  $('follow').onclick=()=>{
    if(!state.follow)return followLatest();
    state.follow=false;
    frame();
    announce('已固定此批次');
  };
  $('prev').onclick=()=>seek(snap.idx-1);
  $('next').onclick=()=>seek(snap.idx+1>=snap.last?null:snap.idx+1);
  $('latest').onclick=()=>{
    if(state.follow&&state.data.runs.at(-1).id!==state.run.id)choose(state.data.runs.at(-1),true);
    else seek(null);
  };
  $('play').onclick=play;
  $('scrubber').oninput=e=>seek(Number(e.target.value)>=snap.last?null:Number(e.target.value),false);
  $('whoFilter').onchange=e=>{state.pair=null;state.who=e.target.value;state.msgLimit=24;messages()};
  $('search').oninput=e=>{state.q=e.target.value;state.msgLimit=24;messages()};
  $('board').addEventListener('click',event=>{
    const el=event.target.closest('button');
    if(!el||!snap)return;
    const d=el.dataset;
    if(d.tab){
      if(d.tab==='flow'&&state.tab!=='flow')state.selected='';
      switchTab(d.tab);
    }else if(d.plan!==undefined){
      state.planIndex=Number(d.plan)===state.run.plans.length-1?null:Number(d.plan);
      worktrees();
      $('wtPlan').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    }else if(d.scope){
      state.treeScope=d.scope;
      state.tree='';
      worktrees();
    }else if(d.tree){
      state.tree=d.tree===state.tree?'':d.tree;
      worktrees();
    }else if(d.trace){
      state.selected=ROOT+'/'+d.trace;
      switchTab('flow');
      $('tabs').querySelector('[data-tab="flow"]').focus();
    }else if(d.agent){
      state.selected=d.agent;
      switchTab('map');
      $('graph').querySelectorAll('[data-member]').forEach(b=>{if(b.dataset.member===d.agent)b.focus()});
    }else if(d.member){
      state.selected=state.selected===d.member?'':d.member;
      inspector();draw();
      $('graph').querySelectorAll('[data-member]').forEach(b=>{if(b.dataset.member===d.member)b.focus({preventScroll:true})});
      announce(state.selected?name(state.selected)+'，'+(elements[state.selected].duty||names[snap.status[state.selected]]):'所有成员');
    }else if(d.link){
      resetMessages();state.pair=d.link.split('~');state.oneWay=d.direction==='out';switchTab('messages');
    }else if(d.route){
      state.pair=null;state.route=d.route;state.msgLimit=24;messages();
    }else if(d.jump!==undefined){
      const event=snap.steps[+d.jump];
      state.selected=event.who;state.tab='map';seek(+d.jump);
      $('tabs').scrollIntoView({block:'nearest'});
    }else if(d.seek!==undefined){
      seek(+d.seek>=snap.last?null:+d.seek);
    }else if(d.track){
      state.selected=d.track===state.selected?'':d.track;state.logLimit=14;workflow();
    }else if(d.action){
      switch(d.action){
        case 'all':resetMessages();switchTab('messages');break;
        case 'board':resetMessages();state.route='board';switchTab('messages');break;
        case 'clear':state.selected='';draw();inspector();break;
        case 'memberChat':resetMessages();state.who=state.selected;switchTab('messages');break;
        case 'memberFlow':switchTab('flow');break;
        case 'clearPair':state.pair=null;messages();break;
        case 'moreMsg':state.msgLimit+=32;messages();break;
        case 'moreLog':state.logLimit+=24;workflow();break;
        case 'resetLog':state.selected='';workflow();break;
      }
    }
  });
  let width=0;
  if(federated){
    // Input/click handles iframe removal as well as regular page navigation.
    for(const type of ['input','click','change'])$('board').addEventListener(type,rememberView);
    window.addEventListener('pagehide',rememberView);
  }
  new ResizeObserver(()=>{
    if($('graph').clientWidth===width)return;
    width=$('graph').clientWidth;
    if(snap&&state.tab==='map')draw();
  }).observe($('graph'));
  document.addEventListener('visibilitychange',()=>{if(document.hidden){stopPlaying();if(snap)frame()}else pull()});
  showNet('pending');
  pull();
  heartbeat=setInterval(()=>{if(!document.hidden||(side&&state.run?.status==='running')||Date.now()-lastReceived>45000)pull()},2000);
})();
