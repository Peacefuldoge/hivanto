// OpenAI-compatible, loopback-only transport. Resolve once per model probe.
// Never send a conversation or credentials to a fallback when a turn fails.
const count=n=>Number.isSafeInteger(n)&&n>=0;
const maxAnswer=64000;
export function localApi(base,token=''){
  const url=new URL(base);
  if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||
    url.username||url.password||url.search||url.hash)throw Error('只允许本机 HTTP 回环端点');
  if(url.hostname==='localhost')url.hostname='127.0.0.1';
  const prefix=url.href.replace(/\/+$/,'')+(url.pathname==='/'?'/v1':'');
  return async(route,signal,payload,onDelta)=>{
    const response=await fetch(prefix+route,{
      redirect:'error',signal,headers:{...(token&&{Authorization:'Bearer '+token}),
        ...(payload&&{'Content-Type':'application/json'})},
      ...(payload&&{method:'POST',body:JSON.stringify(payload)})
    });
    if(!response.ok){
      await response.body?.cancel();
      throw Error('本机模型服务 HTTP '+response.status+([401,403].includes(response.status)?'，请检查 SWARM_LOCAL_API_KEY':''));
    }
    if(response.headers.get('content-type')?.includes('text/event-stream'))return stream(response.body,onDelta);
    const data=await response.json();
    if(payload&&data?.choices?.[0]?.finish_reason==='stop'){
      const text=data.choices[0].message?.content;
      if(typeof text==='string'&&text.length<=maxAnswer)onDelta?.(text);
    }
    return data;
  };
}

async function stream(body,onDelta){
  let buffer='',text='',finish,usage;
  const incomplete=()=>Error('本机模型流式回复中断或不完整');
  // TextDecoderStream preserves partial UTF-8 characters split between chunks.
  for await(const chunk of body.pipeThrough(new TextDecoderStream())){
    buffer+=chunk;
    let pos;
    while((pos=buffer.indexOf('\n'))>=0){
      const line=buffer.slice(0,pos).trim();
      buffer=buffer.slice(pos+1);
      if(!line.startsWith('data:'))continue;
      const raw=line.slice(5).trim();
      if(raw==='[DONE]'){
        if(!finish)throw incomplete();
        return {choices:[{message:{content:text},finish_reason:finish}],usage};
      }
      let data;
      try{data=JSON.parse(raw);}catch{throw incomplete();}
      if(data.error)throw incomplete();
      if(data.usage)usage=data.usage;
      const choice=data.choices?.[0];
      if(!choice)continue;
      if(choice.finish_reason)finish=choice.finish_reason;
      const token=choice.delta?.content;
      if(!token)continue;
      if(typeof token!=='string'||text.length+token.length>maxAnswer)throw incomplete();
      text+=token;
      onDelta?.(token);
    }
    if(buffer.length>1024*1024)throw incomplete();
  }
  throw incomplete();
}

export function localModels(env){
  const explicit=env.SWARM_LOCAL_URL?.trim();
  const token=env.SWARM_LOCAL_API_KEY||'';
  const candidates=explicit?[explicit]:['http://127.0.0.1:8000/v1',...(!token?['http://127.0.0.1:11434/v1']:[])];
  const apis=candidates.map(url=>localApi(url,token));
  const selected=new Map();
  let config;
  try{
    config=JSON.parse(env.SWARM_LOCAL_EFFORTS||'{}');
    if(!config||typeof config!=='object'||Array.isArray(config))throw Error();
  }catch{throw Error('SWARM_LOCAL_EFFORTS 需要按模型指定档位数组');}
  const preferred=env.SWARM_LOCAL_MODEL?.trim();
  async function probe(requested=''){
    const errors=[],found=new Map();
    await Promise.all(apis.map(async(api,index)=>{
      try{
        const data=await api('/models',AbortSignal.timeout(5000));
        if(!Array.isArray(data.data))throw Error('本机接口未返回模型列表');
        for(const item of data.data){
          const id=item?.id;
          if(typeof id!=='string'||!id.trim()||id.length>240||/[-:]cloud\b|[\x00-\x1f]/i.test(id))continue;
          if(!found.has(id)||index<found.get(id).index)found.set(id,{index,api,size:item.max_model_len});
        }
      }catch(e){errors[index]=e;}
    }));
    const models=[...found.keys()].sort((a,b)=>found.get(a).index-found.get(b).index);
    if(!models.length){
      const error=errors.find(e=>e?.message?.includes('HTTP'));
      if(error)throw error;
      if(errors.length)throw Error('无法连接本机模型。请启动 vLLM (8000) 或 Ollama (11434)，也可配置 SWARM_LOCAL_URL。');
      throw Error('本机接口未公布可用的本地模型');
    }
    const model=requested||preferred||(models.includes('qwen4')?'qwen4':models[0]);
    if(!found.has(model))throw Error('本机未提供所选模型，请重新检测');
    const endpoint=found.get(model);
    const efforts=Object.hasOwn(config,model)?config[model]:[];
    if(!Array.isArray(efforts)||efforts.some(x=>typeof x!=='string'||!/^[\w.:-]{1,80}$/.test(x)))
      throw Error('SWARM_LOCAL_EFFORTS 需要按模型指定档位数组');
    selected.set(model,endpoint);
    return {models,model,efforts,source:'本机 · '+new URL(candidates[endpoint.index]).host};
  }
  function open({model,effort},{timeoutMs,onSession,onUsage,onDelta,images,sourceFiles,scrub,sourceDraft}){
    const endpoint=selected.get(model);
    if(!endpoint)throw Error('请重新检测本机模型');
    const history=[],closed=new AbortController();
    let pending=false,draft='',total={},partial=false;
    function measure(u){
      if(!onUsage)return;
      const turn={input:u?.prompt_tokens,output:u?.completion_tokens,total:u?.total_tokens,
        cached:u?.prompt_tokens_details?.cached_tokens,reasoning:u?.completion_tokens_details?.reasoning_tokens};
      if(!count(turn.total)&&count(turn.input)&&count(turn.output))turn.total=turn.input+turn.output;
      if(!count(turn.total))partial=true;
      else for(const [k,n] of Object.entries(turn))if(count(n))total[k]=(total[k]||0)+n;
      onUsage({...total,partial,...(count(endpoint.size)&&count(turn.total)&&{size:endpoint.size,used:turn.total})});
    }
    return {
      draft:paths=>sourceFiles&&pending&&sourceDraft?sourceDraft(draft,paths):{},
      async ask(prompt,signal){
        if(pending)throw Error('请等待本轮回复完成');
        const stop=AbortSignal.any([closed.signal,AbortSignal.timeout(timeoutMs),...(signal?[signal]:[])]);
        stop.throwIfAborted();
        pending=true;
        try{
          if(!history.length)onSession?.('local');
          const input={role:'user',content:images?.length?[{type:'text',text:prompt},...images.map(url=>({type:'image_url',image_url:{url}}))]:prompt};
          const data=await endpoint.api('/chat/completions',stop,{
            model,stream:true,stream_options:{include_usage:true},
            ...(effort&&{reasoning_effort:effort}),messages:[...history,input]
          },token=>{if(sourceFiles)draft+=token;onDelta?.(token);});
          stop.throwIfAborted();
          const answer=data.choices?.[0],text=answer?.message?.content;
          measure(data.usage);
          if(answer?.finish_reason!=='stop'||typeof text!=='string'||!text.trim()||text.length>maxAnswer)
            throw Error('本机模型未完整交付');
          history.push(input,{role:'assistant',content:text});
          return sourceFiles?text:scrub(text,maxAnswer);
        }finally{pending=false;draft='';}
      },
      async close(){closed.abort();history.length=0;draft='';}
    };
  }
  return {probe,open};
}

// Keep the loopback credential out of child processes.
export function clientEnvironment(env=process.env){
  return Object.fromEntries(Object.entries(env).filter(([k])=>k.toUpperCase()!=='SWARM_LOCAL_API_KEY'));
}
