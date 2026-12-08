import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Tauri 개발 서버는 고정 포트가 필요하다 (tauri.conf.json 의 devUrl 과 일치).
// 관리 창(index.html)·대표 캐릭터 창(pet.html)·친구 포켓몬 창(pals.html) ·작은 채팅 창(chatwin.html) 네 페이지를 빌드한다.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  // src-tauri 는 감시하지 않는다(Rust 빌드 중 target 안 파일이 잠겨 Vite 감시가 EBUSY 로 죽는다. Tauri 기본 설정과 같음).
  server: { port: 1420, strictPort: true, host: "127.0.0.1", watch: { ignored: ["**/src-tauri/**"] } },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        pet: resolve(import.meta.dirname, "pet.html"),
        pals: resolve(import.meta.dirname, "pals.html"),
        chatwin: resolve(import.meta.dirname, "chatwin.html"),
        bubble: resolve(import.meta.dirname, "bubble.html"),
      },
    },
  },
});
