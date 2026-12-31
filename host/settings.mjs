import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {execFileSync} from 'node:child_process';
import {homedir} from 'node:os';
import {dirname,isAbsolute,join,resolve} from 'node:path';
import {existsSync,mkdirSync,readFileSync,realpathSync,renameSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';

export const settingsPath=join(process.env.HIVANTOJI_HOME||join(homedir(),'.hivantoji'),'config.json');
const clients=['codex','antigravity','deepseek','workbuddy'];
const envKeys=new Set(['SWARM_AGY','SWARM_CODEX','SWARM_DSH_BIN','SWARM_DSH_MODEL','SWARM_WORKBUDDY','WORKBUDDY_HOME','HIVANTOJI_PHONE_CERT','HIVANTOJI_PHONE_KEY','HIVANTOJI_PHONE_HOST','SWARM_LOCAL_URL',
  'SWARM_LOCAL_EFFORTS','SWARM_BRIDGE_CONFIG','SWARM_PYTHON','SWARM_CARGO','SWARM_TEST_TMPDIR','SWARM_DB']);
const keys=['clients','allowDirs','scope','maxMembers','autoOpen','env'];
const strings=a=>Array.isArray(a)&&a.length>0&&a.every(s=>typeof s==='string'&&s.trim());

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
    client:{type:'string',multiple:true},'allow-dir':{type:'string',multiple:true},
    scope:{type:'string',multiple:true},'max-members':{type:'string'},
    'dry-run':{type:'boolean'},'no-open':{type:'boolean'},open:{type:'boolean'}
  }});
  if(v.open&&v['no-open'])throw Error('--open 与 --no-open 互斥');
  const {providers}=await import('./providers.mjs');
  const {binding}=await import('./native.mjs');
  const {launch}=await import('./chat.mjs');
  const rt=await providers();
  const selected=v.client||prev.clients||clients.filter(id=>rt.client(id)?.available||(id==='workbuddy'&&rt.client(id)?.desktop));
  if(!selected.length)throw Error('未检测到客户端。请先运行 hivantoji doctor');
  const config=validate({
    clients:[...new Set(selected)],
    allowDirs:[...new Set((v['allow-dir']||prev.allowDirs||[]).map(p=>realpathSync.native(resolve(p))))],
    scope:v.scope||prev.scope||['.'],
    maxMembers:Number(v['max-members']??prev.maxMembers??4),
    autoOpen:v.open?true:v['no-open']?false:prev.autoOpen??true,env:prev.env||{}
  });
  const flags=['--projects',...config.allowDirs.flatMap(p=>['--allow-dir',p]),...config.scope.flatMap(p=>['--scope',p]),
    '--max-members',String(config.maxMembers),...(config.autoOpen?[]:['--no-open'])];
  for(const id of config.clients){
    binding([id,...flags]);
    if(!failures&&!v['dry-run']&&!rt.client(id)?.available&&!(id==='workbuddy'&&rt.client(id)?.desktop))throw Error('客户端不可用 · '+id);
  }
  if(v['dry-run'])return console.log(JSON.stringify({file:settingsPath,...config},null,2));
  if(!refresh)save(settingsPath,JSON.stringify(config,null,2)+'\n');
  console.log('Hivantoji · '+settingsPath);
  for(const id of config.clients){
    try{
      await launch([id,'--register',...flags]);
      if(id==='codex'){
        installSkill();
        const file=join(process.env.CODEX_HOME||join(homedir(),'.codex'),'skills','hivantoji-watch-dot','SKILL.md');
        if(existsSync(file)&&readFileSync(file,'utf8').includes('<!-- managed by hivantoji init -->'))installDotSkill();
      }
      if(id==='workbuddy'){
        installSkill('hivantoji',process.env.WORKBUDDY_HOME||join(homedir(),'.workbuddy'));
      }
      console.log(id+' · 已注册 hivantoji');
    }catch(e){
      if(!failures)throw e;
      failures.push(id);
      console.error(id+' · '+e.message);
    }
  }
}

export async function doctor(config,version){
  const {providers}=await import('./providers.mjs');
  const rt=await providers();
  const git=execFileSync('git',['--version'],{encoding:'utf8',windowsHide:true}).trim();
  console.log('Hivantoji '+version+' · Node '+process.version+' · '+git);
  console.log('配置 '+settingsPath+(existsSync(settingsPath)?'':'（未初始化）'));
  for(const id of clients){
    const client=rt.client(id);
    const status=client?.available?'已检测到':(id==='workbuddy'&&client?.desktop?'已检测到桌面端（缺少 codebuddy CLI）':'未检测到');
    console.log(id+' · '+status+(config.clients?.includes(id)?' · 配置中':''));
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
}
