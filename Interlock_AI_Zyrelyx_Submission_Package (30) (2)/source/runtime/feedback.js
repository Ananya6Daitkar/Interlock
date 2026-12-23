import {readBoundedJSON} from './requests.js';
const feedbackResponse=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const roles=['builder','operator','researcher','judge','other'],experienceChoices=['experienced','not-yet','unsure'],interests=['pilot','maybe','not-now'];
const feedbackHash=async id=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id))),x=>x.toString(16).padStart(2,'0')).join('');
export async function handleFeedback(request,store){
 if(!store)return feedbackResponse({error:'Feedback storage unavailable.'},503);
 try{
  const cutoff=store.clock()-30*86400000;
  if(request.method==='GET'){
   const row=await store.db.prepare("SELECT count(*) AS total,coalesce(sum(CASE WHEN role IN ('builder','operator') THEN 1 ELSE 0 END),0) AS practitioner,coalesce(sum(CASE WHEN role IN ('builder','operator') AND experience='experienced' THEN 1 ELSE 0 END),0) AS experienced,coalesce(sum(CASE WHEN role IN ('builder','operator') AND interest='pilot' THEN 1 ELSE 0 END),0) AS pilot FROM interlock_feedback WHERE created_at>?").bind(cutoff).first();
   return feedbackResponse({total:row.total,practitioner:row.practitioner,experienced:row.experienced,pilot:row.pilot,boundary:'Self-selected responses per completed demo receipt in the last 30 days; not verified unique people or paying customers.'});
  }
  if(request.method!=='POST'||request.headers.get('sec-fetch-site')==='cross-site'||!request.headers.get('content-type')?.startsWith('application/json'))return feedbackResponse({error:'Only same-site JSON POST accepted.'},403);
  if(!await store.allow(request,'feedback',8))return feedbackResponse({error:'Feedback rate limit reached.'},429);
  let b;try{b=await readBoundedJSON(request,1024);}catch{return feedbackResponse({error:'Invalid response.'},400);}
  if(!roles.includes(b.role)||!experienceChoices.includes(b.experience)||!interests.includes(b.interest)||b.consent!==true)return feedbackResponse({error:'Complete the three choices and consent.'},400);
  const receipt=await store.receipt(b.receiptId);if(receipt?.kind!=='comparison')return feedbackResponse({error:'Run the demo and enter its current receipt code.'},404);
  await store.db.prepare('DELETE FROM interlock_feedback WHERE created_at<=?').bind(cutoff).run();
  const insert=await store.db.prepare('INSERT OR IGNORE INTO interlock_feedback(receipt_hash,role,experience,interest,created_at) VALUES(?,?,?,?,?)').bind(await feedbackHash(b.receiptId),b.role,b.experience,b.interest,store.clock()).run();
  if(Number(insert.meta?.changes??0)!==1)return feedbackResponse({error:'A response already exists for this demo receipt.'},409);
  return feedbackResponse({accepted:true},201);
 }catch{return feedbackResponse({error:'Feedback unavailable.'},503);}
}
