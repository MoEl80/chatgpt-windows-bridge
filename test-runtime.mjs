import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {startHttp,loadConfig} from './server.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'cgb-runtime-'));
const token=crypto.randomBytes(32).toString('base64url');
const active=[];
let server,client;
const text=r=>r.content.map(c=>c.text).join('');
try{
 server=await startHttp({port:0,token,bridgeKey:null,config:loadConfig({mode:'full',roots:[root],cwd:root})});
 client=new Client({name:'runtime-fixture',version:'1'});
 await client.connect(new StreamableHTTPClientTransport(new URL('http://127.0.0.1:'+server.address().port+'/'+token+'/mcp')));
 const call=(name,args)=>client.callTool({name,arguments:args});
 for(let i=0;i<8;i++){
  const r=await call('run',{command:'exec node -e "setTimeout(()=>{},35000)"',wait_sec:0});assert.ok(!r.isError,text(r));const id=/job_id: (\w+)/.exec(text(r))?.[1];assert.ok(id);active.push(id);
 }
 const blocked=await call('run',{command:'echo blocked',wait_sec:0});assert.ok(blocked.isError&&/active job limit/.test(text(blocked)),text(blocked));
 for(const id of active){const stopped=await call('job_stop',{job_id:id});if(stopped.isError)assert.match(text(stopped),/did not confirm tree termination/);const status=await call('job_output',{job_id:id,wait_sec:5});assert.match(text(status),/exit_code:/);}
 active.length=0;
 console.log('PASS real MCP active-job limit and stopping all fixture jobs');
 const large=await call('run',{command:'node -e "process.stdout.write(\'x\'.repeat(9*1024*1024));console.log(\'TAIL_MARKER\')"',wait_sec:30});
 assert.ok(!large.isError,text(large).slice(0,500));
 const result=text(large);assert.match(result,/exit_code: 0/);assert.match(result,/log capped at 8 MiB/);assert.match(result,/earlier chars no longer in memory/);assert.match(result,/TAIL_MARKER/);
 const log=/log: (.*?) \[log capped/.exec(result)?.[1];assert.ok(log);assert.ok(fs.statSync(log).size<=8*1024*1024);
 console.log('PASS real MCP 9 MiB output cap, offsets, tail and exit code');
 // Missing tunnel prerequisites must fail before opening a port; use a fake, empty installation.
 const install=path.join(root,'fake-install');fs.mkdirSync(install);
 for(const name of ['start.mjs','server.mjs','job-retention.mjs','launcher-logs.mjs','launch.mjs'])fs.copyFileSync(path.join(here,name),path.join(install,name));
 fs.symlinkSync(path.join(here,'node_modules'),path.join(install,'node_modules'),'junction');
 const start=spawnSync(process.execPath,[path.join(install,'start.mjs')],{encoding:'utf8',timeout:15000,windowsHide:true,env:{...process.env,CHATGPT_BRIDGE_PORT:'0'}});
 assert.equal(start.status,1,start.error?.message||start.stdout+start.stderr);assert.match(start.stdout+start.stderr,/FATAL: required bridge file is missing/);
 console.log('PASS isolated launcher fails closed with missing prerequisites');
 fs.unlinkSync(path.join(install,'node_modules'));
}finally{
 if(client){for(const id of active){try{await client.callTool({name:'job_stop',arguments:{job_id:id}});}catch{}}await client.close();}
 if(server)await new Promise(r=>server.close(r));
 fs.rmSync(root,{recursive:true,force:true});
}
