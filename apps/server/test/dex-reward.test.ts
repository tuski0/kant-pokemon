import { beforeEach, describe, expect, it } from "vitest";
import type { LoadedGameData, LoadedMoveData } from "@kant/gamedata";
import type { DexResponse, DexRewardResponse, LoginResponse } from "@kant/shared";
import { buildApp } from "../src/app.js";
import { createAccount } from "../src/accounts.js";
import { openDb, runMigrations } from "../src/db/index.js";
import { claimDexReward, DexRewardError, dexFullItems, dexRewards, markCaught } from "../src/dex.js";
import { FAKE_EXPERIENCE } from "./fake-experience.js";

const base = { generation: 1, isLegendary: false, isMythical: false, growth: "medium-fast" as const, evolutionChainId: 1, types: [1], abilities: { normal: [1], hidden: null } };
const stats = { hp: 45, atk: 45, def: 45, spa: 45, spd: 45, spe: 45 };
// 1세대 4종(그중 3번은 환상 종 → 대상 제외, 대상 3종), 2세대 2종
const species = [
  { ...base, id: 1, nameKo: "하나", nameEn: "a", evolvesFromId: null, baseStats: stats },
  { ...base, id: 2, nameKo: "둘", nameEn: "b", evolvesFromId: null, baseStats: stats },
  { ...base, id: 3, nameKo: "셋(환상)", nameEn: "c", isMythical: true, evolvesFromId: null, baseStats: stats },
  { ...base, id: 4, nameKo: "넷", nameEn: "d", evolvesFromId: null, baseStats: stats },
  { ...base, id: 5, nameKo: "다섯", nameEn: "e", generation: 2, evolvesFromId: null, baseStats: stats },
  { ...base, id: 6, nameKo: "여섯", nameEn: "f", generation: 2, evolvesFromId: null, baseStats: stats },
];
const data = {
  species, experience: FAKE_EXPERIENCE, types: [{ id: 1, identifier: "t", nameKo: "노말" }], abilities: [{ id: 1, identifier: "a", nameKo: "특성" }],
  natures: [{ id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }],
  speciesById: new Map(species.map((s) => [s.id, s])), typeById: new Map([[1, { id: 1, identifier: "t", nameKo: "노말" }]]),
  abilityById: new Map([[1, { id: 1, identifier: "a", nameKo: "특성" }]]), natureById: new Map([[1, { id: 1, identifier: "n", nameKo: "성격", increasedStat: null, decreasedStat: null }]]),
} as unknown as LoadedGameData;

let db: ReturnType<typeof openDb>;
let alice: string;
const bag = (acc: string, item: string) => (db.prepare(`SELECT qty FROM player_bag WHERE account_id = ? AND item = ?`).get(acc, item) as { qty: number } | undefined)?.qty ?? 0;
const balance = (acc: string) => (db.prepare(`SELECT input_balance AS b FROM players WHERE id = ?`).get(acc) as { b: number } | undefined)?.b ?? 0;
const claim = (generation: number, stage: string) => claimDexReward(db, data, alice, { generation, stage }, 100);
const status = (fn: () => unknown) => { try { fn(); return 0; } catch (e) { return e instanceof DexRewardError ? e.status : -1; } };

beforeEach(async () => {
  db = openDb(":memory:");
  runMigrations(db);
  await createAccount(db, "alice", "password123", "player", 0);
  alice = (db.prepare(`SELECT id FROM accounts WHERE login_id = 'alice'`).get() as { id: string }).id;
});

describe("도감 세대 완성 보상", () => {
  it("대상은 세대 종에서 환상 종을 뺀 것이고, 잡은 수에 따라 받을 수 있는지가 바뀐다", () => {
    expect(dexRewards(db, data, alice)[0]).toMatchObject({ generation: 1, total: 3, caught: 0, half: { claimable: false }, full: { claimable: false } });
    markCaught(db, alice, 1);
    expect(dexRewards(db, data, alice)[0]!.half.claimable).toBe(false); // 1/3 는 절반 미만
    markCaught(db, alice, 3); // 환상 종은 세지 않는다
    expect(dexRewards(db, data, alice)[0]).toMatchObject({ caught: 1, half: { claimable: false } });
    markCaught(db, alice, 2);
    expect(dexRewards(db, data, alice)[0]).toMatchObject({ caught: 2, half: { claimed: false, claimable: true }, full: { claimable: false } });
    markCaught(db, alice, 4);
    expect(dexRewards(db, data, alice)[0]).toMatchObject({ caught: 3, half: { claimable: true }, full: { claimable: true } });
    expect(dexRewards(db, data, alice)[1]).toMatchObject({ generation: 2, total: 2, caught: 0 });
  });

  it("절반은 입력 2,000회, 완성은 입력 10,000회와 볼을 주고, 같은 단계를 다시 요청해도 한 번만 준다", () => {
    markCaught(db, alice, 1);
    markCaught(db, alice, 2);
    markCaught(db, alice, 4);
    const half = claim(1, "half");
    expect(half).toMatchObject({ alreadyClaimed: false, input: 2000, items: [], balance: 2000 });
    expect(claim(1, "half")).toMatchObject({ alreadyClaimed: true, input: 2000 }); // 재전송
    expect(balance(alice)).toBe(2000);
    const full = claim(1, "full");
    const [item] = dexFullItems();
    expect(full).toMatchObject({ alreadyClaimed: false, input: 10000, balance: 12000, items: [item] });
    expect(bag(alice, item!.item)).toBe(item!.qty);
    claim(1, "full");
    claim(1, "full");
    expect(balance(alice)).toBe(12000);
    expect(bag(alice, item!.item)).toBe(item!.qty);
    expect(dexRewards(db, data, alice)[0]).toMatchObject({ half: { claimed: true, claimable: false }, full: { claimed: true, claimable: false } });
  });

  it("조건 미달이거나 잘못된 요청은 거부하고 아무것도 주지 않는다", () => {
    markCaught(db, alice, 1);
    expect(status(() => claim(1, "half"))).toBe(409);
    markCaught(db, alice, 2);
    expect(status(() => claim(1, "full"))).toBe(409);
    expect(status(() => claim(2, "half"))).toBe(409);
    expect(status(() => claim(0, "half"))).toBe(400);
    expect(status(() => claim(6, "half"))).toBe(400);
    expect(status(() => claim(1, "all"))).toBe(400);
    expect(status(() => claimDexReward(db, data, alice, null))).toBe(400);
    expect(balance(alice)).toBe(0);
    expect(db.prepare(`SELECT COUNT(*) AS n FROM dex_rewards`).get()).toEqual({ n: 0 });
  });

  it("마스터볼이 게임에 없으면 가장 비싼 상점 볼 10개를 준다", () => {
    expect(dexFullItems()).toEqual([{ item: "ultra-ball", nameKo: "하이퍼볼", qty: 10 }]);
  });
});

describe("GET /pokedex · POST /pokedex/reward 라우트", () => {
  const moveData = { moves: [], learnsets: {}, typeChart: {}, baseExp: {}, moveById: new Map() } as unknown as LoadedMoveData;
  it("도감에 세대별 보상 상태가 오고, 받기는 로그인이 필요하며 두 번 요청해도 한 번만 준다", async () => {
    const app = buildApp(db, { gameData: data, moveData });
    expect([401, 403]).toContain((await app.inject({ method: "POST", url: "/pokedex/reward", payload: { generation: 1, stage: "half" } })).statusCode);
    const token = ((await app.inject({ method: "POST", url: "/auth/login", payload: { loginId: "alice", password: "password123" } })).json() as LoginResponse).token;
    const headers = { authorization: `Bearer ${token}` };
    const post = (payload: unknown) => app.inject({ method: "POST", url: "/pokedex/reward", headers, payload: payload as object });
    expect((await post({ generation: 1, stage: "half" })).statusCode).toBe(409);
    markCaught(db, alice, 1);
    markCaught(db, alice, 2);
    const dex = (await app.inject({ method: "GET", url: "/pokedex", headers })).json() as DexResponse;
    expect(dex.rewards![0]).toMatchObject({ generation: 1, total: 3, caught: 2, half: { claimable: true } });
    const r1 = await post({ generation: 1, stage: "half" });
    expect(r1.statusCode).toBe(200);
    expect((r1.json() as DexRewardResponse).alreadyClaimed).toBe(false);
    const r2 = await post({ generation: 1, stage: "half" });
    expect(r2.statusCode).toBe(200);
    expect((r2.json() as DexRewardResponse).alreadyClaimed).toBe(true);
    expect(balance(alice)).toBe(2000);
    expect((await post({ generation: "1", stage: "half" })).statusCode).toBe(400);
    await app.close();
  });
});
