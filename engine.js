'use strict';
const Relay = (() => {
  const data = typeof module === 'undefined' ? CLOCK_DATA : require('./rules');
  const own = (obj,k) => Object.prototype.hasOwnProperty.call(obj,k);
  const pad = n => String(n).padStart(2,'0');
  const clock = m => pad(Math.floor(m/60))+':'+pad(m%60);
  const minutes = s => Number(s.slice(0,2))*60+Number(s.slice(3));
  const iso = t => new Date(t*60000).toISOString().slice(0,10);
  const keys = ['year','before','after','source','target','start','read','runtime','buffer','limit','weekdays'];
  function validate(c) {
    if (!c || typeof c !== 'object' || keys.some(k=>!own(c,k)) ||
        Object.keys(c).some(k=>!keys.includes(k))) throw Error('Expected exactly these fields: '+keys.join(', '));
    if (!data.years.includes(c.year) || typeof c.weekdays!=='boolean') throw Error('Check year and weekdays.');
    for (const v of [c.before,c.after]) {
      if (typeof v!=='string'||!own(data.rules,v)) throw Error('Unknown rule release.');
      for (const z of [c.source,c.target]) if(typeof z!=='string'||!own(data.rules[v],z))
        throw Error('Choose a time zone available in both releases.');
    }
    for(const s of [c.start,c.read]) if(typeof s!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) throw Error('Use 24-hour HH:MM times.');
    for(const [k,max] of [['runtime',1440],['buffer',240],['limit',180]])
      if(!Number.isInteger(c[k])||c[k]<0||c[k]>max) throw Error(k+' must be a whole number from 0 to '+max+'.');
  }
  // Invert each constant-offset UTC segment. A wall time may have 0, 1 or 2 preimages.
  function instants(v,z,wall) {
    const segments = data.patterns[data.rules[v][z]], out=[];
    for(let i=0;i<segments.length;i++){
      const [from,offset]=segments[i], utc=wall-offset;
      if(utc>=from && utc<(segments[i+1]?.[0]??Infinity)) out.push(utc);
    }
    return out;
  }
  function dates(c) {
    const out=[];
    for(let d=Date.UTC(c.year,0,1)/60000;d<Date.UTC(c.year+1,0,1)/60000;d+=1440){
      const day=new Date(d*60000).getUTCDay();
      if(!c.weekdays || (day>0 && day<6)) out.push(d);
    }
    return out;
  }
  function pair(a,b,c) {
    if (!a.length || !b.length) return {a,b,status:'gap',slack:null};
    if (a.length!==1 || b.length!==1) return {a,b,status:'fold',slack:null};
    const slack=b[0]-a[0]-c.runtime-c.buffer;
    return {a,b,slack,status:slack<0?'early':'safe'};
  }
  function audit(c) {
    validate(c);
    const days=dates(c).map(d=>{
      const at=v=>pair(instants(v,c.source,d+minutes(c.start)),instants(v,c.target,d+minutes(c.read)),c);
      const old=at(c.before), now=at(c.after);
      return {date:iso(d),old,now,regression:old.status==='safe'&&now.status!=='safe',
        changed:['a','b'].some(k=>old[k].join()!==now[k].join())};
    });
    const count=fn=>days.filter(fn).length;
    return {days,total:days.length,unsafe:count(d=>d.now.status!=='safe'),
      early:count(d=>d.now.status==='early'),ambiguous:count(d=>d.now.status==='fold'),
      missing:count(d=>d.now.status==='gap'),regressions:count(d=>d.regression),changed:count(d=>d.changed)};
  }
  // Least total movement. Break ties by keeping the producer fixed where possible.
  function repair(c) {
    validate(c);
    const ds=dates(c), start=minutes(c.start), read=minutes(c.read);
    function candidates(z,time,sign) {
      const options=[];
      for(let n=-Math.floor(c.limit/5)*5;n<=c.limit;n+=5) {
        const t=time+n*sign;
        if (t<0||t>=1440) continue;
        const runs=ds.map(d=>instants(c.after,z,d+t));
        if(runs.every(x=>x.length===1)) options.push({n,t,utc:runs.map(x=>x[0])});
      }
      return options;
    }
    const left=candidates(c.source,start,-1),right=candidates(c.target,read,1);
    const size=([a,b])=>Math.abs(a.n)+Math.abs(b.n);
    const pairs=left.flatMap(x=>right.map(y=>[x,y])).sort((a,b)=>size(a)-size(b)||
      Math.abs(a[0].n)-Math.abs(b[0].n)||b[0].n-a[0].n||b[1].n-a[1].n);
    for(const [x,y] of pairs) {
      if(y.utc.every((t,i)=>t-x.utc[i]>=c.runtime+c.buffer))
        return {start:clock(x.t),read:clock(y.t),advance:x.n,delay:y.n};
    }
    return null;
  }
  return {audit,repair,validate,instants,minutes,clock,data,dates};
})();
if(typeof module!=='undefined') module.exports=Relay;
