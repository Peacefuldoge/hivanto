// Directed messages only. A route can appear many times and announcements
// have no individual recipient. Count each direction and pair just once.
export function traffic(events){
  const recipients=new Map(),participants=new Set();
  let previous,returns=0,directions=0,reciprocal=0,hubs=0;
  for(const e of Array.isArray(events)?events:[]){
    if(!e||Array.isArray(e)||e.kind!=='message'||e.board===true)continue;
    const {who,to}=e;
    if(typeof who!=='string'||!who.trim()||typeof to!=='string'||!to.trim()||who===to)continue;
    if(previous&&who===previous.to&&to===previous.who)returns++;
    previous=e;
    if(!recipients.has(who))recipients.set(who,new Set());
    const sent=recipients.get(who);
    if(sent.has(to))continue;
    participants.add(who);
    participants.add(to);
    sent.add(to);
    directions++;
    if(sent.size===2)hubs++;
    if(recipients.get(to)?.has(who))reciprocal++;
  }
  return {participants:participants.size,directions,pairs:directions-reciprocal,reciprocal,hubs,returns};
}
