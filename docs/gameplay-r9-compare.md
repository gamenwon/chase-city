# Gameplay comparison: rc1 -> r9

- Before: `/home/user/gp-measure` (600 runs); after: `/home/user/r9-measure` (600 runs). Same harness, same seeds/bots. **Bot results, not human fun.**

## Bot: smart

| Mode | Limit | Mean t | Median t | Clear | Ends (after) | Coins/min | Hits/min | Destroyed/min | Chains/min | Items used/min | 1st fun med | Car clear gap |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TARGET | none → 60 | 66.9 → 20.1 | 35.4 → 19.1 | 100% → 98% | clear 59, timeout 1 | 131 → 177 | 3.6 → 9.0 | 7.7 → 21.4 | 2.0 → 4.6 | 0.0 → 0.0 | 1.5 → 0.9 | 0 pt → 8 pt |
| COIN RUSH | 180 → 75 | 115.9 → 29.8 | 123.0 → 27.0 | 50% → 100% | clear 60 | 256 → 236 | 19.6 → 10.0 | 35.2 → 34.6 | 13.4 → 8.8 | 3.4 → 8.9 | 1.6 → 0.9 | 67 pt → 0 pt |
| CARGO RUN | 300 → 90 | 119.6 → 54.2 | 125.3 → 47.6 | 42% → 82% | clear 49, timeout 6, busted 5 | 209 → 169 | 29.1 → 14.3 | 44.7 → 37.1 | 16.4 → 10.0 | 3.8 → 6.4 | 1.1 → 1.0 | 100 pt → 33 pt |
| ESCAPE | none → 90 | 61.6 → 61.5 | 68.0 → 60.2 | 57% → 83% | clear 50, timeout 1, busted 9 | 329 → 176 | 19.3 → 13.3 | 41.5 → 37.2 | 14.2 → 11.2 | 5.8 → 5.8 | 1.1 → 1.2 | 92 pt → 33 pt |
| CHAOS | none → none | 288.4 → 79.9 | 142.4 → 90.0 | 0% → 77% | clear 46, busted 14 | 150 → 172 | 21.1 → 15.0 | 33.9 → 44.5 | 9.0 → 11.7 | 2.6 → 7.0 | 1.1 → 1.2 | 0 pt → 58 pt |

CHAOS before, survive to 60 / 90 / 120 s: 85% / 80% / 60% (coins/min at 90 s 145); after: clear 77%, survive to 60 / 90 / 120 s 80% / 77% / 77%, coins/min 172.

Per car (clear rate / median t, before → after):

| Mode | armored | mini | monster | starter | super |
|---|---|---|---|---|---|
| TARGET | 100%/38 → 92%/15 | 100%/64 → 100%/21 | 100%/40 → 100%/16 | 100%/60 → 100%/22 | 100%/12 → 100%/16 |
| COIN RUSH | 83%/145 → 100%/26 | 42%/101 → 100%/29 | 67%/158 → 100%/30 | 17%/104 → 100%/33 | 42%/74 → 100%/20 |
| CARGO RUN | 100%/129 → 100%/40 | 8%/113 → 83%/43 | 83%/190 → 67%/78 | 0%/92 → 92%/51 | 17%/80 → 67%/45 |
| ESCAPE | 100%/72 → 100%/61 | 8%/42 → 83%/58 | 100%/74 → 92%/69 | 17%/53 → 67%/59 | 58%/68 → 75%/60 |
| CHAOS | 0%/595 → 100%/90 | 0%/145 → 75%/90 | 0%/529 → 100%/90 | 0%/95 → 67%/90 | 0%/118 → 42%/62 |

## Bot: basic

| Mode | Limit | Mean t | Median t | Clear | Ends (after) | Coins/min | Hits/min | Destroyed/min | Chains/min | Items used/min | 1st fun med | Car clear gap |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TARGET | none → 60 | 63.2 → 20.0 | 36.2 → 19.5 | 100% → 100% | clear 60 | 139 → 181 | 3.9 → 8.3 | 8.0 → 19.5 | 2.1 → 4.3 | 0.0 → 0.0 | 1.5 → 0.9 | 0 pt → 0 pt |
| COIN RUSH | 180 → 75 | 96.8 → 35.1 | 97.6 → 32.8 | 27% → 93% | clear 56, timeout 1, busted 3 | 192 → 201 | 23.9 → 19.1 | 35.4 → 32.4 | 13.1 → 8.9 | 0.0 → 0.0 | 1.7 → 1.2 | 67 pt → 17 pt |
| CARGO RUN | 300 → 90 | 104.0 → 53.4 | 111.2 → 47.0 | 15% → 72% | clear 43, timeout 2, wrecked 2, busted 13 | 104 → 159 | 30.4 → 25.9 | 40.8 → 37.0 | 15.2 → 10.9 | 0.0 → 0.0 | 1.1 → 1.0 | 58 pt → 58 pt |
| ESCAPE | none → 90 | 52.7 → 56.7 | 67.8 → 58.7 | 50% → 65% | clear 39, timeout 1, busted 20 | 338 → 158 | 30.1 → 26.0 | 47.8 → 39.8 | 14.5 → 10.4 | 0.0 → 0.0 | 0.9 → 0.9 | 92 pt → 75 pt |
| CHAOS | none → none | 215.9 → 77.6 | 125.7 → 90.0 | 0% → 70% | clear 42, busted 18 | 144 → 175 | 24.7 → 28.5 | 35.9 → 49.2 | 9.6 → 11.8 | 0.0 → 0.0 | 1.0 → 0.9 | 0 pt → 75 pt |

CHAOS before, survive to 60 / 90 / 120 s: 80% / 63% / 52% (coins/min at 90 s 137); after: clear 70%, survive to 60 / 90 / 120 s 80% / 70% / 70%, coins/min 175.

Per car (clear rate / median t, before → after):

| Mode | armored | mini | monster | starter | super |
|---|---|---|---|---|---|
| TARGET | 100%/44 → 100%/17 | 100%/80 → 100%/21 | 100%/34 → 100%/16 | 100%/68 → 100%/22 | 100%/12 → 100%/16 |
| COIN RUSH | 67%/123 → 100%/27 | 8%/64 → 100%/30 | 42%/161 → 83%/38 | 0%/47 → 92%/31 | 17%/70 → 92%/36 |
| CARGO RUN | 58%/119 → 100%/40 | 0%/79 → 42%/44 | 8%/126 → 75%/75 | 0%/51 → 75%/50 | 8%/85 → 67%/44 |
| ESCAPE | 100%/70 → 100%/61 | 25%/31 → 50%/54 | 92%/75 → 92%/66 | 8%/24 → 25%/51 | 25%/56 → 58%/59 |
| CHAOS | 0%/445 → 100%/90 | 0%/111 → 58%/90 | 0%/376 → 100%/90 | 0%/87 → 25%/49 | 0%/80 → 67%/90 |
