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

// ---- 입력 횟수 동기화 (임시 개발용: 3단계에서 로그인 계정으로 교체) ----
export const DEV_PLAYER_ID = "dev-player";
/** 보유할 수 있는 입력 횟수 상한 */
export const MAX_INPUT_BALANCE = 60_000;
export const INPUT_SYNC_PATH = "/dev/input/sync";
export const INPUT_BALANCE_PATH = "/dev/input/balance";

/** 로컬에서 센 증가분을 묶어 보낸다. batchId 가 같으면 서버는 한 번만 더한다. */
export interface InputSyncRequest {
  batchId: string;
  delta: number;
}

export interface InputSyncResponse {
  /** 반영 후 서버 잔액 */
  balance: number;
  /** 이번 요청에서 실제로 더한 양 */
  accepted: number;
  /** 상한(60,000)이나 속도 제한 때문에 버린 양 */
  rejected: number;
  /** 이미 처리한 batchId 의 재전송이면 true (잔액은 변하지 않음) */
  duplicate: boolean;
}

export interface InputBalanceResponse {
  balance: number;
}

// ---- 계정과 세션 ----
export const AUTH_LOGIN_PATH = "/auth/login";
export const AUTH_LOGOUT_PATH = "/auth/logout";
export const AUTH_ME_PATH = "/auth/me";

export type AccountRole = "player" | "admin";

export interface AccountInfo {
  id: string;
  loginId: string;
  role: AccountRole;
}

export interface LoginRequest {
  loginId: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  account: AccountInfo;
}

export interface MeResponse {
  account: AccountInfo;
}
