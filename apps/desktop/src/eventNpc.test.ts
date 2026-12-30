import { describe, expect, it } from "vitest";
import { EVENT_NPC_LOCAL } from "@kant/shared";
import { effectiveWeather, eventGiftError, eventGiftText, eventNpcFor, isEventNpc } from "./eventNpc";
import { isTalker, sightedFieldTrainer, trainerBlockCells, trainerInFront } from "./fieldTrainers";
import { drawWeather } from "./weather";

const PLAZA = { x: 68, y: 58 };

describe("이벤트 NPC 표시", () => {
  it("기간이 아니면 없다(null, 광장 위치를 몰라도 없다)", () => {
    expect(eventNpcFor(null, PLAZA)).toBeNull();
    expect(eventNpcFor("christmas", null)).toBeNull();
  });
  it("크리스마스 = 산타(노인 시트), 새해 = 새해 인사(미녀 시트), 광장 센터 앞 길가 칸에 선다", () => {
    const s = eventNpcFor("christmas", PLAZA)!;
    expect(s).toMatchObject({ nameKo: "산타", sheet: "guide", x: PLAZA.x + EVENT_NPC_LOCAL.x, y: PLAZA.y + EVENT_NPC_LOCAL.y });
    const n = eventNpcFor("newyear", PLAZA)!;
    expect(n).toMatchObject({ nameKo: "새해 인사", sheet: "beauty", x: s.x, y: s.y });
    expect(isEventNpc(s)).toBe(true);
  });
  it("말 거는 사람이라 싸움 시야에 안 걸리고, 길을 막으며, 바로 앞에서 말을 걸 수 있다", () => {
    const s = eventNpcFor("christmas", PLAZA)!;
    expect(isTalker(s)).toBe(true);
    expect(sightedFieldTrainer([s], new Set(), [], s.x, s.y + 1)).toBeNull();
    expect(trainerBlockCells([s])).toContainEqual({ x: s.x, y: s.y });
    expect(trainerInFront([s], { x: s.x, y: s.y + 1, facing: "up" })?.id).toBe("npc-event");
    expect(trainerInFront([s], { x: s.x, y: s.y + 2, facing: "up" })).toBeNull();
  });
});

describe("이벤트 말·오류", () => {
  it("처음 받으면 받은 것을 말하고, 이미 받았으면 인사만 한다", () => {
    expect(eventGiftText("christmas", { already: false, input: 5000, nameKo: "이상한사탕", qty: 3 })).toContain("입력 5,000회, 이상한사탕 3개 받았다");
    // 2026-12-24 부터 서버는 크리스마스 선물을 nameKo·qty 한 쌍으로 보낸다(앱 갱신 없이 보이게).
    expect(eventGiftText("christmas", { already: false, nameKo: "이로치 뮤츠·이로치 루기아(Lv.5), 모든 포켓몬이 나오는 이로치 알", qty: 5 })).toContain("이로치 뮤츠·이로치 루기아(Lv.5), 모든 포켓몬이 나오는 이로치 알 5개 받았다");
    expect(eventGiftText("newyear", { already: false, nameKo: "몬스터볼", qty: 10 })).toContain("몬스터볼 10개 받았다");
    const again = eventGiftText("christmas", { already: true });
    expect(again).not.toContain("받았다");
    expect(again).toContain("벌써 줬");
    expect(eventGiftText("newyear", { already: true })).toContain("이미 줬");
  });
  it("오류 코드를 한국어로", () => {
    expect(eventGiftError("no_event")).toContain("끝났다");
    expect(eventGiftError("too_far")).toContain("가까이");
    expect(eventGiftError("???")).toBe("서버에 연결할 수 없습니다");
  });
});

describe("이벤트 날씨 덧씌움", () => {
  it("광장만 크리스마스 눈·새해 불꽃, 다른 지도는 지도 날씨 그대로", () => {
    expect(effectiveWeather("plaza", undefined, "christmas")).toBe("snow");
    expect(effectiveWeather("plaza", undefined, "newyear")).toBe("fireworks");
    expect(effectiveWeather("plaza", undefined, null)).toBeNull();
    expect(effectiveWeather("tc-1", undefined, "christmas")).toBeNull();
    expect(effectiveWeather("jh-5-top", "snow", "newyear")).toBe("snow");
    expect(effectiveWeather("plaza", "fog", null)).toBe("fog");
  });
  it("불꽃은 amount 0 이면 그리지 않고, 그리면 입자를 찍는다(시각만으로 정해진다)", () => {
    const calls: string[] = [];
    const ctx = { clearRect: () => calls.push("clear"), fillRect: () => calls.push("rect"), set fillStyle(_v: string) {} } as unknown as CanvasRenderingContext2D;
    drawWeather(ctx, "fireworks", 800, 600, 10_000, 0);
    expect(calls).toEqual(["clear"]);
    calls.length = 0;
    drawWeather(ctx, "fireworks", 800, 600, 10_000, 1);
    expect(calls.filter((c) => c === "rect").length).toBeGreaterThan(20);
  });
});
