import './isolated-home.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as bridge from '../bridge/src/delivery.js';
import {planHandoff,stageUnit} from '../host/handoff-plan.mjs';

const request={goal:'fix sum',job:{task:'keep the interface',files:['sum.test.mjs','sum.mjs']},
  reason:'check negatives',tests:['sum.test.mjs'],contents:{'sum.mjs':'export const sum=0;'}};
const unit=(task,...files)=>({task,files});
const signal=new AbortController().signal;

test('handoff planning keeps context, execution order and only authorized fields',async()=>{
  const steps=[unit('implement','sum.mjs'),unit('test','sum.test.mjs')];
  const plan=await planHandoff(request,async(instruction,context)=>{
    assert.match(instruction,/units/);
    assert.deepEqual(context,request);
    return {units:[{...steps[0],provider:'other',dependsOn:['M7']},steps[1]]};
  },signal);
  assert.deepEqual(plan,steps);
  const single={...request,job:{...request.job,files:['sum.mjs']}};
  assert.deepEqual(await planHandoff(single,async()=>({units:[steps[0]]}),signal),[steps[0]]);
});

test('invalid or missing partitions fall back to a bounded exact cover',async()=>{
  const a=unit('impl','sum.mjs'),b=unit('test','sum.test.mjs');
  const fallback=await planHandoff(request,async()=>{throw new SyntaxError('bad response');},signal);
  assert.deepEqual(fallback.map(u=>u.files),[a.files,b.files]);
  for(const units of [null,{},[],[a],[a,b,a],[a,a],[a,unit('bad','../secret.mjs')],
    [unit('missing'),a,b],[a,unit(' ','sum.test.mjs')],[a,unit('x'.repeat(1001),'sum.test.mjs')],
    [unit('no split',...request.job.files)],[a,null]]){
    assert.deepEqual(await planHandoff(request,async()=>({units}),signal),fallback);
  }
  const files=Array.from({length:20},(_,i)=>i+'.mjs');
  const large=await planHandoff({...request,job:{files}},async()=>({units:files.map(f=>unit('one',f))}),signal);
  assert.ok(large.length<=8);
  assert.deepEqual(large.flatMap(u=>u.files),files);
});

test('cancellation cannot fall back or use a late plan',async()=>{
  for(const fail of [true,false]){
    const controller=new AbortController();
    await assert.rejects(planHandoff(request,async()=>{
      controller.abort(Error('replaced'));
      if(fail)throw Error('disconnected');
      return {units:[unit('impl','sum.mjs'),unit('test','sum.test.mjs')]};
    },controller.signal),/replaced/);
    await assert.rejects(planHandoff(request,()=>assert.fail(),controller.signal),/replaced/);
  }
});

test('only validated output can enter the draft for this step',()=>{
  const step=unit('impl','a.mjs','b.mjs');
  const stage=(files,first=true)=>stageUnit(step,files,first,'M2',bridge);
  const one={'a.mjs':'a'},both={...one,'b.mjs':'b'};
  assert.deepEqual(stage(both),both);
  assert.deepEqual(stage(one,false),one);
  assert.deepEqual(stage({},false),{});
  for(const [files,code,first] of [
    [one,'MISSING'],[{},'EMPTY'],[null,'EMPTY',false],[[],'FORMAT',false],
    [{...both,'sum.mjs':'unexpected'},'OUT_OF_SCOPE',false],
    [{...one,'b.mjs':' '},'BLANK'],[{...one,'b.mjs':1},'NOT_STRING'],
    [{...one,'b.mjs':'a\0'},'NUL'],[{...one,'b.mjs':'x'.repeat(32001)},'TOO_LONG']
  ])assert.throws(()=>stage(files,first),e=>e instanceof bridge.DeliveryRejection&&
      e.rejection.member==='M2'&&e.code==='DELIVERY_'+code);
});

test('keep skips generation only for existing files outside mandatory fixes',async()=>{
  const job={files:['stable.js','new.js','fix.js']};
  const data={job,tests:[],contents:{'stable.js':'ok','new.js':null,'fix.js':'bad'},mustChange:['fix.js'],childSlots:1};
  const units=job.files.map(f=>({files:[f],task:'check',action:'keep',delegate:true,child:'H8'}));
  const plan=await planHandoff(data,async()=>({units}),signal);
  assert.deepEqual(plan.map(u=>u.action),['keep','edit','edit']);
  assert.ok(!plan[0].delegate&&plan[1].delegate&&!plan[1].child);
  const fixed=await planHandoff({...data,childSlots:0},async()=>({units}),signal);
  assert.ok(fixed.every(u=>!u.delegate));
});

test('capacity accounts for the original roster, native reservations, and previous child sessions',async()=>{
  const {childSlots}=await import('../host/handoff-delivery.mjs');
  const state={plan:{maxMembers:5},jobs:{M1:{nativeChildren:1},M2:{}},run:{agents:{'/root':{},'/root/H1':{handoffChild:true}}}};
  assert.equal(childSlots(state),1);
  assert.equal(childSlots({...state,plan:{maxMembers:5,handoffChildren:false}}),0);
  state.run.agents['/root/H2']={handoffChild:true};
  assert.equal(childSlots(state),0);
});
