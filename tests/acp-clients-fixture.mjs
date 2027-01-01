// Offline JSON-RPC peer modelled on Kimi Code 2.12 / OpenCode 2.7.
import {createInterface} from 'node:readline';
import {writeFileSync,readFileSync} from 'node:fs';
import {basename,join} from 'node:path';

const home=process.env.HIVANTOJI_HOME;
const kimi=basename(process.argv[1]).startsWith('kimi');
const id=kimi?'kimi':'opencode',sessionId='fixture-'+id;
const send=data=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...data})+'\n');
const notify=update=>send({method:'session/update',params:{sessionId,update}});
const chunk=(text,messageId,extra)=>notify({sessionUpdate:'agent_message_chunk',messageId,content:{type:'text',text},...extra});
const option=(id,category,currentValue,values)=>({id,name:id,category,type:'select',currentValue,
  options:values.map(value=>({name:value,value}))});
let model='demo/basic',effort='low',mode=kimi?'yolo':'build',turn=0,active;
function options(){
  const models=option('model','model',model,['demo/basic','demo/pro']);
  if(!kimi)models.options=[{group:'demo',name:'Demo',options:models.options}];
  return [models,option(kimi?'thinking':'effort','thought_level',effort,model==='demo/pro'?['low','high']:['low']),
    option('mode','mode',mode,kimi?['default','yolo']:['build','plan'])];
}
function complete(){
  notify({sessionUpdate:'usage_update',used:135,size:8192});
  send({id:active,result:{stopReason:'end_turn',usage:{totalTokens:135,inputTokens:kimi?124:104,
    cachedReadTokens:20,outputTokens:11}}});
}
for await(const line of createInterface({input:process.stdin})){
  const msg=JSON.parse(line),p=msg.params;
  const ok=result=>send({id:msg.id,result});
  if(msg.method==='initialize'){
    ok({protocolVersion:1,agentInfo:{name:id,version:'fixture'},agentCapabilities:{sessionCapabilities:{close:{},delete:{}}}});
  }else if(msg.method==='session/new'){
    ok({sessionId,configOptions:options()});
  }else if(msg.method==='session/set_config_option'){
    if(p.configId==='model')model=p.value;
    if(p.configId==='mode')mode=p.value;
    if(p.configId===(kimi?'thinking':'effort'))effort=p.value;
    ok({configOptions:options()});
  }else if(msg.method==='session/prompt'){
    active=msg.id;
    const text=p.prompt[0].text;
    if(text==='hang'){chunk('waiting','x');continue;}
    if(text.includes('HIVANTOJI_FINAL')){
      if(kimi){
        const profile=readFileSync(join(process.cwd(),'.kimi-code','agents','hivantoji-member.md'),'utf8');
        if(!profile.includes('tools: []'))throw Error('missing member profile');
        notify({sessionUpdate:'tool_call',toolCallId:'1',title:'Agent',status:'pending'});
        notify({sessionUpdate:'tool_call_update',toolCallId:'1',title:'Launching agent',status:'in_progress',rawInput:{subagent_type:'hivantoji-member'}});
        notify({sessionUpdate:'tool_call_update',toolCallId:'1',status:'completed',
          rawOutput:'agent_id: agent-0\nactual_subagent_type: hivantoji-member\nstatus: completed\nstop_reason: completed\n\n[summary]\nPRIVATE'});
        chunk('HIVANTOJI_FINAL result','end');complete();
      }else{
        const input={agent:'general',description:'check',prompt:'PRIVATE'};
        if(text.endsWith('denied'))input.sessionID='ses_foreign';
        send({id:700,method:'session/request_permission',params:{sessionId,
          toolCall:{toolCallId:'1',title:'subagent',kind:'think',name:'subagent',rawInput:input},
          options:[{kind:'allow_once',optionId:'once',name:'Once'},{kind:'reject_once',optionId:'no',name:'No'}]}});
      }
      continue;
    }
    notify({sessionUpdate:'agent_thought_chunk',content:{type:'text',text:'PRIVATE'}});
    if(!kimi)chunk('PRIVATE','x',{_meta:{'opencode/child-session':{id:'ses_child',parentID:sessionId,depth:1}}});
    if(text==='code'){
      chunk('{"files":{"a.js":','draft');chunk('"const password = 3;"}}','draft');complete();continue;
    }
    const restricted=kimi?process.argv.includes('--agent-file')&&mode==='default':
      JSON.parse(process.env.OPENCODE_CONFIG_CONTENT||'{}').permission?.['*']==='deny';
    notify({sessionUpdate:'plan',entries:[{content:'one',priority:'low',status:'completed'}]});
    chunk([model,effort,restricted,++turn].join(' ')+' ','a');chunk(text,'a');complete();
  }else if(msg.id===700){
    if(msg.result?.outcome?.optionId!=='once'){send({id:active,result:{stopReason:'cancelled'}});continue;}
    notify({sessionUpdate:'tool_call',toolCallId:'1',name:'subagent',title:'subagent',status:'pending'});
    notify({sessionUpdate:'tool_call_update',toolCallId:'1',status:'completed',
      rawOutput:{metadata:{sessionID:'ses_member',status:'completed'}}});
    chunk('HIVANTOJI_FINAL old','old');chunk('HIVANTOJI_FINAL result','new');complete();
  }else if(msg.method==='session/cancel'){
    writeFileSync(join(home,id+'-cancel'),p.sessionId);
    send({id:active,result:{stopReason:'cancelled'}});
  }else if(msg.method==='session/delete'){
    writeFileSync(join(home,id+'-probe'),p.sessionId);ok({});
  }else if(msg.method==='session/close')ok({});
}
