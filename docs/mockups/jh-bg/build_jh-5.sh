#!/bin/bash
# 연두 ⑤ 아래 산허리(jh-5) 지도 만들기. 프로젝트 루트에서: bash docs/mockups/jh-bg/build_jh-5.sh
set -e
cd "$(dirname "$0")/../../.."
SRC=data/assets/maps/hgss/Mt._Silver_Lower_Mountainside_HGSS.png
CLEAN=data/assets/maps/hgss/jh-5-lower-clean.png
OX=8; OY=5; COLS=25; ROWS=39
TOOL="pnpm --filter @kant/field exec tsx scripts/bg-tool.ts"
cd packages/field
npx tsx scripts/bg-tool.ts imgpatch ../../$SRC $OX $OY ../../docs/mockups/jh-bg/jh-5-img.txt ../../$CLEAN
npx tsx scripts/bg-tool.ts classify ../../$SRC $OX $OY $COLS $ROWS /tmp/jh-5-auto.txt 5 lower
npx tsx scripts/bg-tool.ts patch /tmp/jh-5-auto.txt ../../docs/mockups/jh-bg/jh-5-ov.txt ../../docs/mockups/jh-bg/jh-5-class.txt
cd ../..
python3 docs/mockups/jh-bg/gen_bgmap.py docs/mockups/jh-bg/jh-5.json
