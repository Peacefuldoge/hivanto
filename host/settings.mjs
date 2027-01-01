import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {execFileSync} from 'node:child_process';
import {homedir} from 'node:os';
import {dirname,isAbsolute,join,resolve} from 'node:path';
import {existsSync,mkdirSync,readFileSync,realpathSync,renameSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {claudeHome,kimiHome} from './client-history.mjs';

export const settingsPath=join(process.env.HIVANTOJI_HOME||join(homedir(),'.hivantoji'),'config.json');
export const clients=Object.freeze(['codex','antigravity','deepseek','workbuddy','claude','kimi','opencode']);
const openCodeHome=()=>join(process.env.XDG_CONFIG_HOME||join(homedir(),'.config'),'opencode');
const envKeys=new Set(['SWARM_AGY','SWARM_CODEX','SWARM_DSH_BIN','SWARM_DSH_MODEL','SWARM_WORKBUDDY','WORKBUDDY_HOME','HIVANTOJI_PHONE_CERT','HIVANTOJI_PHONE_KEY','HIVANTOJI_PHONE_HOST','SWARM_LOCAL_URL',
  'SWARM_CLAUDE','CLAUDE_CONFIG_DIR','SWARM_KIMI','KIMI_CODE_HOME','SWARM_OPENCODE','XDG_CONFIG_HOME','XDG_DATA_HOME','SWARM_LOCAL_MODEL',
  'SWARM_LOCAL_EFFORTS','SWARM_BRIDGE_CONFIG','SWARM_PYTHON','SWARM_CARGO','SWARM_TEST_TMPDIR','SWARM_DB']);
const keys=['clients','allowDirs','scope','maxMembers','autoOpen','env','sources'];
const strings=a=>Array.isArray(a)&&a.length>0&&a.every(s=>typeof s==='string'&&s.trim());
const sourceIdRe=/^[A-Za-z0-9._-]{1,64}$/;
const sourceCommonKeys=['id','name','type','enabled','allowNativeMcp','timeoutMs','maxBytes'];
const sourceTypeKeys={
  directory:[...sourceCommonKeys,'path','extensions'],
  cli:[...sourceCommonKeys,'command','args','cwd'],
  mcp:[...sourceCommonKeys,'command','args','cwd','tools']
};
const isPlainObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const isSafeLocalPath=p=>typeof p==='string'&&isAbsolute(p)&&!/^[/\\]{2}/.test(p)&&!/[\x00-\x1f]/.test(p);

export function validateSource(s){
  if(!isPlainObject(s))throw Error('外部源配置必须是对象');
  if(!['directory','cli','mcp'].includes(s.type))throw Error('外部源 type 仅支持 directory、cli 或 mcp');
  const allowedKeys=sourceTypeKeys[s.type];
  if(Object.keys(s).some(k=>!allowedKeys.includes(k)))
    throw Error(`外部源(${s.type})只接受 ${allowedKeys.join(', ')}`);
  if(typeof s.id!=='string'||!sourceIdRe.test(s.id))
    throw Error('外部源 id 需为 1–64 位字母、数字、点、下划线或连字符');
  if(s.name!==undefined&&(typeof s.name!=='string'||!s.name.trim()||s.name.length>80||/[\x00-\x1f]/.test(s.name)))
    throw Error('外部源 name 需为 1–80 位非空字符串');
  if(s.enabled!==undefined&&typeof s.enabled!=='boolean')throw Error('外部源 enabled 需为布尔值');
  if(s.allowNativeMcp!==undefined&&typeof s.allowNativeMcp!=='boolean')throw Error('外部源 allowNativeMcp 需为布尔值');
  if(s.timeoutMs!==undefined&&(!Number.isInteger(s.timeoutMs)||s.timeoutMs<500||s.timeoutMs>15000))
    throw Error('外部源 timeoutMs 必须为 500–15000 的整数');
  if(s.maxBytes!==undefined&&(!Number.isInteger(s.maxBytes)||s.maxBytes<1024||s.maxBytes>524288))
    throw Error('外部源 maxBytes 必须为 1024–524288 的整数');
  if(s.type==='directory'){
    if(!isSafeLocalPath(s.path))throw Error('directory 源 path 需为本机绝对路径');
    if(s.extensions!==undefined&&(!Array.isArray(s.extensions)||!s.extensions.length||s.extensions.length>32||
      s.extensions.some(e=>typeof e!=='string'||!/^\.[A-Za-z0-9_-]{1,16}$/.test(e))))
      throw Error('directory 源 extensions 需为如 [".md",".txt"] 的扩展名列表');
  }else if(s.type==='cli'){
    if(typeof s.command!=='string'||!s.command.trim()||/[\x00-\x1f]/.test(s.command))
      throw Error('cli 源 command 需为非空可执行命令');
    if(!Array.isArray(s.args)||s.args.length>32||s.args.some(a=>typeof a!=='string'||/[\x00-\x1f]/.test(a)))
      throw Error('cli 源 args 需为最多 32 项的字符串参数数组');
    if(s.cwd!==undefined&&!isSafeLocalPath(s.cwd))throw Error('cli 源 cwd 需为本机绝对路径');
  }else if(s.type==='mcp'){
    if(typeof s.command!=='string'||!s.command.trim()||/[\x00-\x1f]/.test(s.command))
      throw Error('mcp 源 command 需为非空可执行命令');
    if(s.args!==undefined&&(!Array.isArray(s.args)||s.args.length>32||s.args.some(a=>typeof a!=='string'||/[\x00-\x1f]/.test(a))))
      throw Error('mcp 源 args 需为最多 32 项的字符串参数数组');
    if(s.cwd!==undefined&&!isSafeLocalPath(s.cwd))throw Error('mcp 源 cwd 需为本机绝对路径');
    if(!Array.isArray(s.tools)||!s.tools.length||s.tools.length>16)
      throw Error('mcp 源 tools 需为 1–16 项只读工具白名单');
    const seenTools=new Set();
    for(const t of s.tools){
      if(!isPlainObject(t)||Object.keys(t).some(k=>!['name','argsTemplate'].includes(k)))
        throw Error('mcp 工具白名单项仅接受 name 与 argsTemplate');
      if(typeof t.name!=='string'||!t.name.trim()||t.name.length>128||/[\x00-\x1f]/.test(t.name))
        throw Error('mcp 工具 name 无效');
      if(seenTools.has(t.name))throw Error('mcp 工具白名单存在重复 name: '+t.name);
      seenTools.add(t.name);
      if(t.argsTemplate!==undefined&&!isPlainObject(t.argsTemplate))
        throw Error('mcp 工具 argsTemplate 需为对象');
    }
  }
  return {allowNativeMcp:false,enabled:true,...s};
}

export function validate(c){
  if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).some(k=>!keys.includes(k)))
    throw Error('配置只接受 '+keys.join(', '));
  if(c.clients!==undefined&&(!strings(c.clients)||c.clients.some(id=>!clients.includes(id))))
    throw Error('clients 仅支持 '+clients.join(', '));
  if(c.allowDirs!==undefined&&(!Array.isArray(c.allowDirs)||!c.allowDirs.every(p=>typeof p==='string'&&isAbsolute(p))))
    throw Error('allowDirs 需为绝对路径列表');
  if(c.scope!==undefined&&!strings(c.scope))throw Error('scope 需为非空列表');
  if(c.maxMembers!==undefined&&(!Number.isInteger(c.maxMembers)||c.maxMembers<1||c.maxMembers>8))
    throw Error('maxMembers 必须为 1–8');
  if(c.autoOpen!==undefined&&typeof c.autoOpen!=='boolean')throw Error('autoOpen 需为布尔值');
  if(c.env!==undefined&&(!c.env||typeof c.env!=='object'||Array.isArray(c.env)||
    Object.entries(c.env).some(([k,v])=>!envKeys.has(k)||typeof v!=='string')))
    throw Error('env 仅接受受支持的 SWARM 配置字符串');
  if(c.sources!==undefined){
    if(!Array.isArray(c.sources)||c.sources.length>64)throw Error('sources 需为最多 64 项的外部源列表');
    const seen=new Set();
    c.sources=c.sources.map(src=>{
      const normalized=validateSource(src);
      if(seen.has(normalized.id))throw Error('sources 存在重复 id: '+normalized.id);
      seen.add(normalized.id);
      return normalized;
    });
  }
  return c;
}

export function loadSettings(){
  const config=existsSync(settingsPath)?validate(JSON.parse(readFileSync(settingsPath,'utf8').replace(/^\uFEFF/,''))):{};
  for(const [k,v] of Object.entries(config.env||{}))process.env[k]??=v;
  return config;
}

function save(file,text){
  mkdirSync(dirname(file),{recursive:true,mode:0o700});
  const temp=file+'.'+randomUUID();
  writeFileSync(temp,text,{flag:'wx',mode:0o600});
  renameSync(temp,file);
}

export function installDotSkill(){
  installSkill('hivantoji-watch-dot');
}

function installSkill(name='hivantoji',base=process.env.CODEX_HOME||join(homedir(),'.codex')){
  const file=join(base,'skills',name,'SKILL.md');
  const template=readFileSync(new URL('../skills/'+name+'/SKILL.md',import.meta.url),'utf8');
  const body=template.replace('{{LOCAL_READER}}',()=>JSON.stringify([realpathSync.native(process.execPath),
    fileURLToPath(new URL('../bin/hivantoji.mjs',import.meta.url)),'watch','dot-read','--feed']));
  if(existsSync(file)){
    const previous=readFileSync(file,'utf8');
    if(previous===body)return;
    if(!previous.includes('<!-- managed by hivantoji init -->'))throw Error('已有同名自定义技能，未覆盖 '+file);
    writeFileSync(file+'.'+randomUUID()+'.bak',previous,{flag:'wx',mode:0o600});
  }
  save(file,body);
}

export async function configure(prev,args,refresh=false,failures){
  const {values:v}=parseArgs({args,options:{
    client:{type:'string',multiple:true},'add-client':{type:'string',multiple:true},'allow-dir':{type:'string',multiple:true},
    scope:{type:'string',multiple:true},'max-members':{type:'string'},
    'dry-run':{type:'boolean'},'no-open':{type:'boolean'},open:{type:'boolean'}
  }});
  if(v.open&&v['no-open'])throw Error('--open 与 --no-open 互斥');
  const {providers}=await import('./providers.mjs');
  const {binding}=await import('./native.mjs');
  const {launch}=await import('./chat.mjs');
  const rt=await providers();
  const additions=v['add-client'];
  if(additions&&Object.keys(v).some(k=>!['add-client','dry-run'].includes(k)))
    throw Error('--add-client 仅追加客户端，不能同时改变原有授权或配置');
  const selected=additions?[...(prev.clients||[]),...additions]:v.client||prev.clients||clients.filter(id=>rt.client(id)?.available||(id==='workbuddy'&&rt.client(id)?.desktop));
  if(!selected.length)throw Error('未检测到客户端。请先运行 hivantoji doctor');
  const config=validate({
    clients:[...new Set(selected)],
    allowDirs:[...new Set((v['allow-dir']||prev.allowDirs||[]).map(p=>realpathSync.native(resolve(p))))],
    scope:v.scope||prev.scope||['.'],
    maxMembers:Number(v['max-members']??prev.maxMembers??4),
    autoOpen:v.open?true:v['no-open']?false:prev.autoOpen??true,env:prev.env||{},
    ...(prev.sources!==undefined?{sources:prev.sources}:{})
  });
  const flags=['--projects',...config.allowDirs.flatMap(p=>['--allow-dir',p]),...config.scope.flatMap(p=>['--scope',p]),
    '--max-members',String(config.maxMembers),...(config.autoOpen?[]:['--no-open'])];
  for(const id of config.clients){
    if(additions&&!additions.includes(id))continue;
    binding([id,...flags]);
    if(!failures&&!v['dry-run']&&!rt.client(id)?.available&&!(id==='workbuddy'&&rt.client(id)?.desktop))throw Error('客户端不可用 · '+id);
  }
  if(v['dry-run'])return console.log(JSON.stringify({file:settingsPath,...config},null,2));
  if(!refresh&&!additions)save(settingsPath,JSON.stringify(config,null,2)+'\n');
  console.log('Hivantoji · '+settingsPath);
  for(const id of config.clients){
    try{
      if(additions&&!additions.includes(id)){
        // Refresh existing managed skills without re-registering unrelated
        // MCP servers or creating skills in another client's profile.
        const base={codex:process.env.CODEX_HOME||join(homedir(),'.codex'),
          workbuddy:process.env.WORKBUDDY_HOME||join(homedir(),'.workbuddy'),
          claude:claudeHome(),kimi:kimiHome(),opencode:openCodeHome()}[id];
        if(base)for(const name of id==='codex'?['hivantoji','hivantoji-watch-dot']:['hivantoji']){
          const file=join(base,'skills',name,'SKILL.md');
          if(existsSync(file)&&readFileSync(file,'utf8').includes('<!-- managed by hivantoji init -->'))installSkill(name,base);
        }
        continue;
      }
      await launch([id,'--register',...flags]);
      if(id==='codex'){
        installSkill();
        const file=join(process.env.CODEX_HOME||join(homedir(),'.codex'),'skills','hivantoji-watch-dot','SKILL.md');
        if(existsSync(file)&&readFileSync(file,'utf8').includes('<!-- managed by hivantoji init -->'))installDotSkill();
      }
      if(id==='workbuddy'){
        installSkill('hivantoji',process.env.WORKBUDDY_HOME||join(homedir(),'.workbuddy'));
      }
      if(id==='claude')installSkill('hivantoji',claudeHome());
      if(id==='kimi'||id==='opencode')installSkill('hivantoji',id==='kimi'?kimiHome():openCodeHome());
      console.log(id+' · 已注册 hivantoji');
    }catch(e){
      if(!failures)throw e;
      failures.push(id);
      console.error(id+' · '+e.message);
    }
  }
  if(!refresh&&additions)save(settingsPath,JSON.stringify(config,null,2)+'\n');
}

export async function doctor(config,version){
  const {providers}=await import('./providers.mjs');
  const {claudeConfig}=await import('./chat.mjs');
  const rt=await providers();
  const git=execFileSync('git',['--version'],{encoding:'utf8',windowsHide:true}).trim();
  console.log('Hivantoji '+version+' · Node '+process.version+' · '+git);
  console.log('配置 '+settingsPath+(existsSync(settingsPath)?'':'（未初始化）'));
  for(const id of clients){
    const client=rt.client(id);
    const status=client?.available?'已检测到':(id==='workbuddy'&&client?.desktop?'已检测到桌面端（缺少 codebuddy CLI）':'未检测到');
    let details='';
    if((id==='claude'||id==='kimi'||id==='opencode')&&(client?.available||config.clients?.includes(id))){
      const home=id==='claude'?claudeHome():id==='kimi'?kimiHome():openCodeHome();
      const files=id==='claude'?[claudeConfig()]:(id==='kimi'?['mcp.json']:['opencode.json','opencode.jsonc']).map(name=>join(home,name));
      const file=files.find(path=>existsSync(path));
      const skill=existsSync(join(home,'skills','hivantoji','SKILL.md'));
      details=' · '+(file?'配置文件 '+file:'缺少配置文件')+' · '+(skill?'已安装唤醒技能':'缺少唤醒技能');
    }
    console.log(id+' · '+status+(config.clients?.includes(id)?' · 配置中':'')+details);
  }
  try{
    execFileSync('gh',['--version'],{stdio:'ignore',windowsHide:true,timeout:4000});
    console.log('GitHub CLI · 已检测到，请用 gh auth status 核对登录');
  }catch{console.log('GitHub CLI · 未检测到，PR 与 CI 需要 gh。本地 Diff 和快进合并仍可用。');}
  const {toolStatus}=await import('./tool-status.mjs');
  const connected=toolStatus();
  for(const s of connected){
    const compatible=s.version===version&&s.tools.includes('swarm_workspace');
    console.log(s.lead+' MCP '+s.version+' · '+s.tools.length+' tools · '+(compatible?'swarm_workspace ✓':'请在任务结束后重新连接 MCP'));
  }
  if(!connected.length)console.log('尚无可核验的 MCP 连接。');
  console.log('若客户端看不到 swarm_workspace，请等任务结束后重新连接 MCP。');
  console.log('本地模型接口已支持。客户端检测不验证登录或额度。');
  try{
    const {model,source}=await rt.probe('local');
    console.log('local · '+source+' · '+rt.scrub(model,90));
  }catch(e){
    console.log('local · '+rt.scrub(e.message,200));
  }
}
