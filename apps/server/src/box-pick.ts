// 운영자용: 한 참가자의 "다음 상자" 포켓몬을 정해 둔다(2026-12-08). 운영 서버에서도 쓴다.
// 사용: pnpm box:pick <트레이너 이름 또는 로그인ID> <도감번호>[,<도감번호>...]   예) pnpm box:pick 고영희 509
//       pnpm box:pick <이름> --clear   (정해 둔 것 지우기)
//       pnpm box:pick --list           (정해 둔 목록 보기)
// 운영 서버: sudo bash /opt/kant/deploy/box-pick.sh 고영희 509
// 그 참가자의 상자가 다음에 한 번 열릴 때(본인이 열든 친구가 대신 열든) 후보 중 하나가 나온다. 그 상자에서는 알이 나오지 않는다.
// 후보 중 아직 안 가진 종을 먼저 고르고, 한 번 열리면 정해 둔 것은 사라진다. 켜 둔 서버와 같은 DB 를 쓴다(WAL).
import { loadConfig } from "./config.js";
import { openDb, runMigrations } from "./db/index.js";

const MAX_SPECIES_ID = 649; // 1~5세대
const usage = "사용: pnpm box:pick <트레이너 이름 또는 로그인ID> <도감번호>[,<도감번호>...] | <이름> --clear | --list   예) pnpm box:pick 고영희 509";

const [who, arg] = process.argv.slice(2);
if (!who) {
  console.error(usage);
  process.exit(1);
}
const cfg = loadConfig();
const db = openDb(cfg.dbPath);
runMigrations(db); // box_picks 표(마이그레이션 38)가 아직 없으면 먼저 만든다

if (who === "--list") {
  const rows = db
    .prepare(
      `SELECT COALESCE(p.trainer_name, a.login_id) AS name, a.login_id AS login, b.species_ids AS ids
         FROM box_picks b JOIN accounts a ON a.id = b.account_id LEFT JOIN players p ON p.id = b.account_id ORDER BY b.created_at_ms`,
    )
    .all() as { name: string; login: string; ids: string }[];
  if (rows.length === 0) console.log("정해 둔 상자가 없다.");
  for (const r of rows) console.log(`${r.name} (${r.login}): ${JSON.parse(r.ids).join(", ")}`);
  db.close();
  process.exit(0);
}
if (!arg) {
  console.error(usage);
  process.exit(1);
}

const matches = db
  .prepare(
    `SELECT a.id AS id, a.login_id AS login, p.trainer_name AS name, p.id IS NOT NULL AS started
       FROM accounts a LEFT JOIN players p ON p.id = a.id
      WHERE a.role = 'player' AND (p.trainer_name = ? OR a.login_id = ?)`,
  )
  .all(who, who) as { id: string; login: string; name: string | null; started: number }[];
if (matches.length === 0) {
  console.error(`참가자를 찾을 수 없다: ${who}`);
  process.exit(1);
}
if (matches.length > 1) {
  console.error(`이름이 여러 계정에 걸린다: ${matches.map((m) => `${m.name ?? "-"}(${m.login})`).join(", ")} — 로그인ID 로 다시 지정하라.`);
  process.exit(1);
}
const acc = matches[0]!;
const label = `${acc.name ?? acc.login} (${acc.login})`;

if (arg === "--clear") {
  const r = db.prepare(`DELETE FROM box_picks WHERE account_id = ?`).run(acc.id);
  console.log(r.changes > 0 ? `${label} 의 정해 둔 상자를 지웠다.` : `${label} 은 정해 둔 상자가 없다.`);
  db.close();
  process.exit(0);
}

const ids = arg.split(",").map((s) => Number(s.trim()));
if (ids.length === 0 || ids.some((n) => !Number.isInteger(n) || n < 1 || n > MAX_SPECIES_ID)) {
  console.error(`도감번호가 올바르지 않다(1~${MAX_SPECIES_ID}, 쉼표로 여러 개): ${arg}`);
  process.exit(1);
}
const unique = [...new Set(ids)];
db.prepare(
  `INSERT INTO box_picks (account_id, species_ids, created_at_ms) VALUES (?, ?, ?)
   ON CONFLICT(account_id) DO UPDATE SET species_ids = excluded.species_ids, created_at_ms = excluded.created_at_ms`,
).run(acc.id, JSON.stringify(unique), Date.now());
console.log(`${label} 의 다음 상자를 정해 뒀다: 도감번호 ${unique.join(", ")}${acc.started ? "" : " (아직 게임을 시작하지 않은 계정)"}`);
db.close();
