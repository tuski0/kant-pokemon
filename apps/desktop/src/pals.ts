// 친구 대표 포켓몬: 서버가 보내는 접속 중인 플레이어 목록(roster)을 받아 그림과 닉네임으로 보인다.
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

type Pal = { id: string; name: string; speciesId: number };
const row = document.querySelector<HTMLDivElement>("#row")!;
let serverUrl = "";
let pals: Pal[] = [];

function render() {
  row.replaceChildren();
  if (!serverUrl) return;
  // 칸이 7개라 넘치면 뒤쪽은 생략한다
  for (const p of pals.slice(0, 7)) {
    const card = document.createElement("div");
    card.className = "pal";
    const img = document.createElement("img");
    img.alt = "";
    img.draggable = false;
    img.src = `${serverUrl}/sprites/${p.speciesId}.png`;
    const name = document.createElement("span");
    name.textContent = p.name;
    card.append(img, name);
    row.append(card);
  }
}

listen<{ type: string; players?: Pal[] }>("presence-event", (e) => {
  if (e.payload.type !== "roster" || !Array.isArray(e.payload.players)) return;
  pals = e.payload.players;
  render();
});
// 연결이 끊기면 목록을 비운다(다시 연결되면 서버가 새로 보낸다)
listen("presence-connected", () => {
  pals = [];
  render();
});
invoke<string>("get_server_url").then((u) => {
  serverUrl = u;
  render();
});
