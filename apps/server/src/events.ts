import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import type { LoadedGameData } from "@kant/gamedata";
import { EVENT_GIFTS, EVENT_NPC_LOCAL, EVENT_RANGE, SHOP_ITEMS, STARTER_LEVEL, eventAt, kstYear, type EventGiftResponse, type EventKind } from "@kant/shared";
import { insertCreature, type RandomInt } from "./starter.js";
import { WildError } from "./wild.js";

/** 이벤트 NPC 가 서는 월드 칸(world.json 의 plaza 지도 위치 + 지도 안쪽 좌표). world.json 이 없으면 null(위치 확인을 건너뛴다). */
export function loadEventNpcCell(fieldDir: string | null): { x: number; y: number } | null {
  if (!fieldDir) return null;
  try {
    const f = path.join(fieldDir, "world.json");
    if (!fs.existsSync(f)) return null;
    const j = JSON.parse(fs.readFileSync(f, "utf8")) as { maps?: { id: string; x: number; y: number }[] };
    const m = j.maps?.find((mm) => mm.id === "plaza");
    return m && Number.isInteger(m.x) && Number.isInteger(m.y) ? { x: m.x + EVENT_NPC_LOCAL.x, y: m.y + EVENT_NPC_LOCAL.y } : null;
  } catch {
    return null;
  }
}

/** 지금 열린 이벤트. 시험용 고정값(KANT_FORCE_EVENT)이 있으면 그것. */
export const currentEvent = (nowMs: number, forced?: EventKind | null): EventKind | null => forced ?? eventAt(nowMs);

/**
 * 이벤트 선물 받기: 기간 안에서 계정당 해마다 한 번. 받음 기록(PRIMARY KEY 계정·키·해)과 지급(포켓몬·알·가방)이 한 트랜잭션이라
 * 재전송해도 두 번 주지 않는다. 이미 받았으면 `already: true` 로 인사만. 기간 밖 409 no_event, NPC 에서 멀면 400 too_far.
 */
export function claimEventGift(
  db: Database.Database,
  data: LoadedGameData | null,
  rng: RandomInt,
  accountId: string,
  pos: { x: number; y: number } | null,
  npc: { x: number; y: number } | null,
  nowMs: number,
  forced?: EventKind | null,
): EventGiftResponse {
  const event = currentEvent(nowMs, forced);
  if (!event) throw new WildError(409, "no_event");
  if (npc && (!pos || Math.abs(pos.x - npc.x) + Math.abs(pos.y - npc.y) > EVENT_RANGE)) throw new WildError(400, "too_far");
  const year = kstYear(nowMs);
  const gift = EVENT_GIFTS[event];
  return db.transaction((): EventGiftResponse => {
    if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new WildError(409, "battle_active");
    const first = db.prepare(`INSERT OR IGNORE INTO event_gifts (account_id, event, year, claimed_at_ms) VALUES (?, ?, ?, ?)`).run(accountId, gift.claim, year, nowMs).changes === 1;
    if (!first) return { ok: true, event, already: true };

    if (gift.item) {
      const qty = gift.qty ?? 1;
      db.prepare(`INSERT INTO player_bag (account_id, item, qty) VALUES (?, ?, ?) ON CONFLICT(account_id, item) DO UPDATE SET qty = qty + excluded.qty`).run(accountId, gift.item, qty);
      return { ok: true, event, already: false, item: gift.item, nameKo: SHOP_ITEMS.find((i) => i.id === gift.item)?.nameKo ?? gift.item, qty };
    }

    // 전설·환상은 서로 다른 종을 뽑는다. 던지면 받음 기록까지 롤백된다.
    if (!data) throw new WildError(503, "no_game_data");
    const pool = [...data.eggCandidates];
    const names: string[] = [];
    for (let i = 0; i < (gift.legends ?? 0) && pool.length > 0; i++) {
      const [speciesId] = pool.splice(rng(pool.length), 1);
      insertCreature(db, data, accountId, speciesId!, "box", rng, nowMs, STARTER_LEVEL, true);
      names.push(`이로치 ${data.speciesById.get(speciesId!)!.nameKo}`);
    }
    const eggs = gift.anyEggs ?? 0;
    db.prepare(`INSERT OR IGNORE INTO players (id, input_balance, last_input_sync_ms) VALUES (?, 0, ?)`).run(accountId, nowMs);
    db.prepare(`UPDATE players SET eggs = eggs + ?, any_eggs = any_eggs + ? WHERE id = ?`).run(eggs, eggs, accountId);
    // 설치된 앱은 `${nameKo} ${qty}개 받았다!` 로 보여 준다 — 앱을 갱신하지 않아도 말이 되게 한 줄로 만든다.
    return { ok: true, event, already: false, nameKo: `${names.join("·")}(Lv.${STARTER_LEVEL}), 모든 포켓몬이 나오는 이로치 알`, qty: eggs };
  })();
}
