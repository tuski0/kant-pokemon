#!/bin/bash
# 연두 유니온동굴 1층(jh-union-1f) 지도 만들기. 프로젝트 루트에서: bash docs/mockups/jh-bg/build_union-1f.sh
set -e
cd "$(dirname "$0")/../../.."
SRC=data/assets/maps/hgss/union/Union_Cave_1F_HGSS.png
CLEAN=data/assets/maps/hgss/jh-union-1f-clean.png
OX=0; OY=1; COLS=34; ROWS=60
cd packages/field
npx tsx scripts/bg-tool.ts imgpatch ../../$SRC $OX $OY ../../docs/mockups/jh-bg/union-1f-img.txt ../../$CLEAN
npx tsx scripts/bg-tool.ts classify ../../$CLEAN $OX $OY $COLS $ROWS /tmp/union-1f-auto.txt 5 union
npx tsx scripts/bg-tool.ts patch /tmp/union-1f-auto.txt ../../docs/mockups/jh-bg/union-1f-ov.txt ../../docs/mockups/jh-bg/union-1f-class.txt
cd ../..
python3 docs/mockups/jh-bg/gen_bgmap.py docs/mockups/jh-bg/jh-union-1f.json
