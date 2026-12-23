import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {spawn} from 'node:child_process';import {randomBytes,randomUUID} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';
import {LocalD1} from '../runtime/local-d1.mjs';import {handleAPI} from '../runtime/api.js';
const post=(path,b,headers={})=>new Request('http://local'+path,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(b)});
async function childTool(token,dbPath){
 const child=spawn(process.execPath,['staging/server.mjs'],{env:{...process.env,STAGING_PORT:'0',STAGING_TOOL_TOKEN:token,STAGING_DB_PATH:dbPath},stdio:['ignore','pipe','pipe']});
 const origin=await new Promise((resolve,reject)=>{let text='';const timeout=setTimeout(()=>{child.kill();reject(Error('Staging start timed out.'));},5000);child.stdout.on('data',part=>{text+=part;const match=text.match(/http:\/\/127\.0\.0\.1:\d+/);if(match){clearTimeout(timeout);resolve(match[0]);}});child.once('exit',code=>{clearTimeout(timeout);reject(Error('Staging process exited '+code));});});
 return {origin,close:()=>new Promise(resolve=>{if(child.exitCode!==null)return resolve();child.once('exit',resolve);child.kill('SIGTERM');})};
}
test('separate authenticated tool: persisted outbox survives gateway and tool restart after lost acknowledgement',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'interlock-stage-')),stagePath=join(dir,'tool.sqlite'),gatewayPath=join(dir,'gateway.sqlite'),token=randomBytes(32).toString('hex');
 let tool,db;
 try{
  tool=await childTool(token,stagePath);db=new LocalD1(gatewayPath);
  const env=()=>({DB:db,STAGING_TOOL_TOKEN:token,STAGING_TOOL_ORIGIN:tool.origin});
  assert.equal((await fetch(tool.origin+'/v1/deliver',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,401);
  const start=await handleAPI(post('/api/staging/start',{}),env());assert.equal(start.status,201);const first=await start.json();
  assert.equal(first.injected,'ack-lost');assert.equal(first.report.outbox.length,2);assert.equal(first.report.outbox.filter(x=>x.status==='pending').length,2);assert.equal(first.report.violations.length,0);
  {const ledger=new DatabaseSync(stagePath,{readOnly:true});assert.equal(ledger.prepare('SELECT count(*) AS n FROM staging_deliveries').get().n,1);ledger.close();}
  db.close();db=null;await tool.close();tool=await childTool(token,stagePath);db=new LocalD1(gatewayPath);
  const resume=await handleAPI(post('/api/staging/resume',{controller:first.controller}),env());assert.equal(resume.status,200);const done=await resume.json();
  assert.equal(done.report.outbox.filter(x=>x.status==='delivered').length,2);assert.equal(done.report.outbox.filter(x=>x.replayed).length,1);assert.equal(done.report.violations.length,0);
  const repeated=await handleAPI(post('/api/staging/resume',{controller:first.controller}),env());assert.equal((await repeated.json()).report.outbox.filter(x=>x.status==='delivered').length,2);
  const ledger=new DatabaseSync(stagePath,{readOnly:true});assert.equal(ledger.prepare('SELECT count(*) AS n FROM staging_deliveries').get().n,2);assert.equal(ledger.prepare('SELECT count(DISTINCT resource) AS n FROM staging_deliveries').get().n,2);ledger.close();
  assert.equal((await handleAPI(post('/api/staging/resume',{controller:'0'.repeat(64)}),env())).status,401);
  const delivered=done.report.outbox[0],body={deliveryId:delivered.deliveryId,runId:delivered.runId,sequence:delivered.sequence,agentId:delivered.agentId,tool:delivered.tool,resource:delivered.resource,amount:1};
  const call=b=>fetch(tool.origin+'/v1/deliver',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(b)});
  assert.equal((await call({...body,amount:5})).status,400);
  const replay=await (await call(body)).json();assert(replay.replayed);
  const target=done.report.outbox.find(x=>x.resource==='resolution:A'),alternative=target.agentId==='refund'?'replace':'refund';
  const conflict={deliveryId:target.runId+':99',runId:target.runId,sequence:99,agentId:alternative,tool:alternative==='refund'?'payments.issue_refund':'shipping.create_replacement',resource:'resolution:A',amount:1};
  assert.equal((await call(conflict)).status,409);
 }finally{if(db)db.close();if(tool)await tool.close();await rm(dir,{recursive:true,force:true});}
});
test('public staging API fails closed when service is unconfigured or points to HTTP',async()=>{
 const db=new LocalD1();try{assert.equal((await handleAPI(post('/api/staging/start',{}),{DB:db,INTERLOCK_PUBLIC:'1'})).status,503);assert.equal((await handleAPI(post('/api/staging/start',{}),{DB:db,INTERLOCK_PUBLIC:'1',STAGING_TOOL_ORIGIN:'http://127.0.0.1:1',STAGING_TOOL_TOKEN:'a'.repeat(64)})).status,503);}finally{db.close();}
});
test('bounded streaming JSON rejects oversized and cross-site request bodies before processing',async()=>{
 const db=new LocalD1();try{
  for(const path of ['/api/compare','/api/client/workspace','/api/groq/connect']){
   const r=await handleAPI(post(path,{oversized:'x'.repeat(40000)}),{DB:db});assert.equal(r.status,400);
   const cross=await handleAPI(post(path,{}, {'sec-fetch-site':'cross-site'}),{DB:db});assert.equal(cross.status,403);
  }
 }finally{db.close();}
});
