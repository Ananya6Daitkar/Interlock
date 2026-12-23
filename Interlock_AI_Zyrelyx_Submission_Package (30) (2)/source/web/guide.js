import {SCENARIOS, explore, noGuard, synthesize, initialState} from './engine.js';
const $ = id => document.getElementById(id);
const fmt = n => Number(n).toLocaleString('en-US');
const scenario = structuredClone(SCENARIOS.find(s=>s.id==='double-resolution'));
const agentMeta = {
  refund:{label:'Refund agent',target:'Order A',description:'Issue refund',icon:'refund',tone:'blue'},
  replace:{label:'Replacement agent',target:'Order A',description:'Ship replacement',icon:'ship',tone:'violet'},
  support:{label:'Support agent',target:'Order B',description:'Resolve separate order',icon:'support',tone:'teal'}
};
const icons={
  refund:'<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" stroke="currentColor" stroke-width="1.7"/><path d="M3 9h18M7 15h3m3 0h2" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
  ship:'<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m3 7 9-4 9 4v10l-9 4-9-4V7Zm0 0 9 4 9-4m-9 4v10" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>',
  support:'<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 5h16v12h-8l-4 4v-4H4V5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8 10h8M8 13h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>'
};
export function initGuide({openLab,openArchitecture}){
  let phase='ready',baseline=null,solution=null,trace=[],pos=0,timer=null;
  const stop=()=>{if(timer!==null){clearInterval(timer);timer=null;}};
  const lastFor=id=>trace.slice(0,pos).filter(e=>e.agent===id).at(-1);
  function agentStatus(e){
    if(!e)return {text:'Waiting',tone:'idle'};
    if(e.event==='read')return e.accepted?{text:'Eligible snapshot',tone:'active'}:{text:'Ineligible snapshot',tone:'blocked'};
    return e.accepted?{text:'Action committed',tone:'done'}:{text:'Action blocked',tone:'blocked'};
  }
  function renderFlow(){
    const isProtected=phase==='safeguard'||phase==='protected-running'||phase==='complete';
    $('demo-agents').innerHTML=scenario.agents.map(a=>{
      const m=agentMeta[a.id],e=lastFor(a.id),st=agentStatus(e),current=pos>0&&trace[pos-1]?.agent===a.id&&phase.endsWith('running');
      return '<article class="flow-agent '+m.tone+' '+(current?'agent-current':'')+'"><div class="flow-agent-top"><span class="flow-icon">'+icons[m.icon]+'</span><span class="target-tag">'+m.target+'</span></div><h3>'+m.label+'</h3><p>'+m.description+'</p><span class="agent-status '+st.tone+'"><span></span>'+st.text+'</span></article>';
    }).join('');
    $('demo-gate').className='flow-gate '+(isProtected?'gate-active':phase==='conflict'?'gate-failed':'');
    $('demo-gate').innerHTML=isProtected?'<span class="gate-symbol">✓</span><div><strong>Interlock safeguard · order ID</strong><small>Only actions targeting the same order must coordinate.</small></div><span class="gate-state">VERIFIED</span>':'<span class="gate-symbol">—</span><div><strong>No coordination safeguard</strong><small>Each agent uses its own snapshot of the order.</small></div><span class="gate-state">UNPROTECTED</span>';
    const state=pos?trace[pos-1].state:initialState(scenario);
    $('demo-orders').innerHTML=scenario.rules.map((r,i)=>{
      const used=state[r.key],over=used>r.max,filled=used===r.max;
      return '<article class="flow-order '+(over?'order-over':filled?'order-complete':'')+'"><div><span class="order-label">Order '+(i===0?'A':'B')+(i===1?' · independent':'')+'</span><strong>'+used+' / '+r.max+'</strong><span class="order-unit">resolutions</span></div><div class="order-dots"><span class="'+(used>=1?'dot-filled':'')+'"></span>'+(over?'<span class="dot-extra"></span>':'')+'</div><span class="order-status">'+(over?'Rule violated':filled?'Resolved':'Awaiting action')+'</span></article>';
    }).join('');
    const total=scenario.agents.length*2;
    $('demo-step-label').textContent=phase.endsWith('running')?'Replay step '+pos+' of '+total:phase==='conflict'?'Conflict captured':phase==='complete'?'Safe replay completed':phase==='safeguard'?'Safeguard synthesized':phase==='ready'?'Ready to simulate':'Analyzing';
    $('demo-playback').style.width=(100*pos/total)+'%';
    $('demo-advance').hidden=!phase.endsWith('running');
    $('demo-log-count').textContent=pos+' event'+(pos===1?'':'s');
    const log=trace.slice(0,pos).slice(-4).reverse();
    $('demo-log').innerHTML=log.length?log.map((e,i)=>{
      const n=pos-i,viol=e.event==='commit'&&e.accepted&&e.violations.length>0;
      const line=e.event==='read'?(e.accepted?'read eligible state':'found action ineligible'):(e.accepted?'committed action':'blocked action');
      return '<div class="event-line '+(viol?'event-danger':'')+'"><span class="event-time">'+String(n).padStart(2,'0')+'</span><div><strong>'+agentMeta[e.agent].label+'</strong><span>'+line+(viol?' · constraint exceeded':'')+'</span></div></div>';
    }).join(''):'<div class="empty-log">Execution events will appear once you start the simulation.</div>';
  }
  function renderProgress(){
    const steps=[['Discover the conflict',['ready','baseline-running','conflict']],['Find a safeguard',['synthesizing','safeguard']],['Verify the fix',['protected-running','complete']]];
    const active=steps.findIndex(s=>s[1].includes(phase));
    $('demo-progress').innerHTML=steps.map(([label],i)=>'<div class="progress-step '+(i===active?'active':i<active?'done':'')+'"><span class="step-dot">'+(i<active?'✓':i+1)+'</span><span>'+label+'</span></div>').join('');
  }
  function renderInsight(){
    let heading,text,tag,action,details='';
    if(phase==='ready'){
      tag='DISCOVER';heading='Both agents think they are right.';text='A refund agent and a replacement agent can independently read the same eligible order before either makes a change. Each decision looks valid on its own.';action='Run without Interlock';
      details='<div class="why-box"><strong>Try it yourself</strong><p>Watch both agents make decisions. The order counter turns red if the company rule is violated.</p></div>';
    }else if(phase==='baseline-running'){
      tag='DISCOVER';heading='Independent decisions are unfolding.';text='Interlock is replaying a counterexample found by its exhaustive schedule explorer. Watch what happens when both agents rely on their earlier read.';action='Replaying…';
    }else if(phase==='conflict'){
      tag='CONFLICT FOUND';heading='One order was resolved twice.';text='The same customer received two resolutions because both agents acted on the earlier eligible snapshot. A system can pass individual agent tests and still fail when those agents run concurrently.';action='Find a safeguard';
      details='<div class="insight-stat negative"><strong>'+fmt(baseline.unsafe)+' / '+fmt(baseline.total)+'</strong><span>unprotected schedules violated a modeled rule.</span></div>';
    }else if(phase==='synthesizing'){
      tag='SYNTHESIZE';heading='Testing coordination candidates.';text='The search agent evaluates declared scope tags, rejects any candidate with a violating schedule, and independently replays the selected policy.';action='Analyzing…';
    }else if(phase==='safeguard'){
      tag='SAFEGUARD FOUND';heading='Coordinate only the conflicting order.';text='Interlock inferred that actions sharing the same order ID must be coordinated across their read and commit. The separate order is not unnecessarily locked.';action='Replay with Interlock';
      details='<div class="guard-snippet"><div><span>GENERATED RULE</span><code>acquire(order_id)</code><code>read → validate → commit</code><code>release(order_id)</code></div><span class="rule-check">✓</span></div><p class="proof-note">'+fmt(solution.verification.tried)+' possible schedules independently replayed.</p>';
    }else if(phase==='protected-running'){
      tag='VERIFY';heading='The safeguard is active.';text='The first resolution commits. The competing request must re-read the order and loses eligibility. A different order can still proceed.';action='Replaying…';
    }else{
      tag='VERIFIED';heading='Conflict prevented. Work continues.';text='The protected execution respects both order limits. The selected policy prevents every violation in this bounded model, without serializing unrelated transactions.';action='Challenge the safeguard';
      details='<div class="insight-stat positive"><strong>'+fmt(solution.verification.violations)+' / '+fmt(solution.verification.admissible)+'</strong><span>unsafe schedules after scoped coordination.</span></div><p class="proof-note">Next: try a more difficult case that needs two different coordination scopes.</p>';
    }
    $('demo-stage-tag').textContent=tag;$('demo-stage-tag').className='insight-tag '+(phase==='conflict'?'negative':phase==='safeguard'||phase==='complete'?'positive':'');
    $('demo-insight-heading').textContent=heading;$('demo-insight-text').textContent=text;$('demo-insight-details').innerHTML=details;
    $('demo-action').textContent=action;$('demo-action').disabled=phase.endsWith('running')||phase==='synthesizing';
    $('demo-reset').disabled=phase==='ready';
    $('hero-start').textContent=phase==='ready'?'Start live demo ▶':phase==='complete'?'Replay the demo':'Continue demo';
    const evidence=$('demo-evidence');
    evidence.hidden=phase!=='complete';
    if(phase==='complete')evidence.innerHTML='<div class="evidence-header"><div><h2>Why the targeted safeguard matters</h2><p>Three strategies, evaluated against exactly the same modeled workload.</p></div><button class="button subtle" id="demo-detail-btn">Inspect evidence</button></div><div class="strategy-grid"><article class="strategy-card"><span>NO SAFEGUARD</span><strong class="danger">'+fmt(baseline.unsafe)+'</strong><p>violating schedules out of '+fmt(baseline.total)+'</p><div class="strategy-track"><div class="danger-fill" style="width:'+100*baseline.unsafe/baseline.total+'%"></div></div></article><article class="strategy-card"><span>GLOBAL LOCK</span><strong>'+fmt(solution.serial.total)+'</strong><p>safe admissible schedules</p><div class="strategy-track"><div style="width:'+100*solution.serial.total/baseline.total+'%"></div></div></article><article class="strategy-card strategy-selected"><span>INTERLOCK</span><strong class="success">'+fmt(solution.selected.total)+'</strong><p>safe admissible schedules · '+(solution.selected.total/solution.serial.total).toFixed(1)+'× global lock</p><div class="strategy-track"><div class="safe-fill" style="width:'+100*solution.selected.total/baseline.total+'%"></div></div></article></div><p class="proof-note">Schedule counts measure possible interleavings, not measured execution speed.</p>';
    if(phase==='complete')$('demo-detail-btn').addEventListener('click',()=>openLab('double-resolution'));
  }
  function render(){renderProgress();renderFlow();renderInsight();}
  function finish(){
    stop();pos=trace.length;
    phase=phase==='baseline-running'?'conflict':'complete';
    render();
  }
  function play(nextPhase,events){
    stop();phase=nextPhase;trace=events;pos=0;render();
    timer=setInterval(()=>{pos++;if(pos>=trace.length){finish();return;}renderFlow();},650);
  }
  function reset(){
    stop();phase='ready';baseline=null;solution=null;trace=[];pos=0;render();
  }
  function action(){
    if(phase==='ready'){
      baseline=explore(scenario,noGuard());
      play('baseline-running',baseline.unsafeWitness);
    }else if(phase==='conflict'){
      phase='synthesizing';render();
      setTimeout(()=>{if(phase!=='synthesizing')return;solution=synthesize(scenario);phase='safeguard';trace=[];pos=0;render();},80);
    }else if(phase==='safeguard'){
      play('protected-running',solution.selected.safeWitness);
    }else if(phase==='complete')openLab('mixed-conflicts',true);
  }
  function goToDemo(){ $('guided-experience').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'}); }
  $('hero-start').addEventListener('click',()=>{if(phase==='complete')reset();goToDemo();if(phase==='ready')action();});
  $('hero-lab').addEventListener('click',()=>openLab('mixed-conflicts'));
  $('demo-action').addEventListener('click',action);
  $('demo-reset').addEventListener('click',reset);
  $('demo-advance').addEventListener('click',()=>{if(phase.endsWith('running'))finish();});
  $('demo-architecture').addEventListener('click',openArchitecture);
  render();
  return {pause:()=>{if(phase.endsWith('running'))finish();}};
}
