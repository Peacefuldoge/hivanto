function decisionCards(container,g,submit){
  const node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
  const en=!/^zh/i.test(document.documentElement.lang||navigator.language);
  const label=(zh,english)=>en?english:zh;
  function button(box,text,request,action){
    const b=node('button',text);
    b.type='button';
    b.dataset.action=action;
    b.onclick=async()=>{
      const note=['pause','resume'].includes(action)?'':prompt(label('批注（打回必填）','Comment (required for revision)'),'');
      if(note===null||action==='return'&&!note.trim())return;
      if(note.length>400)return alert(label('最多 400 字','400 characters maximum'));
      if(!confirm(label('确认操作 · ','Confirm · ')+text))return;
      b.disabled=true;
      try{
        await submit({epoch:g.epoch,request,action,note});
        b.textContent=label('已投递','Sent');
      }catch{b.disabled=false;alert(label('请求失效或提交失败，请刷新','Expired or failed. Refresh and retry.'));}
    };
    box.append(b);
  }
  for(const q of g.pending){
    const card=node('section','');
    card.append(node('b',(q.member==='lead'?label('主控','Lead'):q.member)+' · '+label('等待决策','Decision required')),node('p',q.question));
    if(q.options)q.options.forEach((v,i)=>button(card,(i?'B':'A')+' · '+v,q.id,i?'B':'A'));
    else if(q.hold)button(card,label('继续派发','Resume dispatch'),q.id,'resume');
    else{
      button(card,label('批准继续','Continue'),q.id,'continue');
      button(card,label('打回修改','Request revision'),q.id,'return');
    }
    container.append(card);
  }
  if(g.pause&&!g.held)button(container,label('暂停新派发','Pause dispatch'),g.pause,'pause');
}
function usageLine(g){
  const names={tokens:'Token',seconds:'秒',messages:'消息',calls:'调用',reworks:'返工',repeat:'重复退回',files:'文件'};
  const metric=k=>/^zh/i.test(document.documentElement.lang||navigator.language)?names[k]:k;
  return (g.reason?'⏸ '+metric(g.reason)+' · ':'')+['tokens',...Object.keys(g.limits).filter(k=>k!=='tokens')].map(k=>
    metric(k)+' '+(g.used[k]===null?'?':Math.floor(g.used[k]))+(k==='tokens'&&g.partial?'*':'')+(g.limits[k]?'/'+g.limits[k]:'')).join(' · ');
}
