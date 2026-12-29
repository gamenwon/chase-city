# V2.0 9차 — 게임성 측정 기준선 (RC1, `599b855` 트리)

9차 전체 모드 재설계의 **변경 전 기준선**입니다. 같은 스크립트로 개선 브랜치를 다시 재서 비교합니다.
게임 코드는 바꾸지 않았습니다(측정 도구와 이 문서만 추가).

## 1. 측정 도구

- `scripts/gameplay-measure.mjs` — 실제 `Simulation` + 실제 `LocationsRuntime`(렌더러만 스텁)을 node에서 헤드리스로 돌립니다. 측정할 트리를 `--root`로 받으므로 RC1과 개선 브랜치를 같은 코드로 잽니다.
- `scripts/gameplay-report.mjs` — JSONL을 모아 표(`report.md`)와 `report.json`을 만들고, 두 결과 폴더를 주면 변경 전후 비교표(`compare.md`)를 만듭니다.
- 봇 2종(둘 다 좌·우 조향과 아이템 버튼만 사용, 게임 상태를 고치지 않음):
  - **smart**: 미션 정의(`guide`, `timeLimit`, `progress`, 탈출 게이트 상태, 픽업)를 실행 중에 읽어 목표로 운전합니다. 움직이는 목표(타깃 차량·코인 차량)는 속도만큼 앞을 겨냥해 들이받고, 40 m 안 BIG COIN을 먼저 줍고, 열린 게이트를 통과하고, 목표가 없으면 경찰 반대쪽으로 이동합니다. 아이템: HP 45 % 미만 REPAIR, 경찰이 붙거나 보스가 가까우면 SHIELD·차량 고유 아이템(4초에 1개).
  - **basic**: RC1 테스트 드라이버(`scripts/missionbot.js`)의 단순 논리를 스크립트 안에 고정 복사. 아이템 없음, 앞을 겨냥하지 않음. 한 가지 봇 스타일에 결과가 좌우되지 않게 하기 위한 대조군입니다.
- 실행 방법(문서 그대로 다시 실행 가능):

```
# 전체 매트릭스 (5 모드 × 2 맵 × 5 차량 × 시드 6 × 봇 2 = 600판), 병렬 2, 재시작 검사와 보고서까지
node scripts/gameplay-measure.mjs matrix --root /home/user/gp-measure --tag rc1 --jobs 2 --seeds 6 --out out/gameplay
#   -> out/gameplay/rc1/{<bot>-<mode>-<map>-<car>.jsonl, restart.json, meta.json, report.md, report.json}
#   (중단되면 같은 명령으로 이어서 실행; 오래 걸리면 setsid nohup ... & 로 실행)
# 개선 브랜치 측정 후 비교
node scripts/gameplay-measure.mjs matrix --root /path/to/new-tree --tag r9 --jobs 2 --seeds 6 --out out/gameplay
node scripts/gameplay-report.mjs out/gameplay/rc1 out/gameplay/r9      # -> out/gameplay/r9/compare.md
# 한 칸만
node scripts/gameplay-measure.mjs run --root ROOT --mode chaos --map port --car starter --seeds 1,2,3 --bot smart --cap 900
# CHAOS 길이 등 시뮬레이션 옵션을 바꿔 비교할 때: --opts '{"옵션":값}' (생성자 옵션에 그대로 전달)
```

- 한 판 기록 항목: 모드·맵(요청/실제)·차량·시드·봇, 끝(clear / timeout / wrecked / busted / cut=측정 상한), 플레이 시간, 코인 합계와 출처(주운 코인·파괴·생존·미션 보상·기타), 충돌(`sim.collisions`), 파괴 수(코인이 걸린 파괴 키 + 소품 tally), 붕괴 건물, 연쇄 폭발(`chainDepth > 0` 폭발 이벤트), 경찰 파괴, 아이템 획득·사용(종류별), 10초 구간별 경찰 수·60 m/30 m 안 경찰·보스 유무·누적치, 보스 첫 등장 시각, 첫 재미 이벤트(첫 충돌·첫 파괴·첫 코인), CHAOS 90초 생존 여부.
- 분당 수치는 **합계 ÷ 총 플레이 시간**(긴 판이 더 큰 비중)입니다.

## 2. 조건과 주의 사항

- 600판 [실측]: 5 모드 × DOWNTOWN·PORT × 5대 × 시드 1–6 × 봇 2. 측정 상한 900초(RC1의 TARGET·ESCAPE·CHAOS에는 시간 제한이 없음). 900초 상한에 닿은 판은 CHAOS 5판뿐입니다.
- RC1에서 5개 모드는 **모두 두 맵에서 그 맵 그대로** 진행됩니다(요청 맵 = 실제 맵) [실측]. 맵별 차이: CARGO RUN은 PORT에서 배 A·B, DOWNTOWN에서 DEPOT A·B로 배달 [확인, `missions.js` objectives].
- RC1 시간 제한 [확인]: COIN RUSH 180 s, CARGO RUN 300 s, TARGET·ESCAPE·CHAOS 없음(ESCAPE는 60초 생존 후 게이트).
- 런타임 [실측]: 2병렬, 4코어를 다른 에이전트 3개와 공유한 상태에서 약 2시간 15분(한 판씩 합산 221분; CHAOS가 47 %). 900초까지 가는 CHAOS가 대부분의 시간을 씁니다.
- 게임 내부의 `Math.random`(시드 없음)을 그대로 두었으므로 같은 시드도 판마다 조금 다를 수 있습니다.
- **봇 결과는 사람의 재미가 아닙니다.** 봇은 사람보다 훨씬 빨리 체포되는 편이고(8차 장기 측정과 같은 경향), 클리어율·시간은 봇 기준 상대 비교용입니다. "첫 재미 이벤트"는 첫 충돌·파괴·코인의 시각일 뿐이며, 쓰레기통 하나를 넘어뜨려도 기록되므로 실제 재미 체감을 뜻하지 않습니다 [추정].
- 판 시작은 실제 게임 흐름(`main.js newRun`)과 같게 맞췄습니다: 이미 만들어진 Simulation에 위치 런타임이 붙어 있는 상태에서 `sim.reset(미션)` 후 새 런타임. (생성 직후 바로 시작하면 CHAOS 첫 미션 추첨이 실제 게임과 달라지는 것을 확인하고 고쳤습니다 [실측].)

## 3. 핵심 결과 (smart 봇 / basic 봇) [실측]

| 모드 | 제한 | 중앙 시간 s | 평균 s | 클리어율 | 기본차 클리어 | 차량별 클리어 차 | 주된 종료 | 코인/분 |
|---|---|---|---|---|---|---|---|---|
| TARGET | 없음 | 35 / 36 | 67 / 63 | 100 % / 100 % | 100 % / 100 % | 0 pt (시간 SUPER 12 s ~ MINI 64–80 s) | 클리어 | 131 / 139 |
| COIN RUSH | 180 | 123 / 98 | 116 / 97 | 50 % / 27 % | 17 % / 0 % | 67 pt / 67 pt | 체포 | 256 / 192 |
| CARGO RUN | 300 | 125 / 111 | 120 / 104 | 42 % / 15 % | 0 % / 0 % | 100 pt / 58 pt | 체포·파손 | 209 / 104 |
| ESCAPE | 없음(60 s 후 게이트) | 68 / 68 | 62 / 53 | 57 % / 50 % | 17 % / 8 % | 92 pt / 92 pt | 체포 | 329 / 338 |
| CHAOS | 없음 | 142 / 126 | 288 / 216 | — (끝 없음) | — | 생존 중앙 95 s(기본차) ~ 595 s(ARMORED) | 체포 | 150 / 144 |

- **한 판 길이**: COIN RUSH·CARGO RUN은 클리어한 판도 중앙 134 s·149 s, CHAOS는 중앙 142 s에 ARMORED·MONSTER는 450–600 s입니다. TARGET은 PORT 30 s, DOWNTOWN 61 s이고 MINI는 DOWNTOWN에서 중앙 206 s까지 늘어납니다.
- **기본 차량(STARTER)**: 봇 기준 COIN RUSH 2/24, CARGO RUN 0/24, ESCAPE 3/24 클리어. "기본 차량으로 모든 모드 클리어" 요구와 가장 먼 지점입니다. ARMORED·MONSTER는 ESCAPE 96–100 %, CARGO 46–79 %로 차량 간 차이가 큽니다.
- **게임오버 원인**: 실패의 대부분이 체포(BUSTED)입니다(smart 봇: 일반 4모드 실패 91판 중 체포 77, 시간 초과 5, 파손 9; CHAOS 60판 중 체포 49, 파손 6, 900 s 도달 5). basic 봇은 CARGO에서 파손이 많습니다(28/60).
- **코인/분**: 미션 보상이 대부분입니다(ESCAPE 329 중 276, COIN RUSH 256 중 181). 보상이 없는 CHAOS는 150/분(생존 코인 91 + 주운 코인 32 + 파괴 22). 목표 150–200과 비교하면 ESCAPE(빠른 클리어 + 500 보상)가 높고, 기본차 CARGO(37)·COIN(133)이 낮습니다.
- **CHAOS 90초 기준**: 90초까지 살아남는 비율 80 %(smart) / 63 %(basic), 차량별 STARTER 67 %/42 %, SUPER 67 %/42 %, MINI 75 %/67 %, MONSTER 92 %/92 %, ARMORED 100 %/75 %. 90초까지의 코인/분 145 / 137.
- **CHAOS 경찰 압박**: RC1은 0–90 s 동안 목표 3대(활동 2.6–2.7대, 60 m 안 2.2–2.3대)로 평평하고 90 s 이후 4대, 120–180 s 4.3대, 180–300 s 5.5대, 300 s 이후 7대입니다. 보스 첫 등장 중앙 175 s(smart)/202 s(basic) — 90초 안에는 거의 나오지 않습니다(80–90 s 구간 1–2 %).
- **ESCAPE·CARGO 경찰 압박**: 20–40 s에 활동 5.5–5.7대, 40 s 이후 6.6–7대(60 m 안 4.4–4.9대). CARGO는 보스가 중앙 36 s에 등장해 40–90 s에 81–100 % 존재합니다.
- **아이템**: 맵 위 획득 아이템은 없고, CHAOS 미션 보상으로만 늘어납니다(smart 기준 SHIELD 0.6/분, REPAIR 0.3/분 등). CHAOS의 서브 미션을 없애면 이 보충분이 사라집니다.
- **첫 재미 이벤트**: 모든 모드에서 첫 파괴·코인이 중앙 1–3 s, 10초 안 98–100 %. 첫 충돌은 중앙 3–9 s입니다(지표의 한계는 위 주의 사항).

## 4. 재시작 검사 [실측]

같은 Simulation에서 모드 A를 45초 한 뒤 `sim.reset(B)`한 상태를, 새로 만든 Simulation을 B로 reset한 상태와 필드 단위(3단계 깊이)로 비교했습니다(5개 모드의 순서쌍 20개).

- 아이템 슬롯·코인·미션·화물·타깃·코인 차량·CHAOS 상태·경찰·잔해·점수는 모두 새 판과 같습니다. 의도된 차이(직전 탈출구를 피해 다른 게이트 선택)와 매 프레임 다시 만드는 캐시는 제외했습니다.
- **남는 차이: `sim.structureHit` / `sim.structureFall`이 reset 후에도 이전 판 값으로 남습니다** (최종 검사에서 `structureHit` 20쌍 중 17쌍, 앞선 검사 실행에서 `structureFall` 1쌍; 앞 판에서 건물을 치거나 무너뜨린 경우). `render/impact-fx.js`는 새 판을 만나면 이 값의 시각(`at`)을 "이미 보여 준 것"으로 기록하므로, 다음 판에서 시계가 그 시각을 넘기 전까지 건물 타격("N MORE!")·붕괴("COLLAPSE!") 연출(카메라 흔들림·플래시·문구)이 생략됩니다 [확인: 코드 경로, 브라우저 재현은 하지 않음]. 게임 진행·보상에는 영향이 없습니다. 고친다면 `Simulation.reset()`에서 두 값을 `null`로 비우는 한 줄입니다(이번 작업에서는 수정하지 않음).
- reset 후 B 모드 30초 재생은 20쌍 모두 정상 진행(시간 상한 도달 또는 정상 체포).

## 5. 전체 표 (자동 생성: `scripts/gameplay-report.mjs`)

- Tree: `/home/user/gp-measure`; runs: 600; seeds: 1,2,3,4,5,6; cap 900 s; jobs 2; matrix wall time 125.9 min.
- Headless real Simulation + LocationsRuntime, bot input only (scripts/gameplay-measure.mjs). **Bot results, not human fun.** Rates per minute are pooled (sum / summed play time).

## Bot: smart (300 runs)

### Per mode

| Mode | Runs | Limit s | Mean t | Median t | Clear | Clear t (med) | Ends | Coins/min | Coins/run | Hits/min | Destroyed/min | Chains/min | Police kill/min | Collapsed/run | Items picked/min | Items used/min | 1st fun med s | Fun ≤10 s | Boss runs | Boss at (med) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TARGET | 60 | none | 66.9 | 35.4 | 100% | 35.4 | clear 60 | 131 | 146 | 3.6 | 7.7 | 2.0 | 0.0 | 0.2 | 0.0 | 0.0 | 1.5 | 100% | 0% | - |
| COIN RUSH | 60 | 180 | 115.9 | 123.0 | 50% | 133.5 | clear 30, timeout 5, wrecked 1, busted 24 | 256 | 494 | 19.6 | 35.2 | 13.4 | 14.7 | 1.5 | 0.0 | 3.4 | 1.6 | 100% | 67% | 95.5 |
| CARGO RUN | 60 | 300 | 119.6 | 125.3 | 42% | 149.3 | clear 25, wrecked 8, busted 27 | 209 | 417 | 29.1 | 44.7 | 16.4 | 23.1 | 1.7 | 0.0 | 3.8 | 1.1 | 100% | 90% | 35.9 |
| ESCAPE | 60 | none | 61.6 | 68.0 | 57% | 72.3 | clear 34, busted 26 | 329 | 338 | 19.3 | 41.5 | 14.2 | 18.1 | 1.0 | 0.0 | 5.8 | 1.1 | 98% | 0% | - |
| CHAOS | 60 | none | 288.4 | 142.4 | 0% | - | wrecked 6, busted 49, cut 5 | 150 | 723 | 21.1 | 33.9 | 9.0 | 12.1 | 5.2 | 1.2 | 2.6 | 1.1 | 100% | 40% | 175.0 |

### Mode x map

| Mode | Map (asked->played) | Runs | Limit | Mean t | Median t | Clear | Ends | Coins/min | Destroyed/min | Chains/min |
|---|---|---|---|---|---|---|---|---|---|---|
| TARGET | downtown->downtown | 30 | none | 100.6 | 60.8 | 100% | clear 30 | 92 | 6.0 | 1.3 |
| TARGET | port->port | 30 | none | 33.2 | 29.8 | 100% | clear 30 | 249 | 12.8 | 3.9 |
| COIN RUSH | downtown->downtown | 30 | 180 | 109.2 | 114.6 | 40% | clear 12, timeout 2, wrecked 1, busted 15 | 230 | 37.8 | 13.5 |
| COIN RUSH | port->port | 30 | 180 | 122.6 | 127.5 | 60% | clear 18, timeout 3, busted 9 | 278 | 33.0 | 13.4 |
| CARGO RUN | downtown->downtown | 30 | 300 | 112.3 | 125.3 | 47% | clear 14, wrecked 4, busted 12 | 246 | 45.9 | 16.2 |
| CARGO RUN | port->port | 30 | 300 | 126.9 | 118.0 | 37% | clear 11, wrecked 4, busted 15 | 177 | 43.7 | 16.5 |
| ESCAPE | downtown->downtown | 30 | none | 61.6 | 68.7 | 53% | clear 16, busted 14 | 322 | 46.3 | 14.7 |
| ESCAPE | port->port | 30 | none | 61.6 | 67.8 | 60% | clear 18, busted 12 | 336 | 36.8 | 13.7 |
| CHAOS | downtown->downtown | 30 | none | 259.8 | 144.0 | 0% | wrecked 3, busted 26, cut 1 | 158 | 40.1 | 10.4 |
| CHAOS | port->port | 30 | none | 317.1 | 140.8 | 0% | wrecked 3, busted 23, cut 4 | 144 | 28.9 | 7.9 |

### Mode x car (both maps)

| Mode | Car | Runs | Mean t | Median t | Clear | Ends | Coins/min | Hits/min | Destroyed/min | Police kill/min |
|---|---|---|---|---|---|---|---|---|---|---|
| TARGET | armored | 12 | 40.4 | 37.7 | 100% | clear 12 | 209 | 5.7 | 14.1 | 0.0 |
| TARGET | mini | 12 | 140.2 | 63.6 | 100% | clear 12 | 68 | 1.6 | 3.3 | 0.0 |
| TARGET | monster | 12 | 53.3 | 40.0 | 100% | clear 12 | 167 | 5.3 | 11.7 | 0.0 |
| TARGET | starter | 12 | 86.0 | 60.0 | 100% | clear 12 | 106 | 3.0 | 6.0 | 0.0 |
| TARGET | super | 12 | 14.5 | 11.9 | 100% | clear 12 | 535 | 13.5 | 28.7 | 0.0 |
| COIN RUSH | armored | 12 | 143.3 | 145.2 | 83% | clear 10, timeout 2 | 317 | 21.5 | 30.7 | 14.7 |
| COIN RUSH | mini | 12 | 86.6 | 100.9 | 42% | clear 5, busted 7 | 280 | 17.3 | 27.8 | 12.3 |
| COIN RUSH | monster | 12 | 157.7 | 158.5 | 67% | clear 8, timeout 3, busted 1 | 245 | 21.5 | 40.5 | 17.2 |
| COIN RUSH | starter | 12 | 107.7 | 103.6 | 17% | clear 2, wrecked 1, busted 9 | 133 | 15.7 | 30.6 | 11.8 |
| COIN RUSH | super | 12 | 84.0 | 74.4 | 42% | clear 5, busted 7 | 302 | 20.3 | 46.4 | 16.2 |
| CARGO RUN | armored | 12 | 131.4 | 129.0 | 100% | clear 12 | 412 | 35.1 | 44.6 | 27.0 |
| CARGO RUN | mini | 12 | 98.8 | 113.1 | 8% | clear 1, wrecked 3, busted 8 | 79 | 24.0 | 30.3 | 16.7 |
| CARGO RUN | monster | 12 | 192.0 | 190.1 | 83% | clear 10, wrecked 1, busted 1 | 251 | 31.5 | 55.1 | 27.2 |
| CARGO RUN | starter | 12 | 99.5 | 92.4 | 0% | wrecked 3, busted 9 | 37 | 22.6 | 32.7 | 17.0 |
| CARGO RUN | super | 12 | 76.4 | 80.3 | 17% | clear 2, wrecked 1, busted 9 | 151 | 28.4 | 53.3 | 22.5 |
| ESCAPE | armored | 12 | 73.2 | 72.5 | 100% | clear 12 | 463 | 20.8 | 36.5 | 21.3 |
| ESCAPE | mini | 12 | 43.6 | 42.2 | 8% | clear 1, busted 11 | 106 | 11.7 | 18.8 | 8.1 |
| ESCAPE | monster | 12 | 74.8 | 74.2 | 100% | clear 12 | 450 | 24.1 | 60.1 | 24.6 |
| ESCAPE | starter | 12 | 52.1 | 53.3 | 17% | clear 2, busted 10 | 150 | 12.8 | 29.1 | 11.6 |
| ESCAPE | super | 12 | 64.2 | 67.8 | 58% | clear 7, busted 5 | 330 | 22.7 | 51.3 | 18.7 |
| CHAOS | armored | 12 | 555.8 | 595.2 | 0% | wrecked 1, busted 9, cut 2 | 158 | 23.8 | 29.4 | 12.8 |
| CHAOS | mini | 12 | 148.6 | 145.5 | 0% | wrecked 2, busted 10 | 131 | 17.3 | 25.4 | 7.8 |
| CHAOS | monster | 12 | 543.4 | 529.3 | 0% | wrecked 2, busted 7, cut 3 | 156 | 21.5 | 38.3 | 14.3 |
| CHAOS | starter | 12 | 89.0 | 94.9 | 0% | busted 12 | 113 | 12.5 | 25.5 | 4.2 |
| CHAOS | super | 12 | 105.5 | 118.0 | 0% | wrecked 1, busted 11 | 145 | 17.2 | 54.1 | 10.0 |

### Mode x map x car (clear rate / median t s)

| Mode | Map | armored | mini | monster | starter | super |
|---|---|---|---|---|---|---|
| TARGET | downtown | 100% / 53 | 100% / 204 | 100% / 58 | 100% / 117 | 100% / 13 |
| TARGET | port | 100% / 24 | 100% / 37 | 100% / 31 | 100% / 28 | 100% / 12 |
| COIN RUSH | downtown | 100% / 136 | 17% / 68 | 67% / 162 | 0% / 107 | 17% / 61 |
| COIN RUSH | port | 67% / 162 | 67% / 109 | 67% / 158 | 33% / 104 | 67% / 100 |
| CARGO RUN | downtown | 100% / 129 | 0% / 79 | 100% / 170 | 0% / 105 | 33% / 94 |
| CARGO RUN | port | 100% / 133 | 17% / 132 | 67% / 225 | 0% / 77 | 0% / 74 |
| ESCAPE | downtown | 100% / 72 | 0% / 42 | 100% / 76 | 17% / 52 | 50% / 69 |
| ESCAPE | port | 100% / 73 | 17% / 41 | 100% / 73 | 17% / 56 | 67% / 68 |
| CHAOS | downtown | 0% / 449 | 0% / 170 | 0% / 412 | 0% / 75 | 0% / 97 |
| CHAOS | port | 0% / 739 | 0% / 98 | 0% / 704 | 0% / 95 | 0% / 121 |

### Per-car spread

| Mode | Clear max | Clear min | Clear gap | Median t max | Median t min | Ratio |
|---|---|---|---|---|---|---|
| TARGET | 100% | 100% | 0 pt | 63.6 | 11.9 | 5.4 |
| COIN RUSH | 83% | 17% | 67 pt | 158.5 | 74.4 | 2.1 |
| CARGO RUN | 100% | 0% | 100 pt | 190.1 | 80.3 | 2.4 |
| ESCAPE | 100% | 8% | 92 pt | 74.2 | 42.2 | 1.8 |
| CHAOS | 0% | 0% | 0 pt | 595.2 | 94.9 | 6.3 |

### Coins per minute by source

| Mode | Total | Picked up | Destruction | Survival | Mission reward | Other (boss etc.) |
|---|---|---|---|---|---|---|
| TARGET | 131 | 19 | 4 | 0 | 108 | 0 |
| COIN RUSH | 256 | 55 | 19 | 0 | 181 | 0 |
| CARGO RUN | 209 | 20 | 19 | 0 | 167 | 3 |
| ESCAPE | 329 | 21 | 32 | 0 | 276 | 0 |
| CHAOS | 150 | 32 | 22 | 91 | 0 | 5 |

### Items per minute (picked up or granted / used)

| Mode | repair | shield | bulldozer | decoy | giant | clear | bomb |
|---|---|---|---|---|---|---|---|
| TARGET | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 |
| COIN RUSH | 0.0 / 0.4 | 0.0 / 1.5 | 0.0 / 0.3 | 0.0 / 0.3 | 0.0 / 0.3 | 0.0 / 0.3 | 0.0 / 0.3 |
| CARGO RUN | 0.0 / 0.9 | 0.0 / 1.4 | 0.0 / 0.3 | 0.0 / 0.3 | 0.0 / 0.3 | 0.0 / 0.3 | 0.0 / 0.3 |
| ESCAPE | 0.0 / 0.1 | 0.0 / 2.8 | 0.0 / 0.6 | 0.0 / 0.6 | 0.0 / 0.6 | 0.0 / 0.6 | 0.0 / 0.6 |
| CHAOS | 0.3 / 0.6 | 0.6 / 1.2 | 0.1 / 0.2 | 0.0 / 0.1 | 0.1 / 0.2 | 0.0 / 0.1 | 0.1 / 0.2 |

### First core-fun event (s from start, median)

| Mode | First hit | First destruction | First coin | First any | ≤5 s | ≤10 s |
|---|---|---|---|---|---|---|
| TARGET | 3.4 | 3.0 | 2.3 | 1.5 | 97% | 100% |
| COIN RUSH | 7.9 | 2.5 | 1.8 | 1.6 | 93% | 100% |
| CARGO RUN | 6.9 | 1.2 | 1.6 | 1.1 | 100% | 100% |
| ESCAPE | 7.8 | 1.2 | 1.7 | 1.1 | 93% | 98% |
| CHAOS | 8.7 | 1.2 | 2.1 | 1.1 | 88% | 100% |

### Police pressure by time band

Mean active police / within 60 m / within 30 m (max within 60 m), boss presence share, runs still playing.

**TARGET**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 60 (100%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 20-40 | 45 (75%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 40-60 | 28 (47%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 60-80 | 18 (30%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 80-90 | 10 (17%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 90-120 | 9 (15%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 120-180 | 8 (13%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 180-300 | 4 (7%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 300-600 | 3 (5%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |

**COIN RUSH**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 60 (100%) | 3.4 | 2.7 | 1.8 | 5 | 0% | 3.1 |
| 20-40 | 57 (95%) | 3.8 | 2.9 | 1.9 | 5 | 0% | 3.7 |
| 40-60 | 55 (92%) | 3.9 | 3.1 | 2.1 | 6 | 3% | 4.2 |
| 60-80 | 51 (85%) | 4.1 | 3.3 | 2.2 | 6 | 18% | 4.7 |
| 80-90 | 47 (78%) | 4.2 | 3.6 | 2.8 | 6 | 26% | 5.0 |
| 90-120 | 42 (70%) | 4.3 | 3.1 | 2.0 | 6 | 47% | 5.4 |
| 120-180 | 32 (53%) | 4.7 | 3.3 | 2.0 | 6 | 80% | 5.8 |

**CARGO RUN**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 60 (100%) | 3.9 | 3.0 | 2.0 | 6 | 0% | - |
| 20-40 | 58 (97%) | 5.5 | 3.9 | 2.4 | 7 | 21% | - |
| 40-60 | 55 (92%) | 6.6 | 4.6 | 2.9 | 8 | 81% | - |
| 60-80 | 49 (82%) | 6.6 | 4.5 | 2.8 | 8 | 100% | - |
| 80-90 | 45 (75%) | 6.8 | 4.4 | 2.8 | 8 | 100% | - |
| 90-120 | 42 (70%) | 6.8 | 4.3 | 2.5 | 8 | 95% | - |
| 120-180 | 33 (55%) | 6.9 | 4.4 | 2.7 | 8 | 45% | - |
| 180-300 | 8 (13%) | 6.4 | 3.7 | 1.7 | 8 | 90% | - |

**ESCAPE**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 60 (100%) | 3.9 | 2.9 | 1.9 | 6 | 0% | - |
| 20-40 | 59 (98%) | 5.7 | 4.0 | 2.6 | 8 | 0% | - |
| 40-60 | 51 (85%) | 6.9 | 4.8 | 3.2 | 8 | 0% | - |
| 60-80 | 39 (65%) | 6.9 | 4.4 | 2.7 | 8 | 0% | - |
| 80-90 | 7 (12%) | 7.9 | 4.1 | 2.4 | 8 | 0% | - |

**CHAOS**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 60 (100%) | 2.7 | 2.2 | 1.6 | 3 | 0% | 3.0 |
| 20-40 | 60 (100%) | 2.7 | 2.3 | 1.6 | 3 | 0% | 3.0 |
| 40-60 | 56 (93%) | 2.6 | 2.2 | 1.7 | 3 | 0% | 3.0 |
| 60-80 | 51 (85%) | 2.7 | 2.2 | 1.7 | 3 | 0% | 3.0 |
| 80-90 | 49 (82%) | 2.6 | 2.3 | 1.8 | 3 | 2% | 3.0 |
| 90-120 | 48 (80%) | 3.1 | 2.7 | 2.1 | 4 | 6% | 4.0 |
| 120-180 | 36 (60%) | 3.5 | 2.8 | 2.1 | 5 | 25% | 4.3 |
| 180-300 | 24 (40%) | 4.5 | 3.2 | 2.0 | 6 | 65% | 5.5 |
| 300-600 | 18 (30%) | 5.9 | 4.0 | 2.3 | 7 | 75% | 6.9 |
| 600-900 | 11 (18%) | 5.7 | 3.5 | 2.0 | 7 | 75% | 7.0 |

### CHAOS: cutoffs (what a 60 / 90 / 120 s run would look like)

| Cutoff s | Runs | Survive to cutoff | Mean t | Coins/min (run coins) | Hits/min | Destroyed/min | Chains/min | Police kill/min |
|---|---|---|---|---|---|---|---|---|
| 60 | 60 | 85% | 56.8 | 154 | 11.5 | 41.9 | 8.3 | 7.8 |
| 90 | 60 | 80% | 81.5 | 145 | 12.2 | 39.0 | 8.2 | 7.4 |
| 120 | 60 | 60% | 102.8 | 144 | 13.6 | 38.2 | 8.7 | 8.0 |

Survive to 60 / 90 / 120 s by car:

| Car | 60 s | 90 s | 120 s |
|---|---|---|---|
| armored | 100% | 100% | 100% |
| mini | 83% | 75% | 58% |
| monster | 100% | 92% | 83% |
| starter | 67% | 67% | 17% |
| super | 75% | 67% | 42% |

## Bot: basic (300 runs)

### Per mode

| Mode | Runs | Limit s | Mean t | Median t | Clear | Clear t (med) | Ends | Coins/min | Coins/run | Hits/min | Destroyed/min | Chains/min | Police kill/min | Collapsed/run | Items picked/min | Items used/min | 1st fun med s | Fun ≤10 s | Boss runs | Boss at (med) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TARGET | 60 | none | 63.2 | 36.2 | 100% | 36.2 | clear 60 | 139 | 146 | 3.9 | 8.0 | 2.1 | 0.0 | 0.2 | 0.0 | 0.0 | 1.5 | 100% | 0% | - |
| COIN RUSH | 60 | 180 | 96.8 | 97.6 | 27% | 121.2 | clear 16, timeout 7, wrecked 5, busted 32 | 192 | 310 | 23.9 | 35.4 | 13.1 | 15.3 | 1.1 | 0.0 | 0.0 | 1.7 | 100% | 52% | 105.3 |
| CARGO RUN | 60 | 300 | 104.0 | 111.2 | 15% | 124.1 | clear 9, timeout 3, wrecked 28, busted 20 | 104 | 180 | 30.4 | 40.8 | 15.2 | 20.5 | 1.3 | 0.0 | 0.0 | 1.1 | 100% | 78% | 38.6 |
| ESCAPE | 60 | none | 52.7 | 67.8 | 50% | 72.9 | clear 30, wrecked 1, busted 29 | 338 | 297 | 30.1 | 47.8 | 14.5 | 19.2 | 0.7 | 0.0 | 0.0 | 0.9 | 100% | 0% | - |
| CHAOS | 60 | none | 215.9 | 125.7 | 0% | - | wrecked 20, busted 40 | 144 | 517 | 24.7 | 35.9 | 9.6 | 11.9 | 3.7 | 0.0 | 0.0 | 1.0 | 100% | 43% | 201.9 |

### Mode x map

| Mode | Map (asked->played) | Runs | Limit | Mean t | Median t | Clear | Ends | Coins/min | Destroyed/min | Chains/min |
|---|---|---|---|---|---|---|---|---|---|---|
| TARGET | downtown->downtown | 30 | none | 92.1 | 61.4 | 100% | clear 30 | 101 | 6.4 | 1.4 |
| TARGET | port->port | 30 | none | 34.3 | 26.1 | 100% | clear 30 | 240 | 12.1 | 3.7 |
| COIN RUSH | downtown->downtown | 30 | 180 | 104.0 | 98.1 | 23% | clear 7, timeout 4, wrecked 3, busted 16 | 170 | 34.2 | 13.1 |
| COIN RUSH | port->port | 30 | 180 | 89.7 | 97.6 | 30% | clear 9, timeout 3, wrecked 2, busted 16 | 218 | 36.7 | 13.1 |
| CARGO RUN | downtown->downtown | 30 | 300 | 88.1 | 100.0 | 20% | clear 6, wrecked 14, busted 10 | 153 | 46.5 | 16.6 |
| CARGO RUN | port->port | 30 | 300 | 119.9 | 117.6 | 10% | clear 3, timeout 3, wrecked 14, busted 10 | 68 | 36.6 | 14.1 |
| ESCAPE | downtown->downtown | 30 | none | 54.4 | 67.2 | 50% | clear 15, wrecked 1, busted 14 | 335 | 53.0 | 16.1 |
| ESCAPE | port->port | 30 | none | 51.0 | 68.9 | 50% | clear 15, busted 15 | 340 | 42.3 | 12.7 |
| CHAOS | downtown->downtown | 30 | none | 194.2 | 131.4 | 0% | wrecked 12, busted 18 | 147 | 39.5 | 10.4 |
| CHAOS | port->port | 30 | none | 237.6 | 125.7 | 0% | wrecked 8, busted 22 | 141 | 32.9 | 8.9 |

### Mode x car (both maps)

| Mode | Car | Runs | Mean t | Median t | Clear | Ends | Coins/min | Hits/min | Destroyed/min | Police kill/min |
|---|---|---|---|---|---|---|---|---|---|---|
| TARGET | armored | 12 | 44.0 | 44.4 | 100% | clear 12 | 195 | 4.5 | 12.7 | 0.0 |
| TARGET | mini | 12 | 128.3 | 79.8 | 100% | clear 12 | 76 | 2.2 | 3.7 | 0.0 |
| TARGET | monster | 12 | 44.0 | 34.4 | 100% | clear 12 | 201 | 5.9 | 13.6 | 0.0 |
| TARGET | starter | 12 | 85.0 | 68.3 | 100% | clear 12 | 107 | 3.4 | 5.8 | 0.0 |
| TARGET | super | 12 | 14.9 | 11.9 | 100% | clear 12 | 514 | 12.8 | 25.9 | 0.0 |
| COIN RUSH | armored | 12 | 127.8 | 122.8 | 67% | clear 8, timeout 3, busted 1 | 296 | 24.7 | 28.7 | 16.1 |
| COIN RUSH | mini | 12 | 72.5 | 64.2 | 8% | clear 1, wrecked 1, busted 10 | 130 | 21.2 | 24.4 | 11.5 |
| COIN RUSH | monster | 12 | 157.5 | 161.0 | 42% | clear 5, timeout 4, wrecked 2, busted 1 | 176 | 25.4 | 43.6 | 17.9 |
| COIN RUSH | starter | 12 | 66.7 | 47.4 | 0% | wrecked 1, busted 11 | 72 | 20.7 | 30.7 | 11.2 |
| COIN RUSH | super | 12 | 59.9 | 70.0 | 17% | clear 2, wrecked 1, busted 9 | 221 | 25.0 | 46.7 | 15.7 |
| CARGO RUN | armored | 12 | 122.7 | 119.0 | 58% | clear 7, wrecked 4, busted 1 | 267 | 39.9 | 40.8 | 25.4 |
| CARGO RUN | mini | 12 | 103.5 | 79.4 | 0% | timeout 1, wrecked 4, busted 7 | 26 | 21.1 | 22.7 | 12.3 |
| CARGO RUN | monster | 12 | 145.3 | 126.3 | 8% | clear 1, timeout 1, wrecked 10 | 59 | 30.6 | 54.0 | 26.1 |
| CARGO RUN | starter | 12 | 72.5 | 51.2 | 0% | timeout 1, wrecked 4, busted 7 | 33 | 23.0 | 27.0 | 12.2 |
| CARGO RUN | super | 12 | 76.1 | 85.0 | 8% | clear 1, wrecked 6, busted 5 | 100 | 34.5 | 53.5 | 20.8 |
| ESCAPE | armored | 12 | 70.5 | 70.3 | 100% | clear 12 | 482 | 37.8 | 39.0 | 21.1 |
| ESCAPE | mini | 12 | 38.3 | 31.0 | 25% | clear 3, busted 9 | 239 | 23.9 | 26.3 | 12.4 |
| ESCAPE | monster | 12 | 73.0 | 74.8 | 92% | clear 11, busted 1 | 425 | 27.1 | 60.2 | 24.2 |
| ESCAPE | starter | 12 | 28.7 | 24.4 | 8% | clear 1, busted 11 | 144 | 25.9 | 40.5 | 14.6 |
| ESCAPE | super | 12 | 53.0 | 56.1 | 25% | clear 3, wrecked 1, busted 8 | 202 | 31.0 | 62.0 | 17.2 |
| CHAOS | armored | 12 | 365.3 | 444.7 | 0% | wrecked 2, busted 10 | 164 | 28.6 | 32.8 | 13.6 |
| CHAOS | mini | 12 | 125.1 | 111.4 | 0% | wrecked 4, busted 8 | 118 | 20.9 | 22.1 | 7.0 |
| CHAOS | monster | 12 | 402.5 | 376.0 | 0% | wrecked 10, busted 2 | 138 | 24.1 | 41.4 | 13.8 |
| CHAOS | starter | 12 | 93.0 | 87.3 | 0% | wrecked 3, busted 9 | 130 | 20.5 | 29.4 | 6.2 |
| CHAOS | super | 12 | 93.5 | 80.1 | 0% | wrecked 1, busted 11 | 136 | 22.0 | 48.7 | 9.0 |

### Mode x map x car (clear rate / median t s)

| Mode | Map | armored | mini | monster | starter | super |
|---|---|---|---|---|---|---|
| TARGET | downtown | 100% / 61 | 100% / 206 | 100% / 59 | 100% / 110 | 100% / 13 |
| TARGET | port | 100% / 25 | 100% / 31 | 100% / 26 | 100% / 34 | 100% / 11 |
| COIN RUSH | downtown | 50% / 138 | 0% / 74 | 33% / 161 | 0% / 90 | 33% / 70 |
| COIN RUSH | port | 83% / 122 | 17% / 55 | 50% / 158 | 0% / 23 | 0% / 59 |
| CARGO RUN | downtown | 67% / 118 | 0% / 54 | 17% / 125 | 0% / 55 | 17% / 104 |
| CARGO RUN | port | 50% / 125 | 0% / 115 | 0% / 143 | 0% / 51 | 0% / 53 |
| ESCAPE | downtown | 100% / 70 | 17% / 29 | 83% / 74 | 17% / 32 | 33% / 68 |
| ESCAPE | port | 100% / 71 | 33% / 46 | 100% / 77 | 0% / 15 | 17% / 39 |
| CHAOS | downtown | 0% / 463 | 0% / 145 | 0% / 285 | 0% / 87 | 0% / 67 |
| CHAOS | port | 0% / 366 | 0% / 107 | 0% / 503 | 0% / 81 | 0% / 122 |

### Per-car spread

| Mode | Clear max | Clear min | Clear gap | Median t max | Median t min | Ratio |
|---|---|---|---|---|---|---|
| TARGET | 100% | 100% | 0 pt | 79.8 | 11.9 | 6.7 |
| COIN RUSH | 67% | 0% | 67 pt | 161.0 | 47.4 | 3.4 |
| CARGO RUN | 58% | 0% | 58 pt | 126.3 | 51.2 | 2.5 |
| ESCAPE | 100% | 8% | 92 pt | 74.8 | 24.4 | 3.1 |
| CHAOS | 0% | 0% | 0 pt | 444.7 | 80.1 | 5.5 |

### Coins per minute by source

| Mode | Total | Picked up | Destruction | Survival | Mission reward | Other (boss etc.) |
|---|---|---|---|---|---|---|
| TARGET | 139 | 21 | 4 | 0 | 114 | 0 |
| COIN RUSH | 192 | 56 | 20 | 0 | 116 | 0 |
| CARGO RUN | 104 | 15 | 19 | 0 | 69 | 1 |
| ESCAPE | 338 | 19 | 34 | 0 | 285 | 0 |
| CHAOS | 144 | 29 | 27 | 84 | 0 | 4 |

### Items per minute (picked up or granted / used)

| Mode | repair | shield | bulldozer | decoy | giant | clear | bomb |
|---|---|---|---|---|---|---|---|
| TARGET | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 |
| COIN RUSH | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 |
| CARGO RUN | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 |
| ESCAPE | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 |
| CHAOS | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 |

### First core-fun event (s from start, median)

| Mode | First hit | First destruction | First coin | First any | ≤5 s | ≤10 s |
|---|---|---|---|---|---|---|
| TARGET | 3.4 | 3.0 | 3.0 | 1.5 | 97% | 100% |
| COIN RUSH | 4.0 | 2.7 | 1.9 | 1.7 | 93% | 100% |
| CARGO RUN | 3.5 | 1.2 | 1.5 | 1.1 | 100% | 100% |
| ESCAPE | 2.0 | 0.9 | 1.9 | 0.9 | 97% | 100% |
| CHAOS | 3.7 | 1.1 | 2.4 | 1.0 | 90% | 100% |

### Police pressure by time band

Mean active police / within 60 m / within 30 m (max within 60 m), boss presence share, runs still playing.

**TARGET**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 60 (100%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 20-40 | 44 (73%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 40-60 | 29 (48%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 60-80 | 19 (32%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 80-90 | 13 (22%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 90-120 | 11 (18%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 120-180 | 8 (13%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 180-300 | 4 (7%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 300-600 | 1 (2%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |

**COIN RUSH**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 60 (100%) | 3.4 | 3.0 | 2.3 | 5 | 0% | 3.1 |
| 20-40 | 56 (93%) | 3.6 | 2.9 | 2.1 | 5 | 0% | 3.3 |
| 40-60 | 46 (77%) | 3.8 | 3.0 | 2.1 | 6 | 1% | 3.9 |
| 60-80 | 42 (70%) | 4.1 | 3.1 | 2.2 | 6 | 13% | 4.6 |
| 80-90 | 35 (58%) | 4.2 | 3.2 | 2.1 | 6 | 21% | 4.9 |
| 90-120 | 32 (53%) | 4.4 | 3.2 | 2.1 | 6 | 36% | 5.2 |
| 120-180 | 22 (37%) | 4.7 | 3.3 | 2.2 | 6 | 53% | 5.6 |

**CARGO RUN**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 60 (100%) | 3.9 | 3.3 | 2.4 | 6 | 0% | - |
| 20-40 | 57 (95%) | 5.5 | 4.3 | 3.0 | 8 | 18% | - |
| 40-60 | 47 (78%) | 6.7 | 4.2 | 2.8 | 8 | 81% | - |
| 60-80 | 45 (75%) | 6.5 | 4.1 | 2.5 | 8 | 100% | - |
| 80-90 | 41 (68%) | 6.2 | 3.7 | 2.2 | 8 | 100% | - |
| 90-120 | 36 (60%) | 6.3 | 3.8 | 2.1 | 8 | 94% | - |
| 120-180 | 22 (37%) | 5.8 | 3.3 | 1.7 | 8 | 100% | - |
| 180-300 | 5 (8%) | 3.8 | 2.5 | 0.5 | 8 | 100% | - |

**ESCAPE**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 60 (100%) | 3.8 | 3.1 | 2.4 | 6 | 0% | - |
| 20-40 | 48 (80%) | 5.7 | 4.0 | 2.6 | 8 | 0% | - |
| 40-60 | 41 (68%) | 7.0 | 4.9 | 3.1 | 8 | 0% | - |
| 60-80 | 33 (55%) | 7.0 | 4.4 | 2.6 | 8 | 0% | - |
| 80-90 | 3 (5%) | 7.4 | 2.3 | 0.7 | 5 | 0% | - |

**CHAOS**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 60 (100%) | 2.7 | 2.3 | 1.9 | 3 | 0% | 3.0 |
| 20-40 | 58 (97%) | 2.7 | 2.3 | 1.8 | 3 | 0% | 3.0 |
| 40-60 | 54 (90%) | 2.6 | 2.3 | 1.8 | 3 | 0% | 3.0 |
| 60-80 | 48 (80%) | 2.6 | 2.2 | 1.7 | 3 | 0% | 3.0 |
| 80-90 | 44 (73%) | 2.7 | 2.3 | 1.9 | 3 | 1% | 3.0 |
| 90-120 | 38 (63%) | 3.2 | 2.6 | 2.0 | 4 | 8% | 4.0 |
| 120-180 | 31 (52%) | 3.5 | 2.7 | 1.9 | 5 | 26% | 4.3 |
| 180-300 | 24 (40%) | 4.5 | 3.3 | 2.0 | 6 | 70% | 5.4 |
| 300-600 | 15 (25%) | 5.6 | 4.1 | 2.3 | 7 | 70% | 6.9 |
| 600-900 | 3 (5%) | 6.3 | 3.9 | 2.1 | 7 | 77% | 7.0 |

### CHAOS: cutoffs (what a 60 / 90 / 120 s run would look like)

| Cutoff s | Runs | Survive to cutoff | Mean t | Coins/min (run coins) | Hits/min | Destroyed/min | Chains/min | Police kill/min |
|---|---|---|---|---|---|---|---|---|
| 60 | 60 | 80% | 55.4 | 137 | 20.1 | 37.7 | 7.6 | 7.4 |
| 90 | 60 | 63% | 77.5 | 137 | 19.3 | 36.0 | 7.6 | 7.3 |
| 120 | 60 | 52% | 94.9 | 142 | 20.4 | 36.0 | 8.0 | 7.7 |

Survive to 60 / 90 / 120 s by car:

| Car | 60 s | 90 s | 120 s |
|---|---|---|---|
| armored | 92% | 75% | 67% |
| mini | 92% | 67% | 42% |
| monster | 100% | 92% | 92% |
| starter | 58% | 42% | 25% |
| super | 58% | 42% | 33% |

## Bot: all (600 runs)

### Per mode

| Mode | Runs | Limit s | Mean t | Median t | Clear | Clear t (med) | Ends | Coins/min | Coins/run | Hits/min | Destroyed/min | Chains/min | Police kill/min | Collapsed/run | Items picked/min | Items used/min | 1st fun med s | Fun ≤10 s | Boss runs | Boss at (med) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TARGET | 120 | none | 65.1 | 36.2 | 100% | 36.2 | clear 120 | 135 | 146 | 3.7 | 7.8 | 2.0 | 0.0 | 0.2 | 0.0 | 0.0 | 1.5 | 100% | 0% | - |
| COIN RUSH | 120 | 180 | 106.4 | 114.3 | 38% | 128.6 | clear 46, timeout 12, wrecked 6, busted 56 | 227 | 402 | 21.5 | 35.3 | 13.3 | 15.0 | 1.3 | 0.0 | 1.8 | 1.7 | 100% | 59% | 96.0 |
| CARGO RUN | 120 | 300 | 111.8 | 117.4 | 28% | 132.0 | clear 34, timeout 3, wrecked 36, busted 47 | 160 | 299 | 29.7 | 42.9 | 15.8 | 21.9 | 1.5 | 0.0 | 2.0 | 1.1 | 100% | 84% | 35.9 |
| ESCAPE | 120 | none | 57.2 | 67.9 | 53% | 72.5 | clear 64, wrecked 1, busted 55 | 333 | 317 | 24.3 | 44.4 | 14.3 | 18.6 | 0.9 | 0.0 | 3.1 | 1.0 | 99% | 0% | - |
| CHAOS | 120 | none | 252.2 | 139.3 | 0% | - | wrecked 26, busted 89, cut 5 | 148 | 620 | 22.7 | 34.7 | 9.2 | 12.0 | 4.4 | 0.7 | 1.5 | 1.1 | 100% | 42% | 195.3 |

### Mode x map

| Mode | Map (asked->played) | Runs | Limit | Mean t | Median t | Clear | Ends | Coins/min | Destroyed/min | Chains/min |
|---|---|---|---|---|---|---|---|---|---|---|
| TARGET | downtown->downtown | 60 | none | 96.4 | 60.8 | 100% | clear 60 | 96 | 6.2 | 1.4 |
| TARGET | port->port | 60 | none | 33.8 | 28.3 | 100% | clear 60 | 244 | 12.4 | 3.8 |
| COIN RUSH | downtown->downtown | 60 | 180 | 106.6 | 107.9 | 32% | clear 19, timeout 6, wrecked 4, busted 31 | 201 | 36.0 | 13.3 |
| COIN RUSH | port->port | 60 | 180 | 106.1 | 117.5 | 45% | clear 27, timeout 6, wrecked 2, busted 25 | 253 | 34.5 | 13.3 |
| CARGO RUN | downtown->downtown | 60 | 300 | 100.2 | 117.4 | 33% | clear 20, wrecked 18, busted 22 | 205 | 46.2 | 16.4 |
| CARGO RUN | port->port | 60 | 300 | 123.4 | 117.6 | 23% | clear 14, timeout 3, wrecked 18, busted 25 | 124 | 40.3 | 15.3 |
| ESCAPE | downtown->downtown | 60 | none | 58.0 | 68.0 | 52% | clear 31, wrecked 1, busted 28 | 328 | 49.5 | 15.3 |
| ESCAPE | port->port | 60 | none | 56.3 | 67.8 | 55% | clear 33, busted 27 | 338 | 39.3 | 13.2 |
| CHAOS | downtown->downtown | 60 | none | 227.0 | 143.9 | 0% | wrecked 15, busted 44, cut 1 | 153 | 39.8 | 10.4 |
| CHAOS | port->port | 60 | none | 277.3 | 134.4 | 0% | wrecked 11, busted 45, cut 4 | 143 | 30.6 | 8.3 |

### Mode x car (both maps)

| Mode | Car | Runs | Mean t | Median t | Clear | Ends | Coins/min | Hits/min | Destroyed/min | Police kill/min |
|---|---|---|---|---|---|---|---|---|---|---|
| TARGET | armored | 24 | 42.2 | 40.3 | 100% | clear 24 | 202 | 5.1 | 13.4 | 0.0 |
| TARGET | mini | 24 | 134.3 | 73.7 | 100% | clear 24 | 72 | 1.9 | 3.5 | 0.0 |
| TARGET | monster | 24 | 48.6 | 35.2 | 100% | clear 24 | 182 | 5.6 | 12.6 | 0.0 |
| TARGET | starter | 24 | 85.5 | 60.8 | 100% | clear 24 | 106 | 3.2 | 5.9 | 0.0 |
| TARGET | super | 24 | 14.7 | 11.9 | 100% | clear 24 | 525 | 13.1 | 27.3 | 0.0 |
| COIN RUSH | armored | 24 | 135.5 | 135.6 | 75% | clear 18, timeout 5, busted 1 | 307 | 23.0 | 29.8 | 15.4 |
| COIN RUSH | mini | 24 | 79.5 | 82.5 | 25% | clear 6, wrecked 1, busted 17 | 212 | 19.0 | 26.2 | 11.9 |
| COIN RUSH | monster | 24 | 157.6 | 159.5 | 54% | clear 13, timeout 7, wrecked 2, busted 2 | 211 | 23.4 | 42.0 | 17.6 |
| COIN RUSH | starter | 24 | 87.2 | 91.4 | 8% | clear 2, wrecked 2, busted 20 | 109 | 17.6 | 30.6 | 11.6 |
| COIN RUSH | super | 24 | 71.9 | 72.1 | 29% | clear 7, wrecked 1, busted 16 | 268 | 22.2 | 46.5 | 16.0 |
| CARGO RUN | armored | 24 | 127.0 | 123.9 | 79% | clear 19, wrecked 4, busted 1 | 342 | 37.4 | 42.7 | 26.2 |
| CARGO RUN | mini | 24 | 101.1 | 93.6 | 4% | clear 1, timeout 1, wrecked 7, busted 15 | 52 | 22.5 | 26.4 | 14.4 |
| CARGO RUN | monster | 24 | 168.6 | 153.6 | 46% | clear 11, timeout 1, wrecked 11, busted 1 | 168 | 31.1 | 54.6 | 26.7 |
| CARGO RUN | starter | 24 | 86.0 | 62.4 | 0% | timeout 1, wrecked 7, busted 16 | 35 | 22.7 | 30.3 | 15.0 |
| CARGO RUN | super | 24 | 76.2 | 80.7 | 13% | clear 3, wrecked 7, busted 14 | 126 | 31.4 | 53.4 | 21.7 |
| ESCAPE | armored | 24 | 71.8 | 72.0 | 100% | clear 24 | 472 | 29.1 | 37.7 | 21.2 |
| ESCAPE | mini | 24 | 41.0 | 41.5 | 17% | clear 4, busted 20 | 168 | 17.4 | 22.3 | 10.1 |
| ESCAPE | monster | 24 | 73.9 | 74.8 | 96% | clear 23, busted 1 | 438 | 25.5 | 60.1 | 24.4 |
| ESCAPE | starter | 24 | 40.4 | 45.1 | 13% | clear 3, busted 21 | 148 | 17.4 | 33.2 | 12.7 |
| ESCAPE | super | 24 | 58.6 | 67.6 | 42% | clear 10, wrecked 1, busted 13 | 272 | 26.4 | 56.2 | 18.0 |
| CHAOS | armored | 24 | 460.6 | 456.5 | 0% | wrecked 3, busted 19, cut 2 | 160 | 25.7 | 30.7 | 13.1 |
| CHAOS | mini | 24 | 136.8 | 122.7 | 0% | wrecked 6, busted 18 | 125 | 18.9 | 23.9 | 7.4 |
| CHAOS | monster | 24 | 472.9 | 462.4 | 0% | wrecked 12, busted 9, cut 3 | 148 | 22.6 | 39.6 | 14.1 |
| CHAOS | starter | 24 | 91.0 | 91.4 | 0% | wrecked 3, busted 21 | 121 | 16.6 | 27.5 | 5.2 |
| CHAOS | super | 24 | 99.5 | 99.8 | 0% | wrecked 2, busted 22 | 141 | 19.4 | 51.5 | 9.5 |

### Mode x map x car (clear rate / median t s)

| Mode | Map | armored | mini | monster | starter | super |
|---|---|---|---|---|---|---|
| TARGET | downtown | 100% / 59 | 100% / 206 | 100% / 58 | 100% / 111 | 100% / 13 |
| TARGET | port | 100% / 25 | 100% / 32 | 100% / 30 | 100% / 31 | 100% / 12 |
| COIN RUSH | downtown | 75% / 136 | 8% / 74 | 50% / 161 | 0% / 100 | 25% / 67 |
| COIN RUSH | port | 75% / 136 | 42% / 91 | 58% / 158 | 17% / 61 | 33% / 79 |
| CARGO RUN | downtown | 83% / 123 | 0% / 54 | 58% / 137 | 0% / 85 | 25% / 99 |
| CARGO RUN | port | 75% / 128 | 8% / 116 | 33% / 196 | 0% / 61 | 0% / 74 |
| ESCAPE | downtown | 100% / 72 | 8% / 41 | 92% / 74 | 17% / 45 | 42% / 68 |
| ESCAPE | port | 100% / 72 | 25% / 41 | 100% / 76 | 8% / 44 | 42% / 44 |
| CHAOS | downtown | 0% / 463 | 0% / 170 | 0% / 299 | 0% / 87 | 0% / 76 |
| CHAOS | port | 0% / 456 | 0% / 105 | 0% / 532 | 0% / 95 | 0% / 121 |

### Per-car spread

| Mode | Clear max | Clear min | Clear gap | Median t max | Median t min | Ratio |
|---|---|---|---|---|---|---|
| TARGET | 100% | 100% | 0 pt | 73.7 | 11.9 | 6.2 |
| COIN RUSH | 75% | 8% | 67 pt | 159.5 | 72.1 | 2.2 |
| CARGO RUN | 79% | 0% | 79 pt | 153.6 | 62.4 | 2.5 |
| ESCAPE | 100% | 13% | 88 pt | 74.8 | 41.5 | 1.8 |
| CHAOS | 0% | 0% | 0 pt | 462.4 | 91.4 | 5.1 |

### Coins per minute by source

| Mode | Total | Picked up | Destruction | Survival | Mission reward | Other (boss etc.) |
|---|---|---|---|---|---|---|
| TARGET | 135 | 20 | 4 | 0 | 111 | 0 |
| COIN RUSH | 227 | 55 | 20 | 0 | 151 | 0 |
| CARGO RUN | 160 | 18 | 19 | 0 | 122 | 2 |
| ESCAPE | 333 | 20 | 33 | 0 | 280 | 0 |
| CHAOS | 148 | 31 | 24 | 88 | 0 | 4 |

### Items per minute (picked up or granted / used)

| Mode | repair | shield | bulldozer | decoy | giant | clear | bomb |
|---|---|---|---|---|---|---|---|
| TARGET | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 | 0.0 / 0.0 |
| COIN RUSH | 0.0 / 0.2 | 0.0 / 0.8 | 0.0 / 0.2 | 0.0 / 0.2 | 0.0 / 0.2 | 0.0 / 0.2 | 0.0 / 0.2 |
| CARGO RUN | 0.0 / 0.5 | 0.0 / 0.8 | 0.0 / 0.2 | 0.0 / 0.1 | 0.0 / 0.2 | 0.0 / 0.2 | 0.0 / 0.2 |
| ESCAPE | 0.0 / 0.1 | 0.0 / 1.5 | 0.0 / 0.3 | 0.0 / 0.3 | 0.0 / 0.3 | 0.0 / 0.3 | 0.0 / 0.3 |
| CHAOS | 0.2 / 0.3 | 0.3 / 0.7 | 0.0 / 0.1 | 0.0 / 0.1 | 0.0 / 0.1 | 0.0 / 0.1 | 0.0 / 0.1 |

### First core-fun event (s from start, median)

| Mode | First hit | First destruction | First coin | First any | ≤5 s | ≤10 s |
|---|---|---|---|---|---|---|
| TARGET | 3.4 | 3.0 | 2.9 | 1.5 | 97% | 100% |
| COIN RUSH | 5.7 | 2.6 | 1.8 | 1.7 | 93% | 100% |
| CARGO RUN | 5.2 | 1.2 | 1.6 | 1.1 | 100% | 100% |
| ESCAPE | 5.1 | 1.1 | 1.8 | 1.0 | 95% | 99% |
| CHAOS | 6.8 | 1.2 | 2.3 | 1.1 | 89% | 100% |

### Police pressure by time band

Mean active police / within 60 m / within 30 m (max within 60 m), boss presence share, runs still playing.

**TARGET**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 120 (100%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 20-40 | 89 (74%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 40-60 | 57 (48%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 60-80 | 37 (31%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 80-90 | 23 (19%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 90-120 | 20 (17%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 120-180 | 16 (13%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 180-300 | 8 (7%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |
| 300-600 | 4 (3%) | 0.0 | 0.0 | 0.0 | 0 | 0% | - |

**COIN RUSH**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 120 (100%) | 3.4 | 2.8 | 2.0 | 5 | 0% | 3.1 |
| 20-40 | 113 (94%) | 3.7 | 2.9 | 2.0 | 5 | 0% | 3.5 |
| 40-60 | 101 (84%) | 3.8 | 3.0 | 2.1 | 6 | 2% | 4.1 |
| 60-80 | 93 (78%) | 4.1 | 3.2 | 2.2 | 6 | 16% | 4.7 |
| 80-90 | 82 (68%) | 4.2 | 3.4 | 2.5 | 6 | 24% | 5.0 |
| 90-120 | 74 (62%) | 4.3 | 3.2 | 2.0 | 6 | 42% | 5.3 |
| 120-180 | 54 (45%) | 4.7 | 3.3 | 2.1 | 6 | 68% | 5.7 |

**CARGO RUN**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 120 (100%) | 3.9 | 3.1 | 2.2 | 6 | 0% | - |
| 20-40 | 115 (96%) | 5.5 | 4.1 | 2.7 | 8 | 20% | - |
| 40-60 | 102 (85%) | 6.7 | 4.4 | 2.8 | 8 | 81% | - |
| 60-80 | 94 (78%) | 6.6 | 4.3 | 2.7 | 8 | 100% | - |
| 80-90 | 86 (72%) | 6.5 | 4.1 | 2.5 | 8 | 100% | - |
| 90-120 | 78 (65%) | 6.5 | 4.1 | 2.3 | 8 | 94% | - |
| 120-180 | 55 (46%) | 6.5 | 4.0 | 2.4 | 8 | 63% | - |
| 180-300 | 13 (11%) | 4.9 | 3.0 | 1.0 | 8 | 96% | - |

**ESCAPE**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 120 (100%) | 3.9 | 3.0 | 2.2 | 6 | 0% | - |
| 20-40 | 107 (89%) | 5.7 | 4.0 | 2.6 | 8 | 0% | - |
| 40-60 | 92 (77%) | 6.9 | 4.9 | 3.2 | 8 | 0% | - |
| 60-80 | 72 (60%) | 7.0 | 4.4 | 2.7 | 8 | 0% | - |
| 80-90 | 10 (8%) | 7.7 | 3.5 | 1.8 | 8 | 0% | - |

**CHAOS**

| Band s | Playing | Active | ≤60 m | ≤30 m | Max ≤60 m | Boss | Fleet target |
|---|---|---|---|---|---|---|---|
| 0-20 | 120 (100%) | 2.7 | 2.3 | 1.7 | 3 | 0% | 3.0 |
| 20-40 | 118 (98%) | 2.7 | 2.3 | 1.7 | 3 | 0% | 3.0 |
| 40-60 | 110 (92%) | 2.6 | 2.2 | 1.7 | 3 | 0% | 3.0 |
| 60-80 | 99 (83%) | 2.6 | 2.2 | 1.7 | 3 | 0% | 3.0 |
| 80-90 | 93 (78%) | 2.7 | 2.3 | 1.8 | 3 | 1% | 3.0 |
| 90-120 | 86 (72%) | 3.1 | 2.6 | 2.1 | 4 | 7% | 4.0 |
| 120-180 | 67 (56%) | 3.5 | 2.8 | 2.0 | 5 | 25% | 4.3 |
| 180-300 | 48 (40%) | 4.5 | 3.3 | 2.0 | 6 | 68% | 5.5 |
| 300-600 | 33 (28%) | 5.8 | 4.0 | 2.3 | 7 | 73% | 6.9 |
| 600-900 | 14 (12%) | 5.8 | 3.6 | 2.0 | 7 | 75% | 7.0 |

### CHAOS: cutoffs (what a 60 / 90 / 120 s run would look like)

| Cutoff s | Runs | Survive to cutoff | Mean t | Coins/min (run coins) | Hits/min | Destroyed/min | Chains/min | Police kill/min |
|---|---|---|---|---|---|---|---|---|
| 60 | 120 | 83% | 56.1 | 146 | 15.7 | 39.8 | 7.9 | 7.6 |
| 90 | 120 | 72% | 79.5 | 141 | 15.7 | 37.5 | 7.9 | 7.3 |
| 120 | 120 | 56% | 98.9 | 143 | 16.9 | 37.1 | 8.4 | 7.9 |

Survive to 60 / 90 / 120 s by car:

| Car | 60 s | 90 s | 120 s |
|---|---|---|---|
| armored | 96% | 88% | 83% |
| mini | 88% | 71% | 50% |
| monster | 100% | 92% | 88% |
| starter | 63% | 54% | 21% |
| super | 67% | 54% | 38% |

## Restart check

Every ordered pair of the 5 modes (20) on one Simulation: mode A played (45 s cap), then sim.reset(B) and the reset state compared field by field (3 levels deep) with a fresh Simulation reset to B; then B played 30 s. **3/20 identical** apart from known by-design / cache fields (lastExitId, escape.exit.id, escape.exit.name, escape.exit.dx, escape.exit.x, escape.exit.z, lastDt, cameraKick, lastHitAt, magnetScratch, magnetStats, magnetStats.pulls, solidGridFor, solidGridLength, solidGrid, chainRootAt, wallsOnlyFor, wallsOnlyKey, wallsOnlyClosed, pushedWrecks).

| From | To | Differences |
|---|---|---|
| targetHunt | coinRush | structureHit: obj(6) vs undefined; structureHit.at: 1.433 vs undefined; structureHit.x: 31.506 vs undefined; structureHit.z: 7.668 vs undefined; structureHit.left: 0.496 vs undefined; structureHit.hitsLeft: 1 vs undefined; structureHit.strength: 1 vs undefined |
| targetHunt | cargoRun | structureHit: obj(6) vs undefined; structureHit.at: 1.433 vs undefined; structureHit.x: 31.506 vs undefined; structureHit.z: 7.668 vs undefined; structureHit.left: 0.496 vs undefined; structureHit.hitsLeft: 1 vs undefined; structureHit.strength: 1 vs undefined |
| targetHunt | survival60 | structureHit: obj(6) vs undefined; structureHit.at: 1.433 vs undefined; structureHit.x: 31.506 vs undefined; structureHit.z: 7.668 vs undefined; structureHit.left: 0.496 vs undefined; structureHit.hitsLeft: 1 vs undefined; structureHit.strength: 1 vs undefined |
| targetHunt | chaosMode | structureHit: obj(6) vs undefined; structureHit.at: 1.433 vs undefined; structureHit.x: 31.506 vs undefined; structureHit.z: 7.668 vs undefined; structureHit.left: 0.496 vs undefined; structureHit.hitsLeft: 1 vs undefined; structureHit.strength: 1 vs undefined |
| coinRush | targetHunt | structureHit: obj(6) vs undefined; structureHit.at: 4.1 vs undefined; structureHit.x: 77.858 vs undefined; structureHit.z: 28.884 vs undefined; structureHit.left: 0.662 vs undefined; structureHit.hitsLeft: 2 vs undefined; structureHit.strength: 1 vs undefined |
| coinRush | cargoRun | structureHit: obj(6) vs undefined; structureHit.at: 4.1 vs undefined; structureHit.x: 77.858 vs undefined; structureHit.z: 28.884 vs undefined; structureHit.left: 0.662 vs undefined; structureHit.hitsLeft: 2 vs undefined; structureHit.strength: 1 vs undefined |
| coinRush | survival60 | structureHit: obj(6) vs undefined; structureHit.at: 4.1 vs undefined; structureHit.x: 77.858 vs undefined; structureHit.z: 28.884 vs undefined; structureHit.left: 0.662 vs undefined; structureHit.hitsLeft: 2 vs undefined; structureHit.strength: 1 vs undefined |
| coinRush | chaosMode | structureHit: obj(6) vs undefined; structureHit.at: 4.1 vs undefined; structureHit.x: 77.858 vs undefined; structureHit.z: 28.884 vs undefined; structureHit.left: 0.662 vs undefined; structureHit.hitsLeft: 2 vs undefined; structureHit.strength: 1 vs undefined |
| cargoRun | targetHunt | structureHit: obj(6) vs undefined; structureHit.at: 38.75 vs undefined; structureHit.x: -25.137 vs undefined; structureHit.z: 61.884 vs undefined; structureHit.left: 0.709 vs undefined; structureHit.hitsLeft: 3 vs undefined; structureHit.strength: 0.968 vs undefined |
| cargoRun | coinRush | structureHit: obj(6) vs undefined; structureHit.at: 28.633 vs undefined; structureHit.x: -80.155 vs undefined; structureHit.z: -4.079 vs undefined; structureHit.left: 0.672 vs undefined; structureHit.hitsLeft: 3 vs undefined; structureHit.strength: 0.984 vs undefined |
| cargoRun | survival60 | structureHit: obj(6) vs undefined; structureHit.at: 28.883 vs undefined; structureHit.x: -83.522 vs undefined; structureHit.z: -18.545 vs undefined; structureHit.left: 0.437 vs undefined; structureHit.hitsLeft: 1 vs undefined; structureHit.strength: 1 vs undefined |
| cargoRun | chaosMode | structureHit: obj(6) vs undefined; structureHit.at: 28.633 vs undefined; structureHit.x: -80.155 vs undefined; structureHit.z: -4.079 vs undefined; structureHit.left: 0.672 vs undefined; structureHit.hitsLeft: 3 vs undefined; structureHit.strength: 0.984 vs undefined |
| survival60 | targetHunt | structureHit: obj(6) vs undefined; structureHit.at: 40.217 vs undefined; structureHit.x: 49.155 vs undefined; structureHit.z: -4.158 vs undefined; structureHit.left: 0.617 vs undefined; structureHit.hitsLeft: 2 vs undefined; structureHit.strength: 1 vs undefined |
| survival60 | coinRush | structureHit: obj(6) vs undefined; structureHit.at: 44.133 vs undefined; structureHit.x: 48.048 vs undefined; structureHit.z: 83.435 vs undefined; structureHit.left: 0.435 vs undefined; structureHit.hitsLeft: 1 vs undefined; structureHit.strength: 1 vs undefined |
| survival60 | cargoRun | structureHit: obj(6) vs undefined; structureHit.at: 36.417 vs undefined; structureHit.x: 40.199 vs undefined; structureHit.z: -3.949 vs undefined; structureHit.left: 0.632 vs undefined; structureHit.hitsLeft: 2 vs undefined; structureHit.strength: 1 vs undefined |
| survival60 | chaosMode | structureHit: obj(6) vs undefined; structureHit.at: 35.483 vs undefined; structureHit.x: 40.199 vs undefined; structureHit.z: -4.186 vs undefined; structureHit.left: 0.632 vs undefined; structureHit.hitsLeft: 2 vs undefined; structureHit.strength: 1 vs undefined |
| chaosMode | targetHunt | structureHit: obj(6) vs undefined; structureHit.at: 44.283 vs undefined; structureHit.x: 46.559 vs undefined; structureHit.z: -66.896 vs undefined; structureHit.left: 0.332 vs undefined; structureHit.hitsLeft: 2 vs undefined; structureHit.strength: 0.988 vs undefined |

Replays after reset: targetHunt->coinRush cut 30s, targetHunt->cargoRun cut 30s, targetHunt->survival60 cut 30s, targetHunt->chaosMode cut 30s, coinRush->targetHunt cut 30s, coinRush->cargoRun cut 30s, coinRush->survival60 cut 30s, coinRush->chaosMode cut 30s, cargoRun->targetHunt cut 30s, cargoRun->coinRush cut 30s, cargoRun->survival60 cut 30s, cargoRun->chaosMode cut 30s, survival60->targetHunt cut 30s, survival60->coinRush cut 30s, survival60->cargoRun cut 30s, survival60->chaosMode cut 30s, chaosMode->targetHunt cut 30s, chaosMode->coinRush cut 30s, chaosMode->cargoRun cut 30s, chaosMode->survival60 cut 30s.
