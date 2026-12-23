import {SCENARIOS,validateScenario,synthesize,guardName} from '../web/engine.js';
import {DurableGateway} from './durable.js';
import {readBoundedJSON} from './requests.js';
const clientReply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const isHexToken=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t);
const isLease=t=>typeof t==='string'&&/^[a-f0-9-]{36}$/i.test(t);
// Each new workspace is an isolated synthetic dataset. Clients cannot register
// arbitrary URLs or cause real payment/shipping actions. Each agent has its own
// high-entropy bearer capability and can only operate its declared tool.
export async function handleClientAPI(request,store){
 if(!store)return clientReply({error:'Durable coordination unavailable.'},503);
 if(request.method!=='POST'||request.headers.get('sec-fetch-site')==='cross-site'||!request.headers.get('content-type')?.startsWith('application/json'))return clientReply({error:'Only same-site JSON POST requests are supported.'},403);
 let b;try{b=await readBoundedJSON(request,32768);}catch{return clientReply({error:'Invalid client request.'},400);}
 if(!b||typeof b!=='object')return clientReply({error:'Invalid client request.'},400);
 const path=new URL(request.url).pathname;
 if(path==='/api/client/workspace'){
  if(!await store.allow(request,'workspace',8))return clientReply({error:'Workspace creation rate limit reached.'},429);
  await store.prune();
  const raw=b.scenario??SCENARIOS.find(s=>s.id===b.scenarioId);if(!raw)return clientReply({error:'Unknown scenario.'},404);
  try{const scenario=validateScenario(raw),proof=synthesize(scenario);if(proof.status!=='verified')return clientReply({error:'No verified safeguard.'},400);
   const faultMode=b.faultMode===true,g=await DurableGateway.open(store,scenario,proof.selected.guard,{guarded:true,mode:'external-client',leaseMs:faultMode?2500:45000,waitMs:faultMode?15000:55000});
   const controller=await store.grant(g.runId,'controller'),agents=await Promise.all(scenario.agents.map(async a=>({id:a.id,name:a.name,tool:a.tool,credential:await store.grant(g.runId,'agent',a.id)})));
   return clientReply({workspaceId:g.runId,controller,agents,guard:guardName(proof.selected.guard),leaseMs:faultMode?2500:45000,expiresIn:'24 hours',boundary:'Synthetic sandbox, no external business writes.'},201);
  }catch{return clientReply({error:'Unable to create a verified workspace.'},400);}
 }
 if(path!=='/api/client/step')return clientReply({error:'Unknown client route.'},404);
 if(!isHexToken(b.credential))return clientReply({error:'Invalid or expired client capability.'},401);
 const permission=await store.authorize(b.credential);if(!permission)return clientReply({error:'Invalid or expired client capability.'},401);
 if(b.agentId&&b.agentId!==permission.agent_id)return clientReply({error:'Capability cannot act for another agent.'},403);
 if(!await store.allow(request,'client-step',120))return clientReply({error:'Client request limit reached.'},429);
 try{
  const gateway=await DurableGateway.reopen(store,permission.run_id),agent=permission.agent_id;
  if(b.action==='inspect')return permission.role==='controller'?clientReply(await gateway.inspect()):clientReply({error:'Only the controller can inspect the workspace.'},403);
  if(permission.role!=='agent')return clientReply({error:'Controller cannot execute agent actions.'},403);
  switch(b.action){
   case 'read':return clientReply(await gateway.read(agent));
   case 'retry':await gateway.retry(agent);return clientReply({retryQueued:true});
   case 'decide':{
    if(!isLease(b.lease)||!['execute','decline'].includes(b.decision))return clientReply({error:'Invalid lease or decision.'},400);
    await gateway.decide(agent,b.lease,{action:b.decision,source:'external-client',reason:'Client requested '+b.decision+' for its declared tool.'});return clientReply({decisionRecorded:true});
   }
   case 'commit':{
    if(!isLease(b.lease))return clientReply({error:'Invalid lease.'},400);
    const existing=await gateway.outcome(agent,b.lease);if(existing)return clientReply({event:existing,replayed:true});
    try{return clientReply({event:await gateway.commit(agent,b.lease),replayed:false});}
    catch(e){const outcome=await gateway.outcome(agent,b.lease);if(outcome)return clientReply({event:outcome,replayed:true});throw e;}
   }
   case 'abort':if(!isLease(b.lease))return clientReply({error:'Invalid lease.'},400);return clientReply({aborted:await gateway.abort(agent,b.lease,'Client cancelled declared action.')});
   default:return clientReply({error:'Unsupported capability action.'},400);
  }
 }catch{return clientReply({error:'Action rejected. Lease expired, already used, contested, or not authorized.'},409);}
}
