import { spriteKey } from "@kant/shared";
import { spriteRoot } from "./shiny";

/**
 * 박스 그림 미리 받기. 박스·탭을 넘길 때 처음 보는 포켓몬 30마리 아이콘을 그때 한꺼번에 받으면 빈 칸이 오래 보인다.
 * 박스를 열자마자 박스 안 모든 포켓몬의 아이콘을 미리 받아 `Image` 객체를 잡아 두고(브라우저 메모리 캐시에 남는다)
 * 같은 주소는 한 번만, 동시에 몇 개까지만, 지금 보이는 것부터 받는다.
 */

export type PreloadItem = {
  /** 받을 그림 주소 */
  src: string;
  /** src 가 없어(404 등) 실패하면 대신 받을 그림 주소들(큰 정면 그림, 이로치·일반 모두). PartyIcon 이 처음부터 이것을 쓴다. */
  fallbacks?: string[];
};

export type PreloadStatus = "ok" | "missing";

export interface Preloader {
  /** front: 대기열 앞에(지금 보이는 것). 이미 받았거나 받는 중이면 무시, 대기 중이면 front 일 때 앞으로 옮긴다. */
  enqueue(items: PreloadItem[], opts?: { front?: boolean }): void;
  /** 받은 결과. 아직 모르면 undefined. */
  status(src: string): PreloadStatus | undefined;
}

export const PRELOAD_CONCURRENCY = 6;

export function createPreloader(load: (src: string) => Promise<boolean>, concurrency = PRELOAD_CONCURRENCY): Preloader {
  const done = new Map<string, PreloadStatus>();
  const running = new Set<string>();
  const queued = new Map<string, PreloadItem>(); // 넣은 순서가 곧 받는 순서
  const pump = () => {
    while (running.size < concurrency && queued.size > 0) {
      const [src, item] = queued.entries().next().value as [string, PreloadItem];
      queued.delete(src);
      running.add(src);
      void load(src)
        .catch(() => false)
        .then((ok) => {
          running.delete(src);
          done.set(src, ok ? "ok" : "missing");
          if (!ok && item.fallbacks?.length) enqueue(item.fallbacks.map((f) => ({ src: f })), { front: true });
          pump();
        });
    }
  };
  const enqueue: Preloader["enqueue"] = (items, opts) => {
    const front = !!opts?.front;
    const fresh = new Map<string, PreloadItem>(); // 이번에 대기열에 새로(또는 앞으로 옮겨) 넣을 것
    for (const it of items) {
      if (done.has(it.src) || running.has(it.src)) continue;
      let cur = fresh.get(it.src) ?? queued.get(it.src);
      if (cur) cur.fallbacks = [...new Set([...(cur.fallbacks ?? []), ...(it.fallbacks ?? [])])];
      else cur = { src: it.src, fallbacks: it.fallbacks && [...it.fallbacks] };
      // 앞으로 부르면 대기 중이던 것도 이번 묶음으로 옮긴다.
      if (front || fresh.has(it.src)) {
        queued.delete(it.src);
        fresh.set(it.src, cur);
      } else if (!queued.has(it.src)) fresh.set(it.src, cur);
    }
    if (front) {
      const rest = [...queued.entries()];
      queued.clear();
      for (const [k, v] of fresh) queued.set(k, v);
      for (const [k, v] of rest) queued.set(k, v);
    } else {
      for (const [k, v] of fresh) queued.set(k, v);
    }
    pump();
  };
  return { enqueue, status: (src) => done.get(src) };
}

const keep = new Map<string, HTMLImageElement>(); // 받은 Image 를 잡아 둔다(캐시에서 안 밀리게)

function loadImage(src: string): Promise<boolean> {
  if (typeof Image === "undefined") return Promise.resolve(true);
  return new Promise((resolve) => {
    const img = new Image();
    keep.set(src, img);
    img.onload = () => {
      const d = typeof img.decode === "function" ? img.decode() : Promise.resolve();
      void d.catch(() => {}).then(() => resolve(true));
    };
    img.onerror = () => {
      keep.delete(src);
      resolve(false);
    };
    img.src = src;
  });
}

export const iconPreloader: Preloader = createPreloader(loadImage);

export const iconSrc = (url: string, speciesId: number, form?: string) => `${url}/sprites/icons/${spriteKey(speciesId, form)}.png`;
export const bigSpriteSrc = (url: string, speciesId: number, form?: string, shiny?: boolean) => `${url}${spriteRoot(shiny)}/${spriteKey(speciesId, form)}.png`;

type Mon = { speciesId: number; form?: string; shiny?: boolean };

/** 포켓몬 목록의 아이콘을 미리 받는다(아이콘이 없는 종은 큰 그림으로 대신하므로 그 주소도 이어서 받는다). */
export function preloadCreatureIcons(url: string, mons: Mon[], opts?: { front?: boolean }, p: Preloader = iconPreloader): void {
  if (!url) return;
  p.enqueue(
    mons.map((m) => ({ src: iconSrc(url, m.speciesId, m.form), fallbacks: [bigSpriteSrc(url, m.speciesId, m.form, m.shiny)] })),
    opts,
  );
}

/** 이 아이콘이 없다고 이미 알고 있는가(PartyIcon 이 처음부터 큰 그림을 쓰게). */
export const iconKnownMissing = (src: string, p: Preloader = iconPreloader) => p.status(src) === "missing";
