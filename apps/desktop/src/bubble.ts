// 말풍선 창: Rust(bubbles.rs)가 보낸 새 말풍선을 쌓아 그리고, 때가 되면 지운다. 다 사라지면 창을 숨기라고 알린다.
import { invoke } from "@tauri-apps/api/core";
import { watchBubbleScale } from "./bubbleScale";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { type BubbleItem, nextExpiry, pruneBubbles, pushBubble } from "./bubbleLogic";

const stack = document.getElementById("stack")!;
// 설정의 말풍선 크기에 맞춰 글자·여백·테두리를 같은 비율로 키우거나 줄인다(창 크기는 Rust 가 맞춘다).
watchBubbleScale(stack);
let list: BubbleItem[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;

function render() {
  stack.replaceChildren(
    ...list.map((b) => {
      const el = document.createElement("div");
      el.className = b.dashed ? "b dashed" : "b";
      el.textContent = b.text; // 글 내용은 textContent 로만 넣는다
      return el;
    }),
  );
}

function schedule() {
  clearTimeout(timer);
  const ms = nextExpiry(list, Date.now());
  if (ms === null) return;
  timer = setTimeout(() => {
    list = pruneBubbles(list, Date.now());
    render();
    if (list.length === 0) invoke("bubble_empty").catch(() => {});
    else schedule();
  }, ms + 20);
}

const self = getCurrentWebviewWindow();
const added = self.listen<{ id: number; text: string; dashed: boolean }>("bubble-add", (e) => {
  list = pushBubble(list, e.payload, Date.now());
  render();
  schedule();
});
const cleared = self.listen("bubble-clear", () => {
  list = [];
  clearTimeout(timer);
  render();
});
// 두 구독이 끝난 뒤 준비됐다고 알린다(그 전에 온 말풍선은 Rust 가 모아 뒀다가 넘긴다).
void Promise.all([added, cleared]).then(() => invoke("bubble_ready").catch(() => {}));
