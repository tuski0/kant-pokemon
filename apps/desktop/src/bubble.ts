// 말풍선 창: Rust(bubbles.rs)가 보낸 새 말풍선을 쌓아 그리고, 때가 되면 지운다. 다 사라지면 창을 숨기라고 알린다.
import { invoke } from "@tauri-apps/api/core";
import { watchBubbleScale } from "./bubbleScale";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { type BubbleItem, nextExpiry, pruneBubbles, pushBubble, removeConversation } from "./bubbleLogic";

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
      // 누르면 그 대화로 작은 창을 열고 입력칸에 커서를 둔다(답장). 그 대화의 말풍선은 모두 치운다.
      el.addEventListener("click", () => {
        invoke("open_chat_from_bubble", { target: b.target }).catch(() => {});
        list = removeConversation(list, b.target);
        render();
        if (list.length === 0) {
          over = false;
          invoke("bubble_empty").catch(() => {});
        } else schedule();
      });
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
    if (list.length === 0) {
      over = false;
      invoke("bubble_empty").catch(() => {});
    } else schedule();
  }, ms + 20);
}

const self = getCurrentWebviewWindow();
// 평소 이 창은 클릭이 통과한다. Rust 가 알려 주는 마우스 좌표에 말풍선이 있으면 클릭을 받게 하고, 벗어나면 다시 통과시킨다.
let over = false;
const cursor = self.listen<{ x: number; y: number }>("bubble-cursor", (e) => {
  const on = document.elementFromPoint(e.payload.x, e.payload.y)?.closest(".b") != null;
  if (on === over) return;
  over = on;
  invoke("bubble_hover", { overBubble: on }).catch(() => {});
});
const added = self.listen<{ id: number; text: string; dashed: boolean; target: BubbleItem["target"] }>("bubble-add", (e) => {
  list = pushBubble(list, e.payload, Date.now());
  render();
  schedule();
});
const cleared = self.listen("bubble-clear", () => {
  over = false;
  list = [];
  clearTimeout(timer);
  render();
});
// 두 구독이 끝난 뒤 준비됐다고 알린다(그 전에 온 말풍선은 Rust 가 모아 뒀다가 넘긴다).
void Promise.all([added, cleared, cursor]).then(() => invoke("bubble_ready").catch(() => {}));
