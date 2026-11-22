// 스프라이트의 투명 여백을 뺀 "실제 그려진 부분" 크기 계산. 플로팅 창(대표·친구)을 그림에 딱 맞게 줄이는 데 쓴다.
// 여백은 앱 웹뷰의 canvas 로 잰다. 서버가 CORS 를 열지 않았거나(옛 서버) 읽을 수 없으면 그림 전체를 쓴다.

/** 알파가 0 보다 큰 픽셀의 경계 상자(원본 픽셀 단위). */
export type Bounds = { x: number; y: number; w: number; h: number };

/** 원본 스프라이트를 화면에 그리는 배율(96px → 192px)과 사방 여유(배율 적용 후 px, 위아래 통통 튀는 동작이 잘리지 않게). */
export const SPRITE_SCALE = 2;
export const SPRITE_PAD = 6;
/** 원작 스프라이트 한 변(측정에 실패했을 때 쓰는 기본 크기). */
export const SPRITE_DEFAULT_SIDE = 96;

/** RGBA 픽셀 배열에서 알파>0 인 픽셀의 경계 상자. 전부 투명하면 null. */
export function alphaBounds(data: ArrayLike<number>, width: number, height: number): Bounds | null {
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! > 0) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** 창 안 배치(배율 100% 기준 px). w·h 는 그림 칸 크기, left·top 은 그림 전체(natW×SCALE)를 놓을 위치. */
export type SpriteFit = {
  w: number;
  h: number;
  left: number;
  top: number;
  imgW: number;
  imgH: number;
  /** 변형 기준점(그려진 부분의 가운데), img 안 좌표 */
  originX: number;
  originY: number;
};

/** 원본 크기와 경계 상자로 배치를 계산한다. 경계 상자가 없으면 그림 전체. */
export function fitFor(natW: number, natH: number, b: Bounds | null): SpriteFit {
  const box = b ?? { x: 0, y: 0, w: natW, h: natH };
  return {
    w: box.w * SPRITE_SCALE + SPRITE_PAD * 2,
    h: box.h * SPRITE_SCALE + SPRITE_PAD * 2,
    left: SPRITE_PAD - box.x * SPRITE_SCALE,
    top: SPRITE_PAD - box.y * SPRITE_SCALE,
    imgW: natW * SPRITE_SCALE,
    imgH: natH * SPRITE_SCALE,
    originX: (box.x + box.w / 2) * SPRITE_SCALE,
    originY: (box.y + box.h / 2) * SPRITE_SCALE,
  };
}

const cache = new Map<string, Promise<SpriteFit>>();

/** 주소의 스프라이트를 재서 배치를 돌려준다. 실패하면 96×96 전체. 같은 주소는 한 번만 잰다. */
export function measureSprite(url: string): Promise<SpriteFit> {
  let p = cache.get(url);
  if (!p) {
    p = new Promise<SpriteFit>((resolve) => {
      const fallback = () => resolve(fitFor(SPRITE_DEFAULT_SIDE, SPRITE_DEFAULT_SIDE, null));
      const probe = new Image();
      probe.crossOrigin = "anonymous";
      probe.onload = () => {
        try {
          const w = probe.naturalWidth;
          const h = probe.naturalHeight;
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (!ctx || !w || !h) return fallback();
          ctx.drawImage(probe, 0, 0);
          resolve(fitFor(w, h, alphaBounds(ctx.getImageData(0, 0, w, h).data, w, h)));
        } catch {
          fallback(); // canvas 가 오염된 경우 등
        }
      };
      probe.onerror = fallback;
      // 표시용 img 가 받아 둔 캐시(옛 서버의 CORS 없는 응답, 하루 캐시)를 피하려고 측정용 주소를 따로 쓴다.
      probe.src = `${url}${url.includes("?") ? "&" : "?"}cors=1`;
    });
    cache.set(url, p);
  }
  return p;
}
