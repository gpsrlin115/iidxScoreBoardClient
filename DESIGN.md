---
version: alpha
name: IIDX-ScoreBoard-night-sky
description: "IIDX 성적 기록 사이트의 '밤하늘' 테마. 거의 검은 남색 배경(#050813) 위에 별하늘 캔버스를 깔고, 글자는 옅은 라벤더 흰색(#eceaf4), 강조는 핑크(#e79bbb) 하나만 쓴다. 숫자는 Space Grotesk, 영문 라벨은 Space Mono 대문자, 한글 본문은 Gothic A1 300. 그림자 없이 테두리와 반투명 표면으로만 깊이를 만들고, 색이 많이 필요한 곳(클리어 종류, DJ 레벨)은 정해진 팔레트 파일에서만 가져온다."

colors:
  night: "#050813"          # 페이지 배경
  panel: "#0a0e1d"          # 불투명 패널이 필요할 때
  ink: "#eceaf4"            # 본문 글자
  accent: "#e79bbb"         # 유일한 강조색
  text2: "#c3c8da"
  text3: "#b6bccf"
  label: "#98a0ba"          # mono 라벨의 최소 명도
  muted: "#8f96b0"          # 비활성 글자
  faint: "#7f86a0"          # 작은 글자에 쓸 수 있는 가장 약한 색
  faint2: "#5b6280"         # 비활성 버튼 글자 전용 (대비 3.3:1)
  dim: "#454c66"            # 장식 전용 (대비 2.4:1)
  danger: "#c96060"
  info: "#4c9aff"           # 성공·완료 표시에도 쓴다
  line: "rgba(236,234,244,0.08)"
  line-weak: "rgba(236,234,244,0.05)"
  line-strong: "rgba(236,234,244,0.14)"
  surface: "rgba(236,234,244,0.022)"
  surface-weak: "rgba(236,234,244,0.018)"
  selection: "rgba(231,155,187,0.28)"

typography:
  body:
    fontFamily: Gothic A1
    fontSize: 14px
    fontWeight: 300
    lineHeight: 1.55
  page-title:
    fontFamily: Gothic A1
    fontSize: 21px
    fontWeight: 400
  login-title:
    fontFamily: Gothic A1
    fontSize: 38px
    fontWeight: 400
  card-title:
    fontFamily: Gothic A1
    fontSize: 14.5px
    fontWeight: 300
  nav:
    fontFamily: Gothic A1
    fontSize: 13px
  number-hero:
    fontFamily: Space Grotesk
    fontSize: 124px
    fontWeight: 500
    lineHeight: 0.82
    letterSpacing: -0.045em
  number-lg:
    fontFamily: Space Grotesk
    fontSize: 30px
    fontWeight: 500
    letterSpacing: -0.025em
  number-md:
    fontFamily: Space Grotesk
    fontSize: 27px
    fontWeight: 500
  label-mono:
    fontFamily: Space Mono
    fontSize: 8.5px–11px
    textTransform: uppercase
    letterSpacing: 0.1em–0.24em
  tag:
    fontFamily: Space Mono
    fontSize: 10px
    textTransform: uppercase
    letterSpacing: 0.1em
  button-mono-ko:
    fontFamily: Space Mono, Gothic A1
    fontSize: 12px
    fontWeight: 500
    textTransform: uppercase
    letterSpacing: 0.12em

rounded:
  badge: 3px
  card: 4px
  bar: 9999px

layout:
  sidebar-width: 186px
  topbar-height: 64px
  card-grid-min: 316px
  card-grid-gap: 12px
  import-column-max: 604px
---

# IIDX ScoreBoard DESIGN.md

이 문서는 사람과 AI 에이전트가 새 화면이나 컴포넌트를 만들 때 따르는 디자인 규칙이다.
값의 원본은 코드다. 이 문서와 코드가 다르면 코드를 따르고 이 문서를 고친다.

| 원본 | 담긴 것 |
| --- | --- |
| `src/index.css`의 `@theme` 블록 | 색·글꼴 토큰. Tailwind 클래스(`bg-night`, `text-ink` 등)로 쓴다 |
| `src/utils/clearTypes.js` | 클리어 종류별 색(`CLEAR_PALETTE`), 순서, 분포 그룹(`DIST_GROUPS`), 글로우 |
| `src/utils/djLevels.js` | DJ 레벨 색(`DJ_LEVEL_COLORS`) |
| `src/components/common/` | `Tag`, `MonoButton`, `ClearBadge`, `StackedBar` 같은 공용 부품 |

## Overview

어두운 밤하늘에 성적이 별처럼 떠 있는 느낌을 목표로 한다. 화면 뒤에는
`Starfield` 캔버스(`src/components/background/`)가 고정돼 있고, 클리어한 곡의 비율만큼
밝은 별이 늘어난다. 콘텐츠는 그 위에 반투명 남색(`rgba(5,8,19,.65)`)을 한 겹 덮어 읽기 쉽게 한다.

색은 아껴 쓴다. 화면 대부분은 남색 배경과 흰 글자의 명도 차이로만 나뉘고,
핑크 강조색은 "지금 선택된 것"과 "누를 수 있는 주요 동작"에만 붙는다.
화려한 색은 클리어 종류와 DJ 레벨처럼 게임 데이터가 원래 색을 가진 곳에서만 나온다.

## Colors

### 배경과 표면
- 페이지 배경은 `night`(#050813). 불투명한 판이 필요하면 `panel`(#0a0e1d).
- 카드·블록은 불투명한 색 대신 `surface`(흰색 2.2%)를 깔고 `line` 테두리를 두른다.
  더 옅은 바탕이 필요하면 `surface-weak`.
- 테두리 세 단계: `line`(기본), `line-weak`(리스트 행 사이 구분), `line-strong`(입력 밑줄, 점선 드롭존).

### 글자
배경 `#050813`에 대한 명암 대비. 작은 글자(18px 미만)는 4.5:1 이상이어야 한다.

| 토큰 | 값 | 대비 | 용도 |
| --- | --- | --- | --- |
| `ink` | #eceaf4 | 16.8 | 본문, 활성 항목 |
| `text2` | #c3c8da | 12.0 | 2차 본문 |
| `text3` | #b6bccf | 10.5 | 설명문 |
| `label` | #98a0ba | 7.7 | mono 라벨 |
| `muted` | #8f96b0 | 6.8 | 비활성 네비·칩, 아티스트명 |
| `faint` | #7f86a0 | 5.5 | 날짜, 메타 정보 |
| `faint2` | #5b6280 | 3.3 | 비활성 버튼 글자만. 읽어야 하는 작은 글자에는 쓰지 않는다 |
| `dim` | #454c66 | 2.4 | 장식, 구분 기호만 |

### 강조와 상태
- `accent`(#e79bbb): 선택된 칩 배경, 활성 네비의 왼쪽 선, 주요 버튼 테두리, 링크, 포커스 링.
  선택 배경으로 깔 때는 `rgba(231,155,187,.07~.09)`처럼 옅게 쓴다.
- `danger`(#c96060): 오류. 테두리는 `rgba(201,96,96,.42)`, 바탕은 `rgba(201,96,96,.05)` 정도로 낮춘다.
- `info`(#4c9aff): 성공·완료. 테두리 `rgba(76,154,255,.38)`.

### 클리어 종류 색
`CLEAR_PALETTE`(`src/utils/clearTypes.js`)만 쓴다. 각 종류마다 `bg`(배지 바탕), `solid`(막대·범례),
`fg`(글자), `bd`(테두리)가 정해져 있다. 배지는 `ClearBadge`, 막대는 `StackedBar`를 쓰면 자동으로 맞는다.

| 종류 | 배지 바탕 | 비고 |
| --- | --- | --- |
| FULLCOMBO_CLEAR | 금색 그라데이션 `linear-gradient(100deg,#efd97f,#fffaf0 45%,#eccf72)` | 그라데이션이라 `backgroundColor`가 아니라 `background`로 넣는다 |
| EX_HARD_CLEAR | #f0bf4d | |
| HARD_CLEAR | #f1f2f7 | |
| CLEAR | #3f7bd8 | |
| EASY_CLEAR | #2f9d5f | |
| ASSIST_CLEAR | #8558cf | |
| FAILED | rgba(126,133,150,.3) | |
| NO_PLAY | rgba(255,255,255,.03) | 막대에서는 `opacity:.35` |

대시보드 클리어 분포만 묶음 색(`DIST_GROUPS`)을 쓴다. FC는 핑크→금색 그라데이션, EX HARD #ffc107,
HARD #ffffff, CLEAR #4c9aff, 나머지는 #7c8aa5 하나로 묶는다.

서열표의 FC 곡 칩은 핑크 글로우(`FC_CHIP_GLOW`, `0 0 12px rgba(248,113,160,.3)`)를 받는다.
칩이 이미 금색이라 금색 글로우는 묻히기 때문이다.

### DJ 레벨 색
`djColor()`(`src/utils/djLevels.js`)로 가져온다.
AAA #ffc107 · AA #dfe1ec · A #b98b62 · B #8f96b0 · C #7f86a0 · D #6b7290 · E #5b6280 · F #c96060

## Typography

### 글꼴
`index.html`에서 Google Fonts로 불러온다.

| 글꼴 | 굵기 | Tailwind | 쓰는 곳 |
| --- | --- | --- | --- |
| Gothic A1 | 300, 400, 500, 700 | `font-sans` (기본) | 본문, 제목, 한글 전부 |
| Space Grotesk | 400–700 | `font-num` + `tnum` | 모든 숫자 |
| Space Mono | 400, 700 | `font-mono` | 영문 라벨, 칩, 메타 정보 |
| Space Mono + Gothic A1 | | `font-mono-ko` | 한글이 섞일 수 있는 mono 자리 |

### 규칙
1. **숫자는 `font-num tnum`.** `tnum`은 숫자 폭을 고정하는 유틸리티(`font-feature-settings:'tnum' 1`)라
   점수가 바뀌어도 자리가 흔들리지 않는다. 큰 숫자일수록 자간을 좁힌다(−.01em ~ −.045em).
2. **영문 라벨은 Space Mono 대문자.** 8.5–11px, 자간 .1–.24em. `level`, `style`, `play count` 같은 것들.
3. **한글에는 `font-mono`를 쓰지 않는다.** Space Mono에는 한글 글리프가 없어서 브라우저 기본 글꼴로 떨어진다.
   한글이 들어갈 수 있으면 `font-mono-ko`를 쓴다. 자간도 .12em 이하로 줄인다.
   넓은 자간은 한글을 낱자로 흩어 놓는다.
4. **본문은 300.** 어두운 배경에서 굵은 글자는 번져 보인다. 강조는 굵기보다 색(`ink`)이나 크기로 한다.
5. **일본어**는 `html:lang(ja)`일 때 `word-break: auto-phrase`가 걸려 있다. 줄바꿈을 따로 손대지 않는다.

### 크기 단계
| 단계 | 값 |
| --- | --- |
| 거대 퍼센트 (대시보드) | Space Grotesk 500 / 124px / line-height .82 / −.045em, `%`는 42px 400 accent |
| 로그인 제목 | 38px / 400 |
| EX 점수 | Space Grotesk 500 / 30px / −.025em |
| 스탯 값 | Space Grotesk 500 / 27px |
| 화면 제목 h1 | 21px / 400 |
| 카드 곡명 | 14.5px |
| 본문 | 14px / 300 / 1.55 |
| 네비 | 13px |
| 아티스트, 보조 | 11.5px |
| 칩 | Space Mono 10px |
| 배지, 메타 | Space Mono 9–9.5px |
| 가장 작은 라벨 | Space Mono 8.5px |

## Layout

### 앱 틀 (`ProtectedLayout`)
- `grid-template-columns: 186px minmax(0,1fr)`. 왼쪽이 사이드바, 오른쪽이 상단바 + 본문.
- **사이드바**(`Sidebar.jsx`): `sticky top-0 h-screen`, 오른쪽 테두리 `line`, 패딩 `22px 18px`.
  로고 → 네비 → `style` SP/DP 토글 → 아래쪽에 사용자 정보와 profile·logout·언어 선택.
- **상단바**(`TopBar.jsx`): `sticky top-0`, 높이 **64px(`h-16`) 고정**, 바탕 `rgba(5,8,19,.9)` + `backdrop-blur-[14px]`.
  왼쪽에 현재 화면 라벨, 오른쪽에 `level` ☆10/11/12 토글. 레벨이 의미 없는 화면(가져오기, 프로필, 관리자)에서는 토글을 숨긴다.
  서열표 왼쪽 열이 `sticky top-16`으로 이 높이에 맞춰 붙어 있으니, 높이를 바꾸면 그쪽도 같이 고친다.

### 간격
- 상단바 좌우 30px, 본문 `26–38px 30px 70–84px`.
- 카드 내부 `15px 16px 16px`, 카드 그리드 간격 12px, 칩 사이 4–5px.
- 스코어 카드 그리드: `repeat(auto-fill, minmax(316px,1fr))`. 좁아지면 저절로 1열이 된다.
- 가져오기처럼 한 줄로 읽는 화면은 `max-width:604px` 가운데 정렬.

### 화면 이동
경로가 바뀌면 `ProtectedLayout`이 맨 위로 스크롤한다. 페이지에서 따로 `scrollTo`를 부르지 않는다.

## Elevation & Depth

**상자 그림자는 쓰지 않는다.** 깊이는 테두리와 표면 투명도로만 만든다.
빛나는 효과가 필요하면 그림자 대신 글로우를 쓴다.

- 강조 진행 막대: `0 0 10px rgba(231,155,187,.7)`
- 달성률 막대: `clearGlow(type)` → `0 0 9px <solid>66`. FAILED·NO_PLAY는 글로우 없음
- FC 칩: `FC_CHIP_GLOW`

상단바만 `backdrop-blur`로 뒤를 흐린다. 다른 곳에 유리 효과를 늘리지 않는다.

## Shapes

| 값 | 쓰는 곳 |
| --- | --- |
| 3px (`rounded-[3px]`) | 클리어 배지, 작은 칩 |
| 4px (`rounded-[4px]`) | 카드, 드롭존, 알림 블록 |
| 9999px (`rounded-full`) | 분포 막대, 원형 점 |
| 0 | `Tag`, `MonoButton` (각진 모서리) |

`rounded-lg`(8px) 이상은 새 화면에 쓰지 않는다.

## Components

### Tag (`components/common/Tag.jsx`)
작은 선택 칩 하나로 level 토글, SP/DP, 차트·클리어·정렬 필터, 보기 전환을 모두 처리한다.
- Space Mono 10px 대문자, 자간 .1em, 패딩 `3px 8px`
- 비활성: 글자 `muted`, 바탕 `rgba(236,234,244,.05)`, 테두리 `rgba(236,234,244,.09)`, hover 시 글자 `ink`
- 활성: 글자 `night`, 바탕·테두리 `accent`
- `aria-pressed`로 선택 상태를 알린다

새 필터나 토글을 만들 때 칩을 따로 그리지 말고 `Tag`를 쓴다.

### MonoButton (`components/common/MonoButton.jsx`)
주요 동작 버튼. 로그인, 업로드, 결과 화면 이동에 쓴다.
- `font-mono-ko` 12px 대문자, 패딩 `15px 18px`, 테두리 1px, 각진 모서리
- `accent`: 핑크 테두리 + `ink` 글자, hover 시 핑크 바탕 + `night` 글자로 뒤집힌다(.25s)
- `ghost`: 옅은 테두리 + `muted` 글자
- 비활성: 옅은 테두리 + `faint2` 글자 + `cursor-not-allowed`
- `trailing`에 `→` 같은 기호를 넘기면 양끝 정렬이 된다

### ClearBadge, StackedBar
클리어 배지와 클리어 비율 막대는 각각 이 두 부품이 유일한 구현이다. 색은 `clearTypes.js`에서 받는다.
막대 높이는 쓰는 곳마다 다르다: 대시보드 분포 26px, 대시보드 단별 11px, 서열표 단별 5px.

### 카드 (`ScoreCard.jsx` 기준)
`rounded-[4px] border border-line bg-surface`, hover 시 테두리 `rgba(231,155,187,.4)`.
위에서부터 곡명·아티스트(말줄임) + 클리어 배지 → 메타 태그(SP, ☆12, ANOTHER, TIER) → EX 점수와 DJ 레벨
→ 달성률 막대(높이 4px, AAA·AA·A 기준선 표시) → mono 9px 메타(miss, plays, 날짜).

### 입력
로그인처럼 새로 그린 화면은 **밑줄만 있는 입력**을 쓴다.
`border-bottom: 1px solid rgba(236,234,244,.16)`, 바탕 투명, 15px, `padding:0 0 9px`.
라벨은 mono 9.5px 대문자 `label` 색.

### 알림과 오류
토스트(`react-hot-toast`)보다 화면 안 인라인 알림을 먼저 쓴다.
오류 블록: 패딩 `13px 15px`, 테두리 `rgba(201,96,96,.35)`, 바탕 `rgba(201,96,96,.06)`, 4px 모서리,
mono 8.5px `danger` 태그 + 13px 메시지. 왼쪽 색 막대 스타일은 쓰지 않는다.

### 네비 활성 표시
`border-l-2 border-accent`, 바탕 `rgba(231,155,187,.07)`, 글자 `ink`.
`-ml-[9px]`가 패딩을 상쇄해서 선은 사이드바 가장자리에, 글자는 비활성 때와 같은 자리에 오게 한다.

### 포커스
키보드 포커스는 모든 누를 수 있는 요소에 `focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`.

### 아이콘
아이콘 라이브러리보다 텍스트 기호(`↑ ✓ ! ✕ + − → ☆`)를 먼저 쓴다. 필요하면 `react-icons/fi`를 쓰되 글자 크기와 색에 맞춘다.

## Motion

- 칩·링크 색 변화 `.2s`, 버튼 반전 `.25s`, 서열표 칩 hover `translateY(-1px)` `.16s ease`.
- 별하늘 캔버스는 `prefers-reduced-motion: reduce`이면 움직이지 않고 한 장면만 그린다(`starfieldEngine.js`).
  새 애니메이션을 넣을 때도 같은 조건을 확인한다.
- 이스터에그 애니메이션(`--animate-ddr-*`)은 이스터에그 전용이다.

## Do's and Don'ts

### Do
- 색은 `@theme` 토큰 클래스(`text-muted`, `border-line`, `bg-surface`…)로 쓴다.
- 클리어 색은 `CLEAR_PALETTE`, DJ 레벨 색은 `djColor()`에서 가져온다.
- 숫자는 `font-num tnum`, 영문 라벨은 `font-mono` 대문자, 한글이 섞이면 `font-mono-ko`.
- 칩은 `Tag`, 주요 버튼은 `MonoButton`, 클리어 배지는 `ClearBadge`, 비율 막대는 `StackedBar`.
- 화면에 나오는 글자는 `locales/{ko,ja,en}`에 넣고 `t()`로 꺼낸다. 세 언어 모두 길이가 달라도 깨지지 않는지 본다.
- 작은 글자는 `faint` 이상의 밝기를 쓴다.

### Don't
- 새 화면에 옛 색상 이름(`primary-*`, `accent-400/500/700`, `bg-dark`, `bg-darker`, `text-light`)을 쓰지 않는다.
  아직 옮기지 못한 관리자·계정 화면과 `Button.jsx`를 위해 남겨 둔 것이다.
- Tailwind 기본 회색(`gray-*`, `slate-*`, `zinc-*`, `neutral-*`)을 쓰지 않는다. 밤하늘 남색과 톤이 맞지 않는다.
- 클리어·DJ 레벨에 새 색을 만들지 않는다.
- 상자 그림자(`shadow-*`)와 8px 이상의 둥근 모서리를 쓰지 않는다.
- 핑크를 장식으로 뿌리지 않는다. 선택 상태와 주요 동작에만 쓴다.
- `faint2`, `dim`을 읽어야 하는 글자에 쓰지 않는다.
- 상단바 높이 64px를 서열표 `sticky top-16`과 따로 바꾸지 않는다.

## Responsive Behavior

- 기준 폭은 Tailwind 기본(`md` = 768px). 실제 코드는 `max-md:`로 좁은 화면을 따로 처리한다.
- `md` 미만에서 사이드바는 위쪽 가로 막대가 되고, 네비는 둘째 줄을 통째로 차지하며 줄바꿈하지 않는다
  (넘치면 가로 스크롤). 한글 글꼴이 늦게 로드되면서 헤더 높이가 바뀌던 레이아웃 흔들림을 막으려고 이렇게 했다.
- 사이드바 하단 링크처럼 글자가 작은 버튼은 높이를 24px 이상(`min-h-6`)으로 잡는다.
  모바일에서는 44px를 목표로 한다.
- `md` 미만에서 대시보드 124px 퍼센트는 68px로 줄고, 오른쪽 300px "최근 갱신" 열은 본문 아래로 내려간다.

## Known Gaps

`origin/dev` 기준으로 아직 이 규칙과 맞지 않는 곳. 새 작업에서 늘리지 말고, 손대는 김에 줄인다.

- 옛 색상 이름: 7개 파일에서 22곳 (`Button.jsx`, `AdminTierTable.jsx`, `FindAccount.jsx`, `ResetPasswordConfirm.jsx`, `ProtectedRoute.jsx`, `admin/` 일부).
- Tailwind 기본 회색: 43곳.
- 색 코드를 직접 적은 곳: 16진수 47곳, `rgba()` 56곳. 상당수는 토큰에 없는 투명도 변형이라 토큰을 늘릴지 정해야 한다.
- `rounded-lg` 이상·`shadow-*`: 대화상자(`SongScoreDialog`), 피드백 폼, 관리자 화면 등 15개 파일.
  대화상자 같은 떠 있는 요소의 규칙은 아직 정하지 않았다.
- 공용 `Button`·`Input`은 옛 디자인(둥근 8px, 꽉 찬 파란 버튼)이다. 새 화면은 `MonoButton`과 밑줄 입력을 쓴다.
- 클리어 색은 2026-08 디자인 인계 문서와 다르다(FC가 핑크에서 금색 그라데이션으로 바뀜). 이 문서는 현재 코드를 따른다.
- 모바일 터치 크기는 칩(`Tag`) 기준으로 아직 작다.
