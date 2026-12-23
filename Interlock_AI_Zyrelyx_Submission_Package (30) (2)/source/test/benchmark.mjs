import {benchmark} from '../web/engine.js';
const rows=benchmark();
console.table(rows.map(({name,kind,baseline,unsafe,serial,selected,guard,verified})=>({name,kind,baseline,unsafe,serial,selected,guard,verified})));
console.log(JSON.stringify({cases:rows.length,verified:rows.filter(r=>r.verified).length,rawSchedulesChecked:rows.reduce((a,r)=>a+r.checked,0),baselineViolations:rows.reduce((a,r)=>a+r.unsafe,0)}));
