// Opt-in test against OpenAI tunnel-client's isolated local dev proxy.
// No hosted tunnel, API credentials, real user files or scheduled tasks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {startHttp,loadConfig} from './server.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const exe=path.join(here,'tunnel','tunnel-client.exe');
if(!fs.existsSync(exe))throw Error('Run setup.ps1 -DownloadOnly first');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'cgb-local-tunnel-'));
const root=path.join(temp,'allowed');fs.mkdirSync(root);
const token=crypto.randomBytes(32).toString('base64url');
const key=crypto.randomBytes(32).toString('base64url');
const keyPath=path.join(temp,'bridge-key');fs.writeFileSync(keyPath,key);
const urlFile=path.join(temp,'proxy.json');
const profile=path.join(temp,'fixture.yaml');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let server,proxy,client,closed,diagnostics='';
try{
 fs.writeFileSync(path.join(root,'fixture.txt'),'isolated tunnel proof');
 server=await startHttp({port:0,token,bridgeKey:key,config:loadConfig({mode:'read',roots:[root],cwd:root})});
 const target='http://127.0.0.1:'+server.address().port+'/'+token+'/mcp';
 fs.writeFileSync(profile,[
 'config_version: 1','mcp:','  server_urls:','    - channel: main','      url: '+JSON.stringify(target),
 '  extra_headers:','    X-Bridge-Key: '+JSON.stringify('file:'+keyPath.replaceAll('\\','/'))
 ].join('\n')+'\n');
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!/^(OPENAI_|CONTROL_PLANE_|TUNNEL_CLIENT_|MCP_|HEALTH_|HARPOON_|CLOUDFLARED_)/i.test(k)));
 proxy=spawn(exe,['dev','proxy','--profile-file',profile,'--listen','127.0.0.1:0','--duration','60s','--readiness-timeout','20s','--url-file',urlFile],{cwd:temp,env,stdio:['ignore','pipe','pipe'],windowsHide:true});
 closed=once(proxy,'close');
 for(const stream of [proxy.stdout,proxy.stderr])stream.on('data',b=>{diagnostics=(diagnostics+b.toString()).slice(-8000);});
 for(let i=0;i<100&&!fs.existsSync(urlFile);i++){if(proxy.exitCode!==null)break;await sleep(250);}
 assert.ok(fs.existsSync(urlFile),'local proxy did not become ready; exit='+proxy.exitCode);
 const data=JSON.parse(fs.readFileSync(urlFile,'utf8'));
 const candidate=Object.entries(data).find(([k,v])=>/mcp.*url|url.*mcp/i.test(k)&&typeof v==='string')?.[1]??data.url??data.endpoint;
 assert.ok(candidate,'unexpected connection metadata keys: '+Object.keys(data).join(','));
 const url=new URL(candidate);assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname));
 client=new Client({name:'bridge-tunnel-fixture',version:'1'});
 await client.connect(new StreamableHTTPClientTransport(url));
 const tools=(await client.listTools()).tools.map(t=>t.name).sort();
 assert.deepEqual(tools,['list_dir','read_file']);
 const r=await client.callTool({name:'read_file',arguments:{path:path.join(root,'fixture.txt')}});
 assert.ok(!r.isError);assert.match(r.content[0].text,/isolated tunnel proof/);
 assert.equal((await fetch(target,{method:'POST'})).status,401);
 console.log('PASS official local tunnel proxy, MCP discovery, read-only tools, authenticated header forwarding and fixture read');
} catch(e){
 // Fixture tokens are disposable but still avoid printing them.
 console.error(diagnostics.split(token).join('<fixture-token>').split(key).join('<fixture-key>'));
 throw e;
}finally{
 if(client)await client.close().catch(()=>{});
 if(proxy&&proxy.exitCode===null){proxy.kill();await closed.catch(()=>{});}
 if(server)await new Promise(r=>server.close(r));
 fs.rmSync(temp,{recursive:true,force:true});
}
