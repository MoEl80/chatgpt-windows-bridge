import {StringDecoder} from 'node:string_decoder';
import {appendRotatingLog} from './job-retention.mjs';

// Drain both pipes; never leave a child blocked on stdout/stderr.
export function pipeRotatingLog(child,file,options={}){
 let failed=false;
 for(const stream of [child.stdout,child.stderr]){
  if(!stream)continue;
  const decoder=new StringDecoder('utf8');
  const append=s=>{
   // Avoid splitting a Unicode code point and keep each write bounded.
   if(!s)return;
   if(!appendRotatingLog(file,s,options))failed=true;
  };
  stream.on('data',b=>append(decoder.write(b)));
  stream.on('end',()=>append(decoder.end()));
  stream.on('error',()=>{failed=true;});
 }
 return {get failed(){return failed;}};
}
