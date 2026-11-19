// 대표 캐릭터: 대표 개체의 스프라이트를 보이고 입력에 반응하는 변형 애니메이션을 적용한다.
// 갱신은 이벤트가 올 때만 한다. 입력이 없으면 타이머 하나(특수 동작 예약)만 남는다.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

const img = document.querySelector<HTMLImageElement>("#drag img")!;

let current: Animation | null = null;

function play(keyframes: Keyframe[], duration: number) {
  current?.cancel();
  current = img.animate(keyframes, { duration, easing: "ease-out" });
  current.onfinish = () => (current = null);
}

/** 입력 반응: 살짝 눌렀다 튀어오르는 동작. 연속 입력은 마지막 동작을 이어서 덮어쓴다. */
function react() {
  const tilt = (Math.random() - 0.5) * 6; // 좌우 기울기를 조금씩 다르게
  play(
    [
      { transform: "scale(1, 1) rotate(0deg)" },
      { transform: `scale(1.06, 0.92) rotate(${tilt}deg)`, offset: 0.3 },
      { transform: "scale(0.98, 1.03) rotate(0deg)", offset: 0.7 },
      { transform: "scale(1, 1) rotate(0deg)" },
    ],
    160,
  );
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
function showSpecies(speciesId: number | null) {
  if (speciesId == null || !serverUrl) return;
  img.src = `${serverUrl}/sprites/${speciesId}.png`;
}
listen<{ speciesId: number | null }>("representative-changed", (e) => showSpecies(e.payload.speciesId));
invoke<string>("get_server_url").then((u) => {
  serverUrl = u;
  invoke<number | null>("get_representative").then(showSpecies).catch(() => {});
});

// ≡ 버튼: 게임 창을 보이거나 숨긴다.
document.getElementById("menu")!.addEventListener("click", () => {
  invoke("toggle_main").catch(() => {});
});
