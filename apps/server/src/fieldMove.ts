import type Database from "better-sqlite3";
import type { FieldMoveResponse } from "@kant/shared";
import type { LoadedGameData } from "@kant/gamedata";
import { partyMoveUserSpecies } from "./fly.js";

export class FieldMoveError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

/** 필드 기술 이름 -> 기술 번호(PokéAPI). 괴력·폭포오르기 등은 나중에 여기에 더한다. 바위깨기의 꼬마돌 만남은 호출하는 쪽(app.ts, rockSmash.ts)이 굴린다. */
export const FIELD_MOVE_IDS: Record<string, number> = {
  cut: 15, // 풀베기
  surf: 57, // 파도타기
  rock: 249, // 바위깨기(2026-11-25, 비전머신 hm-rock-smash 는 도라지 관장 팔콘 보상)
  strength: 70, // 괴력(큰 바위를 한 칸 민다, 비전머신 hm-strength 는 팔콘 보상)
  waterfall: 127, // 폭포오르기(2026-11-26, 비전머신 hm-waterfall 은 팔콘 보상에 더했다)
  rockclimb: 431, // 암벽오르기(2026-12-10, 비전머신 hm-rock-climb 은 팔콘 보상에 더했다, 위치는 app.ts 가 rockClimb.ts 로 확인)
};

/** 조건을 확인하고 쓸 포켓몬을 알려 준다(뱃지 1개 이상 + 파티에 그 기술을 아는 포켓몬). 상태는 저장하지 않는다. 대전·교환 중 확인은 호출한 쪽이 한다. */
export function fieldMove(db: Database.Database, data: LoadedGameData, accountId: string, moveRaw: unknown): FieldMoveResponse {
  const moveId = typeof moveRaw === "string" && Object.hasOwn(FIELD_MOVE_IDS, moveRaw) ? FIELD_MOVE_IDS[moveRaw]! : null;
  if (moveId === null) throw new FieldMoveError(400, "invalid_move");
  if (db.prepare(`SELECT 1 FROM wild_battles WHERE account_id = ?`).get(accountId)) throw new FieldMoveError(409, "battle_active");
  if (!db.prepare(`SELECT 1 FROM badges WHERE account_id = ? LIMIT 1`).get(accountId)) throw new FieldMoveError(403, "no_badge");
  const species = partyMoveUserSpecies(db, accountId, moveId);
  if (species === null) throw new FieldMoveError(403, "no_move_pokemon");
  return { ok: true, byNameKo: data.speciesById.get(species)?.nameKo ?? "?" };
}
