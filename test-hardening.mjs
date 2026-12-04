import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {startHttp, loadConfig, toWinPath} from './server.mjs';

const base=fs.mkdtempSync(path.join(os.tmpdir(),'cgb-hardening-'));
const root=path.join(base,'allowed');
const outside=path.join(base,'outside');
fs.mkdirSync(root);fs.mkdirSync(outside);
const token=crypto.randomBytes(32).toString('base64url');
let failed=0, passed=0, client, server;
async function check(name,fn){
 try{await fn();passed++;console.log('PASS '+name);}
 catch(e){failed++;console.error('FAIL '+name+': '+e.message);}
}
const text=r=>r.content.map(x=>x.text).join('');
const call=(name,args)=>client.callTool({name,arguments:args});
try {
 await check('read mode without explicit roots stays scoped to cwd',()=>{
   assert.deepEqual(loadConfig({mode:'read',roots:[],cwd:root}).roots,[root]);
 });
 await check('invalid configured root refuses startup',async()=>{
   let s;
   try{ s=await startHttp({port:0,token,bridgeKey:null,config:loadConfig({mode:'full',roots:[path.join(base,'missing')],cwd:root})}); }
   catch{return;}
   finally{if(s)await new Promise(r=>s.close(r));}
   assert.fail('invalid roots accepted');
 });
 await check('reject Windows device and alternate data stream paths',()=>{
   for(const p of ['C:\\Work\\file.txt:stream','C:\\Work\\NUL.txt','C:\\Work\\file.txt.','C:\\Work\\COM\u00b9.txt','C:\\Work\\file.txt ','C:relative.txt','\\\\?\\C:\\Work\\file.txt']) assert.throws(()=>toWinPath(p,'C:\\Work'),undefined,p);
 });
 server=await startHttp({port:0,token,bridgeKey:null,config:loadConfig({mode:'full',roots:[root],cwd:root})});
 const origin='http://127.0.0.1:'+server.address().port;
 client=new Client({name:'hardening-test',version:'1'});
 await client.connect(new StreamableHTTPClientTransport(new URL(origin+'/'+token+'/mcp')));
 await check('invalid UTF-8 edit refuses without changing bytes',async()=>{
   const f=path.join(root,'invalid.txt');const data=Buffer.from([0x61,0x20,0xff,0x62]);fs.writeFileSync(f,data);
   const r=await call('edit_file',{path:f,old_string:'a',new_string:'A'});
   assert.ok(r.isError,text(r));assert.deepEqual(fs.readFileSync(f),data);
 });
 await check('hardlink outside root refuses direct read',async()=>{
   const f=path.join(outside,'fixture.txt');fs.writeFileSync(f,'outside fixture');const link=path.join(root,'linked.txt');
   fs.linkSync(f,link);
   const r=await call('read_file',{path:link});assert.ok(r.isError,text(r));
 });
 await check('ordinary file is readable with alternate path casing',async()=>{
   const f=path.join(root,'MixedCase.txt');fs.writeFileSync(f,'inside fixture');
   const r=await call('read_file',{path:path.join(root,'mixedcase.txt')});
   assert.ok(!r.isError,text(r));assert.match(text(r),/inside fixture/);
 });
 await check('background job stop is confirmed',async()=>{
   const r=await call('run',{command:'sleep 20',wait_sec:0});
   const id=/job_id: (\w+)/.exec(text(r))?.[1];assert.ok(id,text(r));
   const stop=await call('job_stop',{job_id:id});assert.ok(!stop.isError,text(stop));assert.match(text(stop),/exit_code:/);
 });
 await check('replaced root junction refuses access and health is not ready',async()=>{
   const old=root+'-old';fs.renameSync(root,old);fs.symlinkSync(outside,root,'junction');
   try{
     await assert.rejects(call('read_file',{path:path.join(root,'fixture.txt')}), /allowed roots unavailable or changed/);
     assert.equal((await fetch(origin+'/healthz')).status,503);
   } finally {fs.unlinkSync(root);fs.renameSync(old,root);}
 });
} finally{
 if(client)await client.close();
 if(server)await new Promise(r=>server.close(r));
 fs.rmSync(base,{recursive:true,force:true});
}
console.log(passed+' passed, '+failed+' failed');
process.exitCode=failed?1:0;
