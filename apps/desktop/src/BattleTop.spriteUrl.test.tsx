// @vitest-environment happy-dom
// 회귀: 서버 주소(useServerUrl)가 비동기로 도착하기 전에 전투 그림을 그리면 상대 경로가 실패해
// 그림이 정지 그림(작은 배율) 단계로 넘어가 작게 남았다(연두 31번도로에서 발견).
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { WildBattleView } from "@kant/shared";

const srv = vi.hoisted(() => ({ url: "" }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: () => Promise.resolve({}) }));
vi.mock("./sound", () => ({ sfx: () => {}, playCry: () => {}, startBgm: () => {}, stopBgm: () => {} }));
vi.mock("./hooks", () => ({ useServerUrl: () => srv.url }));

import { BattleTop, startSession } from "./BattleScreen";

const mv = { moveId: 10, identifier: "mv-10", cls: "physical" as const, nameKo: "몸통", typeId: 1, pp: 10, maxPp: 10, power: 40, accuracy: 100 };
const mon = (speciesId: number, nameKo: string) => ({ speciesId, nameKo, level: 5, hp: 20, maxHp: 20, status: null, creatureId: `c${speciesId}`, moves: [mv] });
const view = (): WildBattleView => ({
  turn: 1,
  section: 0,
  player: [mon(58, "가디")],
  active: 0,
  enemy: mon(161, "꼬리선"),
  pending: false,
  balls: [],
  healItems: [],
  result: null,
});

afterEach(() => {
  cleanup();
  srv.url = "";
});

describe("BattleTop 그림 주소", () => {
  it("서버 주소가 아직 없으면 그림을 요청하지 않는다", () => {
    srv.url = "";
    const { container } = render(<BattleTop session={startSession(view())} />);
    expect(container.querySelectorAll("img.bt-spr").length).toBe(0);
  });

  it("서버 주소가 생기면 움직이는 그림(GIF)부터 절대 주소로 요청한다", () => {
    srv.url = "http://x";
    const { container } = render(<BattleTop session={startSession(view())} />);
    const srcs = [...container.querySelectorAll("img.bt-spr")].map((i) => i.getAttribute("src"));
    expect(srcs).toEqual(["http://x/sprites/animated/161.gif", "http://x/sprites/animated/back/58.gif"]);
  });
});
