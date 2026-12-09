HGSS 필드에서 데리고 걷는 포켓몬 그림(정면, 아래를 보는 정지 자세) #001~#493.
출처: https://veekun.com/dex/downloads 의 overworld.tar.gz (pokemon/overworld/down/<번호>.png).
처음에는 오른쪽 보는 자세(right/)를 썼다가 정면이 보기 좋다는 의견으로 바꿨다(2026-11-24). 옆모습은 git 기록(494d713)에 있다.
그림은 닌텐도·게임프릭 것이다. 비공개 저장소에서만 쓴다(CLAUDE.md "IP").
5세대(#494~)는 원작에 이 그림이 없어 넣지 않는다. 대표·친구 창은 없으면 기존 그림을 쓴다.

[2026-12-09 추가] 걷기 시트 walk/<번호>.png, walk-shiny/<번호>.png (#001~#493, 각 493장, 합쳐 약 4.2MB).
출처: 위와 같은 https://veekun.com/static/pokedex/downloads/overworld.tar.gz (2,808,878바이트, 2026-12-09 사용자 허락으로 내려받음).
묶음의 pokemon/overworld/{down,up,left,right}/<번호>.png(서 있음)·frame2/<번호>.png(걸음)과 shiny/ 아래 같은 구조를 종마다 한 장으로 합쳤다
(packages/field/scripts/build-follow-sheets.mjs). 시트는 4칸(아래·위·왼쪽·오른쪽) x 2줄(서 있음·걸음), 칸은 32x32,
큰 포켓몬(#208·249·250·321·382~384·483·484·486)은 64x64 칸(시트 256x128). 위 정면 그림 <번호>.png 는 그대로 둔다(대표·친구 창).
묶음의 여성형(female)·487/493 폼 그림은 쓰지 않는다. 비공개 저장소 전용(CLAUDE.md "IP").
