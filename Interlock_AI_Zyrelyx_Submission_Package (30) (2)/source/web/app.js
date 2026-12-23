import {SCENARIOS, VERSION, synthesize, benchmark, guardName, initialState, validateScenario} from './engine.js';
import {initGuide} from './guide.js';
import {initFutures} from './futures.js';
import {initDeveloperLab} from './devlab.js';
import {initStagingDemo} from './staging-ui.js';
import {initPitch} from './pitch.js';
import {initFeedback} from './feedback-ui.js';
import {initSmoke} from './smoke-ui.js';
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number(n).toLocaleString('en-US');
const pct=(n,d)=>d?(100*n/d).toFixed(1)+'%':'—';
const ratio=(a,b)=>b?(a/b).toFixed(1)+'×':'—';
let scenarios=structuredClone(SCENARIOS),current=scenarios.find(s=>s.id==='mixed-conflicts'),result=null,step=0,timer=null,benchRows=null;
let guide=null,futures=null;
const pageNames={futures:'Two futures',demo:'Guided walkthrough',lab:'Conflict lab',benchmark:'Benchmark',editor:'Scenario editor',architecture:'Architecture',developer:'Developer API',pitch:'Judge presentation',feedback:'Feedback & validation',research:'Research & evidence'};
function navigate(page){
  if(!pageNames[page])page='futures';
  document.querySelectorAll('.page').forEach(el=>{let active=el.id==='page-'+page;el.classList.toggle('active',active);el.hidden=!active;});
  document.querySelectorAll('.nav-link').forEach(el=>{let active=el.dataset.page===page;el.classList.toggle('active',active);if(active)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');});
  $('crumb').textContent=pageNames[page];if(page!=='lab')stopReplay();if(page!=='demo')guide?.pause();if(page!=='futures')futures?.pause();location.hash=page;
  window.scrollTo({top:0,behavior:'instant'});
}
document.querySelectorAll('.nav-link').forEach(b=>b.addEventListener('click',()=>navigate(b.dataset.page)));
window.addEventListener('hashchange',()=>{const p=location.hash.slice(1);if(pageNames[p]&&$('page-'+p).hidden)navigate(p);});
function options(){
  $('scenario-select').innerHTML=scenarios.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join('');
  $('scenario-select').value=current.id;
  $('editor-sample').innerHTML=SCENARIOS.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join('');
  $('editor-sample').value='mixed-conflicts';
}
function scenarioMeta(){
  $('scenario-desc').textContent=current.description;$('agent-count').textContent=current.agents.length+' agents';$('rule-count').textContent=current.rules.length+' invariants';
}
function status(msg,type='neutral'){$('run-status').className='pill '+type;$('run-status').textContent=msg;}
function metric(label,value,note,cls=''){return '<article class="metric"><label>'+esc(label)+'</label><strong class="'+cls+'">'+esc(value)+'</strong><p>'+esc(note)+'</p></article>';}
function traceView(events,container,done){
  container.innerHTML='<div class="trace">'+events.map((e,i)=>{
    const isPending=i>=step,currentStep=i===step-1,hasViolation=e.violations.length>0&&i<step;
    const label=e.event==='read'?(e.accepted?'Eligible snapshot':'Ineligible snapshot'):(e.accepted?'Commit accepted':'Commit blocked');
    let style=hasViolation?'danger':e.event==='commit'&&!e.accepted?'success':'';
    const newViolation=hasViolation&&e.violations.some(v=>(events[i-1]?.state?.[v.key]??0)<=v.limit);
    const stateLabel=newViolation?'Violation created':hasViolation?'Violation persists':label;
    return '<div class="trace-item '+(isPending?'pending ':'')+(currentStep?'current ':'')+(hasViolation?'violating':'')+'"><span class="step-index">'+String(i+1).padStart(2,'0')+'</span><div class="trace-agent">'+esc(e.name)+'<span class="trace-action">'+esc(e.event==='read'?'Read state':e.tool)+'</span></div><span class="trace-status '+style+'">'+esc(isPending?'Pending':stateLabel)+'</span></div>';
  }).join('')+'</div>';
}
function stateView(trace,container){
  const data=step>0?trace[Math.min(step,trace.length)-1].state:initialState(current);
  container.innerHTML='<h4>Resource state at step '+step+'</h4><div class="resource-list">'+current.rules.map(r=>{
    const v=data[r.key],over=v>r.max,progress=Math.min(100,r.max===0?(v>0?100:0):v/r.max*100);
    return '<div class="resource"><span class="resource-name" title="'+esc(r.label)+'">'+esc(r.label)+'</span><span class="track"><span class="fill '+(over?'over':'')+'" style="width:'+progress+'%;display:block"></span></span><span class="resource-value '+(over?'danger':'')+'">'+fmt(v)+'/'+fmt(r.max)+'</span></div>';
  }).join('')+'</div>';
}
function showTraces(){
  if(!result)return;
  const base=result.baseline.unsafeWitness??result.baseline.safeWitness,chosen=result.selected.safeWitness;
  const max=current.agents.length*2;
  $('step-label').textContent='Step '+step+' / '+max;
  $('back-step').disabled=step===0;$('next-step').disabled=step===max;
  traceView(base,$('baseline-trace'));traceView(chosen,$('guard-trace'));
  stateView(base,$('baseline-state'));stateView(chosen,$('guard-state'));
}
function stopReplay(){if(timer!==null){clearInterval(timer);timer=null;}$('play-trace').textContent='Replay';}
function render(){
  const {baseline:b,serial,selected:s,verification:v,candidates}=result;
  $('metrics').innerHTML=metric('Unsafe baseline schedules',fmt(b.unsafe),pct(b.unsafe,b.total)+' of '+fmt(b.total)+' modeled interleavings','danger')+
    metric('Unsafe guarded schedules',fmt(s.unsafe),fmt(s.total)+' admissible schedules · '+(v.verified?'independently verified':'verification incomplete'),'success')+
    metric('Admissible vs. global lock',ratio(s.total,serial.total),fmt(s.total)+' scoped vs '+fmt(serial.total)+' serialized schedules','blue');
  $('baseline-chip').textContent=b.unsafe?'Conflict found':'No conflict';$('baseline-chip').className='pill '+(b.unsafe?'danger-bg':'success-bg');
  $('guard-title').textContent=guardName(s.guard);$('guard-chip').textContent=v.verified?'Verified':'Inconclusive';$('guard-chip').className='pill '+(v.verified?'success-bg':'danger-bg');
  const scope=s.guard.type==='global'?'Fallback: serialize every transaction.':s.guard.scopes.length?'Lock by '+s.guard.scopes.map(k=>'<code>'+esc(k)+'</code>').join(' and ')+' for the full read-to-commit region. Unrelated keys remain independent.':'No locks are needed for this modeled scenario.';
  $('guard-details').innerHTML='<div><span class="kicker success">SELECTED RULE</span><h3>'+esc(guardName(s.guard))+'</h3><p>'+scope+'</p><p>Maximum simultaneous in-flight agents: <strong>'+fmt(s.maxActive)+'</strong> (global lock: '+fmt(serial.maxActive)+').</p></div><div><span class="pill '+(v.verified?'success-bg':'danger-bg')+'">'+(v.verified?'Independent replay passed':'Replay incomplete')+'</span><p style="margin-top:8px">'+fmt(v.tried)+' raw schedules replayed<br>'+fmt(v.admissible)+' admitted · '+fmt(v.violations)+' violations</p></div>';
  $('candidates').innerHTML='<div class="table-wrap"><table class="data-table"><thead><tr><th>Candidate rule</th><th class="num">Admissible</th><th class="num">Violations</th><th class="num">Peak in-flight</th><th>Result</th><th>Challenge</th></tr></thead><tbody>'+candidates.map((c,i)=>'<tr class="'+(c===s?'selected-row':'')+'"><td><strong>'+esc(guardName(c.guard))+'</strong>'+(c===s?'<span class="table-label">Selected by bounded search</span>':'')+'</td><td class="num">'+fmt(c.total)+'</td><td class="num '+(c.unsafe?'danger':'success')+'">'+fmt(c.unsafe)+'</td><td class="num">'+fmt(c.maxActive)+'</td><td><span class="pill '+(c.unsafe?'danger-bg':'success-bg')+'">'+(c.unsafe?'Rejected':'Safe in model')+'</span></td><td><button class="inspect-btn" data-inspect="'+i+'">'+(c.unsafe?'See failure':'See trace')+'</button></td></tr>').join('')+'</tbody></table></div>';
  $('candidate-explorer').hidden=true;
  document.querySelectorAll('[data-inspect]').forEach(btn=>btn.addEventListener('click',()=>inspectCandidate(Number(btn.dataset.inspect),true)));
  showTraces();
}
function inspectCandidate(index,scroll=false){
  if(!result)return;
  const c=result.candidates[index];if(!c)return;
  const events=c.unsafeWitness??c.safeWitness;
  const failIndex=events.findIndex(e=>e.violations.length>0);
  const violation=failIndex>=0?events[failIndex].violations[0]:null;
  const visible=failIndex>=0?events.slice(0,failIndex+1):events;
  const node=$('candidate-explorer');node.hidden=false;
  node.innerHTML='<div class="challenge-title"><div><h3>Safeguard challenge: '+esc(guardName(c.guard))+'</h3><p>Inspect a concrete execution from this candidate, rather than trusting a score.</p></div><span class="pill '+(c.unsafe?'danger-bg':'success-bg')+'">'+fmt(c.unsafe)+' unsafe / '+fmt(c.total)+' admitted</span></div>'+
  (violation?'<div class="witness-summary"><strong>Failed:</strong> '+esc(violation.label)+' reached '+fmt(violation.actual)+' against a limit of '+fmt(violation.limit)+'. This counterexample proves the candidate is insufficient in this model.</div>':'<div class="witness-summary safe"><strong>No violations found in this bounded model.</strong> This candidate admits '+fmt(c.total)+' schedules. '+(c===result.selected?'The independent checker also verified the selected guard.':'Inspect the selected guard for independent verification.')+'</div>')+
  '<div class="witness-steps">'+visible.map((e,i)=>'<div class="witness-step '+(i===failIndex?'witness-bad':'')+'"><strong>'+esc(e.name)+'</strong><span>'+esc(e.event==='read'?'Read · '+(e.accepted?'eligible':'ineligible'):'Commit · '+(e.accepted?'accepted':'blocked'))+'</span></div>').join('')+'</div>';
  if(scroll)node.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'center'});
}
function openLab(id,challenge=false){
  current=scenarios.find(s=>s.id===id)||current;$('scenario-select').value=current.id;navigate('lab');analyze();
  if(challenge&&result){const index=result.candidates.findIndex(c=>c.guard.type==='scoped'&&c.guard.scopes.join(',')==='order');if(index>=0)inspectCandidate(index,true);}
}
function analyze(){
  stopReplay();scenarioMeta();$('lab-alert').hidden=true;$('run-btn').disabled=true;status('Analyzing…');
  try{
    result=synthesize(current);
    if(!result.selected)throw new Error('No safe candidate. Execution remains blocked.');
    step=current.agents.length*2;render();status(result.status==='verified'?'Verified':'Inconclusive',result.status==='verified'?'success-bg':'danger-bg');$('export-btn').disabled=false;
  }catch(e){$('lab-alert').textContent=e.message;$('lab-alert').hidden=false;status('Analysis failed','danger-bg');$('export-btn').disabled=true;}
  finally{$('run-btn').disabled=false;}
}
$('run-btn').addEventListener('click',()=>{status('Analyzing…');$('run-btn').disabled=true;setTimeout(analyze,30);});
$('scenario-select').addEventListener('change',()=>{current=scenarios.find(s=>s.id===$('scenario-select').value);analyze();});
$('back-step').addEventListener('click',()=>{stopReplay();step=Math.max(0,step-1);showTraces();});
$('next-step').addEventListener('click',()=>{stopReplay();step=Math.min(current.agents.length*2,step+1);showTraces();});
$('play-trace').addEventListener('click',()=>{
  if(timer!==null){stopReplay();return;}
  step=0;showTraces();$('play-trace').textContent='Pause';
  timer=setInterval(()=>{step++;showTraces();if(step>=current.agents.length*2)stopReplay();},650);
});
function download(name,data){
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('export-btn').addEventListener('click',()=>{if(result)download('interlock-'+current.id+'-evidence.json',{engineVersion:VERSION,generatedAt:new Date().toISOString(),boundary:'Exhaustive only for declared bounded model; no production claims.',...result});});
function showBenchmark(){
  const cases=benchRows.length,verified=benchRows.filter(r=>r.verified).length,checked=benchRows.reduce((n,r)=>n+r.checked,0),unsafe=benchRows.reduce((n,r)=>n+r.unsafe,0);
  $('benchmark-metrics').innerHTML=metric('Independently verified cases',verified+' / '+cases,'Reference scenarios + parameter-shifted variants','success')+
    metric('Raw schedules replayed',fmt(checked),'Independent verification passes across all cases','blue')+
    metric('Unsafe baseline schedules',fmt(unsafe),'Unprotected modeled interleavings','danger');
  $('benchmark-results').className='table-wrap';$('benchmark-results').innerHTML='<table class="data-table"><thead><tr><th>Scenario</th><th class="num">Baseline unsafe / all</th><th class="num">Global lock</th><th class="num">Interlock</th><th>Selected rule</th><th>Checked</th></tr></thead><tbody>'+benchRows.map(r=>'<tr><td><strong>'+esc(r.name)+'</strong><span class="table-label">'+esc(r.kind)+' · '+r.n+' agents</span></td><td class="num '+(r.unsafe?'danger':'')+'">'+fmt(r.unsafe)+' / '+fmt(r.baseline)+'</td><td class="num">'+fmt(r.serial)+'</td><td class="num">'+fmt(r.selected)+'</td><td>'+esc(r.guard)+'</td><td><span class="pill '+(r.verified?'success-bg':'danger-bg')+'">'+(r.verified?'Verified':'Failed')+'</span></td></tr>').join('')+'</tbody></table>';
  $('benchmark-export').disabled=false;
}
$('benchmark-run').addEventListener('click',()=>{
  $('benchmark-run').disabled=true;$('benchmark-run').textContent='Running…';
  setTimeout(()=>{try{benchRows=benchmark();showBenchmark();}catch(e){$('benchmark-results').textContent=e.message;}finally{$('benchmark-run').disabled=false;$('benchmark-run').textContent='Run benchmark';}},30);
});
$('benchmark-export').addEventListener('click',()=>{if(benchRows)download('interlock-benchmark.json',{engineVersion:VERSION,generatedAt:new Date().toISOString(),boundary:'Bounded reference fixtures and parameter variants; not production throughput.',results:benchRows});});
function populateEditor(){$('scenario-json').value=JSON.stringify(SCENARIOS.find(s=>s.id===$('editor-sample').value),null,2);$('editor-error').hidden=true;}
$('editor-sample').addEventListener('change',populateEditor);$('reset-editor').addEventListener('click',populateEditor);
$('editor-run').addEventListener('click',()=>{
  try{
    const s=validateScenario(JSON.parse($('scenario-json').value));s.id='custom-'+Date.now();
    s.name=s.name+' (custom)';scenarios.push(s);current=s;$('scenario-select').innerHTML=scenarios.map(v=>'<option value="'+esc(v.id)+'">'+esc(v.name)+'</option>').join('');$('scenario-select').value=s.id;$('editor-error').hidden=true;navigate('lab');analyze();
  }catch(e){$('editor-error').textContent=e.message;$('editor-error').hidden=false;}
});
$('arch-flow').innerHTML=[['Contracts','Agents, resource tags, effect limits'],['Discover','Detect baseline counterexample'],['Synthesize','Enumerate candidate scope sets'],['Verify','Independent schedule replay'],['Evidence','Guard, witness and verification report']].map(([a,b],i)=>'<div class="arch-node"><span class="arch-number">0'+(i+1)+'</span><strong>'+a+'</strong><p>'+b+'</p></div>').join('');
options();populateEditor();analyze();guide=initGuide({openLab,openArchitecture:()=>navigate('architecture')});
const feedback=initFeedback();
futures=initFutures({onFeedback:id=>{feedback.setReceipt(id);navigate('feedback');},openGuided:()=>navigate('demo'),openTechnical:(scenario)=>{
 const s=validateScenario(scenario);s.id='live-'+Date.now();s.name+=' (live run model)';scenarios.push(s);current=s;
 $('scenario-select').innerHTML=scenarios.map(v=>'<option value="'+esc(v.id)+'">'+esc(v.name)+'</option>').join('');
 $('scenario-select').value=s.id;navigate('lab');analyze();const i=result.candidates.findIndex(c=>c.unsafe>0&&c.guard.scopes.length>0);if(i>=0)inspectCandidate(i,true);
}});
initDeveloperLab();initStagingDemo();initSmoke();initPitch({navigate});
navigate(pageNames[location.hash.slice(1)]?location.hash.slice(1):'futures');
