import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {JobRetention, openJobLog, appendRotatingLog} from './job-retention.mjs';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bridge-retention-'));
try {
 const jobs=new Map(),r=new JobRetention(jobs,{maxActive:2,maxCompleted:2,completedChars:3});
 for(let i=1;i<=2;i++){r.beforeStart();jobs.set(String(i),{out:'abcdef',done:false});}
 assert.throws(()=>r.beforeStart(),/active job limit/);
 for(let i=1;i<=2;i++){const j=jobs.get(String(i));j.done=true;j.ended=i;j.dropped=0;r.finish(j);assert.equal(j.out,'def');assert.equal(j.dropped,3);}
 r.beforeStart();const j={out:'abcdef',done:true,ended:3,dropped:0};jobs.set('3',j);r.finish(j);
 assert.deepEqual([...jobs.keys()],['2','3']);
 console.log('PASS active jobs, completed job eviction and output offsets');
 const f=path.join(dir,'j123.log'),log=openJobLog(f,8);
 log.write('1234');log.write('5678');log.write('overflow');log.close();
 assert.equal(fs.readFileSync(f,'utf8'),'12345678');assert.equal(log.truncated,true);assert.equal(log.error,null);
 const bad=openJobLog(path.join(dir,'missing','bad.log'),8);bad.write('hi');bad.close();assert.ok(bad.error);
 console.log('PASS job log cap and failure isolation');
 for(let i=0;i<10;i++)appendRotatingLog(path.join(dir,'calls.log'),'abcd\n',{maxBytes:10,backups:2});
 assert.ok(fs.readdirSync(dir).filter(x=>x.startsWith('calls.log')).length<=3);
 for(const name of fs.readdirSync(dir).filter(x=>x.startsWith('calls.log')))assert.ok(fs.statSync(path.join(dir,name)).size<=10);
 assert.equal(fs.readFileSync(path.join(dir,'calls.log'),'utf8').slice(-5),'abcd\n');
 console.log('PASS bounded rotating audit log');
 fs.writeFileSync(path.join(dir,'unrelated.txt'),'keep');
 for(let i=0;i<5;i++)fs.writeFileSync(path.join(dir,'j'+(100+i)+'.log'),'fixture');
 r.pruneLogs(dir,2,new Set(['j100.log']));
 const names=fs.readdirSync(dir);assert.ok(names.includes('unrelated.txt'));assert.ok(names.includes('j100.log'));assert.ok(names.filter(n=>/^j[0-9a-z]+\.log$/.test(n)).length<=3);
 console.log('PASS old job log retention, active and unrelated files protected');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
