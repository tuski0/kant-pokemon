#!/bin/bash
# 연두 ④ 몰타르산 입구 방(jh-4-cave) 지도 만들기. 프로젝트 루트에서: bash docs/mockups/jh-bg/build_jh-4-cave.sh
set -e
cd "$(dirname "$0")/../../.."
SRC=data/assets/maps/hgss/Mt_Mortar_Entrance_HGSS.png
CLEAN=data/assets/maps/hgss/jh-4-cave-clean.png
OX=15; OY=4; COLS=88; ROWS=51
cd packages/field
npx tsx scripts/bg-tool.ts imgpatch ../../$SRC $OX $OY ../../docs/mockups/jh-bg/jh-4-cave-img.txt ../../$CLEAN
npx tsx scripts/bg-tool.ts classify ../../$SRC $OX $OY $COLS $ROWS /tmp/jh-4-cave-auto.txt 5 cave2
npx tsx scripts/bg-tool.ts patch /tmp/jh-4-cave-auto.txt ../../docs/mockups/jh-bg/jh-4-cave-ov.txt ../../docs/mockups/jh-bg/jh-4-cave-class.txt
cd ../..
python3 docs/mockups/jh-bg/gen_bgmap.py docs/mockups/jh-bg/jh-4-cave.json
