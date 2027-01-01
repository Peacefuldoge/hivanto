// Match a greeting at the start of a message. A pasted transcript, filename
// or mention in the middle of a sentence must not start a new collaboration.
export function wakeGoal(value){
  if(typeof value!=='string')return null;
  const match=value.trimStart().match(/^@?(?:hi\s*vantoji|vantoji|(?:嗨\s*)?万朵叽)(?![\w/-]|\.[a-z0-9])[\s,，!！?？:：。、·-]*/i);
  return match?value.trimStart().slice(match[0].length).trim():null;
}
