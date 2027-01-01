import test from 'node:test';
import assert from 'node:assert/strict';
import './isolated-home.mjs';
import {OfficeParser} from 'officeparser';
import {extractDocument} from '../host/document-reader.mjs';
import {assignProjects,manageChatGrants,directoryDocuments,addDocument,chatFiles,manageDocument,readPortion,fileTool} from '../host/chat-files.mjs';

for(const ext of ['pdf','docx','pptx','xlsx'])test('restricted '+ext,async()=>{
  const doc=await OfficeParser.parseOffice(Buffer.from('# Orchard sample\n\nhello satellite'),{fileType:'md'});
  const bytes=Buffer.from((await doc.to(ext,{pdfConfig:{engine:'native'}})).value);
  const {body}=await extractDocument('file.'+ext,bytes);
  assert.match(body,/Orchard|satellite/i);
  const {id}=addDocument('p','a','file.'+ext,body,bytes,'');
  assert.throws(()=>readPortion('p','b',id).text);
  manageDocument('p','save',id,[{project:'q',chat:'c'},{project:'p',chat:''}]);
  assert.match(readPortion('p','b',id).text,/Orchard|satellite/i);
  assert.throws(()=>readPortion('q','b',id).text);
  assert.equal(chatFiles('q','c',{action:'download',id}).base64,bytes.toString('base64'));
  manageDocument('p','save',id,[]);
  assert.throws(()=>readPortion('q','c',id).text);
  assert.throws(()=>readPortion('p','a',id).text);
});

test('image bytes are supplied only while authorized',async()=>{
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64');
  const {mime}=await extractDocument('sample.png',bytes);
  const {id}=addDocument('p','a','sample.png','OCR sample',bytes,mime);
  const images=[];
  assert.match(readPortion('p','a',id,0,images).text,/OCR sample/);
  assert.deepEqual(images,['data:image/png;base64,'+bytes.toString('base64')]);
  manageDocument('p','save',id,[]);
  assert.throws(()=>readPortion('p','a',id,0,[]));
});

test('large document is only read in requested ranges and grants are checked again',async()=>{
  const bytes=Buffer.from('x'.repeat(9*1024*1024)+'tail secret');
  const {body}=await extractDocument('large.txt',bytes);
  const {id}=addDocument('big','chat','large.txt',body,bytes,'');
  const tool=fileTool('big','chat');
  assert.doesNotMatch(tool.instruction,/tail secret|large.txt/);
  assert.equal(tool.execute({op:'list'}).result.files[0].name,'large.txt');
  assert.equal(tool.execute({op:'read',id}).result.text.length,6000);
  assert.equal(tool.execute({op:'read',id,offset:9*1024*1024}).result.text,'tail secret');
  manageDocument('big','save',id,[]);
  assert.throws(()=>tool.execute({op:'read',id}));
  assert.deepEqual(tool.execute({op:'list'}).result.files,[]);
});
test('only the hub shares between projects, chat edits cannot restore revoked access',()=>{
  const {id}=addDocument('north','one','team.txt','private');
  assert.throws(()=>manageChatGrants('north','save',id,[{project:'south',chat:'two'}]));
  assert.throws(()=>manageChatGrants('south','save',id,[]));
  assignProjects(id,['north','south']);
  assert.throws(()=>readPortion('north','two',id));
  assert.equal(readPortion('south','two',id).text,'private');
  manageChatGrants('south','save',id,[]);
  assert.equal(directoryDocuments('south').length,1);
  assert.throws(()=>readPortion('south','two',id));
  assert.equal(readPortion('north','one',id).text,'private');
  assignProjects(id,['south']);
  assert.equal(directoryDocuments('north').length,0);
  assert.throws(()=>manageChatGrants('north','save',id,[{project:'north',chat:''}]));
  assert.throws(()=>readPortion('south','two',id));
});