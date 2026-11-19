import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

type ConnectionSnapshot = { state: "checking" | "connected"; secondsLeft: number | null };
type ActiveTimeSnapshot = {
  activeMs: number;
  status: "active" | "locked" | "displayAsleep" | "connecting" | "loggedOut";
};
type InputSnapshot = {
  count: number;
  serverBalance: number;
  pending: number;
  inFlight: number;
  listening: boolean;
  lastStatus: string;
};

/** 입력 횟수는 Rust 가 1초마다(값이 바뀔 때만) 보내 준다. 입력마다 갱신하지 않는다. */
function useInputSnapshot(): InputSnapshot | null {
  const [snap, setSnap] = useState<InputSnapshot | null>(null);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    invoke<InputSnapshot>("get_input_state").then(setSnap).catch(() => {});
    listen<InputSnapshot>("input-count", (e) => setSnap(e.payload)).then((fn) => (unlisten = fn));
    return () => unlisten?.();
  }, []);
  return snap;
}

/** 유효 실행 시간. 보일 때만 Rust 가 1초마다 보내 준다(잠금·절전·연결 확인 중에는 늘지 않는다). */
function useActiveTime(): ActiveTimeSnapshot | null {
  const [t, setT] = useState<ActiveTimeSnapshot | null>(null);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    invoke<ActiveTimeSnapshot>("get_active_time").then(setT).catch(() => {});
    listen<ActiveTimeSnapshot>("active-time", (e) => setT(e.payload)).then((fn) => (unlisten = fn));
    return () => unlisten?.();
  }, []);
  return t;
}

function formatDuration(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** 서버 연결 상태는 Rust 가 감시해서 바뀔 때만 보내 준다. */
function useConnection(): ConnectionSnapshot | null {
  const [conn, setConn] = useState<ConnectionSnapshot | null>(null);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    invoke<ConnectionSnapshot>("get_connection_state").then(setConn).catch(() => {});
    listen<ConnectionSnapshot>("connection-state", (e) => setConn(e.payload)).then((fn) => (unlisten = fn));
    return () => unlisten?.();
  }, []);
  return conn;
}

type BoxState = {
  hasBox: boolean;
  progressMs: number;
  intervalMs: number;
  running: boolean;
  receivedAtMs: number;
} | null;

/** 서버가 보내는 상자 타이머 상태(바뀔 때만 온다). */
function useBoxState(): BoxState | undefined {
  const [box, setBox] = useState<BoxState | undefined>(undefined);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    invoke<BoxState>("get_box_state").then(setBox).catch(() => {});
    listen<BoxState>("box-state", (e) => setBox(e.payload)).then((fn) => (unlisten = fn));
    return () => unlisten?.();
  }, []);
  return box;
}

/** 남은 시간(ms). 서버 메시지를 받은 시각부터 1초마다 줄이고, 멈춘 동안은 마지막 값을 유지한다. 0 이 되어도 스스로 상자를 만들지 않는다. */
function useRemainingMs(box: BoxState | undefined, ticking: boolean): number | null {
  const [now, setNow] = useState(() => Date.now());
  const frozenAt = useRef<number>(Date.now());
  useEffect(() => {
    if (!box || !box.running || !ticking) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [box, ticking]);
  if (!box) return null;
  const base = Math.max(0, box.intervalMs - box.progressMs);
  if (box.running && ticking) {
    frozenAt.current = now;
  } else if (!box.running) {
    return base;
  }
  return Math.max(0, base - Math.max(0, frozenAt.current - box.receivedAtMs));
}

type Town = { generation: number; nameKo: string };
type TownsState = { towns: Town[]; selected: number };

const TOWN_ERROR_TEXT: Record<string, string> = {
  starter_required: "먼저 첫 포켓몬을 골라야 합니다",
  invalid_request: "고를 수 없는 마을입니다",
  network: "서버에 연결할 수 없습니다",
};

function TownPicker({ onTownName }: { onTownName?: (name: string) => void }) {
  const [data, setData] = useState<TownsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = () =>
    invoke<TownsState>("get_towns")
      .then((d) => { setData(d); setError(null); })
      .catch((e) => setError(TOWN_ERROR_TEXT[String(e)] ?? "서버에 연결할 수 없습니다"));
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const cur = data?.towns.find((t) => t.generation === data.selected);
    if (cur) onTownName?.(cur.nameKo);
  }, [data]);

  const change = async (generation: number) => {
    setBusy(true);
    setError(null);
    try {
      const r = await invoke<{ selected: number }>("set_town", { generation });
      setData((d) => (d ? { ...d, selected: r.selected } : d));
    } catch (e) {
      setError(TOWN_ERROR_TEXT[String(e)] ?? "서버에 연결할 수 없습니다");
    } finally {
      setBusy(false);
    }
  };

  if (!data) {
    return error ? <p style={{ color: "#b3261e" }}>{error} <button onClick={load}>다시 시도</button></p> : null;
  }
  const cur = data.towns.find((t) => t.generation === data.selected);
  return (
    <p>
      마을:{" "}
      <select value={data.selected} disabled={busy} onChange={(e) => change(Number(e.target.value))}>
        {data.towns.map((t) => (
          <option key={t.generation} value={t.generation}>{t.nameKo}</option>
        ))}
      </select>{" "}
      <span style={{ fontSize: 14, color: "#555" }}>현재: {cur?.nameKo ?? "-"}</span>
      {error && <span style={{ color: "#b3261e" }}> {error}</span>}
    </p>
  );
}

const BOX_COST = 1000;
const BOX_ERROR_TEXT: Record<string, string> = {
  not_enough_input: "입력이 1,000회 이상 필요합니다",
  no_box: "열 수 있는 상자가 없습니다",
  invalid_request: "요청이 올바르지 않습니다",
  network: "서버에 연결할 수 없습니다. 다시 시도하면 같은 상자로 이어서 처리합니다",
};

type BoxReward = { kind: "creature"; creature: Creature } | { kind: "egg" };
type BoxOpenResponse = { reward: BoxReward; inputBalance: number; eggs: number };

function ItemImage({ url, name, size = 96 }: { url: string; name: string; size?: number }) {
  if (!url) return <div style={{ width: size, height: size }} />;
  return (
    <img
      src={`${url}/sprites/items/${name}.png`}
      width={size}
      height={size}
      alt=""
      style={{ imageRendering: "pixelated", display: "block", margin: "0 auto" }}
    />
  );
}

function RewardModal({ reward, onClose }: { reward: BoxReward; onClose: () => void }) {
  const url = useServerUrl();
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div style={{ background: "#fff", borderRadius: 8, padding: 24, minWidth: 260, textAlign: "center" }}>
        {reward.kind === "creature" ? (
          <>
            <Sprite url={url} speciesId={reward.creature.speciesId} size={192} />
            <div style={{ fontSize: 20, fontWeight: "bold", margin: "8px 0" }}>
              {reward.creature.nameKo} Lv.{reward.creature.level}
            </div>
            <div>성격: {reward.creature.nature.nameKo}</div>
            <div>
              특성: {reward.creature.ability.nameKo}
              {reward.creature.ability.hidden ? " (숨겨진 특성)" : ""}
            </div>
          </>
        ) : (
          <>
            <ItemImage url={url} name="master-ball" />
            <div style={{ fontSize: 18, margin: "16px 0" }}>전설·환상 포켓몬의 알을 얻었습니다! (부화는 이후 업데이트)</div>
          </>
        )}
        <p><button onClick={onClose}>닫기</button></p>
      </div>
    </div>
  );
}

function Dashboard({ onOpened, onTownName }: { onOpened: () => void; onTownName?: (name: string) => void }) {
  const serverUrl = useServerUrl();
  const [townName, setTownName] = useState("");
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [reward, setReward] = useState<BoxReward | null>(null);
  const openBox = async () => {
    setOpening(true);
    setOpenError(null);
    try {
      const r = await invoke<BoxOpenResponse>("open_box");
      setReward(r.reward);
      onOpened();
    } catch (e) {
      setOpenError(BOX_ERROR_TEXT[String(e)] ?? "서버에 연결할 수 없습니다. 다시 시도하면 같은 상자로 이어서 처리합니다");
    } finally {
      setOpening(false);
    }
  };
  const conn = useConnection();
  const input = useInputSnapshot();
  const active = useActiveTime();
  const box = useBoxState();
  const stopped = conn ? conn.state !== "connected" : true;
  const remaining = useRemainingMs(box, !stopped);
  const stopReason =
    stopped || !box?.running
      ? conn && conn.state !== "connected"
        ? "서버 연결 확인 중 - 멈춤"
        : active?.status === "locked" || active?.status === "displayAsleep"
          ? "화면 잠금 - 멈춤"
          : box && !box.running
            ? "멈춤"
            : ""
      : "";
  const [syncing, setSyncing] = useState(false);
  const syncNow = () => {
    setSyncing(true);
    invoke("sync_input_now")
      .catch(() => {}) // 결과·실패 사유는 lastStatus 로 표시된다
      .finally(() => setSyncing(false));
  };


  return (
    <>
      <p>
        서버:{" "}
        {!conn
          ? "확인 중..."
          : conn.state === "connected"
            ? "연결됨"
            : `연결 확인 중 (${conn.secondsLeft ?? 0}초 안에 복구되지 않으면 종료)`}
      </p>
      <p>
        입력 횟수: <strong style={{ fontSize: 28 }}>{input ? input.count.toLocaleString() : "-"}</strong>
      </p>
      <p>
        다음 상자까지:{" "}
        <strong style={{ fontSize: 28 }}>{remaining === null ? "-" : formatDuration(remaining)}</strong>
        <br />
        <span style={{ fontSize: 14, color: stopReason ? "#b3261e" : "#2e7d32" }}>
          {box ? (stopReason || "진행 중") : ""}
        </span>
      </p>
      {box?.hasBox && (
        <p>
          <ItemImage url={serverUrl} name="poke-ball" size={72} />
          <strong>상자 1개 도착!</strong>{" "}
          <button onClick={openBox} disabled={opening || !input || input.count < BOX_COST}>
            {opening ? "여는 중..." : `${townName ? `${townName}에서 ` : ""}상자 열기`}
          </button>
          {input && input.count < BOX_COST && (
            <span style={{ fontSize: 14, color: "#555" }}> 입력 1,000회가 필요합니다 (현재 {input.count.toLocaleString()})</span>
          )}
          {openError && <span style={{ color: "#b3261e" }}> {openError}</span>}
        </p>
      )}
      {reward && <RewardModal reward={reward} onClose={() => setReward(null)} />}
      <TownPicker onTownName={(n) => { setTownName(n); onTownName?.(n); }} />
      {input && (
        <p style={{ fontSize: 14, color: "#555" }}>
          서버 잔액 {input.serverBalance.toLocaleString()} + 전송 중 {input.inFlight.toLocaleString()} + 로컬 대기{" "}
          {input.pending.toLocaleString()}
          <br />
          상태: {input.lastStatus}{" "}
          <button onClick={syncNow} disabled={syncing}>
            {syncing ? "동기화 중..." : "지금 동기화"}
          </button>
        </p>
      )}
      {input && !input.listening && (
        <p style={{ color: "#b3261e" }}>
          입력 감시가 꺼져 있습니다. 시스템 설정 → 개인정보 보호 및 보안 → <b>입력 모니터링</b>에서 이 앱을
          실행한 프로그램(터미널 등)을 허용한 뒤 앱을 다시 실행하세요.
        </p>
      )}
      {conn && conn.state !== "connected" && (
        <p style={{ color: "#b3261e" }}>연결을 확인하는 동안에는 입력 적립이 보류됩니다.</p>
      )}
    </>
  );
}

// ---- 로그인 ----

type AuthSnapshot = {
  status: "checking" | "loggedOut" | "loggedIn";
  loginId?: string;
  role?: string;
  message?: string;
};

function useAuth(): AuthSnapshot | null {
  const [auth, setAuth] = useState<AuthSnapshot | null>(null);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    invoke<AuthSnapshot>("get_auth_state").then(setAuth).catch(() => {});
    listen<AuthSnapshot>("auth-state", (e) => setAuth(e.payload)).then((fn) => (unlisten = fn));
    return () => unlisten?.();
  }, []);
  return auth;
}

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

// ---- 스타팅 선택과 대표 개체 ----

type TypeInfo = { id: number; nameKo: string };
type Candidate = { speciesId: number; nameKo: string; types: TypeInfo[] };
type Creature = {
  id: string;
  speciesId: number;
  nameKo: string;
  level: number;
  types: TypeInfo[];
  nature: { id: number; nameKo: string };
  ability: { id: number; nameKo: string; hidden: boolean };
};
type StarterState =
  | { status: "choosing"; candidates: Candidate[]; rerollsLeft: number }
  | { status: "done" };
type CreaturesState = { representativeId: string | null; creatures: Creature[] };

const STARTER_ERROR_TEXT: Record<string, string> = {
  no_rerolls_left: "더 이상 다시 뽑을 수 없습니다",
  already_chosen: "이미 스타팅을 골랐습니다",
  gamedata_missing: "서버에 게임 데이터가 없습니다. 운영자에게 알려 주세요",
  not_in_offer: "후보에 없는 포켓몬입니다. 화면을 새로 고칩니다",
  network: "서버에 연결할 수 없습니다",
};

function starterErrorText(e: unknown): string {
  return STARTER_ERROR_TEXT[String(e)] ?? "서버에 연결할 수 없습니다";
}

function useServerUrl(): string {
  const [url, setUrl] = useState("");
  useEffect(() => {
    invoke<string>("get_server_url").then(setUrl).catch(() => {});
  }, []);
  return url;
}

function Sprite({ url, speciesId, size }: { url: string; speciesId: number; size: number }) {
  if (!url) return <div style={{ width: size, height: size }} />;
  return (
    <img
      src={`${url}/sprites/${speciesId}.png`}
      width={size}
      height={size}
      alt=""
      style={{ imageRendering: "pixelated", display: "block", margin: "0 auto" }}
    />
  );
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

function CreatureSummary({ version }: { version: number }) {
  const url = useServerUrl();
  const [data, setData] = useState<CreaturesState | null>(null);
  const [eggs, setEggs] = useState(0);
  useEffect(() => {
    invoke<CreaturesState>("get_creatures").then(setData).catch(() => {});
    invoke<{ eggs: number }>("get_inventory").then((i) => setEggs(i.eggs)).catch(() => {});
  }, [version]);
  if (!data) return null;
  const rep = data.creatures.find((c) => c.id === data.representativeId);
  return (
    <section style={{ marginBottom: 12 }}>
      {rep && (
        <p style={{ fontSize: 18 }}>
          대표: <strong>{rep.nameKo}</strong> Lv.{rep.level}
        </p>
      )}
      <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
        {data.creatures.map((c) => (
          <li key={c.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Sprite url={url} speciesId={c.speciesId} size={48} />
            <span>{c.nameKo} Lv.{c.level}</span>
          </li>
        ))}
      </ul>
      {eggs > 0 && <p style={{ margin: "4px 0" }}>알 {eggs}개</p>}
    </section>
  );
}

/** 로그인 후: 스타팅을 아직 안 골랐으면 선택 화면, 골랐으면 대시보드. */
function LoggedInContent({ onTownName }: { onTownName?: (name: string) => void }) {
  const [starter, setStarter] = useState<StarterState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listVersion, setListVersion] = useState(0);
  const refresh = () => {
    invoke<StarterState>("get_starter")
      .then((s) => { setStarter(s); setError(null); })
      .catch((e) => setError(starterErrorText(e)));
  };
  useEffect(refresh, []);

  if (error) return <p style={{ color: "#b3261e" }}>{error} <button onClick={refresh}>다시 시도</button></p>;
  if (!starter) return <p>불러오는 중...</p>;
  if (starter.status === "choosing") return <StarterPicker state={starter} onChange={refresh} />;
  return (
    <>
      <CreatureSummary version={listVersion} />
      <Dashboard onOpened={() => setListVersion((v) => v + 1)} onTownName={onTownName} />
    </>
  );
}

export function App({ onTownName }: { onTownName?: (name: string) => void } = {}) {
  const auth = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const logout = () => {
    setLoggingOut(true);
    invoke("logout")
      .catch(() => {})
      .finally(() => setLoggingOut(false));
  };

  return (
    <main style={{ padding: 12 }}>
      <h1 style={{ fontSize: 18, margin: "0 0 8px" }}>데스크톱 앱</h1>
      {(!auth || auth.status === "checking") && <p>로그인 확인 중...</p>}
      {auth?.status === "loggedOut" && <LoggedOutView initialMessage={auth.message} />}
      {auth?.status === "loggedIn" && (
        <>
          <p>
            로그인: <strong>{auth.loginId}</strong>{" "}
            <button onClick={logout} disabled={loggingOut}>
              로그아웃
            </button>
          </p>
          <LoggedInContent key={auth.loginId} onTownName={onTownName} />
        </>
      )}
    </main>
  );
}
