import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {LocalD1} from '../runtime/local-d1.mjs';
import {DurableStore,DurableGateway} from '../runtime/durable.js';
import {handleAPI} from '../runtime/api.js';
import {SCENARIOS,synthesize} from '../web/engine.js';
import {interlockClient} from '../web/sdk.js';
const request=(path,body)=>new Request('http://local'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
test('independent HTTP clients enforce scoped credentials and exact commit replay',async()=>{
 const db=new LocalD1(),env={DB:db,INTERLOCK_PUBLIC:'1'};
 const server=createServer(async(req,res)=>{try{const parts=[];for await(const part of req)parts.push(part);const out=await handleAPI(new Request('http://local'+req.url,{method:req.method,headers:req.headers,body:Buffer.concat(parts)}),env);res.writeHead(out.status,Object.fromEntries(out.headers));res.end(await out.text());}catch{res.writeHead(500).end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const api=interlockClient('http://127.0.0.1:'+server.address().port),workspace=await api.createWorkspace('double-resolution');
  const stored=db.raw.prepare('SELECT token_hash FROM interlock_clients').all();assert.equal(stored.length,4);assert(stored.every(x=>x.token_hash!==workspace.controller&&!workspace.agents.some(a=>a.credential===x.token_hash)));
  for(const [credential,agentId,action,status] of [[workspace.controller,undefined,'read',403],[workspace.agents[0].credential,workspace.agents[1].id,'read',403],['0'.repeat(64),undefined,'inspect',401],[workspace.agents[0].credential,undefined,'inspect',403]]){
   assert.equal((await handleAPI(request('/api/client/step',{credential,agentId,action}),env)).status,status);
  }
  const clients=workspace.agents.map(a=>api.agentClient(a));const outcomes=await Promise.all(clients.map(async client=>{const s=await client.read();await client.decide(s.lease,'execute');const out=await client.commit(s.lease);return {s,out};}));
  assert.equal(outcomes.filter(x=>x.out.event.accepted).length,2);
  const idx=outcomes.findIndex(x=>x.out.event.accepted),result=outcomes[idx];const repeated=await Promise.all([clients[idx].commit(result.s.lease),clients[idx].commit(result.s.lease)]);assert(repeated.every(x=>x.replayed&&x.event.sequence===result.out.event.sequence));
  const report=await api.inspect(workspace.controller);assert.equal(report.violations.length,0);assert.equal(report.state['resolution:A'],1);assert.equal(report.state['resolution:B'],1);assert.equal(report.events.filter(e=>e.kind==='commit'&&e.accepted).length,2);assert(!JSON.stringify(report).includes(workspace.controller));assert(!JSON.stringify(report).includes(result.s.lease));
 }finally{await new Promise(r=>server.close(r));db.close();}
});
test('expired agent task can resume after coordinator recreation but old lease is rejected',async()=>{
 const db=new LocalD1();let now=1000000;const store=new DurableStore(db,{clock:()=>now}),s=SCENARIOS[0];
 try{
  const g=await DurableGateway.open(store,s,synthesize(s).selected.guard,{guarded:true,leaseMs:50});
  const original=await g.read('refund');await g.decide('refund',original.lease,{action:'execute',source:'test',reason:'first attempt'});
  now+=51;
  const restored=await DurableGateway.reopen(new DurableStore(db,{clock:()=>now}),g.runId);
  const contender=await restored.read('replace');await restored.decide('replace',contender.lease,{action:'execute',source:'test'});assert((await restored.commit('replace',contender.lease)).accepted);
  await restored.retry('refund');const retry=await restored.read('refund');assert(!retry.allowed);assert.notEqual(retry.lease,original.lease);
  await assert.rejects(()=>restored.commit('refund',original.lease),/Expired/);
  await restored.decide('refund',retry.lease,{action:'execute',source:'test'});assert.equal((await restored.commit('refund',retry.lease)).accepted,false);
  const view=await restored.inspect();assert.equal(view.violations.length,0);assert.equal(view.agents.find(x=>x.id==='refund').attempt,2);
 }finally{db.close();}
});
