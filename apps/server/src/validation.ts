export const LOGIN_ID_PATTERN = /^[a-z0-9_]+$/;

/** 문제가 있으면 오류 코드, 없으면 null. 가입(3-2)에서도 재사용한다. */
export function validateLoginId(v: unknown): "invalid_login_id" | null {
  return typeof v === "string" && v.length >= 3 && v.length <= 20 && LOGIN_ID_PATTERN.test(v)
    ? null
    : "invalid_login_id";
}

export function validatePassword(v: unknown): "invalid_password" | null {
  return typeof v === "string" && v.length >= 8 && v.length <= 72 ? null : "invalid_password";
}
