import { describe, expect, it } from "vitest";
import { objectParticle, withObjectParticle } from "./josa";

describe("objectParticle", () => {
  it("받침 있는 이름은 을", () => {
    expect(objectParticle("피죤")).toBe("을");
    expect(objectParticle("꼬렛")).toBe("을");
    expect(objectParticle("달")).toBe("을"); // ㄹ 받침도 받침
  });
  it("받침 없는 이름은 를", () => {
    expect(objectParticle("피카")).toBe("를");
    expect(objectParticle("가디")).toBe("를");
  });
  it("영문·숫자·기호로 끝나면 을(를)", () => {
    expect(objectParticle("Mew")).toBe("을(를)");
    expect(objectParticle("R2")).toBe("을(를)");
    expect(objectParticle("???")).toBe("을(를)");
  });
  it("빈 문자열은 을(를)", () => {
    expect(objectParticle("")).toBe("을(를)");
  });
  it("이름 뒤에 붙인다", () => {
    expect(withObjectParticle("피죤")).toBe("피죤을");
    expect(withObjectParticle("피카")).toBe("피카를");
  });
});
