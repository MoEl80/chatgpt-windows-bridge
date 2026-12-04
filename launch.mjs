// Scheduled task entry point: keep server output bounded without locking its log
// open from cmd.exe. The absolute launcher path identifies this task's tree
// to setup/restart scripts.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import {spawn} from 'node:child_process';
import {pipeRotatingLog} from './launcher-logs.mjs';
import {appendRotatingLog} from './job-retention.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const state=path.join(here,'.state');
fs.mkdirSync(state,{recursive:true});
const file=path.join(state,'server.log');
const child=spawn(process.execPath,[path.join(here,'start.mjs')],{cwd:here,windowsHide:true,stdio:['ignore','pipe','pipe']});
const logs=pipeRotatingLog(child,file);
child.on('error',e=>{
 appendRotatingLog(file,new Date().toISOString()+' launcher spawn error: '+e.message+'\n');
 process.exitCode=1;
});
child.on('close',code=>{
 if(logs.failed)console.error('server log write failed');
 process.exitCode=code??1;
});
const stop=()=>{
 if(!child.pid)return;
 const killer=spawn('taskkill.exe',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'});
 killer.on('error',()=>{try{child.kill();}catch{}});
};
process.once('SIGINT',stop);
process.once('SIGTERM',stop);
