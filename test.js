const test=require('node:test');
const assert=require('node:assert/strict');
const {audit,repair,instants,validate}=require('./engine');
const cases=require('./cases.json');
const [dubai,paraguay,ny,uk]=cases;
const at=(zone,time)=>instants('2026a',zone,Date.parse(time+'Z')/60000).map(t=>new Date(t*60000).toISOString().slice(0,16));
test('London seasonal risk spans the correct dates in both releases',()=>{
  const r=audit(dubai), bad=r.days.filter(d=>d.now.slack<0);
  assert.equal(r.unsafe,210);assert.equal(r.regressions,0);
  assert.equal(bad[0].date,'2026-03-29');assert.equal(bad.at(-1).date,'2026-10-24');
  assert.equal(bad[0].now.slack,-40);assert.equal(r.days[0].now.slack,20);
});
test('Paraguay moves 196 previously safe reads across the boundary',()=>{
  const r=audit(paraguay), first=r.days.find(d=>d.regression);
  assert.equal(r.regressions,196);assert.equal(r.changed,196);
  assert.deepEqual([first.date,first.old.slack,first.now.slack],['2025-03-23',30,-30]);
  assert.equal(audit({...paraguay,before:'2025b',after:'2024b'}).regressions,0);
});
test('New York spring gap and autumn repeat',()=>{
  assert.deepEqual(at(ny.source,'2026-03-08T02:30'),[]);
  assert.deepEqual(at(ny.source,'2026-11-01T01:30'),['2026-11-01T05:30','2026-11-01T06:30']);
  assert.equal(audit(ny).missing,1);
});
test('Lord Howe uses a half-hour transition',()=>{
  assert.deepEqual(at('Australia/Lord_Howe','2026-04-05T01:45'),['2026-04-04T14:45','2026-04-04T15:15']);
});
test('quarter-hour offset crosses the year boundary',()=>{
  assert.deepEqual(at('Asia/Kathmandu','2026-01-01T00:00'),['2025-12-31T18:15']);
});
test('weekdays skip weekend gaps and repeats',()=>{
  const r=audit({...uk,weekdays:true});assert.equal(r.total,261);assert.equal(r.unsafe,0);
});
test('all suggested pairs pass replay',()=>{
  for(const c of cases){const {start,read}=repair(c);assert.equal(audit({...c,start,read}).unsafe,0)}
});
test('smallest adjustment preserves producer on ties and permits exact equality',()=>{
  assert.equal(repair(dubai).read,'09:55');assert.equal(repair(dubai).start,'12:00');
  assert.equal(audit({...dubai,read:'09:54'}).unsafe,210);
});
test('bounded search can split a move or return no solution',()=>{
  assert.equal(repair({...dubai,limit:19}),null);
  const plan=repair({...dubai,limit:20});assert.deepEqual([plan.start,plan.read],['11:40','09:35']);
});
test('midnight never wraps to another service day',()=>{
  assert.equal(repair({...dubai,source:'UTC',target:'UTC',start:'23:59',read:'00:01'}),null);
});
test('rejects invalid, missing, untrusted and release-specific zones',()=>{
  for(const bad of [{start:'24:00'},{read:'09:60'},{target:'__proto__'},{year:2028},{runtime:1.5},{limit:-1},{extra:1},{source:'America/Coyhaique',before:'2024b'}])
    assert.throws(()=>validate({...dubai,...bad}));
});
test('CLI distinguishes regressions, healthy schedules and validation errors',()=>{
  const run=file=>require('node:child_process').spawnSync(process.execPath,['cli.js',file,'--fail-new']).status;
  assert.equal(run('cases.json'),1);assert.equal(run('safe.json'),0);assert.equal(run('rule-report.json'),2);
});
const delta=require('./delta');
const data=require('./rules');
test('world scan isolates short changes missed by a daily sample',()=>{
  const r=delta(data,'2024b','2026a',2026);
  assert.equal(r.compared,597);
  assert.deepEqual(r.added,['America/Coyhaique']);
  assert.equal(r.changed,3);
  assert.deepEqual(r.spans.map(s=>s.until-s.from),[282300,60,60,60,60]);
  assert.equal(delta(data,'2026a','2026a',2026).changed,0);
});
test('reversing a rule comparison reverses offsets and preserves boundaries',()=>{
  const a=delta(data,'2024b','2026a',2025),b=delta(data,'2026a','2024b',2025);
  assert.deepEqual(a.added,b.removed);
  assert.deepEqual(a.spans.map(s=>({...s,old:s.now,now:s.old})),b.spans);
});

const fromStdin=(text,...args)=>require('node:child_process').spawnSync(
  process.execPath,['cli.js','-',...args],{input:text,encoding:'utf8'}
);
test('first regression shows exactly how the reader lost an hour',()=>{
  const result=fromStdin(JSON.stringify([dubai,paraguay]),'--fail-new','--explain');
  assert.equal(result.status,1);
  const [a,b]=JSON.parse(result.stdout);
  assert.equal(a.firstFailure,null);
  const {date,before,after}=b.firstFailure;
  assert.equal(date,'2025-03-23');
  assert.deepEqual(before.readerUTC,['2025-03-23T12:25:00.000Z']);
  assert.deepEqual(after.readerUTC,['2025-03-23T11:25:00.000Z']);
  assert.deepEqual(after.earliestSafeReadUTC,['2025-03-23T11:55:00.000Z']);
  assert.deepEqual([before.slackMinutes,after.slackMinutes],[30,-30]);
});
test('skipped wall times have no invented instant or slack',()=>{
  const result=fromStdin(JSON.stringify(ny),'--explain');
  assert.equal(result.status,1);
  const {after}=JSON.parse(result.stdout)[0].firstFailure;
  assert.deepEqual(after.producerUTC,[]);
  assert.deepEqual(after.earliestSafeReadUTC,[]);
  assert.equal(after.slackMinutes,null);
});
test('a repeated time reports both producer instants',()=>{
  const result=fromStdin(JSON.stringify({...ny,start:'01:30'}),'--explain');
  assert.equal(result.status,1);
  const {after}=JSON.parse(result.stdout)[0].firstFailure;
  assert.equal(after.status,'fold');
  assert.equal(after.producerUTC.length,2);
});
test('BOM input works and full replay retains every date',()=>{
  const result=fromStdin('\uFEFF'+JSON.stringify(require('./safe.json')),'--explain','--full');
  assert.equal(result.status,0);
  const [row]=JSON.parse(result.stdout);
  assert.equal(row.days.length,365);
  assert.equal(row.firstFailure,null);
});
test('invalid batches produce no partial success output',()=>{
  for(const text of ['[]','{',JSON.stringify([dubai,{}])]){
    const result=fromStdin(text);
    assert.equal(result.status,2);
    assert.equal(result.stdout,'');
  }
});
test('all years of the published offset report reproduce',()=>{
  assert.deepEqual(data.years.map(y=>delta(data,'2024b','2026a',y)),require('./rule-report.json'));
});
