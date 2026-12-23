import test from 'node:test';import assert from 'node:assert/strict';import {LocalD1} from '../runtime/local-d1.mjs';import {handleAPI} from '../runtime/api.js';
const post=(p,b)=>new Request('http://local'+p,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)});
test('feedback is voluntary, receipt-bound, deduplicated and aggregate only',async()=>{
 const db=new LocalD1(),env={DB:db,INTERLOCK_PUBLIC:'1'};
 try{const report=await (await handleAPI(new Request('http://local/api/feedback'),env)).json();assert.equal(report.total,0);
  const run=await (await handleAPI(post('/api/compare',{scenarioId:'double-resolution'}),env)).json();
  const b={receiptId:run.receiptId,role:'builder',experience:'experienced',interest:'pilot',consent:true};
  assert.equal((await handleAPI(post('/api/feedback',{...b,consent:false}),env)).status,400);
  assert.equal((await handleAPI(post('/api/feedback',{...b,receiptId:'bad'}),env)).status,404);
  assert.equal((await handleAPI(post('/api/feedback',b),env)).status,201);
  assert.equal((await handleAPI(post('/api/feedback',b),env)).status,409);
  const report2=await (await handleAPI(new Request('http://local/api/feedback'),env)).json();assert.equal(report2.total,1);assert.equal(report2.practitioner,1);assert.equal(report2.pilot,1);assert(!JSON.stringify(report2).includes(run.receiptId));
  const row=db.raw.prepare('SELECT * FROM interlock_feedback').get();assert.notEqual(row.receipt_hash,run.receiptId);
 }finally{db.close();}
});
