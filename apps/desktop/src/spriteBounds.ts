// 스프라이트의 투명 여백을 뺀 "실제 그려진 부분" 크기 계산. 플로팅 창(대표·친구)을 그림에 딱 맞게 줄이는 데 쓴다.
// 여백은 앱 웹뷰의 canvas 로 잰다. 서버가 CORS 를 열지 않았거나(옛 서버) 읽을 수 없으면 그림 전체를 쓴다.

/** 알파가 0 보다 큰 픽셀의 경계 상자(원본 픽셀 단위). */
export type Bounds = { x: number; y: number; w: number; h: number };

/**
 * 사방 여유(배율 적용 후 px): 입력할 때 위로 튀어 오르는 동작(reactMotion 의 HOP_PX)이 창 밖으로 잘리지 않게 한다.
 */
export const SPRITE_PAD = 10;
/** 원본 한 변에 따른 확대 배율: 96px 그림은 2배(192), HGSS 필드 그림 32px 는 4배(128), 64px 는 3배(192). */
export function scaleFor(natW: number): number {
  return natW <= 32 ? 4 : natW <= 64 ? 3 : 2;
}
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
  const k = scaleFor(natW);
  return {
    w: box.w * k + SPRITE_PAD * 2,
    h: box.h * k + SPRITE_PAD * 2,
    left: SPRITE_PAD - box.x * k,
    top: SPRITE_PAD - box.y * k,
    imgW: natW * k,
    imgH: natH * k,
    originX: (box.x + box.w / 2) * k,
    originY: (box.y + box.h / 2) * k,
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

/** HGSS 필드 그림이 있는 마지막 도감 번호(1~4세대). 5세대는 원작에 없다. */
export const FOLLOW_LAST_ID = 493;

const followOk = new Map<string, Promise<boolean>>();

/**
 * 대표·친구 창이 보일 그림 주소. 1~493 은 HGSS 필드 그림(정면 정지 자세, 칠 때 튀기에 어울리는 작은 도트 그림)을 쓰고,
 * 없거나(5세대) 서버가 아직 옛 버전이라 받지 못하면 기존 정지 그림을 쓴다. 같은 번호는 한 번만 확인한다.
 */
export function pickSpriteUrl(serverUrl: string, speciesId: number): Promise<string> {
  const plain = `${serverUrl}/sprites/${speciesId}.png`;
  if (speciesId < 1 || speciesId > FOLLOW_LAST_ID) return Promise.resolve(plain);
  // ?v=2: 옆모습(v1)을 하루 캐시한 앱이 정면 그림으로 바로 바뀌게 한다. 그림을 또 바꾸면 올린다.
  const follow = `${serverUrl}/sprites/follow/${speciesId}.png?v=2`;
  let ok = followOk.get(follow);
  if (!ok) {
    ok = new Promise<boolean>((resolve) => {
      const probe = new Image();
      probe.onload = () => resolve(true);
      probe.onerror = () => resolve(false);
      probe.src = follow;
    });
    followOk.set(follow, ok);
  }
  return ok.then((has) => (has ? follow : plain));
}
