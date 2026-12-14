// 친구 포켓몬 창: 창 하나가 접속 중인 친구 한 마리를 그린다. 창을 만들고 닫는 일은 Rust(pals.rs)가 맡고,
// 이 화면은 자기 친구의 정보(닉네임·종)를 받아 그림과 닉네임으로 보인다. 끌어서 옮길 수 있다.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { watchFloatScale } from "./floatScale";
import { createPetSprite } from "./petSprite";
import { makeClickOrDrag } from "./floatDrag";
import { watchUnreadBadge } from "./unreadBadge";
import { REACT_MS, randomTilt, reactKeyframes } from "./reactMotion";
import { createShaker } from "./palShake";
import { giftDoneShort, giftErrorShort } from "./boxGift";

type Info = { name: string; speciesId: number; hasBox: boolean; form?: string; shiny?: boolean; redBeaten?: boolean };
const card = document.querySelector<HTMLDivElement>("#pal")!;
const img = card.querySelector("img")!;
const nameEl = card.querySelector("span")!;
let serverUrl = "";
let info: Info | null = null;

const art = card.querySelector<HTMLDivElement>("#art")!;
/** 닉네임 상자 좌우 최대 폭: 닉네임은 그림 아래쪽에 겹쳐 뜨고(마우스를 올릴 때만), 그림이 좁으면 창을 이만큼까지 넓힌다. */
const NAME_MAX_W = 188;
const NAME_EXTRA_W = 6 * 2 + 2; // 좌우 패딩 + 테두리
const measureCtx = document.createElement("canvas").getContext("2d");

/** 닉네임 상자 폭(배율 100% 기준 px). 화면 배율(zoom)에 영향받지 않게 글꼴로 직접 잰다. */
function nameWidth(text: string): number {
  if (!measureCtx) return NAME_MAX_W;
  measureCtx.font = getComputedStyle(nameEl).font;
  return Math.min(NAME_MAX_W, Math.ceil(measureCtx.measureText(text).width) + NAME_EXTRA_W);
}

const sprite = createPetSprite(img);

// ── 친구의 상자 ───────────────────────────────────────────────────────────────
// 친구가 열지 않은 상자를 가지고 있으면(roster 의 hasBox) 몬스터볼이 뜬다. 누르면 내 입력 1,000회로 대신 열어 준다(보상은 친구가 받는다).
const ball = document.querySelector<HTMLButtonElement>("#ball")!;
const ballImg = ball.querySelector("img")!;
const ballNote = document.querySelector<HTMLDivElement>("#ballnote")!;
let noteTimer: ReturnType<typeof setTimeout> | undefined;
function showNote(text: string, ms: number) {
  ballNote.textContent = text;
  ballNote.classList.add("on");
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => ballNote.classList.remove("on"), ms);
}
function renderBall() {
  const on = !!info?.hasBox;
  ball.classList.toggle("on", on);
  if (!on) ballNote.classList.remove("on");
}
let opening = false;
ball.addEventListener("click", async () => {
  if (opening || !info?.hasBox) return;
  opening = true;
  ball.disabled = true;
  showNote("여는 중", 8000);
  try {
    const res = await invoke<{ reward: Parameters<typeof giftDoneShort>[0] }>("open_box_for_pal");
    showNote(giftDoneShort(res.reward), 3500);
    // 친구의 hasBox 는 서버가 곧 새 roster 로 알려 준다. 그 사이 다시 누르지 못하게 숨긴다.
    if (info) info = { ...info, hasBox: false };
    renderBall();
  } catch (e) {
    showNote(giftErrorShort(e), 3000);
  } finally {
    opening = false;
    ball.disabled = false;
  }
});

function render() {
  renderBall();
  if (!info || !serverUrl) return;
  const { name: rawName, speciesId, form, shiny, redBeaten } = info;
  // 레드를 이긴 트레이너(이스터에그 ②)는 이름 앞에 별표
  const name = redBeaten ? `★ ${rawName}` : rawName;
  nameEl.textContent = name;
  nameEl.title = redBeaten ? "레드를 이긴 트레이너" : "";
  // 평소엔 5세대 정지 그림, 친구가 치면 움직이는 그림(petSprite.ts). 창 높이는 그림에 맞추고(닉네임은 겹쳐 뜬다),
  // 폭은 닉네임이 들어가도록 그림보다 넓을 수 있다.
  void sprite.show(serverUrl, speciesId, form, shiny).then((size) => {
    if (!size) return;
    const w = Math.max(size.w, nameWidth(name));
    const h = size.h;
    card.style.width = `${w}px`;
    card.style.height = `${h}px`;
    art.style.width = `${size.w}px`;
    art.style.height = `${size.h}px`;
    invoke("set_pal_content_size", { w, h }).catch(() => {});
  });
}

watchFloatScale([card]);
watchUnreadBadge(document.getElementById("badge")!);

// 끌면 창 이동, 그냥 클릭하면 이 친구와의 귓속말 작은 창(chatwin)을 연다/닫는다. 몬스터볼 클릭은 채팅을 열지 않는다.
makeClickOrDrag(
  card,
  () => {
    invoke("toggle_chat_window").catch(() => {});
  },
  (t) => t instanceof Element && t.closest("#ball") !== null,
);

// 친구가 입력하면(Rust 가 횟수만 넘긴다) 내 대표가 입력에 반응하는 것과 같은 동작으로 친 만큼 흔든다.
let current: Animation | null = null;
const shake = createShaker(() => {
  sprite.poke();
  current?.cancel();
  current = img.animate(reactKeyframes(randomTilt()), { duration: REACT_MS, easing: "ease-out" });
  current.onfinish = () => (current = null);
});
// 전역 listen 은 다른 친구 창 앞으로 간 이벤트(emit_to)까지 받아 모든 창이 같이 흔들렸다.
// 이 창 앞으로 온 것만 받는다(Rust 는 창 라벨로 emit_to 한다).
const self = getCurrentWebviewWindow();
self.listen<number>("pal-keys", (e) => shake(e.payload));
// 이 친구가 보낸 말풍선이 뜰 때 한 번 흔든다(Rust 가 이 창 앞으로만 보낸다).
self.listen("bubble-shake", () => shake(1));
self.listen<Info>("pal-info", (e) => {
  info = e.payload;
  render();
});
// 서버 연결을 확인하는 동안에는 대표 창처럼 반투명으로 보인다(친구 정보가 최신이 아닐 수 있다).
function showConnection(state: string | undefined) {
  img.style.opacity = !state || state === "connected" ? "1" : "0.45";
}
listen<{ state: string }>("connection-state", (e) => showConnection(e.payload.state));
invoke<{ state: string }>("get_connection_state")
  .then((s) => showConnection(s.state))
  .catch(() => {});
invoke<string>("get_server_url").then((u) => {
  serverUrl = u;
  ballImg.src = `${u}/sprites/items/poke-ball.png`;
  render();
});
invoke<Info | null>("get_pal_info")
  .then((i) => {
    info = i ?? info;
    render();
  })
  .catch(() => {});
