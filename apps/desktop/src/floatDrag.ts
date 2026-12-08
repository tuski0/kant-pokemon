// 플로팅 포켓몬 창의 "클릭 = 채팅 열기 / 끌기 = 창 옮기기" 구분.
// data-tauri-drag-region 은 누르는 순간 OS 창 끌기를 시작해서 클릭 이벤트를 삼킨다. 그래서 직접 구분한다:
// 누른 뒤 DRAG_THRESHOLD(px) 이상 움직이면 그때 창 끌기를 시작하고, 움직이지 않고 떼면 클릭이다.
import { getCurrentWindow } from "@tauri-apps/api/window";

export const DRAG_THRESHOLD = 4;

export interface ClickDragTracker {
  press(x: number, y: number): void;
  /** 눌린 채로 움직였다. 처음 임계값을 넘는 순간 한 번만 "drag" 를 돌려준다. */
  move(x: number, y: number, buttons: number): "drag" | null;
  /** 뗐다. 끌지 않고 뗐으면 "click". */
  release(): "click" | null;
}

export function createClickDragTracker(threshold = DRAG_THRESHOLD): ClickDragTracker {
  let down: { x: number; y: number } | null = null;
  let dragging = false;
  return {
    press(x, y) {
      down = { x, y };
      dragging = false;
    },
    move(x, y, buttons) {
      if (!down || dragging) return null;
      if (buttons === 0) {
        // 버튼이 이미 떼어졌다(mouseup 을 못 받은 경우): 상태를 버린다.
        down = null;
        return null;
      }
      if (Math.hypot(x - down.x, y - down.y) >= threshold) {
        dragging = true;
        return "drag";
      }
      return null;
    },
    release() {
      const click = down !== null && !dragging;
      down = null;
      dragging = false;
      return click ? "click" : null;
    },
  };
}

/** `el` 을 끌어 창을 옮길 수 있게 하고, 끌지 않은 클릭에는 onClick 을 부른다. skip(target) 이 true 인 요소(버튼 등)는 건너뛴다. */
export function makeClickOrDrag(el: HTMLElement, onClick: () => void, skip?: (target: EventTarget | null) => boolean): void {
  const tracker = createClickDragTracker();
  el.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || skip?.(e.target)) return;
    tracker.press(e.screenX, e.screenY);
  });
  window.addEventListener("mousemove", (e) => {
    if (tracker.move(e.screenX, e.screenY, e.buttons) === "drag") {
      void getCurrentWindow().startDragging().catch(() => {});
    }
  });
  window.addEventListener("mouseup", () => {
    if (tracker.release() === "click") onClick();
  });
}
