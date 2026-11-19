import { type ReactNode, useCallback, useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  type CreaturesState,
  type TownsState,
  Sprite,
  ItemImage,
  formatDuration,
  useActiveTime,
  useBoxState,
  useConnection,
  useInputSnapshot,
  useRemainingMs,
  useServerUrl,
} from "./hooks";
import { useUi } from "./ui";
import "./game.css";

const BOX_COST = 1000;
const TOWN_ERROR_TEXT: Record<string, string> = {
  starter_required: "먼저 첫 포켓몬을 골라야 합니다",
  network: "서버에 연결할 수 없습니다",
};

type Screen = "home" | "creatures" | "bag" | "dex" | "box" | "towns" | "settings";

const icon = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

const MENU: { key: Exclude<Screen, "home">; label: string; svg: ReactNode }[] = [
  { key: "creatures", label: "포켓몬", svg: icon(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><circle cx="12" cy="12" r="2.5" /></>) },
  { key: "bag", label: "가방", svg: icon(<><path d="M6 8h12l1 12H5z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></>) },
  { key: "dex", label: "도감", svg: icon(<><path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z" /><path d="M9 8h6M9 12h6" /></>) },
  { key: "box", label: "박스", svg: icon(<><path d="M4 9h16v11H4z" /><path d="M3 5h18v4H3z" /><path d="M10 13h4" /></>) },
  { key: "towns", label: "타운맵", svg: icon(<><path d="M4 11l8-6 8 6" /><path d="M6 10v10h12V10" /><path d="M10 20v-5h4v5" /></>) },
  { key: "settings", label: "설정", svg: icon(<><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /></>) },
];

type GameData = {
  conn: ReturnType<typeof useConnection>;
  input: ReturnType<typeof useInputSnapshot>;
  active: ReturnType<typeof useActiveTime>;
  box: ReturnType<typeof useBoxState>;
  remaining: number | null;
  stopReason: string;
};

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}

function useTowns() {
  const ui = useUi();
  const [data, setData] = useState<TownsState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      invoke<TownsState>("get_towns")
        .then((d) => { setData(d); setError(null); })
        .catch((e) => setError(TOWN_ERROR_TEXT[String(e)] ?? "서버에 연결할 수 없습니다")),
    [],
  );
  useEffect(() => { load(); }, [load]);
  const cur = data?.towns.find((t) => t.generation === data.selected);
  const { setTownName } = ui;
  useEffect(() => {
    if (cur) setTownName(cur.nameKo);
  }, [cur?.nameKo, setTownName]);
  return { data, cur, error, reload: load };
}
type TownsApi = ReturnType<typeof useTowns>;

function SubScreen({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  return (
    <div className="sub">
      <div className="sub-head">
        <button className="btn back" onClick={onBack}>뒤로</button>
        <h2>{title}</h2>
      </div>
      <div className="sub-body">{children}</div>
    </div>
  );
}

function Home({ g, onGo }: { g: GameData; onGo: (s: Screen) => void }) {
  const { conn, input, box, remaining, stopReason } = g;
  const canOpen = !!box?.hasBox && !!input && input.count >= BOX_COST;
  return (
    <div className="home">
      {conn && conn.state !== "connected" && (
        <p className="warn">
          연결 확인 중 ({conn.secondsLeft ?? 0}초 안에 복구되지 않으면 종료)
          <br />
          연결을 확인하는 동안에는 입력 적립이 보류됩니다.
        </p>
      )}
      {input && !input.listening && (
        <p className="warn">
          입력 감시가 꺼져 있습니다. 시스템 설정 → 개인정보 보호 및 보안 → <b>입력 모니터링</b>에서 이 앱을
          실행한 프로그램(터미널 등)을 허용한 뒤 앱을 다시 실행하세요.
        </p>
      )}
      <div className="status">
        <div className="cell">
          <span className="cell-label">입력</span>
          <strong>{input ? input.count.toLocaleString() : "-"}</strong>
        </div>
        <div className="cell">
          <span className="cell-label">다음 상자</span>
          <strong>{remaining === null ? "-" : formatDuration(remaining)}</strong>
          {stopReason && <span className="cell-note">{stopReason}</span>}
        </div>
        <div className={canOpen ? "cell cell-hot" : "cell"}>
          <span className="cell-label">상자</span>
          <strong>{box?.hasBox ? "있음" : "없음"}</strong>
          {box?.hasBox && <span className="cell-note">대표 옆에서 열기</span>}
        </div>
      </div>
      <div className="menu">
        {MENU.map((m, i) => (
          <button key={m.key} className="btn menu-btn" onClick={() => onGo(m.key)}>
            <span className="menu-num">{i + 1}</span>
            {m.svg}
            <span>{m.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function BoxScreen({ onBack }: { onBack: () => void }) {
  return (
    <SubScreen title="박스" onBack={onBack}>
      <p className="hint">준비 중</p>
    </SubScreen>
  );
}

/** 타운맵: 현재 마을을 크게, 9개 마을 목록에서 현재 마을만 강조한다(보기 전용). */
function TownMapScreen({ towns, onBack }: { towns: TownsApi; onBack: () => void }) {
  return (
    <SubScreen title="타운맵" onBack={onBack}>
      <div className="town-name town-current">{towns.cur?.nameKo ?? "-"}</div>
      <ul className="town-list town-map">
        {towns.data?.towns.map((t) => (
          <li key={t.generation} className={t.generation === towns.data?.selected ? "town-chip on" : "town-chip"}>
            {t.nameKo}
          </li>
        ))}
      </ul>
      {towns.error && (
        <p className="warn">{towns.error} <button className="btn" onClick={towns.reload}>다시 시도</button></p>
      )}
    </SubScreen>
  );
}

function CreaturesScreen({ version, onBack }: { version: number; onBack: () => void }) {
  const url = useServerUrl();
  const [data, setData] = useState<CreaturesState | null>(null);
  const [eggs, setEggs] = useState(0);
  useEffect(() => {
    invoke<CreaturesState>("get_creatures").then(setData).catch(() => {});
    invoke<{ eggs: number }>("get_inventory").then((i) => setEggs(i.eggs)).catch(() => {});
  }, [version]);
  const rep = data?.creatures.find((c) => c.id === data.representativeId);
  return (
    <SubScreen title="포켓몬" onBack={onBack}>
      {rep && (
        <p style={{ margin: "0 0 6px" }}>
          대표: <strong>{rep.nameKo}</strong> Lv.{rep.level}
        </p>
      )}
      <ul className="creature-list">
        {data?.creatures.map((c) => (
          <li key={c.id}>
            <Sprite url={url} speciesId={c.speciesId} size={48} />
            <span>{c.nameKo} Lv.{c.level}</span>
          </li>
        ))}
      </ul>
      {eggs > 0 && <p style={{ margin: "4px 0" }}>알 {eggs}개</p>}
    </SubScreen>
  );
}

const POCKETS = [
  { key: "items", label: "도구" },
  { key: "tm", label: "기술머신" },
  { key: "key", label: "중요한 물건" },
] as const;
type PocketKey = (typeof POCKETS)[number]["key"];

function BagScreen({ version, onBack }: { version: number; onBack: () => void }) {
  const url = useServerUrl();
  const [eggs, setEggs] = useState(0);
  const [pocket, setPocket] = useState<PocketKey>("items");
  useEffect(() => {
    invoke<{ eggs: number }>("get_inventory").then((i) => setEggs(i.eggs)).catch(() => {});
  }, [version]);
  // 좌우 화살표 키로 주머니를 넘긴다.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      setPocket((cur) => {
        const i = POCKETS.findIndex((p) => p.key === cur);
        const n = (i + (e.key === "ArrowRight" ? 1 : -1) + POCKETS.length) % POCKETS.length;
        return POCKETS[n]!.key;
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <SubScreen title="가방" onBack={onBack}>
      <div className="pockets" role="tablist" aria-label="가방 주머니">
        {POCKETS.map((p) => (
          <button
            key={p.key}
            role="tab"
            aria-selected={pocket === p.key}
            className={pocket === p.key ? "btn pocket on" : "btn pocket"}
            onClick={() => setPocket(p.key)}
          >
            {p.label}
          </button>
        ))}
      </div>
      {pocket === "key" && eggs > 0 ? (
        <p style={{ margin: "8px 0 0", display: "flex", alignItems: "center", gap: 8 }}>
          <ItemImage url={url} name="egg" size={32} />
          <span>알 ×{eggs}</span>
        </p>
      ) : (
        <p className="hint">비어 있음</p>
      )}
    </SubScreen>
  );
}

function SettingsScreen({ g, loginId, onLogout, loggingOut, onBack }: { g: GameData; loginId: string; onLogout: () => void; loggingOut: boolean; onBack: () => void }) {
  const { conn, input } = g;
  const [syncing, setSyncing] = useState(false);
  const syncNow = () => {
    setSyncing(true);
    invoke("sync_input_now")
      .catch(() => {}) // 결과·실패 사유는 lastStatus 로 표시된다
      .finally(() => setSyncing(false));
  };
  return (
    <SubScreen title="설정" onBack={onBack}>
      <p className="row">
        로그인: <strong>{loginId}</strong>{" "}
        <button className="btn small" onClick={onLogout} disabled={loggingOut}>로그아웃</button>
      </p>
      <p className="row">
        서버:{" "}
        {!conn ? "확인 중..." : conn.state === "connected" ? "연결됨" : `연결 확인 중 (${conn.secondsLeft ?? 0}초 안에 복구되지 않으면 종료)`}
      </p>
      {input && (
        <p className="row small-text">
          서버 잔액 {input.serverBalance.toLocaleString()} + 전송 중 {input.inFlight.toLocaleString()} + 로컬 대기{" "}
          {input.pending.toLocaleString()}
          <br />
          상태: {input.lastStatus}{" "}
          <button className="btn small" onClick={syncNow} disabled={syncing}>
            {syncing ? "동기화 중..." : "지금 동기화"}
          </button>
        </p>
      )}
    </SubScreen>
  );
}

/** 스타팅을 고른 뒤의 아래 화면: 홈 메뉴와 하위 화면. */
export function Game({ loginId, onLogout, loggingOut }: { loginId: string; onLogout: () => void; loggingOut: boolean }) {
  const [screen, setScreen] = useState<Screen>("home");
  const [version, setVersion] = useState(0);
  const ui = useUi();
  const towns = useTowns();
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
  const g: GameData = { conn, input, active, box, remaining, stopReason };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || isTyping(e.target)) return;
      if (e.key === "Escape" || e.key === "Backspace") {
        setScreen("home");
      } else if (e.key >= "1" && e.key <= "6") {
        setScreen(MENU[Number(e.key) - 1]!.key);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // 상자를 열어 결과가 나오면 파티·가방 화면이 다시 읽도록 한다.
  useEffect(() => {
    if (ui.reward) setVersion((v) => v + 1);
  }, [ui.reward]);

  const home = () => setScreen("home");
  switch (screen) {
    case "box":
      return <BoxScreen onBack={home} />;
    case "towns":
      return <TownMapScreen towns={towns} onBack={home} />;
    case "creatures":
      return <CreaturesScreen version={version} onBack={home} />;
    case "bag":
      return <BagScreen version={version} onBack={home} />;
    case "dex":
      return (
        <SubScreen title="도감" onBack={home}>
          <p className="hint">준비 중</p>
        </SubScreen>
      );
    case "settings":
      return <SettingsScreen g={g} loginId={loginId} onLogout={onLogout} loggingOut={loggingOut} onBack={home} />;
    default:
      return <Home g={g} onGo={setScreen} />;
  }
}
