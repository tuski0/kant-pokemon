import { invoke } from "@tauri-apps/api/core";

/** 앱을 완전히 끈다(트레이 "게임 종료"와 같음). 남은 입력은 종료 처리에서 서버로 보낸다. 로그인·설정 화면의 "게임 종료" 줄이 부른다. */
export function quitApp(): void {
  invoke("quit_app").catch(() => {});
}
