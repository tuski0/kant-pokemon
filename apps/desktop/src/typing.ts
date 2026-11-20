/** 글자 입력칸(또는 입력 가능한 곳)에 포커스가 있는 이벤트인지. 게임 키 처리는 이때 반응하지 않는다. */
export function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || !!el.isContentEditable);
}
