import test from 'node:test';import assert from 'node:assert/strict';
import {SCENARIOS,noGuard} from '../web/engine.js';
import {compareAgents, ToolGateway, modelDecision} from '../runtime/gateway.js';
test('live gateway: stale concurrent reads double-resolve; scoped lock safely resolves both independent orders',async()=>{
 const r=await compareAgents(SCENARIOS[0]);
 assert.equal(r.baseline.final['resolution:A'],2);
 assert.equal(r.protected.final['resolution:A'],1);
 assert.equal(r.protected.final['resolution:B'],1);
 assert.equal(r.protected.violations.length,0);assert.equal(r.protected.blocked,1);
 assert.equal(r.protected.sha256.length,64);
});
test('all actual reference executions respect selected guards',async()=>{
 for(const s of SCENARIOS){const r=await compareAgents(s);assert.equal(r.protected.violations.length,0);assert(r.proof.verified);}
});
test('agent cannot replay or steal another agent lease',async()=>{
 const g=new ToolGateway(SCENARIOS[0],noGuard());const lease=await g.read('refund');
 assert.throws(()=>g.commit('replace',lease.lease,{action:'execute'}));
 g.commit('refund',lease.lease,{action:'execute',reason:'Valid'});
 assert.throws(()=>g.commit('refund',lease.lease,{action:'execute'}));
});
test('agent failure releases lock and does not execute effects',async()=>{
 const r=await compareAgents(SCENARIOS[0],{decisionFn:async s=>{if(s.agentId==='refund')throw Error('test model failure');return {action:s.allowed?'execute':'decline',reason:'test policy',source:'test'}}});
 assert.equal(r.protected.aborted,1);assert.equal(r.protected.violations.length,0);assert.equal(r.protected.final['resolution:A'],1);
});
test('model adapter validates and fails closed on malformed response without making an external call',async()=>{
 const s={tool:'test',state:{x:0},effects:{x:1},rules:[{key:'x',max:1}],allowed:true};
 const fake=async()=>new Response(JSON.stringify({choices:[{message:{content:'{"action":"delete","reason":"bad"}'}}]}),{status:200});
 await assert.rejects(modelDecision(s,{GROQ_API_KEY:'test-not-real'},{fetcher:fake}));
});
test('native tool-call adapter rejects unknown, multiple, or injected arguments',async()=>{
 const snapshot={tool:'inventory.reserve',state:{x:0},effects:{x:1},rules:[{key:'x',max:1}],allowed:true};
 const call=(name,args)=>({type:'function',function:{name,arguments:JSON.stringify(args)}});
 for(const tool_calls of [[call('unregistered_tool',{reason:'bad'})],[call('execute_declared_action',{reason:'bad',amount:999})],[call('execute_declared_action',{reason:'first'}),call('decline_declared_action',{reason:'second'})]]){
  await assert.rejects(modelDecision(snapshot,{GROQ_API_KEY:'test-not-real'},{fetcher:async()=>Response.json({choices:[{message:{tool_calls}}]})}),/schema validation/);
 }
});
