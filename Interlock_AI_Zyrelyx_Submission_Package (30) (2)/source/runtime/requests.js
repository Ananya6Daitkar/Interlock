export async function readBoundedJSON(request,maxBytes){
 const declared=request.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>maxBytes))throw Error('Body too large.');
 if(!request.body)throw Error('Missing body.');
 const reader=request.body.getReader();let n=0,parts=[];
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>maxBytes){await reader.cancel();throw Error('Body too large.');}parts.push(value);}
  const bytes=new Uint8Array(n);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
  const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if(!body||typeof body!=='object'||Array.isArray(body))throw Error('Expected JSON object.');
  return body;
 }finally{reader.releaseLock();}
}
