import type Database from "better-sqlite3";
import { BOX_SIZE, MAX_BOX_COUNT, PARTY_SIZE, type CreaturePlace } from "@kant/shared";

/** 파티·박스 규칙 위반. status 는 HTTP 상태. */
export class PartyError extends Error {
  constructor(
    public readonly code: "invalid_request" | "creature_not_found" | "invalid_slot" | "party_min" | "storage_full",
    public readonly status: number,
  ) {
    super(code);
  }
}

interface PlaceRow {
  id: string;
  party_slot: number | null;
  box_no: number | null;
  box_slot: number | null;
}
interface Place {
  party_slot: number | null;
  box_no: number | null;
  box_slot: number | null;
}

const rowsOf = (db: Database.Database, accountId: string) =>
  db.prepare(`SELECT id, party_slot, box_no, box_slot FROM creatures WHERE account_id = ?`).all(accountId) as PlaceRow[];

const setPlace = (db: Database.Database, id: string, p: Place) =>
  db.prepare(`UPDATE creatures SET party_slot = ?, box_no = ?, box_slot = ? WHERE id = ?`).run(p.party_slot, p.box_no, p.box_slot, id);

const placeOf = (r: PlaceRow): Place => ({ party_slot: r.party_slot, box_no: r.box_no, box_slot: r.box_slot });
const clear: Place = { party_slot: null, box_no: null, box_slot: null };
const inPartyAt = (slot: number): Place => ({ party_slot: slot, box_no: null, box_slot: null });

/**
 * 보이는 대표(2026-12-14): 파티 1번부터 차례로 보아 체력이 0 보다 큰(cur_hp NULL = 가득) 첫 포켓몬, 모두 기절이면 1번.
 * 플로팅 대표 창·필드 데리고 걷기·친구들 roster 가 이 값을 쓴다. 파티 순서는 바꾸지 않는다. 파티가 비면 null.
 * 체력은 저장된 값에서 그때그때 계산하므로 회복·전투 종료 뒤에 따로 갱신할 필요가 없다.
 */
export function visibleRepresentativeId(db: Database.Database, accountId: string): string | null {
  const party = db
    .prepare(`SELECT id, cur_hp FROM creatures WHERE account_id = ? AND party_slot IS NOT NULL ORDER BY party_slot`)
    .all(accountId) as { id: string; cur_hp: number | null }[];
  return (party.find((r) => r.cur_hp === null || r.cur_hp > 0) ?? party[0])?.id ?? null;
}

/** players.representative_creature_id 를 보이는 대표에 맞춘다(옛 열을 읽는 곳을 위한 사본). */
function syncRepresentative(db: Database.Database, accountId: string): void {
  db.prepare(`UPDATE players SET representative_creature_id = ? WHERE id = ?`).run(visibleRepresentativeId(db, accountId), accountId);
}

/** 새 개체의 위치 배정: 파티 빈칸이면 파티 끝, 아니면 번호가 가장 작은 박스의 첫 빈칸. 호출자의 트랜잭션 안에서 쓴다. */
export function placeNewCreature(db: Database.Database, accountId: string, creatureId: string): void {
  const rows = rowsOf(db, accountId).filter((r) => r.id !== creatureId);
  const partyCount = rows.filter((r) => r.party_slot !== null).length;
  if (partyCount < PARTY_SIZE) {
    setPlace(db, creatureId, inPartyAt(partyCount));
  } else {
    const used = new Set(rows.filter((r) => r.box_no !== null).map((r) => (r.box_no! - 1) * BOX_SIZE + r.box_slot!));
    let idx = 0;
    while (used.has(idx)) idx++;
    const box = 1 + Math.floor(idx / BOX_SIZE);
    if (box > MAX_BOX_COUNT) throw new PartyError("storage_full", 409);
    setPlace(db, creatureId, { party_slot: null, box_no: box, box_slot: idx % BOX_SIZE });
  }
  syncRepresentative(db, accountId);
}

function validateTo(to: unknown): CreaturePlace {
  const t = (to ?? {}) as { kind?: unknown; box?: unknown; slot?: unknown };
  const isInt = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v);
  if (t.kind === "party" && isInt(t.slot) && t.slot >= 0 && t.slot < PARTY_SIZE) return { kind: "party", slot: t.slot };
  if (t.kind === "box" && isInt(t.box) && t.box >= 1 && t.box <= MAX_BOX_COUNT && isInt(t.slot) && t.slot >= 0 && t.slot < BOX_SIZE)
    return { kind: "box", box: t.box, slot: t.slot };
  throw new PartyError("invalid_request", 400);
}

function swap(db: Database.Database, a: PlaceRow, b: PlaceRow): void {
  const pa = placeOf(a);
  const pb = placeOf(b);
  setPlace(db, a.id, clear);
  setPlace(db, b.id, clear);
  setPlace(db, a.id, pb);
  setPlace(db, b.id, pa);
}

/** 파티 빈틈을 앞으로 당긴다. */
function compactParty(db: Database.Database, accountId: string): void {
  const party = rowsOf(db, accountId)
    .filter((r) => r.party_slot !== null)
    .sort((x, y) => x.party_slot! - y.party_slot!);
  party.forEach((r, i) => {
    if (r.party_slot !== i) setPlace(db, r.id, inPartyAt(i));
  });
}

/**
 * 이동. 목표가 비었으면 이동, 차 있으면 교환. 이미 그 자리에 있으면 그대로 성공(재전송 안전).
 * 파티 목표 칸이 파티 끝 이후이면 박스 출신만 파티 끝에 붙는다. 파티가 0마리가 되는 이동은 거절한다.
 */
export function moveCreature(db: Database.Database, accountId: string, creatureId: unknown, toRaw: unknown): void {
  if (typeof creatureId !== "string" || creatureId.length < 1 || creatureId.length > 64) throw new PartyError("invalid_request", 400);
  const to = validateTo(toRaw);
  db.transaction(() => {
    const rows = rowsOf(db, accountId);
    const mover = rows.find((r) => r.id === creatureId);
    if (!mover) throw new PartyError("creature_not_found", 404);
    const partyCount = rows.filter((r) => r.party_slot !== null).length;
    const inParty = mover.party_slot !== null;

    if (to.kind === "party") {
      if (mover.party_slot === to.slot) return;
      const occupant = rows.find((r) => r.party_slot === to.slot);
      if (occupant) swap(db, mover, occupant);
      else if (inParty) throw new PartyError("invalid_slot", 400); // 파티 안에서 빈칸으로는 못 옮긴다(빈틈 금지).
      else setPlace(db, mover.id, inPartyAt(partyCount));
    } else {
      if (mover.box_no === to.box && mover.box_slot === to.slot) return;
      const occupant = rows.find((r) => r.box_no === to.box && r.box_slot === to.slot);
      if (occupant) swap(db, mover, occupant);
      else {
        if (inParty && partyCount <= 1) throw new PartyError("party_min", 409);
        setPlace(db, mover.id, { party_slot: null, box_no: to.box, box_slot: to.slot });
        if (inParty) compactParty(db, accountId);
      }
    }
    syncRepresentative(db, accountId);
  })();
}

/** 대표로 지정 = 파티 0번으로. 파티에 있으면 0번과 교환, 박스에 있으면 파티에 자리가 있을 때 맨 앞에 끼우고(나머지 한 칸씩 뒤로), 찼으면 0번과 자리 교환. */
export function setRepresentative(db: Database.Database, accountId: string, creatureId: unknown): void {
  if (typeof creatureId !== "string" || creatureId.length < 1 || creatureId.length > 64) throw new PartyError("invalid_request", 400);
  db.transaction(() => {
    const rows = rowsOf(db, accountId);
    const mover = rows.find((r) => r.id === creatureId);
    if (!mover) throw new PartyError("creature_not_found", 404);
    if (mover.party_slot === 0) return;
    const party = rows.filter((r) => r.party_slot !== null).sort((x, y) => x.party_slot! - y.party_slot!);
    if (mover.party_slot !== null || party.length >= PARTY_SIZE) {
      swap(db, mover, party[0]!);
    } else {
      setPlace(db, mover.id, clear);
      for (let i = party.length - 1; i >= 0; i--) setPlace(db, party[i]!.id, inPartyAt(i + 1));
      setPlace(db, mover.id, inPartyAt(0));
    }
    syncRepresentative(db, accountId);
  })();
}

export interface Layout {
  party: string[];
  boxes: { box: number; slots: (string | null)[] }[];
}

/** 현재 위치. 박스는 1부터 연속으로, 마지막 박스가 가득 차 있으면 빈 박스 하나를 더 보여 준다. */
export function getLayout(db: Database.Database, accountId: string): Layout {
  const rows = rowsOf(db, accountId);
  const party = rows
    .filter((r) => r.party_slot !== null)
    .sort((x, y) => x.party_slot! - y.party_slot!)
    .map((r) => r.id);
  const inBox = rows.filter((r) => r.box_no !== null);
  let count = Math.max(1, ...inBox.map((r) => r.box_no!));
  if (inBox.filter((r) => r.box_no === count).length >= BOX_SIZE && count < MAX_BOX_COUNT) count++;
  const boxes = Array.from({ length: count }, (_, i) => ({ box: i + 1, slots: Array<string | null>(BOX_SIZE).fill(null) }));
  for (const r of inBox) boxes[r.box_no! - 1]!.slots[r.box_slot!] = r.id;
  return { party, boxes };
}
