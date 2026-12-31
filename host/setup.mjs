import {execFileSync} from 'node:child_process';
import {existsSync,readFileSync,realpathSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {parseArgs} from 'node:util';
import {installation,repairDependencies,lease} from './update-install.mjs';
import {doctor,configure} from './settings.mjs';

export function needsRepair(root){
  const lock=JSON.parse(readFileSync(join(root,'package-lock.json')));
  return Object.entries(lock.packages).some(([name,pkg])=>{
    if(!name.includes('node_modules/')||pkg.dev||pkg.optional)return false;
    const path=join(root,name,'package.json');
    if(!existsSync(path))return true;
    try{
      if(pkg.link)return realpathSync.native(path)!==realpathSync.native(join(root,pkg.resolved,'package.json'));
      return JSON.parse(readFileSync(path)).version!==pkg.version;
    }catch{return true;}
  });
}
export function setupRoots(path,config){
  if(path===undefined)return config.allowDirs||[];
  if(!path)throw Error('请指定有效的项目路径');
  const cwd=realpathSync.native(resolve(path));
  const git=(...args)=>execFileSync('git',args,{cwd,encoding:'utf8',windowsHide:true,stdio:'pipe'}).trim();
  try{
    git('rev-parse','--verify','HEAD^{commit}');
    if(realpathSync.native(git('rev-parse','--show-toplevel'))!==cwd)throw Error();
  }catch{throw Error('请选择已有提交的 Git 根目录，检查 Git 是否已安装');}
  return [...new Set([...(config.allowDirs||[]),cwd])];
}

export async function setup(config,args,version){
  const {values:v}=parseArgs({args,options:{root:{type:'string'},repair:{type:'boolean'},'dry-run':{type:'boolean'}}});
  const roots=setupRoots(v.root,config);
  const repair=v.repair||needsRepair(installation);
  console.log('Hivantoji '+version+' · '+(roots.join(' · ')||'安装不新增目录授权'));
  if(repair){
    if(v['dry-run'])return console.log('需要安装或修复锁定依赖，完成后将发现客户端');
    repairDependencies(version);
  }
  const unlock=v['dry-run']?()=>{}:lease(installation);
  try{
    const {providers}=await import('./providers.mjs');
    const rt=await providers();
    const ids=config.clients||['codex','antigravity','deepseek','workbuddy'].filter(id=>rt.client(id)?.available||(id==='workbuddy'&&rt.client(id)?.desktop));
    if(!ids.length){
      if(v.root)throw Error('未检测到客户端，无法注册指定仓库');
      console.log('HIVANTOJI_NO_CLIENTS · 安装客户端后请再次运行 setup 完成注册。');
      if(!v['dry-run'])await doctor(config,version);
      return;
    }
    console.log('MCP · '+ids.join(', '));
    if(v['dry-run'])return;
    const failed=[];
    await configure(config,roots.flatMap(path=>['--allow-dir',path]),false,failed);
    await doctor({...config,clients:ids},version);
    if(failed.length)throw Error('部分注册失败，请修复后重新运行 setup · '+failed.join(', '));
    console.log('注册完成。请在任务结束后重启对应客户端。');
  }finally{unlock();}
}
