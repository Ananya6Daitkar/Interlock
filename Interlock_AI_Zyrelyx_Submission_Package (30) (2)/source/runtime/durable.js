import {validateScenario,initialState,lockKeys,guardName} from '../web/engine.js';
const durableId=()=>globalThis.crypto.randomUUID();
const durableSleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const durableHash=async value=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),v=>v.toString(16).padStart(2,'0')).join('');
const durableViolations=(scenario,state)=>scenario.rules.filter(r=>state[r.key]>r.max).map(r=>({key:r.key,label:r.label,actual:state[r.key],limit:r.max}));
const durableEligible=(scenario,state,a)=>scenario.rules.every(r=>state[r.key]+(a.effects[r.key]??0)<=r.max);
const TTL=24*60*60*1000;
export class DurableStore {
  constructor(db,{clock=Date.now}={}){if(!db?.prepare)throw Error('Durable database unavailable.');this.db=db;this.clock=clock;}
  async create(run){await this.db.prepare('INSERT INTO interlock_runs(id,version,payload,expires_at) VALUES(?,0,?,?)').bind(run.runId,JSON.stringify(run),this.clock()+TTL).run();}
  async load(runId){const row=await this.db.prepare('SELECT version,payload FROM interlock_runs WHERE id=? AND expires_at>?').bind(runId,this.clock()).first();if(!row)throw Error('Run unavailable or expired.');return {version:row.version,payload:JSON.parse(row.payload)};}
  async change(runId,mutate){
    // Optimistic compare-and-swap is the only write boundary. A stale worker
    // cannot overwrite a more recent state; each retry revalidates its lease.
    for(let attempt=0;attempt<32;attempt++){
      const row=await this.load(runId),p=row.payload,changed=mutate(p,this.clock());
      if(!changed.write)return changed.value;
      const result=await this.db.prepare('UPDATE interlock_runs SET version=version+1,payload=? WHERE id=? AND version=? AND expires_at>?').bind(JSON.stringify(p),runId,row.version,this.clock()).run();
      if(Number(result.meta?.changes??0)===1)return changed.value;
      await durableSleep(Math.min(5+attempt*3,80));
    }throw Error('Coordination contention exceeded the retry bound; no stale write was made.');
  }
  async saveReceipt(payload){const id=durableId();await this.db.prepare('INSERT INTO interlock_receipts(id,payload,expires_at) VALUES(?,?,?)').bind(id,JSON.stringify(payload),this.clock()+TTL).run();return id;}
  async receipt(id){if(typeof id!=='string'||!/^[0-9a-f-]{36}$/i.test(id))return null;const row=await this.db.prepare('SELECT payload FROM interlock_receipts WHERE id=? AND expires_at>?').bind(id,this.clock()).first();return row?JSON.parse(row.payload):null;}
  async prune(){const now=this.clock();await this.db.prepare('DELETE FROM interlock_receipts WHERE expires_at<=?').bind(now).run();await this.db.prepare('DELETE FROM interlock_runs WHERE expires_at<=?').bind(now).run();await this.db.prepare('DELETE FROM interlock_limits WHERE expires_at<=?').bind(now).run();await this.db.prepare('DELETE FROM interlock_clients WHERE expires_at<=?').bind(now).run();}
  async grant(runId,role,agentId=null){
    const token=Array.from(globalThis.crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
    await this.db.prepare('INSERT INTO interlock_clients(token_hash,run_id,agent_id,role,expires_at) VALUES(?,?,?,?,?)').bind(await durableHash(token),runId,agentId,role,this.clock()+TTL).run();return token;
  }
  async authorize(token){
    if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return null;
    const row=await this.db.prepare('SELECT run_id,agent_id,role FROM interlock_clients WHERE token_hash=? AND expires_at>?').bind(await durableHash(token),this.clock()).first();
    return row??null;
  }
  async allow(request,kind,limit=12){const ip=request.headers.get('cf-connecting-ip');if(!ip)return true;const minute=Math.floor(this.clock()/60000);const id=await durableHash([ip,kind,minute]);const r=await this.db.prepare('INSERT INTO interlock_limits(id,count,expires_at) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET count=count+1 WHERE count<?').bind(id,this.clock()+120000,limit).run();return Number(r.meta?.changes??0)===1;}
}
function dlog(p,a,kind,details={}){const e={sequence:p.events.length+1,agent:a.id,name:a.name,tool:a.tool,kind,guarded:p.guarded,state:{...p.state},violations:durableViolations(p.scenario,p.state),...details};p.events.push(e);return e;}
function dagent(p,id){const a=p.scenario.agents.find(a=>a.id===id);if(!a)throw Error('Unknown agent.');return a;}
function expireLeases(p,now){let changed=false;for(const a of p.scenario.agents){const tx=p.tx[a.id];if(tx?.phase==='read'&&tx.expires<=now){tx.phase='aborted';tx.reason='Lease expired; stale worker fenced out';dlog(p,a,'abort',{accepted:false,message:'Agent failed closed: lease expired',reason:tx.reason,keys:tx.keys});changed=true;}}return changed;}
export class DurableGateway {
  constructor(store,runId,{leaseMs=45000,waitMs=55000}={}){this.store=store;this.runId=runId;this.leaseMs=leaseMs;this.waitMs=waitMs;}
  static async open(store,raw,guard,{guarded=false,mode='policy',leaseMs,waitMs}={}){const scenario=validateScenario(raw),runId=durableId();await store.create({runId,scenario,guard,guarded,mode,state:initialState(scenario),tx:{},events:[],outbox:[],completed:false,config:{leaseMs:leaseMs??45000,waitMs:waitMs??55000}});return new DurableGateway(store,runId,{leaseMs,waitMs});}
  static async reopen(store,runId){const row=await store.load(runId);return new DurableGateway(store,runId,row.payload.config??{});}
  async read(agentId){
    const started=Date.now(),lease=durableId();
    for(;;){
      const result=await this.store.change(this.runId,(p,now)=>{
        const a=dagent(p,agentId);let write=expireLeases(p,now),t=p.tx[agentId];const keys=lockKeys(a,p.guard);
        if(!t){t=p.tx[agentId]={phase:'queued',keys,attempt:1};dlog(p,a,'request',{message:'Requested durable transaction',keys});write=true;}
        if(t.phase!=='queued')return {write,value:{error:'Agent already acquired or finished a transaction.'}};
        const conflict=Object.values(p.tx).some(x=>x.phase==='read'&&x.keys.some(k=>keys.includes(k)));
        if(conflict)return {write,value:{waiting:true}};
        const allowed=durableEligible(p.scenario,p.state,a);Object.assign(t,{phase:'read',lease,expires:now+this.leaseMs,allowed});
        dlog(p,a,'read',{accepted:allowed,message:allowed?'Read eligible durable resource state':'Read ineligible durable resource state',keys});
        return {write:true,value:{lease,agentId,tool:a.tool,state:{...p.state},allowed,effects:{...a.effects},rules:p.scenario.rules.map(r=>({...r})),keys}};
      });
      if(result.error)throw Error(result.error);
      if(!result.waiting)return result;
      if(Date.now()-started>this.waitMs){await this.abort(agentId,null,'Lock wait exceeded bound');throw Error('Lock wait exceeded bound.');}
      await durableSleep(45);
    }
  }
  async decide(agentId,lease,decision){const r=await this.store.change(this.runId,(p,now)=>{const a=dagent(p,agentId),write=expireLeases(p,now),t=p.tx[agentId];if(t?.phase!=='read'||t.lease!==lease||t.decision)return {write,value:false};t.decision={action:decision.action,source:decision.source,reason:String(decision.reason??'').slice(0,350)};dlog(p,a,'decision',{message:decision.action==='execute'?'Requested execution':'Declined execution',decision:decision.action,reason:t.decision.reason,source:decision.source,keys:t.keys});return {write:true,value:true};});if(!r)throw Error('Expired, replayed or invalid lease.');}
  async commit(agentId,lease){const r=await this.store.change(this.runId,(p,now)=>{const a=dagent(p,agentId),write=expireLeases(p,now),t=p.tx[agentId];if(t?.phase!=='read'||t.lease!==lease||!t.decision)return {write,value:null};const accepted=t.allowed&&t.decision.action==='execute'&&(!p.guarded||durableEligible(p.scenario,p.state,a));if(accepted)for(const [k,delta] of Object.entries(a.effects))p.state[k]+=delta;t.phase='committed';t.accepted=accepted;const message=accepted?(durableViolations(p.scenario,p.state).length?'Committed; resource invariant violated':'Committed safely'):(t.allowed?'Declined or blocked by fresh invariant check':'Blocked: resource no longer eligible');const event=dlog(p,a,'commit',{accepted,message,keys:t.keys,reason:t.decision.reason});t.outcomeSequence=event.sequence;
    if(accepted&&p.guarded&&p.mode==='staging'){
      const entries=Object.entries(a.effects);
      if(entries.length!==1||entries[0][1]!==1)throw Error('Staging delivery outside fixed tool contract.');
      const [resource,amount]=entries[0];(p.outbox??=[]).push({deliveryId:p.runId+':'+event.sequence,runId:p.runId,sequence:event.sequence,agentId:a.id,tool:a.tool,resource,amount,status:'pending',attempts:0});
    }return {write:true,value:event};});if(!r)throw Error('Expired, replayed or invalid lease.');return r;}
  async abort(agentId,lease,reason){return this.store.change(this.runId,(p,now)=>{const a=dagent(p,agentId),write=expireLeases(p,now),t=p.tx[agentId];if(!t||!['queued','read'].includes(t.phase)||(t.phase==='read'&&t.lease!==lease))return {write,value:false};t.phase='aborted';t.reason=String(reason).slice(0,250);dlog(p,a,'abort',{accepted:false,message:'Agent failed closed',reason:t.reason,keys:t.keys});return {write:true,value:true};});}
  async outcome(agentId,lease){const row=await this.store.load(this.runId),p=row.payload,t=p.tx[agentId];if(t?.phase!=='committed'||t.lease!==lease)return null;return p.events.find(e=>e.sequence===t.outcomeSequence)??null;}
  async retry(agentId){const r=await this.store.change(this.runId,(p,now)=>{const a=dagent(p,agentId),write=expireLeases(p,now),t=p.tx[agentId];if(t?.phase!=='aborted'||(t.attempt??1)>=3||p.completed)return {write,value:false};p.tx[agentId]={phase:'queued',keys:t.keys,attempt:(t.attempt??1)+1};dlog(p,a,'retry',{message:'Recovered task; new fenced attempt',keys:t.keys});return {write:true,value:true};});if(!r)throw Error('Only an expired or aborted task can be retried, at most twice.');return true;}
  async inspect(){return this.store.change(this.runId,(p,now)=>{const write=expireLeases(p,now);return {write,value:{runId:p.runId,scenario:p.scenario.name,guard:guardName(p.guard),state:{...p.state},violations:durableViolations(p.scenario,p.state),agents:p.scenario.agents.map(a=>({id:a.id,name:a.name,tool:a.tool,phase:p.tx[a.id]?.phase??'ready',attempt:p.tx[a.id]?.attempt??0,accepted:p.tx[a.id]?.accepted??null})),events:p.events}};});}
  async outboxStatus(){const {payload:p}=await this.store.load(this.runId);if(p.mode!=='staging'||!p.guarded)throw Error('Not a staging run.');return {runId:p.runId,state:p.state,violations:durableViolations(p.scenario,p.state),outbox:p.outbox??[],accepted:p.events.filter(e=>e.kind==='commit'&&e.accepted).length,blocked:p.events.filter(e=>e.kind==='commit'&&!e.accepted).length};}
  async beginDelivery(id){return this.store.change(this.runId,(p)=>{if(p.mode!=='staging'||!p.guarded)throw Error('Not a staging run.');const item=p.outbox.find(x=>x.deliveryId===id);if(!item||item.status==='delivered'||item.attempts>=8)return {write:false,value:null};item.attempts++;return {write:true,value:{...item}};});}
  async acknowledgeDelivery(id,proof){return this.store.change(this.runId,(p)=>{if(p.mode!=='staging')throw Error('Not a staging run.');const item=p.outbox.find(x=>x.deliveryId===id);if(!item||item.attempts<1)throw Error('Unknown delivery.');item.status='delivered';item.replayed=Boolean(item.replayed||proof.replayed);item.appliedAt=proof.appliedAt;return {write:true,value:true};});}
  async noteDelivery(id,reason){return this.store.change(this.runId,(p)=>{if(p.mode!=='staging')throw Error('Not a staging run.');const item=p.outbox.find(x=>x.deliveryId===id);if(!item||item.status==='delivered')return {write:false,value:false};item.lastResult=reason;return {write:true,value:true};});}
  async finish(){return this.store.change(this.runId,(p,now)=>{const write=expireLeases(p,now);if(p.completed)return {write,value:p};p.completed=true;return {write:true,value:p};});}
  async recover(){return this.store.change(this.runId,(p,now)=>{const write=expireLeases(p,now);return {write,value:{state:p.state,events:p.events,active:Object.values(p.tx).filter(t=>t.phase==='read').length}};});}
}
export async function runDurableAgents(raw,guard,{store,guarded=false,mode='policy',decisionFn,chaos=false}={}){
  const began=Date.now();const g=await DurableGateway.open(store,raw,guard,{guarded,mode,leaseMs:chaos?2600:45000,waitMs:chaos?18000:55000});
  const scenario=validateScenario(raw);
  const injectedRead=chaos&&guarded?await g.read(scenario.agents[0].id):null;
  let readCount=0,releaseBarrier;
  const allReads=new Promise(resolve=>{releaseBarrier=resolve;});
  // Baseline only: acquire all snapshots before any commit, reproducing the
  // stale-read workload. Protected runs use independent concurrent workers.
  const decisions=await Promise.all(scenario.agents.map(async(a,i)=>{let read;try{
    read=chaos&&guarded&&i===0?injectedRead:await g.read(a.id);if(!guarded){if(++readCount===scenario.agents.length)releaseBarrier();await allReads;}
    // Intentional crash of the first protected policy worker after it acquires
    // a lease. No abort/release call; the next contender recovers by expiry.
    if(chaos&&guarded&&i===0){await durableSleep(2800);await g.recover();return {agent:a.id,decision:'abort',source:'fault-injection',reason:'Injected worker interruption; lease expired',accepted:false};}
    const decision=await decisionFn(read);await g.decide(a.id,read.lease,decision);const outcome=await g.commit(a.id,read.lease);return {agent:a.id,decision:decision.action,source:decision.source,reason:decision.reason,accepted:outcome.accepted};
  }catch(e){if(!guarded&&++readCount>=scenario.agents.length)releaseBarrier();if(read)try{await g.abort(a.id,read.lease,'Agent failed or was fenced; no write made');}catch{}return {agent:a.id,decision:'abort',source:mode,reason:'Agent failed or was fenced; no write made',accepted:false};}}));
  const p=await g.finish(),payload={runId:p.runId,guard:guardName(guard),guarded,mode,initial:initialState(scenario),final:p.state,events:p.events,decisions,violations:durableViolations(scenario,p.state),committed:decisions.filter(d=>d.accepted).length,blocked:decisions.filter(d=>!d.accepted).length,aborted:decisions.filter(d=>d.decision==='abort').length,durable:true,elapsedMs:Date.now()-began};
  return {...payload,sha256:await durableHash(payload)};
}
