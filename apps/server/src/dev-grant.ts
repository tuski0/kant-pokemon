// 개발용: 계정 가방에 물건을 직접 넣는다(예: 이미 관장을 이긴 계정에 비전머신 보충).
// 사용: pnpm dev:grant <로그인ID> <아이템> [<아이템> ...]   예) pnpm dev:grant tuski hm-cut hm-fly
// 특별한 이름: `egg` = 알 1개 추가(부화 시험용), `input=N` = 입력 잔액에 N회 추가(예: input=2500).
//   예) pnpm dev:grant tuski egg input=2500
//   `alph-solved=<퍼즐>` = 알프 퍼즐을 푼 것으로 기록(kabuto·aerodactyl·hooh·omanyte, 숨은 방 시험용). 예) pnpm dev:grant tuski alph-solved=kabuto escape-rope
//   `badge=<뱃지>` = 뱃지를 받은 것으로 기록(boulder·zephyr·plain, `badge=all` 은 셋 다 — 챔피언로드 시험용).
//   `league=<0~4>` = 포켓몬리그에서 그만큼 이긴 것으로 기록(4 = 카렌까지 이김, 다음은 챔피언). 리그 로비·방 안에 있을 때 쓴다(밖으로 나가면 서버가 지운다).
//   `league-clear` = 우승 기록 한 줄(보상 없음, 은빛산 정상의 레드가 열림).
//   `dex=all` = 열린 세대(1~5) 도감을 전부 잡은 것으로 기록(이스터에그 ③ 개발자 방의 도감 완성 증서 시험용, 환상 포함).
//   `treasure=<0~7>` = 보물찾기 진행을 그 칸 수로 맞춘다(0 = 처음, 6 = 마지막 보물 자리 직전, 7 = 끝. 보상은 주지 않는다. 이스터에그 ④ 시험용).
//   예) pnpm dev:grant tuski badge=all league=4
// 켜 둔 서버와 같은 DB 를 쓰므로(WAL) 서버를 끄지 않아도 된다. 운영 DB 에는 쓰지 않는다.
import { loadConfig } from "./config.js";
import { openDb } from "./db/index.js";
import { loadGameData, MAX_GENERATION } from "@kant/gamedata";
import { markCaught } from "./dex.js";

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
  if (item === "egg") {
    const r = db.prepare(`UPDATE players SET eggs = eggs + 1 WHERE id = ?`).run(acc.id);
    if (r.changes === 0) {
      console.error(`${login} 은 아직 게임을 시작하지 않았다(players 행 없음)`);
      process.exit(1);
    }
    console.log(`${login} 알 1개 추가`);
    continue;
  }
  const m = /^input=(\d{1,9})$/.exec(item);
  if (m) {
    const r = db.prepare(`UPDATE players SET input_balance = input_balance + ? WHERE id = ?`).run(Number(m[1]), acc.id);
    if (r.changes === 0) {
      console.error(`${login} 은 아직 게임을 시작하지 않았다(players 행 없음)`);
      process.exit(1);
    }
    console.log(`${login} 입력 잔액 +${Number(m[1]).toLocaleString()}`);
    continue;
  }
  const ap = /^alph-solved=(kabuto|aerodactyl|hooh|omanyte)$/.exec(item);
  if (ap) {
    db.prepare(`INSERT OR IGNORE INTO alph_puzzles (account_id, puzzle_id, solved_at_ms) VALUES (?, ?, ?)`).run(acc.id, ap[1], Date.now());
    console.log(`${login} 알프 퍼즐 ${ap[1]} 푼 것으로 기록`);
    continue;
  }
  const tr = /^treasure=([0-7])$/.exec(item);
  if (tr) {
    db.prepare(
      `INSERT INTO treasure_progress (account_id, progress, updated_at_ms) VALUES (?, ?, ?)
       ON CONFLICT(account_id) DO UPDATE SET progress = excluded.progress, updated_at_ms = excluded.updated_at_ms`,
    ).run(acc.id, Number(tr[1]), Date.now());
    console.log(`${login} 보물찾기 진행 ${tr[1]}/7 로 기록`);
    continue;
  }
  const bd = /^badge=(boulder|zephyr|plain|all)$/.exec(item);
  if (bd) {
    const ids = bd[1] === "all" ? ["boulder", "zephyr", "plain"] : [bd[1]!];
    for (const b of ids) db.prepare(`INSERT OR IGNORE INTO badges (account_id, badge_id, earned_at_ms) VALUES (?, ?, ?)`).run(acc.id, b, Date.now());
    console.log(`${login} 뱃지 ${ids.join("·")} 기록`);
    continue;
  }
  if (item === "dex=all") {
    const data = loadGameData(cfg.gamedataPath);
    const ids = data.species.filter((sp) => sp.generation <= MAX_GENERATION).map((sp) => sp.id);
    db.transaction(() => ids.forEach((id) => markCaught(db, acc.id, id)))();
    console.log(`${login} 도감 ${ids.length}종을 모두 잡은 것으로 기록`);
    continue;
  }
  if (item === "league-clear") {
    // 이스터에그 ② 시험용: 우승 기록 한 줄(전당·레드가 열린다). 보상은 주지 않는다.
    db.prepare(`INSERT INTO league_clears (account_id, cleared_at_ms, party_json, reward_input, reward_item) VALUES (?, ?, '[]', 0, NULL)`).run(acc.id, Date.now());
    console.log(`${login} 포켓몬리그 우승 기록 추가(은빛산 정상에 레드가 선다)`);
    continue;
  }
  const lg = /^league=([0-4])$/.exec(item);
  if (lg) {
    db.prepare(`INSERT INTO league_runs (account_id, step, started_at_ms) VALUES (?, ?, ?) ON CONFLICT(account_id) DO UPDATE SET step = excluded.step`).run(acc.id, Number(lg[1]), Date.now());
    console.log(`${login} 포켓몬리그 ${lg[1]}방까지 이긴 것으로 기록`);
    continue;
  }
  if (!/^[a-z0-9-]{1,40}$/.test(item)) {
    console.error(`아이템 이름이 올바르지 않다: ${item}`);
    process.exit(1);
  }
  db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, 1) ON CONFLICT(account_id, item) DO UPDATE SET qty = MAX(qty, 1)`).run(acc.id, item);
  console.log(`${login} 가방에 ${item} 1개 보장`);
}
db.close();
