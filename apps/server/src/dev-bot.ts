import { AUTH_LOGIN_PATH, WS_PATH, type PresencePos } from "@kant/shared";
import { createAccount } from "./accounts.js";
import { loadConfig } from "./config.js";
import { openDb, runMigrations } from "./db/index.js";
import { keyBurst, parseArgs, walkStep } from "./dev-bot-lib.js";

/** 로컬 개발 전용 상수. 실제 서비스 비밀번호가 아니다(운영 서버에는 붙지 않는다). */
const BOT_LOGIN_ID = "bot1";
const BOT_DEV_PASSWORD = "dev-bot-local-only";
const BOT_NAME = "봇";
const STEP_MS = 270;
const STEP_GAP_MS = 320;
const STAND_REFRESH_MS = 3000;

/** 로컬 DB 에 봇 계정·트레이너 이름·주인공이 없으면 만든다(초대 코드 흐름은 쓰지 않는다). */
async function ensureBot(trainer: string, withRepresentative: boolean): Promise<void> {
  const db = openDb(loadConfig().dbPath);
  try {
    runMigrations(db);
    let row = db.prepare(`SELECT id FROM accounts WHERE login_id = ?`).get(BOT_LOGIN_ID) as { id: string } | undefined;
    if (!row) {
      const r = await createAccount(db, BOT_LOGIN_ID, BOT_DEV_PASSWORD, "player");
      if (!r.ok) throw new Error(`봇 계정 생성 실패: ${r.error}`);
      row = { id: r.account.id };
      console.log("봇 계정을 만들었습니다.");
    }
    db.prepare(`INSERT OR IGNORE INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, ?)`).run(row.id, Date.now());
    db.prepare(`UPDATE players SET trainer = ? WHERE id = ? AND trainer IS NULL`).run(trainer, row.id);
    // 이름이 이미 다른 사람에게 쓰이고 있으면 건너뛴다(로그인 ID 로 표시됨).
    try {
      db.prepare(`UPDATE players SET trainer_name = ?, trainer_name_key = ? WHERE id = ? AND trainer_name IS NULL`).run(
        BOT_NAME,
        BOT_NAME.toLowerCase(),
        row.id,
      );
    } catch {
      console.warn(`트레이너 이름 "${BOT_NAME}" 을 쓸 수 없어 로그인 ID 로 표시됩니다.`);
    }
    // 친구 창에 뜨려면(그래야 입력 흔들기도 넘어간다) 대표 포켓몬이 있어야 한다: 피카츄 한 마리를 만들어 대표로 둔다.
    if (withRepresentative) {
      const has = db.prepare(`SELECT representative_creature_id AS c FROM players WHERE id = ?`).get(row.id) as { c: string | null };
      if (!has.c) {
        const cid = `bot-rep-${row.id}`;
        db.prepare(
          `INSERT OR IGNORE INTO creatures (id, account_id, species_id, level, exp, nature_id, ability_id, ability_hidden, iv_hp, iv_atk, iv_def, iv_spa, iv_spd, iv_spe, acquired_via, created_at_ms)
           VALUES (?, ?, 25, 5, 0, 1, 1, 0, 15, 15, 15, 15, 15, 15, 'starter', ?)`,
        ).run(cid, row.id, Date.now());
        db.prepare(`UPDATE players SET representative_creature_id = ? WHERE id = ?`).run(cid, row.id);
        console.log("봇의 대표 포켓몬(피카츄)을 만들었습니다.");
      }
    }
  } finally {
    db.close();
  }
}

async function main(): Promise<number> {
  const o = parseArgs(process.argv.slice(2));
  if (typeof o === "string") {
    console.error(o);
    return 2;
  }
  const base = o.server.replace(/\/+$/, "");
  // 로컬 DB 를 직접 쓰는 것은 로컬 서버일 때만 한다.
  if (!o.allowRemote) await ensureBot(o.trainer, o.keys);

  const res = await fetch(`${base}${AUTH_LOGIN_PATH}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ loginId: BOT_LOGIN_ID, password: BOT_DEV_PASSWORD }),
  }).catch((e: unknown) => {
    console.error(`서버에 연결하지 못했습니다(${base}): ${(e as Error).message}`);
    return null;
  });
  if (!res) return 1;
  if (!res.ok) {
    console.error(`봇 로그인 실패(HTTP ${res.status}). 서버가 같은 DB 를 쓰는지 확인하세요.`);
    return 1;
  }
  const { token } = (await res.json()) as { token: string };

  const ws = new WebSocket(`${base.replace(/^http/, "ws")}${WS_PATH}`);
  const send = (p: PresencePos) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "pos", ...p }));
  };
  const timers: NodeJS.Timeout[] = [];
  let step = 0;

  return new Promise<number>((resolve) => {
    const stop = (code: number) => {
      timers.forEach((t) => clearInterval(t));
      try {
        ws.close();
      } catch {
        /* 이미 닫힘 */
      }
      resolve(code);
    };
    process.once("SIGINT", () => {
      console.log("\n종료합니다.");
      stop(0);
    });
    ws.addEventListener("open", () => ws.send(JSON.stringify({ type: "auth", token })));
    ws.addEventListener("error", () => console.error("WebSocket 오류"));
    ws.addEventListener("close", () => stop(0));
    ws.addEventListener("message", (ev) => {
      let m: { type?: string } | null = null;
      try {
        m = JSON.parse(String(ev.data)) as { type?: string };
      } catch {
        return;
      }
      if (m?.type === "session_replaced" || m?.type === "session_invalid") {
        console.error(`연결이 끊겼습니다(${m.type}).`);
        stop(1);
      } else if (m?.type === "ready") {
        console.log(`봇이 접속했습니다: (${o.x}, ${o.y})${o.walk ? ` 에서 가로 ${o.tiles}칸 왕복` : " 에 서 있음"}. Ctrl+C 로 종료.`);
        send({ x: o.x, y: o.y, dir: "down", mode: "walk", ms: 0 });
        if (o.walk) {
          timers.push(
            setInterval(() => {
              const s = walkStep(o.x, o.tiles, step++);
              send({ x: s.x, y: o.y, dir: s.dir, mode: "walk", ms: STEP_MS });
            }, STEP_GAP_MS),
          );
        } else {
          timers.push(setInterval(() => send({ x: o.x, y: o.y, dir: "down", mode: "walk", ms: 0 }), STAND_REFRESH_MS));
        }
        timers.push(setInterval(() => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify({ type: "ping" })), 15000));
        if (o.keys) {
          // 앱이 0.5초마다 보내는 "친 횟수"를 흉내 낸다(3초 치고 2초 쉼). 서버가 roster 의 다른 사람에게 넘긴다.
          let tick = 0;
          timers.push(
            setInterval(() => {
              const n = keyBurst(tick++);
              if (n > 0 && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "keys", n }));
            }, 500),
          );
          console.log("입력 신호를 0.5초마다 보냅니다(3초 입력, 2초 쉼).");
        }
      }
    });
  });
}

process.exit(await main());
