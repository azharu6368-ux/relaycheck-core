"""Compare the shipped JS local-time inversion against Python UTC round trips."""
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
import hashlib, io, json, random, subprocess, sys, zipfile

base = Path(__file__).resolve().parent
data = json.loads((base/'rules.js').read_text().split('=',1)[1].split(';',1)[0])
rng = random.Random(42)
probes = []
gaps = folds = 0
for name, digest in data['hashes'].items():
    wheel = Path(sys.argv[1])/name
    assert hashlib.sha256(wheel.read_bytes()).hexdigest() == digest
    with zipfile.ZipFile(wheel) as z:
        version = z.read('tzdata/__init__.py').decode().split('IANA_VERSION = "')[1].split('"')[0]
        for key, index in data['rules'][version].items():
            zone = ZoneInfo.from_file(io.BytesIO(z.read('tzdata/zoneinfo/'+key)))
            points = {rng.randrange(28928160,30504960) for _ in range(24)}
            transitions = data['patterns'][index]
            for (_, prev), (t, new) in zip(transitions, transitions[1:]):
                for offset in (prev,new):
                    points.update([t+offset-1,t+offset,t+offset+1])
            for minute in sorted(points):
                wall = datetime.fromtimestamp(minute*60,timezone.utc).replace(tzinfo=None)
                possible = set()
                for fold in (0,1):
                    utc = wall.replace(tzinfo=zone,fold=fold).astimezone(timezone.utc)
                    if utc.astimezone(zone).replace(tzinfo=None) == wall:
                        possible.add(int(utc.timestamp()/60))
                gaps += len(possible)==0
                folds += len(possible)==2
                probes.append([version,key,minute,sorted(possible)])
js = """
const {instants}=require('./engine');
for(const [v,z,t,expected] of JSON.parse(require('node:fs').readFileSync(0,'utf8'))){
  require('node:assert/strict').deepEqual(instants(v,z,t),expected,[v,z,t].join(' '));
}
"""
subprocess.run(['node','-e',js],input=json.dumps(probes).encode(),cwd=base,check=True)
print(f'{len(probes)} matches including {gaps} gap and {folds} fold samples.')

