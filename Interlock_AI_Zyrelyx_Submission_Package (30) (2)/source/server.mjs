import {createServer} from 'node:http';
import worker from './dist/server/index.js';
import {LocalD1} from './runtime/local-d1.mjs';
const DB=new LocalD1(process.env.INTERLOCK_DB_PATH||'.interlock-state.sqlite');
const port=Number(process.env.PORT||3000),host=process.env.HOST||'0.0.0.0';
createServer(async(req,res)=>{
 try{
  let chunks=[],size=0;
  for await(const chunk of req){size+=chunk.length;if(size>65536){res.writeHead(413).end();return;}chunks.push(chunk);}
  const request=new Request('http://localhost:'+port+req.url,{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)});
  const out=await worker.fetch(request,{...process.env,DB});res.writeHead(out.status,Object.fromEntries(out.headers));res.end(Buffer.from(await out.arrayBuffer()));
 }catch(e){res.writeHead(500,{'Content-Type':'application/json'}).end(JSON.stringify({error:'Server request failed'}));}
}).listen(port,host,()=>console.log('Interlock agent runtime: http://'+host+':'+port));
