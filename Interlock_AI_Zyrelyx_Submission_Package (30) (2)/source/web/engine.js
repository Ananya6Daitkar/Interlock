/**
 * Interlock: bounded orchestration safety analysis.
 * Each agent reads a business snapshot then conditionally commits declared effects.
 * Scope locks cover the entire read-to-commit region, not just the write.
 * No unmodeled production safety claims are made.
 */
export const VERSION = '0.1.0';
const clone = o => ({...o});
const sorted = a => [...a].sort();
const fail = message => { throw new Error(message); };
const idOK = v => typeof v === 'string' && !['__proto__','prototype','constructor'].includes(v) && /^[a-zA-Z0-9:_-]{1,64}$/.test(v);
const safeInt = v => Number.isSafeInteger(v) && v >= 0 && v <= 1000000;

export function validateScenario(input) {
  if (!input || typeof input !== 'object') fail('Scenario must be an object.');
  if (!idOK(input.id) || typeof input.name !== 'string' || !input.name.trim()) fail('Scenario needs id and name.');
  if (!Array.isArray(input.rules) || input.rules.length < 1 || input.rules.length > 8) fail('Use 1–8 resource invariants.');
  if (!Array.isArray(input.agents) || input.agents.length < 2 || input.agents.length > 4) fail('Use 2–4 agents for exhaustive analysis.');
  const ruleKeys = new Set(), agentKeys = new Set(), scopeNames = new Set();
  const rules = input.rules.map(r => {
    if (!idOK(r.key) || ruleKeys.has(r.key) || !safeInt(r.max) || !safeInt(r.initial ?? 0) || (r.initial ?? 0) > r.max) fail('Invalid or duplicate rule: '+r.key);
    ruleKeys.add(r.key);
    return {key:r.key,label:String(r.label ?? r.key).slice(0,90),max:r.max,initial:r.initial??0,unit:String(r.unit??'').slice(0,20)};
  });
  const agents = input.agents.map(a => {
    if (!idOK(a.id) || agentKeys.has(a.id) || !a.effects || typeof a.effects !== 'object' || Array.isArray(a.effects) || !Object.keys(a.effects).length) fail('Invalid or duplicate agent: '+a.id);
    agentKeys.add(a.id);
    const effects = Object.fromEntries(Object.entries(a.effects).map(([k,v]) => {
      if (!ruleKeys.has(k) || !safeInt(v) || v===0) fail('Effects must be positive integer deltas on a known resource: '+k);
      return [k,v];
    }));
    if (!a.tags || typeof a.tags !== 'object' || Array.isArray(a.tags)) fail('Agent requires scope tags: '+a.id);
    const tags = Object.fromEntries(Object.entries(a.tags).map(([k,v])=>{
      if(!idOK(k)||!idOK(v)) fail('Invalid scope tag.');
      scopeNames.add(k);
      return [k,v];
    }));
    return {id:a.id,name:String(a.name??a.id).slice(0,70),tool:String(a.tool??'apply_effect').slice(0,90),tags,effects};
  });
  if(scopeNames.size>4) fail('Use at most four candidate scope types.');
  return {id:input.id,name:input.name.slice(0,80),description:String(input.description??'').slice(0,300),rules,agents};
}
export const initialState = s => Object.fromEntries(s.rules.map(r=>[r.key,r.initial]));
export const noGuard = () => ({type:'scoped',scopes:[]});
export const globalGuard = () => ({type:'global',scopes:[]});
export const guardName = guard => guard.type==='global' ? 'Global serialization' : guard.scopes.length ? guard.scopes.join(' + ') : 'No safeguard';
export function lockKeys(agent,guard) {
  if (guard.type==='global') return ['*'];
  return sorted(guard.scopes.flatMap(s=>Object.hasOwn(agent.tags,s)?[s+':'+agent.tags[s]]:[]));
}
const mayCommit=(s,state,agent)=>s.rules.every(r => state[r.key]+(agent.effects[r.key]??0) <=r.max);
const breaches = (s,state) => s.rules.filter(r=> state[r.key]>r.max).map(r=>({key:r.key,label:r.label,actual:state[r.key],limit:r.max}));

/** Enumerates all enabled interleavings. Guards remove only lock-conflicting schedules. */
export function explore(raw,guard=noGuard()) {
  const s=validateScenario(raw); const n=s.agents.length;
  const state=initialState(s), phase=new Uint8Array(n), approved=new Uint8Array(n);
  const held=new Set(), keys=s.agents.map(a=>lockKeys(a,guard)), trace=[];
  let total=0,unsafe=0,maxActive=0,approvedTotal=0,blockedTotal=0,unsafeWitness=null,safeWitness=null;
  let bestSafeActive=-1;
  const traceCopy=()=>trace.map(t=>({...t,state:clone(t.state),violations:t.violations.map(v=>({...v}))}));
  function visit(depth,violated,accepted,blocked,active,peak) {
    if(depth===n*2){
      total++; if(violated){unsafe++; if(!unsafeWitness) unsafeWitness=traceCopy();}
      else if(peak>bestSafeActive){bestSafeActive=peak;safeWitness=traceCopy();}
      maxActive=Math.max(maxActive,peak);approvedTotal+=accepted;blockedTotal+=blocked;return;
    }
    for(let i=0;i<n;i++){
      if(phase[i]===2) continue;
      const agent=s.agents[i];
      if(phase[i]===0) {
        if(keys[i].some(k=>held.has(k))) continue;
        for(const k of keys[i]) held.add(k);
        approved[i]=mayCommit(s,state,agent)?1:0;phase[i]=1;
        trace.push({agent:agent.id,name:agent.name,tool:agent.tool,event:'read',accepted:!!approved[i],state:clone(state),violations:[],keys:keys[i]});
        visit(depth+1,violated,accepted,blocked,active+1,Math.max(peak,active+1));
        trace.pop();phase[i]=0;approved[i]=0;for(const k of keys[i]) held.delete(k);
      }else{
        if(approved[i]) for(const [k,d] of Object.entries(agent.effects))state[k]+=d;
        const v=breaches(s,state);
        phase[i]=2;for(const k of keys[i])held.delete(k);
        trace.push({agent:agent.id,name:agent.name,tool:agent.tool,event:'commit',accepted:!!approved[i],state:clone(state),violations:v,keys:keys[i]});
        visit(depth+1,violated||v.length>0,accepted+approved[i],blocked+1-approved[i],active-1,peak);
        trace.pop();phase[i]=1;for(const k of keys[i])held.add(k);
        if(approved[i])for(const [k,d] of Object.entries(agent.effects))state[k]-=d;
      }
    }
  }
  visit(0,false,0,0,0,0);
  return {guard,total,unsafe,safe:total-unsafe,maxActive,averageAccepted:total?approvedTotal/total:0,averageBlocked:total?blockedTotal/total:0,unsafeWitness,safeWitness};
}

/** Independent checker: raw interleavings first, then replay each from scratch. */
export function verify(raw,guard) {
  const s=validateScenario(raw); const n=s.agents.length;const phase=new Array(n).fill(0),order=[];
  let tried=0,admissible=0,violations=0;
  function replay(){
    tried++;
    const state=new Map(s.rules.map(r=>[r.key,r.initial])),seen=new Map(),locks=new Map();
    let bad=false;
    for(const [i,kind] of order){
      const a=s.agents[i];
      const ks=guard.type==='global'?['*']:guard.scopes.filter(k=>Object.hasOwn(a.tags,k)).map(k=>k+':'+a.tags[k]);
      if(kind===0){
        if(ks.some(k=>locks.has(k)))return;
        ks.forEach(k=>locks.set(k,i));
        seen.set(i,s.rules.every(r=>(state.get(r.key)+(a.effects[r.key]||0))<=r.max));
      }else{
        if(seen.get(i))Object.entries(a.effects).forEach(([k,d])=>state.set(k,state.get(k)+d));
        if(s.rules.some(r=>state.get(r.key)>r.max))bad=true;
        ks.forEach(k=>locks.delete(k));
      }
    }
    admissible++;if(bad)violations++;
  }
  function permutations(){
    if(order.length===2*n){replay();return;}
    for(let i=0;i<n;i++)if(phase[i]<2){
      order.push([i,phase[i]]);phase[i]++;permutations();phase[i]--;order.pop();
    }
  }
  permutations();
  return {tried,admissible,violations,verified:admissible>0&&violations===0};
}

export function synthesize(raw) {
  const s=validateScenario(raw);
  const scopes=sorted(new Set(s.agents.flatMap(a=>Object.keys(a.tags)).filter(k=>{
    const vals=s.agents.filter(a=>Object.hasOwn(a.tags,k)).map(a=>a.tags[k]);return new Set(vals).size<vals.length;
  })));
  const candidates=[];
  for(let mask=0;mask<2**scopes.length;mask++){
    const guard={type:'scoped',scopes:scopes.filter((_,i)=>mask&(1<<i))};
    candidates.push(explore(s,guard));
  }
  const serial=explore(s,globalGuard()); candidates.push(serial);
  const baseline=candidates[0];
  const safe=candidates.filter(c=>c.unsafe===0&&c.total>0);
  safe.sort((a,b)=>b.total-a.total||(a.guard.type==='global'?1:0)-(b.guard.type==='global'?1:0)||a.guard.scopes.length-b.guard.scopes.length);
  const selected=safe[0];
  if(!selected)return {scenario:s,baseline,serial,candidates,selected:null,verification:{verified:false},status:'inconclusive'};
  const verification=verify(s,selected.guard);
  const match=verification.admissible===selected.total&&verification.violations===selected.unsafe;
  return {scenario:s,baseline,serial,candidates,selected,verification:{...verification,countsMatch:match,verified:verification.verified&&match},status:verification.verified&&match?'verified':'inconclusive'};
}

const rule=(key,label,max,unit='actions',initial=0)=>({key,label,max,unit,initial});
const agent=(id,name,tool,tags,effects)=>({id,name,tool,tags,effects});
export const SCENARIOS=[
  {id:'double-resolution',name:'Duplicate customer resolution',description:'Refund and fulfillment agents both read an eligible order. The business allows exactly one resolution per order.',
   rules:[rule('resolution:A','Order A resolutions',1),rule('resolution:B','Order B resolutions',1)],
   agents:[agent('refund','Refund agent','payments.issue_refund',{order:'A'},{'resolution:A':1}),agent('replace','Replacement agent','shipping.create_replacement',{order:'A'},{'resolution:A':1}),agent('support','Support agent','support.resolve_order',{order:'B'},{'resolution:B':1})]},
  {id:'inventory-race',name:'Oversold warehouse stock',description:'Two independently valid allocation requests exceed a shared SKU limit when they commit against stale stock.',
   rules:[rule('stock:SKU1','SKU-1 allocated',3,'units'),rule('stock:SKU2','SKU-2 allocated',4,'units')],
   agents:[agent('web','Web order agent','inventory.reserve',{order:'A',sku:'SKU1'},{'stock:SKU1':2}),agent('retail','Retail order agent','inventory.reserve',{order:'B',sku:'SKU1'},{'stock:SKU1':2}),agent('partner','Partner agent','inventory.reserve',{order:'C',sku:'SKU2'},{'stock:SKU2':1})]},
  {id:'budget-race',name:'Shared purchase budget',description:'Two purchasing agents independently approve requests against the same budget.',
   rules:[rule('budget:OPS','Operations budget used',1000,'credits'),rule('budget:LAB','Lab budget used',800,'credits')],
   agents:[agent('procure','Procurement agent','procurement.approve',{request:'R1',account:'OPS'},{'budget:OPS':650}),agent('renew','Renewal agent','subscriptions.renew',{request:'R2',account:'OPS'},{'budget:OPS':500}),agent('lab','Lab agent','procurement.approve',{request:'R3',account:'LAB'},{'budget:LAB':250})]},
  {id:'mixed-conflicts',name:'Cross-tool compound conflict',description:'A replacement touches both order resolution and warehouse allocation. A single-scope guard is insufficient; unrelated order C should still proceed.',
   rules:[rule('resolution:A','Order A resolutions',1),rule('resolution:B','Order B resolutions',1),rule('resolution:C','Order C resolutions',1),rule('stock:SKU1','SKU-1 allocated',3,'units'),rule('stock:SKU2','SKU-2 allocated',3,'units')],
   agents:[agent('refund','Refund agent','payments.issue_refund',{order:'A'},{'resolution:A':1}),agent('replace','Replacement agent','shipping.create_replacement',{order:'A',sku:'SKU1'},{'resolution:A':1,'stock:SKU1':2}),agent('shipB','Fulfillment agent B','inventory.reserve',{order:'B',sku:'SKU1'},{'resolution:B':1,'stock:SKU1':2}),agent('shipC','Fulfillment agent C','inventory.reserve',{order:'C',sku:'SKU2'},{'resolution:C':1,'stock:SKU2':1})]},
  {id:'independent',name:'Independent orders',description:'Every agent touches a different resource. The correct solution should add no coordination safeguard.',
   rules:[rule('resolution:A','Order A resolutions',1),rule('resolution:B','Order B resolutions',1),rule('resolution:C','Order C resolutions',1)],
   agents:[agent('a','Refund agent','payments.issue_refund',{order:'A'},{'resolution:A':1}),agent('b','Shipping agent','shipping.create_replacement',{order:'B'},{'resolution:B':1}),agent('c','Support agent','support.resolve_order',{order:'C'},{'resolution:C':1})]},
  {id:'unmapped',name:'Undeclared shared scope',description:'Two tools touch one common business resource but their tags lack a shared scope. Interlock must fall back to global serialization rather than invent authority.',
   rules:[rule('pool:GLOBAL','Shared quota used',5,'credits')],
   agents:[agent('a','Agent A','service_a.allocate',{team:'A'},{'pool:GLOBAL':3}),agent('b','Agent B','service_b.allocate',{team:'B'},{'pool:GLOBAL':3})]}
];
export function benchmark() {
  const cases=SCENARIOS.map(s=>({scenario:s,kind:'Reference'}));
  // Parameter-shifted variants; each case is synthesized and independently verified separately.
  for(const base of SCENARIOS.slice(0,4)) {
    for(let v=1;v<=3;v++){
      const scenario=structuredClone(base);
      scenario.id=base.id+'-variant-'+v;scenario.name=base.name+' · variant '+v;
      if(base.id==='budget-race'){
        scenario.rules[0].max=1000+v*100;scenario.agents[0].effects['budget:OPS']=650+v*100;
      }else if(base.id==='inventory-race'||base.id==='mixed-conflicts'){
        const rule= scenario.rules.find(r=>r.key==='stock:SKU1');rule.max=3+v;
        for(const a of scenario.agents)if(a.effects['stock:SKU1'])a.effects['stock:SKU1']=2+v;
      }else {
        // Keep exclusivity but change tool and agent names/order.
        scenario.agents.reverse();scenario.agents[0].tool+='_'+v;
      }
      cases.push({scenario,kind:'Variant'});
    }
  }
  return cases.map(({scenario,kind})=>{
    const r=synthesize(scenario);
    return {id:scenario.id,name:scenario.name,kind,n:scenario.agents.length,baseline:r.baseline.total,unsafe:r.baseline.unsafe,serial:r.serial.total,selected:r.selected.total,guard:guardName(r.selected.guard),verified:r.status==='verified',checked:r.verification.tried,maxActive:r.selected.maxActive};
  });
}
