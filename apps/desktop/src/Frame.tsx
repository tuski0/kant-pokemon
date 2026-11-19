import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { App } from "./App";
import "./frame.css";

/** DS형 게임 창 틀: 제목 줄 24 + 위 화면 + 경첩 12 + 아래 화면(기존 App). */
export function Frame() {
  const [townName, setTownName] = useState("");
  return (
    <div className="frame">
      <div className="titlebar" data-tauri-drag-region>
        <span className="title">KANT Poké</span>
        <button aria-label="게임 창 숨기기" onClick={() => invoke("hide_main").catch(() => {})}>
          –
        </button>
      </div>
      <div className="screen screen-top">
        <div className="sign">{townName || "필드 준비 중"}</div>
      </div>
      <div className="hinge" />
      <div className="screen screen-bottom">
        <App onTownName={setTownName} />
      </div>
    </div>
  );
}
