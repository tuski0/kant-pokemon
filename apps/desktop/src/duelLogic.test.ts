import { describe, expect, it } from "vitest";
import type { DuelView } from "@kant/shared";
import { applyActionResponse, applyEvent, applyServerState, blocksField, cancelledText, duelErrorText, expireUi, IDLE_PLAY, INITIAL_DUEL, playerInFront, type DuelState } from "./duelLogic";
import { endOf, mkView, moveInfo } from "./duelFixtures";

const view = mkView();
const inState = (at: number): DuelState => applyEvent(INITIAL_DUEL, { type: "duel_invite", inviteId: "i1", fromId: "a", fromName: "민지", expiresInMs: 30_000 }, at);
const outState: DuelState = { duel: null, play: IDLE_PLAY, ui: { kind: "out", inviteId: "i1", name: "철수", expiresAt: 31_000 } };

describe("앞 칸 플레이어 판정", () => {
  const others = [{ id: "p", name: "철수", x: 5, y: 4 }];
  it("바라보는 방향의 바로 앞 칸에 있을 때만 잡는다", () => {
    expect(playerInFront(others, { x: 5, y: 5, facing: "up" })?.id).toBe("p");
    expect(playerInFront(others, { x: 5, y: 3, facing: "down" })?.id).toBe("p");
    expect(playerInFront(others, { x: 6, y: 4, facing: "left" })?.id).toBe("p");
    expect(playerInFront(others, { x: 4, y: 4, facing: "right" })?.id).toBe("p");
    // 옆에 있어도 다른 쪽을 보고 있거나, 두 칸 떨어졌거나, 대각선이면 아니다
    expect(playerInFront(others, { x: 5, y: 5, facing: "down" })).toBeNull();
    expect(playerInFront(others, { x: 5, y: 5, facing: "left" })).toBeNull();
    expect(playerInFront(others, { x: 5, y: 6, facing: "up" })).toBeNull();
    expect(playerInFront(others, { x: 6, y: 5, facing: "up" })).toBeNull();
  });
});

describe("오류 코드 문구", () => {
  it("대표 코드를 한국어로 바꾸고, 모르는 코드는 일반 문구", () => {
    expect(duelErrorText("not_adjacent")).toBe("상대가 앞에 있지 않다.");
    expect(duelErrorText("already_in_duel")).toContain("이미 대전");
    expect(duelErrorText("in_wild_battle")).toContain("야생");
    expect(duelErrorText("no_party")).toContain("포켓몬이 없다");
    expect(duelErrorText("party_fainted")).toContain("싸울 수 있는");
    expect(duelErrorText("target_offline")).toContain("접속");
    expect(duelErrorText("???")).toBe("대전을 진행하지 못했다.");
  });
  it("취소 이유별 문장: 신청한 쪽에게만 거절·시간 초과를 알린다", () => {
    expect(cancelledText("declined", "out", "철수")).toBe("철수가 대전을 거절했다.");
    expect(cancelledText("timeout", "out", "철수")).toContain("응답하지 않아");
    expect(cancelledText("offline", "out", "철수")).toContain("접속을 끊어");
    expect(cancelledText("cancelled", "out", "철수")).toBeNull();
    expect(cancelledText("cancelled", "in", "민지")).toBe("민지가 대전 신청을 취소했다.");
  });
});

describe("상태 변환", () => {
  it("duel_invite 로 수락 창이 열리고 30초 뒤 만료된다", () => {
    const s = inState(1000);
    expect(s.ui).toMatchObject({ kind: "in", inviteId: "i1", name: "민지", expiresAt: 31_000 });
    expect(blocksField(s)).toBe(true);
    expect(expireUi(s, 30_999)).toBe(s);
    expect(expireUi(s, 31_000).ui).toMatchObject({ kind: "info" });
  });
  it("선택 창·안내가 열려 있어도 신청이 오면 수락 창이 덮고, 이미 신청 중이거나 대전 중이면 무시한다", () => {
    const sel: DuelState = { duel: null, play: IDLE_PLAY, ui: { kind: "select", targetId: "x", name: "철수" } };
    expect(applyEvent(sel, { type: "duel_invite", inviteId: "i2", fromId: "a", fromName: "민지", expiresInMs: 1 }, 0).ui.kind).toBe("in");
    expect(applyEvent(outState, { type: "duel_invite", inviteId: "i2", fromId: "a", fromName: "민지", expiresInMs: 1 }, 0)).toBe(outState);
    const duel: DuelState = { duel: view, play: IDLE_PLAY, ui: { kind: "none" } };
    expect(applyEvent(duel, { type: "duel_invite", inviteId: "i2", fromId: "a", fromName: "민지", expiresInMs: 1 }, 0)).toBe(duel);
  });
  it("신청자: 거절되면 사유 안내, 다른 신청 번호의 취소는 무시", () => {
    expect(applyEvent(outState, { type: "duel_cancelled", inviteId: "other", reason: "declined" }, 0)).toBe(outState);
    expect(applyEvent(outState, { type: "duel_cancelled", inviteId: "i1", reason: "declined" }, 0).ui).toEqual({ kind: "info", text: "철수가 대전을 거절했다." });
    expect(applyEvent(outState, { type: "duel_cancelled", inviteId: "i1", reason: "cancelled" }, 0).ui).toEqual({ kind: "none" });
    expect(expireUi(outState, 31_000).ui).toMatchObject({ kind: "info", text: expect.stringContaining("응답하지 않아") });
  });
  it("duel_start 로 대전 상태가 저장되고 필드를 막는다, 끝나면 풀린다", () => {
    const s = applyEvent(outState, { type: "duel_start", view }, 0);
    expect(s.duel).toBe(view);
    expect(s.ui).toEqual({ kind: "none" });
    expect(s.play.session?.disp.message).toContain("승부를 걸어왔다");
    expect(blocksField(s)).toBe(true);
    const turn = mkView({ turn: 1 });
    expect(applyEvent(s, { type: "duel_phase", view: turn }, 0).duel).toBe(turn);
    // 끝 알림은 재생 줄에 붙고, 화면이 결과를 보여 주고 닫을 때까지 대전 상태가 남는다
    const end = applyEvent(s, { type: "duel_end", end: endOf("win", "faint"), events: [], moveInfo: {} }, 0);
    expect(end.duel).not.toBeNull();
    expect(blocksField(end)).toBe(true);
    expect(end.play.end?.result).toBe("win");
    expect(end.play.queue.map((q) => q.kind)).toEqual(["end"]);
    // 대전 상태가 없을 때 받은 끝 알림은 안내 문장으로 보인다
    expect(applyEvent(INITIAL_DUEL, { type: "duel_end", end: endOf("win", "faint"), events: [], moveInfo: {} }, 0).ui).toMatchObject({ kind: "info", text: expect.stringContaining("이겼다") });
  });
  it("GET /duel 로 대전·대기 신청을 복구한다", () => {
    expect(applyServerState(INITIAL_DUEL, { duel: view, pendingInvite: null, lastEnd: null }, 0).duel).toBe(view);
    const p = { inviteId: "i9", direction: "in" as const, otherId: "a", otherName: "민지", expiresInMs: 12_000 };
    expect(applyServerState(INITIAL_DUEL, { duel: null, pendingInvite: p, lastEnd: null }, 100).ui).toMatchObject({ kind: "in", inviteId: "i9", expiresAt: 12_100 });
    expect(applyServerState(INITIAL_DUEL, { duel: null, pendingInvite: { ...p, direction: "out" }, lastEnd: null }, 0).ui.kind).toBe("out");
    // 신청도 대전도 없는데 신청 창이 남아 있으면 닫는다
    expect(applyServerState(outState, { duel: null, pendingInvite: null, lastEnd: null }, 0).ui.kind).toBe("none");
    expect(applyServerState(INITIAL_DUEL, { duel: null, pendingInvite: null, lastEnd: null }, 0)).toBe(INITIAL_DUEL);
  });
});

describe("턴 재생 줄", () => {
  const started = applyEvent(INITIAL_DUEL, { type: "duel_start", view }, 0);
  const turn = (n: number) => ({ type: "duel_turn" as const, events: [{ type: "move", side: 0, moveId: 10 }], moveInfo, view: mkView({ turn: n }) });
  it("duel_turn 은 서버 상태를 새로 하고 재생 줄 뒤에 붙는다(순서대로)", () => {
    const a = applyEvent(started, turn(1), 100);
    const b = applyEvent(a, turn(2), 200);
    expect(b.duel?.turn).toBe(2);
    expect(b.play.queue.map((q) => (q.kind === "turn" ? q.view.turn : -1))).toEqual([1, 2]);
    // 화면 값(session)은 재생이 맞출 때까지 처음 상태 그대로
    expect(b.play.session?.view.turn).toBe(0);
    expect(b.play.syncedAt).toBe(200);
  });
  it("같은 번호가 두 번 오면(HTTP 응답 + WebSocket) 한 번만 재생한다", () => {
    const a = applyEvent(started, turn(1), 0);
    expect(applyEvent(a, turn(1), 0)).toBe(a);
    const r = applyActionResponse(a, { resolved: true, view: mkView({ turn: 1 }), events: [], moveInfo: {}, end: null }, 0);
    expect(r).toBe(a);
  });
  it("행동을 보낸 응답: 상대를 기다리는 중이면 상태만, 처리됐으면 재생 줄에, 끝났으면 끝 항목에", () => {
    const waiting = applyActionResponse(started, { resolved: false, view: mkView({ submitted: true }), events: [], moveInfo: {}, end: null }, 5);
    expect(waiting.duel?.submitted).toBe(true);
    expect(waiting.play.queue).toHaveLength(0);
    const done = applyActionResponse(waiting, { resolved: true, view: mkView({ turn: 1 }), events: [{}], moveInfo, end: null }, 6);
    expect(done.play.queue).toHaveLength(1);
    const over = applyActionResponse(done, { resolved: true, view: null, events: [], moveInfo: {}, end: endOf("win", "faint") }, 7);
    expect(over.play.queue.map((q) => q.kind)).toEqual(["turn", "end"]);
    // 같은 끝 알림이 WebSocket 으로 또 와도 한 번만
    expect(applyEvent(over, { type: "duel_end", end: endOf("win", "faint"), events: [], moveInfo: {} }, 8)).toBe(over);
  });
  it("끝난 뒤에 늦게 온 턴 알림은 무시한다", () => {
    const over = applyEvent(started, { type: "duel_end", end: endOf("lose", "forfeit"), events: [], moveInfo: {} }, 0);
    expect(applyEvent(over, turn(1), 0)).toBe(over);
  });
});

describe("재접속 복구", () => {
  const started = applyEvent(INITIAL_DUEL, { type: "duel_start", view }, 0);
  it("진행 중 대전이 없던 앱은 지금 상태 그대로 전투 화면을 만든다(재생 없음)", () => {
    const s = applyServerState(INITIAL_DUEL, { duel: mkView({ turn: 4, submitted: true }), pendingInvite: null, lastEnd: null }, 10);
    expect(s.duel?.turn).toBe(4);
    expect(s.play.queue).toHaveLength(0);
    expect(s.play.session?.view.turn).toBe(4);
  });
  it("대전 중에 상태를 다시 받아 놓친 턴이 있으면 사건 재생 없이 맞춘다", () => {
    const s = applyServerState(started, { duel: mkView({ turn: 3 }), pendingInvite: null, lastEnd: null }, 10);
    expect(s.play.session?.view.turn).toBe(3);
    expect(s.play.queue).toHaveLength(0);
  });
  it("서버에 대전이 없는데 화면에 남아 있으면: 결과가 있으면 결과를 보이고, 없으면 조용히 닫는다", () => {
    const withEnd = applyServerState(started, { duel: null, pendingInvite: null, lastEnd: endOf("lose", "disconnect") }, 0);
    expect(withEnd.duel).not.toBeNull();
    expect(withEnd.play.end?.reason).toBe("disconnect");
    const silent = applyServerState(started, { duel: null, pendingInvite: null, lastEnd: null }, 0);
    expect(silent.duel).toBeNull();
    expect(silent.ui.kind).toBe("none");
  });
});
