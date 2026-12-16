// @vitest-environment happy-dom
import { useContext, useState } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { INTERIORS, type InteriorKind } from "@kant/shared";
import { InteriorView } from "./InteriorView";
import { UiContext, type InteriorState } from "./ui";
import { TILE } from "./interiorArt";

vi.mock("./hooks", () => ({ useServerUrl: () => "http://test" }));
vi.mock("./sound", () => ({ sfx: vi.fn() }));
vi.mock("./BattleScreen", () => ({ startSession: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("@tauri-apps/api/core", () => ({
  invoke: async (command: string) => {
    if (command === "trainers_get") return { defeated: Object.values(INTERIORS).flatMap(d => d.npcs.map(n => n.trainerId)) };
    if (command === "alph_puzzles_get") return { solved: [], opened: [] };
    if (command === "pickups_get") return { taken: [] };
    return null;
  },
}));

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// 실내 컴포넌트를 실제 키·프레임 처리기로 실행한다. 서버와 캔버스만 대역이며
// 내부 walk 상태가 아니라 그리기에 넘긴 캐릭터의 발 위치와 방 전환으로 확인한다.
async function enter(kind: InteriorKind) {
  let now = 0, id = 0;
  let hero: number[] = [];
  let foreground = 0;
  let room: InteriorState | null = null;
  const frames = new Map<number, FrameRequestCallback>();
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { frames.set(++id, fn); return id; });
  vi.stubGlobal("cancelAnimationFrame", (n: number) => { frames.delete(n); });
  vi.stubGlobal("Image", class {
    onload?: () => void;
    private path = "";
    set src(src: string) { this.path = src; queueMicrotask(() => this.onload?.()); }
    get src() { return this.path; }
  });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(384);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(288);
  const ctx = {
    setTransform() {}, fillRect() {}, beginPath() {}, ellipse() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {},
    drawImage(img: HTMLImageElement, _sx: number, _sy: number, _sw: number, _sh: number, x: number, y: number) {
      if (img.src.endsWith("hero-ethan-walk.png")) {
        hero = [(x + 24) / TILE - 0.5, (y + 45) / TILE - 1];
        foreground = 0;
      } else if (img.src.includes("/interiors/")) foreground++;
    },
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  function Host() {
    const [interior, setInterior] = useState<InteriorState | null>({ kind, name: kind, door: { x: 0, y: 0 } });
    room = interior;
    return <UiContext.Provider value={{ ...useContext(UiContext), interior, setInterior, trainer: "ethan" }}>
      <InteriorView visible={!!interior} />
    </UiContext.Provider>;
  }
  await act(async () => { render(<Host />); });
  const tick = () => {
    now += 80;
    const callbacks = [...frames.values()];
    frames.clear();
    for (const fn of callbacks) fn(now);
  };
  const at = (key: InteriorKind, x: number, y: number) => expect([room?.kind, ...hero]).toEqual([key, x, y]);
  const walk = async (dir: "Up" | "Down" | "Left" | "Right", steps = 1) => {
    for (let i = 0; i < steps; i++) {
      await act(async () => {
        const code = "Arrow" + dir;
        window.dispatchEvent(new KeyboardEvent("keydown", { code }));
        tick(); tick();
        window.dispatchEvent(new KeyboardEvent("keyup", { code }));
        tick(); tick(); tick();
      });
      // 층을 바꿨다면 새 방의 초기 위치를 그리는 프레임이다.
      await act(async () => { tick(); });
    }
  };
  await act(async () => { tick(); });
  at(kind, INTERIORS[kind].spawn.x, INTERIORS[kind].spawn.y);
  return { walk, at, frontPieces: () => foreground };
}

it("리그 로비 서쪽 두 줄 계단을 오르내리고 난간 대신 중앙 계단을 거쳐 일목의 방에 왕복한다", async () => {
  const { walk, at, frontPieces } = await enter("leagueLobby");
  await walk("Left", 9);
  await walk("Up", 3);
  await walk("Right"); at("leagueLobby", 1, 16); // 옆 난간
  await walk("Up", 5); at("leagueLobby", 1, 11);
  await walk("Left"); await walk("Down", 8); at("leagueLobby", 0, 19);
  await walk("Down"); at("leagueLobby", 0, 19); // 잘린 모서리
  await walk("Up", 8); await walk("Right", 5);
  await walk("Down"); at("leagueLobby", 5, 11); // 난간 아래 카운터로 내려갈 수 없다
  expect(frontPieces()).toBe(2); // 좌우 난간은 주인공을 그린 뒤에 표시
  await walk("Right", 5); await walk("Up", 9); at("leagueWill", 7, 19);
  await walk("Down"); at("leagueLobby", 10, 3);
  await walk("Down", 16); await walk("Right", 8); at("leagueLobby", 17, 19);
  await walk("Up"); await walk("Right", 3);
  await walk("Down"); at("leagueLobby", 20, 18); // 미연결 에스컬레이터
  await walk("Up", 5); at("leagueLobby", 20, 14); // 상점 옆 바닥과 북쪽 벽
});

it("알프에서 돌판 바로 앞까지 가되 왼쪽 잔돌과 돌판 위로 올라가지 않는다", async () => {
  const { walk, at } = await enter("alphPuzzle");
  await walk("Up", 6); at("alphPuzzle", 5, 7);
  await walk("Left"); at("alphPuzzle", 5, 7);
  await walk("Up"); at("alphPuzzle", 5, 7);
  await walk("Down"); await walk("Left"); await walk("Up"); at("alphPuzzle", 4, 8);
});

it("새싹탑 2층 양옆 구멍 사이를 지나 3층 사다리를 왕복한다", async () => {
  const { walk, at } = await enter("sprout2");
  await walk("Down", 3); await walk("Right"); at("sprout2", 6, 12);
  await walk("Down", 3); await walk("Right", 4); await walk("Down"); at("sprout3", 10, 16);
  await walk("Down"); at("sprout2", 10, 15);
  await walk("Right", 5); await walk("Up", 3); await walk("Left"); at("sprout2", 15, 12);
  await walk("Up", 3); at("sprout2", 15, 9);
});

it("도라지 아카데미에서 책장과 냉장고 사이 통로를 걸을 수 있지만 냉장고를 뚫을 수는 없다", async () => {
  const { walk, at, frontPieces } = await enter("academy");
  await walk("Right", 6); await walk("Up", 5); await walk("Right", 3);
  await walk("Down"); at("academy", 14, 3);
  expect(frontPieces()).toBe(1); // 냉장고 윗면이 발보다 앞에 온다
  await walk("Left"); await walk("Down"); at("academy", 13, 3);
});

it("금빛 백화점 1~3층 계단을 왕복하고 진열대 앞에서 멈춘다", async () => {
  const { walk, at } = await enter("deptStore1");
  await walk("Up", 2); await walk("Right", 4); await walk("Down"); at("deptStore1", 9, 5);
  await walk("Up", 2); await walk("Right"); at("deptStore2", 9, 5);
  await walk("Up", 2); await walk("Right"); at("deptStore3", 9, 5);
  await walk("Right"); at("deptStore2", 9, 3);
  await walk("Down", 2); await walk("Right"); at("deptStore1", 9, 3);
});
