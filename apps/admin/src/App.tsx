import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from "react";
import {
  ADMIN_ACCOUNTS_PATH,
  ADMIN_INVITES_PATH,
  AUTH_LOGIN_PATH,
  AUTH_LOGOUT_PATH,
  HEALTH_PATH,
  adminAccountPath,
  adminResetCodePath,
  type AdminAccountItem,
  type HealthResponse,
  type InviteCreateResponse,
  type InviteListItem,
  type LoginResponse,
  type ResetCodeResponse,
} from "@kant/shared";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";
const TOKEN_KEY = "kant_admin_token";
const NAME_KEY = "kant_admin_name";

function readStore(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStore(key: string, value: string | null) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    /* 저장 불가 환경에서는 메모리 상태만 사용 */
  }
}

class UnauthorizedError extends Error {}

async function api<T>(token: string, method: "GET" | "POST" | "DELETE", path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, { method, headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401) throw new UnauthorizedError();
  if (!res.ok) throw new Error(`요청 실패 (${res.status})`);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

function fmtTime(ms: number | null): string {
  if (ms === null) return "-";
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const th: CSSProperties = { textAlign: "left", borderBottom: "1px solid #ccc", padding: "4px 12px 4px 0" };
const td: CSSProperties = { padding: "4px 12px 4px 0" };
const codeBox: CSSProperties = { fontSize: 28, fontFamily: "monospace", letterSpacing: 2, margin: "8px 0" };

function Login({ notice, onLoggedIn }: { notice: string | null; onLoggedIn: (token: string, name: string) => void }) {
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(notice);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`${API_BASE}${AUTH_LOGIN_PATH}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ loginId, password }),
      });
      if (res.status === 401 || res.status === 400) {
        setMsg("아이디 또는 비밀번호가 맞지 않습니다");
        return;
      }
      if (!res.ok) {
        setMsg(`로그인 실패 (${res.status})`);
        return;
      }
      const data = (await res.json()) as LoginResponse;
      if (data.account.role !== "admin") {
        await fetch(`${API_BASE}${AUTH_LOGOUT_PATH}`, {
          method: "POST",
          headers: { Authorization: `Bearer ${data.token}` },
        }).catch(() => undefined);
        setMsg("운영자 계정이 아닙니다");
        return;
      }
      onLoggedIn(data.token, data.account.loginId);
    } catch {
      setMsg("서버에 연결할 수 없습니다");
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ maxWidth: 320 }}>
      <h2>로그인</h2>
      <p>
        <input placeholder="아이디" value={loginId} onChange={(e) => setLoginId(e.target.value)} autoComplete="username" />
      </p>
      <p>
        <input
          type="password"
          placeholder="비밀번호"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
      </p>
      <button type="submit" disabled={busy || !loginId || !password}>
        로그인
      </button>
      {msg && <p style={{ color: "#b00" }}>{msg}</p>}
    </form>
  );
}

function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          },
          () => alert("복사하지 못했습니다. 코드를 직접 선택해 복사하세요."),
        );
      }}
    >
      {done ? "복사됨" : "복사"}
    </button>
  );
}

function Dashboard({ token, onUnauthorized }: { token: string; onUnauthorized: () => void }) {
  const [invites, setInvites] = useState<InviteListItem[]>([]);
  const [accounts, setAccounts] = useState<AdminAccountItem[]>([]);
  const [newInvite, setNewInvite] = useState<string | null>(null);
  const [resetShown, setResetShown] = useState<{ accountId: string; code: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteText, setDeleteText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const guard = useCallback(
    async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
      try {
        setError(null);
        return await fn();
      } catch (e) {
        if (e instanceof UnauthorizedError) onUnauthorized();
        else setError(e instanceof Error ? e.message : "알 수 없는 오류");
        return undefined;
      }
    },
    [onUnauthorized],
  );

  const refreshInvites = useCallback(
    () => guard(async () => setInvites(await api<InviteListItem[]>(token, "GET", ADMIN_INVITES_PATH))),
    [guard, token],
  );
  const refreshAccounts = useCallback(
    () => guard(async () => setAccounts(await api<AdminAccountItem[]>(token, "GET", ADMIN_ACCOUNTS_PATH))),
    [guard, token],
  );

  useEffect(() => {
    void refreshInvites();
    void refreshAccounts();
  }, [refreshInvites, refreshAccounts]);

  async function issueInvite() {
    const r = await guard(() => api<InviteCreateResponse>(token, "POST", ADMIN_INVITES_PATH));
    if (r) {
      setNewInvite(r.code);
      void refreshInvites();
    }
  }

  async function issueReset(a: AdminAccountItem) {
    if (!confirm(`${a.loginId} 의 재설정 코드를 발급합니다. 이전 재설정 코드는 무효가 됩니다. 계속할까요?`)) return;
    const r = await guard(() => api<ResetCodeResponse>(token, "POST", adminResetCodePath(a.id)));
    if (r) setResetShown({ accountId: a.id, code: r.code });
  }

  async function confirmDelete(a: AdminAccountItem) {
    const r = await guard(async () => {
      await api<void>(token, "DELETE", adminAccountPath(a.id));
      return true;
    });
    if (r) {
      setDeleting(null);
      setDeleteText("");
      setResetShown(null);
      void refreshAccounts();
    }
  }

  return (
    <>
      {error && <p style={{ color: "#b00" }}>{error}</p>}

      <section>
        <h2>초대 코드</h2>
        <button onClick={issueInvite}>초대 코드 발급</button>{" "}
        <button onClick={() => void refreshInvites()}>새로고침</button>
        {newInvite && (
          <div>
            <div style={codeBox}>{newInvite}</div>
            <CopyButton text={newInvite} />
          </div>
        )}
        <table style={{ marginTop: 12, borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={th}>코드</th>
              <th style={th}>발급 시각</th>
              <th style={th}>상태</th>
              <th style={th}>사용한 아이디</th>
              <th style={th}>사용 시각</th>
            </tr>
          </thead>
          <tbody>
            {invites.map((i) => (
              <tr key={i.code}>
                <td style={{ ...td, fontFamily: "monospace" }}>{i.code}</td>
                <td style={td}>{fmtTime(i.createdAt)}</td>
                <td style={td}>{i.usedAt === null ? "미사용" : "사용됨"}</td>
                <td style={td}>{i.usedByLoginId ?? "-"}</td>
                <td style={td}>{fmtTime(i.usedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2>계정</h2>
        <button onClick={() => void refreshAccounts()}>새로고침</button>
        <table style={{ marginTop: 12, borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={th}>아이디</th>
              <th style={th}>역할</th>
              <th style={th}>가입 시각</th>
              <th style={th}></th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id}>
                <td style={td}>{a.loginId}</td>
                <td style={td}>{a.role === "admin" ? "운영자" : "참가자"}</td>
                <td style={td}>{fmtTime(a.createdAt)}</td>
                <td style={td}>
                  <button onClick={() => void issueReset(a)}>재설정 코드 발급</button>
                  {a.role === "player" && deleting !== a.id && (
                    <button
                      style={{ marginLeft: 8 }}
                      onClick={() => {
                        setDeleting(a.id);
                        setDeleteText("");
                      }}
                    >
                      삭제
                    </button>
                  )}
                  {deleting === a.id && (
                    <div style={{ marginTop: 6, fontSize: 13 }}>
                      <div style={{ color: "#b00" }}>
                        계정과 포켓몬·가방·채팅 등 모든 데이터가 영구히 지워지며 되돌릴 수 없습니다. 확인하려면 아이디 <b>{a.loginId}</b> 를 그대로 입력하세요.
                      </div>
                      <input value={deleteText} onChange={(e) => setDeleteText(e.target.value)} placeholder={a.loginId} />{" "}
                      <button disabled={deleteText !== a.loginId} onClick={() => void confirmDelete(a)}>
                        영구 삭제
                      </button>{" "}
                      <button
                        onClick={() => {
                          setDeleting(null);
                          setDeleteText("");
                        }}
                      >
                        취소
                      </button>
                    </div>
                  )}
                  {resetShown?.accountId === a.id && (
                    <span style={{ marginLeft: 12 }}>
                      <span style={{ fontFamily: "monospace", fontSize: 20 }}>{resetShown.code}</span>{" "}
                      <CopyButton text={resetShown.code} />
                      <div style={{ fontSize: 12, color: "#555" }}>
                        이 코드는 지금만 표시됩니다. 참가자에게 직접 전달하세요.
                      </div>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

export function App() {
  const [token, setToken] = useState<string | null>(() => readStore(TOKEN_KEY));
  const [name, setName] = useState<string>(() => readStore(NAME_KEY) ?? "");
  const [notice, setNotice] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState(false);

  useEffect(() => {
    fetch(`${API_BASE}${HEALTH_PATH}`)
      .then((r) => r.json() as Promise<HealthResponse>)
      .then(setHealth)
      .catch(() => setHealthError(true));
  }, []);

  const clearSession = useCallback(() => {
    writeStore(TOKEN_KEY, null);
    writeStore(NAME_KEY, null);
    setToken(null);
  }, []);

  const onUnauthorized = useCallback(() => {
    clearSession();
    setNotice("세션이 끝났습니다. 다른 곳에서 같은 계정으로 로그인했을 수 있습니다.");
  }, [clearSession]);

  async function logout() {
    if (token) {
      await fetch(`${API_BASE}${AUTH_LOGOUT_PATH}`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).catch(
        () => undefined,
      );
    }
    clearSession();
    setNotice(null);
  }

  return (
    <main style={{ fontFamily: "sans-serif", padding: 24 }}>
      <header style={{ display: "flex", gap: 16, alignItems: "baseline" }}>
        <h1 style={{ margin: 0 }}>운영자 웹</h1>
        <small style={{ color: "#666" }}>
          서버: {healthError ? "연결 안 됨" : health ? health.status : "확인 중..."}
        </small>
        {token && (
          <span style={{ marginLeft: "auto" }}>
            로그인: {name} <button onClick={() => void logout()}>로그아웃</button>
          </span>
        )}
      </header>
      {token ? (
        <Dashboard token={token} onUnauthorized={onUnauthorized} />
      ) : (
        <Login
          notice={notice}
          onLoggedIn={(t, n) => {
            writeStore(TOKEN_KEY, t);
            writeStore(NAME_KEY, n);
            setName(n);
            setNotice(null);
            setToken(t);
          }}
        />
      )}
    </main>
  );
}
