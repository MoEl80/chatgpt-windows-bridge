import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {pipeRotatingLog} from './launcher-logs.mjs';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cgb-launcher-'));
try{
 const file=path.join(dir,'tunnel.log');
 // Multiple writes across stderr/stdout, UTF-8 split across pipe writes.
 const child=spawn(process.execPath,['-e',"const b=Buffer.from('unicode:\\u0634'); process.stdout.write(b.subarray(0,b.length-1)); setTimeout(()=>{process.stdout.write(b.subarray(b.length-1));process.stderr.write('ERR_MARKER');},30);setTimeout(()=>process.stdout.write('TAIL_MARKER'),60);"],{stdio:['ignore','pipe','pipe']});
 const logs=pipeRotatingLog(child,file,{maxBytes:1024,backups:2});
 const [code]=await once(child,'close');assert.equal(code,0);assert.equal(logs.failed,false);
 const text=fs.readFileSync(file,'utf8');assert.match(text,/unicode:\u0634/);assert.match(text,/ERR_MARKER/);assert.match(text,/TAIL_MARKER/);
 console.log('PASS launcher pipes stdout/stderr and split UTF-8');
 const rotate=spawn(process.execPath,['-e',"let n=0;const timer=setInterval(()=>{process.stdout.write('a'.repeat(512));if(++n===12){clearInterval(timer);process.stdout.write('END');}},20);"],{stdio:['ignore','pipe','pipe']});
 const rotated=pipeRotatingLog(rotate,file,{maxBytes:1024,backups:2});
 assert.equal((await once(rotate,'close'))[0],0);assert.equal(rotated.failed,false);
 const names=fs.readdirSync(dir);assert.ok(names.length<=3);assert.ok(names.length>1);
 for(const name of names)assert.ok(fs.statSync(path.join(dir,name)).size<=1024);
 assert.match(fs.readFileSync(file,'utf8'),/END/);
 console.log('PASS launcher log rotation and tail preservation');
 const bad=spawn(process.execPath,['-e',"process.stdout.write('fixture')"],{stdio:['ignore','pipe','pipe']});
 const failed=pipeRotatingLog(bad,path.join(dir,'missing','log.txt'));
 assert.equal((await once(bad,'close'))[0],0);assert.equal(failed.failed,true);
 console.log('PASS inaccessible launcher logs do not crash child');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
