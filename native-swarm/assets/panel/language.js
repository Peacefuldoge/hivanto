// Localize display text only. The host, Bridge and MCP cards keep their original
// events, wire values and replay cursors. No network or storage is required.
(()=>{
  'use strict';
  const labels=window.hivantoLabels;
  const key='hivanto.language';
  const root=document.documentElement;
  const locales={'zh-CN':'简体中文','zh-TW':'繁體中文',en:'English'};
  const attributes=['aria-label','placeholder','title','label'];
  const originals=new WeakMap();
  const excluded='script,style,[translate="no"],.language,#treeList strong,#treeList small,#dependencies p,#team option:not([value=""])';
  const select=document.createElement('select');
  select.id='language';
  for(const [id,name] of Object.entries(locales))select.add(new Option(name,id));
  const control=document.createElement('label');
  control.className='language';
  control.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 6.5q7 3 14 0M5 17.5q7-3 14 0"/></svg>';
  control.append(select);
  const tools=document.querySelector('.mast .tools');
  if(tools)tools.insertBefore(control,tools.querySelector('.appearance'));
  else document.querySelector('header').append(control);

  let language='zh-CN';
  function text(value){
    if(language==='zh-CN'||!value||!/[一-鿿]/.test(value))return value;
    const index=language==='en'?1:0;
    const trimmed=value.trim();
    if(Object.hasOwn(labels,trimmed))return value.replace(trimmed,()=>labels[trimmed][index]);
    // Counters, timestamps and IDs split dynamic labels into catalog entries.
    // Keep unknown words intact instead of translating arbitrary substrings.
    let changed=false;
    const translated=value.replace(/[一-鿿]+/g,word=>{
      if(!Object.hasOwn(labels,word))return word;
      changed=true;
      return labels[word][index];
    });
    if(!changed||language!=='en')return translated;
    return translated.replace(/[，、]/g,', ').replace(/。/g,'. ').replace(/？/g,'?')
      .replace(/（/g,' (').replace(/）/g,')').replace(/[「」]/g,'"')
      .replace(/Round (\d+) times/g,'Round $1').replace(/Round (\d+) revision/g,'Revision $1')
      .replace(/\b1 (messages|agents|worktrees|batches|sessions|providers|files|steps|events|models|entries)\b/g,
        (_,noun)=>'1 '+(noun==='batches'?'batch':noun==='entries'?'entry':noun.slice(0,-1)))
      .replace(/\. $/,'.');
  }
  // Retain each label's source for reversible switches. A live render can
  // replace a node or update one attribute independently of the others.
  function update(node,field,value){
    if(!value)return;
    const saved=originals.get(node);
    const prior=saved?.get(field);
    const source=prior?.output===value?prior.source:value;
    const output=text(source);
    if(value===output)return;
    const fields=saved||new Map();
    fields.set(field,{source,output});
    originals.set(node,fields);
    if(field)node.setAttribute(field,output);
    else node.data=output;
  }
  function localize(node){
    if(node.nodeType===3){
      if(node.parentElement?.matches('textarea'))return;
      update(node,'',node.data);
    }else if(node.nodeType===1){
      for(const attr of attributes)if(node.hasAttribute(attr))update(node,attr,node.getAttribute(attr));
    }
  }
  function scan(node){
    const el=node.nodeType===1?node:node.parentElement;
    if(!el||el.closest(excluded))return;
    localize(node);
    if(node.nodeType!==1)return;
    const walk=document.createTreeWalker(node,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
      acceptNode:n=>n.nodeType===1&&n.matches(excluded)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT
    });
    while(walk.nextNode())localize(walk.currentNode);
  }
  const observer=new MutationObserver(records=>{
    for(const r of records){
      if(r.type==='childList'){
        for(const n of r.addedNodes)if(n.isConnected)scan(n);
      }else if(r.type==='attributes'){
        if(!r.target.closest(excluded))localize(r.target);
      }else scan(r.target);
    }
  });
  const frame=document.querySelector('iframe');
  function sync(){frame?.contentWindow?.hivantoLanguage?.apply(language);}
  if(frame){
    // The standalone workbench stacks its two panes on small screens.
    const narrow=matchMedia('(max-width:780px)');
    function placeControl(){
      const panelControl=frame.contentDocument?.querySelector('.language');
      control.hidden=!!panelControl&&!narrow.matches;
      if(panelControl)panelControl.hidden=narrow.matches;
    }
    frame.addEventListener('load',placeControl);
    narrow.addEventListener('change',placeControl);
    placeControl();
  }
  function apply(id){
    language=Object.hasOwn(locales,id)?id:'zh-CN';
    observer.disconnect();
    root.lang=select.value=language;
    control.title=text('切换语言')+' · '+locales[language];
    select.setAttribute('aria-label',text('切换语言'));
    scan(root);
    if(language!=='zh-CN')observer.observe(root,{subtree:true,childList:true,characterData:true,attributeFilter:attributes});
    sync();
    window.dispatchEvent(new Event('hivanto-language'));
  }
  window.hivantoLanguage={apply,text};
  frame?.addEventListener('load',sync);
  select.onchange=()=>{
    const id=select.value;
    if(root.hasAttribute('data-federated')&&window!==parent&&parent.hivantoLanguage)parent.hivantoLanguage.apply(id);
    else apply(id);
    try{localStorage.setItem(key,id);}catch{/* In-memory preference in restricted hosts. */}
  };
  window.addEventListener('storage',e=>{if(e.key===key)apply(e.newValue);});
  let initial;
  try{initial=localStorage.getItem(key);}catch{/* Start in Simplified Chinese. */}
  apply(initial);
})();
