# RelayCheck Core

**Will a time-zone update make a scheduled job read data before it exists?** Run this offline check in CI before changing your scheduler's time-zone database. Zero runtime dependencies. No live jobs are modified.

[Interactive example](https://azharu6368-ux.github.io/RelayCheck/) · [Test cases](test.js) · [Rule change report](rule-report.json) · [MIT license](LICENSE)

## One change, 196 newly unsafe dates

A sample job starts at 11:00 UTC. Its output needs 45 minutes to run and a 10-minute buffer. An Asunción reader scheduled at 08:25 local time sees this change on 23 March 2025 after [Paraguay adopted permanent UTC−03](https://ianaftp.vip.icann.org/time-zones/releases/2025a).

| Pinned IANA rules | Ready by UTC | Reader UTC | Slack |
|---|---|---|---|
| 2024b | 11:55 | 12:25 | +30 min |
| 2025b | 11:55 | 11:25 | −30 min |

Moving the reader to 08:55 restores the safety margin required by this example for all 365 dates. The schedule is synthetic. The offset changes come from published rules.

## Try the regression gate

Use Node.js 20+ from a checkout. No install or network access required.

~~~sh
node test.js
node cli.js safe.json
node cli.js cases.json --fail-new --explain
~~~

The safe fixture exits 0. The last command intentionally exits 1. Inspect firstFailure in the second result for the UTC timestamps above. In the Dubai–London fixture, 210 unsafe dates occur under both releases. They only fail the default gate.

| Option | Effect |
|---|---|
| --fail-new | Fail only on previously safe dates that become unsafe |
| --explain | Show the first failing date per pair, both sets of UTC instants, readiness and slack |
| --full | Include every simulated date with instants in Unix minutes |
| - | Read a schedule or nonempty JSON array from stdin in place of a file path |

Exit codes are 0 for pass, 1 for risk and 2 for input or processing errors.

## Integrate in Node

~~~js
const { audit, repair } = require('./engine');
const schedule = require('./cases.json')[1];
const { regressions, days } = audit(schedule);
console.log(regressions, days.find(d => d.regression).date);
console.log(repair(schedule)); // suggested local start and read times
~~~

Use [safe.json](safe.json) as a template. Supply IANA zone identifiers and 24-hour HH:mm local clocks. Both jobs use the same nominal local date. Set weekdays to true for Monday through Friday. Runtime is elapsed minutes (0–1440) and the buffer is 0–240 minutes. The repair limit is 0–180 minutes per job. The search tries five-minute steps without crossing midnight, minimizing total movement and then producer movement. An exact tie with the readiness time is safe. Skipped or repeated local times need review. A null repair means no solution was found within the bounds.

## Reproduce the results

Run node delta.js to generate the offset comparison across all paired identifiers. It checks intervals between transition boundaries so it catches short changes that a noon sample can miss. The 20 Node tests cover DST gaps, repeated times, unusual offsets, repairs, command-line behavior and the full report.

For an independent local-time conversion check, download the three pinned [tzdata](https://pypi.org/project/tzdata/) wheels into an empty directory. Use Python 3.12 and Node 24 to reproduce the reference run.

~~~sh
python -m pip download --no-deps -d wheels tzdata==2024.2
python -m pip download --no-deps -d wheels tzdata==2025.2
python -m pip download --no-deps -d wheels tzdata==2026.1
python check.py wheels
~~~

The verifier checks the wheel hashes and compares 64,774 samples with Python zoneinfo round trips. Both implementations use the same source rules. The check samples transition boundaries and random minutes and cannot prove completeness. To regenerate rules.js in a clean checkout after verification, run python build.py wheels and inspect the diff.

## Scope and maintenance

The snapshots cover 2025–2027 under IANA 2024b, 2025b and 2026a. This is a reproducible comparison with fixed snapshots. The compiler assumes at most one transition per 12-hour sampling window. Holiday calendars, varying runtimes, different business dates and scheduler-specific retry policies are outside the model.

For bug reports, include a minimal synthetic schedule, both rule versions, the affected date and expected UTC instants. Exclude private production data. For a fix, add a failing fixture and run the tests. For snapshot changes, review the source versions, rerun the independent verifier and inspect the generated offset report before merging.

Maintained by [Umer Azhar](https://github.com/azharu6368-ux). Original code and documentation in this repository are available under the [MIT license](LICENSE). Third-party time-zone data retains its own terms, included in the TZDATA files. The separate [RelayCheck application](https://github.com/azharu6368-ux/RelayCheck) and its interface are outside this release. The npm private flag prevents accidental registry publication.
