// Offline peer for the resident app-server protocol, including a stopped turn.
import { createInterface } from 'node:readline';
const send = msg => console.log(JSON.stringify(msg));
const threadId = 'thread';
let serial = 0;
for await (const line of createInterface({input:process.stdin})) {
  const {id,method,params} = JSON.parse(line);
  if (method==='initialize') send({id,result:{}});
  if (method==='thread/start') send({id,result:{thread:{id:threadId}}});
  if (method==='turn/start') {
    const turnId = String(++serial);
    const note = (method,data) => send({method,params:{threadId,turnId,...data}});
    send({id,result:{turn:{id:turnId}}});
    note('turn/started',{turn:{id:turnId}});
    const delta = 'item/agentMessage/delta';
    note(delta,{itemId:'old',delta:'not the delivery'});
    note(delta,{itemId:'new',delta:'{"files":{"a.js":"first","skip.js":"OTHER_MEMBER",'});
    note(delta,{itemId:'new',threadId:'foreign',delta:'OTHER_THREAD'});
    note(delta,{itemId:'new',turnId:'previous',delta:'PREVIOUS_TURN'});
    note('item/reasoning/textDelta',{itemId:'new',delta:'HIDDEN'});
    note(delta,{itemId:'new',delta:'"b.js":"work\\nin progress\\u00'});
    if (params.input[0].text==='hang') continue;
    note('item/completed',{item:{id:'new',type:'agentMessage',text:'final answer'}});
    note('turn/completed',{turn:{id:turnId,status:'completed'}});
  }
}
