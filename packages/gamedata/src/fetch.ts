import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildGameData, CSV_FILES, DATA_GENERATION, OPTIONAL_CSV_FILES, MAX_GENERATION, SPECIES_COUNT, validateStarters, type CsvTexts } from "./build.js";
import { loadGameData } from "./load.js";
import { buildMoveData, GENERATION_LAST_SPECIES_ID, MOVE_CSV_FILES, type MoveCsvTexts } from "./moves.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const outDir = join(root, "data/generated");
const REPO = "PokeAPI/pokeapi";
/** 5세대(블랙·화이트) 정지 그림. #650 이후는 PokéAPI 기본 그림. */
const SPRITES_DIR_NAME = "sprites-bw";
const BW_LAST_ID = 649;
const spriteUrl = (id: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id <= BW_LAST_ID ? "versions/generation-v/black-white/" : ""}${id}.png`;
/** 안농 글자 모양(packages/shared/src/forms.ts 의 UNOWN_FORMS 와 같은 목록, gamedata 는 shared 에 의존하지 않아서 따로 적는다) */
const UNOWN_SPECIES_ID = 201;
const UNOWN_FORMS = [..."abcdefghijklmnopqrstuvwxyz", "exclamation", "question"];
const skipSprites = process.argv.includes("--no-sprites");

async function getSha(): Promise<string> {
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/commits/master`, {
      headers: { "user-agent": "kant-gamedata", accept: "application/vnd.github+json" },
    });
    if (!res.ok) throw new Error(String(res.status));
    const j = (await res.json()) as { sha?: string };
    if (!j.sha) throw new Error("sha 없음");
    return j.sha;
  } catch (e) {
    console.warn(`경고: 커밋 SHA를 얻지 못해 master로 받는다 (${String(e)})`);
    return "master";
  }
}

async function download(url: string, tries = 3): Promise<Buffer> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw new Error(`${url}: ${String(last)}`);
}

/** 3~5세대 진화 물건 그림(packages/shared SHOP_ITEMS 의 진화 탭과 같은 목록) */
const EVO_ITEM_SPRITES = ["sun-stone", "shiny-stone", "dusk-stone", "dawn-stone", "ice-stone", "oval-stone", "razor-claw", "razor-fang", "protector", "electirizer", "magmarizer", "reaper-cloth", "dubious-disc", "up-grade", "deep-sea-tooth", "deep-sea-scale", "dragon-scale", "kings-rock", "metal-coat", "prism-scale"];
const TM_TYPES = ["normal", "fighting", "flying", "poison", "ground", "rock", "bug", "ghost", "steel", "fire", "water", "grass", "electric", "psychic", "ice", "dragon", "dark", "fairy"];
/** 기술머신 CD 그림(타입별 디스크 18종)과 비전머신 그림(풀베기·괴력=normal, 공중날기=flying, 파도타기=water). */
const TM_DISC_SPRITES = [...TM_TYPES.map((t) => `tm-${t}`), "hm-normal", "hm-flying", "hm-water"];

async function main() {
  mkdirSync(outDir, { recursive: true });
  const sha = await getSha();
  const cacheDir = join(outDir, "cache", sha);
  mkdirSync(cacheDir, { recursive: true });
  const csv = {} as CsvTexts;
  let downloaded = 0;
  for (const name of CSV_FILES) {
    const p = join(cacheDir, `${name}.csv`);
    if (!existsSync(p)) {
      const buf = await download(`https://raw.githubusercontent.com/${REPO}/${sha}/data/v2/csv/${name}.csv`);
      writeFileSync(p, buf);
      downloaded++;
    }
    csv[name] = readFileSync(p, "utf8");
  }
  // 도감 설명문: 받지 못해도 나머지 데이터는 만든다(도감 설명만 비게 된다).
  for (const name of OPTIONAL_CSV_FILES) {
    const p = join(cacheDir, `${name}.csv`);
    try {
      if (!existsSync(p)) {
        writeFileSync(p, await download(`https://raw.githubusercontent.com/${REPO}/${sha}/data/v2/csv/${name}.csv`));
        downloaded++;
      }
      csv[name] = readFileSync(p, "utf8");
    } catch (e) {
      console.warn(`경고: ${name}.csv 를 받지 못했다 — 도감 설명 없이 만든다 (${String(e)})`);
    }
  }

  // 기술 데이터(전투용): 1세대 종의 레벨업 학습 목록과 기술 표, 타입 상성표
  const moveCsv = {} as MoveCsvTexts;
  for (const name of MOVE_CSV_FILES) {
    const p = join(cacheDir, `${name}.csv`);
    if (!existsSync(p)) {
      writeFileSync(p, await download(`https://raw.githubusercontent.com/${REPO}/${sha}/data/v2/csv/${name}.csv`));
      downloaded++;
    }
    moveCsv[name] = readFileSync(p, "utf8");
  }
  // 기술 한국어 설명문(기술머신 설명 등): 받지 못해도 나머지 데이터는 만든다.
  try {
    const p = join(cacheDir, "move_flavor_text.csv");
    if (!existsSync(p)) {
      writeFileSync(p, await download(`https://raw.githubusercontent.com/${REPO}/${sha}/data/v2/csv/move_flavor_text.csv`));
      downloaded++;
    }
    moveCsv.move_flavor_text = readFileSync(p, "utf8");
  } catch (e) {
    console.warn(`경고: move_flavor_text.csv 를 받지 못했다 — 기술 설명 없이 만든다 (${String(e)})`);
  }
  const moveData = buildMoveData(moveCsv, GENERATION_LAST_SPECIES_ID[DATA_GENERATION - 1]!, DATA_GENERATION, MAX_GENERATION);
  writeFileSync(join(outDir, "movedata.json"), JSON.stringify(moveData));
  console.log(`기술 ${moveData.moves.length}개, 학습 목록 ${Object.keys(moveData.learnsets).length}종, 상성표 ${Object.keys(moveData.typeChart).length}행`);

  const data = buildGameData(csv, { repo: REPO, ref: sha, generatedAt: new Date().toISOString() });
  const jsonPath = join(outDir, "gamedata.json");
  writeFileSync(jsonPath, JSON.stringify(data, null, 1));
  loadGameData(jsonPath); // 기본 검증

  const sp = data.species;
  const legend = sp.filter((s) => s.isLegendary).length;
  const myth = sp.filter((s) => s.isMythical).length;
  console.log(`원본: ${REPO} @ ${sha} (CSV ${downloaded}개 새로 받음, 나머지 캐시)`);
  console.log(`종 수: ${sp.length}`);
  console.log(`전설 ${legend}, 환상 ${myth}, 나머지 ${sp.length - legend - myth}`);
  if (sp.length !== SPECIES_COUNT || legend !== 71 || myth !== 23)
    console.warn("경고: 요구사항 기준(1025종, 전설 71, 환상 23)과 다르다");
  console.log(
    "세대별 종 수: " + [1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => `${g}세대 ${sp.filter((s) => s.generation === g).length}`).join(", "),
  );
  console.log(
    "세대별 마을 후보 수(수록 " + MAX_GENERATION + "세대까지): " + Array.from({ length: MAX_GENERATION }, (_, i) => i + 1).map((g) => `${g}세대 ${data.townCandidates[String(g)]?.length ?? 0}`).join(", "),
  );
  console.log("마을: " + data.towns.map((x) => `${x.generation}세대 ${x.identifier}=${x.nameKo}`).join(", "));
  console.log(`알 후보 수(전설·환상, ${MAX_GENERATION}세대까지): ${data.eggCandidates.length}`);
  console.log(`스타팅 ${data.starters.flat().length}마리, 마을 ${data.towns.length}곳`);
  const problems = validateStarters(sp);
  console.log(problems.length === 0 ? `스타팅 ${data.starters.flat().length} 검증: 통과` : `스타팅 검증 실패: ${problems.join("; ")}`);
  console.log(`review(이전 단계가 더 나중 세대): ${data.review.length}개`);
  for (const r of data.review)
    console.log(`  #${r.id}(${r.generation}세대) <- #${r.evolvesFromId}(${r.evolvesFromGeneration}세대)`);

  if (skipSprites) {
    console.log("스프라이트: --no-sprites로 건너뜀");
    return;
  }
  // 폴더 이름이 버전이다: 그림 종류를 바꾸면 이름을 바꿔 "이미 있으면 건너뜀" 규칙에 걸리지 않게 한다(서버 index.ts도 같은 이름을 읽는다).
  const spDir = join(outDir, SPRITES_DIR_NAME);
  mkdirSync(spDir, { recursive: true });
  let ok = 0;
  let skipped = 0;
  const failed: number[] = [];
  let next = 1;
  const worker = async () => {
    while (next <= SPECIES_COUNT) {
      const id = next++;
      const p = join(spDir, `${id}.png`);
      if (existsSync(p)) {
        skipped++;
        continue;
      }
      try {
        writeFileSync(p, await download(spriteUrl(id)));
        ok++;
      } catch {
        failed.push(id);
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  const itemDir = join(spDir, "items");
  mkdirSync(itemDir, { recursive: true });
  let itemOk = 0;
  let itemSkipped = 0;
  const itemFailed: string[] = [];
  for (const name of ["master-ball", "egg", "bicycle", "old-rod", "poke-ball", "great-ball", "ultra-ball", "potion", "super-potion", "hyper-potion", "max-potion", "revive", "antidote", "paralyze-heal", "awakening", "burn-heal", "ice-heal", "full-heal", "fire-stone", "water-stone", "thunder-stone", "leaf-stone", "moon-stone", "escape-rope", "rare-candy", "oran-berry", "sitrus-berry", "cheri-berry", "pecha-berry", "chesto-berry", ...EVO_ITEM_SPRITES, ...TM_DISC_SPRITES]) {
    const p = join(itemDir, `${name}.png`);
    if (existsSync(p)) {
      itemSkipped++;
      continue;
    }
    try {
      const url = name === "egg" ? "sprites/pokemon/versions/generation-iv/heartgold-soulsilver/egg.png" : `sprites/items/${name}.png`;
      writeFileSync(p, await download(`https://raw.githubusercontent.com/PokeAPI/sprites/master/${url}`));
      itemOk++;
    } catch {
      itemFailed.push(name);
    }
  }
  // 전투 화면용 뒷모습(내 포켓몬). 수록 세대의 종만 받는다.
  const backDir = join(spDir, "back");
  mkdirSync(backDir, { recursive: true });
  const backIds = data.species.filter((x) => x.generation <= DATA_GENERATION).map((x) => x.id);
  let backOk = 0;
  let backSkipped = 0;
  const backFailed: number[] = [];
  let bi = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (bi < backIds.length) {
        const id = backIds[bi++]!;
        const p = join(backDir, `${id}.png`);
        if (existsSync(p)) {
          backSkipped++;
          continue;
        }
        try {
          writeFileSync(p, await download(`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/back/${id}.png`));
          backOk++;
        } catch {
          backFailed.push(id);
        }
      }
    }),
  );
  console.log(`뒷모습: 성공 ${backOk}, 기존 ${backSkipped}, 실패 ${backFailed.length}`);
  // 전투용 움직이는 그림(5세대 블랙·화이트 GIF): 앞모습·뒷모습. 없는 종은 정지 그림으로 대신한다.
  for (const sub of ["animated", "animated/back"]) mkdirSync(join(spDir, sub), { recursive: true });
  let anOk = 0;
  let anSkipped = 0;
  const anFailed: string[] = [];
  const anJobs = backIds.flatMap((id) => [`animated/${id}.gif`, `animated/back/${id}.gif`]);
  let ai = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (ai < anJobs.length) {
        const rel = anJobs[ai++]!;
        const p = join(spDir, rel);
        if (existsSync(p)) {
          anSkipped++;
          continue;
        }
        try {
          writeFileSync(p, await download(`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions/generation-v/black-white/${rel}`));
          anOk++;
        } catch {
          anFailed.push(rel);
        }
      }
    }),
  );
  console.log(`움직이는 그림: 성공 ${anOk}, 기존 ${anSkipped}, 실패 ${anFailed.length}`);
  // 이로치 그림(앞·뒤 정지, 앞·뒤 움직이는 그림). 수록 세대 종만. 없는 종은 서버가 기본 그림으로 대신 보낸다.
  for (const sub of ["shiny", "shiny/back", "shiny/animated", "shiny/animated/back"]) mkdirSync(join(spDir, sub), { recursive: true });
  const SP = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon";
  const shinyJobs = backIds.flatMap((id) => [
    { rel: `shiny/${id}.png`, url: `${SP}/${id <= BW_LAST_ID ? "versions/generation-v/black-white/" : ""}shiny/${id}.png` },
    { rel: `shiny/back/${id}.png`, url: `${SP}/versions/generation-v/black-white/back/shiny/${id}.png` },
    { rel: `shiny/animated/${id}.gif`, url: `${SP}/versions/generation-v/black-white/animated/shiny/${id}.gif` },
    { rel: `shiny/animated/back/${id}.gif`, url: `${SP}/versions/generation-v/black-white/animated/back/shiny/${id}.gif` },
  ]);
  let shOk = 0;
  let shSkipped = 0;
  const shFailed: string[] = [];
  let si = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (si < shinyJobs.length) {
        const job = shinyJobs[si++]!;
        const p = join(spDir, job.rel);
        if (existsSync(p)) {
          shSkipped++;
          continue;
        }
        try {
          writeFileSync(p, await download(job.url));
          shOk++;
        } catch {
          shFailed.push(job.rel);
        }
      }
    }),
  );
  console.log(`이로치 그림: 성공 ${shOk}, 기존 ${shSkipped}, 실패 ${shFailed.length}`);
  // 안농 글자 모양 그림(a~z·exclamation·question): 앞·뒤·움직이는 그림·이로치·메뉴 아이콘. 파일 이름 "201-<모양>".
  // 없는 파일은 서버가 같은 종 기본 그림으로 대신 보낸다.
  const BW = `${SP}/versions/generation-v/black-white`;
  const formJobs = UNOWN_FORMS.flatMap((f) => {
    const k = `${UNOWN_SPECIES_ID}-${f}`;
    return [
      { p: join(spDir, `${k}.png`), url: `${BW}/${k}.png` },
      { p: join(spDir, "back", `${k}.png`), url: `${BW}/back/${k}.png` },
      { p: join(spDir, "animated", `${k}.gif`), url: `${BW}/animated/${k}.gif` },
      { p: join(spDir, "animated", "back", `${k}.gif`), url: `${BW}/animated/back/${k}.gif` },
      { p: join(spDir, "shiny", `${k}.png`), url: `${BW}/shiny/${k}.png` },
      { p: join(spDir, "shiny", "back", `${k}.png`), url: `${BW}/back/shiny/${k}.png` },
      { p: join(spDir, "shiny", "animated", `${k}.gif`), url: `${BW}/animated/shiny/${k}.gif` },
      { p: join(spDir, "shiny", "animated", "back", `${k}.gif`), url: `${BW}/animated/back/shiny/${k}.gif` },
      { p: join(outDir, "icons", `${k}.png`), url: `${SP}/versions/generation-vii/icons/${k}.png` },
    ];
  });
  mkdirSync(join(outDir, "icons"), { recursive: true });
  let fmOk = 0;
  let fmSkipped = 0;
  const fmFailed: string[] = [];
  let fi = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (fi < formJobs.length) {
        const job = formJobs[fi++]!;
        if (existsSync(job.p)) {
          fmSkipped++;
          continue;
        }
        try {
          writeFileSync(job.p, await download(job.url, 2));
          fmOk++;
        } catch {
          fmFailed.push(job.url.split("/").slice(-2).join("/"));
        }
      }
    }),
  );
  console.log(`안농 글자 그림: 성공 ${fmOk}, 기존 ${fmSkipped}, 실패 ${fmFailed.length}${fmFailed.length ? ` (${fmFailed.slice(0, 5).join(", ")}…)` : ""}`);
  // 소리: 포켓몬 울음소리(원작 것, 없으면 최신)와 전투 배경음악. 수록 세대의 종만 받고, 저장소에 넣지 않는다.
  const audioDir = join(outDir, "audio");
  mkdirSync(join(audioDir, "cries"), { recursive: true });
  mkdirSync(join(audioDir, "bgm"), { recursive: true });
  let cryOk = 0;
  let crySkipped = 0;
  const cryFailed: number[] = [];
  let ci = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (ci < backIds.length) {
        const id = backIds[ci++]!;
        const p = join(audioDir, "cries", `${id}.ogg`);
        if (existsSync(p)) {
          crySkipped++;
          continue;
        }
        try {
          let buf: Buffer;
          try {
            buf = await download(`https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/legacy/${id}.ogg`);
          } catch {
            buf = await download(`https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest/${id}.ogg`);
          }
          writeFileSync(p, buf);
          cryOk++;
        } catch {
          cryFailed.push(id);
        }
      }
    }),
  );
  const bgmPath = join(audioDir, "bgm", "battle.mp3");
  let bgmState = "기존";
  if (!existsSync(bgmPath)) {
    try {
      writeFileSync(bgmPath, await download("https://play.pokemonshowdown.com/audio/hgss-kanto-trainer.mp3"));
      bgmState = "받음";
    } catch {
      bgmState = "실패";
    }
  }
  console.log(`울음소리: 성공 ${cryOk}, 기존 ${crySkipped}, 실패 ${cryFailed.length} / 전투 음악: ${bgmState}`);
  // 직접 그린 그림(러닝슈즈)은 저장소에 있고 받은 그림 옆으로 복사한다.
  const ownItems = new URL("../assets/items/", import.meta.url);
  for (const f of readdirSync(ownItems)) {
    if (f.endsWith(".png")) copyFileSync(new URL(f, ownItems), join(itemDir, f));
  }
  // HGSS 데리고 걷는 포켓몬 그림(1~4세대, 정면 정지 자세): 대표·친구 창에서 쓴다. 저장소에 있는 것을 복사만 한다.
  const followSrc = new URL("../assets/follow/", import.meta.url);
  const followDir = join(outDir, "follow");
  mkdirSync(followDir, { recursive: true });
  for (const f of readdirSync(followSrc)) {
    if (/^\d+\.png$/.test(f)) copyFileSync(new URL(f, followSrc), join(followDir, f));
  }
  // 걷기 시트(네 방향·걸음 자세를 한 장에 합친 것, 이로치는 walk-shiny): 필드에서 따라오는 포켓몬
  for (const sub of ["walk", "walk-shiny"]) {
    const from = new URL(`${sub}/`, followSrc);
    const to = join(followDir, sub);
    mkdirSync(to, { recursive: true });
    for (const f of readdirSync(from)) {
      if (/^\d+\.png$/.test(f)) copyFileSync(new URL(f, from), join(to, f));
    }
  }
  // 파티 패널용 작은 메뉴 아이콘(1~5세대). 7세대 아이콘이 없으면 8세대로 대신한다.
  const iconDir = join(outDir, "icons");
  mkdirSync(iconDir, { recursive: true });
  let iconOk = 0;
  let iconSkipped = 0;
  const iconFailed: number[] = [];
  const iconSub: number[] = [];
  let iconNext = 1;
  const iconBase = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/versions";
  const iconWorker = async () => {
    while (iconNext <= BW_LAST_ID) {
      const id = iconNext++;
      const p = join(iconDir, `${id}.png`);
      if (existsSync(p)) {
        iconSkipped++;
        continue;
      }
      try {
        writeFileSync(p, await download(`${iconBase}/generation-vii/icons/${id}.png`, 2));
        iconOk++;
      } catch {
        try {
          writeFileSync(p, await download(`${iconBase}/generation-viii/icons/${id}.png`, 2));
          iconOk++;
          iconSub.push(id);
        } catch {
          iconFailed.push(id);
        }
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, iconWorker));
  // 트레이너 정면 그림(80x80): 우리 id -> 쇼다운 파일 이름. 박사는 professor.png 로 둔다.
  const trainerDir = join(outDir, "trainers");
  mkdirSync(trainerDir, { recursive: true });
  const trainerFiles: Record<string, string> = {
    ethan: "ethan", lyra: "lyra", lucas: "lucas", dawn: "dawn",
    "bw-boy": "hilbert", "bw-girl": "hilda", "b2w2-boy": "nate", "b2w2-girl": "rosa", professor: "oak",
  };
  let trOk = 0;
  let trSkipped = 0;
  const trFailed: string[] = [];
  for (const [id, remote] of Object.entries(trainerFiles)) {
    const p = join(trainerDir, `${id}.png`);
    if (existsSync(p)) {
      trSkipped++;
      continue;
    }
    try {
      writeFileSync(p, await download(`https://play.pokemonshowdown.com/sprites/trainers/${remote}.png`));
      trOk++;
    } catch {
      trFailed.push(id);
    }
  }
  console.log(`트레이너 그림: 성공 ${trOk}, 기존 ${trSkipped}, 실패 ${trFailed.length}${trFailed.length ? " -> " + trFailed.join(",") : ""}`);
  if (trFailed.length > 0) process.exitCode = 1;
  const nums = (a: number[]) => a.sort((x, y) => x - y).join(",");
  console.log(`아이콘: 성공 ${iconOk}, 기존 ${iconSkipped}, 실패 ${iconFailed.length}${iconFailed.length ? " -> " + nums(iconFailed) : ""}, 8세대로 대신 ${iconSub.length}${iconSub.length ? " -> " + nums(iconSub) : ""}`);
  console.log(`스프라이트: 성공 ${ok}, 기존 ${skipped}, 실패 ${failed.length}${failed.length ? " -> " + failed.sort((a, b) => a - b).join(",") : ""}`);
  console.log(`아이템 이미지: 성공 ${itemOk}, 기존 ${itemSkipped}, 실패 ${itemFailed.length}${itemFailed.length ? " -> " + itemFailed.join(",") : ""}`);
  if (failed.length > 0 || itemFailed.length > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
