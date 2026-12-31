# V2.0 디자인 고도화 (`claude/v20-art-polish`)

기준: R10 최종 `059af71`. 게임 규칙·보상·난이도·경찰 AI·인게임 HUD는 바꾸지 않았다.

## 구성

| 영역 | 파일 |
|---|---|
| 디자인 시스템(색·서체·버튼·화면) | `src/ui/art-v20.css` (모두 `.v2` 아래, `style.css` 다음에 로드) |
| 아이콘 | `src/ui/icons.js` (`data-ic` / `icon(name)`) |
| 서체·로고 | `src/ui/fonts/`, 서체는 `scripts/fonts.py`, 로고 CRASH & DASH는 `scripts/logo.py`로 생성, 서체는 모두 OFL |
| 시작화면 배경(임시) | `public/menu/title-portrait.webp`, `title-wide.webp` — 전달받은 레퍼런스 이미지. 최종 이미지로 교체: `python3 scripts/title-bg.py <세로 그림> [<가로 그림>]` |
| 차량 모델 | `src/render/cars-v20.js` (플레이어 5종, 순찰차) |
| 메뉴 그림 | `public/menu/*.webp`, `public/vehicles/*.webp` — `scripts/art.cjs`로 실제 모델을 미리 렌더 |
| 화면 구조·동작 | `index.html`(메뉴 부분), `src/ui/menus.js`, `src/ui/shop.js`, `src/ui/trophy.js` |
| HUD 시안(미적용) | `docs/v2.0-art/hud-mock.html` (`#land`: 가로) |

메뉴에는 두 번째 WebGL 렌더러가 없다. 그림은 모두 미리 렌더한 WebP라 R10의 메모리·성능 구조가 그대로다.

## 화면 흐름의 변경

- 메인: PLAY(맵) 한 줄, CAR / SHOP / LICENSE(훈련) 한 줄, 좌상단 코인, 우상단 설정(소리).
- CAR를 메인·미션 화면에서 열면 버튼은 SELECT(저장 후 복귀), 결과·다음 미션에서 열면 START.
- 맵 카드와 미션 카드는 탭하면 선택만 된다. SELECT MAP / START가 진행한다. (R10은 미션 카드가 곧장 차량 화면을 열었다.)
- 차량 구매 확인 창에 차량·가격·구매 후 잔액이 나온다. 가격과 저장 데이터는 그대로다.

## R11과 통합할 때

- `src/main.js`: `art-v20.css` import, `onSelectVehicle`/`selectVehicle()`, `buyVehicle()`의 확인 창 인자.
- `src/ui/interface.js`: 결과 화면 전용 `resultArt()`와 eyebrow의 `long` 클래스. HUD 코드는 그대로다.
- `src/render/cartoon.js`: `policeCar()`와 `PLAYER_MODELS`가 새 모델을 쓴다. 이전 모델은 `policeCarClassic`, `PLAYER_MODELS_CLASSIC`.
- R11이 모드를 추가하면 `menus.js`의 `MODE_ART`(아이콘·설명)에 한 줄 더한다. 없으면 기본 아이콘과 `meta`가 나온다.
- 한글 문구가 늘면 `scripts/fonts.py`를 다시 실행한다. 빠진 글자는 Noto Sans KR로 표시된다.
- `style.css`의 이전 메뉴 규칙은 충돌을 피하려고 남겨 두었다. 통합 뒤 지울 수 있다.
- HUD 시안은 통합 단계에서 `#topbar`, `#dock`, `#touch`에 적용한다.

## 버튼·아이콘 (2차 스타일)

- 견본: `docs/v2.0-art/ui-kit.html` (개발 서버에서 열기). 게임과 같은 CSS를 쓴다.
- 버튼은 한 가지 판(`art-v20.css`의 `--p1`~`--p4`, `--lip`)에 색만 바꾼다: 노랑 = 실행, 초록 = 구매, 파랑 = 이동, 빨강 = 나가기·닫기, 청회색 = 취소, 보라 = 광고, 회색 = 비활성.
- 버튼 글자는 `--btn`(Chase Button + Chase KR Display), 외곽선은 `--o`, 작은 한글은 `--o2`.
- 아이콘은 `icons.js`의 `PATHS`(글자색 단색)와 `ART`(컬러). 둘 다 어두운 외곽선이 자동으로 붙는다.
