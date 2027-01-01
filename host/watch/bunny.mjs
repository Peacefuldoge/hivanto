import {readFileSync} from 'node:fs';

// The offline panel serves these assets directly. Reuse the exact illustration
// and animations in the project overview without mounting another live panel.
const asset=file=>readFileSync(new URL('../../native-swarm/assets/panel/'+file,import.meta.url),'utf8');
export const bunnySvg=asset('index.html').match(/<svg data-watch-bunny\b[\s\S]*?<\/svg>/)[0];
const animations=asset('panel.css').split('/* watch-bunny:start */')[1].split('/* watch-bunny:end */')[0];
export const bunnyCss=animations.replaceAll('#watch','.watch-bunny')+
  '@media(prefers-reduced-motion:reduce){.watch-bunny *{animation:none!important;transition:none!important}}';

// Serialized into the local workspace and embedded panel.
export function companionTint(seed){
  const BUNNY_PALETTE=[
    ['#ba9af7','#8e60df','#d7bfff','#a17be7','#cbaafa'],
    ['#ade1ff','#298dcc','#d0efff','#59b9eb','#97d9ff'],
    ['#a6eacf','#149773','#cff5e7','#4bc59f','#90e8c8'],
    ['#b6c7fa','#5065cf','#d2ddff','#7a94ed','#acbfff'],
    ['#a8e8e8','#159fa5','#d0f5f5','#4cc5c8','#87dadd'],
    ['#e7bdf5','#b658d3','#f2dafa','#d287eb','#e0a4f2'],
    ['#fabfdc','#c74b8d','#ffe0f0','#f37cb5','#f9a4c8'],
    ['#b8adfc','#6355da','#d9d3ff','#9387fc','#c9bfff']
  ];
  const s=String(seed||'default');
  let h=2166136261;
  for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}
  const hash=Math.abs(h);
  return {hash,tint:BUNNY_PALETTE[hash%BUNNY_PALETTE.length]};
}
