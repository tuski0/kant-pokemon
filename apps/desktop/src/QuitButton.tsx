import { invoke } from "@tauri-apps/api/core";

/** 앱을 완전히 끈다(트레이 "게임 종료"와 같음). 남은 입력은 종료 처리에서 서버로 보낸다. */
export function QuitButton() {
  return (
    <button type="button" className="btn small" onClick={() => { invoke("quit_app").catch(() => {}); }}>
      게임 종료
    </button>
  );
}
