export function initSmoke(){
 const $=id=>document.getElementById(id),button=$('smoke-run'),exportButton=$('smoke-export'),status=$('smoke-status'),table=$('smoke-results');let report=null;
 const labels={baseline:'Stale-read baseline',global:'Global serialization',scoped:'Interlock scoped'};
 async function sample(strategy){const start=performance.now();try{const r=await fetch('/api/smoke/sample',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({strategy})});const body=await r.json();return r.ok?{...body,rttMs:Math.round(performance.now()-start),ok:true}:{strategy,ok:false,error:body.error??'Request failed'};}catch{return {strategy,ok:false,error:'Network response unavailable'};}}
 button.addEventListener('click',async()=>{button.disabled=exportButton.disabled=true;table.replaceChildren();const samples=[];try{
  for(const strategy of Object.keys(labels)){status.textContent='Running 4 parallel '+labels[strategy]+' samples…';const results=await Promise.all(Array.from({length:4},()=>sample(strategy)));samples.push(...results);const completed=results.filter(s=>s.ok),times=completed.map(s=>s.rttMs).sort((a,b)=>a-b),n=times.length;const median=n?Math.round((times[Math.floor((n-1)/2)]+times[Math.floor(n/2)])/2):'—';const row=document.createElement('tr');
   for(const value of [labels[strategy],n+' / 4',completed.reduce((sum,x)=>sum+(x.violations>0),0),completed.reduce((sum,x)=>sum+x.aborted,0),median,n?times[n-1]:'—']){const cell=document.createElement('td');cell.textContent=value;row.append(cell);}table.append(row);
  }
  report={timestamp:new Date().toISOString(),origin:location.origin,boundary:'Four concurrent HTTP samples per strategy; controlled synthetic fixed fixture, 20 ms artificial policy delay; browser round-trip latency, no production capacity claim.',samples};
  const complete=samples.filter(s=>s.ok).length;status.textContent=complete+' / 12 samples completed'+(complete!==12?'; incomplete requests are recorded in the export.':'. Export measured results for the judges.');exportButton.disabled=false;
 }finally{button.disabled=false;}});
 exportButton.addEventListener('click',()=>{if(!report)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='interlock-smoke-test.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
}
