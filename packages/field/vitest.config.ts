import { defineConfig } from "vitest/config";

// 월드 전체 검증(validateWorld)이 지도가 늘어 기본 5초를 넘기므로 넉넉하게 둔다.
export default defineConfig({ test: { testTimeout: 30_000 } });
