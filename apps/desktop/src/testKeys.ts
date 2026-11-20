// 테스트용: 키 이름에서 물리 키 코드를 만든다(앱은 e.code 로 판정한다).
const CODE: Record<string, string> = {
  Enter: "Enter", Escape: "Escape", Backspace: "Backspace",
  ArrowUp: "ArrowUp", ArrowDown: "ArrowDown", ArrowLeft: "ArrowLeft", ArrowRight: "ArrowRight",
  ".": "Period", "/": "Slash", ",": "Comma",
};
export function keyInit(key: string, extra: KeyboardEventInit = {}): KeyboardEventInit {
  const code = CODE[key] ?? (/^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : /^\d$/.test(key) ? `Digit${key}` : key);
  return { key, code, ...extra };
}
