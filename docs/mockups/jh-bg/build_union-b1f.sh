#!/bin/bash
# 연두 유니온동굴 지하 1층 지도 둘(위 큰 덩어리 jh-union-b1f, 아래 띠 jh-union-b1f-s) 만들기. 한 장의 원작 그림을 나눠 쓴다. 프로젝트 루트에서: bash docs/mockups/jh-bg/build_union-b1f.sh
set -e
cd "$(dirname "$0")/../../.."
SRC=data/assets/maps/hgss/union/Union_Cave_B1F_HGSS.png
CLEAN=data/assets/maps/hgss/jh-union-b1f-clean.png
cd packages/field
npx tsx scripts/bg-tool.ts imgpatch ../../$SRC 0 0 ../../docs/mockups/jh-bg/union-b1f-img.txt ../../$CLEAN
# 위 큰 덩어리 36x40칸(시작 0,0px)
npx tsx scripts/bg-tool.ts classify ../../$CLEAN 0 0 36 40 /tmp/union-b1f-auto.txt 5 union
npx tsx scripts/bg-tool.ts patch /tmp/union-b1f-auto.txt ../../docs/mockups/jh-bg/union-b1f-ov.txt ../../docs/mockups/jh-bg/union-b1f-class.txt
# 아래 띠 36x10칸(시작 0,672px)
npx tsx scripts/bg-tool.ts classify ../../$CLEAN 0 672 36 10 /tmp/union-b1f-s-auto.txt 5 union
npx tsx scripts/bg-tool.ts patch /tmp/union-b1f-s-auto.txt ../../docs/mockups/jh-bg/union-b1f-s-ov.txt ../../docs/mockups/jh-bg/union-b1f-s-class.txt
cd ../..
python3 docs/mockups/jh-bg/gen_bgmap.py docs/mockups/jh-bg/jh-union-b1f.json
python3 docs/mockups/jh-bg/gen_bgmap.py docs/mockups/jh-bg/jh-union-b1f-s.json
