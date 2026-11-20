import { describe, expect, it } from "vitest";
import { fxKindFor, shapeOf } from "./fxKinds";

describe("전투 연출 분류", () => {
  it("물리는 부딪히고, 특수는 날아가고, 변화는 퍼진다", () => {
    expect(fxKindFor({ cls: "physical", identifier: "tackle" })).toBe("contact");
    expect(fxKindFor({ cls: "special", identifier: "ember" })).toBe("projectile");
    expect(fxKindFor({ cls: "status", identifier: "growl" })).toBe("cast");
  });
  it("물리라도 날아가는 기술은 날아간다", () => {
    expect(fxKindFor({ cls: "physical", identifier: "razor-leaf" })).toBe("projectile");
  });
  it("타입마다 알갱이 모양이 다르다", () => {
    expect(shapeOf(12)).toBe("leaf");
    expect(shapeOf(11)).toBe("drop");
    expect(shapeOf(13)).toBe("bolt");
    expect(shapeOf(999)).toBe("orb");
  });
});
