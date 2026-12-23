// Interlock SDK: same-origin browser clients or Node 22+ HTTP clients.
// Keep capabilities in memory and give each independent agent only its own.
export function interlockClient(base, {fetcher=fetch}={}){
  const root=new URL(base);
  async function post(path,body){
    const response=await fetcher(new URL(path,root),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
    let data;try{data=await response.json();}catch{data={error:'Invalid gateway response.'};}
    if(!response.ok){const e=new Error(data.error??'Gateway rejected request.');e.status=response.status;throw e;}
    return data;
  }
  const createWorkspace=(scenarioId,{faultMode=false}={})=>post('/api/client/workspace',{scenarioId,faultMode});
  const agentClient=({id,credential})=>{
    const step=(action,args={})=>post('/api/client/step',{agentId:id,credential,action,...args});
    return {read:()=>step('read'),decide:(lease,decision)=>step('decide',{lease,decision}),commit:lease=>step('commit',{lease}),abort:lease=>step('abort',{lease}),retry:()=>step('retry')};
  };
  const inspect=controller=>post('/api/client/step',{credential:controller,action:'inspect'});
  return {createWorkspace,agentClient,inspect};
}
