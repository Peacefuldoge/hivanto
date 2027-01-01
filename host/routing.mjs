import {modelName} from './resources.mjs';

// Restrict automatic switches to lightweight variants in the current provider.
// A user-selected model, effort or replacement always wins.
export async function lightSelection(rt,spec){
  if(spec.effort||spec.model&&!spec.automatic||!rt.probe)return null;
  try{
    const base=await rt.probe(spec.id,spec.model||'');
    // ACP catalogs can contain local and paid upstreams. The same CLI
    // does not guarantee that two models share a trust boundary.
    const account=id=>{
      if(spec.id==='local'||spec.id==='kimi')return id;
      // A gateway can list several upstreams in Claude Code. Its short aliases
      // then do not say which one they use.
      if(spec.id==='claude')return id.includes('/')?id.split('/')[0]+'/':base.models.some(m=>m.includes('/'))?id:'';
      if(spec.id==='opencode')return id.includes('/')?id.split('/')[0]+'/':id;
      return id.startsWith('[')?JSON.parse(id)[0]:null;
    };
    const lightweight=base.models.filter(id=>account(id)===account(base.model)&&/(^|[-_. ])(mini|nano|flash|lite|haiku|small|turbo|helium)([-_. ]|$)/i.test(modelName(id)));
    const candidate=lightweight.includes(base.model)?base.model:lightweight[0];
    const info=candidate&&candidate!==base.model?await rt.probe(spec.id,candidate):base;
    if(candidate&&info.model!==candidate)return null;
    const effort=['low','minimal','low_effort'].find(k=>info.efforts?.includes(k));
    if(!effort&&!candidate)return null;
    const selected={id:spec.id,model:info.model,effort:effort||''};
    rt.validate(selected);
    return selected;
  }catch{return null;}
}
