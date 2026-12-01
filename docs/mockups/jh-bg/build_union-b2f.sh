#!/bin/bash
# 연두 유니온동굴 지하 2층(jh-union-b2f) 지도 만들기. 프로젝트 루트에서: bash docs/mockups/jh-bg/build_union-b2f.sh
set -e
cd "$(dirname "$0")/../../.."
SRC=data/assets/maps/hgss/union/Union_Cave_B2F_HGSS.png
CLEAN=data/assets/maps/hgss/jh-union-b2f-clean.png
OX=0; OY=8; COLS=40; ROWS=46
cd packages/field
npx tsx scripts/bg-tool.ts imgpatch ../../$SRC $OX $OY ../../docs/mockups/jh-bg/union-b2f-img.txt ../../$CLEAN
npx tsx scripts/bg-tool.ts classify ../../$CLEAN $OX $OY $COLS $ROWS /tmp/union-b2f-auto.txt 5 union
npx tsx scripts/bg-tool.ts patch /tmp/union-b2f-auto.txt ../../docs/mockups/jh-bg/union-b2f-ov.txt ../../docs/mockups/jh-bg/union-b2f-class.txt
cd ../..
python3 docs/mockups/jh-bg/gen_bgmap.py docs/mockups/jh-bg/jh-union-b2f.json
