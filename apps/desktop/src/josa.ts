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
