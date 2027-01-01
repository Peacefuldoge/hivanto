import {parentPort} from 'node:worker_threads';
import {createSearchIndex} from './search-index.mjs';

function query(options){
  const index=createSearchIndex(options);
  const directoryErrors=new Map();
  try{
    return {results:index.query({...options,directoryErrors}),directoryErrors};
  }finally{index.close();}
}

parentPort.on('message',options=>{
  try{parentPort.postMessage({result:query(options)});}
  catch(error){parentPort.postMessage({error});}
});
