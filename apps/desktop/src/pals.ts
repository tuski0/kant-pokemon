// 친구 포켓몬 창: 창 하나가 접속 중인 친구 한 마리를 그린다. 창을 만들고 닫는 일은 Rust(pals.rs)가 맡고,
// 이 화면은 자기 친구의 정보(닉네임·종)를 받아 그림과 닉네임으로 보인다. 끌어서 옮길 수 있다.
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { watchFloatScale } from "./floatScale";
import { measureSprite, pickSpriteUrl } from "./spriteBounds";
import { REACT_MS, randomTilt, reactKeyframes } from "./reactMotion";
import { createShaker } from "./palShake";

type Info = { name: string; speciesId: number };
const card = document.querySelector<HTMLDivElement>("#pal")!;
const img = card.querySelector("img")!;
const nameEl = card.querySelector("span")!;
let serverUrl = "";
let info: Info | null = null;

const art = card.querySelector<HTMLDivElement>("#art")!;
/** 닉네임 줄 높이(마진 2 + 상자 20)와 좌우 최대 폭: pals.html 의 span 스타일과 같아야 한다. */
const NAME_H = 22;
const NAME_MAX_W = 188;
const NAME_EXTRA_W = 6 * 2 + 2; // 좌우 패딩 + 테두리
const measureCtx = document.createElement("canvas").getContext("2d");

/** 닉네임 상자 폭(배율 100% 기준 px). 화면 배율(zoom)에 영향받지 않게 글꼴로 직접 잰다. */
function nameWidth(text: string): number {
  if (!measureCtx) return NAME_MAX_W;
  measureCtx.font = getComputedStyle(nameEl).font;
  return Math.min(NAME_MAX_W, Math.ceil(measureCtx.measureText(text).width) + NAME_EXTRA_W);
}

let renderToken = 0;
function render() {
  if (!info || !serverUrl) return;
  const { name, speciesId } = info;
  nameEl.textContent = name;
  const token = ++renderToken;
  // 1~4세대는 HGSS 필드 그림, 없으면 기존 정지 그림. 투명 여백을 뺀 크기를 재서 창을 그림(가운데) + 닉네임에 맞춘다.
  void pickSpriteUrl(serverUrl, speciesId).then(async (src) => {
    const fit = await measureSprite(src);
    if (token !== renderToken) return;
    const w = Math.max(fit.w, nameWidth(name));
    const h = fit.h + NAME_H;
    card.style.width = `${w}px`;
    card.style.height = `${h}px`;
    art.style.width = `${fit.w}px`;
    art.style.height = `${fit.h}px`;
    img.style.left = `${fit.left}px`;
    img.style.top = `${fit.top}px`;
    img.style.width = `${fit.imgW}px`;
    img.style.height = `${fit.imgH}px`;
    img.style.transformOrigin = `${fit.originX}px ${fit.originY}px`;
    if (img.getAttribute("src") !== src) img.src = src;
    invoke("set_pal_content_size", { w, h }).catch(() => {});
  });
}

watchFloatScale([card]);

// 친구가 입력하면(Rust 가 횟수만 넘긴다) 내 대표가 입력에 반응하는 것과 같은 동작으로 친 만큼 흔든다.
let current: Animation | null = null;
const shake = createShaker(() => {
  current?.cancel();
  current = img.animate(reactKeyframes(randomTilt()), { duration: REACT_MS, easing: "ease-out" });
  current.onfinish = () => (current = null);
});
// 전역 listen 은 다른 친구 창 앞으로 간 이벤트(emit_to)까지 받아 모든 창이 같이 흔들렸다.
// 이 창 앞으로 온 것만 받는다(Rust 는 창 라벨로 emit_to 한다).
const self = getCurrentWebviewWindow();
self.listen<number>("pal-keys", (e) => shake(e.payload));
self.listen<Info>("pal-info", (e) => {
  info = e.payload;
  render();
});
invoke<string>("get_server_url").then((u) => {
  serverUrl = u;
  render();
});
invoke<Info | null>("get_pal_info")
  .then((i) => {
    info = i ?? info;
    render();
  })
  .catch(() => {});
