import test from 'node:test';
import assert from 'node:assert/strict';
import {SCENARIOS,explore,verify,synthesize,validateScenario,globalGuard,guardName,benchmark} from '../web/engine.js';
test('two conflicting agents: exact 6 interleavings, 4 violations, scoped guard has 2 safe paths',()=>{
  const s=structuredClone(SCENARIOS[0]);s.agents=s.agents.slice(0,2);
  const r=synthesize(s);assert.equal(r.baseline.total,6);assert.equal(r.baseline.unsafe,4);assert.equal(r.selected.total,2);assert.equal(r.selected.unsafe,0);assert.equal(r.status,'verified');
});
test('scoped coordination preserves more schedules than global serialization',()=>{
  const r=synthesize(SCENARIOS[0]);assert.deepEqual(r.selected.guard.scopes,['order']);assert(r.selected.total>r.serial.total);assert.equal(r.verification.violations,0);
});
test('compound conflict requires both order and SKU scopes',()=>{
  const r=synthesize(SCENARIOS[3]);assert.deepEqual(r.selected.guard.scopes,['order','sku']);assert(r.selected.total>r.serial.total);assert(r.candidates.filter(c=>c.guard.type==='scoped'&&c.guard.scopes.length===1).every(c=>c.unsafe>0));
});
test('independent orders require no guard',()=>{const r=synthesize(SCENARIOS[4]);assert.equal(r.baseline.unsafe,0);assert.equal(r.selected.guard.scopes.length,0);assert.equal(r.selected.total,r.baseline.total);});
test('global fallback when no shared metadata exists',()=>{const r=synthesize(SCENARIOS[5]);assert.equal(r.selected.guard.type,'global');assert(r.verification.verified);});
test('independent checker agrees with explorer on every candidate in all reference fixtures',()=>{
  for(const scenario of SCENARIOS){for(const c of synthesize(scenario).candidates){const v=verify(scenario,c.guard);assert.equal(v.admissible,c.total);assert.equal(v.violations,c.unsafe);}}
});
test('rejects invalid data and unsupported negative effects',()=>{const s=structuredClone(SCENARIOS[0]);s.agents[0].effects['resolution:A']=-1;assert.throws(()=>validateScenario(s));});
test('all reference and variant scenarios independently verify',()=>{const rows=benchmark();assert.equal(rows.length,18);assert(rows.every(r=>r.verified));assert(rows.some(r=>r.selected>r.serial));});
