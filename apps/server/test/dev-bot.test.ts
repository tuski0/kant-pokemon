import { describe, expect, it } from "vitest";
import { isLocalUrl, keyBurst, parseArgs, walkStep } from "../src/dev-bot-lib.js";

describe("dev-bot 인자", () => {
  it("기본값", () => {
    expect(parseArgs([])).toMatchObject({ server: "http://127.0.0.1:3001", x: 82, y: 158, walk: false });
  });
  it("옵션 해석", () => {
    expect(parseArgs(["--x", "90", "--y", "100", "--walk", "--tiles", "4"])).toMatchObject({ x: 90, y: 100, walk: true, tiles: 4 });
  });
  it("잘못된 값은 오류 문자열", () => {
    expect(typeof parseArgs(["--x", "abc"])).toBe("string");
    expect(typeof parseArgs(["--trainer", "nope"])).toBe("string");
    expect(typeof parseArgs(["--zzz"])).toBe("string");
  });
  it("원격 주소는 거부, --allow-remote 면 허용", () => {
    expect(typeof parseArgs(["--server", "https://kant-pokemon.duckdns.org"])).toBe("string");
    expect(typeof parseArgs(["--server", "https://kant-pokemon.duckdns.org", "--allow-remote"])).toBe("object");
  });
  it("로컬 주소 판별", () => {
    expect(isLocalUrl("http://localhost:3002")).toBe(true);
    expect(isLocalUrl("http://[::1]:3001")).toBe(true);
    expect(isLocalUrl("http://127.0.0.1.evil.com")).toBe(false);
    expect(isLocalUrl("not a url")).toBe(false);
  });
});

describe("walkStep", () => {
  it("가로 왕복", () => {
    const xs = Array.from({ length: 8 }, (_, i) => walkStep(10, 3, i).x);
    expect(xs).toEqual([11, 12, 11, 10, 11, 12, 11, 10]);
  });
});

describe("--keys (친구 창 흔들기 시험)", () => {
  it("옵션을 켜면 keys 가 true", () => {
    expect(parseArgs([])).toMatchObject({ keys: false });
    expect(parseArgs(["--keys"])).toMatchObject({ keys: true });
  });
  it("3초 치고 2초 쉬는 입력 횟수를 반복한다", () => {
    const ns = Array.from({ length: 10 }, (_, i) => keyBurst(i));
    expect(ns.slice(0, 6).every((n) => n > 0)).toBe(true);
    expect(ns.slice(6)).toEqual([0, 0, 0, 0]);
    expect(keyBurst(10)).toBe(keyBurst(0));
  });
});
