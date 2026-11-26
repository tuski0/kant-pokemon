import { describe, expect, it } from "vitest";
import { PICKS, REGIONS } from "@kant/shared";
import { flyArriveText, flyErrorText, flyTownName, flyTownOf } from "./flyTown";

describe("공중날기 지역 ↔ 서버 마을 id", () => {
  it("광장 = plaza, 태초 = tc-town, 연두 = jh-town, 마을이 없는 지역은 null", () => {
    expect(flyTownOf("plaza")).toBe("plaza");
    expect(flyTownOf("tc")).toBe("tc-town");
    expect(flyTownOf("yd")).toBe("jh-town");
    for (const p of PICKS) if (!["plaza", "tc", "yd"].includes(p)) expect(flyTownOf(p)).toBeNull();
    expect(REGIONS.map((r) => r.id)).toContain("yd");
  });
  it("지역 이름 = 그 지역 공중날기 마을 이름", () => {
    expect(flyTownName("tc")).toBe("태초마을");
    expect(flyTownName("yd")).toBe("도라지시티");
    expect(flyTownName("plaza")).toBeNull();
    expect(flyTownName("mk")).toBeNull();
  });
  it("실패 코드마다 안내 문구", () => {
    expect(flyErrorText("no_badge")).toBe("뱃지가 없어 쓸 수 없다. 체육관 관장을 이기자.");
    expect(flyErrorText("no_fly_pokemon")).toBe("공중날기를 쓸 수 있는 포켓몬이 파티에 없다.");
    expect(flyErrorText("not_visited")).toBe("아직 가 본 적 없는 곳이다.");
    expect(flyErrorText("battle_active")).toBe("전투 중에는 쓸 수 없다.");
    expect(flyErrorText("duel_active")).toBe("대전·교환 중에는 쓸 수 없다.");
    expect(flyErrorText("trade_active")).toBe("대전·교환 중에는 쓸 수 없다.");
    expect(flyErrorText("network")).toBe("서버에 연결할 수 없습니다");
  });
  it("도착 대사", () => {
    expect(flyArriveText({ nameKo: "태초마을", byNameKo: "피죤" })).toBe("피죤의 공중날기! 태초마을에 도착했다.");
  });
});
