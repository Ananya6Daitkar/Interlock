import {SCENARIOS,noGuard,globalGuard,synthesize} from '../web/engine.js';
import {runDurableAgents} from './durable.js';
import {policyDecision} from './gateway.js';
import {readBoundedJSON} from './requests.js';
const smokeJSON=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function handleSmoke(request,store){
 if(!store)return smokeJSON({error:'Durable storage unavailable.'},503);
 if(request.method!=='POST'||request.headers.get('sec-fetch-site')==='cross-site'||!request.headers.get('content-type')?.startsWith('application/json'))return smokeJSON({error:'Only same-site JSON POST accepted.'},403);
 let b;try{b=await readBoundedJSON(request,256);}catch{return smokeJSON({error:'Invalid smoke-test request.'},400);}
 if(!['baseline','global','scoped'].includes(b.strategy))return smokeJSON({error:'Choose a supported fixed strategy.'},400);
 try{
  if(!await store.allow(request,'smoke',18))return smokeJSON({error:'Smoke-test rate limit reached. Wait a minute.'},429);
  const scenario=SCENARIOS[0],proof=synthesize(scenario);
  if(proof.status!=='verified')return smokeJSON({error:'No verified guard.'},400);
  const guard=b.strategy==='baseline'?noGuard():b.strategy==='global'?globalGuard():proof.selected.guard;
  const result=await runDurableAgents(scenario,guard,{store,guarded:b.strategy!=='baseline',decisionFn:async snapshot=>{await new Promise(r=>setTimeout(r,20));return policyDecision(snapshot);}});
  return smokeJSON({strategy:b.strategy,runId:result.runId,elapsedMs:result.elapsedMs,committed:result.committed,aborted:result.aborted,violations:result.violations.length,sha256:result.sha256,boundary:'Fixed synthetic order fixture and 20 ms policy delay; no real business effects.'});
 }catch{return smokeJSON({error:'Run did not complete.'},503);}
}
