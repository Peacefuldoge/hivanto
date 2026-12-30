import {randomUUID,createHash} from 'node:crypto';
import {join} from 'node:path';
import {homedir} from 'node:os';
import {lstat,utimes} from 'node:fs/promises';

const key=value=>createHash('sha256').update(value).digest('hex');
const base=()=>join(process.env.HIVANTO_HOME||join(homedir(),'.hivanto'),'watch');
export const watchDirectory=root=>join(base(),key(root));
export const marker=(root,execution)=>join(watchDirectory(root),key(execution)+'.pulse');

// The scheduler never opens Watch's database or waits for its process. Only
// an explicit subscription creates a marker. Never touch a previous execution.
export function pulses(){
  const timers=new Map();
  function update(state){
    const {run,root}=state;
    if(typeof root!=='string'||!root)return;
    const old=timers.get(run.id);
    if(run.status!=='running'){
      if(old){clearInterval(old.timer);timers.delete(run.id);}
      return;
    }
    if(old){run.executionId=old.execution;return;}
    const execution=run.executionId=randomUUID();
    const path=marker(root,execution);
    const timer=setInterval(async()=>{
      try{
        if(!(await lstat(path)).isFile())return;
        const now=new Date();
        await utimes(path,now,now);
      }catch{/* Watch is optional. */}
    },15000);
    timer.unref();
    timers.set(run.id,{timer,execution});
  }
  return {update,close(){for(const {timer} of timers.values())clearInterval(timer);timers.clear();}};
}
