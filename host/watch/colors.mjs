import {isWorkspaceSession,sessionFields} from '../sessions.mjs';

// Body, ear tips and held flower, paws, left blossom, petal highlight.
const fixed=[
  ['#ba9af7','#8e60df','#d7bfff','#a17be7','#cbaafa'], // purple
  ['#ffbfda','#df508e','#ffdaea','#f27caf','#ffabcf'], // pink
  ['#ade1ff','#298dcc','#d0efff','#59b9eb','#97d9ff'], // sky
  ['#a6eacf','#149773','#cff5e7','#4bc59f','#90e8c8'], // mint
  ['#ffcca4','#ee7229','#ffe2ca','#ff9950','#ffc589'], // peach
  ['#ffe890','#da9200','#fff2bb','#ffbf21','#ffdc70'], // yellow
  ['#ffb1af','#e44655','#ffd0cc','#ff7476','#ffa2a4'], // coral
  ['#b6c7fa','#5065cf','#d2ddff','#7a94ed','#acbfff'], // blue
  ['#ddf2ac','#80b832','#ebfacd','#a2d553','#cae991'], // lime
  ['#f7b4ce','#c83678','#ffd3e4','#e66199','#f997c0'], // rose
  ['#a8e8e8','#159fa5','#d0f5f5','#4cc5c8','#87dadd'], // teal
  ['#ebd0b8','#ad7855','#f6e3d1','#cb9973','#e3bd9e'], // milk tea
  ['#e7bdf5','#b658d3','#f2dafa','#d287eb','#e0a4f2'], // lilac
  ['#ccddb6','#729951','#e3efd4','#97b975','#bbd59e'], // matcha
  ['#dce1ea','#8492ac','#eef1f7','#a5b2c9','#c8d0e0'], // silver
  ['#ffe0b8','#db913d','#ffedd5','#f2ad60','#ffd096'], // apricot
];

function lab(hex){
  const [r,g,b]=hex.slice(1).match(/../g).map(x=>{
    const v=parseInt(x,16)/255;
    return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
  });
  const l=Math.cbrt(.4122214708*r+.5363325363*g+.0514459929*b);
  const m=Math.cbrt(.2119034982*r+.6806995451*g+.1073969566*b);
  const s=Math.cbrt(.0883024619*r+.2817188376*g+.6299787005*b);
  return [.2104542553*l+.793617785*m-.0040720468*s,
    1.9779984951*l-2.428592205*m+.4505937099*s,
    .0259040371*l+.7827717662*m-.808675766*s];
}

// Convert OKLCH candidates to displayable sRGB before comparing distances.
function shade(L,C,h){
  const a=C*Math.cos(h),b=C*Math.sin(h);
  const l=(L+.3963377774*a+.2158037573*b)**3;
  const m=(L-.1055613458*a-.0638541728*b)**3;
  const s=(L-.0894841775*a-1.291485548*b)**3;
  return '#'+[4.0767416621*l-3.3077115913*m+.2309699292*s,
    -1.2684380046*l+2.6097574011*m-.3413193965*s,
    -.0041960863*l-.7034186147*m+1.707614701*s].map(x=>{
      const v=x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055;
      return Math.round(255*Math.min(1,Math.max(0,v))).toString(16).padStart(2,'0');
    }).join('');
}

function expand(used){
  const points=[...used].map(lab);
  let best=-1,result;
  for(let i=0;i<Math.max(360,used.size*4);i++){
    const h=i*2.399963229728653;
    const L=[.55,.64,.73][i%3],accent=shade(L,.155,h);
    if(used.has(accent))continue;
    const [x,y,z]=lab(accent);
    let score=Infinity;
    for(const [u,v,w] of points){
      score=Math.min(score,(x-u)**2+(y-v)**2+(z-w)**2);
      if(score<=best)break;
    }
    if(score>best){
      best=score;
      result=[shade(.68+L*.29,.086,h),accent,shade(.93,.05,h),shade(L+.09,.13,h),shade(.82,.1,h)];
    }
  }
  return result||fixed[0];
}

// Called under the project's existing BEGIN IMMEDIATE lock. Active subscriptions
// are the leases, so stop, completion and failed launches release them atomically.
export function colorWatch(db,run,snapshot,previous){
  const key=(isWorkspaceSession(run.sessionId)?run.sessionId:sessionFields(run).sessionId)||run.id;
  snapshot.bunnyKey=key;
  if(previous?.bunnyKey===key&&previous.tint){
    snapshot.tint=previous.tint;
    return;
  }
  const used=new Set();
  for(const row of db.prepare('SELECT snapshot FROM subscriptions WHERE active AND id<>?').all(run.id)){
    const other=JSON.parse(row.snapshot);
    if(other?.bunnyKey===key&&other.tint){
      snapshot.tint=other.tint;
      return;
    }
    used.add(other?.tint?.[1]||fixed[0][1]);
  }
  const saved=db.prepare('SELECT tint FROM bunny_colors WHERE chat=?').get(key);
  const preferred=saved?JSON.parse(saved.tint):previous?.tint;
  const tint=preferred&&!used.has(preferred[1])?preferred:fixed.find(c=>!used.has(c[1]))||expand(used);
  snapshot.tint=tint;
  db.prepare('INSERT OR REPLACE INTO bunny_colors(chat,tint) VALUES(?,?)').run(key,JSON.stringify(tint));
}
