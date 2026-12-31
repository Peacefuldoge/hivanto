// Run after npm run build:installer (dist/hero.png), with FFmpeg on PATH.
// Set CHROMIUM_EXECUTABLE to a browser. Pass preview to inspect stills only.
import {chromium} from 'playwright-core'
import fs from 'node:fs'
import {sidePanel} from '../host/card.mjs'
import {spawn,execFileSync} from 'node:child_process'
const {version}=JSON.parse(fs.readFileSync('package.json','utf8'))
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE})
let card;
const side=await sidePanel(()=>card);
function sample(en){
  const start=Date.now()-214000;
  const providers=['codex','antigravity','deepseek','codex'];
  const roles=en?['Lead','M1 · Build','M2 · Tests','M3 · Review']:['主控','M1 · 实现','M2 · 测试','M3 · 审查'];
  const agents=Object.fromEntries(providers.map((name,i)=>[i?'/root/M'+i:'/root',{name,parent:i?'/root':'',role:roles[i]}]));
  const messages=en?['Export reports','Preserve column order','Test empty input','Review formatting','Headers are ready','All 12 tests passed','Checking line endings']:
    ['导出报表','保持原有列顺序','覆盖空数据','审查输出格式','已确定列名和顺序','12 项测试均通过','正在核对换行符'];
  const events=[[0],[1],[2],[3],[1,2],[2,0],[3,1],[1],[2],[3],[0]].map(([i,j],k)=>({
    kind:k<4?'start':k<7?'message':'done',who:Object.keys(agents)[i],to:Object.keys(agents)[j],
    t:start+[0,13,29,58,105,165,202,207,209,211,214][k]*1000,seq:k+1,text:messages[k]||'OK',source:'visible'}));
  const run={id:'9b4fe78a-578b-40c7-ab6d-545c43087b15',sessionId:'codex:9b4fe78a578b40c7ab6d545c',
    kind:'code',mode:'federated',start,end:start+214000,status:'done',agents,events,
    title:en?'Export reports as CSV':'为报表增加 CSV 导出',stages:[{t:start,label:en?'Implementation':'开发与测试'}],
    metrics:{members:3,messages:3,sessions:4,peerMessages:2},
    watch:{enabled:true,active:false,checkedAt:start+214000,health:'done',incidents:[{code:'W01',at:start+214000}]}};
  return {run,status:'done',phase:'done',lead:'codex',commits:3,branch:'swarm/abc012345678',
    nodes:providers.slice(1).map((provider,i)=>({provider,id:'M'+(i+1),count:1,after:i?['M1']:[],commits:[['9a7a5c38','d391be12','f5efaa62'][i]]})),
    checks:[{sha:'c140ac25',passed:true,approved:true}]};
}
try{
for(const lang of ['zh','en']){
card=sample(lang==='en')
const p=await browser.newPage({viewport:{width:850,height:1100},deviceScaleFactor:1.5,reducedMotion:'reduce'})
p.setDefaultTimeout(4000)
await p.goto(side.url)
await p.locator('#watch[data-garden=flower]').waitFor()
await p.selectOption('#language',lang==='zh'?'zh-CN':'en')

for(const [tab,steps] of Object.entries({map:[0,1,2,3,4,5,6],messages:[4,5,6],flow:[10],delivery:[10]})){
await p.click('[data-tab='+tab+']')
for(const step of steps){
await p.locator('#scrubber').fill(String(step))
await p.waitForTimeout(160)
const y=Math.floor((await p.locator('[data-tab=map]').boundingBox()).y)-6
await p.screenshot({path:'dist/'+lang+tab+step+'.png',clip:{x:0,y,width:850,height:Math.min(1100-y,795)}})
}}
await p.close()
}
}finally{await side.close();}

const p=await browser.newPage({viewport:{width:1600,height:900}})
const uri=f=>'data:image/png;base64,'+fs.readFileSync(f).toString('base64')
const hero=uri('dist/hero.png')
for(const lang of ['zh','en']){
const en=lang==='en', rows=[
[4,'hero','确认分工，设置预算，跟踪交付','Review the plan, set limits and track delivery'],
[3,'approval','确认 CSV 导出分工','Review the plan','核对三位成员的任务与执行预算，再批准派发。','Check assignments and limits before dispatch.'],
[3,'map1','Antigravity 实现','Antigravity builds','导出时保留原有列顺序。','Keep the original column order.'],
[3,'map2','DeepSeek 测试','DeepSeek tests','运行中追加「也测一下空报表」。','Add “Test empty reports too” during the run.'],
[4,'map3','Codex 独立审查','Codex reviews','另一位成员专门核对输出格式。','A separate agent checks the format.'],
[4,'map4','实现 → 测试','Build → Tests','列名和顺序确定后，直接告诉测试成员。','The builder sends headers directly to the tester.'],
[4,'map5','测试 → 主控','Tests → Lead','测试成员将 12 项通过结果回报给主控。','The tester reports 12 passing checks to the lead.'],
[4,'map6','审查 → 实现','Review → Build','审查成员直接联系实现成员，核对换行符。','The reviewer checks line endings with the builder.'],
[3,'messages4','回放第一条消息','Replay message 1','拖动时间轴，查看当时的对话。','Scrub back to the first exchange.'],
[3,'messages5','追踪测试结果','Follow the tests','主控收到了测试结果。','The test report reaches the lead.'],
[4,'messages6','看清谁联系了谁','Trace each reply','三条消息中，两条是成员直达。','Two of three messages went directly between peers.'],
[6,'flow10','对照执行时间线','Compare timelines','查看三位成员的执行区间与交付顺序。','Compare work intervals and handoffs.'],
[5,'delivery10','逐项核对提交','Inspect commits','三个任务各有一条提交记录。','Each task has its own commit.'],
[5,'delivery10','检查集成结果','Check integration','确认测试与验收结果，再看合并状态。','Check tests, approval and merge status.'],
[5,'hero','交付后说「继续优化」，新批次继承摘要','Say “Keep improving” to start a new batch with the handover']]
const pics=Object.fromEntries(rows.map(([,id])=>[id,id==='hero'?hero:id==='approval'?uri('docs/decision-25-'+lang+'.png'):uri('dist/'+lang+id+'.png')]))
await p.evaluate(async({pics,rows,en,version})=>{
for(let k in pics){let im=new Image();im.src=pics[k];await im.decode();pics[k]=im}
const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=900
const c=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
const bg=c.createLinearGradient(0,0,1550,900)
bg.addColorStop(0,'#ece6ff');bg.addColorStop(.64,'#fffaf6');bg.addColorStop(1,'#e4f5ee')
const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)}
function rect(x,y,w,h,r,color,line=0){
 c.beginPath();c.roundRect(x,y,w,h,r)
 if(line){c.lineWidth=line;c.strokeStyle=color;c.stroke()}else{c.fillStyle=color;c.fill()}
}
function label(str,x,y,size,weight=500,color='#241c45',width=1550,align='left'){
 c.fillStyle=color;c.font=weight+' '+size+'px "Segoe UI","Microsoft YaHei"';c.textAlign=align
 c.fillText(str,x,y,width)
}
const accent='#6840c5',muted='#5c5376'
function scene(i,t,time){
const [d,id,zh,eng,body,bodyEn]=rows[i],img=pics[id],u=ease(t/d),title=en?eng:zh
c.fillStyle=bg;c.fillRect(0,0,1600,900)
if(id==='hero'){
 const w=1360+38*u,h=w*340/1280,x=(1600-w)/2,y=96-6*u
 c.save();c.shadowColor='#31195a35';c.shadowBlur=40;c.shadowOffsetY=17;c.drawImage(img,x,y,w,h);c.restore()
 for(let [k,[a,b]] of [[36,30],[215,40],[338,79],[356,43],[457,67],[589,29],[610,57],[560,59]].entries()){
 c.save();c.translate(x+a*w/640,y+b*w/640);let r=3+6*(1+Math.sin(t*2.7+k*2))/2
 c.fillStyle='#fff8bc';c.globalAlpha=.4+.5*Math.sin(t*2.7+k*2)**2;c.beginPath()
 for(let j=0;j<8;j++){let q=j%2?r*.23:r;c.lineTo(q*Math.cos(j*Math.PI/4),q*Math.sin(j*Math.PI/4))}c.fill();c.restore()
 }
 label((en?'Hivantoji':'Hivantoji 万朵叽')+'   v'+version,800,558,64,730,accent,1300,'center')
 label(title,800,646-12*ease(t/1.2),en?38:46,650,'#241c45',1450,'center')
 label('Codex     ×     Antigravity     ×     DeepSeek Harness',800,732-18*ease(t/1.6),34,600,muted,1300,'center')
 if(i)label('github.com/Peacefuldoge/hivantoji',800,817,27,600,accent,1300,'center')
 return
}
label(en?'Hivantoji':'Hivantoji 万朵叽',59,67,34,750,accent)
label(en?'CSV EXPORT   /   SAMPLE REPLAY':'CSV 导出　/　演示数据回放',1540,65,23,600,muted,860,'right')
label('github.com/Peacefuldoge/hivantoji',59,854,24,500,muted)
label('Hivantoji   ·   v'+version,1540,854,23,500,muted,600,'right')
const rise=20*(1-ease(t/.85))
label(String(i).padStart(2,'0')+'   /   13',60,323+rise,25,700,accent)
label(title,58,403+rise,47,700,'#241c45',433)
const words=en?bodyEn.split(' '):[...body];let row='',y=477+rise
c.font='500 30px "Segoe UI","Microsoft YaHei"'
for(let word of words){let v=row+(en&&row?' ':'')+word;if(c.measureText(v).width>421){label(row,60,y,30,500,muted);row=word;y+=48}else row=v}
label(row,60,y,30,500,muted)
const X=518,Y=106,W=1026,H=690
c.save();c.shadowColor='#3b22632e';c.shadowBlur=34;c.shadowOffsetY=14;rect(X,Y,W,H,25,'#f7f6fc');c.restore()
c.save();rect(X,Y,W,H,25,'#f7f6fc');c.clip();c.translate(X,Y)
if(i===1){
 const width=H*img.width/img.height;
 c.drawImage(img,(W-width)/2,0,width,H);c.restore();return
}
const focus=[null,[11,27,97,30],[108,27,97,30],[205,27,97,30],[302,27,97,30],[228,119,171,39],[228,119,171,39],[228,119,171,39],[11,146,389,42],[11,146,389,42],[11,146,389,119],[11,99,191,95],[11,174,389,116],[11,292,389,66]][i]
const [a,b,w,h]=focus
const z=1+(i>=5&&i<=7?.19:i===11?.18:.035)*ease(t/(d*.8))
const scale=W/410*z
const ox=-(z-1)*W*(i>=5&&i<=7?1:i===11?0:(a+w/2)/410)
const oy=-Math.max(0,img.height*W/img.width*z-H)*(i===13?1:i===12?.37+.12*ease(t/3):i===7?.34*u:i>=8&&i<=10?.19*u:0)
c.translate(ox,oy);c.scale(scale,scale)
c.drawImage(img,0,0,410,410*img.height/img.width)
c.globalAlpha=ease((t-.15)/.6)*ease((d-t)/.45)
rect(a,b,w,h,6,'#7449df0c');rect(a,b,w,h,6,'#7449df',1.15)
c.restore()
rect(0,892,1600*time/60,8,0,accent)
}
const temp=document.createElement('canvas');temp.width=1600;temp.height=900;const tc=temp.getContext('2d');window.framesAt=(indices)=>indices.map(f=>{
 let time=f/30,t=time,i=0
 while(i<14&&t>=rows[i][0])t-=rows[i++][0]
 scene(i,t,time)
 if(i&&t<.52){tc.drawImage(canvas,0,0);scene(i-1,rows[i-1][0],time);c.save();c.globalAlpha=ease(t/.52);c.drawImage(temp,0,0);c.restore()}
 return canvas.toDataURL('image/jpeg',.94).split(',')[1]
})
},{pics,rows,en,version})
if(process.argv.includes('preview')){
 for(const n of [0,165,579,843,1110,1350,1570,1690]){
 const [s]=await p.evaluate(n=>window.framesAt([n]),n)
 fs.writeFileSync('dist/'+lang+'prev'+n+'.jpg',Buffer.from(s,'base64'))
 }
 continue
}
const encoder=spawn('ffmpeg',['-loglevel','error','-y','-f','image2pipe','-framerate','30','-vcodec','mjpeg','-i','-','-c:v','libx264','-preset','veryfast','-threads','6','-crf','15','-pix_fmt','yuv420p','-movflags','+faststart','dist/Hivantoji-demo-'+lang+'.mp4'],{stdio:['pipe','inherit','inherit']})
const done=new Promise(resolve=>encoder.on('close',resolve))
for(let n=0;n<1800;n+=8){
const imgs=await p.evaluate(n=>window.framesAt(Array.from({length:8},(_,j)=>n+j)),n)
for(const s of imgs)if(!encoder.stdin.write(Buffer.from(s,'base64')))await new Promise(r=>encoder.stdin.once('drain',r))
}
encoder.stdin.end()
if(await done)throw Error('encoding failed')
execFileSync('ffmpeg',['-loglevel','error','-y','-i','dist/Hivantoji-demo-'+lang+'.mp4',
  '-filter_complex','setpts=0.4*PTS,fps=5,scale=768:432:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none:diff_mode=rectangle',
  '-loop','0','docs/hivantoji-demo-25-'+lang+'.gif'],{stdio:'inherit'})
console.log(lang,version,'encoded')
}
await browser.close()
