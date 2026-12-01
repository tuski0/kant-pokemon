// 대표·친구 창의 포켓몬 그림(2026-11-24 결정, 시안 A):
// 평소에는 5세대 정지 그림, 입력이 들어오면 5세대 움직이는 그림(GIF)으로 바꾸고, IDLE_MS 동안 입력이 없으면 정지 그림으로 돌아온다.
// 두 그림은 크기가 달라 창은 둘 다 들어가는 크기로 잡고, 둘 다 바닥 가운데에 맞춰 놓는다(바뀔 때 창 크기가 흔들리지 않게).
import { spriteKey } from "@kant/shared";
import { SPRITE_PAD, measureSprite } from "./spriteBounds";

/** 정지·움직이는 그림 모두 원본의 2배로 그린다(5세대 그림 96px → 192px). */
export const BW_SCALE = 2;
/** 마지막 입력 뒤 정지 그림으로 돌아오기까지(ms). */
export const IDLE_MS = 1000;

export type Placement = { left: number; top: number; width: number; height: number; originX: number; originY: number };
export type DualLayout = { w: number; h: number; still: Placement; moving: Placement | null };

/**
 * 정지 그림의 그려진 부분(경계 상자, 원본 px)과 움직이는 그림 크기(원본 px, 없으면 null)로 창 크기와 두 그림 위치를 계산한다.
 * 둘 다 같은 바닥선·가운데에 놓는다. 단위는 배율 100% 기준 화면 px.
 */
export function dualLayout(
  still: { natW: number; natH: number; box: { x: number; y: number; w: number; h: number } },
  moving: { w: number; h: number } | null,
): DualLayout {
  const k = BW_SCALE;
  const contentW = Math.max(still.box.w, moving?.w ?? 0) * k;
  const contentH = Math.max(still.box.h, moving?.h ?? 0) * k;
  const w = contentW + SPRITE_PAD * 2;
  const h = contentH + SPRITE_PAD * 2;
  const floor = SPRITE_PAD + contentH; // 바닥선 y
  const midX = SPRITE_PAD + contentW / 2;
  const s = still.box;
  const stillPl: Placement = {
    left: midX - (s.w * k) / 2 - s.x * k,
    top: floor - s.h * k - s.y * k,
    width: still.natW * k,
    height: still.natH * k,
    originX: (s.x + s.w / 2) * k,
    originY: (s.y + s.h * 0.9) * k,
  };
  const movingPl: Placement | null = moving
    ? { left: midX - (moving.w * k) / 2, top: floor - moving.h * k, width: moving.w * k, height: moving.h * k, originX: (moving.w * k) / 2, originY: moving.h * k * 0.9 }
    : null;
  return { w, h, still: stillPl, moving: movingPl };
}

/** 움직이는 그림 원본 크기. 없거나(받지 못함) 실패하면 null. 같은 주소는 한 번만 잰다. */
const gifSize = new Map<string, Promise<{ w: number; h: number } | null>>();
function measureGif(url: string): Promise<{ w: number; h: number } | null> {
  let p = gifSize.get(url);
  if (!p) {
    p = new Promise((resolve) => {
      const probe = new Image();
      probe.onload = () => resolve(probe.naturalWidth && probe.naturalHeight ? { w: probe.naturalWidth, h: probe.naturalHeight } : null);
      probe.onerror = () => resolve(null);
      probe.src = url;
    });
    gifSize.set(url, p);
  }
  return p;
}

function apply(img: HTMLImageElement, src: string, pl: Placement) {
  img.style.left = `${pl.left}px`;
  img.style.top = `${pl.top}px`;
  img.style.width = `${pl.width}px`;
  img.style.height = `${pl.height}px`;
  img.style.transformOrigin = `${pl.originX}px ${pl.originY}px`;
  if (img.getAttribute("src") !== src) img.src = src;
}

/** 그림 하나(img)를 맡아 정지/움직이는 그림을 바꿔 준다. */
/** 대표·친구 창 그림 주소(정지·움직이는). 이로치면 /sprites/shiny 아래 그림(서버가 없는 파일은 기본 그림으로 대신 보낸다). */
export function petSpriteUrls(serverUrl: string, speciesId: number, form?: string | null, shiny?: boolean): { still: string; moving: string } {
  const key = spriteKey(speciesId, form);
  const root = `${serverUrl}${shiny ? "/sprites/shiny" : "/sprites"}`;
  return { still: `${root}/${key}.png`, moving: `${root}/animated/${key}.gif` };
}

export function createPetSprite(img: HTMLImageElement) {
  let token = 0;
  let cur: { stillSrc: string; movingSrc: string; layout: DualLayout } | null = null;
  let moving = false;
  let idle: ReturnType<typeof setTimeout> | null = null;

  const showStill = () => {
    moving = false;
    if (cur) apply(img, cur.stillSrc, cur.layout.still);
  };

  return {
    /** 종을 바꾼다. 창 크기(배율 100% 기준)를 돌려준다. 더 새 요청에 밀리면 null. */
    async show(serverUrl: string, speciesId: number, form?: string | null, shiny?: boolean): Promise<{ w: number; h: number } | null> {
      const t = ++token;
      const { still: stillSrc, moving: movingSrc } = petSpriteUrls(serverUrl, speciesId, form, shiny);
      const [fit, gif] = await Promise.all([measureSprite(stillSrc), measureGif(movingSrc)]);
      if (t !== token) return null;
      // measureSprite 의 배치(fit)에서 원본 크기와 경계 상자를 되살린다(배율 2, 여유 SPRITE_PAD).
      const natW = fit.imgW / BW_SCALE;
      const natH = fit.imgH / BW_SCALE;
      const box = { x: (SPRITE_PAD - fit.left) / BW_SCALE, y: (SPRITE_PAD - fit.top) / BW_SCALE, w: (fit.w - SPRITE_PAD * 2) / BW_SCALE, h: (fit.h - SPRITE_PAD * 2) / BW_SCALE };
      const layout = dualLayout({ natW, natH, box }, gif);
      cur = { stillSrc, movingSrc: gif ? movingSrc : "", layout };
      if (moving && layout.moving) apply(img, movingSrc, layout.moving);
      else showStill();
      return { w: layout.w, h: layout.h };
    },
    /** 입력이 들어왔다: 움직이는 그림으로 바꾸고, IDLE_MS 뒤 정지 그림으로 돌아온다. */
    poke() {
      if (!cur) return;
      if (!moving && cur.movingSrc && cur.layout.moving) {
        moving = true;
        apply(img, cur.movingSrc, cur.layout.moving);
      }
      if (idle) clearTimeout(idle);
      idle = setTimeout(showStill, IDLE_MS);
    },
  };
}
