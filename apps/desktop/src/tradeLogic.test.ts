import { describe, expect, it } from "vitest";
import type { TradeEnd, TradeMonInfo, TradeView } from "@kant/shared";
import { INITIAL_TRADE, applyTradeEvent, applyTradeServerState, blocksFieldForTrade, confirmQuestion, endText, moveBoxCursor, expireTradeUi, tradeErrorText } from "./tradeLogic";

const mon = (nameKo: string, speciesId = 1): TradeMonInfo => ({ speciesId, nameKo, level: 20, nature: "성격", ability: "특성", types: [{ id: 1, nameKo: "노말" }] });
const view = (o: Partial<TradeView> = {}): TradeView => ({
  tradeId: "t1", phase: "choose", partner: { id: "b", name: "민지" }, myOfferId: null, foeChosen: false, foeMon: null, myMon: null, myConfirmed: false, foeConfirmed: false, leftMs: 90_000, ...o,
});
const done: TradeEnd = { tradeId: "t1", result: "done", gave: { ...mon("알파"), id: "x" }, got: { ...mon("베타", 2), id: "y" } };

describe("박스 칸 옮기기", () => {
  it("박스 안에서는 칸을 옮기고, 위·아래 끝은 멈춘다", () => {
    expect(moveBoxCursor(1, 0, "ArrowRight", 3)).toEqual({ box: 1, cur: 1 });
    expect(moveBoxCursor(1, 0, "ArrowDown", 3)).toEqual({ box: 1, cur: 6 });
    expect(moveBoxCursor(1, 6, "ArrowUp", 3)).toEqual({ box: 1, cur: 0 });
    expect(moveBoxCursor(1, 2, "ArrowUp", 3)).toEqual({ box: 1, cur: 0 });
    expect(moveBoxCursor(1, 29, "ArrowDown", 3)).toEqual({ box: 1, cur: 29 });
  });
  it("좌우 끝을 넘으면 이웃 박스의 같은 줄로 돌아 넘어간다", () => {
    expect(moveBoxCursor(1, 5, "ArrowRight", 3)).toEqual({ box: 2, cur: 0 });
    expect(moveBoxCursor(3, 11, "ArrowRight", 3)).toEqual({ box: 1, cur: 6 });
    expect(moveBoxCursor(2, 6, "ArrowLeft", 3)).toEqual({ box: 1, cur: 11 });
    expect(moveBoxCursor(1, 0, "ArrowLeft", 3)).toEqual({ box: 3, cur: 5 });
    expect(moveBoxCursor(1, 0, "ArrowLeft", 1)).toEqual({ box: 1, cur: 5 });
  });
});

describe("교환 상태 변환", () => {
  it("신청이 오면 수락 창, 취소되면 사유 문장", () => {
    let s = applyTradeEvent(INITIAL_TRADE, { type: "trade_invite", inviteId: "i1", fromId: "a", fromName: "민지", expiresInMs: 30_000 }, 1000);
    expect(s.ui).toMatchObject({ kind: "in", inviteId: "i1", name: "민지", expiresAt: 31_000 });
    s = applyTradeEvent(s, { type: "trade_cancelled", inviteId: "i1", reason: "timeout" }, 2000);
    expect(s.ui).toEqual({ kind: "info", text: "교환 신청이 시간 초과로 취소되었다." });
    const s2 = applyTradeEvent(INITIAL_TRADE, { type: "trade_invite", inviteId: "i1", fromId: "a", fromName: "민지", expiresInMs: 30_000 }, 0);
    expect(applyTradeEvent(s2, { type: "trade_cancelled", inviteId: "zz", reason: "declined" }, 0)).toBe(s2);
  });
  it("신청한 쪽: 거절 문장, 30초가 지나면 닫힌다", () => {
    const out = { ...INITIAL_TRADE, ui: { kind: "out" as const, inviteId: "i1", name: "철수", expiresAt: 5000 } };
    expect(applyTradeEvent(out, { type: "trade_cancelled", inviteId: "i1", reason: "declined" }, 0).ui).toEqual({ kind: "info", text: "철수가 교환을 거절했다." });
    expect(expireTradeUi(out, 4999)).toBe(out);
    expect(expireTradeUi(out, 5000).ui.kind).toBe("info");
  });
  it("시작 → 갱신 → 끝(완료): 결과 문장과 필드 막기", () => {
    let s = applyTradeEvent(INITIAL_TRADE, { type: "trade_start", view: view() }, 0);
    expect(s.trade?.tradeId).toBe("t1");
    expect(blocksFieldForTrade(s)).toBe(true);
    s = applyTradeEvent(s, { type: "trade_update", view: view({ foeChosen: true }) }, 0);
    expect(s.trade?.foeChosen).toBe(true);
    expect(applyTradeEvent(s, { type: "trade_update", view: view({ tradeId: "other" }) }, 0)).toBe(s);
    s = applyTradeEvent(s, { type: "trade_end", end: done }, 0);
    expect(s.end).toBe(done);
    expect(endText(done, "민지")).toBe("알파와 베타를 교환했다!");
    expect(applyTradeEvent(s, { type: "trade_end", end: done }, 0)).toBe(s);
    expect(blocksFieldForTrade({ ...s, trade: null, end: null })).toBe(false);
  });
  it("취소 문장들: 아무것도 바뀌지 않았다고 알린다", () => {
    for (const reason of ["declined", "timeout", "offline", "failed", "cancelled"] as const) {
      expect(endText({ tradeId: "t1", result: "cancelled", reason }, "민지")).toContain("아무것도 바뀌지 않았다");
    }
    expect(endText({ tradeId: "t1", result: "cancelled", reason: "offline" }, "민지")).toContain("민지가 접속을 끊어");
  });
  it("확인 문장은 서로의 포켓몬 이름을 넣는다", () => {
    expect(confirmQuestion(view({ phase: "confirm", myMon: mon("알파"), foeMon: mon("베타") }))).toBe("알파를 내주고 베타를 받는다. 교환할까요?");
    expect(confirmQuestion(view())).toBe("");
  });
  it("재접속 복구: 진행 중 교환 복원, 놓친 종료는 결과로, 없으면 닫기", () => {
    const base = { trade: null, pendingInvite: null, lastEnd: null };
    expect(applyTradeServerState(INITIAL_TRADE, { ...base, trade: view() }, 0).trade?.tradeId).toBe("t1");
    const active = applyTradeEvent(INITIAL_TRADE, { type: "trade_start", view: view() }, 0);
    expect(applyTradeServerState(active, { ...base, lastEnd: done }, 0).end).toBe(done);
    expect(applyTradeServerState(active, base, 0)).toBe(INITIAL_TRADE);
    expect(applyTradeServerState(INITIAL_TRADE, { ...base, pendingInvite: { inviteId: "i", direction: "in", otherId: "a", otherName: "민지", expiresInMs: 9000 } }, 100).ui).toMatchObject({ kind: "in", expiresAt: 9100 });
  });
  it("오류 코드는 한국어 문구", () => {
    expect(tradeErrorText("not_in_box")).toBe("박스에 있는 포켓몬만 내놓을 수 있다.");
    expect(tradeErrorText("already_in_duel")).toContain("대전 중");
    expect(tradeErrorText("zzz")).toBe("교환을 진행하지 못했다.");
  });
});
