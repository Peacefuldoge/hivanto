import {readFileSync} from 'node:fs';

// The offline panel serves these assets directly. Reuse the exact illustration
// and animations in the project overview without mounting another live panel.
const asset=file=>readFileSync(new URL('../../native-swarm/assets/panel/'+file,import.meta.url),'utf8');
export const bunnySvg=asset('index.html').match(/<svg data-watch-bunny\b[\s\S]*?<\/svg>/)[0];
const animations=asset('panel.css').split('/* watch-bunny:start */')[1].split('/* watch-bunny:end */')[0];
export const bunnyCss=animations.replaceAll('#watch','.watch-bunny')+
  '@media(prefers-reduced-motion:reduce){.watch-bunny *{animation:none!important;transition:none!important}}';
