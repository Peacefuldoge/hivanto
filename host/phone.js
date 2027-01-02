'use strict';
const main=document.querySelector('main'),live=document.querySelector('#live'),foot=document.querySelector('footer');
const en=!/^zh/i.test(navigator.language),tw=/TW|HK|Hant/i.test(navigator.language);
const t=(zh,english,trad=zh)=>en?english:tw?trad:zh;
document.documentElement.lang=t('zh-CN','en','zh-TW');
const labels={running:t('进行中','Running','進行中'),paused:t('已暂停','Paused','已暫停'),done:t('已完成','Done'),
  stop:t('已停止','Stopped'),idle:t('待命','Idle'),failed:t('失败','Failed','失敗'),archive:t('只读快照','Archived','唯讀快照')};
const phases={plan:t('规划','Planning','規劃'),work:t('执行','Working','執行'),test:t('测试','Testing','測試'),
  review:t('审查','Reviewing','審查'),decision:t('决策','Decision','決策'),summary:t('汇总','Summary','彙總')};
const messages={
  '定向消息':t('定向消息','Direct message','定向訊息'),'原生定向消息':t('原生定向消息','Native message','原生定向訊息'),
  '原生公告板发言':t('原生公告板发言','Board message','原生公告板發言'),
  '派发独立工作树任务':t('派发独立工作树任务','Assigned a worktree task','派發獨立工作樹任務'),
  '向下委派任务':t('向下委派任务','Delegated a task','向下委派任務'),
  '发送审查意见与返工要求':t('发送审查意见与返工要求','Sent review feedback','傳送審查意見與返工要求'),
  '提交交付':t('提交交付','Submitted changes'),'依赖交接':t('依赖交接','Dependency handoff','依賴交接')
};
function localMessage(m){
  if(m.visible)return m.text;
  const [label,sha]=m.text.split(' · ');
  return (messages[label]||t('协作更新','Team update','協作更新'))+(sha?' · '+sha:'');
}
function el(tag,text){
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}
const clock=ts=>new Date(ts).toLocaleTimeString();
function render(s){
  const count=s.agents.filter(a=>a.status==='done').length;
  const top=el('section',''),row=el('div',''),bar=el('progress','');
  bar.max=s.agents.length||1;bar.value=count;
  row.append(el('h1',labels[s.status]),el('strong',count+' / '+s.agents.length+' '+labels.done));
  top.append(row,bar);
  if(phases[s.phase])top.append(el('div',phases[s.phase]));
  if(s.status==='failed'){
    const note=el('p',t('异常原因：','Failure: ','異常原因：')+(s.failure||t('执行失败，请在主控对话查看原因','Execution failed. Check the lead conversation.','執行失敗，請在主控對話查看原因')));
    note.className='failure';
    top.append(note);
  }
  if(s.budget)top.append(el('p',usageLine(s.budget)+' · '+t('待决策 ','Pending ')+s.budget.waiting));
  if(s.decisions){
    top.append(el('small',s.expires===null?t('审批 · 无限制','Control · No time limit','審批 · 無限制'):
      t('审批有效至 ','Control expires ','審批有效至 ')+clock(s.expires)));
    decisionCards(top,s.decisions,async data=>{
      const result=await fetch('/decision',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify(data)});
      if(!result.ok)throw Error();
    });
  }else top.append(el('small',s.expires===null?t('只读 · 无限制','Read only · No time limit','唯讀 · 無限制'):
    t('只读 · 到期 ','Read only · Expires ','唯讀 · 到期 ')+clock(s.expires)));
  if(s.tested!==null)top.append(el('p',t('测试','Tests','測試')+(s.tested?' ✓':' ×')+'   '+t('审查','Review','審查')+(s.approved===null?' …':s.approved?' ✓':' ×')));
  if(s.status==='idle'&&!s.agents.length){
    top.append(el('p',t('当前无运行中的任务，启动新协作后将自动同步。','No active run right now. New work will sync automatically.','目前無執行中的任務，啟動新協作後將自動同步。')));
    main.replaceChildren(top);
    foot.textContent=t('每 2 秒同步','Syncs every 2s','每 2 秒同步');
    return;
  }
  main.replaceChildren(top,el('h2',t('协作成员','Agents','協作成員')));
  for(const a of s.agents){
    const card=el('article','');
    card.append(el('b',a.id+' · '+a.name),el('strong',labels[a.status]));
    main.append(card);
  }
  main.append(el('h2',t('协作消息','Messages','協作訊息')+' · '+s.total));
  for(const m of [...s.messages].reverse()){
    const card=el('section',''),row=el('div','');
    row.append(el('b',m.from+' → '+m.to),el('time',clock(m.t)));
    card.append(row,el('p',localMessage(m)));
    main.append(card);
  }
  foot.textContent=t('显示最近 60 条 · 每 2 秒同步','Latest 60 · Syncs every 2s','顯示最近 60 則 · 每 2 秒同步');
}
let key=location.hash.slice(1),pair=!!key,last='';
history.replaceState(null,'','/');
try{if(!pair)key=sessionStorage.getItem('session');}catch{}
async function refresh(){
  try{
    const r=await fetch(pair?'/pair':'/snapshot',{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(5000)});
    if([403,410].includes(r.status)||!key){
      main.replaceChildren();foot.textContent='';
      live.textContent=t('请重新扫码','Scan a new code','請重新掃碼');
      return;
    }
    if(!r.ok)throw Error();
    const data=await r.json();
    if(pair){
      key=data.session;pair=false;
      try{sessionStorage.setItem('session',key);}catch{}
      return refresh();
    }
    if(JSON.stringify(data)!==last){render(data);last=JSON.stringify(data);}
    live.textContent=t('同步 ','Live ') +clock(Date.now());
  }catch{
    live.textContent=t('已断开 · 重连中','Offline · Reconnecting','已斷開 · 重新連線中');
    main.replaceChildren();foot.textContent='';last='';
  }
  setTimeout(refresh,2000);
}
refresh();
