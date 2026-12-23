import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
// Local adapter mirrors the D1 prepared-statement subset used by the worker.
// Hosted runtime uses actual D1; this adapter is never bundled into the Worker.
export class LocalD1 {
  constructor(path=':memory:'){
    this.raw=new DatabaseSync(path);
    this.raw.exec('PRAGMA busy_timeout=5000;');
    for(const name of readdirSync(new URL('../drizzle/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())this.raw.exec(readFileSync(new URL('../drizzle/'+name,import.meta.url),'utf8'));
  }
  prepare(sql){const statement=this.raw.prepare(sql);let args=[];const wrapper={bind(...values){args=values;return wrapper;},async first(){return statement.get(...args)??null;},async run(){const r=statement.run(...args);return {success:true,meta:{changes:Number(r.changes)}};}};return wrapper;}
  close(){this.raw.close();}
}
