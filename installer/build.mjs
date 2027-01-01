// Build the Windows installer from the same artwork as the project README.
import {bunnySvg,bunnyCss} from '../host/watch/bunny.mjs';
import {chromium} from 'playwright-core';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

process.chdir(fileURLToPath(new URL('..',import.meta.url)));
const preview=process.argv.includes('--local-preview');
const version=preview?'2.8.0':JSON.parse(readFileSync('package.json')).version;
const output=preview?(process.argv.includes('--staged')?'dist/Hivantoji-Preview-next.exe':'dist/Hivantoji-Preview.exe'):'dist/Hivantoji-Setup.exe';
if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('Expected a stable release version');
const compiler=join(process.env.SystemRoot,'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
const executablePath=[process.env.CHROMIUM_EXECUTABLE,
  join(process.env['ProgramFiles(x86)'],'Microsoft/Edge/Application/msedge.exe'),
  join(process.env.ProgramFiles,'Google/Chrome/Application/chrome.exe')].find(p=>p&&existsSync(p));
if(!executablePath)throw Error('Set CHROMIUM_EXECUTABLE to your local Chrome or Edge executable');
mkdirSync('dist',{recursive:true});
const browser=await chromium.launch({executablePath});
try{
  const page=await browser.newPage({reducedMotion:'reduce'});
  await page.route(/^https?:/,route=>route.abort());
  async function render(name,width,height){
    await page.setViewportSize({width,height});
    await page.goto(pathToFileURL(resolve('docs',name)).href);
    await page.locator('svg').evaluate(svg=>svg.style.cssText='width:100%;height:100%');
    return page.screenshot({omitBackground:true,animations:'disabled'});
  }
  writeFileSync('dist/hero.png',await render('hivantoji-hero.svg',1280,340));
  // Sample the same SVG animation as the hub. 9.6 seconds is the common
  // period for the rabbit, ears, paws and the flower's independent blink.
  // A single transparent atlas keeps the native launcher offline.
  const sheet=await browser.newPage({viewport:{width:192*16,height:168*12},reducedMotion:'no-preference'});
  await sheet.setContent('<style>'+bunnyCss+
    'body{margin:0;display:grid;grid-template-columns:repeat(16,192px)}svg{width:192px;height:168px}</style>'+
    ('<div class="watch-bunny project-bunny" data-health="normal">'+bunnySvg+'</div>').repeat(192));
  await sheet.evaluate(()=>{
    Array.from(document.body.children).forEach((cell,i)=>{
      for(const animation of cell.getAnimations({subtree:true})){
        animation.pause();
        animation.currentTime=i*50;
      }
    });
  });
  await sheet.screenshot({path:'dist/companion.png',omitBackground:true});
  await sheet.close();
  // ICO directory followed by lossless, independently rendered PNG frames.
  const sizes=[128,64,48,32,24,16],directory=Buffer.alloc(6+16*sizes.length),frames=[];
  directory.writeUInt16LE(1,2);
  directory.writeUInt16LE(sizes.length,4);
  let offset=directory.length;
  for(const size of sizes){
    const frame=await render('hivantoji.svg',size,size),i=6+16*frames.length;
    directory[i]=directory[i+1]=size;
    directory.writeUInt16LE(1,i+4);
    directory.writeUInt16LE(32,i+6);
    directory.writeUInt32LE(frame.length,i+8);
    directory.writeUInt32LE(offset,i+12);
    offset+=frame.length;
    frames.push(frame);
  }
  writeFileSync('dist/hivantoji.ico',Buffer.concat([directory,...frames]));
}finally{await browser.close();}
writeFileSync('dist/Version.cs','[assembly: System.Reflection.AssemblyVersion("'+version+'.0")]\n');
execFileSync(compiler,['/nologo','/codepage:65001','/target:winexe','/platform:anycpu','/optimize+',
  '/reference:System.Web.Extensions.dll','/reference:Microsoft.CSharp.dll','/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll','/win32icon:'+resolve('dist/hivantoji.ico'),
  '/resource:'+resolve('dist/companion.png')+',companion.png',
  '/resource:'+resolve('dist/hero.png')+',hero.png','/resource:'+resolve('dist/hivantoji.ico')+',app.ico',
  ...(preview?['/define:LOCAL_PREVIEW']:[]),'/out:'+resolve(output),resolve('dist/Version.cs'),resolve('installer/Setup.cs'),resolve('installer/Home.cs')],{stdio:'inherit'});
console.log('Built '+output+' v'+version);
