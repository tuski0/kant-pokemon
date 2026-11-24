// 입력 반응 동작: 한 번 칠 때마다 아래로 눌렸다가 위로 통통 튀어 오르는 한 번의 움직임(봉고캣처럼 칠 때마다 보이게).
// 내 대표(pet.ts)와 친구 창(pals.ts)이 같은 움직임을 쓴다.

/** 한 번의 반응 길이(ms). */
export const REACT_MS = 180;

/** 튀어 오르는 높이(px). 창 여유(spriteBounds 의 SPRITE_PAD=10)에 늘어난 키까지 들어가야 잘리지 않는다. */
export const HOP_PX = 6;

/** 반응 키프레임: 눌림 → 위로 튐 → 착지. tilt 는 좌우 기울기(도), 매번 조금씩 다르게 준다. */
export function reactKeyframes(tilt: number): Keyframe[] {
  return [
    { transform: "translateY(0) scale(1, 1) rotate(0deg)" },
    { transform: `translateY(2px) scale(1.1, 0.88) rotate(${tilt}deg)`, offset: 0.22 },
    { transform: `translateY(${-HOP_PX}px) scale(0.95, 1.07) rotate(${tilt * 0.5}deg)`, offset: 0.55 },
    { transform: "translateY(0) scale(1.06, 0.94) rotate(0deg)", offset: 0.82 },
    { transform: "translateY(0) scale(1, 1) rotate(0deg)" },
  ];
}

/** 무작위 기울기(−3~+3도). */
export function randomTilt(): number {
  return (Math.random() - 0.5) * 6;
}
