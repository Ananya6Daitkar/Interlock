import test from 'node:test';import assert from 'node:assert/strict';import {LocalD1} from '../runtime/local-d1.mjs';import {handleAPI} from '../runtime/api.js';
test('live-scale smoke endpoint supports parallel isolated samples and refuses unbounded strategy',async()=>{
 const db=new LocalD1(),env={DB:db,INTERLOCK_PUBLIC:'1'},call=strategy=>handleAPI(new Request('http://local/api/smoke/sample',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({strategy})}),env);
 try{
  for(const strategy of ['baseline','global','scoped']){
   const results=await Promise.all(Array.from({length:4},()=>call(strategy)));assert(results.every(r=>r.status===200));const records=await Promise.all(results.map(r=>r.json()));assert.equal(new Set(records.map(r=>r.runId)).size,4);assert(records.every(r=>r.violations===(strategy==='baseline'?1:0)&&r.aborted===0));
  }
  assert.equal((await call('arbitrary')).status,400);
 }finally{db.close();}
});
