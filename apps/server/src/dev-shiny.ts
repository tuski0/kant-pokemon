// 개발용: 계정 파티의 포켓몬 한 마리를 이로치로 바꾼다(1/100 이라 눈으로 보기 어려워서).
// 사용: pnpm dev:shiny <로그인ID> [파티 칸 1~6, 기본 1]   예) pnpm dev:shiny tuski 2
// 켜 둔 서버와 같은 DB 를 쓰므로(WAL) 서버를 끄지 않아도 된다. 앱에서 파티 화면을 다시 열면 보인다. 운영 DB 에는 쓰지 않는다.
import { loadConfig } from "./config.js";
import { openDb } from "./db/index.js";

const [login, slotArg] = process.argv.slice(2);
const slot = slotArg === undefined ? 1 : Number(slotArg);
if (!login || !Number.isInteger(slot) || slot < 1 || slot > 6) {
  console.error("사용: pnpm dev:shiny <로그인ID> [파티 칸 1~6, 기본 1]  예) pnpm dev:shiny tuski 2");
  process.exit(1);
}
if (process.env.NODE_ENV === "production") {
  console.error("운영 환경에서는 쓰지 않는다.");
  process.exit(1);
}
const cfg = loadConfig();
const db = openDb(cfg.dbPath);
const acc = db.prepare(`SELECT id FROM accounts WHERE login_id = ?`).get(login) as { id: string } | undefined;
if (!acc) {
  console.error(`계정을 찾을 수 없다: ${login}`);
  process.exit(1);
}
const mon = db.prepare(`SELECT id, species_id FROM creatures WHERE account_id = ? AND party_slot = ?`).get(acc.id, slot - 1) as { id: string; species_id: number } | undefined;
if (!mon) {
  console.error(`${login} 의 파티 ${slot}번 칸이 비어 있다.`);
  process.exit(1);
}
const now = Date.now();
db.transaction(() => {
  db.prepare(`UPDATE creatures SET shiny = 1 WHERE id = ?`).run(mon.id);
  // 도감 이로치 칸도 함께 채운다(실제 획득과 같은 모양).
  db.prepare(
    `INSERT INTO pokedex (account_id, species_id, seen_at_ms, caught_at_ms, shiny_caught_at_ms) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(account_id, species_id) DO UPDATE SET caught_at_ms = COALESCE(pokedex.caught_at_ms, excluded.caught_at_ms),
       shiny_caught_at_ms = COALESCE(pokedex.shiny_caught_at_ms, excluded.shiny_caught_at_ms)`,
  ).run(acc.id, mon.species_id, now, now, now);
})();
console.log(`${login} 파티 ${slot}번 칸(종 #${mon.species_id})을 이로치로 바꿨다.`);
db.close();
