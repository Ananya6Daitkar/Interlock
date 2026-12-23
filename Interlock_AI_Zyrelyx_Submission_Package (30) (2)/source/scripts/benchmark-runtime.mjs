import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {performance} from 'node:perf_hooks';
import {LocalD1} from '../runtime/local-d1.mjs';
import {DurableStore,runDurableAgents} from '../runtime/durable.js';
import {SCENARIOS,noGuard,globalGuard,synthesize} from '../web/engine.js';
import {policyDecision} from '../runtime/gateway.js';
const runsPerRow=12,scenario=SCENARIOS[0],scope=synthesize(scenario).selected.guard,rows=[];
const p95=values=>values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*.95)-1],round=n=>Math.round(n*100)/100;
const decisionFn=async x=>{await new Promise(r=>setTimeout(r,20));return policyDecision(x);};
const dir=await mkdtemp(join(tmpdir(),'interlock-benchmark-'));
const db=new LocalD1(join(dir,'runtime.sqlite')),store=new DurableStore(db);
try{
 for(const [strategy,guard,guarded] of [['Stale-read baseline',noGuard(),false],['Global serialization',globalGuard(),true],['Interlock scoped',scope,true]]){
  for(const concurrency of [1,4,12]){
   await runDurableAgents(scenario,guard,{store,guarded,decisionFn});
   const began=performance.now(),samples=[];
   for(let i=0;i<runsPerRow;i+=concurrency){
    const group=await Promise.all(Array.from({length:Math.min(concurrency,runsPerRow-i)},async()=>{const t=performance.now();const result=await runDurableAgents(scenario,guard,{store,guarded,decisionFn});return {ms:performance.now()-t,result};}));samples.push(...group);
   }
   const seconds=(performance.now()-began)/1000;
   rows.push({strategy,concurrency,runs:samples.length,violatingRuns:samples.filter(x=>x.result.violations.length).length,accepted:samples.reduce((n,x)=>n+x.result.committed,0),aborted:samples.reduce((n,x)=>n+x.result.aborted,0),p95Ms:round(p95(samples.map(x=>x.ms))),runsPerSec:round(samples.length/seconds)});
  }
 }
 const report={boundary:'Actual local SQLite file-backed executions of the same three-agent order scenario, with 20 ms synthetic policy decision delay; no live LLM or hosted load test',node:process.version,runsPerRow,rows};
 await writeFile('web/runtime-benchmark.json',JSON.stringify(report,null,2)+'\n');console.table(rows);
}finally{db.close();await rm(dir,{recursive:true,force:true});}
