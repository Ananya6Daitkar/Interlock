import {SCENARIOS,synthesize} from '../web/engine.js';
import {DurableGateway,runDurableAgents} from './durable.js';
import {policyDecision} from './gateway.js';
import {readBoundedJSON} from './requests.js';
const stageJSON=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
export function stagingConfigured(env){
 try{const url=new URL(env.STAGING_TOOL_ORIGIN);return (url.protocol==='https:'||(env.INTERLOCK_PUBLIC!=='1'&&url.protocol==='http:'&&url.hostname==='127.0.0.1'))&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash&&/^[a-f0-9]{64}$/.test(env.STAGING_TOOL_TOKEN??'');}catch{return false;}
}
export async function deliverStaging(gateway,item,env,{fetcher=fetch,dropAck=false}={}){
 const owned=await gateway.beginDelivery(item.deliveryId);if(!owned)return {status:'unchanged'};
 const {deliveryId,runId,sequence,agentId,tool,resource,amount}=owned;
 try{
  const headers={'Content-Type':'application/json',Authorization:'Bearer '+env.STAGING_TOOL_TOKEN};
  if(env.STAGING_PLATFORM_TOKEN)headers['OAI-Sites-Authorization']='Bearer '+env.STAGING_PLATFORM_TOKEN;
  const response=await fetcher(new URL('/v1/deliver',env.STAGING_TOOL_ORIGIN),{method:'POST',headers,body:JSON.stringify({deliveryId,runId,sequence,agentId,tool,resource,amount}),redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('Tool did not confirm operation.');
  const proof=await response.json();
  if(proof.deliveryId!==deliveryId||proof.runId!==runId||proof.agentId!==agentId||proof.resource!==resource||proof.amount!==amount||proof.service!=='interlock-private-staging'||typeof proof.replayed!=='boolean'||!Number.isSafeInteger(proof.appliedAt))throw Error('Tool receipt invalid.');
  if(dropAck){await gateway.noteDelivery(deliveryId,'Injected acknowledgement loss after confirmed staging apply');return {status:'ack-lost',replayed:proof.replayed};}
  await gateway.acknowledgeDelivery(deliveryId,proof);return {status:'delivered',replayed:proof.replayed};
 }catch{await gateway.noteDelivery(deliveryId,'Tool response unavailable or invalid; delivery still pending');return {status:'pending'};}
}
export async function handleStagingAPI(request,store,env,{fetcher=fetch}={}){
 const path=new URL(request.url).pathname;
 if(path==='/api/staging/status'&&request.method==='GET')return stageJSON({configured:stagingConfigured(env)&&Boolean(store),boundary:'Separate authenticated synthetic tool; no payment or shipment execution.'});
 if(!stagingConfigured(env)||!store)return stageJSON({error:'Separate staging tool is not configured. See the reproducible local integration report.'},503);
 if(request.method!=='POST'||request.headers.get('sec-fetch-site')==='cross-site'||!request.headers.get('content-type')?.startsWith('application/json'))return stageJSON({error:'Only same-site JSON POST accepted.'},403);
 let body;try{body=await readBoundedJSON(request,1024);}catch{return stageJSON({error:'Invalid staging request.'},400);}
 try{
  if(path==='/api/staging/start'){
   if(!await store.allow(request,'stage-start',4))return stageJSON({error:'Staging run rate limit reached.'},429);
   const scenario=SCENARIOS[0],proof=synthesize(scenario);
   if(proof.status!=='verified')return stageJSON({error:'No verified safeguard.'},400);
   const run=await runDurableAgents(scenario,proof.selected.guard,{store,guarded:true,mode:'staging',decisionFn:policyDecision});
   const g=await DurableGateway.reopen(store,run.runId),controller=await store.grant(run.runId,'controller');
   const snapshot=await g.outboxStatus(),first=snapshot.outbox[0];
   const injected=first?await deliverStaging(g,first,env,{fetcher,dropAck:true}):{status:'pending'};
   return stageJSON({controller,report:await g.outboxStatus(),injected:injected.status,boundary:'Separate synthetic staging service. Injected acknowledgement loss only after verified tool response.'},201);
  }
  if(path==='/api/staging/resume'){
   if(!await store.allow(request,'stage-resume',12))return stageJSON({error:'Staging replay rate limit reached.'},429);
   const auth=await store.authorize(body?.controller);
   if(auth?.role!=='controller')return stageJSON({error:'Invalid staging capability.'},401);
   const g=await DurableGateway.reopen(store,auth.run_id),status=await g.outboxStatus();
   await Promise.all(status.outbox.filter(x=>x.status==='pending').map(item=>deliverStaging(g,item,env,{fetcher})));
   return stageJSON({report:await g.outboxStatus()});
  }
  return stageJSON({error:'Unknown staging route.'},404);
 }catch{return stageJSON({error:'Staging execution unavailable. No unsupported tool was requested.'},503);}
}
