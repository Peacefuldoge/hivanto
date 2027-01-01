import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {readdirSync,writeFileSync,readFileSync,unlinkSync,lstatSync} from 'node:fs';

const directory=fileURLToPath(new URL('../.swarm-local/',import.meta.url));
// A server can report its own registry, never a client's cached menu.
// Store neither project paths nor tool arguments, addresses or grants.
export function reportTools(lead){
  const file=join(directory,'mcp-'+process.pid+'.json');
  process.once('exit',()=>{try{unlinkSync(file);}catch{}});
  return (version,tools)=>{
    try{
      const old=lstatSync(file,{throwIfNoEntry:false});
      if(old&&(!old.isFile()||old.nlink!==1))return;
      writeFileSync(file,JSON.stringify({lead,version,tools}),{mode:0o600});
    }catch{/* Reporting must never interrupt MCP. */}
  };
}
export function toolStatus(){
  const result=[];
  let files;
  try{files=readdirSync(directory);}catch{return result;}
  for(const name of files){
    const match=/^mcp-(\d+)\.json$/.exec(name);
    if(!match)continue;
    try{
      process.kill(Number(match[1]),0);
      const path=join(directory,name),stat=lstatSync(path);
      if(!stat.isFile()||stat.size>16384)continue;
      const info=JSON.parse(readFileSync(path,'utf8'));
      if(['codex','antigravity','deepseek','workbuddy','claude','kimi','opencode'].includes(info.lead)&&/^\d+\.\d+\.\d+$/.test(info.version)&&
        Array.isArray(info.tools))result.push(info);
    }catch{/* Stale process or a concurrent refresh. */}
  }
  return result;
}
