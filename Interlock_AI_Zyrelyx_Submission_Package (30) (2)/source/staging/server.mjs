import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from './worker.js';
export function startStagingTool({token,dbPath=':memory:',port=0}){
 if(!/^[0-9a-f]{64}$/.test(token??''))throw Error('STAGING_TOOL_TOKEN must be a 256-bit hex secret.');
 const raw=new DatabaseSync(dbPath);raw.exec('PRAGMA busy_timeout=5000;');raw.exec(readFileSync(new URL('./0000_staging.sql',import.meta.url),'utf8'));
 const DB={prepare(sql){const stmt=raw.prepare(sql);return {bind(...a){return {async run(){return {meta:{changes:Number(stmt.run(...a).changes)}};},async first(){return stmt.get(...a)??null;}};}};}};
 const server=createServer(async(req,res)=>{try{let n=0,chunks=[];for await(const part of req){n+=part.length;if(n>4096){res.writeHead(413).end();return;}chunks.push(part);}const out=await worker.fetch(new Request('http://localhost'+req.url,{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)}),{DB,STAGING_TOOL_TOKEN:token});res.writeHead(out.status,Object.fromEntries(out.headers));res.end(await out.text());}catch{res.writeHead(500).end();}});
 return new Promise(resolve=>server.listen(port,'127.0.0.1',()=>resolve({origin:'http://127.0.0.1:'+server.address().port,raw,close:()=>new Promise(r=>server.close(()=>{raw.close();r();}))})));
}
if(process.argv[1]&&import.meta.url===new URL('file://'+process.argv[1]).href){
 const service=await startStagingTool({token:process.env.STAGING_TOOL_TOKEN,dbPath:process.env.STAGING_DB_PATH||'.interlock-staging.sqlite',port:Number(process.env.STAGING_PORT||3001)});
 console.log('Staging tool listening: '+service.origin);
 process.on('SIGTERM',()=>service.close().then(()=>process.exit(0)));
}
