import test from 'node:test';
import assert from 'node:assert/strict';
import {PassThrough} from 'node:stream';
import {createQuotaReader,normalizeQuota} from '../host/quota.mjs';

test('Codex deduplicates the legacy pool, respects missing windows and converts reset seconds',()=>{
  const weekly={windowDurationMins:10080,usedPercent:25,resetsAt:1893456000};
  const pool={limitId:'codex',primary:weekly,secondary:null,account:'PRIVATE'};
  const extra={primary:{windowDurationMins:300,usedPercent:100,resetsAt:null}};
  const result=normalizeQuota('codex',{rateLimits:pool,rateLimitsByLimitId:{codex:pool,extra}},'sample');
  assert.deepEqual(result,{plan:'sample',windows:[
    {group:'codex',label:'每周',remaining:75,resetsAt:1893456000000},
    {group:'extra',label:'5 小时',remaining:0,resetsAt:null}
  ]});
  assert.equal(normalizeQuota('codex',{rateLimits:{primary:extra.primary,secondary:weekly}}).windows.length,2);
  assert.throws(()=>normalizeQuota('codex',{rateLimits:{primary:null}}));
});

test('Antigravity reports model group quotas without interpreting CLI call token counts',()=>{
  const result=normalizeQuota('antigravity',{status:'SUCCESS',usage:{total_tokens:0},command:{data:{groups:[
    {name:'Gemini Models',buckets:[
      {window:'weekly',remaining_fraction:.5,reset_time:'2030-01-01T00:00:00Z'},
      {window:'five_hour',remaining_fraction:.25}
    ]},
    {name:'Claude and GPT models',buckets:[{window:'weekly',remaining_fraction:1},{window:'weekly'}]}
  ]}}});
  assert.deepEqual(result,{windows:[
    {group:'Gemini Models',label:'每周',remaining:50,resetsAt:Date.parse('2030-01-01T00:00:00Z')},
    {group:'Gemini Models',label:'5 小时',remaining:25,resetsAt:null},
    {group:'Claude and GPT models',label:'每周',remaining:100,resetsAt:null}
  ]});
  assert.throws(()=>normalizeQuota('antigravity',{status:'ERROR'}));
});

test('Harness wallets are grouped per currency, preserving real zero and rejecting missing balances',()=>{
  const wallet={status:'ready',value:[{currency:'USD',balance:'0E-16'},{currency:'CNY',balance:'7.5'}],
    bonusWallets:[{currency:'CNY',balance:'1.25'}]};
  assert.deepEqual(normalizeQuota('deepseek',wallet),{balances:[
    {currency:'CNY',normal:7.5,bonus:1.25,total:8.75},
    {currency:'USD',normal:0,bonus:0,total:0}
  ]});
  assert.throws(()=>normalizeQuota('deepseek',{...wallet,status:'failed'}));
  assert.throws(()=>normalizeQuota('deepseek',{status:'ready',value:[{currency:'USD',balance:null}]}));
});

test('WorkBuddy normalizes credit packages, enterprise limits and rejects empty totals',()=>{
  const summary={plan:'体验版',packages:[
    {CycleTotalCapacity:'100',CycleRemainCapacity:'50'},
    {CycleTotalCapacity:'1500',CycleRemainCapacity:'1450'}
  ]};
  assert.deepEqual(normalizeQuota('workbuddy',summary),{plan:'体验版',windows:[
    {group:'WorkBuddy',label:'积分',remaining:93.75,resetsAt:null,detail:'1,500 / 1,600 Credits'}
  ]});
  assert.deepEqual(normalizeQuota('workbuddy',{plan:'Enterprise',unlimited:true}),{plan:'Enterprise',windows:[
    {group:'WorkBuddy',label:'积分',remaining:100,resetsAt:null,detail:'企业不限量'}
  ]});
  assert.deepEqual(normalizeQuota('workbuddy',{plan:'Enterprise',total:200,left:0}),{plan:'Enterprise',windows:[
    {group:'WorkBuddy',label:'积分',remaining:0,resetsAt:null,detail:'0 / 200 Credits'}
  ]});
  assert.throws(()=>normalizeQuota('workbuddy',{packages:[]}));
  assert.throws(()=>normalizeQuota('workbuddy',{total:0,left:0}));
});

test('quota cache isolates providers, merges pending reads and marks stale data on failure',async()=>{
  let time=1000,calls=0,fail=false;
  const read=createQuotaReader({client:id=>({id})},{now:()=>time,fetchQuota:async client=>{
    calls++;
    if(fail)throw Error('PRIVATE');
    return {plan:client.id};
  }});
  const [a,b]=await Promise.all([read(['local','codex','codex']),read(['codex'],true)]);
  assert.deepEqual(a,{codex:{plan:'codex',updatedAt:1000}});
  assert.deepEqual(b,a);
  assert.equal(calls,1);
  time+=59999;
  assert.deepEqual(await read(['codex']),a);
  assert.equal(calls,1);
  fail=true;
  const stale=await read(['codex','antigravity'],true);
  assert.equal(stale.codex.stale,true);
  assert.equal(stale.codex.updatedAt,1000);
  assert.equal(stale.antigravity.updatedAt,undefined);
  assert.ok(stale.antigravity.error);
  assert.doesNotMatch(JSON.stringify(stale),/PRIVATE/);
  assert.equal(calls,3);
  time+=15000;
  fail=false;
  assert.deepEqual(await read(['codex']),{codex:{plan:'codex',updatedAt:time}});
  assert.equal(calls,4);
});

test('read-only client probes use existing sign-in, close their processes and never start model turns',async()=>{
  const methods=[],disposed=[];
  const client=id=>({command:id,available:true,electronNode:id==='deepseek',args:id==='deepseek'?
    ['--expose-internals','desktop/lib/cli.js','acp']:[]});
  const launch=(id,args)=>{
    const stdout=new PassThrough(),stdin=new PassThrough();
    const end=Promise.withResolvers();
    if(id==='codex'){
      stdin.on('data',data=>{
        const req=JSON.parse(data.toString());
        methods.push(req.method);
        const reply={
          initialize:{},
          'account/read':{account:{planType:'plus',email:'PRIVATE'}},
          'account/rateLimits/read':{rateLimits:{primary:{usedPercent:30,windowDurationMins:300}}}
        }[req.method];
        if(reply)setImmediate(()=>stdout.write(JSON.stringify({id:req.id,result:reply})+'\n'));
      });
    }else if(id==='deepseek'){
      assert.ok(args.includes('-e'));
      setImmediate(()=>stdout.write('{"wallet":{"status":"ready","value":[{"currency":"CNY","balance":"5"}]}}\n'));
    }else if(id==='workbuddy'){
      assert.ok(args.includes('-e'));
      setImmediate(()=>stdout.write('{"workbuddy":{"plan":"体验版","packages":[{"CycleTotalCapacity":"100","CycleRemainCapacity":"60"}]}}\n'));
    }else{
      assert.deepEqual(args,['usage','--json']);
      setImmediate(()=>{
        stdout.end('{"status":"SUCCESS","command":{"data":{"groups":[{"name":"Gemini","buckets":[{"window":"weekly","remaining_fraction":0.25}]}]}}}\n');
        end.resolve({code:0});
      });
    }
    return {proc:{stdout,stdin},closed:end.promise,dispose(){
      disposed.push(id);stdout.end();stdin.end();end.resolve({code:0});
    }};
  };
  const result=await createQuotaReader({client,launch})(['codex','deepseek','antigravity','workbuddy']);
  assert.deepEqual(methods,['initialize','initialized','account/read','account/rateLimits/read']);
  assert.deepEqual(disposed.sort(),['antigravity','codex','deepseek','workbuddy']);
  assert.equal(result.codex.windows[0].remaining,70);
  assert.equal(result.deepseek.balances[0].total,5);
  assert.equal(result.antigravity.windows[0].remaining,25);
  assert.equal(result.workbuddy.plan,'体验版');
  assert.equal(result.workbuddy.windows[0].remaining,60);
  assert.equal(result.workbuddy.windows[0].detail,'60 / 100 Credits');
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
  assert.ok((await createQuotaReader({client})(['codex'])).codex.error);
});

test('Kimi ratios and Go percent windows keep zero, reset times and balances separate',()=>{
  const resetAt='2030-01-01T00:00:00Z';
  const kimi=normalizeQuota('kimi',{usages:{
    limit5h:{usedRatio:.32,resetAt},limit7d:{usedRatio:1},monthTotal:{usedRatio:0},monthCode:{usedRatio:null}
  },extraUsage:{balanceCents:123,currency:'CNY',token:'PRIVATE'}});
  assert.deepEqual(kimi.windows.map(w=>w.remaining),[68,0,100,undefined]);
  assert.equal(kimi.windows[0].resetsAt,Date.parse(resetAt));
  assert.equal(kimi.windows.at(-1).detail,'CNY 1.23');
  assert.deepEqual(normalizeQuota('kimi',{usages:{}}),{noLimits:true});
  assert.throws(()=>normalizeQuota('kimi',{usages:{limit5h:{usedRatio:23}}}));
  const go=normalizeQuota('opencode',{usage:{
    rolling:{percent:30,resetsAt:resetAt},weekly:{percent:100},monthly:{percent:50},user:'PRIVATE'
  }});
  assert.equal(go.plan,'Go');
  assert.deepEqual(go.windows.map(w=>w.remaining),[70,0,50]);
  assert.equal(go.windows[0].resetsAt,Date.parse(resetAt));
  assert.doesNotMatch(JSON.stringify([kimi,go]),/PRIVATE/);
  assert.throws(()=>normalizeQuota('opencode',{usage:{weekly:{percent:null}}}));
  assert.throws(()=>normalizeQuota('opencode',{stats:{sessions:1,prompts:3,tokens:{input:-1,output:0}}}));
});

test('Kimi uses an ephemeral authenticated service, OpenCode falls back to stats without starting model turns',async t=>{
  const requests=[],disposed=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    requests.push([url,options.method||'GET',options.redirect]);
    assert.equal(options.headers.Authorization,'Bearer PRIVATE');
    return Response.json({data:{kind:'ok',quota:{usages:{limit5h:{usedRatio:.22}}}}});
  });
  let badOrigin=false;
  const client=id=>({command:id,args:['entry.js','acp'],available:true});
  function launch(command,args){
    const stdout=new PassThrough(),stdin=new PassThrough(),end=Promise.withResolvers();
    setImmediate(()=>{
      if(command==='kimi'){
        stdout.write(JSON.stringify({origin:badOrigin?'https://example.org':'http://127.0.0.1:1234',token:'PRIVATE'})+'\n');
      }else if(command===process.execPath){
        stdout.end();end.resolve({code:1});
      }else{
        stdout.end(JSON.stringify({sessions:0,prompts:0,tokens:{input:0,output:0},models:['PRIVATE']}));
        end.resolve({code:0});
      }
    });
    return {proc:{stdout,stdin},closed:end.promise,dispose(){
      disposed.push(args[0]==='-e'?'go':args);stdout.end();stdin.end();end.resolve({code:0});
    }};
  }
  const read=createQuotaReader({client,launch});
  const result=await read(['kimi','opencode']);
  assert.equal(result.kimi.windows[0].remaining,78);
  assert.deepEqual(result.opencode.stats,{sessions:0,prompts:0,input:0,output:0});
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
  assert.deepEqual(requests,[
    ['http://127.0.0.1:1234/api/v1/oauth/usage','GET','error'],
    ['http://127.0.0.1:1234/api/v1/shutdown?if_idle=true','POST','error']
  ]);
  assert.ok(disposed.includes('go'));
  assert.deepEqual(disposed.find(a=>a[1]==='web'),['entry.js','web','--json','--port','0','--no-open']);
  assert.deepEqual(disposed.find(a=>a[1]==='stats'),['entry.js','stats','--days','7','--json','--standalone']);
  badOrigin=true;
  const next=await read(['kimi'],true);
  assert.equal(next.kimi.stale,true);
  assert.equal(requests.length,2);
});
