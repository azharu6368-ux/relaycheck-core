'use strict';
// Sweep the union of UTC transition boundaries. Offsets are constant inside each span.
function ruleDelta(data, before, after, year) {
  const a=data.rules[before], b=data.rules[after];
  const start=Date.UTC(year,0,1)/60000,end=Date.UTC(year+1,0,1)/60000;
  const spans=[],added=[],removed=[];
  for(const zone of new Set([...Object.keys(a),...Object.keys(b)])){
    if(!(zone in a)){added.push(zone);continue}
    if(!(zone in b)){removed.push(zone);continue}
    if(a[zone]===b[zone])continue;
    const x=data.patterns[a[zone]],y=data.patterns[b[zone]];
    const points=[...new Set([start,end,...x.concat(y).map(row=>row[0]).filter(t=>t>start&&t<end)])].sort((p,q)=>p-q);
    const offset=(arr,t)=>arr.filter(row=>row[0]<=t).at(-1)[1];
    for(let i=0;i<points.length-1;i++){
      const from=points[i],until=points[i+1],old=offset(x,from),now=offset(y,from);
      if(old!==now)spans.push({zone,from,until,old,now});
    }
  }
  return {before,after,year,added,removed,compared:Object.keys(a).length-removed.length,
    changed:new Set(spans.map(s=>s.zone)).size,spans};
}
if(typeof module!=='undefined'){
  module.exports=ruleDelta;
  if(require.main===module){
    const data=require('./rules');
    const results=data.years.map(year=>ruleDelta(data,'2024b','2026a',year));
    console.log(JSON.stringify(results,null,2));
  }
}
