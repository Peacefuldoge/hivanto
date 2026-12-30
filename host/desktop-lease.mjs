import {installation,lease} from './update-install.mjs';

// A connected stdio pipe is not a task. Protect initialization, requests and
// background work individually, including work that outlives a tool reply.
const acquire=()=>lease(installation,false,4000);
let boot;
export function beginStartup(){boot=acquire();}
export function ready(){boot?.();boot=null;}

export function activity(active,lock=acquire,interval=1000){
  let holds=0,epoch=0,release,timer;
  async function check(){
    if(holds||!release)return;
    const start=epoch;
    try{
      if(!await active()&&epoch===start&&!holds&&release){
        release();
        release=null;
        clearInterval(timer);
        timer=null;
      }
    }catch{/* Keep the lease on uncertain state. */}
  }
  return ()=>{
    release??=lock();
    holds++;
    epoch++;
    let done=false;
    return ()=>{
      if(done)return;
      done=true;
      if(--holds===0){
        timer??=setInterval(check,interval).unref();
        void check();
      }
    };
  };
}

export function protect(api){
  const hold=activity(()=>api.active());
  if(api.checkTools){
    const check=api.checkTools;
    api.checkTools=async()=>{
      const done=hold();
      try{await check();}finally{done();}
    };
  }
  const invoke=api.invoke.bind(api);
  api.invoke=async(...args)=>{
    const done=hold();
    try{return await invoke(...args);}
    finally{done();}
  };
  return api;
}
