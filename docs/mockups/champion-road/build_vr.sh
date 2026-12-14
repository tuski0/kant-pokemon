#!/bin/bash
# 챔피언로드 1F·2F·3F(champion-road-1~3) 지도 만들기. 프로젝트 루트에서: bash docs/mockups/champion-road/build_vr.sh
# 순서: 원작 그림에서 구워진 바위·아이템볼 지우기(imgpatch) → 칸 분류(classify cave2) → 물 오인 지우기 → 덧쓰기(patch) → .map 생성(gen_bgmap.py)
set -e
cd "$(dirname "$0")/../../.."
D=docs/mockups/champion-road
A=data/assets/maps/hgss
build() { # 층 ox oy cols rows
  local F=$1 f; f=$(echo "$1" | tr 'A-Z' 'a-z')
  ( cd packages/field
    npx tsx scripts/bg-tool.ts imgpatch ../../$A/Victory_Road_${F}_HGSS.png $2 $3 ../../$D/vr-$f-img.txt ../../$A/champion-road-$f-clean.png >/dev/null
    npx tsx scripts/bg-tool.ts classify ../../$A/champion-road-$f-clean.png $2 $3 $4 $5 /tmp/vr-$f-auto.txt 5 cave2 >/dev/null
    sed -i.bak 's/~/./g' /tmp/vr-$f-auto.txt && rm /tmp/vr-$f-auto.txt.bak
    npx tsx scripts/bg-tool.ts patch /tmp/vr-$f-auto.txt ../../$D/vr-$f-ov.txt ../../$D/vr-$f-class.txt >/dev/null )
  python3 docs/mockups/jh-bg/gen_bgmap.py $D/champion-road-${F%F}.json
}
build 1F 6 1 42 49
build 2F 11 2 67 31
build 3F 7 3 65 35
