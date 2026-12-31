# 차량 에셋 제작 기준 (HIGH / LOW / 이미지)

상태: STARTER, SUPER, MINI, MONSTER, ARMORED, 보스에 적용했다. SUPER와 MINI는 사용자가 디자인을 승인했고(2026-12-31), 두 차량은 이 폴더의 모델로 통일한다. 기본 게임은 기존 차량을 그대로 쓴다. 새 모델을 기본값으로 바꾸는 일은 실제 휴대폰 측정 뒤에 정한다.

## 외관 규칙 (사용자 결정)

- STARTER는 기본 차량이라 일부러 살짝 낡게 표현한다 (`age` 기본값 1).
- 코인으로 사는 차량은 녹, 긁힘, 때 없이 깨끗하게 표현한다 (`age: 0`).
- 공통: 아주 짧은 보닛과 트렁크, 앞뒤와 위아래로 큰 창문, 살짝 과장된 비율. SUPER와 MONSTER는 앞유리를 앞바퀴 위까지 당긴다 (2026-12-31 수정 요청 반영).

## 두 단계

| | HIGH (전시용) | LOW (인게임용) |
|---|---|---|
| 쓰는 곳 | 차량 선택, 상점, 해금, 이미지 제작 | 주행 화면 |
| 코드 | `src/render/vehicles/high.js` | `src/render/vehicles/low.js` |
| 모델 | `src/render/vehicles/<id>/high.js` | `src/render/vehicles/<id>/low.js`, `low.webp` |
| 삼각형 | 50,000 이하 (STARTER 약 41,000, SUPER 약 49,000, MINI 약 41,700) | 바퀴 포함 1,500 이하 (STARTER 1,388, SUPER와 MINI 1,480) |
| 메시 | 7 | 5 (차체 1, 바퀴 4) |
| 재질 | 도장, 유리, 번호판 | 1 |
| 텍스처 | 마모 텍스처 | 320×320 이하 1장, 알파 = 광택 |

- 두 모델은 `src/render/vehicles/<id>/design.js` 하나에서 만든다. 비율, 바퀴 위치, 램프 위치가 항상 같다.
- 게임 코드는 HIGH 쪽 파일을 정적으로 import하지 않는다. `tests/vehicle-levels.test.js`가 확인한다.
- LOW 판정: 게임 카메라 8방향에서 HIGH와 비교한다. STARTER는 차량 부분 픽셀 차이가 휴대폰 4.1%, PC 4.4%이다. 기존 차량과 HIGH의 차이는 22~23%이다.

## 만들기

```bash
CHROMIUM=/opt/pw-browsers/chromium node scripts/vehicle-assets.mjs starter
```

뒤에 `high`, `low`, `atlas`, `images`를 붙이면 그 부분만 만든다.

## 이미지 규격 (UI 연동)

경로는 `public/vehicles/<id>/<이름>.webp`, 배경은 투명이다. 규격의 원본은 `src/render/vehicles/images.js`이다.

| 이름 | 크기 | 용도 | 카메라 방향 (차 → 카메라, 차 앞은 -z) |
|---|---|---|---|
| `card` | 480×300 | 목록, 버튼 | -0.66, 0.3, -0.7 |
| `front34` | 1600×1000 | 대표 이미지 | 위와 같음 |
| `rear34` | 1600×1000 | 뒤 3/4 | 0.66, 0.3, 0.7 |
| `side` | 1600×1000 | 측면 | -1, 0.06, 0 |
| `front` | 1600×1000 | 정면 | 0, 0.08, -1 |
| `rear` | 1600×1000 | 후면 | 0, 0.12, 1 |
| `front34-shadow` | 1600×1000 | 바닥 그림자만. `front34` 아래에 같은 크기로 겹친다 | `front34`와 같음 |

- 화각 34도. 차가 너비의 88% 또는 높이의 92%를 채우도록 맞춘다.
- 조명과 노출은 `src/dev/vehicle-studio.js`에 고정되어 있고 모든 차량이 같이 쓴다.
- 경로는 직접 쓰지 말고 함수로 얻는다.

```js
import { vehicleImage } from "./render/vehicles/images.js";
img.src = vehicleImage("starter", "front34");
```

- 기존 `public/vehicles/<id>.webp`는 그대로 있고, 화면 코드(`src/ui/menus.js`, `src/ui/shop.js`)도 바꾸지 않았다.

## 확인용 옵션 (기본값은 모두 꺼짐)

- `?starter=retro`: 게임에서 STARTER, SUPER, MINI, MONSTER, ARMORED가 LOW를 사용 (MINI의 미끼 차량 포함). `?starter=retro-high`: 비교용 HIGH.
- `?viewtest=A|B|C`: 모든 차량(플레이어, 경찰, 일반, 주차, 타깃, 보스, 잔해)의 크기와 카메라 시안 (`src/render/view-test.js`). A 기존, B 모든 차량 125%, C 모든 차량 115%와 화면 확대 110%. 그리기만 바뀐다. 충돌, 속도, 경찰 등장 계산은 원래 카메라와 크기를 쓴다.

## SUPER, MINI

| | SUPER | MINI |
|---|---|---|
| 디자인 | 전체 노란색, 보닛 위 엔진, 뒷날개, 낮은 차체 | 빨간 차체, 크림색 지붕과 휠, 둥근 전조등 2개, 문의 번호 20 |
| MID (STANDARD용, 바퀴와 유리 포함) | 9,314 삼각형 | 8,220 삼각형 |
| 게임 크기 | 모델 그대로 | 0.66배 (`scale`, 승인된 1.3 × 1.8 m) |

- 다시 만들기: `CHROMIUM=/opt/pw-browsers/chromium node scripts/vehicle-assets.mjs super` (또는 `mini`). MID는 뒤에 `mid`를 붙여 따로 만든다.
- `design.js`의 `low(fine)`이 LOW와 MID의 모양을 정한다. `fine`은 MID일 때 참이다.
- 차체를 가리는 부품(엔진)은 `bounds.kit` 상자에 넣는다. 차체 텍스처에서 빠지고 자기 그림을 따로 받는다. 그림 없이 단색으로 그리는 부품(날개)은 `bounds.apart`에 넣는다.
- 앞뒤 바퀴 크기가 다르면 `sizes`로 정한다.
- MID는 검수 화면에서만 쓴다. 게임 코드는 LOW만 불러온다.

## MONSTER (디자인 승인: 2026-12-31)

- 다시 만들기: `CHROMIUM=... node scripts/vehicle-assets.mjs monster`, MID는 `... monster mid`. LOW 1,480 삼각형.
- 보라색 차체와 주황 포인트, 블록 무늬의 큰 바퀴, 드러난 스프링과 차축, 윈치가 달린 튜브 범퍼, 롤바와 뒤쪽 예비 타이어. 지붕 위에 노란 스마일 라이트 5개(얼굴은 앞면만, 자체 디자인)와 작은 주황 등 5개.
- 펜더는 차체에 붙은 얇은 테두리만 둔다. 타이어 윗면이 그대로 보인다 (사용자 요청).
- 크기와 바퀴 위치는 기존 MONSTER에 맞췄다 (폭 약 2.7 m).
- 큰 바퀴는 `bounds.wheel`로 텍스처의 바퀴 그림 크기를 정하고, MID 바퀴는 `low(fine)`의 `wheel.mesh`로 따로 만든다.

## ARMORED, 보스 (디자인 승인: 2026-12-31)

| | ARMORED | 보스 |
|---|---|---|
| 디자인 | 무광 블랙에 옐로우 줄무늬와 번호 07, 박스형 밴, 긴 창문마다 검은 창살, 지붕의 스페어타이어와 원형 램프 | 무광 올블랙, 모서리를 깎은 큐브, 궤도를 덮는 옆 장갑, 정면의 굵은 발사관 하나, 장수풍뎅이 문양과 번호 09 |
| LOW (궤도 포함) | 1,476 안팎, 메시 2 | 1,500 이하, 메시 6 |
| MID (STANDARD용) | 약 4,800 | 약 6,600 |
| 움직이는 부품 | 궤도 | 궤도, `launcher`(큐브 몸체), `tube`(발사관), `beaconR`, `beaconL` |

- 다시 만들기: `CHROMIUM=... node scripts/vehicle-assets.mjs armored` (또는 `boss`), MID는 뒤에 `mid`. 설계에 `tracked: true`가 있으면 바퀴 대신 궤도로 만든다.
- 번호, 줄무늬, 문양은 자체 디자인이다. 실제 브랜드, 후원사, 경찰, 군의 표식을 쓰지 않는다.
- HIGH, LOW, MID 모두 부품 이름과 회전 중심이 같다. `rig.js`의 `poseRig(car, { aim, pitch, beacon, left, right })`로 자세를 정한다 (각도는 라디안, `left`, `right`는 궤도가 굴러간 거리 m).
- LOW와 MID의 궤도는 메시 하나다. `poseRig`를 부르지 않으면 게임이 돌리는 `userData.wheels`(빈 그룹)를 따라 저절로 돈다. 그래서 ARMORED는 게임 코드를 바꾸지 않아도 된다.
- 보스는 차대와 큐브의 그림을 따로 받는다 (`bounds.beside`). 큐브가 돌면 차대 윗면이 드러나기 때문이다.
- 게임의 보스는 아직 기존 모델이다 (`src/render/destroyer.js`). 언제 돌고 쏘는지, 언제 새 모델로 바꾸는지는 게임 쪽(Claude A)이 정한다. 성능과 충돌 크기는 바꾸지 않았다.

## 경찰, 일반, 공사, 미션 차량 (`src/render/fleet`, 시안: 검수 전)

플레이어가 고를 수 없는 차량이다. 게임 안에서만 보이므로 LOW만 만든다 (HIGH, MID, 이미지 없음. 사용자 결정).

| 구분 | 모델 |
|---|---|
| 경찰 | `patrol` 기본, `pursuit` 고속 추격, `riot` 중장갑, 헬기 도색(`site.js`) |
| 일반 | `sedan`, `compact`, `taxi`, `van`, `bus`, `cargo` |
| PORT | `harbour`, `fish`, `flatbed`, `barrels`, `utility` |
| 주차, 공사 | `longvan`, `pickup`, `icevan`, `dump`, 승용차, 굴착기와 지게차(`site.js`) |
| 미션 | `semi`와 `trailer`(타깃), `carrier`(코인 수송차) |
| 잔해 | `wreck.js`: 각 차량의 LOW를 눌러 만든 불탄 껍데기 |

- 다시 만들기: `CHROMIUM=... node scripts/vehicle-assets.mjs <id>`. 결과는 `<id>/low.js`와 256 px 텍스처. 1대에 1,500 삼각형 이하 (바퀴 6개인 `semi`, `dump`는 1,750 이하).
- 공통 틀: `coach.js`(차체), `saloon.js`(승용차형), `boxy.js`(밴), `hauler.js`(트럭), `police.js`(경찰 도색과 경광등), `marks.js`(글자와 문양). 새 차는 이 틀에 치수, 색, 짐만 적는다.
- 청록색 `0x2f8f86`으로 칠한 부분은 차마다 다른 색으로 바뀐다 (`fleet.js`의 `PAINTS`). 노란색과 주황색은 플레이어, 택시와 헷갈려서 뺐다.
- 드로콜: 도로 위 일반 차량은 종류마다 1번, 주차와 공사 차량은 텍스처 한 장으로 합쳐 모두 1번, 잔해는 종류마다 1번.
- 켜기: `CityRenderer.setFleet(await Fleet.load(gfx.vehicleMats))`, 끄기: `setFleet(null)`. 게임은 아직 부르지 않는다. 크기, 충돌, 이동 규칙은 읽지도 바꾸지도 않는다.
- 확인: 그래픽 테스트 구역의 "차량 모아 보기" (`street.html?show=police|traffic|port|lot|mission|wreck`).
