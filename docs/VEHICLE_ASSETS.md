# 차량 에셋 제작 기준 (HIGH / LOW / 이미지)

상태: **승인 전 제안.** STARTER만 이 기준으로 만들었다. 승인 전에는 다른 차량에 적용하지 않으며, 기본 게임은 기존 차량을 그대로 쓴다.

## 두 단계

| | HIGH (전시용) | LOW (인게임용) |
|---|---|---|
| 쓰는 곳 | 차량 선택, 상점, 해금, 이미지 제작 | 주행 화면 |
| 코드 | `src/render/vehicles/high.js` | `src/render/vehicles/low.js` |
| 모델 | `src/render/vehicles/<id>/high.js` | `src/render/vehicles/<id>/low.js`, `low.webp` |
| 삼각형 | 제한 없음 (STARTER 약 41,000) | 바퀴 포함 1,500 이하 (STARTER 1,388) |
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

- `?starter=retro`: 게임에서 LOW 사용. `?starter=retro-high`: 비교용 HIGH.
- `?viewtest=A|B|C`: 모든 차량(플레이어, 경찰, 일반, 주차, 타깃, 보스, 잔해)의 크기와 카메라 시안 (`src/render/view-test.js`). A 기존, B 모든 차량 125%, C 모든 차량 115%와 화면 확대 110%. 그리기만 바뀐다. 충돌, 속도, 경찰 등장 계산은 원래 카메라와 크기를 쓴다.

## SUPER 시안 (검수 전)

- 코드: `src/render/vehicles/super/design.js`, 생성물 `super/high.js`. 다시 만들기: `CHROMIUM=/opt/pw-browsers/chromium node scripts/vehicle-assets.mjs super high`
- STARTER와 함께 쓰는 도구: `src/render/vehicles/planes.js`. 색은 `palette`, 낡은 정도는 `age`로 차마다 정한다.
- 전시용(HIGH)만 있다. MID, LOW는 디자인 승인 뒤에 만든다. 게임은 이 모델을 쓰지 않는다.

## MINI 시안 (검수 전)

- 코드: `src/render/vehicles/mini/design.js`, 생성물 `mini/high.js` (약 41,500 삼각형). 다시 만들기: `CHROMIUM=/opt/pw-browsers/chromium node scripts/vehicle-assets.mjs mini high`
- 빨간 차체, 크림색 지붕과 휠, 둥근 전조등 2개. 녹, 긁힘, 때가 없는 깨끗한 외관(`age: 0`, SUPER도 같음). 지붕 위에는 아무것도 없다. 짧은 보닛과 높은 창은 STARTER, SUPER와 같은 공통 규칙이다. 문의 번호 20은 자체 번호다.
- 2.8 m 길이로 만들고 게임에서는 0.66배로 쓴다(기존에 승인된 크기 1.3 × 1.8 m).
- 전시용(HIGH)만 있다. MID, LOW는 디자인 승인 뒤에 만든다.
