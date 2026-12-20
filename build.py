"""Compile public TZif rules without touching the machine's time zone."""
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
import hashlib
import io
import json
import sys
import zipfile

BASE = Path(__file__).resolve().parent
YEARS = range(2025, 2028)
START = int(datetime(2024, 12, 29, tzinfo=timezone.utc).timestamp() // 60)
END = int(datetime(2028, 1, 4, tzinfo=timezone.utc).timestamp() // 60)


def compile_zone(zone):
    def offset(t):
        return int(datetime.fromtimestamp(t * 60, timezone.utc).astimezone(zone).utcoffset().total_seconds() // 60)

    series = [[START, offset(START)]]
    for t in range(START + 720, END + 1, 720):
        if offset(t) == series[-1][1]:
            continue
        low, high = t - 720, t
        while high - low > 1:
            mid = (low + high) // 2
            if offset(mid) == series[-1][1]:
                low = mid
            else:
                high = mid
        series.append([high, offset(high)])
    return series


def main(folder):
    rules, hashes, patterns, cache = {}, {}, [], {}
    for release, package in [('2024b','2024.2'), ('2025b','2025.2'), ('2026a','2026.1')]:
        path = folder / f'tzdata-{package}-py2.py3-none-any.whl'
        hashes[path.name] = hashlib.sha256(path.read_bytes()).hexdigest()
        with zipfile.ZipFile(path) as archive:
            assert release in archive.read('tzdata/__init__.py').decode()
            mapping = rules[release] = {}
            for name in sorted(archive.namelist()):
                if not name.startswith('tzdata/zoneinfo/'):
                    continue
                raw = archive.read(name)
                if raw[:4] != b'TZif':
                    continue
                if raw not in cache:
                    pattern = compile_zone(ZoneInfo.from_file(io.BytesIO(raw)))
                    if pattern not in patterns:
                        patterns.append(pattern)
                    cache[raw] = patterns.index(pattern)
                mapping[name[16:]] = cache[raw]
            print(release, len(mapping))
            for item in archive.namelist():
                if '/LICENSE' in item:
                    (BASE / ('TZDATA-' + package + '-' + item.split('/')[-1] + '.txt')).write_bytes(archive.read(item))
    payload = dict(rules=rules, patterns=patterns, years=list(YEARS), hashes=hashes)
    (BASE / 'rules.js').write_text('const CLOCK_DATA=' + json.dumps(payload, separators=(',',':')) +
                                  ';\nif(typeof module!=="undefined")module.exports=CLOCK_DATA;\n', encoding='utf8')


if __name__ == '__main__':
    main(Path(sys.argv[1]))

