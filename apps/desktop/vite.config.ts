import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Tauri 개발 서버는 고정 포트가 필요하다 (tauri.conf.json 의 devUrl 과 일치).
// 관리 창(index.html)·대표 캐릭터 창(pet.html)·친구 포켓몬 창(pals.html) 세 페이지를 빌드한다.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true, host: "127.0.0.1" },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        pet: resolve(import.meta.dirname, "pet.html"),
        pals: resolve(import.meta.dirname, "pals.html"),
      },
    },
  },
});
