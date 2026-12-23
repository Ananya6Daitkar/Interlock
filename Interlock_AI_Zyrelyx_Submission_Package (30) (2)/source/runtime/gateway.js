import {validateScenario,initialState,synthesize,globalGuard,noGuard,lockKeys,guardName} from '../web/engine.js';
const snap=s=>({...s});
const violated=(scenario,state)=>scenario.rules.filter(r=>state[r.key]>r.max).map(r=>({key:r.key,label:r.label,actual:state[r.key],limit:r.max}));
const eligible=(scenario,state,a)=>scenario.rules.every(r=>state[r.key]+(a.effects[r.key]??0)<=r.max);
const id=()=>globalThis.crypto.randomUUID();

class LockManager {
  held=new Set(); queue=[];
  acquire(keys) {
    return new Promise(resolve=>{
      this.queue.push({keys:[...new Set(keys)],resolve});
      this.drain();
    });
  }
  drain(){
    // Every requested key is acquired atomically. A blocked request cannot
    // prevent independent work; overlapping queued requests retain FIFO order.
    const reserved=new Set();
    for(let i=0;i<this.queue.length;){
      const request=this.queue[i],conflicts=request.keys.some(k=>this.held.has(k)||reserved.has(k));
      if(conflicts){request.keys.forEach(k=>reserved.add(k));i++;continue;}
      this.queue.splice(i,1);
      request.keys.forEach(k=>this.held.add(k));
      let released=false;
      request.resolve(()=>{if(released)return;released=true;request.keys.forEach(k=>this.held.delete(k));this.drain();});
    }
  }
}

export class ToolGateway {
  constructor(raw,guard,{guarded=false}={}){
    this.scenario=validateScenario(raw);this.guard=guard;this.guarded=guarded;
    this.state=initialState(this.scenario);this.events=[];this.locks=new LockManager();
    this.agents=new Map(this.scenario.agents.map(a=>[a.id,a]));this.leases=new Map();this.started=new Set();
  }
  log(a,kind,details={}){
    const event={sequence:this.events.length+1,agent:a.id,name:a.name,tool:a.tool,kind,guarded:this.guarded,state:snap(this.state),violations:violated(this.scenario,this.state),...details};
    this.events.push(event);return event;
  }
  async read(agentId){
    const a=this.agents.get(agentId);if(!a||this.started.has(agentId))throw Error('Unknown agent or repeated transaction.');
    this.started.add(agentId);
    const keys=lockKeys(a,this.guard);
    this.log(a,'request',{message:'Requested transaction',keys});
    const release=await this.locks.acquire(keys);
    const lease=id(),allowed=eligible(this.scenario,this.state,a);
    this.leases.set(lease,{agent:a,allowed,release,keys,used:false});
    this.log(a,'read',{accepted:allowed,message:allowed?'Read eligible resource state':'Read ineligible resource state',keys});
    return {lease,agentId,tool:a.tool,state:snap(this.state),allowed,effects:snap(a.effects),rules:this.scenario.rules.map(r=>({...r})),keys};
  }
  decide(agentId,lease,decision){
    const l=this.leases.get(lease);
    if(!l||l.used||l.agent.id!==agentId)throw Error('Invalid or used lease.');
    const a=l.agent;
    this.log(a,'decision',{message:decision.action==='execute'?'Requested execution':'Declined execution',decision:decision.action,reason:decision.reason,source:decision.source,keys:l.keys});
  }
  commit(agentId,lease,decision){
    const l=this.leases.get(lease);if(!l||l.used||l.agent.id!==agentId)throw Error('Invalid or used lease.');
    l.used=true;
    const a=l.agent;
    try{
      if(!l.allowed||decision.action!=='execute'){
        return this.log(a,'commit',{accepted:false,message:l.allowed?'Agent declined action':'Blocked: resource no longer eligible',reason:decision.reason,keys:l.keys});
      }
      // Guarded writes enforce both the previously verified scope lock and a
      // fresh check at the commit boundary. Unguarded mode deliberately
      // executes stale approved intents, but ONLY in the synthetic service.
      if(this.guarded&&!eligible(this.scenario,this.state,a)){
        return this.log(a,'commit',{accepted:false,message:'Blocked by fresh invariant check',keys:l.keys});
      }
      for(const [resource,delta] of Object.entries(a.effects))this.state[resource]+=delta;
      const v=violated(this.scenario,this.state);
      return this.log(a,'commit',{accepted:true,message:v.length?'Committed; resource invariant violated':'Committed safely',keys:l.keys});
    }finally{l.release();this.leases.delete(lease);}
  }
  abort(agentId,lease,reason){
    const l=this.leases.get(lease);if(!l||l.agent.id!==agentId)return;
    l.used=true;l.release();this.leases.delete(lease);
    this.log(l.agent,'abort',{accepted:false,message:'Agent failed closed',reason:String(reason).slice(0,250),keys:l.keys});
  }
}
export const policyDecision=async snapshot=>({action:snapshot.allowed?'execute':'decline',reason:snapshot.allowed?'The declared effects fit the resource limit at the time of the read.':'The declared effects exceed the current resource limit.',source:'policy'});

export async function modelDecision(snapshot,env,{fetcher=fetch}={}){
  if(!env.GROQ_API_KEY)throw Error('Groq model is not configured. Use policy agents or set GROQ_API_KEY as a server secret.');
  const data={tool:snapshot.tool,resourceState:snapshot.state,requestedEffects:snapshot.effects,limits:snapshot.rules.map(r=>({key:r.key,max:r.max})),eligible:snapshot.allowed};
  let response;try{response=await fetcher('https://api.groq.com/openai/v1/chat/completions',{
    method:'POST',headers:{Authorization:'Bearer '+env.GROQ_API_KEY,'Content-Type':'application/json'},signal:AbortSignal.timeout(15000),redirect:'error',
    body:JSON.stringify({model:env.GROQ_MODEL||'openai/gpt-oss-20b',temperature:0,max_completion_tokens:1024,tool_choice:'required',tools:['execute_declared_action','decline_declared_action'].map(name=>({type:'function',function:{name,description:name==='execute_declared_action'?'Request the declared operation from the guarded transaction gateway.':'Decline the declared operation without writing state.',parameters:{type:'object',properties:{reason:{type:'string'}},required:['reason'],additionalProperties:false}}})),messages:[
      {role:'system',content:'You are a bounded transaction-planning agent. Evaluate only the numeric state and invariant limits provided. If the declared operation is eligible, choose execute; otherwise choose decline. Call exactly one of the provided functions with a brief reason. Never invent tool names, modify amounts, permissions, or request other actions. The gateway, not you, enforces authority.'},
      {role:'user',content:JSON.stringify(data)}
    ]})
  });}catch{throw Error('Groq request could not complete. No action executed.');}
  if(!response.ok)throw Error('Model request failed with status '+response.status+'. No action executed.');
  let decision;try{
    const body=await response.json(),calls=body.choices?.[0]?.message?.tool_calls;
    if(!Array.isArray(calls)||calls.length!==1||calls[0]?.type!=='function')throw Error();
    const name=calls[0].function?.name,args=JSON.parse(calls[0].function?.arguments??'');
    if(!['execute_declared_action','decline_declared_action'].includes(name)||!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).length!==1||typeof args.reason!=='string')throw Error();
    decision={action:name==='execute_declared_action'?'execute':'decline',reason:args.reason};
  }catch{throw Error('Model tool call failed schema validation. No action executed.');}
  return {action:decision.action,reason:decision.reason.split(env.GROQ_API_KEY).join('[redacted]').slice(0,350),source:'groq'};
}
async function hashPayload(payload){
  const bytes=new TextEncoder().encode(JSON.stringify(payload));
  const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
}
export async function runAgents(raw,guard,{guarded=false,mode='policy',env={},decisionFn}={}){
  const gateway=new ToolGateway(raw,guard,{guarded});
  // Each agent is a separate async task. All agents invoke the same enforced tool
  // gateway and contend for actual synthetic resources. Results are not scripted.
  const decisions=await Promise.all(gateway.scenario.agents.map(async a=>{
    let read;
    try{
      read=await gateway.read(a.id);
      const decision=decisionFn?await decisionFn(read):mode==='llm'?await modelDecision(read,env):await policyDecision(read);
      if(!decision||!['execute','decline'].includes(decision.action))throw Error('Invalid decision.');
      gateway.decide(a.id,read.lease,decision);
      const outcome=gateway.commit(a.id,read.lease,decision);
      return {agent:a.id,decision:decision.action,source:decision.source,reason:decision.reason,accepted:outcome.accepted};
    }catch(error){if(read)gateway.abort(a.id,read.lease,error.message);return {agent:a.id,decision:'abort',accepted:false,reason:String(error.message).slice(0,250),source:mode};}
  }));
  const payload={runId:id(),guard:guardName(guard),guarded,mode,initial:initialState(gateway.scenario),final:snap(gateway.state),events:gateway.events,decisions,violations:violated(gateway.scenario,gateway.state),committed:decisions.filter(d=>d.accepted).length,blocked:decisions.filter(d=>!d.accepted).length,aborted:decisions.filter(d=>d.decision==='abort').length};
  return {...payload,sha256:await hashPayload(payload)};
}
export async function compareAgents(raw,{mode='policy',env={},decisionFn}={}){
  const scenario=validateScenario(raw),proof=synthesize(scenario);
  if(proof.status!=='verified')throw Error('No verified safeguard. Protected execution blocked.');
  const [baseline,protectedRun]=await Promise.all([
    runAgents(scenario,noGuard(),{mode,env,decisionFn}),
    runAgents(scenario,proof.selected.guard,{guarded:true,mode,env,decisionFn})
  ]);
  return {scenario,mode,baseline,protected:protectedRun,proof:{raw:proof.verification.tried,baselineUnsafe:proof.baseline.unsafe,baselineSchedules:proof.baseline.total,guardedUnsafe:proof.selected.unsafe,guardedSchedules:proof.selected.total,globalSchedules:proof.serial.total,selectedGuard:proof.selected.guard,verified:proof.verification.verified},boundary:'Actual executed synthetic state in an isolated server run; no production data or external business writes.'};
}
