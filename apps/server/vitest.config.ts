import { defineConfig } from "vitest/config";

// 전체 검사(pnpm test)는 패키지 테스트를 한꺼번에 돌려 CPU 가 바쁘다. 비밀번호 해시가 느려져
// 가끔 시간 초과가 나므로 넉넉하게 둔다(단독 실행에서는 항상 통과한다).
export default defineConfig({ test: { testTimeout: 30_000, hookTimeout: 30_000 } });
