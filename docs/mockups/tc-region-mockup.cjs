// 원작 지도 그림 + 바꿀 곳 표시 시안 HTML 만들기 (그림은 data URI로 넣음)
const fs = require("fs");
const path = require("path");
// 사용법: node docs/mockups/tc-region-mockup.cjs <원작 그림 폴더> [출력 폴더]  (원작 그림은 Git에 넣지 않는다)
const ORIG = process.argv[2] || path.join(__dirname, "..", "orig");
const OUT = process.argv[3] || process.cwd();
const img = (f) => "data:image/png;base64," + fs.readFileSync(path.join(ORIG, f)).toString("base64");

// 표시: k = keep(초록, 원작 출입구 그대로) / m = moved(주황, 위치·용도 바꿈) / x = closed(빨강, 막음) / a = add(파랑, 더함)
// 좌표는 그림 대비 % (x, y, w, h)
const maps = [
  {
    no: "광장", title: "축복시티 (DPPt)", file: "Jubilife_City_Pt.png",
    marks: [
      { k: "m", x: 0, y: 28, w: 3, h: 9, t: "1" },
      { k: "m", x: 97, y: 30, w: 3, h: 9, t: "2" },
      { k: "k", x: 67, y: 95, w: 8, h: 5, t: "3" },
      { k: "m", x: 63, y: 0, w: 6, h: 4, t: "4" },
      { k: "m", x: 87, y: 0, w: 12, h: 5, t: "5" },
    ],
    notes: [
      "건물·길·분수·가로등 배치는 원작 그대로입니다.",
      "③ 남쪽 출구는 태초 지역(1번도로 게이트)으로 이어집니다.",
      "①②④⑤ 출구는 나머지 네 지역 자리입니다. 아직 지역이 없으니 표지판과 울타리로 막아 둡니다.",
      "원작 건물 중 TV방송국·트레이너스쿨 등은 문만 있고 들어갈 수 없게 합니다. 포켓몬센터·상점은 원작 자리 그대로 씁니다.",
      "챔피언로드 입구는 원작에 없습니다. 어디에 둘지 따로 정해야 합니다(아래 질문 3).",
    ],
  },
  {
    no: "①", title: "1번도로 (HGSS)", file: "Kanto_Route_1_HGSS.png",
    marks: [
      { k: "m", x: 31, y: 0, w: 17, h: 11, t: "게이트" },
      { k: "k", x: 44, y: 95, w: 12, h: 5, t: "" },
    ],
    notes: [
      "지도는 원작 그대로입니다.",
      "위쪽 게이트 건물(원래 상록시티로 가는 곳)은 광장 남쪽 출구로 순간 이동합니다.",
      "아래쪽은 원작처럼 태초마을과 끊김 없이 이어집니다.",
    ],
  },
  {
    no: "마을", title: "태초마을 (HGSS)", file: "Pallet_Town_HGSS.png", extendRight: true,
    marks: [
      { k: "k", x: 43, y: 0, w: 14, h: 6, t: "" },
      { k: "a", x: 0, y: 44, w: 5, h: 12, t: "서쪽 출구" },
      { k: "a", x: 100, y: 0, w: 40, h: 100, t: "센터·상점·체육관" },
    ],
    notes: [
      "집 2채·연구소·꽃밭·연못은 원작 자리 그대로입니다(지금 작업 중인 것).",
      "서쪽 나무 줄에 출구를 하나 새로 냅니다. 상록숲 아래쪽 게이트로 순간 이동합니다.",
      "동쪽으로 약 12칸을 넓혀 포켓몬센터·상점·체육관을 둡니다(원작에 없는 시설).",
    ],
  },
  {
    no: "②", title: "상록숲 (HGSS)", file: "Viridian_Forest_HGSS.png",
    marks: [
      { k: "m", x: 10, y: 0, w: 9, h: 5, t: "위 게이트" },
      { k: "m", x: 47, y: 95, w: 10, h: 5, t: "아래 게이트" },
    ],
    notes: [
      "지도는 원작 그대로입니다.",
      "아래 게이트는 태초마을 서쪽 출구와 순간 이동으로 이어집니다.",
      "위 게이트는 3번도로 서쪽 끝과 순간 이동으로 이어집니다.",
    ],
  },
  {
    no: "③", title: "3번도로 (HGSS)", file: "Kanto_Route_3_HGSS.png",
    marks: [
      { k: "m", x: 0, y: 8, w: 3, h: 30, t: "서쪽" },
      { k: "k", x: 86, y: 12, w: 4, h: 13, t: "동굴" },
      { k: "k", x: 79, y: 15, w: 8, h: 20, t: "센터" },
    ],
    notes: [
      "지도는 원작 그대로입니다. 갈색 바위산 여러 단, 계단, 동굴 앞 포켓몬센터가 모두 원작대로 들어갑니다.",
      "서쪽 끝(원래 회색시티 쪽)은 상록숲 위 게이트에서 순간 이동해 도착하는 곳입니다.",
      "동쪽 끝 동굴(원래 달맞이산)이 '산 동굴'입니다. 동굴 안 지도는 나중에 만들고, 지금은 동굴 문이 ④로 바로 이어집니다.",
    ],
  },
  {
    no: "④", title: "19번도로 (HGSS)", file: "Kanto_Route_19_HGSS.png",
    marks: [
      { k: "m", x: 55, y: 0, w: 15, h: 9, t: "게이트" },
      { k: "k", x: 0, y: 95, w: 100, h: 5, t: "바다 → ⑤" },
    ],
    notes: [
      "지도는 원작 그대로입니다. 바위 언덕, 모래사장, 바위가 흩어진 바다.",
      "위쪽 게이트(원래 연분홍시티 쪽)는 ③ 동굴에서 나오는 곳입니다.",
      "아래쪽 바다는 파도타기(뱃지 3개)로 ⑤ 홍련섬까지 이어집니다.",
      "원작 19번도로에는 폭포가 없습니다(아래 질문 2).",
    ],
  },
  {
    no: "⑤", title: "홍련섬 (HGSS)", file: "Cinnabar_Island_HGSS.png",
    marks: [
      { k: "k", x: 0, y: 0, w: 100, h: 5, t: "바다 ← ④" },
      { k: "k", x: 36, y: 58, w: 17, h: 20, t: "센터" },
    ],
    notes: [
      "지도는 원작 그대로입니다. 화산 바위섬과 포켓몬센터.",
      "북쪽 바다로 ④와 이어집니다. 지역의 끝입니다.",
    ],
  },
];

const color = { k: "#2fa84f", m: "#f08a24", x: "#e0443a", a: "#2f7be0" };
const card = (m) => `
<section class="card">
  <h2><span class="no">${m.no}</span> ${m.title}</h2>
  <div class="wrap${m.extendRight ? " ext" : ""}">
    <div class="pic">
      <img src="${img(m.file)}" alt="${m.title}">
      ${m.marks.map((k) => `<div class="mk" style="left:${k.x}%;top:${k.y}%;width:${k.w}%;height:${k.h}%;border-color:${color[k.k]};background:${color[k.k]}33">${k.t ? `<span style="background:${color[k.k]}">${k.t}</span>` : ""}</div>`).join("")}
    </div>
  </div>
  <ul>${m.notes.map((n) => `<li>${n}</li>`).join("")}</ul>
</section>`;

const flow = ["광장 (축복시티)", "게이트", "① 1번도로", "", "태초마을", "서쪽 출구", "② 상록숲", "위 게이트", "③ 3번도로", "동굴", "④ 19번도로", "바다(파도타기)", "⑤ 홍련섬"];
const flowHtml = flow.map((s, i) => (i % 2 === 0 ? `<b>${s}</b>` : `<i>${s ? "→ " + s + " →" : "→"}</i>`)).join("");

const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>태초 지역 시안</title>
<style>
:root{--bg:#f6f4ef;--fg:#222;--card:#fff;--muted:#666}
@media (prefers-color-scheme:dark){:root{--bg:#1c1c1e;--fg:#eee;--card:#2a2a2d;--muted:#aaa}}
body{background:var(--bg);color:var(--fg);font-family:system-ui,"Malgun Gothic",sans-serif;margin:0;padding:16px;line-height:1.55}
h1{font-size:22px;margin:0 0 6px}
.flow{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:10px 0 14px;font-size:14px}
.flow b{background:var(--card);padding:4px 8px;border-radius:6px;box-shadow:0 1px 2px #0002}
.flow i{font-style:normal;color:var(--muted)}
.legend{display:flex;gap:14px;flex-wrap:wrap;font-size:13px;margin-bottom:12px}
.legend span::before{content:"";display:inline-block;width:12px;height:12px;border:2px solid currentColor;margin-right:5px;vertical-align:-2px}
.card{background:var(--card);border-radius:10px;padding:14px;margin:0 0 16px;box-shadow:0 1px 3px #0002}
.card h2{font-size:17px;margin:0 0 10px}.no{display:inline-block;min-width:28px}
.wrap{overflow-x:auto}.pic{position:relative;display:inline-block;max-width:100%}
.ext .pic{margin-right:40%}
.pic img{display:block;max-width:100%;image-rendering:pixelated}
.mk{position:absolute;border:3px solid;box-sizing:border-box}
.mk span{position:absolute;left:0;top:0;color:#fff;font-size:12px;font-weight:700;padding:1px 4px;white-space:nowrap}
.ext .mk[style*="left:100%"]{border-style:dashed}
ul{margin:10px 0 0;padding-left:20px;font-size:14px}
.q{background:var(--card);border-left:4px solid #f08a24;padding:10px 14px;border-radius:6px;font-size:14px}
</style></head><body>
<h1>태초 지역 시안: 원작 지도 그대로 + 바꿀 곳</h1>
<div class="flow">${flowHtml}</div>
<div class="legend"><span style="color:${color.k}">원작 출입구 그대로</span><span style="color:${color.m}">연결 대상만 바꿈</span><span style="color:${color.a}">새로 더함</span></div>
${maps.map(card).join("")}
<div class="q"><b>정할 것</b><ol>
<li>지역 사이 연결: 원작 게이트 건물·동굴을 순간 이동 출입구로 씁니다(위 흐름). 원작 지도 크기·방향이 서로 달라 끊김 없이 이어 붙이면 지도가 겹치기 때문입니다. 1번도로↔태초마을만 원작처럼 끊김 없이 이어집니다.</li>
<li>폭포: 원작 19번도로에는 폭포가 없습니다. ④를 폭포 없이 원작 그대로 둘지, 폭포가 있는 다른 원작 지도를 따로 쓸지.</li>
<li>챔피언로드 입구: 원작 축복시티에 없는 시설입니다. 광장 바깥 한쪽을 넓혀 둘지.</li>
</ol></div>
</body></html>`;
fs.writeFileSync(path.join(OUT, "tc-region-mockup.html"), html);
console.log("ok", (html.length / 1024).toFixed(0) + "KB");
