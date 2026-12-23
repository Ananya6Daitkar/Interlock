import {interlockClient} from './sdk.js';
export function initDeveloperLab(){
 const $=id=>document.getElementById(id),api=interlockClient(location.origin);
 const run=$('client-run'),fault=$('client-fault'),status=$('client-status'),trace=$('client-trace'),metrics=$('client-metrics');
 const add=(actor,message)=>{const line=document.createElement('div');line.className='client-event';const whom=document.createElement('strong');whom.textContent=actor;const words=document.createElement('span');words.textContent=message;line.append(whom,words);trace.append(line);};
 function metric(label,value){const el=document.createElement('article');el.className='metric';const l=document.createElement('label'),v=document.createElement('strong');l.textContent=label;v.textContent=value;el.append(l,v);metrics.append(el);}
 async function execute(client,record){const r=await client.read();add(record.name,r.allowed?'Eligible read · fenced lease acquired':'Ineligible read · resource already resolved');await client.decide(r.lease,r.allowed?'execute':'decline');const commit=await client.commit(r.lease);add(record.name,commit.event.message);return {r,commit};}
 async function launch(crash){
  run.disabled=fault.disabled=true;trace.replaceChildren();metrics.replaceChildren();status.textContent='Creating isolated developer workspace…';
  try{
   const workspace=await api.createWorkspace('double-resolution',{faultMode:crash});const clients=workspace.agents.map(a=>api.agentClient(a));
   add('Gateway',workspace.guard+' · separate agent capabilities issued');
   let finished;
   if(crash){
    const abandoned=await clients[0].read();add(workspace.agents[0].name,'Interrupted after read. No abort or release request sent.');
    status.textContent='Independent agents running; waiting for abandoned lease to expire…';
    finished=await Promise.all(clients.slice(1).map((c,i)=>execute(c,workspace.agents[i+1])));
    await clients[0].retry();add(workspace.agents[0].name,'Recovered persisted task with a new attempt.');
    try{await clients[0].commit(abandoned.lease);throw Error('Stale lease unexpectedly accepted.');}catch(e){if(e.status!==409)throw e;add('Gateway','Old lease rejected — HTTP 409');}
    await execute(clients[0],workspace.agents[0]);
   }else{status.textContent='Three separate clients executing concurrently…';finished=await Promise.all(clients.map((client,i)=>execute(client,workspace.agents[i])));}
   const target=finished.findIndex(x=>x.commit.event.accepted);
   if(target<0)throw Error('No successful write to replay.');
   const original=finished[target],replay=await clients[crash?target+1:target].commit(original.r.lease);
   if(!replay.replayed||replay.event.sequence!==original.commit.event.sequence)throw Error('Replay returned an unexpected outcome.');
   add('Gateway','Repeated commit returned original event #'+replay.event.sequence+'; no second write.');
   const report=await api.inspect(workspace.controller);
   metric('Accepted writes',report.agents.filter(a=>a.accepted===true).length+' / '+report.agents.length);
   metric('Invariant violations',report.violations.length);metric('Commit replay',replay.replayed?'Deduplicated':'Failed');
   metric('Recovered attempts',report.agents.filter(a=>a.attempt>1).length);
   add('Audit','Workspace '+report.runId.slice(0,8)+' · '+report.events.length+' persisted events · '+JSON.stringify(report.state));
   status.textContent=report.violations.length?'Invariant violation detected.':'Complete · all resource invariants preserved';
  }catch(e){status.textContent=e.message;add('Gateway','Run stopped. No unsupported tool action requested.');}
  finally{run.disabled=fault.disabled=false;}
 }
 run.addEventListener('click',()=>launch(false));fault.addEventListener('click',()=>launch(true));
 fetch('./runtime-benchmark.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(report=>{
  $('runtime-benchmark-note').textContent=report.boundary+' · Node '+report.node+' · '+report.runsPerRow+' runs per row. Timings are local and workload-specific.';
  const body=$('runtime-benchmark-body');for(const row of report.rows){const tr=document.createElement('tr');for(const value of [row.strategy,row.concurrency,row.runs,row.violatingRuns,row.p95Ms,row.runsPerSec]){const td=document.createElement('td');td.textContent=value;tr.append(td);}body.append(tr);}
 }).catch(()=>{$('runtime-benchmark-note').textContent='Benchmark report unavailable. Reproduce locally with npm run benchmark:runtime.';});
}
