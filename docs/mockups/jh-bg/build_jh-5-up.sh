#!/bin/bash
# 연두 ⑤ 위 산허리(jh-5-up) 지도 만들기. 프로젝트 루트에서: bash docs/mockups/jh-bg/build_jh-5-up.sh
set -e
cd "$(dirname "$0")/../../.."
SRC=data/assets/maps/hgss/Mt._Silver_Upper_Mountainside_HGSS.png
CLEAN=data/assets/maps/hgss/jh-5-up-clean.png
OX=0; OY=1; COLS=56; ROWS=55
cd packages/field
npx tsx scripts/bg-tool.ts imgpatch ../../$SRC $OX $OY ../../docs/mockups/jh-bg/jh-5-up-img.txt ../../$CLEAN
npx tsx scripts/bg-tool.ts classify ../../$SRC $OX $OY $COLS $ROWS /tmp/jh-5-up-auto.txt 5 snow
npx tsx scripts/bg-tool.ts patch /tmp/jh-5-up-auto.txt ../../docs/mockups/jh-bg/jh-5-up-ov.txt ../../docs/mockups/jh-bg/jh-5-up-class.txt
cd ../..
python3 docs/mockups/jh-bg/gen_bgmap.py docs/mockups/jh-bg/jh-5-up.json
