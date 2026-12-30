// Shared by both offline webviews. A previous run is a chronological link,
// never evidence that its context was used. Only inheritedFrom proves that.
function inheritanceHistory(rows,selected,choose){
  const box=document.getElementById('inheritance');
  box.hidden=!selected;
  if(!selected)return;
  const scoped=rows.filter(r=>r.sessionId===selected.sessionId).sort((a,b)=>a.start-b.start);
  const short=id=>id.slice(0,8);
  const label=r=>r.recovered?'历史已恢复':!r.sessionId?'未绑定 · 未继承':r.inheritedFrom?'已继承':
    !r.previousRunId?'首批':r.inheritanceRequested?'未继承 · 无可用摘要':'未继承 · 独立批次';
  const total=selected.sessionStats?.batches;
  const summary=label(selected)+(selected.inheritedFrom?' · '+short(selected.inheritedFrom):'');
  const signature=JSON.stringify([selected.id,total,scoped.map(r=>[r.id,r.previousRunId,r.inheritedFrom,label(r)])]);
  if(signature===box.dataset.version)return;
  box.dataset.version=signature;
  const head=box.querySelector('summary');
  head.querySelector('span').textContent=summary;
  const list=box.querySelector('ol');
  const active=document.activeElement?.dataset.batch;
  const items=scoped.map(r=>{
    const item=document.createElement('li'),button=document.createElement('button');
    const time=document.createElement('time'),relation=document.createElement('span'),badge=document.createElement('b');
    const source=r.inheritedFrom||r.previousRunId;
    time.textContent=new Date(r.start).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
    relation.textContent=(source?short(source)+' → ':'')+short(r.id);
    badge.textContent=label(r);
    button.type='button';
    button.dataset.batch=r.id;
    button.dataset.inherited=!!r.inheritedFrom;
    button.setAttribute('aria-current',String(r.id===selected.id));
    button.title='查看批次 '+short(r.id)+' · '+time.textContent;
    button.append(time,relation,badge);
    button.onclick=()=>choose(r.id);
    item.append(button);
    return item;
  });
  list.replaceChildren(...items);
  const note=box.querySelector('small');
  note.hidden=!(scoped.length<total);
  note.textContent=note.hidden?'':'显示 '+scoped.length+' / '+total+' 个批次';
  if(active)items.find(item=>item.firstChild.dataset.batch===active)?.firstChild.focus({preventScroll:true});
}
