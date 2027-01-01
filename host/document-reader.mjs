import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';

if(!isMainThread&&workerData?.document){
  const {OfficeParser}=await import('officeparser');
  const doc=await OfficeParser.parseOffice(Buffer.from(workerData.document),{ocr:false,extractAttachments:false,fileType:workerData.ext});
  parentPort.postMessage((await doc.to('text')).value);
}

export async function extractDocument(name,bytes){
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>100*1024*1024)throw Error('文件必须在 100 MiB 以内');
  const ext=name.split('.').pop().toLowerCase();
  if(['jpg','jpeg','png','webp','gif','bmp'].includes(ext)){
    const sig=bytes.subarray(0,12).toString('hex');
    const signatures={png:/^89504e470d0a1a0a/,jpg:/^ffd8ff/,jpeg:/^ffd8ff/,webp:/^52494646........57454250/,gif:/^47494638/,bmp:/^424d/};
    if(!signatures[ext].test(sig))throw Error('图片格式与扩展名不匹配');
    const mime='image/'+(ext==='jpg'?'jpeg':ext);
    let body='';
    if(process.platform==='win32'){
      try{
        const child=promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-File',fileURLToPath(new URL('./image-text.ps1',import.meta.url))],{windowsHide:true,timeout:20000});
        child.child.stdin.on('error',()=>{}).end(bytes.toString('base64'));
        body=(await child).stdout.trim();
      }catch{}
    }
    return {mime,body};
  }
  let body;
  if(['pdf','docx','xlsx','pptx','odt','ods','odp','rtf'].includes(ext)){
    body=await new Promise((resolve,reject)=>{
      const w=new Worker(new URL(import.meta.url),{workerData:{document:bytes,ext},resourceLimits:{maxOldGenerationSizeMb:512}});
      const timer=setTimeout(()=>{reject(Error('文档解析超时'));void w.terminate();},90000);
      w.once('message',value=>{resolve(value);void w.terminate();});
      w.once('error',()=>reject(Error('文档解析失败，请检查格式或密码')));
      w.once('exit',()=>{clearTimeout(timer);reject(Error('文档解析中断'));});
    });
  }else{
    if(['doc','xls','ppt'].includes(ext))throw Error('请先另存为 DOCX、XLSX 或 PPTX');
    body=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  }
  if(!body?.trim()||body.includes('\0'))throw Error('未提取到可读文本，请检查文件或先对扫描件做 OCR');
  return {body:body,mime:''};
}
