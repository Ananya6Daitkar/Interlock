import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
const webFiles=['index.html','styles.css','app.js','engine.js','guide.js','futures.js','devlab.js','sdk.js','runtime-benchmark.json','staging-ui.js','pitch.js','feedback-ui.js','smoke-ui.js','submission.md'];
const assets=Object.fromEntries(await Promise.all(webFiles.map(async f=>['/'+f,await readFile('web/'+f,'utf8')])));
const code=(await Promise.all(['web/engine.js','runtime/gateway.js','runtime/durable.js','runtime/requests.js','runtime/clients.js','runtime/staging.js','runtime/feedback.js','runtime/smoke.js','runtime/api.js'].map(async f=>(await readFile(f,'utf8')).replace(/^import .*?;\s*$/gm,'').replace(/^export /gm,'')))).join('\n\n');
const handler=`
const ASSETS=${JSON.stringify(assets)};
const TYPES={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.md':'text/markdown; charset=utf-8'};
export default {async fetch(request,env={},ctx){
  const url=new URL(request.url);if(url.pathname.startsWith('/api/'))return handleAPI(request,env);
  if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405});
  const path=url.pathname==='/'?'/index.html':url.pathname;
  if(!Object.hasOwn(ASSETS,path))return new Response('Not found',{status:404});
  const ext=path.slice(path.lastIndexOf('.'));
  return new Response(request.method==='HEAD'?null:ASSETS[path],{headers:{'Content-Type':TYPES[ext]||'text/plain','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'"}});
}};
`;
await rm('dist',{recursive:true,force:true});
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js',code+'\n'+handler);
await writeFile('dist/.openai/hosting.json',await readFile('.openai/hosting.json','utf8'));
console.log('Built single-module Worker with embedded web assets.');
