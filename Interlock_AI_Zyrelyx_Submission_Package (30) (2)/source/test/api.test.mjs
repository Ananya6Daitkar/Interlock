import test from 'node:test';import assert from 'node:assert/strict';
import {handleAPI} from '../runtime/api.js';
test('server compare endpoint executes isolated tool gateways and returns real traces',async()=>{
 const response=await handleAPI(new Request('http://local/api/compare',{method:'POST',body:JSON.stringify({scenarioId:'double-resolution',mode:'policy'})}));
 assert.equal(response.status,200);const r=await response.json();assert.equal(r.baseline.final['resolution:A'],2);assert.equal(r.protected.final['resolution:A'],1);assert(r.baseline.events.length>0);assert(r.protected.events.length>0);assert(r.proof.verified);
});
test('model mode requires configured secret',async()=>{
 const r=await handleAPI(new Request('http://local/api/compare',{method:'POST',body:JSON.stringify({scenarioId:'double-resolution',mode:'llm'})}));
 assert.equal(r.status,400);
});

const TEST_ONLY_KEY='gsk_test_only_placeholder_123456789';
const connectReq=(key,headers={})=>new Request('http://local/api/groq/connect',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify({key})});
test('temporary Groq connection verifies model access without returning or storing the key',async()=>{
 let called=0;const env={};const r=await handleAPI(connectReq(TEST_ONLY_KEY),env,{fetcher:async(url,opts)=>{called++;assert.equal(url,'https://api.groq.com/openai/v1/models');assert.equal(opts.headers.Authorization,'Bearer '+TEST_ONLY_KEY);return Response.json({data:[{id:'openai/gpt-oss-20b',active:true}]});}});
 assert.equal(r.status,200);const text=await r.text();assert(!text.includes(TEST_ONLY_KEY));assert.deepEqual(JSON.parse(text),{connected:true,model:'openai/gpt-oss-20b',source:'session'});assert.equal(called,1);assert(!env.GROQ_API_KEY);
 const health=await handleAPI(new Request('http://local/api/health'),env);assert.equal((await health.json()).modelConfigured,false);
});
test('invalid, cross-site, or provider-rejected connection fails without leaking the key',async()=>{
 let called=0;const fetcher=async()=>{called++;return new Response(TEST_ONLY_KEY,{status:401});};
 const invalid=await handleAPI(connectReq('bad'),{},{fetcher});assert.equal(invalid.status,400);
 const denied=await handleAPI(connectReq(TEST_ONLY_KEY,{'Sec-Fetch-Site':'cross-site'}),{},{fetcher});assert.equal(denied.status,403);assert.equal(called,0);
 const r=await handleAPI(connectReq(TEST_ONLY_KEY),{},{fetcher});assert.equal(r.status,401);assert(!(await r.text()).includes(TEST_ONLY_KEY));assert.equal(called,1);
});
test('temporary LLM run uses the supplied key only for provider calls and emits real gateway evidence',async()=>{
 let requests=0;const env={};const r=await handleAPI(new Request('http://local/api/compare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scenarioId:'double-resolution',mode:'llm',sessionKey:TEST_ONLY_KEY})}),env,{fetcher:async(url,opts)=>{requests++;assert.equal(url,'https://api.groq.com/openai/v1/chat/completions');assert.equal(opts.headers.Authorization,'Bearer '+TEST_ONLY_KEY);assert(!opts.body.includes(TEST_ONLY_KEY));const payload=JSON.parse(opts.body),snapshot=JSON.parse(payload.messages[1].content);assert.equal(payload.tool_choice,'required');assert.equal(payload.tools.length,2);return Response.json({choices:[{message:{tool_calls:[{type:'function',function:{name:snapshot.eligible?'execute_declared_action':'decline_declared_action',arguments:JSON.stringify({reason:'Stub provider decision'})}}]}}]});}});
 assert.equal(r.status,200);const txt=await r.text();assert(!txt.includes(TEST_ONLY_KEY));const data=JSON.parse(txt);assert.equal(requests,6);assert.equal(data.baseline.committed,3);assert.equal(data.protected.committed,2);assert.equal(data.protected.violations.length,0);assert(data.protected.decisions.every(d=>d.source==='groq'));assert(!env.GROQ_API_KEY);
});
test('provider connection failure returns a safe error without reflecting a credential',async()=>{
 const r=await handleAPI(connectReq(TEST_ONLY_KEY),{},{fetcher:async()=>{throw Error(TEST_ONLY_KEY);}});assert.equal(r.status,502);assert(!(await r.text()).includes(TEST_ONLY_KEY));
});
test('public LLM use requires the visitor key; a server secret never funds public calls',async()=>{
 const r=await handleAPI(new Request('http://local/api/compare',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scenarioId:'double-resolution',mode:'llm'})}),{INTERLOCK_PUBLIC:'1',GROQ_API_KEY:TEST_ONLY_KEY},{fetcher:async()=>{throw Error('unexpected call')}});assert.equal(r.status,400);
});
test('external read-only catalog becomes a validated scenario; no outgoing write',async()=>{
 const r=await handleAPI(new Request('http://local/api/catalog'),{},{fetcher:async(url,opts)=>{assert.equal(url,'https://dummyjson.com/products/1');assert.equal(opts.method,'GET');return Response.json({id:1,title:'Test product',stock:9});}});assert.equal(r.status,200);const p=await r.json();assert.equal(p.scenario.rules[0].max,9);assert.equal(p.scenario.agents[0].effects['stock:PRODUCT1'],5);assert.equal(p.catalog.stock,9);
});
