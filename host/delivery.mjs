import {readFileSync} from 'node:fs';
import {cardData} from './progress.mjs';
import {summarize} from './metrics.mjs';
import {report} from './report.mjs';

export const deliveryStyle=readFileSync(new URL('./report.css',import.meta.url),'utf8');
export const deliveryClient=report.toString()+'\n'+renderDelivery.toString()+'\n';
export function deliveryHtml(html){
  return html
    .replace('</nav>','<button type="button" data-tab="delivery" aria-controls="deliveryView" aria-pressed="false"><span data-icon="verify"></span>交付</button></nav>')
    .replace('<div id="mapView"', '<section id="deliveryView" hidden></section><div id="mapView"');
}

// Injected into both panel clients. Compare the untranslated source to avoid
// resetting selection, scrolling or localized text during background refresh.
function renderDelivery(card){
  const box=document.getElementById('deliveryView');
  if(!box)return;
  const st=renderDelivery._st||(renderDelivery._st={runId:'',redacted:true,data:null,sig:'',pending:'',card:null});
  st.card=card;
  if(!box._bound){
    box._bound=true;
    box.addEventListener('click',ev=>{
      const btn=ev.target.closest?.('[data-action="toggle-redact"]');
      if(!btn||!st.card?.run?.id)return;
      st.redacted=!st.redacted;
      if(st.redacted&&st.data&&st.data.redacted===false)st.data=null;
      st.sig='';
      renderDelivery(st.card);
    });
  }
  const runId=card?.run?.id||'';
  if(runId!==st.runId){st.runId=runId;st.redacted=true;st.data=null;st.sig='';st.pending='';}
  const live=runId&&!document.documentElement.hasAttribute('data-mcp');
  const outcome=card?.outcome||(st.data&&st.data.id===runId&&st.data.redacted===st.redacted?st.data:null);
  const view=card?{...card,...(outcome?{outcome}:{}),canReveal:live}:null;
  const html=view?report(view):'';
  if(html!==box.source)box.innerHTML=box.source=html;
  if(live&&!card?.outcome){
    const sig=runId+'|'+card.status+'|'+(card.run.events?.length||0)+'|'+(st.redacted?'1':'0');
    if(st.sig!==sig&&st.pending!==sig){
      st.pending=sig;
      const pid=new URLSearchParams(location.search).get('projectId');
      const url='outcome?id='+encodeURIComponent(runId)+(st.redacted?'':'&raw=1')+(pid?'&projectId='+encodeURIComponent(pid):'');
      fetch(url,{headers:{'X-Swarm-View':'1'},cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{
        if(st.pending===sig)st.pending='';
        if(!data||st.runId!==runId||(data.redacted!==st.redacted))return;
        st.sig=sig;st.data=data;
        if(st.card?.run?.id===runId)renderDelivery(st.card);
      },()=>{if(st.pending===sig)st.pending='';});
    }
  }
}

// Send the same allow-listed fields as a chat card. The selected run already
// carries events, members and acceptance, so never duplicate the checkpoint.
export function workspaceDelivery(state){
  if(!state?.run)return;
  const {run}=state;
  const code=state.kind==='code';
  const card=cardData({
    status:run.status,phase:state.phase,lead:state.lead??state.plan?.team?.[0]?.id??run.agents?.['/root']?.name,
    ...(code?{graph:run.graph,branch:state.target,pending:Object.keys(state.pending||{}),commits:state.commits,
      checks:(state.checks||[]).map(({sha,test,review})=>({sha,passed:test.passed,suites:test.suites,
        contractPassed:test.acceptance?.passed,approved:review?.approved,issues:review?.issues}))}:{})
  });
  if(!code)card.discussion=true;
  if(!run.metrics)card.metrics=summarize(run);
  return card;
}
