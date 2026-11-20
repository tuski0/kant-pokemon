import { describe, expect, it } from "vitest";
import { clockOf, clockText, duelToWild, mmss, promptText, resultText, startDuelSession, waitText } from "./duelBattle";
import { endOf, mkView } from "./duelFixtures";

describe("시간 표시 문자열", () => {
  it("분:초와 이번 턴 남은 초", () => {
    expect(mmss(420_000)).toBe("7:00");
    expect(mmss(61_000)).toBe("1:01");
    expect(mmss(59_001)).toBe("1:00"); // 올림
    expect(mmss(0)).toBe("0:00");
    expect(clockText(clockOf(mkView(), 1000, 1000))).toBe("턴 45초 · 내 시간 7:00");
  });
  it("서버 값에서 로컬로 지난 시간만큼 줄어든다", () => {
    const v = mkView({ turnLeftMs: 30_000, myBankLeftMs: 100_000 });
    expect(clockOf(v, 0, 5_000)).toEqual({ turnSec: 25, bank: "1:35" });
    // 0 아래로 내려가지 않는다
    expect(clockOf(v, 0, 999_000)).toEqual({ turnSec: 0, bank: "0:00" });
  });
  it("연출 대기 중에는 줄지 않고, 이미 골랐으면 내 시간은 줄지 않는다", () => {
    expect(clockOf(mkView({ waitingReady: true }), 0, 9_000)).toEqual({ turnSec: 45, bank: "7:00" });
    expect(clockOf(mkView({ submitted: true }), 0, 5_000)).toEqual({ turnSec: 40, bank: "7:00" });
    expect(clockOf(mkView({ phase: "force_switch", needAction: false }), 0, 5_000)).toEqual({ turnSec: 40, bank: "7:00" });
  });
});

describe("결과 문장", () => {
  it("승·패·무승부 × 사유", () => {
    const t = (result: "win" | "lose" | "draw", reason: Parameters<typeof endOf>[1], extra = {}) => resultText(endOf(result, reason, extra));
    expect(t("win", "faint")).toContain("이겼다");
    expect(t("lose", "faint")).toContain("졌다");
    expect(t("draw", "faint")).toContain("무승부");
    expect(t("win", "forfeit")).toBe("상대가 도망쳤다! 대전에서 이겼다!");
    expect(t("lose", "forfeit")).toBe("도망쳤다… 대전에서 졌다…");
    expect(t("win", "disconnect")).toContain("연결이 끊겨");
    expect(t("lose", "disconnect")).toContain("졌다");
    expect(t("win", "bank_time")).toContain("시간이 모두 떨어졌다");
    expect(t("lose", "bank_time")).toContain("내 시간");
    expect(t("draw", "bank_time")).toContain("무승부");
    expect(t("win", "total_time", { detail: { myAlive: 3, foeAlive: 2, myHpRatio: 0.5, foeHpRatio: 0.5 } })).toContain("남은 포켓몬 수");
    expect(t("lose", "total_time", { detail: { myAlive: 2, foeAlive: 2, myHpRatio: 0.2, foeHpRatio: 0.5 } })).toContain("남은 체력");
    expect(t("draw", "total_time")).toContain("무승부");
  });
  it("경험치·보상을 암시하지 않는다", () => {
    for (const result of ["win", "lose", "draw"] as const)
      for (const reason of ["faint", "forfeit", "bank_time", "total_time", "disconnect"] as const) expect(resultText(endOf(result, reason))).not.toMatch(/경험치|보상|획득/);
  });
});

describe("서버 상태 → 전투 화면 값", () => {
  it("야생 전투 화면이 그릴 수 있는 모양이고 가방은 비어 있다", () => {
    const w = duelToWild(mkView());
    expect(w.player).toHaveLength(3);
    expect(w.enemy.nameKo).toBe("델타");
    expect(w.balls).toEqual([]);
    expect(w.healItems).toEqual([]);
    const s = startDuelSession(mkView());
    expect(s.disp.hp).toEqual([100, 80, 50]);
    expect(s.disp.enemyHp).toBe(100);
    expect(s.disp.message).toBe("민지가 승부를 걸어왔다!");
  });
  it("기다리는 문장과 내 차례 문장", () => {
    expect(waitText(mkView())).toBeNull();
    expect(waitText(mkView({ submitted: true }))).toBe("상대가 고르는 중…");
    expect(waitText(mkView({ phase: "force_switch", needAction: false }))).toBe("상대가 다음 포켓몬을 고르는 중…");
    expect(promptText(mkView())).toContain("알파는 무엇을 할까?");
    expect(promptText(mkView({ phase: "force_switch" }))).toContain("고르자");
  });
});
