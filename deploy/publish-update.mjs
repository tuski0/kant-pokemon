#!/usr/bin/env node
// 앱 업데이트를 서버 폴더(data/updates)에 올린다.
// 사용: node deploy/publish-update.mjs <버전> "<노트>" <아티팩트 폴더>...
//  - 아티팩트 폴더(여러 개 가능)는 GitHub release 아티팩트를 푼 곳. 안쪽을 훑어 아래 파일을 찾는다.
//      Windows: *-setup.exe + 같은 이름.sig        → windows-x86_64
//      Mac:     *.app.tar.gz + 같은 이름.sig       → darwin-aarch64
//  - 출력 폴더: UPDATES_PATH 환경 변수, 없으면 <저장소>/data/updates
//  - 같은 버전을 다시 올리면 플랫폼을 합치고, 다른 버전이면 이전 정보를 버린다(올리지 않은 플랫폼은 업데이트 안내가 없다).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const [version, notes, ...dirs] = process.argv.slice(2);
if (!version || !/^\d+\.\d+\.\d+$/.test(version) || dirs.length === 0) {
  console.error('사용: node deploy/publish-update.mjs <버전 예 0.1.1> "<노트>" <아티팩트 폴더>...');
  process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.resolve(process.env.UPDATES_PATH ?? path.join(root, "data/updates"));

function* walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}
const files = dirs.flatMap((d) => [...walk(path.resolve(d))]);
const TARGETS = [
  { key: "windows-x86_64", match: (f) => /-setup\.exe$/.test(f), name: `kant-poke_${version}_windows-x64-setup.exe` },
  { key: "darwin-aarch64", match: (f) => /\.app\.tar\.gz$/.test(f), name: `kant-poke_${version}_darwin-aarch64.app.tar.gz` },
];

fs.mkdirSync(out, { recursive: true });
let manifest = { version, notes: notes ?? "", pub_date: new Date().toISOString(), platforms: {} };
try {
  const old = JSON.parse(fs.readFileSync(path.join(out, "manifest.json"), "utf8"));
  if (old.version === version) manifest.platforms = old.platforms ?? {};
} catch {}

let found = 0;
for (const t of TARGETS) {
  const bin = files.find((f) => t.match(f));
  if (!bin) continue;
  const sigPath = `${bin}.sig`;
  if (!fs.existsSync(sigPath)) {
    console.error(`서명 파일이 없습니다: ${sigPath}`);
    process.exit(1);
  }
  fs.copyFileSync(bin, path.join(out, t.name));
  manifest.platforms[t.key] = { file: t.name, signature: fs.readFileSync(sigPath, "utf8").trim() };
  console.log(`${t.key}: ${t.name}`);
  found++;
}
if (found === 0) {
  console.error("올릴 파일을 찾지 못했습니다(-setup.exe 또는 .app.tar.gz).");
  process.exit(1);
}
// manifest 는 마지막에 쓴다: 파일이 다 올라간 뒤에야 새 버전이 보인다.
fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
console.log(`완료: ${out} (v${version}, 플랫폼 ${Object.keys(manifest.platforms).join(", ")})`);
