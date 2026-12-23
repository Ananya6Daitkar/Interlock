import {SCENARIOS, initialState, validateScenario} from './engine.js';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>Number(x).toLocaleString('en-US');
const agentIcon='<svg viewBox="0 0 28 28" fill="none" aria-hidden="true"><path d="M14 2 25 8v12l-11 6L3 20V8L14 2Z" stroke="currentColor" stroke-width="1.6"/><path d="m14 8 5 3v6l-5 3-5-3v-6l5-3Z" fill="currentColor" fill-opacity=".15" stroke="currentColor" stroke-width="1.4"/><circle cx="14" cy="14" r="2" fill="currentColor"/></svg>';
export function initFutures({openGuided,openTechnical,onFeedback}){
 let scenario=structuredClone(SCENARIOS[0]),result=null,step=0,selection={world:'protected',agent:scenario.agents[0].id},timer=null,busy=false,configured=false,online=false,model=null,sessionKey=null,connecting=false,connectGeneration=0,durable=false,catalog=null,catalogToken=null;
 // A session credential exists only in this module's memory. Never store it in
 // localStorage, sessionStorage, cookies, URL parameters, events or exports.
 const groqMessage=(message,tone='')=>{$('future-groq-message').textContent=message;$('future-groq-message').dataset.tone=tone;};
 function updateGroq(){
  const active=configured||Boolean(sessionKey),opt=$('future-mode').options[1],toggle=$('future-groq-toggle');
  opt.disabled=!active;opt.textContent=active?'Groq LLM agents · '+model:'Groq LLM (connect a key)';
  if(!active&&$('future-mode').value==='llm')$('future-mode').value='policy';
  toggle.hidden=!online||configured||!window.isSecureContext;toggle.textContent=sessionKey?'Disconnect Groq':'Connect Groq';
  $('future-groq-state').textContent=configured?'Hosted Groq configured.':sessionKey?'Groq verified · this tab only':online?'Policy agents work without a key.':'Gateway unavailable';
  $('future-groq-state').dataset.connected=String(active);
  toggle.disabled=busy||connecting;$('future-groq-submit').disabled=connecting||busy;$('future-groq-key').disabled=connecting||busy;
 }
 const hideConnection=()=>{connectGeneration++;connecting=false;$('future-groq-panel').hidden=true;$('future-groq-toggle').setAttribute('aria-expanded','false');$('future-groq-key').value='';groqMessage('');updateControls();};
 function forgetConnection(){sessionKey=null;if(!configured)model=null;hideConnection();updateGroq();}
 const health=async()=>{try{
  const r=await fetch('./api/health',{cache:'no-store'});if(!r.ok)throw Error('gateway not reachable');const h=await r.json();online=h.status==='online';configured=h.modelConfigured;model=h.model;durable=h.durable===true;$('future-storage').textContent=durable?'Durable state online':'Ephemeral mode';
  $('runtime-health').textContent='Server gateway online';$('runtime-health').classList.add('online');
 }catch{online=false;$('runtime-health').textContent='Server gateway offline';$('runtime-health').classList.remove('online');}updateControls();};
 $('future-groq-toggle').addEventListener('click',()=>{
   if(sessionKey){forgetConnection();return;}
   const panel=$('future-groq-panel');if(!panel.hidden){hideConnection();return;}
   panel.hidden=false;$('future-groq-toggle').setAttribute('aria-expanded','true');$('future-groq-key').focus();
 });
 $('future-groq-cancel').addEventListener('click',()=>{hideConnection();$('future-groq-toggle').focus();});
 $('future-groq-form').addEventListener('submit',async event=>{
  event.preventDefault();if(connecting||busy||!online||!window.isSecureContext)return;
  const input=$('future-groq-key');const key=input.value.trim();input.value='';
  if(!/^[A-Za-z0-9_-]{16,512}$/.test(key)){groqMessage('Enter a valid Groq API key.','bad');input.focus();return;}
  connecting=true;const generation=++connectGeneration;groqMessage('Checking model access with Groq…');updateControls();
  try{
   const r=await fetch('./api/groq/connect',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({key})});
   const info=await r.json();if(generation!==connectGeneration)return;
   if(!r.ok||!info.connected)throw Error(info.error??'Connection failed.');
   configured=info.source==='hosted';sessionKey=configured?null:key;model=info.model;connecting=false;hideConnection();updateGroq();$('future-mode').value='llm';updateControls();renderInspector();$('future-mode').focus();
  }catch(e){if(generation!==connectGeneration)return;connecting=false;groqMessage(e.message==='Failed to fetch'?'Could not reach the gateway. Try again.':e.message,'bad');updateControls();input.focus();}
 });
 // Closing or leaving the tab clears the temporary credential, including BFCache.
 window.addEventListener('pagehide',()=>forgetConnection());
 $('future-scenario').innerHTML=SCENARIOS.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join('');
 $('future-scenario').value=scenario.id;
 const stop=()=>{if(timer!==null){clearInterval(timer);timer=null;}};
 const maxStep=()=>result?Math.max(result.baseline.events.length,result.protected.events.length):0;
 const latest=(w,id)=>w?.events.slice(0,step).filter(e=>e.agent===id).at(-1);
 const finished=()=>result&&step>=maxStep();
 function updateControls(){
  $('future-run').disabled=busy||!online;$('future-run').textContent=busy?'Executing server agents…':result?'Run again ▶':'Run both futures ▶';
  $('future-add').disabled=busy||scenario.agents.length>=4||Boolean(catalogToken);
  $('future-catalog').disabled=busy||!online||!durable;$('future-recover-toggle').disabled=busy||!online||!durable;$('future-recover').disabled=busy||!durable;$('future-chaos').disabled=busy||!durable||$('future-mode').value==='llm';if($('future-mode').value==='llm')$('future-chaos').checked=false;
  $('future-scenario').disabled=busy;$('future-mode').disabled=busy;
  $('future-prev').disabled=busy||!result||step===0;$('future-next').disabled=busy||!result||finished();
  $('future-play').disabled=busy||!result;$('future-play').textContent=timer!==null?'Pause':finished()?'Replay':'Play';
  $('future-reset').disabled=busy||!result;updateGroq();
 }
 function status(e){
  if(!e)return ['Ready','idle'];
  switch(e.kind){case 'request':return ['Requesting access','waiting'];case 'read':return [e.accepted?'Read: eligible':'Read: ineligible',e.accepted?'active':'blocked'];case 'decision':return [e.decision==='execute'?'Wants to execute':'Declined',e.decision==='execute'?'active':'blocked'];case 'abort':return ['Failed closed','blocked'];default:return [e.accepted?'Committed':'Blocked',e.violations.length&&e.accepted?'danger':e.accepted?'done':'blocked'];}
 }
 function renderWorld(world,id,label){
  const w=result?.[world],event=w?.events[Math.min(step,w.events.length)-1],state=event?.state??initialState(scenario),bad=scenario.rules.filter(r=>state[r.key]>r.max),isGuard=world==='protected',guard=result?.proof?.selectedGuard;
  const guardLabel=isGuard?(guard?(guard.type==='global'?'Global transaction lock':guard.scopes.length?'Scoped lock: '+guard.scopes.join(' + '):'No lock required'):'Interlock candidate search'):'No coordination layer';
  const activeId=event?.agent,initial=step===0,complete=finished(),summary=bad.length?bad.length+' rule violation'+(bad.length===1?'':'s'):complete?'No resource violations':'Monitoring resource state';
  $(id).innerHTML='<div class="world-mobile-label">'+(isGuard?'WITH INTERLOCK':'WITHOUT INTERLOCK')+'</div><div class="world-stage-head"><span class="world-stage-pill '+(bad.length?'bad':isGuard&&complete?'good':'')+'">'+(bad.length?'CONFLICT':complete?'COMPLETED':initial?'STANDBY':'EXECUTING')+'</span><span>'+scenario.agents.length+' autonomous tasks</span></div>'+
  '<div class="digital-twin"><div class="twin-agents" style="--agent-count:'+scenario.agents.length+'">'+scenario.agents.map((a,i)=>{
   const e=latest(w,a.id),[name,tone]=status(e),selected=selection.world===world&&selection.agent===a.id;
   return '<button class="twin-agent '+tone+' '+(selected?'agent-selected ':'')+(activeId===a.id?'agent-hot':'')+'" data-world="'+world+'" data-agent="'+esc(a.id)+'" aria-pressed="'+selected+'"><span class="twin-icon">'+agentIcon+'</span><strong>'+esc(a.name)+'</strong><span class="twin-agent-status">'+esc(name)+'</span></button>';
  }).join('')+'</div><div class="twin-connections" style="--agent-count:'+scenario.agents.length+'">'+scenario.agents.map(a=>'<span class="'+(a.id===activeId?'signal-running':'')+'"></span>').join('')+'</div>'+
  '<div class="twin-gate '+(isGuard?'safe-gate':'unsafe-gate')+'"><span class="twin-gate-icon">'+(isGuard?'⌬':'⊘')+'</span><div><strong>'+esc(guardLabel)+'</strong><small>'+esc(isGuard?(guard?'Read → validate → commit':'Will inspect and verify scope'):'Snapshot-based commits')+'</small></div><span class="twin-gate-status">'+(isGuard?(result?'VERIFIED':'READY'):'BYPASSED')+'</span></div>'+
  '<div class="twin-resource-line"></div><div class="twin-resources">'+scenario.rules.map(r=>{
   const val=state[r.key],over=val>r.max,width=r.max?Math.min(100,val/r.max*100):val?100:0;
   return '<div class="twin-resource '+(over?'overflow':'')+'"><span>'+esc(r.label)+'</span><strong>'+fmt(val)+' / '+fmt(r.max)+'</strong><div class="twin-meter"><i style="width:'+width+'%"></i></div></div>';
  }).join('')+'</div></div><div class="world-outcome '+(bad.length?'world-bad':complete?'world-good':'')+'"><span>'+esc(summary)+'</span><strong>'+fmt(w?.events.slice(0,step).filter(e=>e.kind==='commit'&&e.accepted).length??0)+' committed</strong></div>';
 }
 function renderInspector(){
   const agent=scenario.agents.find(a=>a.id===selection.agent);
   if(!agent)return;
   const w=result?.[selection.world],event=latest(w,agent.id),decision=w?.events.slice(0,step).filter(e=>e.agent===agent.id&&e.kind==='decision').at(-1),[name]=status(event);
   $('future-inspector').innerHTML='<div class="future-section-head"><h2>Agent inspection</h2><span>'+esc(selection.world==='protected'?'With Interlock':'Without Interlock')+'</span></div><div class="inspected-agent"><span class="inspected-icon">'+agentIcon+'</span><div><h3>'+esc(agent.name)+'</h3><p>'+esc(name)+'</p></div></div><dl class="inspect-data"><div><dt>Tool</dt><dd>'+esc(agent.tool)+'</dd></div><div><dt>Requested effects</dt><dd>'+Object.entries(agent.effects).map(([k,v])=>esc(k)+': +'+fmt(v)).join(' · ')+'</dd></div><div><dt>Decision source</dt><dd>'+esc(decision?.source??$('future-mode').value)+'</dd></div><div><dt>Scope keys</dt><dd>'+esc(event?.keys?.join(', ')||'None acquired')+'</dd></div></dl><div class="reason-box"><strong>Decision evidence</strong><p>'+esc(decision?.reason??event?.reason??event?.message??'Run the agents and select a node to inspect its reasoning.')+'</p></div>';
 }
 function renderTimeline(){
   $('future-event-count').textContent=result?Math.min(step,result.baseline.events.length)+' / '+Math.min(step,result.protected.events.length)+' records':'No events yet';
   const list=(w,world)=>'<div class="timeline-lane '+world+'"><span>'+ (world==='baseline'?'Without Interlock':'With Interlock')+'</span>'+ (w?.events.slice(0,step).slice(-4).reverse().map(e=>'<div class="timeline-event '+(e.violations.length&&e.kind==='commit'&&e.accepted?'bad':'')+'"><span>'+String(e.sequence).padStart(2,'0')+'</span><div><strong>'+esc(e.name)+'</strong><small>'+esc(e.message)+'</small></div></div>').join('')||'<p>Awaiting execution</p>')+'</div>';
   $('future-timeline').innerHTML='<div class="timeline-lanes">'+list(result?.baseline,'baseline')+list(result?.protected,'protected')+'</div>';
 }
 function renderSummary(){
   const el=$('future-summary');
   if(!result){el.className='future-summary';el.innerHTML='<div class="future-summary-icon">◎</div><div><strong>Trigger the conflict.</strong><p>Both worlds execute independently on the server, using the same synthetic resource state. Watch their recorded tool calls unfold together.</p></div>';return;}
   if(!finished()){el.className='future-summary';el.innerHTML='<div class="future-summary-icon">⌁</div><div><strong>Two futures unfolding.</strong><p>Actual gateway events are replayed at the same event index. Cyan indicates coordination; crimson indicates a violated resource invariant.</p></div>';return;}
   const b=result.baseline,p=result.protected;
   if(result.chaos&&p.aborted&&!p.violations.length&&p.committed){el.className='future-summary summary-good';el.innerHTML='<div class="future-summary-icon">✓</div><div><strong>Interrupted worker fenced; other work proceeded.</strong><p>'+fmt(p.aborted)+' protected agent(s) aborted; '+fmt(p.committed)+' committed. '+fmt(p.violations.length)+' resource-limit violations in the protected run.</p></div>';return;}
   if(b.aborted||p.aborted){el.className='future-summary summary-bad';el.innerHTML='<div class="future-summary-icon">!</div><div><strong>Execution completed with agent failures.</strong><p>'+fmt(b.aborted)+' baseline and '+fmt(p.aborted)+' protected agents aborted safely. Inspect the agent nodes for error details. A failed model call is not evidence of a successful model decision.</p></div>';return;}
   el.className='future-summary '+(p.violations.length?'summary-bad':'summary-good');
   el.innerHTML='<div class="future-summary-icon">'+(p.violations.length?'!':'✓')+'</div><div><strong>'+ (b.violations.length?'Conflict discovered. ':'No conflict in this run. ')+(p.violations.length?'Protected run failed.':'Protected run preserved the rules.')+'</strong><p>'+fmt(b.violations.length)+' violated resource limit(s) without coordination; '+fmt(p.violations.length)+' with Interlock. '+fmt(p.committed)+' protected actions committed; '+fmt(p.blocked)+' declined, blocked or aborted.</p></div>';
 }
 function renderProof(){
   const proof=$('future-proof');proof.hidden=!finished();
   if(!finished())return;
   const p=result.proof;
   proof.innerHTML='<div class="future-section-head"><div><h2>Coordination evidence</h2><p>Independent exhaustive checker · bounded model</p></div><button class="future-outline" id="future-challenge">Challenge safeguards</button></div><div class="proof-metrics"><div><span>Unsafe unprotected schedules</span><strong class="future-red">'+fmt(p.baselineUnsafe)+' / '+fmt(p.baselineSchedules)+'</strong></div><div><span>Unsafe guarded schedules</span><strong class="future-teal">'+fmt(p.guardedUnsafe)+' / '+fmt(p.guardedSchedules)+'</strong></div><div><span>Safe interleavings vs. global lock</span><strong>'+ (p.guardedSchedules/p.globalSchedules).toFixed(1)+'×</strong></div></div><div class="proof-receipt"><div><span>SERVER RUN SHA-256 RECEIPT (protected)</span><code>'+esc(result.protected.sha256)+'</code>'+(result.receiptId?'<span class="future-receipt-code">24h recovery code: '+esc(result.receiptId)+'</span>':'')+'</div><div class="client-actions"><button class="future-outline" id="future-export">Export run evidence</button>'+(result.receiptId?'<button class="future-outline" id="future-feedback">Give feedback</button>':'')+'</div></div><p class="future-note">'+(result.durable?'Measured completed run durations: baseline '+fmt(result.baseline.elapsedMs)+' ms · protected '+fmt(result.protected.elapsedMs)+' ms. Includes database/model calls and any injected interruption. ':'')+'Counts above come from the separate schedule checker, not measured runtime throughput. The receipt hashes the run record; it is not a signed authenticity certificate.</p>';
   $('future-challenge').addEventListener('click',()=>openTechnical(scenario));
   $('future-feedback')?.addEventListener('click',()=>onFeedback?.(result.receiptId));
   $('future-export').addEventListener('click',()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='interlock-live-run.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
 }
 function render(){
   $('future-rule-title').textContent=scenario.name;$('future-rule-desc').textContent=scenario.description;$('future-agent-count').textContent=scenario.agents.length+' agents';
   renderWorld('baseline','world-base');renderWorld('protected','world-guard');renderInspector();renderTimeline();renderSummary();renderProof();
   const max=maxStep();$('future-progress').style.width=(max?step/max*100:0)+'%';$('future-step').textContent=busy?'Running on server…':result?'Event '+step+' / '+max:'Ready to execute';
   updateControls();
 }
 function play(){stop();if(!result)return;if(step>=maxStep())step=0;render();if(matchMedia('(prefers-reduced-motion: reduce)').matches){step=maxStep();render();return;}timer=setInterval(()=>{step++;if(step>=maxStep())stop();render();},380);updateControls();}
 function clear(){stop();result=null;step=0;selection={world:'protected',agent:scenario.agents[0].id};$('future-error').hidden=true;render();}

 function showCatalog(){const n=$('future-catalog-note');n.hidden=!catalog;n.textContent=catalog?'External read: '+catalog.provider+' · '+catalog.product+' · '+catalog.stock+' available · '+catalog.retrievedAt+' · reservations are test writes only.':'';}
 function setScenario(next){scenario=structuredClone(next);const select=$('future-scenario');for(const option of [...select.options])if(option.value==='catalog-live')option.remove();if(scenario.id==='catalog-live'){const option=document.createElement('option');option.value=scenario.id;option.textContent=scenario.name;select.append(option);}if([...select.options].some(x=>x.value===scenario.id))select.value=scenario.id;showCatalog();}
 $('future-scenario').addEventListener('change',()=>{const selected=SCENARIOS.find(s=>s.id===$('future-scenario').value);if(!selected)return;catalog=null;catalogToken=null;setScenario(selected);clear();});
 $('future-mode').addEventListener('change',()=>{updateControls();renderInspector();});
 $('future-catalog').addEventListener('click',async()=>{stop();busy=true;$('future-error').hidden=true;updateControls();try{const r=await fetch('./api/catalog',{cache:'no-store'}),data=await r.json();if(!r.ok)throw Error(data.error);catalog=data.catalog;catalogToken=data.catalogToken;setScenario(data.scenario);busy=false;clear();}catch(e){busy=false;$('future-error').textContent=e.message;$('future-error').hidden=false;updateControls();}});
 $('future-recover-toggle').addEventListener('click',()=>{const f=$('future-recovery');f.hidden=!f.hidden;$('future-recover-toggle').setAttribute('aria-expanded',String(!f.hidden));if(!f.hidden)$('future-receipt-id').focus();});
 $('future-recovery').addEventListener('submit',async event=>{event.preventDefault();stop();busy=true;$('future-error').hidden=true;updateControls();try{const r=await fetch('./api/receipt',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:$('future-receipt-id').value.trim()})}),data=await r.json();if(!r.ok)throw Error(data.error);catalog=data.catalog;catalogToken=null;setScenario(data.scenario);result=data;step=Math.max(result.baseline.events.length,result.protected.events.length);selection={world:'protected',agent:scenario.agents[0].id};busy=false;render();}catch(e){busy=false;$('future-error').textContent=e.message;$('future-error').hidden=false;updateControls();}});

 $('future-add').addEventListener('click',()=>{if(scenario.agents.length>=4)return;const a=structuredClone(scenario.agents[0]);a.id='extra-'+scenario.agents.length;a.name='Competing agent';scenario.agents.push(a);scenario.name+=' + contender';scenario.description+=' An additional agent now requests the same effect.';clear();});
 $('future-run').addEventListener('click',async()=>{
   stop();if(catalog&&!catalogToken){catalog=null;showCatalog();}busy=true;result=null;step=0;$('future-error').hidden=true;render();
   try{const mode=$('future-mode').value,requestBody={scenario:validateScenario(scenario),mode,chaos:$('future-chaos').checked};if(catalogToken)requestBody.catalogToken=catalogToken;if(mode==='llm'&&sessionKey)requestBody.sessionKey=sessionKey;const r=await fetch('./api/compare',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(requestBody)});const data=await r.json();if(!r.ok)throw Error(data.error??'Gateway failed');result=data;busy=false;play();}
   catch(e){busy=false;$('future-error').textContent=e.message;$('future-error').hidden=false;render();}
 });
 $('future-prev').addEventListener('click',()=>{stop();step=Math.max(0,step-1);render()});
 $('future-next').addEventListener('click',()=>{stop();step=Math.min(maxStep(),step+1);render()});
 $('future-play').addEventListener('click',()=>{if(timer!==null){stop();updateControls()}else play()});
 $('future-reset').addEventListener('click',()=>{stop();step=0;render()});
 $('future-tour').addEventListener('click',openGuided);
 for(const id of ['world-base','world-guard'])$(id).addEventListener('click',event=>{const b=event.target.closest('[data-agent]');if(!b)return;selection={world:b.dataset.world,agent:b.dataset.agent};renderInspector();for(const el of document.querySelectorAll('.twin-agent')){let on=el.dataset.world===selection.world&&el.dataset.agent===selection.agent;el.classList.toggle('agent-selected',on);el.setAttribute('aria-pressed',on);}});
 render();health();
 return{pause:()=>{stop();updateControls();}};
}
