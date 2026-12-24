import json, collections, statistics as st
import os, sys
D=(sys.argv[1] if len(sys.argv)>1 else os.path.join(os.path.dirname(__file__),'../../docs/analysis/r6-data'))+'/'
rows=[json.loads(l) for l in open(D+'std.jsonl') if l.startswith('{')]
g=collections.defaultdict(list)
for r in rows: g[(r['map'],r['mission'],r['police'])].append(r)
print("== standard modes by map/mission/mode (all cars, 6 seeds)")
for k in sorted(g):
    v=g[k]; ok=[r for r in v if r['result']=='success']
    print(f"{k[0]:8} {k[1]:10} {'police' if k[2] else 'nopol+god'}: n={len(v)} clear={len(ok)/len(v):.0%} t_clear={st.mean([r['t'] for r in ok]) if ok else 0:.0f}s earn_avg={st.mean([r['credits']+r['runCoins'] for r in v]):.0f} earn_clear={st.mean([r['credits']+r['runCoins'] for r in ok]) if ok else 0:.0f} coins={st.mean([r['runCoins'] for r in v]):.0f} fails={collections.Counter(r['result'] for r in v if r['result']!='success')}")
print("== by car (police on)")
c=collections.defaultdict(list)
for r in rows:
    if r['police']: c[r['vehicle']].append(r)
for k,v in c.items():
    ok=[r for r in v if r['result']=='success']
    print(f"{k:8} clear={len(ok)/len(v):.0%} earn/run={st.mean([r['credits']+r['runCoins'] for r in v]):.0f} earn/min={sum(r['credits']+r['runCoins'] for r in v)/sum(r['t'] for r in v)*60:.0f}")
print("== by car (nopol+god)")
c=collections.defaultdict(list)
for r in rows:
    if not r['police']: c[r['vehicle']].append(r)
for k,v in c.items():
    ok=[r for r in v if r['result']=='success']
    print(f"{k:8} clear={len(ok)/len(v):.0%} earn/run={st.mean([r['credits']+r['runCoins'] for r in v]):.0f} earn/min={sum(r['credits']+r['runCoins'] for r in v)/sum(r['t'] for r in v)*60:.0f}")
try:
    ch=[json.loads(l) for l in open(D+'chaos.jsonl') if l.startswith('{')]
except: ch=[]
print("== chaos", len(ch))
m=collections.defaultdict(lambda: collections.Counter()); dur=collections.defaultdict(list)
for r in ch:
    for e in r['log'].split():
        i,how,t=e.split(':'); m[i][how]+=1; dur[(i,how)].append(int(t[:-1]))
for i in sorted(m):
    print(f"{i:12} {dict(m[i])} t_done={st.mean(dur[(i,'done')]) if dur[(i,'done')] else 0:.0f}s")
cc=collections.defaultdict(list)
for r in ch: cc[(r['map'],r['vehicle'],r['god'])].append(r)
for k in sorted(cc):
    v=cc[k]
    print(f"{k[0]:8} {k[1]:8} {'god' if k[2] else 'real'}: t={st.mean([r['t'] for r in v]):.0f}s done={st.mean([r['completed'] for r in v]):.1f} fail={st.mean([r['failed'] for r in v]):.1f} coins={st.mean([r['runCoins'] for r in v]):.0f} coins/min={sum(r['runCoins'] for r in v)/sum(r['t'] for r in v)*60:.0f} score={st.mean([r['score'] for r in v]):.0f} end={collections.Counter(r['result'] for r in v)}")
