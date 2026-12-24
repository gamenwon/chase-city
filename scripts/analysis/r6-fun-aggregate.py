import json, collections, statistics as st, sys, os
D=(sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../docs/analysis/r6-fun-data'))+'/'
def load(f): return [json.loads(l) for l in open(D+f) if l.startswith('{')] if os.path.exists(D+f) else []
V={'V1.7':load('v17.jsonl'),'V2.0초기':load('v20i-dt.jsonl')+load('v20i-pt.jsonl'),'5차':load('cur-dt.jsonl')+load('cur-pt.jsonl')}
keys=['t','avgSpeed','fastShare','stopsPerMin','policeNear','policeNearMax','hpLostPerMin','explPerMin','chainPerMin','pairPerMin','scorePerMin','comboBest','collapsed']
m=lambda rs,k: round(st.mean([r[k] for r in rs if r.get(k) is not None]),2) if [r for r in rs if r.get(k) is not None] else '-'
print('== CHAOS (V2.x) / survival (V1.7): all cars, both maps')
print('ver'.ljust(9),' '.join(k[:11].rjust(11) for k in keys))
for v,rs in V.items():
  rs=[r for r in rs if r['mode'] in ('chaosMode','survival')]
  print(v.ljust(9),' '.join(str(m(rs,k)).rjust(11) for k in keys), 'n=',len(rs), dict(collections.Counter(r['result'] for r in rs)))
print('== ESCAPE (survival60, starter)')
for v,rs in V.items():
  rs=[r for r in rs if r['mode']=='survival60']
  if rs: print(v.ljust(9),' '.join(str(m(rs,k)).rjust(11) for k in keys), dict(collections.Counter(r['result'] for r in rs)))
print('== CHAOS by car (V2.0초기 vs 5차)')
for car in ['starter','super','mini','monster','armored']:
  for v in ['V2.0초기','5차']:
    rs=[r for r in V[v] if r['mode']=='chaosMode' and r['vehicle']==car]
    if not rs: continue
    ms=[r['missions'] for r in rs]
    print(car.ljust(8),v.ljust(7),'t',m(rs,'t'),'done',round(st.mean([x['done'] for x in ms]),1),'fail',round(st.mean([x['failed'] for x in ms]),1),'done/min',round(sum(x['done'] for x in ms)/sum(r['t'] for r in rs)*60,2),'clockShare',round(st.mean([x['clockShare'] for x in ms]),2),'idle',round(st.mean([x['idleShare'] for x in ms]),2),'collapsed',m(rs,'collapsed'),'score/min',m(rs,'scorePerMin'),'combo',m(rs,'comboBest'),'end',dict(collections.Counter(r['result'] for r in rs)))
print('== CHAOS mission outcomes')
for v in ['V2.0초기','5차']:
  c=collections.defaultdict(collections.Counter)
  for r in V[v]:
    if r['mode']!='chaosMode': continue
    for h in r['missions']['hist'].split():
      i,how=h.split(':'); c[i][how]+=1
  print(v, {k:dict(x) for k,x in sorted(c.items())})
print('== forced single mission (police off except police/boss; HP held; 150s cap): seconds per seed')
for f in ['f-v20i.jsonl','f-cur.jsonl']:
  for r in load(f): print(f[2:-6].ljust(5), r['map'].ljust(8), r['id'].ljust(10), ' '.join(f"{c}={r[c]}" for c in ['starter','super','mini','monster','armored']))
