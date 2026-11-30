// 개발용: 계정에 안농 한 마리를 준다(글자 모양을 눈으로 확인하려고. 알프 유적 지하 홀이 생기기 전까지).
// 사용: pnpm dev:unown <로그인ID> [모양 a~z·exclamation·question, 기본 무작위] [레벨, 기본 5]   예) pnpm dev:unown tuski k
// 파티에 빈칸이 있으면 파티로, 없으면 박스로 들어간다. 켜 둔 서버와 같은 DB 를 쓴다(WAL). 운영 DB 에는 쓰지 않는다.
import { loadGameData } from "@kant/gamedata";
import { UNOWN_FORMS, UNOWN_SPECIES_ID, isValidForm } from "@kant/shared";
import { loadConfig } from "./config.js";
import { openDb, runMigrations } from "./db/index.js";
import { cryptoRandomInt, insertCreature } from "./starter.js";

const [login, formArg, levelArg] = process.argv.slice(2);
const form = formArg ?? UNOWN_FORMS[Math.floor(Math.random() * UNOWN_FORMS.length)]!;
const level = levelArg === undefined ? 5 : Number(levelArg);
if (!login || !isValidForm(UNOWN_SPECIES_ID, form) || !Number.isInteger(level) || level < 1 || level > 99) {
  console.error("사용: pnpm dev:unown <로그인ID> [모양 a~z·exclamation·question] [레벨 1~99]  예) pnpm dev:unown tuski k");
  process.exit(1);
}
if (process.env.NODE_ENV === "production") {
  console.error("운영 환경에서는 쓰지 않는다.");
  process.exit(1);
}
const cfg = loadConfig();
const db = openDb(cfg.dbPath);
runMigrations(db); // form 칸(마이그레이션 35)이 아직 없으면 먼저 만든다
const data = loadGameData(cfg.gamedataPath);
const acc = db.prepare(`SELECT id FROM accounts WHERE login_id = ?`).get(login) as { id: string } | undefined;
if (!acc) {
  console.error(`계정을 찾을 수 없다: ${login}`);
  process.exit(1);
}
const id = db.transaction(() => insertCreature(db, data, acc.id, UNOWN_SPECIES_ID, "wild", cryptoRandomInt, Date.now(), level, false, form))();
const row = db.prepare(`SELECT party_slot FROM creatures WHERE id = ?`).get(id) as { party_slot: number | null };
console.log(`${login} 에게 안농(${form}) Lv.${level} 을 ${row.party_slot === null ? "박스" : `파티 ${row.party_slot + 1}번 칸`}에 넣었다.`);
db.close();
