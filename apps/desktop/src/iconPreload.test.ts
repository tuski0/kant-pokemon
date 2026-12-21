import { describe, expect, it } from "vitest";
import { createPreloader, iconSrc, preloadCreatureIcons } from "./iconPreload";

/** 직접 끝낼 수 있는 가짜 loader. */
function fakeLoader() {
  const calls: string[] = [];
  const pending = new Map<string, (ok: boolean) => void>();
  let active = 0;
  let maxActive = 0;
  const load = (src: string) =>
    new Promise<boolean>((resolve) => {
      calls.push(src);
      active++;
      maxActive = Math.max(maxActive, active);
      pending.set(src, (ok) => {
        active--;
        pending.delete(src);
        resolve(ok);
      });
    });
  const finish = async (src: string, ok = true) => {
    pending.get(src)!(ok);
    await new Promise((r) => setTimeout(r, 0));
  };
  return { load, calls, pending, finish, maxActive: () => maxActive };
}
const items = (...s: string[]) => s.map((src) => ({ src }));

describe("createPreloader", () => {
  it("같은 주소는 한 번만 받는다(받는 중·받은 뒤에도)", async () => {
    const f = fakeLoader();
    const p = createPreloader(f.load, 3);
    p.enqueue(items("a", "a", "b"));
    p.enqueue(items("a", "b"));
    await f.finish("a");
    p.enqueue(items("a"));
    expect(f.calls).toEqual(["a", "b"]);
    expect(p.status("a")).toBe("ok");
  });

  it("동시에 받는 개수를 제한하고, 하나 끝나면 다음을 받는다", async () => {
    const f = fakeLoader();
    const p = createPreloader(f.load, 2);
    p.enqueue(items("a", "b", "c", "d"));
    expect(f.calls).toEqual(["a", "b"]);
    await f.finish("a");
    expect(f.calls).toEqual(["a", "b", "c"]);
    await f.finish("b");
    await f.finish("c");
    await f.finish("d");
    expect(f.maxActive()).toBe(2);
  });

  it("front 로 넣은 것이 대기 중인 것보다 먼저 받아지고, 대기 중이던 같은 주소는 앞으로 옮겨진다", async () => {
    const f = fakeLoader();
    const p = createPreloader(f.load, 1);
    p.enqueue(items("a", "b", "c", "d")); // a 받는 중, b c d 대기
    p.enqueue(items("x", "d"), { front: true });
    await f.finish("a");
    await f.finish("x");
    await f.finish("d");
    expect(f.calls).toEqual(["a", "x", "d", "b"]);
  });

  it("실패하면 missing 으로 알아 두고, 대체 그림을 바로 이어서 받는다", async () => {
    const f = fakeLoader();
    const p = createPreloader(f.load, 1);
    p.enqueue([{ src: "icon", fallbacks: ["big"] }, { src: "other" }]);
    await f.finish("icon", false);
    expect(p.status("icon")).toBe("missing");
    expect(f.calls).toEqual(["icon", "big"]); // other 보다 big 이 먼저
    await f.finish("big");
    expect(p.status("big")).toBe("ok");
  });
});

describe("preloadCreatureIcons", () => {
  it("아이콘 주소와 이로치 여부에 맞는 큰 그림 대체 주소를 만든다", async () => {
    const f = fakeLoader();
    const p = createPreloader(f.load, 4);
    preloadCreatureIcons("http://x", [{ speciesId: 25 }, { speciesId: 25, shiny: true }], undefined, p);
    expect(f.calls).toEqual(["http://x/sprites/icons/25.png"]); // 같은 아이콘은 한 번
    await f.finish(iconSrc("http://x", 25), false);
    // 일반·이로치 큰 그림이 모두 대체 주소로 이어서 받아진다
    expect(f.calls).toEqual(["http://x/sprites/icons/25.png", "http://x/sprites/25.png", "http://x/sprites/shiny/25.png"]);
  });
  it("서버 주소가 비면 아무것도 받지 않는다", () => {
    const f = fakeLoader();
    const p = createPreloader(f.load);
    preloadCreatureIcons("", [{ speciesId: 1 }], undefined, p);
    expect(f.calls).toEqual([]);
  });
});
