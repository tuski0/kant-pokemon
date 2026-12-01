// 대표 캐릭터: 대표 개체의 스프라이트를 보이고 입력에 반응하는 변형 애니메이션을 적용한다.
// 갱신은 이벤트가 올 때만 한다. 입력이 없으면 타이머 하나(특수 동작 예약)만 남는다.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { installKeyCounter } from "./keycount";
import { watchFloatScale } from "./floatScale";
import { createPetSprite } from "./petSprite";
import { REACT_MS, randomTilt, reactKeyframes } from "./reactMotion";

installKeyCounter();
// 설정의 플로팅 크기에 맞춰 대표 칸과 상자 칸을 같은 비율로 키우거나 줄인다(창 크기는 Rust 가 맞춘다).
watchFloatScale([document.getElementById("pet")!, document.getElementById("slot")!]);

const img = document.querySelector<HTMLImageElement>("#drag img")!;

let current: Animation | null = null;

function play(keyframes: Keyframe[], duration: number) {
  current?.cancel();
  current = img.animate(keyframes, { duration, easing: "ease-out" });
  current.onfinish = () => (current = null);
}

const sprite = createPetSprite(img);

/** 입력 반응: 움직이는 그림으로 바꾸고(1초 쉬면 정지 그림) 살짝 눌렀다 튀어오른다. 연속 입력은 마지막 동작을 덮어쓴다. */
function react() {
  sprite.poke();
  play(reactKeyframes(randomTilt()), REACT_MS);
}

const SPECIALS: Array<() => void> = [
  // 점프
  () =>
    play(
      [
        { transform: "translateY(0) scale(1, 1)" },
        { transform: "translateY(6px) scale(1.1, 0.88)", offset: 0.2 },
        { transform: "translateY(-34px) scale(0.94, 1.08)", offset: 0.55 },
        { transform: "translateY(0) scale(1.08, 0.92)", offset: 0.85 },
        { transform: "translateY(0) scale(1, 1)" },
      ],
      700,
    ),
  // 좌우로 흔들기
  () =>
    play(
      [
        { transform: "rotate(0deg)" },
        { transform: "rotate(-12deg)", offset: 0.2 },
        { transform: "rotate(10deg)", offset: 0.45 },
        { transform: "rotate(-7deg)", offset: 0.7 },
        { transform: "rotate(0deg)" },
      ],
      800,
    ),
  // 한 바퀴 돌기
  () => play([{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }], 650),
];

/** 20~60초 사이 무작위 간격으로 특수 동작을 한 번씩 한다. */
function scheduleSpecial() {
  setTimeout(() => {
    SPECIALS[Math.floor(Math.random() * SPECIALS.length)]!();
    scheduleSpecial();
  }, 20_000 + Math.random() * 40_000);
}

// 두 방식 중 하나만 쓴다.
//  "input"  : 키보드·마우스 입력에 반응해 움직인다(기본).
//  "random" : 입력과 무관하게 무작위 간격으로 특수 동작을 한다.
const MODE: "input" | "random" = "input";

if (MODE === "input") {
  listen("input-pulse", react);
} else {
  scheduleSpecial();
}

// 서버 연결을 확인하는 동안에는 반투명으로 보여 적립이 보류됨을 알린다.
listen<{ state: string }>("connection-state", (e) => {
  img.style.opacity = e.payload.state === "connected" ? "1" : "0.45";
});

// 대표 개체의 스프라이트. 서버 주소는 Rust 가 알려 주고, 그림은 이미지 주소로 직접 불러온다.
let serverUrl = "";
function showSpecies(speciesId: number | null, form?: string | null, shiny?: boolean) {
  if (speciesId == null || !serverUrl) return;
  // 평소엔 5세대 정지 그림, 입력이 오면 움직이는 그림(petSprite.ts). 창은 두 그림이 모두 들어가는 크기.
  void sprite.show(serverUrl, speciesId, form, shiny).then((size) => {
    if (!size) return; // 더 새 요청이 있다
    const petEl = document.getElementById("pet")!;
    petEl.style.width = `${size.w}px`;
    petEl.style.height = `${size.h}px`;
    slot.style.left = `${size.w}px`;
    invoke("set_pet_content_size", { w: size.w, h: size.h }).catch(() => {});
  });
}
listen<{ speciesId: number | null; form?: string | null; shiny?: boolean }>("representative-changed", (e) => showSpecies(e.payload.speciesId, e.payload.form, e.payload.shiny));
invoke<string>("get_server_url").then((u) => {
  serverUrl = u;
  ballImg.src = `${u}/sprites/items/poke-ball.png`;
  Promise.all([
    invoke<number | null>("get_representative"),
    invoke<string | null>("get_representative_form").catch(() => null),
    invoke<boolean>("get_representative_shiny").catch(() => false),
  ])
    .then(([sp, form, shiny]) => showSpecies(sp, form, shiny))
    .catch(() => {});
});

// ≡ 버튼: 게임 창을 보이거나 숨긴다.
document.getElementById("menu")!.addEventListener("click", () => {
  invoke("toggle_main").catch(() => {});
});

// ── 대표 옆 상자 ──────────────────────────────────────────────────────────────
// 상자를 열 수 있을 때만 창을 오른쪽으로 64px 늘리고 몬스터볼을 보인다. 입력 수는 표시 값이 바뀔 때만 다시 그린다.
const BOX_COST = 1000;
const BOX_ERROR_SHORT: Record<string, string> = {
  not_enough_input: "입력 부족",
  no_box: "상자 없음",
  network: "연결 실패",
};
const slot = document.getElementById("slot")!;
const ball = document.getElementById("ball") as HTMLButtonElement;
const ballImg = ball.querySelector("img")!;
const note = document.getElementById("ballnote")!;

let hasBox = false;
let count = 0;
let opening = false;
let openError: string | null = null;
let errorTimer: ReturnType<typeof setTimeout> | undefined;
let lastNote = "";
let lastReady = false;

function renderBall() {
  const ready = hasBox && count >= BOX_COST;
  if (ready !== lastReady) {
    lastReady = ready;
    ball.classList.toggle("ready", ready);
  }
  const text = opening ? "여는 중" : (openError ?? (ready ? "" : `${Math.max(0, BOX_COST - count).toLocaleString()}회 더`));
  if (text !== lastNote) {
    lastNote = text;
    note.textContent = text;
  }
}

// 대표 옆 칸은 열 수 있을 때만(상자 보유 + 입력 1,000회 이상) 보인다. 여는 중이거나 오류 문구를 보이는 동안은 유지한다.
let slotShown = false;
function updateSlot() {
  const want = hasBox && (count >= BOX_COST || opening || openError !== null);
  if (want === slotShown) return;
  slotShown = want;
  if (want) {
    // 창을 먼저 늘린 뒤 칸을 보인다.
    invoke("set_pet_box_slot", { on: true })
      .then(() => {
        if (slotShown) slot.classList.add("on");
      })
      .catch(() => {});
  } else {
    slot.classList.remove("on");
    invoke("set_pet_box_slot", { on: false }).catch(() => {});
  }
}

function setHasBox(next: boolean) {
  if (next === hasBox) return;
  hasBox = next;
  if (next) {
    // 입력 수는 한 번 새로 읽는다.
    invoke<{ count: number }>("get_input_state")
      .then((s) => {
        count = s.count;
        renderBall();
        updateSlot();
      })
      .catch(() => {});
  }
  renderBall();
  updateSlot();
}

listen<{ hasBox: boolean } | null>("box-state", (e) => setHasBox(!!e.payload?.hasBox));
listen<{ count: number }>("input-count", (e) => {
  if (e.payload.count !== count) {
    count = e.payload.count;
    if (hasBox) {
      renderBall();
      updateSlot();
    }
  }
});
invoke<{ hasBox: boolean } | null>("get_box_state")
  .then((s) => setHasBox(!!s?.hasBox))
  .catch(() => {});

ball.addEventListener("click", async () => {
  if (opening || !hasBox || count < BOX_COST) return;
  opening = true;
  openError = null;
  clearTimeout(errorTimer);
  renderBall();
  try {
    await invoke("open_box_from_pet");
  } catch (e) {
    const code = String(e);
    openError = BOX_ERROR_SHORT[code] ?? "열 수 없음";
    errorTimer = setTimeout(() => {
      openError = null;
      renderBall();
      updateSlot();
    }, 4000);
  } finally {
    opening = false;
    renderBall();
    updateSlot();
  }
});
