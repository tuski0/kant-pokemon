/** GET /health 응답 계약. 서버·운영자 웹·데스크톱이 함께 사용한다. */
export interface HealthResponse {
  status: "ok" | "error";
  /** 서버 시각 (ISO 8601) */
  time: string;
  db: {
    ok: boolean;
    /** 적용된 마이그레이션 중 가장 큰 버전. DB가 닫혀 있으면 null */
    schemaVersion: number | null;
  };
}

export const HEALTH_PATH = "/health";
export const DEFAULT_SERVER_PORT = 3001;
export const DEFAULT_API_BASE_URL = `http://localhost:${DEFAULT_SERVER_PORT}`;
