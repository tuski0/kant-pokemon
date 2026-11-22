import { describe, expect, it } from "vitest";
import { eventTexts, type TextCtx } from "./battleText";

const ctx: TextCtx = { nameOf: (s) => (s === 0 ? "이상해씨" : "꼬렛"), partyName: (i) => ["이상해씨", "파이리"][i]!, moveName: () => "몸통박치기" };

describe("전투 문장", () => {
  it("기술 사용·빗나감·효과", () => {
    expect(eventTexts({ type: "move", side: 0, moveId: 33 }, ctx)).toEqual(["이상해씨의 몸통박치기!"]);
    expect(eventTexts({ type: "miss", side: 1 }, ctx)).toEqual(["꼬렛은 공격이 빗나갔다!"]);
    expect(eventTexts({ type: "damage", side: 1, amount: 5, hp: 1, maxHp: 10, crit: true, effectiveness: 2 }, ctx)).toEqual(["급소에 맞았다!", "효과가 굉장했다!"]);
    expect(eventTexts({ type: "damage", side: 1, amount: 5, hp: 1, maxHp: 10, crit: false, effectiveness: 1 }, ctx)).toEqual([]);
  });
  it("조사를 받침에 맞춘다", () => {
    expect(eventTexts({ type: "faint", side: 1 }, ctx)).toEqual(["꼬렛이 쓰러졌다!"]);
    expect(eventTexts({ type: "faint", side: 0 }, ctx)).toEqual(["이상해씨가 쓰러졌다!"]);
    expect(eventTexts({ type: "switch", side: 0, to: 1 }, ctx)).toEqual(["파이리가 나왔다!"]);
  });
  it("볼 던지기와 포획", () => {
    expect(eventTexts({ type: "ball", item: "poke-ball" }, ctx)).toEqual(["몬스터볼을 던졌다!"]);
    expect(eventTexts({ type: "shake", times: 2 }, ctx)).toEqual([]);
    expect(eventTexts({ type: "caught", speciesId: 19, nameKo: "꼬렛", toBox: true }, ctx)).toEqual(["신난다! 야생의 꼬렛을 잡았다!", "꼬렛은 박스로 보내졌다."]);
    expect(eventTexts({ type: "caught", speciesId: 16, nameKo: "구구", toBox: false }, ctx)).toEqual(["신난다! 야생의 구구를 잡았다!"]);
  });
  it("능력치 변화·상태·경험치·레벨업", () => {
    expect(eventTexts({ type: "stage", side: 1, stat: "atk", change: -1, stage: -1 }, ctx)).toEqual(["꼬렛은 공격이 떨어졌다!"]);
    expect(eventTexts({ type: "status", side: 1, status: "par" }, ctx)[0]).toContain("마비");
    expect(eventTexts({ type: "exp", creatureId: "c", nameKo: "이상해씨", amount: 30 }, ctx)).toEqual(["이상해씨가 경험치 30을 얻었다!"]);
    expect(eventTexts({ type: "levelup", creatureId: "c", nameKo: "이상해씨", level: 6 }, ctx)).toEqual(["이상해씨가 레벨 6으로 올랐다!"]);
    expect(eventTexts({ type: "run", ok: true }, ctx)).toEqual(["무사히 도망쳤다!"]);
  });
});

describe("말 안 듣기 문장", () => {
  it("낮잠·게으름·말 안 들음·자기 공격", () => {
    expect(eventTexts({ type: "disobey", side: 0, kind: "nap" }, ctx)).toEqual(["이상해씨는 낮잠을 자기 시작했다!"]);
    expect(eventTexts({ type: "disobey", side: 0, kind: "loaf" }, ctx)).toEqual(["이상해씨는 게으름을 피우고 있다!"]);
    expect(eventTexts({ type: "disobey", side: 0, kind: "ignore" }, ctx)).toEqual(["이상해씨는 말을 듣지 않는다!"]);
    expect(eventTexts({ type: "disobey", side: 0, kind: "hurt", hp: 3 }, ctx)).toEqual(["이상해씨는 영문도 모르고 스스로를 공격했다!"]);
  });
});
