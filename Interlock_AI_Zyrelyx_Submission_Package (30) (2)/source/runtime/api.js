import {SCENARIOS,validateScenario,synthesize,noGuard} from '../web/engine.js';
import {compareAgents,modelDecision,policyDecision} from './gateway.js';
import {DurableStore,runDurableAgents} from './durable.js';
import {handleClientAPI} from './clients.js';
import {readBoundedJSON} from './requests.js';
import {handleStagingAPI} from './staging.js';
import {handleFeedback} from './feedback.js';
import {handleSmoke} from './smoke.js';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const modelName=env=>env.GROQ_MODEL||'openai/gpt-oss-20b';
const validSessionKey=key=>typeof key==='string'&&/^[A-Za-z0-9_-]{16,512}$/.test(key);
const isCrossSite=request=>request.headers.get('sec-fetch-site')==='cross-site';

// The owner-private Site boundary is enforced by Sites. Credential requests
// accept JSON only, never URL parameters. No key is persisted or returned.
export async function handleAPI(request,env={}, {fetcher=fetch}={}){
  const path=new URL(request.url).pathname;
  const publicMode=env.INTERLOCK_PUBLIC==='1';
  const hostedKey=publicMode?undefined:env.GROQ_API_KEY;
  const store=env.DB?.prepare?new DurableStore(env.DB.withSession?env.DB.withSession('first-primary'):env.DB):null;
  if(path==='/api/smoke/sample')return handleSmoke(request,store);
  if(path==='/api/feedback')return handleFeedback(request,store);
  if(path.startsWith('/api/staging/'))return handleStagingAPI(request,store,env,{fetcher});
  if(path.startsWith('/api/client/')){try{return await handleClientAPI(request,store);}catch{return json({error:'Durable client gateway unavailable; no unverified write allowed.'},503);}}
  if(path==='/api/health'&&request.method==='GET')return json({status:'online',runtime:'isolated server tool gateway',modelConfigured:Boolean(hostedKey),model:hostedKey?modelName(env):null,sessionConnection:true,durable:Boolean(store),publicMode});
  if(path==='/api/groq/connect'&&request.method==='POST'){
    if(isCrossSite(request)||!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'Only same-site JSON requests are accepted.'},403);
    let body;try{body=await readBoundedJSON(request,2048);}catch{return json({error:'Invalid connection request.'},400);}
    if(!validSessionKey(body?.key))return json({error:'Enter a valid Groq API key.'},400);
    if(store&&!await store.allow(request,'groq-connect',8))return json({error:'Too many connection attempts; try again later.'},429);
    if(hostedKey)return json({connected:true,model:modelName(env),source:'hosted'});
    try{
      const response=await fetcher('https://api.groq.com/openai/v1/models',{method:'GET',headers:{Authorization:'Bearer '+body.key},signal:AbortSignal.timeout(10000),redirect:'error'});
      if(response.status===401||response.status===403)return json({error:'Groq rejected the key. Check that the key is active and has model access.'},401);
      if(response.status===429)return json({error:'Groq is rate-limiting requests. Try again later.'},429);
      if(!response.ok)return json({error:'Groq model verification failed (HTTP '+response.status+').'},502);
      const models=await response.json();
      if(!Array.isArray(models?.data)||!models.data.some(m=>m.id===modelName(env)&&m.active!==false))return json({error:'The configured chat model is not available to this Groq project.'},422);
      return json({connected:true,model:modelName(env),source:'session'});
    }catch{return json({error:'Could not securely reach Groq. Check the provider connection and retry.'},502);}
  }
  if(path==='/api/catalog'&&request.method==='GET'){
    try{
      if(store&&!await store.allow(request,'catalog',10))return json({error:'Catalog rate limit reached; try again later.'},429);
      const response=await fetcher('https://dummyjson.com/products/1',{method:'GET',signal:AbortSignal.timeout(9000),redirect:'error'});
      if(!response.ok)return json({error:'External sandbox catalog unavailable (HTTP '+response.status+').'},502);
      const product=await response.json();
      if(product.id!==1||typeof product.title!=='string'||!Number.isSafeInteger(product.stock)||product.stock<1||product.stock>1000000)return json({error:'External sandbox returned an invalid stock record.'},502);
      const stock=product.stock,delta=Math.floor(stock/2)+1;
      const scenario=validateScenario({id:'catalog-live',name:'External catalog · '+product.title.slice(0,50),description:'Live read-only DummyJSON sample stock. Competing agents reserve more than the available quantity if stale reads are allowed; all reservation writes stay inside Interlock.',rules:[{key:'stock:PRODUCT1',label:product.title.slice(0,55)+' units reserved',max:stock,initial:0,unit:'units'},{key:'stock:TEST',label:'Independent simulated SKU',max:4,initial:0,unit:'units'}],agents:[{id:'web',name:'Web order agent',tool:'inventory.reserve',tags:{sku:'PRODUCT1',order:'A'},effects:{'stock:PRODUCT1':delta}},{id:'store',name:'Retail order agent',tool:'inventory.reserve',tags:{sku:'PRODUCT1',order:'B'},effects:{'stock:PRODUCT1':delta}},{id:'other',name:'Independent SKU agent',tool:'inventory.reserve',tags:{sku:'TEST',order:'C'},effects:{'stock:TEST':1}}]});
      const catalog={provider:'DummyJSON',endpoint:'https://dummyjson.com/products/1',product:product.title.slice(0,100),stock,retrievedAt:new Date().toISOString(),boundary:'External read only; reservations are simulated writes in Interlock.'};
      const catalogToken=store?await store.saveReceipt({kind:'catalog',scenario,catalog}):null;return json({scenario,catalog,catalogToken});
    }catch{return json({error:'Could not reach the external sample catalog. No synthetic data was substituted.'},502);}
  }
  if(path==='/api/receipt'&&request.method==='POST'){
    if(!store||isCrossSite(request)||!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'Receipt retrieval unavailable.'},400);
    try{const {id}=await readBoundedJSON(request,256);const result=await store.receipt(id);return result?.kind==='comparison'?json({...result,receiptId:id,receiptExpiresIn:'24 hours'}):json({error:'Receipt not found or expired.'},404);}catch{return json({error:'Receipt could not be retrieved.'},400);}
  }
  if(path==='/api/compare'&&request.method==='POST'){
    if(isCrossSite(request))return json({error:'Cross-site execution is not allowed.'},403);
    let body;try{body=await readBoundedJSON(request,32768);}catch{return json({error:'Invalid comparison request.'},400);}
    if(!body||typeof body!=='object')return json({error:'Invalid comparison request.'},400);
    const mode=body.mode??'policy';if(!['policy','llm'].includes(mode))return json({error:'Unsupported decision mode.'},400);
    const sessionKey=body.sessionKey;
    if(sessionKey!==undefined&&(!request.headers.get('content-type')?.startsWith('application/json')||!validSessionKey(sessionKey)))return json({error:'Invalid session credential. Reconnect Groq.'},400);
    const key=hostedKey||(mode==='llm'?sessionKey:undefined);
    if(mode==='llm'&&!key)return json({error:'Connect Groq or use policy agents.'},400);
    if(publicMode&&!store)return json({error:'Durable storage unavailable; public execution is paused.'},503);
    if(store&&!await store.allow(request,'compare',12))return json({error:'Run limit reached. Try again in a minute.'},429);
    const chaos=body.chaos===true;if(chaos&&(mode!=='policy'||!store))return json({error:'Crash injection needs durable policy mode.'},400);
    let catalog=null,catalogScenario=null;if(body.catalogToken){if(!store)return json({error:'Catalog snapshot storage unavailable.'},400);const saved=await store.receipt(body.catalogToken);if(saved?.kind!=='catalog')return json({error:'Catalog snapshot expired; load it again.'},400);catalog=saved.catalog;catalogScenario=saved.scenario;}
    const raw=catalogScenario??body.scenario??SCENARIOS.find(s=>s.id===body.scenarioId);
    if(!raw)return json({error:'Unknown scenario.'},404);
    let scenario;try{scenario=validateScenario(raw);}catch(e){return json({error:'Invalid scenario. Review resource limits, effects and scope keys.'},400);}
    try{
      const decisionFn=mode==='llm'?(snapshot=>modelDecision(snapshot,{GROQ_API_KEY:key,GROQ_MODEL:modelName(env)},{fetcher})):policyDecision;
      if(!store)return json(await compareAgents(scenario,{mode,decisionFn}));
      const proof=synthesize(scenario);if(proof.status!=='verified')return json({error:'No verified guard.'},400);
      const [baseline,protectedRun]=await Promise.all([runDurableAgents(scenario,noGuard(),{store,mode,decisionFn}),runDurableAgents(scenario,proof.selected.guard,{store,mode,decisionFn,guarded:true,chaos})]);
      const payload={kind:'comparison',scenario,mode,baseline,protected:protectedRun,proof:{raw:proof.verification.tried,baselineUnsafe:proof.baseline.unsafe,baselineSchedules:proof.baseline.total,guardedUnsafe:proof.selected.unsafe,guardedSchedules:proof.selected.total,globalSchedules:proof.serial.total,selectedGuard:proof.selected.guard,verified:proof.verification.verified},durable:true,chaos,catalog,boundary:'Durable isolated synthetic state. External catalog reads are optional; there are no external business writes. Baseline reads are deliberately synchronized to reproduce stale snapshots.'};
      await store.prune();const receiptId=await store.saveReceipt(payload);return json({...payload,receiptId,receiptExpiresIn:'24 hours'});

    }catch{return json({error:'Execution could not complete safely.'},400);}
  }
  return json({error:'API route not found.'},404);
}
