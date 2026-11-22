// 개발용: 계정 가방에 물건을 직접 넣는다(예: 이미 관장을 이긴 계정에 비전머신 보충).
// 사용: pnpm dev:grant <로그인ID> <아이템> [<아이템> ...]   예) pnpm dev:grant tuski hm-cut hm-fly
// 켜 둔 서버와 같은 DB 를 쓰므로(WAL) 서버를 끄지 않아도 된다. 운영 DB 에는 쓰지 않는다.
import { loadConfig } from "./config.js";
import { openDb } from "./db/index.js";

const [login, ...items] = process.argv.slice(2);
if (!login || items.length === 0) {
  console.error("사용: pnpm dev:grant <로그인ID> <아이템> [<아이템> ...]  예) pnpm dev:grant tuski hm-cut hm-fly");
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
for (const item of items) {
  if (!/^[a-z0-9-]{1,40}$/.test(item)) {
    console.error(`아이템 이름이 올바르지 않다: ${item}`);
    process.exit(1);
  }
  db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, 1) ON CONFLICT(account_id, item) DO UPDATE SET qty = MAX(qty, 1)`).run(acc.id, item);
  console.log(`${login} 가방에 ${item} 1개 보장`);
}
db.close();
