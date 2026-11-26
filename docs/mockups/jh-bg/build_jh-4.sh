#!/bin/bash
# 연두 ④ 42번도로(jh-4) 지도 만들기. 프로젝트 루트에서: bash docs/mockups/jh-bg/build_jh-4.sh
set -e
cd "$(dirname "$0")/../../.."
SRC=data/assets/maps/hgss/Johto_Route_42_HGSS.png
CLEAN=data/assets/maps/hgss/jh-4-clean.png
OX=5; OY=8; COLS=95; ROWS=24
cd packages/field
npx tsx scripts/bg-tool.ts imgpatch ../../$SRC $OX $OY ../../docs/mockups/jh-bg/jh-4-img.txt ../../$CLEAN
npx tsx scripts/bg-tool.ts classify ../../$SRC $OX $OY $COLS $ROWS /tmp/jh-4-auto.txt 5 route
npx tsx scripts/bg-tool.ts patch /tmp/jh-4-auto.txt ../../docs/mockups/jh-bg/jh-4-ov.txt ../../docs/mockups/jh-bg/jh-4-class.txt
cd ../..
python3 docs/mockups/jh-bg/gen_bgmap.py docs/mockups/jh-bg/jh-4.json
