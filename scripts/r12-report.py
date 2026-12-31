#!/usr/bin/env python3
# CHASE CITY V2.0, 12th round: R11 vs R12 comparison report from the
# measurement harness's JSON lines (scripts/gameplay-measure.mjs, CHAOS open
# run, r11 / r12 fields). Bot results - not human fun: they show time,
# pressure, economy and failure trends only.
#
#   python3 scripts/r12-report.py --r11 DIR [--r11 DIR2 ...] --r12 DIR [--seeds 10] > report.md
#
# A DIR holds <bot>-chaos-<map>-<car>.jsonl (the 11th-round matrix) or
# <tree>--<bot>-<map>-<car>.jsonl (12th-round runs, the tree name before
# "--" decides r11 / r12 when it says so). Runs are grouped by tree and bot;
# --seeds N keeps seeds 1..N of every cell (same conditions on both sides).
import argparse, glob, json, math, os, statistics as st
from collections import defaultdict

ap = argparse.ArgumentParser()
ap.add_argument("--r11", action="append", default=[])
ap.add_argument("--r12", action="append", default=[])
ap.add_argument("--seeds", type=int, default=0)
ap.add_argument("--hunt-seeds", type=int, default=0)
a = ap.parse_args()

runs = []
def load(d, tree):
    for f in glob.glob(os.path.join(d, "*.jsonl")):
        name = os.path.basename(f)
        t = tree
        if "--" in name:
            t = name.split("--")[0]
            if t not in ("r11", "r12"): continue
        for l in open(f):
            try: r = json.loads(l)
            except Exception: continue
            if not r.get("r11"): continue
            r["_tree"] = t
            runs.append(r)
for d in a.r11: load(d, "r11")
for d in a.r12: load(d, "r12")

BOTS = {"smart+chaos+escape", "smart+chaos+greedy", "smart+chaos+noitem+escape", "smart+chaos+hunt+escape", "smart+chaos+hunt+greedy", "idle", "smart+chaos+farm", "smart+chaos+pump"}
def keep(r):
    lim = a.hunt_seeds if "hunt" in r["bot"] else a.seeds
    return not lim or r["seed"] <= lim
runs = [r for r in runs if keep(r) and r["bot"] in BOTS]
# One copy of each (tree, bot, map, car, seed).
seen = {}
for r in runs: seen[(r["_tree"], r["bot"], r["map"], r["car"], r["seed"])] = r
runs = list(seen.values())

def wilson(k, n, z=1.96):
    if not n: return (0, 0)
    p = k / n; d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d; h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return (round(100 * max(0, c - h)), round(100 * min(1, c + h)))
def pct(k, n): return f"{round(100 * k / n)} % [{'–'.join(map(str, wilson(k, n)))}]" if n else "-"
def med(v): return round(st.median(v)) if v else "-"
def mean(v, nd=1): return round(st.mean(v), nd) if v else "-"
def q(v, p):
    if not v: return "-"
    v = sorted(v); return round(v[min(len(v) - 1, int(p * len(v)))])

BOTNAME = {"smart+chaos+escape": "탈출형", "smart+chaos+greedy": "파괴 지속형", "smart+chaos+noitem+escape": "아이템 없이 탈출형",
           "smart+chaos+hunt+escape": "적극 파괴·탈출형(hunt)", "smart+chaos+hunt+greedy": "적극 파괴·지속형(hunt)",
           "idle": "무조작(idle)", "smart+chaos+farm": "반복 파밍(farm)", "smart+chaos+pump": "탈출 직전 위험도 올리기(pump)"}
ORDER = list(BOTNAME)
def groups(key=lambda r: (r["_tree"], r["bot"])):
    g = defaultdict(list)
    for r in runs: g[key(r)].append(r)
    return g
def sortk(k):
    tree, bot = k[0], k[1]
    return (ORDER.index(bot) if bot in ORDER else 99, tree) + tuple(k[2:])
def name(k): return f"{k[0].upper()} · {BOTNAME.get(k[1], k[1])}" + ("".join(f" · {x}" for x in k[2:]))

out = []
P = out.append
P("# CHASE CITY V2.0 — 11차 대 12차 CHAOS 비교 (봇 측정)\n")
P("모든 수치는 헤드리스 봇 플레이입니다 [실측]. 사람의 재미를 보여 주지 않습니다. 대괄호는 95 % Wilson 신뢰구간. 판 상한 300초(상한에 닿은 판은 '상한').\n")
P(f"판 수: {len(runs)} (R11 {sum(1 for r in runs if r['_tree']=='r11')}, R12 {sum(1 for r in runs if r['_tree']=='r12')}).\n")

# 1. outcomes and time
P("## 1. 결과와 플레이 시간\n")
P("| 그룹 | 판 | 탈출 | 체포 | 파손 | 상한 | 평균 s | 중앙 s | p25–p75 | 게이트 전 체포·파손 |")
P("|---|---|---|---|---|---|---|---|---|---|")
G = groups()
for k in sorted(G, key=sortk):
    rs = G[k]; n = len(rs); oc = defaultdict(int)
    for r in rs: oc[r["r11"]["outcome"]] += 1
    t = [r["t"] for r in rs]
    early = sum(1 for r in rs if r["r11"]["outcome"] in ("busted", "wrecked") and not r["r11"].get("gate"))
    P(f"| {name(k)} | {n} | {pct(oc['escaped'], n)} | {pct(oc['busted'], n)} | {pct(oc['wrecked'], n)} | {pct(oc['capped'], n)} | {mean(t,0)} | {med(t)} | {q(t,.25)}–{q(t,.75)} | {pct(early, n)} |")
P("")
P("### 플레이 시간 분포 (끝난 시각)\n")
P("| 그룹 | ~1분 | 1–2분 | 2–3분 | 3–5분 | 5분(상한) |")
P("|---|---|---|---|---|---|")
for k in sorted(G, key=sortk):
    rs = G[k]; n = len(rs); b = [0] * 5
    for r in rs:
        t = r["t"]; b[0 if t < 60 else 1 if t < 120 else 2 if t < 180 else 3 if t < 299 else 4] += 1
    P(f"| {name(k)} | " + " | ".join(f"{round(100 * x / n)} %" for x in b) + " |")
P("")

# 2. gate
P("## 2. 첫 탈출 기회(게이트)\n")
P("| 그룹 | 열림 | 60초 이내 | 60–90초 | 90초 이내 | 열린 시각 중앙 s | p25–p75 | 게이트 전에 끝남(체포·파손) |")
P("|---|---|---|---|---|---|---|---|")
for k in sorted(G, key=sortk):
    rs = G[k]; n = len(rs)
    g = [r["r11"]["gate"]["openedAt"] for r in rs if r["r11"].get("gate")]
    early = sum(1 for r in rs if r["r11"]["outcome"] in ("busted", "wrecked") and not r["r11"].get("gate"))
    P(f"| {name(k)} | {pct(len(g), n)} | {pct(sum(1 for x in g if x <= 60), n)} | {pct(sum(1 for x in g if 60 < x <= 90), n)} | {pct(sum(1 for x in g if x <= 90), n)} | {med(g)} | {q(g,.25)}–{q(g,.75)} | {pct(early, n)} |")
P("")
P("### 차량별 (적극 파괴 봇 hunt, 탈출형+지속형 합산)\n")
P("| 트리 | 차량 | 판 | 탈출 | 체포·파손 | 게이트 열림 | 열린 시각 중앙 s | 90초 이내 | 분당 지급 |")
P("|---|---|---|---|---|---|---|---|---|")
GC = groups(lambda r: (r["_tree"], "hunt" if "hunt" in r["bot"] else r["bot"], r["car"]))
for k in sorted(k for k in GC if k[1] == "hunt"):
    rs = GC[k]; n = len(rs)
    esc = sum(1 for r in rs if r["r11"]["outcome"] == "escaped"); bad = sum(1 for r in rs if r["r11"]["outcome"] in ("busted", "wrecked"))
    g = [r["r11"]["gate"]["openedAt"] for r in rs if r["r11"].get("gate")]
    pay = sum((r["r11"].get("payout") or {}).get("total", 0) for r in rs); mins = sum(r["t"] for r in rs) / 60
    P(f"| {k[0].upper()} | {k[2]} | {n} | {pct(esc, n)} | {pct(bad, n)} | {pct(len(g), n)} | {med(g)} | {pct(sum(1 for x in g if x <= 90), n)} | {round(pay / mins) if mins else '-'} |")
P("")
P("### 차량별 (탈출형 봇)\n")
P("| 트리 | 차량 | 판 | 탈출 | 체포 | 게이트 중앙 s |")
P("|---|---|---|---|---|---|")
GC2 = groups(lambda r: (r["_tree"], r["bot"], r["car"]))
for k in sorted(k for k in GC2 if k[1] == "smart+chaos+escape"):
    rs = GC2[k]; n = len(rs)
    g = [r["r11"]["gate"]["openedAt"] for r in rs if r["r11"].get("gate")]
    P(f"| {k[0].upper()} | {k[2]} | {n} | {pct(sum(1 for r in rs if r['r11']['outcome']=='escaped'), n)} | {pct(sum(1 for r in rs if r['r11']['outcome']=='busted'), n)} | {med(g)} |")
P("")

# 3. WANTED
P("## 3. WANTED — 단계별 체류, 상승·하락\n")
P("| 그룹 | 평균 최고 | 판당 상승 | 판당 하락 | 하락 있는 판 | 분당 하락 | 판당 따돌림 | 체류 % (1/2/3/4/5단계) |")
P("|---|---|---|---|---|---|---|---|")
for k in sorted(G, key=sortk):
    rs = G[k]; n = len(rs); mins = sum(r["t"] for r in rs) / 60
    W = [r["r11"]["wanted"] for r in rs]
    drops = [w.get("gameDrops") or 0 for w in W]
    rises = [len([c for c in w.get("changes", []) if c["to"] > c["from"]]) for w in W]
    shakes = [(r["r11"].get("r12") or {}).get("shakes", 0) for r in rs]
    dw = [0.0] * 5
    for r in rs:
        x = (r["r11"].get("r12") or {}).get("dwell")
        if x:
            for i in range(5): dw[i] += x[i]
        else:
            # (R11: from the level log changes)
            ch = r["r11"]["wanted"].get("changes", []); lv, at = 1, 0
            for c in ch: dw[lv - 1] += c["at"] - at; lv, at = c["to"], c["at"]
            dw[lv - 1] += r["t"] - at
    tot = sum(dw) or 1
    P(f"| {name(k)} | {mean([w['peak'] for w in W])} | {mean(rises,2)} | {mean(drops,2)} | {pct(sum(1 for d in drops if d), n)} | {round(sum(drops) / mins, 2) if mins else '-'} | {mean(shakes,2)} | " + " / ".join(f"{round(100 * x / tot)}" for x in dw) + " |")
P("")
P("### 시간대별 평균 WANTED (진행 중인 판, 30초 구간 끝)\n")
P("| 그룹 | 30 | 60 | 90 | 120 | 150 | 180 | 240 | 300 |")
P("|---|---|---|---|---|---|---|---|---|")
for k in sorted(G, key=sortk):
    rs = G[k]; cells = []
    for T in (30, 60, 90, 120, 150, 180, 240, 300):
        v = []
        for r in rs:
            if r["t"] < T - 1: continue
            lv = 1
            for c in r["r11"]["wanted"].get("changes", []):
                if c["at"] <= T: lv = c["to"]
            v.append(lv)
        cells.append(f"{mean(v)} ({len(v)})" if v else "-")
    P(f"| {name(k)} | " + " | ".join(cells) + " |")
P("")

# 4. destruction per minute
P("## 4. 분당 파괴\n")
P("| 그룹 | 점수/분 | 건물 붕괴/분 | 경찰차 격파/분 | 연쇄 폭발/분 | 최고 콤보 평균 | 직접 파괴 점수 % | 주변(라이브) % | 주변(방치) % |")
P("|---|---|---|---|---|---|---|---|---|")
for k in sorted(G, key=sortk):
    rs = G[k]; mins = sum(r["t"] for r in rs) / 60
    sc = sum(r["r11"]["score"] for r in rs); col = sum(r["r11"]["counts"].get("collapses", 0) for r in rs)
    pol = sum(r["policeDestroyed"] for r in rs); ch = sum(r["r11"].get("chainExplosions", 0) for r in rs)
    combo = [r["chaos"]["comboBest"] for r in rs if r.get("chaos")]
    cr = defaultdict(float)
    for r in rs:
        c = ((r["r11"].get("r12") or {}).get("credit") or {}).get("score")
        if c:
            for x, v in c.items(): cr[x] += v
    ct = sum(cr.values())
    crs = " | ".join(f"{round(100 * cr[x] / ct)} %" for x in ("own", "live", "idle")) if ct else "- | - | -"
    P(f"| {name(k)} | {round(sc / mins)} | {round(col / mins, 2)} | {round(pol / mins, 2)} | {round(ch / mins, 2)} | {mean(combo)} | {crs} |")
P("")

# 5. economy
P("## 5. 보상(코인)\n")
P("| 그룹 | 판당 지급 | 분당 지급 | 탈출 시 평균 배율 | 탈출 판 지급 평균 | 실패 판 지급 평균 | 0–60 s 코인/분 | 60–120 | 120–180 | 180–300 |")
P("|---|---|---|---|---|---|---|---|---|---|")
for k in sorted(G, key=sortk):
    rs = G[k]; mins = sum(r["t"] for r in rs) / 60
    pays = [(r["r11"].get("payout") or {}).get("total", 0) for r in rs]
    esc = [r for r in rs if r["r11"]["outcome"] == "escaped"]
    fail = [r for r in rs if r["r11"]["outcome"] in ("busted", "wrecked")]
    mult = [r["r11"]["payout"]["multiplier"] for r in esc if r["r11"].get("payout")]
    win = []
    for lo, hi in ((0, 60), (60, 120), (120, 180), (180, 300)):
        c = m = 0
        for r in rs:
            bins = r["r11"].get("bins") or []
            prev = 0
            for b in bins:
                if lo < b["t"] <= hi: c += b["coins"] - prev; m += 10 / 60
                prev = b["coins"]
        win.append(round(c / m) if m else "-")
    P(f"| {name(k)} | {mean(pays,0)} | {round(sum(pays) / mins) if mins else '-'} | {mean(mult,2)} | {mean([(r['r11'].get('payout') or {}).get('total',0) for r in esc],0)} | {mean([(r['r11'].get('payout') or {}).get('total',0) for r in fail],0)} | " + " | ".join(map(str, win)) + " |")
P("")

# 6. items
P("## 6. 아이템 의존도\n")
P("| 그룹 | 판당 아이템 사용 | 판당 획득(상자·파괴·보급) | 탈출 | 체포 |")
P("|---|---|---|---|---|")
for k in sorted(G, key=sortk):
    rs = G[k]; n = len(rs)
    used = [sum(v.get("used", 0) for v in (r.get("items") or {}).values()) for r in rs]
    got = [r["r11"]["items"]["grants"] for r in rs]
    P(f"| {name(k)} | {mean(used)} | {mean(got)} | {pct(sum(1 for r in rs if r['r11']['outcome']=='escaped'), n)} | {pct(sum(1 for r in rs if r['r11']['outcome']=='busted'), n)} |")
P("")

# 7. long play
P("## 7. 긴 판의 반복 구간 (120초 넘게 이어진 판)\n")
P("30초 창마다 WANTED 변화·건물 붕괴·게이트·보스 같은 '새 사건'이 하나도 없으면 '반복 구간'으로 셉니다 [계산].\n")
P("| 그룹 | 120초 넘은 판 | 30초 창 | 반복 구간 % | 판당 최장 반복(초) |")
P("|---|---|---|---|---|")
for k in sorted(G, key=sortk):
    rs = [r for r in G[k] if r["t"] > 120]
    if not rs: continue
    wins = flat = 0; longest = []
    for r in rs:
        ev = [c["at"] for c in r["r11"]["wanted"].get("changes", [])]
        if r["r11"].get("gate"): ev.append(r["r11"]["gate"]["openedAt"])
        if r.get("bossSpawn"): ev.append(r["bossSpawn"])
        bins = r["r11"].get("bins") or []
        prevc = 0
        for b in bins:
            if (b.get("collapsed") or 0) > prevc: ev.append(b["t"])
            prevc = b.get("collapsed") or 0
        ev.sort(); run_ = 0; best = 0
        for s in range(0, int(r["t"]) - 29, 30):
            wins += 1
            if not any(s <= e < s + 30 for e in ev): flat += 1; run_ += 30; best = max(best, run_)
            else: run_ = 0
        longest.append(best)
    P(f"| {name(k)} | {len(rs)} | {wins} | {round(100 * flat / wins) if wins else '-'} % | {mean(longest,0)} |")
P("")

# 8. exploits
P("## 8. 악용 검사와 불변 조건\n")
viol = [(r["_tree"], r["bot"], r["car"], r["seed"], r["r11"]["payoutViolations"]) for r in runs if r["r11"].get("payoutViolations")]
P(f"- 보상 불변 조건 위반: {len(viol)}건 / {len(runs)}판 [실측]" + ("".join(f"\n  - {v}" for v in viol[:10]) if viol else ""))
print("\n".join(out))
