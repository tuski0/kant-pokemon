import { describe, expect, it } from "vitest";
import { INTERIORS, interiorKindOfDoor, npcInFront } from "@kant/shared";
import { devroomCertError, devroomCertText } from "./devroomText";

describe("개발자 방 증서 말", () => {
  it("처음 받으면 증서를 받았다고, 이미 받았으면 인사만 한다", () => {
    expect(devroomCertText({ already: false })).toContain("도감 완성 증서");
    expect(devroomCertText({ already: true })).toContain("잘 보관");
  });
  it("완성 전(not_complete)에는 환상 제외 안내, 모르는 오류는 연결 문구", () => {
    expect(devroomCertError("not_complete")).toContain("환상의 포켓몬은 빼고");
    expect(devroomCertError("battle_active")).toContain("받을 수 없다");
    expect(devroomCertError("???")).toBe("서버에 연결할 수 없습니다");
  });
});

describe("개발자 방 실내", () => {
  it("문 id 로 devRoom 이 정해지고, 원작 연구소 배경 위에 6명이 선다", () => {
    expect(interiorKindOfDoor("금빛 작은 집", "goldenrod-devroom")).toBe("devRoom");
    const d = INTERIORS.devRoom;
    expect(d.bg?.src).toBe("/interiors/alph-lab-hgss.png");
    expect(d.npcs.map((n) => n.nameKo)).toEqual(["만든 사람", "지도 그리는 사람", "시험하는 사람", "그림 고르는 사람", "고양이를 데려온 사람", "입력 세는 사람"]);
    expect(d.npcs.filter((n) => n.action === "devCertificate").map((n) => n.nameKo)).toEqual(["만든 사람"]);
  });
  it("그림 속 사람 칸(hidden)에 말을 걸 수 있고, 모든 NPC 는 막힌 칸이 아닌 빈 칸에 서 있다", () => {
    const d = INTERIORS.devRoom;
    expect(npcInFront(d, 0, 4, "up")?.nameKo).toBe("만든 사람");
    expect(npcInFront(d, 7, 4, "up")?.nameKo).toBe("지도 그리는 사람");
    expect(npcInFront(d, 8, 6, "up")?.nameKo).toBe("시험하는 사람");
    const seen = new Set<string>();
    for (const n of d.npcs) {
      expect(seen.has(`${n.x},${n.y}`)).toBe(false);
      seen.add(`${n.x},${n.y}`);
      expect(n.line?.length).toBeGreaterThan(5);
      expect(n.line).not.toMatch(/밤을 샌/);
    }
  });
});
