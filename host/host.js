'use strict';
const $=id=>document.getElementById(id);
const theme=$('theme'),frame=document.querySelector('iframe');
function applyTheme(value){
  theme.value=['light','dark'].includes(value)?value:'system';
  document.documentElement.dataset.theme=theme.value;
  if(frame.contentDocument?.documentElement)frame.contentDocument.documentElement.dataset.theme=theme.value;
}
try{applyTheme(localStorage.getItem('hivantoji.theme'));}catch{applyTheme('system');}
theme.onchange=()=>{
  applyTheme(theme.value);
  try{localStorage.setItem('hivantoji.theme',theme.value);}catch{/* Session-only preference. */}
};
frame.addEventListener('load',()=>applyTheme(theme.value));
window.addEventListener('storage',e=>{if(e.key==='hivantoji.theme')applyTheme(e.newValue);});
const rows=[];
let historyRows=[];
window.addEventListener('hivantoji-language',()=>{
  if(historyRows.length&&!workspace.isHubView())historyMenu(historyRows);
  workspace.translate();
  for(const input of document.querySelectorAll('[data-default-role]')){
    input.value=window.hivantojiLanguage.text(input.dataset.defaultRole);
  }
});
async function api(path,data){
  const r=await fetch(workspace.scopePath(path),data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});
  const body=await r.json();
  if(!r.ok) throw Error(body.error||'连接失败');
  return body;
}
// Share simultaneous model discovery for members of the same client. Each
// member still opens an independent session after the configuration is ready.
const probing=new Map();
function detectClient(id,model){
  const key=JSON.stringify([id,model]);
  if(!probing.has(key))probing.set(key,api('probe',{id,model}).finally(()=>probing.delete(key)));
  return probing.get(key);
}
// Changing either selection invalidates the previous model's effort list.
// Share discovery with the team editor and with a submit during discovery.
function modelLabel(id,x){
  let name=x;
  if(id==='codex')name=x.replace(/^(gpt-[0-9.]+)-/i,'$1 ');
  if(id==='deepseek'&&x.startsWith('[')){
    try{const parts=JSON.parse(x);if(Array.isArray(parts))name=parts.join(' / ');}catch{}
  }
  return name;
}
function modelPicker(prefix,status){
  const model=$(prefix+'Model'),effort=$(prefix+'Effort'),discover=$(prefix+'Discover');
  const hint=status.textContent;
  let id='',generation=0,pending=null,ready=null,requested='',initial=null;
  const label=value=>window.hivantojiLanguage.text(value);
  const resetEffort=()=>{
    effort.replaceChildren(new Option(label('默认强度'),''));
    effort.hidden=true;
  };
  function load(value=''){
    const ticket=++generation;
    requested=value;
    ready=null;
    resetEffort();
    discover.hidden=true;
    model.hidden=false;
    if(!value||!model.options.length){
      model.replaceChildren(new Option(label('正在检测')+'…',''));
      model.disabled=true;
    }
    status.textContent=label('正在检测')+'…';
    const request=detectClient(id,value).then(info=>{
      if(ticket!==generation)return;
      if(!info.model||!info.models?.includes(info.model)||value&&info.model!==value)
        throw Error(label('所选模型不可用，请重新选择'));
      const options=info.models.map(x=>new Option(modelLabel(id,x),x));
      model.replaceChildren(...options);
      model.value=info.model;
      model.title=info.model;
      model.disabled=false;
      for(const level of new Set(info.efforts||[]))if(level)effort.add(new Option(level,level));
      effort.hidden=effort.options.length===1;
      if(initial?.model===info.model&&info.efforts?.includes(initial.effort))effort.value=initial.effort;
      initial=null;
      ready={id,model:info.model};
      status.textContent=hint;
    }).catch(error=>{
      if(ticket!==generation)return;
      discover.textContent=label('重新检测');
      discover.hidden=false;
      model.hidden=true;
      status.textContent=error.message;
    }).finally(()=>{if(ticket===generation)pending=null;});
    pending=request;
    return request;
  }
  function reset(clientId,selection){
    ++generation;
    id=clientId;
    initial=selection;
    pending=ready=null;
    requested='';
    model.hidden=true;
    model.replaceChildren();
    resetEffort();
    discover.hidden=false;
    discover.disabled=!id;
    discover.textContent=selection?.model?[modelLabel(id,selection.model),selection.effort].filter(Boolean).join(' · '):label('选择模型');
    if(prefix==='quick')status.textContent=hint;
  }
  model.onchange=()=>load(model.value);
  discover.onclick=()=>load(requested?'':initial?.model||'');
  return {
    reset,load,
    get active(){return !!(pending||ready||requested);},
    async selection(){
      if(!ready)await (pending||load(requested));
      if(!ready||ready.id!==id||ready.model!==model.value)throw Error(status.textContent);
      return {...ready,automatic:false,effort:effort.value};
    },
    // Untouched conversations use the server's selection without opening
    // a client just to display history.
    reply(){
      if(pending||requested&&!ready)throw Error(status.textContent);
      return ready?{model:ready.model,effort:effort.value}:{};
    }
  };
}
function initQuickModels(){
  const client=$('quickClient'),picker=modelPicker('quick',$('quickStatus'));
  picker.reset(client.value);
  client.addEventListener('change',()=>{
    picker.reset(client.value);
    if(client.value)picker.load();
  });
  // Codex only reads a local catalog. Other clients may open an ACP session.
  workspace.prepareQuick=()=>{
    if(client.value==='codex'&&!picker.active)picker.load();
  };
  workspace.quickSelection=()=>picker.selection();
  if(!$('workspaceView').hidden)workspace.prepareQuick();
}
function initReplyModels(list){
  const picker=modelPicker('reply',$('chatReplyStatus'));
  const clients=new Map(list.map(c=>[c.id,c.name]));
  workspace.clearReplyModel=()=>{
    picker.reset('');
    $('replyTools').hidden=true;
  };
  workspace.showReplyModel=stream=>{
    if(!clients.has(stream.lead)||picker.active)return;
    $('replyLead').textContent=clients.get(stream.lead);
    $('replyTools').hidden=false;
    picker.reset(stream.lead,stream.selection);
  };
  workspace.replySelection=()=>picker.reply();
}
function add(list,preferred,role){
  const box=document.querySelector('template').content.firstElementChild.cloneNode(true);
  const [client,model,effort]=box.querySelectorAll('select');
  const note=box.querySelector('small'),input=box.querySelector('input');
  box.querySelector('strong').textContent=rows.length?'M'+rows.length:'主控';
  input.value=window.hivantojiLanguage.text(role);
  input.dataset.defaultRole=role;
  input.addEventListener('input',()=>delete input.dataset.defaultRole);
  input.readOnly=!rows.length;
  for(const p of list)client.add(new Option(p.name,p.id));
  if(list.some(p=>p.id===preferred))client.value=preferred;
  let generation=0,ready=false,pinned=false;
  function clear(){
    generation++;
    ready=false;
    model.replaceChildren(new Option('待检测',''));
    effort.replaceChildren(new Option('默认强度',''));
    model.disabled=effort.disabled=true;
    note.textContent='检测会读取模型列表，ACP 会建立空会话。';
  }
  async function probe(requested='',report=false){
    if(!requested)pinned=false;
    clear();
    const ticket=generation;
    note.textContent='正在检测…';
    try{
      const info=await detectClient(client.value,requested);
      if(ticket!==generation)return;
      model.replaceChildren(...info.models.map(x=>new Option(x,x)));
      model.value=info.model;
      model.disabled=false;
      for(const x of info.efforts)effort.add(new Option(x,x));
      effort.disabled=!info.efforts.length;
      note.textContent=info.source+' · '+info.models.length+' 个模型';
      ready=true;
    }catch(e){
      if(ticket===generation)note.textContent=e.message;
      if(report)throw e;
    }
  }
  clear();
  client.onchange=()=>{pinned=false;clear();configureMode();};
  model.onchange=()=>{pinned=true;probe(model.value);};
  effort.onchange=()=>{pinned=true;};
  box.querySelector('button').onclick=()=>probe();
  $('team').append(box);
  rows.push({box,client,clear,async prepare(){
    if(!ready)await probe('',true);
  },read(){
    if(!ready)throw Error('请先检测每一行的模型');
    return {id:client.value,automatic:!pinned,model:model.value,effort:effort.value,role:input.dataset.defaultRole??input.value};
  }});
}
function configureMode(){
  if(rows[0].client.value==='local'&&$('runMode').value==='native')$('runMode').value='solo';
  const mode=$('runMode').value;
  const single=mode==='solo'||mode==='native';
  const lead=rows[0].client.value;
  $('primaryClient').value=lead;
  $('runMode').querySelector('[value="native"]').disabled=lead==='local';
  const noNested=['claude','kimi','opencode'].includes(lead);
  $('nativeNested').disabled=noNested;
  if(noNested)$('nativeNested').checked=false;
  for(const b of document.querySelectorAll('[data-mode]')){
    b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
    b.disabled=b.dataset.mode==='federated'&&rows[0].client.options.length<2;
  }
  $('memberControls').hidden=single;
  $('executionOptions').hidden=mode==='native';
  $('nativeOptions').hidden=mode!=='native';
  $('modeHelp').textContent={
    solo:'仅调用所选主控一次，不创建子成员。',
    native:'在所选客户端的隔离会话中使用原生工具。仅展示客户端公开的事件。',
    homogeneous:'全部成员使用主控所在客户端，模型与思考强度可分别选择。',
    federated:'选择至少两种客户端。成员可以直接交换消息并向主控汇报。'
  }[mode];
  for(const row of rows.slice(1)){
    row.box.hidden=single;
    row.client.disabled=mode==='homogeneous';
    if(row.client.disabled&&row.client.value!==lead){
      row.client.value=lead;
      row.clear();
    }
  }
  const names=rows.filter(r=>!r.box.hidden).map(r=>r.client.selectedOptions[0]?.text||'');
  $('simpleHint').textContent=single?$('modeHelp').textContent:names.join(' · ');
  $('remove').disabled=rows.length<=2;
  $('add').disabled=rows.length>=9;
}
let activeGuard,decisionKey;
function showGuard({guard:g,id,status,routing}){
  activeGuard=g;
  $('guardOpen').hidden=!g;
  const requests=$('requests');
  for(const key of ['usageLine','routes','audit'])$(key).replaceChildren();
  if(!g){
    requests.replaceChildren();
    decisionKey=null;
    if($('guardDrawer').open)$('guardDrawer').close();
    return;
  }
  const tr=window.hivantojiLanguage.text;
  const member=k=>k==='lead'?tr('主控'):k;
  const names={tokens:'Token',seconds:'运行秒数',messages:'消息',calls:'模型调用',reworks:'返工',repeat:'重复退回',files:'文件'};
  const title=g.reason?'⏸ '+tr('执行护栏')+' · '+tr(names[g.reason]):g.pending.length?tr('等待决策')+' · '+g.pending.length:tr('执行护栏');
  $('guardOpen').textContent=title;
  const key=JSON.stringify([id,status,document.documentElement.lang,g.epoch,g.pause,g.held,g.pending]);
  if(key!==decisionKey){
    decisionKey=key;
    requests.replaceChildren();
    if(status==='running')decisionCards(requests,g,data=>api('decision',{id,...data}));
  }
  function row(box,label,value){
    const line=document.createElement('div'),left=document.createElement(box==='audit'?'time':'span'),right=document.createElement('strong');
    line.className='guardRow';
    left.textContent=label;
    right.textContent=value;
    line.append(left,right);
    $(box).append(line);
    return line;
  }
  for(const k of new Set(['tokens',...Object.keys(g.limits)])){
    const format=n=>Math.floor(n).toLocaleString(document.documentElement.lang);
    const used=g.used[k]==null?'?':format(g.used[k])+(k==='tokens'&&g.partial?'*':'');
    const line=row('usageLine',tr(names[k]),used+(g.limits[k]?' / '+format(g.limits[k]):''));
    if(k===g.reason)line.classList.add('tripped');
  }
  for(const [id,r] of Object.entries(routing||{})){
    let model=r.model;
    if(model.startsWith('[')){
      try{const parts=JSON.parse(model);if(typeof parts?.[1]==='string')model=parts[1];}catch{}
    }
    row('routes',member(r.by)+' → '+id,model+' · '+(r.effort||tr('默认强度')));
  }
  const actions={continue:'批准继续',return:'打回修改',pause:'暂停新派发',resume:'继续派发',A:'选择 A',B:'选择 B'};
  for(const a of g.audit.slice(-8).reverse()){
    row('audit',new Date(a.at).toLocaleTimeString(),member(a.member)+' · '+tr(actions[a.action]||a.action));
  }
  for(const box of ['routes','audit'])$(box).parentElement.hidden=!$(box).childElementCount;
}
let selected='',currentId,version=0,followSession='';
function historyMenu(rows){
  historyRows=rows;
  const locale=document.documentElement.lang;
  const label=workspace.caption;
  const picker=$('history');
  const scoped=rows.find(r=>r.id===selected)?.sessionId;
  const batches=scoped?rows.filter(r=>r.sessionId===scoped):rows;
  const signature=locale+JSON.stringify(batches.map(r=>[r.id,r.start,r.status,r.title,r.sessionId,label(r)]));
  if(picker.dataset.version!==signature){
    const groups=new Map();
    picker.replaceChildren(...(scoped?[]:[new Option('当前批次','')]));
    for(const row of batches){
      const key=row.sessionId||(row.desktop?'unbound':'local');
      if(!groups.has(key)){
        const group=document.createElement('optgroup');
        group.label=row.sessionId?label(row):row.desktop?'未绑定对话':'工作台任务';
        groups.set(key,group);
        picker.append(group);
      }
      const {text}=window.hivantojiLanguage;
      const title=row.desktop?text(row.title):row.title;
      const item=new Option((scoped?row.id.slice(0,8)+' · ':'')+new Date(row.start).toLocaleString(locale)+' · '+text(names[row.status])+(scoped?'':' · '+title),row.id);
      item.translate=false;
      groups.get(key).append(item);
    }
    picker.dataset.version=signature;
  }
  picker.value=selected;
  const row=rows.find(r=>r.id===selected);
  inheritanceHistory(batches,row?.sessionId?row:null,id=>view(id).catch(fail));
  $('historySession').hidden=!row?.sessionId;
  $('historyStats').textContent='';
  if(!row?.sessionId)return;
  $('historyScope').textContent=label(row);
  $('followSession').textContent=followSession?'固定此批次':'跟随此对话';
  $('followSession').onclick=()=>{
    followSession=followSession?'':row.sessionId;
    workspace.locationFor(selected,followSession);
    refresh().catch(fail);
  };
  const s=row.sessionStats;
  const tokens=s?.measured?s.tokens.toLocaleString('zh-CN')+' Token'+
    (s.measured<s.batches?'（'+s.measured+'/'+s.batches+' 批）':s.partial?'（部分）':''):'Token 未知';
  $('historyStats').textContent=s?s.batches+' 个批次 · 累计 '+Math.round(s.durationMs/1000)+' 秒 · '+tokens:'';
}
function dependencyMap(nodes,pending){
  const make=(tag,attrs={})=>{
    const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,val] of Object.entries(attrs))el.setAttribute(key,val);
    return el;
  };
  const all=new Map(nodes.map(n=>[n.id,n]));
  const depth=id=>1+Math.max(0,...all.get(id).dependsOn.map(depth));
  const tiers=[['主控']];
  for(const n of nodes)(tiers[depth(n.id)]??=[]).push(n.id);
  const width=Math.max(280,Math.max(...tiers.map(row=>row.length))*62);
  const pos=new Map(),svg=make('svg',{viewBox:'0 0 '+width+' '+tiers.length*55,width,height:tiers.length*55,'aria-hidden':true});
  tiers.forEach((row,i)=>row.forEach((id,k)=>pos.set(id,[(k+.5)*width/row.length,25+i*55])));
  for(const node of nodes){
    const [x,y]=pos.get(node.id);
    for(const dep of node.dependsOn.length?node.dependsOn:['主控']){
      const [a,b]=pos.get(dep);
      const bend=y-b>55?Math.min(width-6,Math.max(a,x)+44):a;
      svg.append(make('path',{d:'M'+a+' '+(b+13)+' C'+bend+' '+(b+28)+' '+bend+' '+(y-32)+' '+x+' '+(y-18),stroke:'var(--connector)',fill:'none'}),
        make('path',{d:'M'+x+' '+(y-12)+'l-4 -7h8z',fill:'var(--connector)'}));
    }
  }
  for(const [id,[x,y]] of pos){
    const label=make('text',{x,y:y+4,'text-anchor':'middle','font-size':12,fill:'var(--surface)'});
    label.textContent=id;
    svg.append(make('rect',{x:x-24,y:y-12,width:48,height:24,rx:7,fill:pending.includes(id)?'var(--amber)':id==='主控'?'var(--accent)':'var(--green)'}),label);
  }
  return svg;
}
const names={idle:'待命',running:'协作中',done:'已汇总',failed:'执行失败',stop:'已取消',paused:'已暂停',archive:'只读快照'};
// An explicitly shared local summary still needs to be assigned to Dot by the user.
function showDot(dot,available){
  const prompt=$('dotPrompt'),shared=typeof dot?.prompt==='string'&&!!dot.prompt;
  $('watchDot').hidden=!available&&!shared;
  $('dotHelp').hidden=shared;
  $('dotShare').hidden=!shared;
  $('dotToggle').textContent=shared?'关闭本地摘要':'开放本地摘要';
  $('dotExpiry').hidden=!shared||!Number.isFinite(dot.expiresAt);
  $('dotExpiry').querySelector('time').textContent=$('dotExpiry').hidden?'':new Date(dot.expiresAt).toLocaleString();
  $('dotConfirmation').value=dot?.confirmation||'unknown';
  const value=shared?dot.prompt:'';
  if(prompt.value!==value){
    prompt.value=value;
    $('dotNotice').textContent='';
  }
}
$('dotCopy').onclick=async()=>{
  const prompt=$('dotPrompt'),value=prompt.value;
  if(!value)return;
  try{
    await navigator.clipboard.writeText(value);
    if(prompt.value===value)$('dotNotice').textContent='指令已复制，请发给 Dot';
  }catch{
    if(prompt.value!==value)return;
    prompt.focus();
    prompt.select();
    $('dotNotice').textContent='请手动复制选中的指令';
  }
};
function watchControls(state){
  const current=state.id,active=state.watch?.active!==false;
  const enabled=state.watch?.enabled===true&&(active||state.status!=='running'),muted=state.watch?.muted===true;
  const group=$('watchControls'),toggle=$('watchToggle'),mute=$('watchMute');
  const alerts=$('watchAlerts'),filter=state.watch?.alerts??'all';
  group.hidden=!current||!state.watchAvailable;
  const dot=!group.hidden&&enabled?state.watch.dot:null;
  showDot(dot,!group.hidden&&enabled&&active&&state.status==='running');
  workspace.watch(state);
  if(group.hidden)return;
  const keepOff=$('watchKeepOff');
  keepOff.hidden=state.watch?.health!=='waiting'||!!state.watch.manualOff;
  toggle.textContent=state.watch?.health==='waiting'?'立即开启':state.conversationWatch?(enabled?'关闭本对话监控':'开启本对话监控'):
    (enabled?'关闭本批次监控':'开启本批次监控');
  mute.hidden=!enabled;
  mute.textContent=muted?'恢复通知':'静默通知';
  $('watchFilter').hidden=!enabled;
  alerts.value=filter;
  $('watchImportant').hidden=filter!=='important';
  async function change(action){
    if(currentId!==current||group.hidden)return;
    toggle.disabled=keepOff.disabled=mute.disabled=alerts.disabled=$('dotConfirmation').disabled=$('dotToggle').disabled=true;
    try{
      $('error').textContent='';
      await api('watch',{id:current,action,
        ...(action==='dot-confirm'?{confirmation:$('dotConfirmation').value,feed:dot.feed}:{}),
        ...(action==='alerts'?{alerts:alerts.value}:{})});
      await refresh();
    }catch(e){
      if(currentId===current&&action==='dot-confirm')showDot(dot,true);
      if(currentId===current&&action==='alerts')alerts.value=filter;
      fail(e);
    }
    finally{toggle.disabled=keepOff.disabled=mute.disabled=alerts.disabled=$('dotConfirmation').disabled=$('dotToggle').disabled=false;}
  }
  toggle.onclick=()=>change(enabled?'stop':'start');
  keepOff.onclick=()=>change('stop');
  mute.onclick=()=>change(muted?'unmute':'mute');
  alerts.onchange=()=>change('alerts');
  $('dotConfirmation').onchange=()=>change('dot-confirm');
  $('dotToggle').onclick=()=>change(dot?'dot-disable':'dot-enable');
}
async function refresh(){
  if(workspace.isHubView())return workspace.refreshHub();
  const ticket=++version;
  const [state,history,project]=await Promise.all([api('status'+(selected?'?id='+selected:'')),api('history'),api('workspace')]);
  if(ticket!==version)return;
  workspace.online(project.index);
  workspace.describe(project);
  if(project.capabilities)mountInventory(project.capabilities.worktrees);
  $('stopSharing').hidden=!project.sharing;
  if(followSession){
    const latest=history.find(t=>t.sessionId===followSession&&t.id===t.sessionStats?.currentId);
    if(latest&&latest.id!==selected)return view(latest.id,followSession);
  }
  renderBatchStatus(state,project);
  historyMenu(history);
  workspace.render(history,state);
  await workspace.refreshLocalChat();
}
function renderBatchStatus(state,project){
  const {status,result,running,id,sessions={},readOnly}=state;
  currentId=id;
  showGuard(state);
  $('phoneOpen').hidden=!id||!project.projectId||status==='archive';
  $('reviewOpen').hidden=!state.reviewable;
  watchControls(state);
  $('status').textContent=names[status];
  $('status').dataset.status=status;
  $('connections').textContent=Object.entries(sessions).map(([k,n])=>(k==='lead'?'主控':k)+' · '+n+' 次会话').join('   ');
  const trees=state.worktrees||[];
  $('showTrees').hidden=!id;
  const workers=trees.filter(t=>t.kind==='worker').length;
  $('showTrees').textContent=workers?'查看 Git 工作树 · '+workers+' 名成员 →':'查看仓库工作树 →';
  document.querySelector('fieldset').disabled=running;
  $('cancel').hidden=state.desktop||state.foreignOwner||status!=='running';
  $('pause').hidden=readOnly||status!=='running';
  $('develop').disabled=running;
  const evidence=state.acceptance;
  const notes=(state.rejections||[]).map(r=>r.member+' 交付拒收 · '+r.code+(r.file?' · '+r.file:'')+
    (r.length!=null?' · '+r.length+'/'+r.limit:''));
  if(evidence)notes.push((evidence.contract?'独立验收 '+evidence.families+' 组 · '+
    (evidence.passed==null?'待验证':evidence.passed?'通过':'失败')+' · '+
    ({verified:'产物样本通过',failed:'产物样本失败',unverified:'产物未核验'})[evidence.artifacts]:'仅计划测试')+
    (evidence.merged?' · 已合入专用分支':' · 未合并'));
  $('checks').hidden=!state.checks.length&&!notes.length;
  $('checks').textContent=notes.concat(state.checks.map((c,i)=>'第 '+(i+1)+' 次 · '+c.sha.slice(0,9)+' · 测试'+
    (c.passed?'通过':'失败')+' · '+(c.approved===undefined?'未审结':c.approved?'审查通过':'退回')+
    (typeof c.contractPassed==='boolean'?' · 独立验收'+(c.contractPassed?' ✓':' ×'):'')+
    (c.suites?.map(s=>' · '+s.kind+(s.passed?' ✓':' ×')+
      (s.failures||[]).map(f=>' #'+f.id+' '+f.code+' '+(f.location||'')).join('')).join('')||''))).join('\n');
  const dag=$('dependencies');
  dag.hidden=!state.graph?.length;
  const signature=JSON.stringify([id,state.graph,state.pending,state.phase]);
  if(!dag.hidden&&dag.dataset.key!==signature){
    dag.dataset.key=signature;
    const title=document.createElement('strong');
    title.textContent='任务依赖图 · '+state.graph.length+' 名成员';
    dag.replaceChildren(title,dependencyMap(state.graph,state.pending));
    for(const node of state.graph){
      const box=document.createElement('details'),line=document.createElement('summary'),info=document.createElement('p');
      const waiting=state.pending.includes(node.id);
      box.classList.toggle('waiting',waiting);
      line.textContent=(node.dependsOn.join(' + ')||'主控')+' → '+node.id+' · '+node.provider+' · '+(waiting?'待交付':'已交付');
      info.textContent=node.files.join('\n')+'\n'+node.task;
      box.append(line,info);
      dag.append(box);
    }
  }
  $('resume').hidden=readOnly||running||!['paused','failed'].includes(status);
  $('export').hidden=$('privacy').hidden=!id;
  $('result').translate=!!state.desktop;
  $('result').textContent=result;
}
function view(id,session='',tab=''){
  if(workspace.isHubView())return workspace.openHubBatch(id,session,tab);
  currentId=undefined;
  workspace.enter(id,session,tab);
  $('watchControls').hidden=true;
  showDot(null,false);
  followSession=session;
  selected=id;
  $('history').value=id;
  const params=new URLSearchParams();
  if(id)params.set('id',id);
  if(tab)params.set('tab',tab);
  frame.src='panel/'+(params.size?'?'+params:'');
  return refresh();
}
const fail=e=>workspace.error(e.message);
// Only send user changes. A stale drawer must not overwrite another window's choice.
function watchChoice(){
  const box=$('autoWatch');
  return box.dataset.chosen?box.checked:undefined;
}
async function init(){
  const [list,project]=await Promise.all([api('providers'),api('workspace')]);
  initReplyModels(list);
  await workspace.boot(project);
  const code=await api('code-plan');
  workspace.hasCodePlan=Boolean(code);
  if(code){
    $('codePlan').hidden=workspace.isHubView();
    const raw=value=>{
      const span=document.createElement('span');
      span.translate=false;
      span.textContent=value;
      return span;
    };
    $('scope').replaceChildren(raw(code.root),'\n主控 · '+code.providers[0]+'，成员 '+code.limits.min+'–'+code.limits.max+'\n',
      raw([code.providers.join(' / '),...code.files,code.goal,code.change].filter(Boolean).join('\n')),
      '\n使用启动时指定的计划。下方角色配置仅影响文字任务。');
    $('develop').onclick=async()=>{
      if(!confirm(window.hivantojiLanguage.text('允许在列出的范围内探索、发送代码给所选模型、写入独立工作树、运行生成的测试并在审查通过后合并到专用分支吗？')))return;
      try{await api('code',{watch:watchChoice()});await view('');}catch(e){fail(e);}
    };
  }
  const lead=await api('lead')||list.find(p=>p.id==='deepseek')?.id||list[0]?.id;
  const rest=list.map(p=>p.id).filter(k=>k!==lead&&k!=='local');
  add(list,lead,'分工与汇总');
  add(list,rest[0]||lead,'分析');
  add(list,rest[1]||rest[0]||lead,'独立复核');
  for(const id of ['primaryClient','quickClient','narrativeClient']){
    for(const p of list)$(id).add(new Option(p.name,p.id));
    $(id).value=lead||'';
  }
  if(list.some(p=>p.id==='local'))$('narrativeClient').value='local';
  initQuickModels();
  $('quickClient').onchange=()=>{$('narrativeClient').value=$('quickClient').value;};
  $('primaryClient').onchange=()=>{
    $('narrativeClient').value=$('primaryClient').value;
    const client=rows[0].client;
    client.value=$('primaryClient').value;
    client.onchange();
  };
  $('runMode').value='solo';
  $('runMode').onchange=()=>{
    if($('runMode').value==='federated'&&rows.slice(1).every(r=>r.client.value===rows[0].client.value)){
      const options=list.filter(p=>p.id!==rows[0].client.value&&p.id!=='local');
      if(!options.length)$('advancedTeam').open=true;
      if(options.length)rows.slice(1).forEach((row,i)=>{
        row.client.value=options[i%options.length].id;
        row.clear();
      });
    }
    configureMode();
  };
  for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>{
    $('runMode').value=b.dataset.mode;
    $('runMode').onchange();
  };
  configureMode();
  $('add').onclick=()=>{if(rows.length<9)add(list,rows.at(-1).client.value,'补充验证');configureMode();};
  $('remove').onclick=()=>{if(rows.length>2)rows.pop().box.remove();configureMode();};
  $('start').onclick=async()=>{
    $('error').textContent='';
    const button=$('start'),drawer=$('create'),fieldset=drawer.querySelector('fieldset');
    const scope=workspace.scopePath('start');
    try{
      const goal=wakeGoal($('goal').value)??$('goal').value.trim();
      if(!goal){$('goal').focus();return;}
      if(!rows[0].client.value)throw Error('请先连接一个客户端');
      const mode=$('runMode').value;
      fieldset.disabled=true;
      button.textContent='正在检测…';
      const active=rows.filter(r=>!r.box.hidden);
      if(mode==='federated'&&active.every(r=>r.client.value===active[0].client.value))
        throw Error('跨厂商协作需要至少两种客户端');
      await Promise.all(active.map(r=>r.prepare()));
      if(!drawer.open||scope!==workspace.scopePath('start'))return;
      const team=active.map(r=>r.read());
      const grouped=!$('conversationRow').hidden;
      const limits=Object.fromEntries([...document.querySelectorAll('[data-limit]')].filter(e=>e.value).map(e=>[e.dataset.limit,Number(e.value)]));
      const started=await api('start',{mode,team,...(mode==='native'?{}:{decisions:$('decisions').checked,limits}),goal,watch:watchChoice(),
        ...(grouped?{conversation:$('conversation').value||'new'}:{}),...(mode==='native'?{
        maxMembers:Number($('nativeLimit').value),nested:$('nativeNested').checked
      }:{})});
      if(scope===workspace.scopePath('start'))await view(workspace.isHubView()?started.id:'');
    }catch(e){
      if(drawer.open){$('advancedTeam').open=true;fail(e);}
    }finally{fieldset.disabled=false;button.textContent=window.hivantojiLanguage.text('开始协作');}
  };
  $('history').onchange=()=>workspace.changeHistory($('history').value).catch(fail);
  $('showTrees').onclick=()=>{
    $('details').close();
    const panel=document.querySelector('iframe');
    const tab=panel.contentDocument?.querySelector('[data-tab="worktrees"]:not([hidden])');
    if(tab){
      tab.click();
      tab.focus();
      panel.scrollIntoView({block:'start'});
      $('error').textContent='';
    }else $('error').textContent='工作台正在同步，稍后可从工作树标签查看。';
  };
  $('export').onclick=async()=>{
    try{
      const report=await api('metrics?id='+encodeURIComponent(currentId));
      const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)+'\n'],{type:'application/json'}));
      const link=document.createElement('a');
      link.href=url;
      link.download='swarm-metrics.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch(e){fail(e);}
  };
  for(const action of ['cancel','pause','resume'])$(action).onclick=async()=>{
    if(action==='resume'&&!confirm(window.hivantojiLanguage.text('将用原模型重新建立会话，可能重新提交中断的请求并产生费用。继续吗？')))return;
    try{
      $('error').textContent='';
      $(action).disabled=true;
      let limits;
      if(action==='resume'&&activeGuard?.reason){
        const k=activeGuard.reason,value=prompt('确认提高 '+k+' 上限，原值 '+activeGuard.limits[k]);
        if(!value)return;
        limits={[k]:Number(value)};
      }
      const scope=workspace.scopePath(action),batch=currentId;
      const result=await api(action,{id:batch,limits});
      if(scope===workspace.scopePath(action)&&currentId===batch)await view(workspace.isHubView()?(result.id||batch):'');
    }catch(e){fail(e);}
    finally{$(action).disabled=false;}
  };
  const events=new EventSource('events');
  workspace.connectEvents(events);
  const poll=()=>refresh().catch(workspace.offline);
  events.onmessage=poll;
  events.onerror=workspace.offline;
  if(!workspace.isHubView()){
    await refresh();
    if(!workspace.isHubView())await workspace.locate(historyRows);
  }
  setInterval(()=>{if(!document.hidden)poll();},10000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll();});
}
init().catch(fail);

// Repository inventory is local to the control dashboard. Native viewers get
// only the current run's safe checkpoint graph, never unrelated branch names.
let inventoryMounted=false;
function mountInventory(enabled){
  const box=$('inventory'), list=$('treeList'), search=$('treeQuery');
  $('trees').hidden=box.hidden=!enabled;
  if(!enabled){
    box.open=false;
    if($('branches').open)$('branches').close();
    return;
  }
  if(inventoryMounted)return;
  inventoryMounted=true;
  let rows=[],loading=false;
  const flags={detached:'分离',locked:'锁定',prunable:'可清理',bare:'裸仓库'};
  function render(){
    const query=search.value.toLowerCase().trim();
    const matches=rows.filter(t=>[t.name,t.branch,t.head].some(v=>v.toLowerCase().includes(query)));
    list.replaceChildren();
    for(const t of matches){
      const item=document.createElement('li');
      const title=document.createElement('strong');
      title.textContent=t.branch||(t.bare?'裸仓库':'HEAD');
      const detail=document.createElement('small');
      detail.textContent=t.name+(t.head?' · '+t.head:'');
      item.append(title,detail);
      for(const [key,label] of Object.entries(flags)){
        if(!t[key])continue;
        const tag=document.createElement('span');
        tag.textContent=label;
        item.append(tag);
      }
      list.append(item);
    }
    if(!matches.length)list.textContent='没有匹配的工作树';
  }
  async function refresh(){
    if(!box.open||loading)return;
    loading=true;
    $('treeRefresh').disabled=true;
    try{
      const data=await api('worktrees');
      const {total,locked,prunable,detached}=data.stats;
      $('inventoryCount').textContent=total;
      $('treeSummary').textContent='共 '+total+' 棵 · '+locked+' 锁定 · '+detached+' 分离 · '+prunable+' 可清理';
      if(JSON.stringify(rows)!==JSON.stringify(data.rows)){
        rows=data.rows;
        render();
      }
    }catch(e){
      $('treeSummary').textContent=e.message;
      $('inventoryCount').textContent='';
      rows=[];
      list.replaceChildren();
    }finally{
      loading=false;
      $('treeRefresh').disabled=false;
    }
  }
  search.oninput=render;
  box.ontoggle=refresh;
  $('treeRefresh').onclick=refresh;
  setInterval(()=>{if(!document.hidden&&box.open)refresh();},5000);
}
api('inventory-enabled').then(mountInventory).catch(()=>{});

async function updateView(route='update',body){
  const button=$('checkUpdate'),automatic=$('autoUpdate'),note=$('updateNote');
  button.disabled=automatic.disabled=true;
  if(route==='check-update')note.textContent='正在查询 GitHub 正式版…';
  try{
    const info=await api(route,body);
    $('updates').hidden=false;
    $('release').textContent=info.preview?info.preview+' dev':info.current?'v'+info.current:'';
    automatic.checked=info.auto;
    $('versionInfo').textContent=(info.current?'v'+info.current+' · ':'')+info.label;
    note.textContent=info.label+(info.auto?' · 自动更新已开启':' · 自动更新已关闭')+
      (info.checkedAt?' · '+new Date(info.checkedAt).toLocaleString():'');
  }catch(e){
    if(route==='auto-update')automatic.checked=!automatic.checked;
    note.textContent=e.message;
  }finally{button.disabled=automatic.disabled=false;}
}
$('checkUpdate').onclick=()=>updateView('check-update',{});
$('autoUpdate').onchange=()=>updateView('auto-update',{enabled:$('autoUpdate').checked});
void updateView();
setInterval(()=>{if(!document.hidden&&!$('updates').hidden&&!$('checkUpdate').disabled)void updateView();},10000);
