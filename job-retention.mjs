import fs from 'node:fs';
import path from 'node:path';

// Bound active jobs and completed in-memory results independently.
export class JobRetention {
 constructor(jobs,{maxActive=8,maxCompleted=32,completedChars=256000}={}){
  this.jobs=jobs;this.maxActive=maxActive;this.maxCompleted=maxCompleted;this.completedChars=completedChars;
 }
 beforeStart(){
  if([...this.jobs.values()].filter(j=>!j.done).length>=this.maxActive)throw Error('active job limit reached; finish or stop an existing job');
 }
 finish(job){
  const cut=Math.max(0,job.out.length-this.completedChars);
  if(cut){job.out=job.out.slice(cut);job.dropped+=cut;}
  const done=[...this.jobs.entries()].filter(([,j])=>j.done).sort((a,b)=>a[1].ended-b[1].ended);
  while(done.length>this.maxCompleted)this.jobs.delete(done.shift()[0]);
 }
 pruneLogs(dir,keep=64,active=new Set()){
  try{
   const files=fs.readdirSync(dir).filter(n=>/^j[0-9a-z]+\.log$/.test(n)&&!active.has(n))
    .map(n=>{try{const s=fs.lstatSync(path.join(dir,n));return s.isFile()&&!s.isSymbolicLink()?{n,t:s.mtimeMs}:null;}catch{return null;}})
    .filter(Boolean).sort((a,b)=>b.t-a.t||b.n.localeCompare(a.n));
   for(const {n} of files.slice(keep)){try{fs.unlinkSync(path.join(dir,n));}catch{}}
  }catch{}
 }
}

// Synchronous, bounded writes avoid accumulating a stream queue when disk is slow.
// An inaccessible/full disk must not crash the bridge or misreport command success.
export function openJobLog(file,maxBytes=8*1024*1024){
 let fd=null,bytes=0,error=null,truncated=false;
 try{fd=fs.openSync(file,'wx');}catch(e){error=e.message;}
 function close(){if(fd!==null){try{fs.closeSync(fd);}catch(e){error??=e.message;}fd=null;}}
 return {
  get error(){return error;},get truncated(){return truncated;},
  write(s){
   if(error||truncated||fd===null)return;
   const b=Buffer.from(s,'utf8');
   if(bytes+b.length>maxBytes){truncated=true;return;}
   try{let off=0;while(off<b.length){const n=fs.writeSync(fd,b,off,b.length-off);if(n<=0)throw Error('short log write');off+=n;bytes+=n;}}
   catch(e){error=e.message;close();}
  },close
 };
}

export function appendRotatingLog(file,line,{maxBytes=5*1024*1024,backups=2}={}){
 try{
  const b=Buffer.from(line,'utf8');
  if(b.length>maxBytes)return false;
  if(fs.existsSync(file)&&fs.statSync(file).size+b.length>maxBytes){
   if(backups===0)fs.unlinkSync(file);
   else{
    fs.rmSync(file+'.'+backups,{force:true});
    for(let i=backups-1;i>=1;i--)if(fs.existsSync(file+'.'+i))fs.renameSync(file+'.'+i,file+'.'+(i+1));
    fs.renameSync(file,file+'.1');
   }
  }
  fs.appendFileSync(file,b);return true;
 }catch{return false;}
}
