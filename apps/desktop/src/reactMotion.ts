// 입력 반응 동작: 살짝 눌렀다 튀어오르는 한 번의 움직임. 내 대표(pet.ts)와 친구 창(pals.ts)이 같은 움직임을 쓴다.

/** 한 번의 반응 길이(ms). */
export const REACT_MS = 160;

/** 반응 키프레임. tilt 는 좌우 기울기(도), 매번 조금씩 다르게 준다. */
export function reactKeyframes(tilt: number): Keyframe[] {
  return [
    { transform: "scale(1, 1) rotate(0deg)" },
    { transform: `scale(1.06, 0.92) rotate(${tilt}deg)`, offset: 0.3 },
    { transform: "scale(0.98, 1.03) rotate(0deg)", offset: 0.7 },
    { transform: "scale(1, 1) rotate(0deg)" },
  ];
}

/** 무작위 기울기(−3~+3도). */
export function randomTilt(): number {
  return (Math.random() - 0.5) * 6;
}
