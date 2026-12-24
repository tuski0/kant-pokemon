import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { EggHatchResponse, LoginResponse } from "@kant/shared";
import { loadGameData, type LoadedGameData, type SpeciesData } from "@kant/gamedata";
import { computeCandidates } from "../../../packages/gamedata/src/build.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";
import { buildApp, type BuiltApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { insertCreature } from "../src/starter.js";

/** 1~6: 일반(1세대), 7·8·9: 1세대 전설 첫 단계, 10: 9의 진화형(전설), 11: 2세대 전설(아직 안 열림). */
function fakeData(): LoadedGameData {
  const species: SpeciesData[] = Array.from({ length: 11 }, (_, i) => ({
    id: i + 1,
    nameKo: `가짜종${i + 1}`,
    nameEn: `fake${i + 1}`,
    generation: i === 10 ? 2 : 1,
    isLegendary: i >= 6,
    isMythical: false,
    growth: "medium-fast" as const,
    evolvesFromId: i === 9 ? 9 : null,
    evolutionChainId: i + 1,
    types: [1],
    baseStats: { hp: 1, atk: 1, def: 1, spa: 1, spd: 1, spe: 1 },
    abilities: { normal: [1], hidden: null },
  }));
  const types = [{ id: 1, identifier: "t1", nameKo: "가짜타입" }];
  const abilities = [{ id: 1, identifier: "a1", nameKo: "가짜특성" }];
  const natures = Array.from({ length: 25 }, (_, i) => ({ id: i + 1, identifier: `n${i + 1}`, nameKo: `성격${i + 1}`, increasedStat: null, decreasedStat: null }));
  return {
    source: { repo: "fake", ref: "fake", generatedAt: "2026-01-01" },
    species,
    experience: FAKE_EXPERIENCE,
    types,
    abilities,
    natures,
    starters: Array.from({ length: 9 }, (_, g) => [g * 3 + 1, g * 3 + 2, g * 3 + 3] as [number, number, number]),
    towns: [{ generation: 1, identifier: "town1", nameKo: "가짜마을1" }],
    townCandidates: { "1": [1, 2, 3] } as Record<string, number[]>,
    eggCandidates: computeCandidates(species, 1).eggCandidates,
    review: [],
    speciesById: new Map(species.map((s) => [s.id, s])),
    typeById: new Map(types.map((x) => [x.id, x])),
    abilityById: new Map(abilities.map((x) => [x.id, x])),
    natureById: new Map(natures.map((x) => [x.id, x])),
  };
}

let db: ReturnType<typeof openDb>;
let data: LoadedGameData;
let pick = 0;
let shiny = false;
const apps: BuiltApp[] = [];
/** 이로치 판정(100)은 shiny 로, 나머지는 pick(후보 위치)으로 고정한다. */
const rng = (n: number) => (n === 100 ? (shiny ? 0 : 50) : Math.min(pick, n - 1));
const auth = (t: string) => ({ authorization: `Bearer ${t}` });

beforeEach(() => {
  db = openDb(":memory:");
  runMigrations(db);
  data = fakeData();
  pick = 0;
  shiny = false;
});
afterEach(async () => {
  for (const a of apps.splice(0)) await a.close().catch(() => {});
});

async function setup(opts: { balance?: number; eggs?: number } = {}) {
  const { balance = 2500, eggs = 1 } = opts;
  const app = buildApp(db, { gameData: data, rng, wsAuthTimeoutMs: 60_000, wsPingIntervalMs: 600_000 });
  apps.push(app);
  const created = await createAccount(db, "alice", "password123", "player");
  db.prepare(`INSERT INTO players (id, input_balance, last_input_sync_ms, trainer, trainer_name, trainer_name_key) SELECT id, 0, 0, 'lucas', login_id, lower(login_id) FROM accounts WHERE login_id = ? ON CONFLICT(id) DO UPDATE SET trainer = 'lucas', trainer_name = excluded.trainer_name, trainer_name_key = excluded.trainer_name_key`).run("alice");
  const id = created.ok ? created.account.id : "";
  const token = ((await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse).token;
  const offer = (await app.inject({ method: "GET", url: "/starter", headers: auth(token) })).json() as { candidates: { speciesId: number }[] };
  await app.inject({ method: "POST", url: "/starter/choose", headers: auth(token), payload: { speciesId: offer.candidates[0]!.speciesId } });
  db.prepare(`UPDATE players SET input_balance = ?, eggs = ? WHERE id = ?`).run(balance, eggs, id);
  return { app, token, id };
}
const hatch = (app: BuiltApp, token: string, requestId: string | null = "h1") =>
  app.inject({ method: "POST", url: "/egg/hatch", headers: auth(token), payload: requestId === null ? {} : { requestId } });
const count = (id: string) => (db.prepare(`SELECT COUNT(*) AS c FROM creatures WHERE account_id = ?`).get(id) as { c: number }).c;
const player = (id: string) => db.prepare(`SELECT input_balance AS b, eggs AS e FROM players WHERE id = ?`).get(id) as { b: number; e: number };
const own = (id: string, speciesId: number) => insertCreature(db, data, id, speciesId, "box", rng, 1, 2);

describe("알 후보", () => {
  it("열린 세대의 전설·환상 중 진화 계열 첫 단계만(가짜 데이터: 7·8·9)", () => {
    expect(data.eggCandidates).toEqual([7, 8, 9]);
  });

  const real = fileURLToPath(new URL("../../../data/generated/gamedata.json", import.meta.url));
  it.skipIf(!existsSync(real))("실제 데이터의 후보(5세대까지)는 전설·환상 진화 계열 첫 단계 1~5세대 48종(6세대 이후 없음)", () => {
    const g = loadGameData(real);
    const c = g.eggCandidates;
    expect(c).toHaveLength(48);
    expect(c.every((id) => id <= 649)).toBe(true);
    // 1세대 5종(프리져·썬더·파이어·뮤츠·뮤)과 2세대 6종(라이코·앤테이·스이쿤·루기아·칠색조·세레비)은 그대로
    for (const id of [144, 145, 146, 150, 151, 243, 244, 245, 249, 250, 251]) expect(c).toContain(id);
    for (const id of [377, 384, 386, 483, 487, 493, 643, 644, 646, 649]) expect(c).toContain(id); // 3~5세대 전설(레지락·레쿠쟈·테오키스·디아루가·기라티나·아르세우스·레시람·제크로무·큐레무·게노세크트)
    expect(c.every((id) => g.speciesById.get(id)!.isLegendary || g.speciesById.get(id)!.isMythical)).toBe(true);
  });
});

describe("POST /egg/hatch", () => {
  it("정상 부화: 알 -1·입력 -2,000, Lv.1 전설 지급(acquiredVia egg), 도감 기록", async () => {
    const { app, token, id } = await setup();
    const r = await hatch(app, token);
    expect(r.statusCode).toBe(200);
    const b = r.json() as EggHatchResponse;
    expect(b).toMatchObject({ inputBalance: 500, eggs: 0 });
    expect(b.creature).toMatchObject({ speciesId: 7, level: 1, exp: 1, acquiredVia: "egg" });
    expect(player(id)).toEqual({ b: 500, e: 0 });
    expect(count(id)).toBe(2);
    expect(db.prepare(`SELECT caught_at_ms IS NOT NULL AS c FROM pokedex WHERE account_id = ? AND species_id = 7`).get(id)).toEqual({ c: 1 });
    // 파티에 자리가 있으면 파티로 들어간다.
    const list = (await app.inject({ method: "GET", url: "/creatures", headers: auth(token) })).json() as { party: string[] };
    expect(list.party).toContain(b.creature.id);
  });

  it("알이 2개면 하나만 줄고, 입력 잔액이 정확히 2,000 이어도 부화한다", async () => {
    const { app, token, id } = await setup({ balance: 2000, eggs: 2 });
    const b = (await hatch(app, token)).json() as EggHatchResponse;
    expect(b).toMatchObject({ inputBalance: 0, eggs: 1 });
    expect(player(id)).toEqual({ b: 0, e: 1 });
  });

  it("잔액 1,999 면 400 not_enough_input, 아무것도 바뀌지 않는다", async () => {
    const { app, token, id } = await setup({ balance: 1999 });
    const r = await hatch(app, token);
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ error: "not_enough_input", inputBalance: 1999 });
    expect(player(id)).toEqual({ b: 1999, e: 1 });
    expect(count(id)).toBe(1);
    expect(db.prepare(`SELECT COUNT(*) AS c FROM egg_hatches`).get()).toEqual({ c: 0 });
  });

  it("알이 없으면 409 no_egg, 아무것도 바뀌지 않는다", async () => {
    const { app, token, id } = await setup({ eggs: 0 });
    const r = await hatch(app, token);
    expect(r.statusCode).toBe(409);
    expect(r.json()).toEqual({ error: "no_egg" });
    expect(player(id)).toEqual({ b: 2500, e: 0 });
    expect(count(id)).toBe(1);
  });

  it("requestId 가 없거나 비면 400 invalid_request", async () => {
    const { app, token } = await setup();
    expect((await hatch(app, token, null)).statusCode).toBe(400);
    expect((await hatch(app, token, "")).statusCode).toBe(400);
  });

  it("같은 requestId 재전송은 처음 결과를 그대로 돌려주고 한 번만 차감·지급한다", async () => {
    const { app, token, id } = await setup({ balance: 5000, eggs: 3 });
    const a = (await hatch(app, token, "same")).json() as EggHatchResponse;
    pick = 2; // 다시 추첨했다면 다른 종이 나왔을 것
    const b = (await hatch(app, token, "same")).json() as EggHatchResponse;
    expect(b).toEqual(a);
    expect(player(id)).toEqual({ b: 3000, e: 2 });
    expect(count(id)).toBe(2);
    // 다른 requestId 는 새 부화
    const c = (await hatch(app, token, "other")).json() as EggHatchResponse;
    expect(c.creature.id).not.toBe(a.creature.id);
    expect(player(id)).toEqual({ b: 1000, e: 1 });
  });

  it("안 가진 종이 남아 있으면 그중에서만 뽑는다(균등: 난수 위치)", async () => {
    const { app, token, id } = await setup({ balance: 9000, eggs: 3 });
    own(id, 7);
    own(id, 8);
    for (const p of [0, 1]) {
      pick = p;
      db.prepare(`DELETE FROM creatures WHERE account_id = ? AND species_id = 9`).run(id);
      const b = (await hatch(app, token, `fresh${p}`)).json() as EggHatchResponse;
      expect(b.creature.speciesId).toBe(9); // 안 가진 종이 9 하나뿐이라 난수 위치와 상관없이 9
      db.prepare(`DELETE FROM creatures WHERE id = ?`).run(b.creature.id);
    }
  });

  it("후보를 전부 가졌으면 전체 후보에서 뽑는다", async () => {
    const { app, token, id } = await setup();
    own(id, 7);
    own(id, 8);
    own(id, 9);
    pick = 1;
    const b = (await hatch(app, token)).json() as EggHatchResponse;
    expect(b.creature.speciesId).toBe(8);
    expect(player(id)).toEqual({ b: 500, e: 0 });
  });

  it("이로치 1/100: 추첨에 걸리면 이로치로 나오고 도감에도 이로치로 기록된다", async () => {
    shiny = true;
    const { app, token, id } = await setup();
    const b = (await hatch(app, token)).json() as EggHatchResponse;
    expect(b.creature.shiny).toBe(true);
    expect(db.prepare(`SELECT shiny_caught_at_ms IS NOT NULL AS s FROM pokedex WHERE account_id = ? AND species_id = ?`).get(id, b.creature.speciesId)).toEqual({ s: 1 });
  });

  it("파티가 가득 차 있으면 박스로 들어간다", async () => {
    const { app, token, id } = await setup();
    for (let i = 0; i < 5; i++) own(id, 1);
    const before = (await app.inject({ method: "GET", url: "/creatures", headers: auth(token) })).json() as { party: string[]; boxes: { slots: (string | null)[] }[] };
    expect(before.party.length).toBe(6);
    const b = (await hatch(app, token)).json() as EggHatchResponse;
    const after = (await app.inject({ method: "GET", url: "/creatures", headers: auth(token) })).json() as { party: string[]; boxes: { slots: (string | null)[] }[] };
    expect(after.party).not.toContain(b.creature.id);
    expect(after.boxes.flatMap((x) => x.slots)).toContain(b.creature.id);
  });

  it("로그인 없이는 401", async () => {
    const { app } = await setup();
    const r = await app.inject({ method: "POST", url: "/egg/hatch", payload: { requestId: "x" } });
    expect(r.statusCode).toBe(401);
  });
});


describe("이로치 확정 알(이스터에그 ④ 보물찾기)", () => {
  it("shiny_eggs 가 있으면 추첨이 실패해도(shiny=false) 이로치로 부화하고 하나만 줄어든다. 다음 알은 보통 추첨", async () => {
    const { app, token, id } = await setup({ balance: 5000, eggs: 2 });
    db.prepare(`UPDATE players SET shiny_eggs = 1 WHERE id = ?`).run(id);
    const a = (await hatch(app, token, "s1")).json() as EggHatchResponse;
    expect(a.creature.shiny).toBe(true);
    expect(db.prepare(`SELECT shiny_eggs AS s, eggs AS e FROM players WHERE id = ?`).get(id)).toEqual({ s: 0, e: 1 });
    const b = (await hatch(app, token, "s2")).json() as EggHatchResponse;
    expect(b.creature.shiny).toBeFalsy();
  });
});

describe("전체 알(크리스마스 선물)", () => {
  const eggs = (id: string) => db.prepare(`SELECT eggs AS e, shiny_eggs AS s, any_eggs AS a FROM players WHERE id = ?`).get(id) as { e: number; s: number; a: number };

  it("보통 알보다 먼저 쓰고, 전설이 아닌 종·진화체까지 후보이며 항상 이로치", async () => {
    const { app, token, id } = await setup({ balance: 9000, eggs: 3 });
    db.prepare(`UPDATE players SET any_eggs = 1, shiny_eggs = 1 WHERE id = ?`).run(id);
    pick = 9; // 전체 후보(1~11) 중 안 가진 종의 10번째 = 전설 후보(7·8·9)에는 없는 종
    const a = (await hatch(app, token, "any")).json() as EggHatchResponse;
    expect(data.eggCandidates).not.toContain(a.creature.speciesId);
    expect(a.creature).toMatchObject({ level: 1, shiny: true, acquiredVia: "egg" });
    expect(eggs(id)).toEqual({ e: 2, s: 1, a: 0 });
    // 다음은 보물찾기 이로치 알: 전설 후보에서
    pick = 0;
    const b = (await hatch(app, token, "legend")).json() as EggHatchResponse;
    expect(b.creature).toMatchObject({ speciesId: 7, shiny: true });
    expect(eggs(id)).toEqual({ e: 1, s: 0, a: 0 });
    // 마지막은 보통 알: 이로치 확률 그대로
    const c = (await hatch(app, token, "plain")).json() as EggHatchResponse;
    expect(c.creature.shiny).toBeFalsy();
    expect(eggs(id)).toEqual({ e: 0, s: 0, a: 0 });
  });
});
