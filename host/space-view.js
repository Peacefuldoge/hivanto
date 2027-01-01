'use strict';
// Only the local control surface can change the binding. Embedded cards remain read-only.
let spaceGeneration=0;
async function loadSpace(previewFile,field,project,chat){
  const generation=++spaceGeneration;
  const scope=workspace.scopePath('space');
  const current=()=>generation===spaceGeneration&&scope===workspace.scopePath('space')&&$('spaceDrawer').open;
  const text=s=>window.hivantojiLanguage.text(s);
  const message=$('spaceMessage'),list=$('spaceFiles'),preview=$('spacePreview');
  const policy=$('spacePolicy'),target=$('spaceTarget'),name=$('spaceName');
  const scoped=path=>project?path+(path.includes('?')?'&':'?')+'projectId='+encodeURIComponent(project):workspace.scopePath(path);
  const call=data=>{
    if(!current())throw Error(text('请重新打开空间'));
    return api(scoped('space'),data);
  };
  const area=$('fileArea'),search=$('fileSearch'),tools=$('fileTools'),image=$('fileImage');
  search.value=area.value='';
  let selection=0;
  function reset(){
    selection++;
    tools.hidden=preview.hidden=image.hidden=$('renameRow').hidden=true;
    image.removeAttribute('src');
    preview.textContent='';
    for(const row of list.children)row.classList.remove('selected');
  }
  reset();
  list.replaceChildren();
  function filter(){
    reset();
    const query=search.value.trim().toLowerCase();
    let count=0;
    for(const row of list.children){
      const path=row.dataset.path;
      row.hidden=!!((area.value&&!path.startsWith(area.value+'/'))||!path.toLowerCase().includes(query));
      if(!row.hidden)count++;
    }
    $('fileCount').textContent=count+' / '+list.children.length;
  }
  area.onchange=search.oninput=filter;
  const format=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KiB':(n/1048576).toFixed(1)+' MiB';
  function action(id,fn){
    $(id).onclick=async()=>{
      try{await fn();}catch(e){if(current())message.textContent=e.message;}
    };
  }
  async function select(data,li,file,bytes){
    reset();
    const ticket=selection;
    li.classList.add('selected');
    const name=file.split('/').pop(),input=file.startsWith('inputs/');
    const sep=data.storageRoot.includes('\\')?'\\':'/';
    const path=data.storageRoot+sep+file.replaceAll('/',sep);
    const download=async()=>(await call({action:'download',file})).base64;
    tools.hidden=false;
    $('selectedFile').textContent=file+' · '+format(bytes);
    $('fileAccess').hidden=!input;
    action('fileAccess',()=>editAccess({file,name}));
    $('editFile').hidden=$('removeFile').hidden=!input;
    $('insertFile').hidden=!field;
    action('insertFile',()=>{
      const ref=(field.value?'\n':'')+JSON.stringify(path.replaceAll('\\','/'))+'\n';
      if(field.value.length+ref.length>field.maxLength)throw Error('输入内容超出长度限制');
      field.value+=ref;
      field.dispatchEvent(new Event('input',{bubbles:true}));
      $('spaceDrawer').close();
      field.focus();
    });
    action('copyPath',async()=>{await navigator.clipboard.writeText(path);message.textContent=text('已复制');});
    action('downloadFile',async()=>{
      const bytes=Uint8Array.from(atob(await download()),c=>c.charCodeAt(0));
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
      a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    });
    action('editFile',()=>{
      $('renameRow').hidden=false;
      $('fileName').value=name;$('fileName').focus();$('fileName').select();
    });
    action('cancelFileName',()=>{$('renameRow').hidden=true;});
    action('saveFileName',async()=>{
      const result=await call({action:'rename-input',file,name:$('fileName').value.trim()});
      if(!current())return;
      search.value='';await render();
      if(current())[...list.children].find(row=>row.dataset.path===result.file)?.querySelector('button').click();
    });
    action('removeFile',async()=>{
      if(!confirm(text('仅移除空间内的资料副本？')+' '+name))return;
      await call({action:'remove-input',file});await render();
    });
    tools.scrollIntoView({block:'nearest'});
    const ext=name.split('.').pop().toLowerCase();
    try{
      if(['png','jpg','jpeg','webp','gif'].includes(ext)){
        const base64=await download();
        if(!current()||ticket!==selection)return;
        image.src='data:image/'+(ext==='jpg'?'jpeg':ext)+';base64,'+base64;
        image.hidden=false;
        return;
      }
      const binary=/^(pdf|docx?|xlsx?|pptx?|zip|rar|7z|exe|bin|mp[34]|mov|wav|woff2?)$/.test(ext);
      const body=binary||bytes>262144?'':(await call({action:'preview',file})).text;
      if(!current()||ticket!==selection)return;
      preview.textContent=binary||bytes>262144||body.includes('\0')?text('请下载后使用本机应用查看'):body;
      preview.hidden=false;
    }catch(e){if(current()&&ticket===selection)message.textContent=e.message;}
  }
  const permission=$('filePermission'),privateList=$('privateFiles');
  $('fileSkills').hidden=!chat;
  $('fileSkills').onclick=()=>workspace.manageSkills(chat);
  $('managedSection').hidden=true;
  $('managedFiles').replaceChildren();
  const manager=!field,chooser=$('fileChat');
  $('chatFileScope').hidden=!chat&&!manager;
  chooser.hidden=true;
  chooser.disabled=false;
  chooser.replaceChildren(new Option(text('选择对话'),''));
  $('chatFileTarget').textContent='';
  permission.options[0].textContent=text(manager?'仅指定对话':'仅当前对话');
  let loaded=false;
  async function chooseChat(){
    if(!manager)return;
    const restricted=permission.value==='chat';
    chooser.hidden=!restricted;
    chat=restricted&&chooser.value?{projectId:chooser.dataset.project,chatId:chooser.value}:null;
    $('fileSkills').hidden=!chat;
    if(chat)chat.title=chooser.selectedOptions[0].text;
    privateList.replaceChildren();
    if(chat)await showPrivate();
  }
  chooser.onchange=()=>chooseChat().catch(e=>message.textContent=e.message);
  permission.onchange=chooser.onchange;
  permission.value=chat?'chat':'space';
  privateList.replaceChildren();
  const personal=(action,extra)=>api('hub/chat-files',{projectId:chat.projectId,chatId:chat.chatId,action,...extra});
  async function showPrivate(){
    if(!chat)return;
    const target=chat;
    const {files}=await personal('list');
    if(!current()||chat!==target)return;
    privateList.replaceChildren();
    for(const {id,name,chars,owned} of files){
      const row=document.createElement('li');
      const label=document.createElement('strong');
      label.textContent=name+' · '+chars;
      row.append(label);
      function button(title,fn){
        const b=document.createElement('button');
        b.textContent=text(title);
        b.type='button';
        b.onclick=async()=>{
          try{await fn();}catch(e){message.textContent=e.message;}
        };
        row.append(b);
      }
      if(chat.update)button('标记给模型',()=>{
        chat.update(id,name);
        $('spaceDrawer').close();
        field.focus();
      });
      if(owned)button('权限',()=>editAccess({id,name}));
      button('下载',async()=>{
        const {base64}=await personal('download',{id});
        const link=document.createElement('a');
        link.href=URL.createObjectURL(new Blob([Uint8Array.from(atob(base64),c=>c.charCodeAt(0))]));
        link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
      });
      button('预览',async()=>{
        const value=await personal('read',{id});
        if(!current()||chat!==target)return;
        const old=row.querySelector('pre');
        if(old){old.remove();row.querySelector('img')?.remove();return;}
        if(value.image){
          const img=document.createElement('img');
          img.src='data:'+value.mime+';base64,'+value.image;
          row.append(img);
        }
        const pre=document.createElement('pre');
        pre.textContent=value.body||'未识别到文字';
        row.append(pre);
      });
      privateList.append(row);
    }
  }
  let owner;
  const access=(action,extra)=>api('hub/file-access',{projectId:owner,action,...extra});
  async function owned(){
    if(!manager)return;
    const {files}=await access('owned');
    if(!current())return;
    const box=$('managedFiles');
    box.replaceChildren();
    box.hidden=!files.length;
    for(const item of files){
      const button=document.createElement('button');
      button.textContent=item.name+' · 授权 '+item.count;
      button.onclick=()=>editAccess(item).catch(e=>message.textContent=e.message);
      box.append(button);
    }
  }
  async function editAccess({id,name,file}){
    const modal=$('accessDialog'),projects=$('grantProject'),chats=$('grantChat'),rows=$('grantList'),status=$('grantStatus');
    const targets=(await access('targets')).projects;
    const previous=id?(await access('grants',{id})).grants:[];
    if(!current())return;
    const selected=previous.map(g=>({project:targets.find(p=>p.key===g.project)?.id||g.project,chat:g.chat}));
    const titles=new Map();
    const key=g=>JSON.stringify([g.project,g.chat]);
    function draw(){
      rows.replaceChildren();
      if(!selected.length)rows.textContent='未授权任何对话，文件仍保留在所属项目的管理列表。';
      for(const g of selected){
        const row=document.createElement('div'),label=document.createElement('span'),remove=document.createElement('button');
        const p=targets.find(p=>p.id===g.project);
        label.textContent=(p?.name||'已失效的项目')+' / '+(g.chat?titles.get(key(g))||g.chat:'全部对话（包括今后新建）');
        remove.textContent='移除';
        remove.onclick=()=>{selected.splice(selected.indexOf(g),1);draw();};
        row.append(label,remove);rows.append(row);
      }
    }
    let seq=0;
    async function load(){
      const ticket=++seq,project=projects.value;
      chats.replaceChildren(new Option('选择对话',''),new Option('全部对话（包括今后新建）','*'));
      let offset=0;
      do{
        const page=await api('hub/project-chats?projectId='+encodeURIComponent(project)+'&limit=100&offset='+offset);
        if(!modal.open||ticket!==seq)return;
        for(const c of page.chats){
          const title=c.title+' · '+c.chatId.slice(-8);
          titles.set(key({project,chat:c.chatId}),title);
          chats.add(new Option(title,c.chatId));
        }
        draw();
        if(!page.hasMore||!page.chats.length)break;
        offset+=page.chats.length;
      }while(current());
    }
    $('grantName').textContent=name;
    status.textContent='';
    $('grantWarning').hidden=!file;
    projects.replaceChildren(...targets.map(p=>new Option(p.name+' · '+p.id.slice(0,8),p.id)));
    if(targets.some(p=>p.id===owner))projects.value=owner;
    projects.onchange=()=>load().catch(e=>status.textContent=e.message);
    $('grantAdd').onclick=()=>{
      if(!chats.value){status.textContent='请选择全部对话或指定对话';return;}
      const g={project:projects.value,chat:chats.value==='*'?'':chats.value};
      if(selected.some(s=>s.project===g.project&&(!s.chat||s.chat===g.chat))){
        status.textContent='该范围已包含在授权中';return;
      }
      if(!g.chat)for(let i=selected.length-1;i>=0;i--)if(selected[i].project===g.project)selected.splice(i,1);
      selected.push(g);chats.value='';status.textContent='';draw();
    };
    $('grantDelete').hidden=!id;
    $('grantDelete').onclick=async()=>{
      if(!confirm('删除此受管副本并撤销全部授权？'))return;
      try{await access('delete',{id});modal.close();await render();}catch(e){status.textContent=e.message;}
    };
    $('grantSave').onclick=async()=>{
      if(chats.value&&!selected.some(g=>g.project===projects.value&&(!g.chat||g.chat===chats.value))){
        status.textContent='请先添加所选范围或清空对话选择';return;
      }
      $('grantSave').disabled=true;
      try{
        await access(file?'convert':'save',{file,id,grants:selected});
        modal.close();await render();message.textContent='已保存读取权限';
      }catch(e){status.textContent=e.message;}
      finally{$('grantSave').disabled=false;}
    };
    $('grantClear').onclick=()=>{selected.length=0;chats.value='';draw();};
    modal.showModal();draw();projects.onchange();
  }
  async function render(){
    if(!current())return;
    const data=await call();
    if(!current())return;
    owner=data.id;
    $('managedSection').hidden=!manager;
    try{await owned();}catch(e){message.textContent=e.message;}
    if(!current())return;
    if(manager&&!loaded){
      chooser.dataset.project=data.id;
      $('chatFileTarget').textContent=data.name;
      loaded=true;
      // Populate only on demand, so project file access does not require chat discovery.
      permission.onchange=async()=>{
        await chooseChat();
        if(chooser.hidden||chooser.options.length>1)return;
        try{
          let offset=0;
          do{
            const page=await api('hub/project-chats?projectId='+encodeURIComponent(data.id)+'&limit=100&offset='+offset);
            if(!current())return;
            for(const c of page.chats)chooser.add(new Option(c.title+' · '+c.chatId.slice(-8),c.chatId));
            if(!page.hasMore||!page.chats.length)break;
            offset+=page.chats.length;
          }while(current());
          if(chooser.options.length===1)message.textContent=text('请先创建对话');
        }catch(e){message.textContent=e.message;}
      };
    }
    if(chat){
      if(!manager)$('chatFileTarget').textContent=data.name+' / '+chat.title;
      await showPrivate();
      if(!current())return;
    }
    name.value=data.name;
    name.disabled=$('spaceRename').disabled=!data.capabilities.rename;
    $('bindingOptions').hidden=!data.capabilities.bind;
    $('copyOutputs').hidden=!data.projects.length;
    if(!project)workspace.setProjectName(data.name);
    $('executionPath').textContent=data.executionRoot;
    $('storagePath').textContent=data.storageRoot;
    policy.replaceChildren(new Option(text('跟随客户端'),'auto'),new Option(text('固定自由空间'),'free'));
    target.replaceChildren(new Option(text('选择已授权项目'),''));
    for(const p of data.projects){
      const title=p.name+' · '+p.id.slice(0,8);
      policy.add(new Option(title,p.id));
      target.add(new Option(title,p.id));
    }
    policy.value=data.policy==='pinned'?data.target:data.policy;
    target.value=data.target||(data.kind==='free'?'':data.id);
    list.replaceChildren();
    if(!data.files.length)list.textContent=text('暂无文件');
    preview.hidden=true;
    preview.textContent='';
    for(const {file,bytes} of data.files){
      const li=document.createElement('li'),btn=document.createElement('button');
      if(data.projects.length&&file.startsWith('outputs/')){
        const box=document.createElement('input');
        box.type='checkbox';box.value=file;box.setAttribute('aria-label',file);li.append(box);
      }
      const segments=file.split('/');
      const caption=document.createElement('small');
      btn.textContent=segments.pop();
      caption.textContent=segments.map(p=>/^[\da-f-]{36}$/.test(p)?p.slice(0,8):p).join(' / ');
      btn.append(caption);
      btn.title=file;
      li.dataset.path=file;
      btn.onclick=()=>select(data,li,file,bytes);
      const size=document.createElement('small');
      size.textContent=format(bytes);
      li.append(btn,size);
      if(file.startsWith('members/')){
        const publish=document.createElement('button');
        publish.className='publish';publish.textContent=text('发布');
        publish.onclick=async()=>{
          if(!confirm(text('将此候选文件发布为成果？')))return;
          try{await call({action:'publish',file});await render();message.textContent=text('已保存');}
          catch(e){message.textContent=e.message;}
        };
        li.append(publish);
      }
      list.append(li);
    }
    filter();
    $('spaceRuns').replaceChildren(...data.history.map(r=>{
      const li=document.createElement('li');
      li.textContent=[new Date(r.started).toLocaleString(),r.origin,r.mode,r.run.slice(0,8)].join(' · ');
      return li;
    }));
  }
  function handle(id,request){
    const button=$(id);
    button.onclick=async()=>{
      button.disabled=true;
      try{
        const data=request?.();
        if(data===false)return;
        const result=data?await call(data):null;
        await render();
        message.textContent=result?text('已保存')+(result.count?' · '+result.count:''):'';
      }catch(e){message.textContent=e.message;}
      finally{button.disabled=false;}
    };
  }
  const upload=$('spaceUpload');
  const drop=$('fileDrop');
  let busy=false;
  async function add(files){
    if(!files.length||busy||!current())return;
    const restricted=permission.value==='chat';
    if(restricted&&!chat){message.textContent=text('请选择对话');return;}
    busy=true;
    chooser.disabled=permission.disabled=true;
    $('spaceInput').disabled=drop.disabled=true;
    const failures=[];
    let done=0;
    try{
      for(const file of files){
        if(!current())return;
        message.textContent=(done+failures.length+1)+' / '+files.length+' · '+file.name;
        try{
          if(restricted){
            if(file.size>100*1024*1024)throw Error(text('文件超过 100 MiB'));
            const query=new URLSearchParams({projectId:chat.projectId,chat:chat.chatId,name:file.name});
            const res=await fetch('space-input?'+query,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
            if(!res.ok)throw Error((await res.json()).error||text('上传失败'));
            done++;continue;
          }
          if(file.size>100*1024*1024)throw Error(text('文件超过 100 MiB'));
          const res=await fetch(scoped('space-input?name='+encodeURIComponent(file.name)),{
            method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
          if(!res.ok)throw Error((await res.json()).error||text('上传失败'));
          done++;
        }catch(e){failures.push(file.name+' · '+e.message);}
      }
      if(!current())return;
      search.value=area.value='';
      await render();
      if(current())message.textContent=[text('已保存')+' '+done+' / '+files.length,...failures].join('\n');
    }catch(e){if(current())message.textContent=e.message;}
    finally{busy=false;if(current())chooser.disabled=permission.disabled=$('spaceInput').disabled=drop.disabled=false;}
  }
  permission.disabled=$('spaceInput').disabled=drop.disabled=false;
  drop.onclick=$('spaceInput').onclick=()=>upload.click();
  upload.onchange=()=>{const files=[...upload.files];upload.value='';void add(files);};
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('drag');};
  drop.ondragleave=()=>drop.classList.remove('drag');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('drag');void add([...e.dataTransfer.files]);};
  handle('spaceReload');
  handle('spaceRename',()=>({action:'rename',name:name.value}));
  handle('spaceBind',()=>['auto','free'].includes(policy.value)?{action:policy.value}:{action:'bind',target:policy.value});
  handle('spaceImport',()=>confirm(text('确认导入所选成果？'))&&{
    action:'import',target:target.value,files:[...list.querySelectorAll('input:checked')].map(e=>e.value)
  });
  message.textContent='';
  await render();
  if(previewFile&&current()){
    const target=[...list.querySelectorAll('button[title]')].find(b=>b.title===previewFile);
    if(target)target.click();
    else message.textContent=text('找不到指定文件');
  }
}
