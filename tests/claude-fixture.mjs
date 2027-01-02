// Offline stream-json peer modelled on Claude Code 2.1.
import {createInterface} from 'node:readline';
import {appendFileSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';

const home=process.env.HIVANTOJI_HOME,argv=process.argv.slice(2);
if(argv[0]==='mcp'){
  const file=join(process.env.CLAUDE_CONFIG_DIR,'.claude.json');
  const data=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):{};
  data.mcpServers??={};
  appendFileSync(join(home,'claude-mcp.log'),argv[1]+'\n');
  if(argv.slice(2,5).join(' ')!=='--scope user hivantoji')process.exit(3);
  if(argv[1]==='remove')delete data.mcpServers.hivantoji;
  else{
    if(data.mcpServers.hivantoji)process.exit(1);
    const cut=argv.indexOf('--'),env=Object.fromEntries(argv.slice(5,cut).filter(a=>a!=='-e').map(a=>a.split('=')));
    const [command,...args]=argv.slice(cut+1);
    if(args.includes('--max-members')&&args[args.indexOf('--max-members')+1]==='7')process.exit(1);
    data.mcpServers.hivantoji={type:'stdio',command,args,env};
  }
  mkdirSync(process.env.CLAUDE_CONFIG_DIR,{recursive:true});
  writeFileSync(file,JSON.stringify(data));
  process.exit();
}
const flag=name=>argv[argv.indexOf(name)+1];
const session_id='11111111-1111-4111-8111-111111111111';
const send=data=>process.stdout.write(JSON.stringify({session_id,...data})+'\n');
const usage={input_tokens:94,cache_creation_input_tokens:10,cache_read_input_tokens:20,output_tokens:11};
let turn=0,serial=0,pending;
const assistant=(content,extra)=>send({type:'assistant',message:{id:'msg_'+serial,role:'assistant',content,usage},parent_tool_use_id:null,...extra});
const delta=text=>send({type:'stream_event',parent_tool_use_id:null,event:{type:'content_block_delta',delta:{type:'text_delta',text}}});
function say(...parts){
  serial++;
  send({type:'stream_event',parent_tool_use_id:null,event:{type:'message_start',message:{id:'msg_'+serial}}});
  send({type:'stream_event',parent_tool_use_id:null,event:{type:'content_block_delta',delta:{type:'thinking_delta',thinking:'PRIVATE'}}});
  for(const part of parts)delta(part);
  assistant([{type:'thinking',thinking:'PRIVATE'},{type:'text',text:parts.join('')}]);
}
const result=extra=>send({type:'result',subtype:'success',is_error:false,stop_reason:'end_turn',usage,
  modelUsage:{demo:{contextWindow:8192}},...extra});
function use(name,input){
  const id='toolu_'+ ++serial;
  assistant([{type:'tool_use',id,name,input}]);
  return id;
}
function ask(name,input){
  const id=use(name,input);
  pending={id,name};
  send({type:'control_request',request_id:'req',request:{subtype:'can_use_tool',tool_name:name,input,tool_use_id:id}});
}
function delegate(input,status='completed'){
  const id=use('Agent',input),task={task_id:'a1b2c3',tool_use_id:id,task_type:'local_agent'};
  send({type:'system',subtype:'task_started',...task});
  if(status!=='quiet')send({type:'assistant',message:{id:'member',content:[{type:'text',text:'PRIVATE'}],usage},parent_tool_use_id:id,agent_id:'a1b2c3'});
  const dir=join(process.env.CLAUDE_CONFIG_DIR,'projects',process.cwd().replace(/[^a-zA-Z0-9]/g,'-'),session_id,'subagents');
  mkdirSync(dir,{recursive:true});
  writeFileSync(join(dir,'agent-a1b2c3.meta.json'),'{}');
  return ()=>send({type:'system',subtype:'task_notification',...task,status:status==='quiet'?'completed':status,usage:{total_tokens:status==='quiet'?136:1}});
}
for await(const line of createInterface({input:process.stdin})){
  const msg=JSON.parse(line);
  if(msg.type==='control_request'){
    if(msg.request.subtype!=='initialize')continue;
    send({type:'control_response',response:{subtype:'success',request_id:msg.request_id,response:{
      account:{email:'PRIVATE'},models:[{value:'default',supportedEffortLevels:['low']},{value:'demo/pro',supportedEffortLevels:['low','high']}]}}});
  }else if(msg.type==='control_response'){
    const {behavior,updatedInput}=msg.response.response,{id,name}=pending;
    send({type:'user',parent_tool_use_id:null,message:{content:[{type:'tool_result',tool_use_id:id,is_error:behavior!=='allow',content:'PRIVATE'}]}});
    say(name+' '+behavior+(name==='Read'?' '+(updatedInput&&typeof updatedInput==='object'?'object':'missing'):''));result();
  }else if(msg.type==='user'){
    const text=msg.message.content[0].text;
    send({type:'system',subtype:'init',model:'demo'});
    turn++;
    if(text==='hang'){serial++;delta('waiting');continue;}
    if(text==='die')process.exit(1);
    if(text==='empty'){result();continue;}
    if(text==='quota-loop'){
      send({type:'system',subtype:'api_retry',attempt:1,error_status:429,error:'rate_limit_error'});
      send({type:'system',subtype:'api_retry',attempt:2,error_status:429,error:'rate_limit_error'});
      continue;
    }
    if(text==='forbidden'||text==='login'){
      const status=text==='login'?401:403;
      serial++;
      assistant([{type:'text',text:'API Error: '+status}],{error:status===401?'authentication_failed':'unknown'});
      result({is_error:true,api_error_status:status,result:'API Error: '+status+' api_key=SECRET'});
    }else if(text==='refuse'){say('partial');result({stop_reason:'refusal'});}
    else if(text==='code'){say('{"files":{"a.js":','"const password = 3;"}}');result();}
    else if(text==='edit')ask('Edit',{file_path:join(process.cwd(),'a.js'),old_string:'PRIVATE',new_string:'PRIVATE'});
    else if(text==='noinput')ask('Read',undefined);
    else if(text==='long')ask('Bash',{command:'echo '+'x'.repeat(3000)});
    else if(text.includes('HIVANTOJI_FINAL')){
      const goal=text.split('\n')[1];
      if(goal==='task-error'){
        const id=use('Task',{subagent_type:'hivantoji-member',prompt:'PRIVATE'});
        send({type:'user',parent_tool_use_id:null,message:{content:[{type:'tool_result',tool_use_id:id,is_error:true,content:'boom'}]}});
        say('HIVANTOJI_FINAL result');result();
        continue;
      }
      const finish=delegate({subagent_type:goal==='foreign'?'general-purpose':'hivantoji-member',prompt:'PRIVATE'},goal==='failed'?'failed':goal==='quiet'?'quiet':'completed');
      if(goal==='background'){
        // The coordinator can yield first, then wakes up on the member's result.
        say('HIVANTOJI_FINAL early');result();finish();
      }else finish();
      say('HIVANTOJI_FINAL result');result();
    }else{
      const limited=flag('--tools')===''&&flag('--setting-sources')==='user'&&argv.includes('--no-session-persistence')&&
        argv.includes('--strict-mcp-config')&&!process.env.CLAUDECODE;
      say([flag('--model'),flag('--effort'),limited,turn].join(' ')+' ',text);result();
    }
  }
}
