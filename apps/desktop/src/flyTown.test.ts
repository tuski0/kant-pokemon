import { describe, expect, it } from "vitest";
import { FLY_TOWNS, flyArriveText, flyErrorText, flyTownOfMap } from "./flyTown";

describe("공중날기 마을", () => {
  it("광장·태초마을·도라지시티·금빛시티는 지도 id 와 같은 마을 id, 그 밖의 지도는 null", () => {
    expect(FLY_TOWNS.map((t) => t.id)).toEqual(["plaza", "tc-town", "jh-town", "jh-goldenrod", "indigo-plateau"]);
    expect(flyTownOfMap("jh-goldenrod")?.nameKo).toBe("금빛시티");
    expect(flyTownOfMap("jh-town")?.nameKo).toBe("도라지시티");
    expect(flyTownOfMap("tc-town")?.id).toBe("tc-town");
    expect(flyTownOfMap("plaza")?.nameKo).toBe("광장");
    expect(flyTownOfMap("jh-3")).toBeNull();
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
