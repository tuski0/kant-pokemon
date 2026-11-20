/** 목적격 조사: 받침 있으면 "을", 없으면 "를". 한글로 끝나지 않으면(영문·숫자·기호) "을(를)" 로 둔다. */
export function objectParticle(name: string): string {
  const last = name.trim().slice(-1);
  if (!last) return "을(를)";
  const code = last.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return "을(를)";
  return (code - 0xac00) % 28 === 0 ? "를" : "을";
}

export function withObjectParticle(name: string): string {
  return `${name}${objectParticle(name)}`;
}

function hasBatchim(name: string): boolean | null {
  const last = name.trim().slice(-1);
  if (!last) return null;
  const code = last.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return null;
  return (code - 0xac00) % 28 !== 0;
}

/** 주제 조사: 받침 있으면 "은", 없으면 "는". 한글로 끝나지 않으면 "은(는)". */
export function withTopicParticle(name: string): string {
  const b = hasBatchim(name);
  return `${name}${b === null ? "은(는)" : b ? "은" : "는"}`;
}

/** 주격 조사: "이" / "가". 한글로 끝나지 않으면 "이(가)". */
export function withSubjectParticle(name: string): string {
  const b = hasBatchim(name);
  return `${name}${b === null ? "이(가)" : b ? "이" : "가"}`;
}
