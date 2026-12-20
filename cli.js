#!/usr/bin/env node
'use strict';

const {audit, repair} = require('./engine');
const fs = require('node:fs');
const stamp = minute => new Date(minute * 60000).toISOString();

function explain(schedule, days, onlyNew) {
  const day = days.find(d => onlyNew ? d.regression : d.now.status !== 'safe');
  if (!day) return null;
  const describe = state => ({
    status: state.status,
    producerUTC: state.a.map(stamp),
    earliestSafeReadUTC: state.a.map(t => stamp(t + schedule.runtime + schedule.buffer)),
    readerUTC: state.b.map(stamp),
    slackMinutes: state.slack
  });
  return {date: day.date, before: describe(day.old), after: describe(day.now)};
}

function main(args) {
  if (args.includes('--help')) {
    console.log('node cli.js <schedule.json|-> [--full] [--fail-new] [--explain]\nUse - for stdin. Exit 0 on pass, 1 on risk, 2 on invalid input.');
    return;
  }
  if (!args.length) throw Error('Expected a file or - for stdin. See --help.');
  const [file, ...flags] = args;
  if (flags.some(k => !['--full','--fail-new','--explain'].includes(k))) throw Error('Unknown option. See --help.');
  const input = JSON.parse(fs.readFileSync(file === '-' ? 0 : file, 'utf8').replace(/^\uFEFF/, ''));
  const batch = Array.isArray(input) ? input : [input];
  if (!batch.length) throw Error('Empty batch');
  const onlyNew = flags.includes('--fail-new');
  const results = batch.map(schedule => {
    const {days, ...summary} = audit(schedule);
    return {
      schedule, summary, repair: repair(schedule),
      firstFailure: flags.includes('--explain') ? explain(schedule, days, onlyNew) : undefined,
      days: flags.includes('--full') ? days : undefined
    };
  });
  console.log(JSON.stringify(results, null, 2));
  if (results.some(r => onlyNew ? r.summary.regressions : r.summary.unsafe)) process.exitCode = 1;
}

try { main(process.argv.slice(2)); }
catch (e) { console.error(e.message); process.exitCode = 2; }
