import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { type AuthSnapshot, type Candidate, type StarterState, Sprite, useAuth, useServerUrl } from "./hooks";
import { Game } from "./Game";
import { useUi } from "./ui";
import { type TrainerResponse } from "@kant/shared";

const ID_RULE = "아이디: 3~20자, 영문 소문자·숫자·_";
const PW_RULE = "비밀번호: 8자 이상";

const ERROR_TEXT: Record<string, string> = {
  invalid_credentials: "아이디 또는 비밀번호가 맞지 않습니다",
  invite_invalid: "초대 코드가 올바르지 않거나 이미 사용되었습니다",
  login_id_taken: "이미 사용 중인 아이디입니다",
  reset_invalid: "재설정 코드가 올바르지 않거나 이미 사용되었습니다",
  invalid_login_id: `아이디 규칙을 확인하세요 (${ID_RULE.replace("아이디: ", "")})`,
  invalid_password: `비밀번호 규칙을 확인하세요 (${PW_RULE.replace("비밀번호: ", "")})`,
  network: "서버에 연결할 수 없습니다",
};

function errorText(e: unknown): string {
  const code = String(e);
  if (code.startsWith("too_many_attempts")) {
    const sec = Number(code.split(":")[1]);
    if (!Number.isFinite(sec) || sec <= 0) return "시도 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요.";
    const min = Math.ceil(sec / 60);
    const when = min < 60 ? `${min}분` : `${Math.ceil(sec / 3600)}시간`;
    return `시도 횟수를 초과했습니다. 약 ${when} 후 다시 시도해 주세요.`;
  }
  return ERROR_TEXT[code] ?? "서버에 연결할 수 없습니다";
}

type Tab = "login" | "signup" | "reset";
const TAB_LABEL: Record<Tab, string> = { login: "로그인", signup: "가입", reset: "비밀번호 재설정" };

function Field(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  secret?: boolean;
}) {
  return (
    <label style={{ display: "block", marginBottom: 8 }}>
      <span style={{ display: "block", fontSize: 13 }}>{props.label}</span>
      <input
        type={props.secret ? "password" : "text"}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        style={{ width: 240, padding: 4 }}
      />
    </label>
  );
}

function LoggedOutView({ initialMessage }: { initialMessage?: string }) {
  const [tab, setTab] = useState<Tab>("login");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(initialMessage ?? null);
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [code, setCode] = useState("");

  useEffect(() => {
    if (initialMessage) setNotice(initialMessage);
  }, [initialMessage]);

  const switchTab = (t: Tab) => {
    setTab(t);
    setError(null);
    setNotice(null);
    setPassword("");
    setPassword2("");
    setCode("");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (tab !== "login" && password !== password2) {
      setError("비밀번호 확인이 일치하지 않습니다");
      return;
    }
    setBusy(true);
    try {
      if (tab === "login") {
        const s = await invoke<AuthSnapshot>("login", { loginId, password });
        if (s.message) setNotice(s.message);
      } else if (tab === "signup") {
        const s = await invoke<AuthSnapshot>("signup", { inviteCode: code, loginId, password });
        if (s.message) setNotice(s.message);
      } else {
        await invoke("reset_password", { loginId, resetCode: code, newPassword: password });
        setTab("login");
        setPassword("");
        setPassword2("");
        setCode("");
        setNotice("비밀번호를 바꿨습니다. 새 비밀번호로 로그인하세요");
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit}>
      <div style={{ marginBottom: 12 }}>
        {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
          <button
            type="button"
            key={t}
            onClick={() => switchTab(t)}
            style={{ marginRight: 4, fontWeight: tab === t ? "bold" : "normal" }}
          >
            {TAB_LABEL[t]}
          </button>
        ))}
      </div>
      {tab === "signup" && <Field label="초대 코드" value={code} onChange={setCode} />}
      {tab === "reset" && <Field label="재설정 코드" value={code} onChange={setCode} />}
      <Field label="아이디" value={loginId} onChange={setLoginId} />
      <Field label={tab === "reset" ? "새 비밀번호" : "비밀번호"} value={password} onChange={setPassword} secret />
      {tab !== "login" && (
        <Field
          label={tab === "reset" ? "새 비밀번호 확인" : "비밀번호 확인"}
          value={password2}
          onChange={setPassword2}
          secret
        />
      )}
      {tab !== "login" && (
        <p style={{ fontSize: 13, color: "#555" }}>
          {ID_RULE}
          <br />
          {PW_RULE}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {busy ? "처리 중..." : tab === "signup" ? "가입" : tab === "reset" ? "비밀번호 바꾸기" : "로그인"}
      </button>
      {error && <p style={{ color: "#b3261e" }}>{error}</p>}
      {notice && <p style={{ color: "#1a5fb4" }}>{notice}</p>}
    </form>
  );
}


const STARTER_ERROR_TEXT: Record<string, string> = {
  no_rerolls_left: "더 이상 다시 뽑을 수 없습니다",
  already_chosen: "이미 스타팅을 골랐습니다",
  gamedata_missing: "서버에 게임 데이터가 없습니다. 운영자에게 알려 주세요",
  trainer_required: "먼저 주인공을 골라야 합니다",
  not_in_offer: "후보에 없는 포켓몬입니다. 화면을 새로 고칩니다",
  network: "서버에 연결할 수 없습니다",
};

function starterErrorText(e: unknown): string {
  return STARTER_ERROR_TEXT[String(e)] ?? "서버에 연결할 수 없습니다";
}

function StarterPicker({ state, onChange }: { state: Extract<StarterState, { status: "choosing" }>; onChange: () => void }) {
  const url = useServerUrl();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(starterErrorText(e));
      if (String(e) === "already_chosen" || String(e) === "not_in_offer") onChange();
    } finally {
      setBusy(false);
    }
  };

  const reroll = () => run(async () => { await invoke("reroll_starter"); onChange(); });
  const choose = (c: Candidate) => {
    if (!confirm(`${c.nameKo}(으)로 시작할까요? 한 번 고르면 바꿀 수 없습니다.`)) return;
    run(async () => { await invoke("choose_starter", { speciesId: c.speciesId }); onChange(); });
  };

  return (
    <section>
      <h2>첫 포켓몬을 고르세요</h2>
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
        {state.candidates.map((c) => (
          <div key={c.speciesId} style={{ border: "1px solid #ccc", borderRadius: 8, padding: 12, width: 200, textAlign: "center" }}>
            <Sprite url={url} speciesId={c.speciesId} size={192} />
            <div style={{ fontSize: 18, fontWeight: "bold", margin: "8px 0" }}>{c.nameKo}</div>
            <div style={{ marginBottom: 8 }}>
              {c.types.map((t) => (
                <span key={t.id} style={{ background: "#eee", borderRadius: 10, padding: "2px 8px", marginRight: 4, fontSize: 13 }}>
                  {t.nameKo}
                </span>
              ))}
            </div>
            <button onClick={() => choose(c)} disabled={busy}>이 포켓몬으로 시작</button>
          </div>
        ))}
      </div>
      <p>
        <button onClick={reroll} disabled={busy || state.rerollsLeft <= 0}>
          다시 뽑기 (남은 횟수 {state.rerollsLeft})
        </button>
      </p>
      {error && <p style={{ color: "#b3261e" }}>{error}</p>}
    </section>
  );
}


/** 주인공 고르기(최소 구현: 칸 목록 + 확인). 한 번 고르면 바꿀 수 없다. */
function TrainerPicker({ options, onDone }: { options: TrainerResponse["options"]; onDone: (id: string) => void }) {
  const url = useServerUrl();
  const [sel, setSel] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cur = options[sel]!;
  const confirm = async () => {
    try {
      await invoke("set_trainer", { trainer: cur.id });
      onDone(cur.id);
    } catch (e) {
      if (String(e) === "trainer_already_set") onDone(cur.id);
      else setError(starterErrorText(e));
      setConfirming(false);
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (confirming) {
        if (e.key === "Enter" || e.key === "z" || e.key === "Z" || e.key === "y") void confirm();
        else if (e.key === "Escape" || e.key === "n" || e.key === "x") setConfirming(false);
        return;
      }
      if (e.key === "ArrowRight") setSel((s) => (s + 1) % options.length);
      else if (e.key === "ArrowLeft") setSel((s) => (s + options.length - 1) % options.length);
      else if (e.key === "ArrowDown") setSel((s) => Math.min(options.length - 1, s + 3));
      else if (e.key === "ArrowUp") setSel((s) => Math.max(0, s - 3));
      else if (e.key === "Enter" || e.key === "z" || e.key === "Z") setConfirming(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const stand = (id: string) => (
    <span style={{ display: "block", width: 48, height: 48, margin: "0 auto", overflow: "hidden" }}>
      <img src={`${url}/field/hero-${id}-walk.png`} alt="" width={192} height={192} style={{ imageRendering: "pixelated", display: "block" }} />
    </span>
  );
  return (
    <section style={{ textAlign: "center", fontSize: 12 }}>
      <div>주인공을 고르세요 (화살표 + Enter)</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 4, margin: "6px 0" }}>
        {options.map((o, i) => (
          <button key={o.id} onClick={() => { setSel(i); setConfirming(true); }} style={{ padding: 2, fontSize: 10, outline: i === sel ? "2px solid #c33" : "none" }}>
            {stand(o.id)}
            {o.nameKo}
          </button>
        ))}
      </div>
      {confirming ? (
        <div>
          {cur.nameKo}: 이 모습으로 할까요? 나중에 바꿀 수 없습니다{" "}
          <button onClick={() => void confirm()}>예</button> <button onClick={() => setConfirming(false)}>아니요</button>
        </div>
      ) : null}
      {error && <p style={{ color: "#b3261e" }}>{error}</p>}
    </section>
  );
}

/** 로그인 후: 스타팅을 아직 안 골랐으면 선택 화면, 골랐으면 게임 화면(홈·상자 등). */
function LoggedInContent({ loginId, onLogout, loggingOut }: { loginId: string; onLogout: () => void; loggingOut: boolean }) {
  const [starter, setStarter] = useState<StarterState | null>(null);
  const [trainerInfo, setTrainerInfo] = useState<TrainerResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { setTrainer } = useUi();
  const refresh = () => {
    invoke<TrainerResponse>("get_trainer")
      .then((t) => { setTrainerInfo(t); setTrainer(t.trainer); })
      .catch((e) => setError(starterErrorText(e)));
    invoke<StarterState>("get_starter")
      .then((s) => { setStarter(s); setError(null); })
      .catch((e) => setError(starterErrorText(e)));
  };
  useEffect(refresh, []);
  useEffect(() => () => setTrainer(null), [setTrainer]);

  if (error) return <p style={{ color: "#b3261e" }}>{error} <button onClick={refresh}>다시 시도</button></p>;
  if (!starter || !trainerInfo) return <p>불러오는 중...</p>;
  if (trainerInfo.trainer === null)
    return <TrainerPicker options={trainerInfo.options} onDone={(id) => { setTrainer(id); setTrainerInfo({ ...trainerInfo, trainer: id as never }); }} />;
  if (starter.status === "choosing") return <StarterPicker state={starter} onChange={refresh} />;
  return <Game loginId={loginId} onLogout={onLogout} loggingOut={loggingOut} />;
}

export function App() {
  const auth = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const logout = () => {
    setLoggingOut(true);
    invoke("logout")
      .catch(() => {})
      .finally(() => setLoggingOut(false));
  };
  const loggedIn = auth?.status === "loggedIn";

  return (
    <main style={{ padding: loggedIn ? 8 : 12 }}>
      {!loggedIn && <h1 style={{ fontSize: 18, margin: "0 0 8px" }}>데스크톱 앱</h1>}
      {(!auth || auth.status === "checking") && <p>로그인 확인 중...</p>}
      {auth?.status === "loggedOut" && <LoggedOutView initialMessage={auth.message} />}
      {auth?.status === "loggedIn" && (
        <LoggedInContent key={auth.loginId} loginId={auth.loginId ?? ""} onLogout={logout} loggingOut={loggingOut} />
      )}
    </main>
  );
}
