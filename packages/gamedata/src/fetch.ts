import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildGameData, CSV_FILES, SPECIES_COUNT, validateStarters, type CsvTexts } from "./build.js";
import { loadGameData } from "./load.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const outDir = join(root, "data/generated");
const REPO = "PokeAPI/pokeapi";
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
    "세대별 마을 후보 수: " + [1, 2, 3, 4, 5, 6, 7, 8, 9].map((g) => `${g}세대 ${data.townCandidates[String(g)]?.length ?? 0}`).join(", "),
  );
  console.log("마을: " + data.towns.map((x) => `${x.generation}세대 ${x.identifier}=${x.nameKo}`).join(", "));
  console.log(`알 후보 수: ${data.eggCandidates.length}`);
  const problems = validateStarters(sp);
  console.log(problems.length === 0 ? "스타팅 27 검증: 통과" : `스타팅 검증 실패: ${problems.join("; ")}`);
  console.log(`review(이전 단계가 더 나중 세대): ${data.review.length}개`);
  for (const r of data.review)
    console.log(`  #${r.id}(${r.generation}세대) <- #${r.evolvesFromId}(${r.evolvesFromGeneration}세대)`);

  if (skipSprites) {
    console.log("스프라이트: --no-sprites로 건너뜀");
    return;
  }
  const spDir = join(outDir, "sprites");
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
        writeFileSync(p, await download(`https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`));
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
  for (const name of ["poke-ball", "master-ball", "egg"]) {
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
  console.log(`스프라이트: 성공 ${ok}, 기존 ${skipped}, 실패 ${failed.length}${failed.length ? " -> " + failed.sort((a, b) => a - b).join(",") : ""}`);
  console.log(`아이템 이미지: 성공 ${itemOk}, 기존 ${itemSkipped}, 실패 ${itemFailed.length}${itemFailed.length ? " -> " + itemFailed.join(",") : ""}`);
  if (failed.length > 0 || itemFailed.length > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
