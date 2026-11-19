import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 개발 중에는 /api 를 로컬 서버로 프록시한다. 대상은 KANT_SERVER_URL 로 바꿀 수 있다(기본 http://127.0.0.1:3001). 다른 주소를 쓰려면 VITE_API_BASE_URL 을 지정한다.
const target = process.env.KANT_SERVER_URL || "http://127.0.0.1:3001";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      "/api": { target, rewrite: (p) => p.replace(/^\/api/, "") },
    },
  },
});
