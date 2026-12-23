// Private synthetic order-resolution tool. A different service and database,
// intentionally no access to real payment, shipment, or customer systems.
const actions={refund:{tool:'payments.issue_refund',resource:'resolution:A'},replace:{tool:'shipping.create_replacement',resource:'resolution:A'},support:{tool:'support.resolve_order',resource:'resolution:B'}};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,hex=/^[0-9a-f]{64}$/;
const response=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
function authorized(request,secret){const token=request.headers.get('authorization')?.replace(/^Bearer /,'')??'';if(!hex.test(secret??'')||!hex.test(token))return false;let diff=0;for(let i=0;i<64;i++)diff|=token.charCodeAt(i)^secret.charCodeAt(i);return diff===0;}
async function limitedJSON(request){if(!request.body)throw Error();const reader=request.body.getReader();let n=0,parts=[];try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>2048){await reader.cancel();throw Error();}parts.push(value);}const bytes=new Uint8Array(n);let at=0;for(const part of parts){bytes.set(part,at);at+=part.length;}return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}finally{reader.releaseLock();}}
export default {async fetch(request,env={}){
 const path=new URL(request.url).pathname;
 if(path==='/'&&request.method==='GET')return new Response('Interlock private staging tool. Synthetic order resolution only. API requests require a scoped service credential.',{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'"}});
 if(!authorized(request,env.STAGING_TOOL_TOKEN))return response({error:'Unauthorized service caller.'},401);
 if(!env.DB?.prepare)return response({error:'Staging storage unavailable.'},503);
 if(request.method!=='POST'||path!=='/v1/deliver'||!request.headers.get('content-type')?.startsWith('application/json'))return response({error:'Unsupported staging request.'},405);
 let b;try{b=await limitedJSON(request);}catch{return response({error:'Invalid staging payload.'},400);}
 const action=b&&Object.hasOwn(actions,b.agentId)?actions[b.agentId]:null;
 if(!action||typeof b.runId!=='string'||!uuid.test(b.runId)||!Number.isSafeInteger(b.sequence)||b.sequence<1||b.sequence>100||b.deliveryId!==b.runId+':'+b.sequence||b.tool!==action.tool||b.resource!==action.resource||b.amount!==1||Object.keys(b).length!==7)return response({error:'Operation outside synthetic tool contract.'},400);
 try{
  // Each resource allows one resolution. Atomic UNIQUE constraints on delivery
  // id and resource protect the external ledger even under concurrent retries.
  const db=env.DB.withSession?env.DB.withSession('first-primary'):env.DB;
  const result=await db.prepare('INSERT OR IGNORE INTO staging_deliveries(delivery_id,run_id,sequence,agent_id,tool,resource,applied_at) VALUES(?,?,?,?,?,?,?)').bind(b.deliveryId,b.runId,b.sequence,b.agentId,b.tool,b.resource,Date.now()).run();
  const row=await db.prepare('SELECT delivery_id,run_id,sequence,agent_id,tool,resource,applied_at FROM staging_deliveries WHERE delivery_id=?').bind(b.deliveryId).first();
  if(!row||row.run_id!==b.runId||row.sequence!==b.sequence||row.agent_id!==b.agentId||row.tool!==b.tool||row.resource!==b.resource)return response({error:'Conflicting operation or delivery identity.'},409);
  // Retain deduplication longer than the gateway workspace TTL (24h).
  await db.prepare('DELETE FROM staging_deliveries WHERE applied_at<?').bind(Date.now()-7*86400000).run();
  return response({deliveryId:row.delivery_id,runId:row.run_id,agentId:row.agent_id,resource:row.resource,amount:1,appliedAt:row.applied_at,replayed:Number(result.meta?.changes??0)===0,service:'interlock-private-staging'});
 }catch{return response({error:'Staging tool unavailable; retry with the same delivery id.'},503);}
}};
