import { describe, expect, it } from "vitest";
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { INTERIORS } from "@kant/shared";
import { drawInterior, TILE, type RectCtx } from "./interiorArt";

/** 사각형 채우기만 받는 픽셀 버퍼(canvas 없이 그림을 시험·덤프한다). */
function makeBuffer(w: number, h: number) {
  const data = new Uint8Array(w * h * 4);
  const ctx: RectCtx = {
    fillStyle: "#000000",
    fillRect(x, y, rw, rh) {
      const m = /^#([0-9a-f]{6})$/i.exec(String(this.fillStyle));
      if (!m) throw new Error(`색 형식이 #rrggbb 가 아니다: ${String(this.fillStyle)}`);
      const n = parseInt(m[1]!, 16);
      for (let j = Math.max(0, y); j < Math.min(h, y + rh); j++)
        for (let i = Math.max(0, x); i < Math.min(w, x + rw); i++) {
          const o = (j * w + i) * 4;
          data[o] = n >> 16;
          data[o + 1] = (n >> 8) & 255;
          data[o + 2] = n & 255;
          data[o + 3] = 255;
        }
    },
  };
  return { data, ctx };
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + body.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, body.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(body, 8);
  dv.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
  return out;
}
function png(data: Uint8Array, w: number, h: number, scale: number): Uint8Array {
  const W = w * scale;
  const H = h * scale;
  const raw = new Uint8Array(H * (W * 4 + 1));
  for (let y = 0; y < H; y++) {
    raw[y * (W * 4 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      const s = (Math.floor(y / scale) * w + Math.floor(x / scale)) * 4;
      raw.set(data.subarray(s, s + 4), y * (W * 4 + 1) + 1 + x * 4);
    }
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W);
  dv.setUint32(4, H);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", new Uint8Array())];
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

describe("실내 그림", () => {
  for (const kind of ["center", "shop", "deptStore1", "deptStore2", "deptStore3", "radioTower1", "radioTower2", "stationHall", "stationPlatform", "gateNorth", "undergroundW", "undergroundE", "gym", "gymViolet", "gymGoldenrod"] as const) {
    it(`${kind}: 칸 크기만큼 그리고 빈 곳이 없다`, () => {
      const def = INTERIORS[kind];
      const w = def.w * TILE;
      const h = def.h * TILE;
      const { data, ctx } = makeBuffer(w, h);
      drawInterior(ctx, def);
      for (let i = 3; i < data.length; i += 4) expect(data[i]).toBe(255); // 모든 픽셀이 칠해졌다
      // 위 벽은 바닥색(크림)과 다르다
      const px = (x: number, y: number) => Array.from(data.subarray((y * w + x) * 4, (y * w + x) * 4 + 3)).join(",");
      expect(px(5, 5)).not.toBe(px(def.spawn.x * TILE + 3, def.spawn.y * TILE + 3));
      // 사진 확인용 덤프: KANT_DUMP_DIR=<폴더> pnpm --filter @kant/desktop test interiorArt
      const dir = process.env.KANT_DUMP_DIR;
      if (dir) {
        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, `interior-${kind}.png`), png(data, w, h, 4));
      }
    }, 30_000); // 픽셀을 일일이 칠하고 검사하는 느린 시험이라 전체 실행에서 기본 5초를 넘기는 일이 있었다
  }
});
