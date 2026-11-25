#!/bin/bash
# 연두 ⑤ 정상(jh-5-top) 지도 만들기. 프로젝트 루트에서: bash docs/mockups/jh-bg/build_jh-5-top.sh
set -e
cd "$(dirname "$0")/../../.."
SRC=data/assets/maps/hgss/Mt._Silver_Summit_HGSS.png
CLEAN=data/assets/maps/hgss/jh-5-top-clean.png
OX=0; OY=0; COLS=40; ROWS=30
cd packages/field
npx tsx scripts/bg-tool.ts imgpatch ../../$SRC $OX $OY ../../docs/mockups/jh-bg/jh-5-top-img.txt ../../$CLEAN
npx tsx scripts/bg-tool.ts classify ../../$SRC $OX $OY $COLS $ROWS /tmp/jh-5-top-auto.txt 5 snow
npx tsx scripts/bg-tool.ts patch /tmp/jh-5-top-auto.txt ../../docs/mockups/jh-bg/jh-5-top-ov.txt ../../docs/mockups/jh-bg/jh-5-top-class.txt
cd ../..
python3 docs/mockups/jh-bg/gen_bgmap.py docs/mockups/jh-bg/jh-5-top.json
