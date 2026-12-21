import { spriteKey } from "@kant/shared";
import { spriteRoot } from "./shiny";
import { iconKnownMissing } from "./iconPreload";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export type ConnectionSnapshot = { state: "checking" | "connected"; secondsLeft: number | null };
export type ActiveTimeSnapshot = {
  activeMs: number;
  status: "active" | "locked" | "displayAsleep" | "connecting" | "loggedOut";
};
export type InputSnapshot = {
  count: number;
  serverBalance: number;
  pending: number;
  inFlight: number;
  listening: boolean;
  lastStatus: string;
};

/** 입력 횟수는 Rust 가 1초마다(값이 바뀔 때만) 보내 준다. 입력마다 갱신하지 않는다. */
export function useInputSnapshot(): InputSnapshot | null {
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
export function useActiveTime(): ActiveTimeSnapshot | null {
  const [t, setT] = useState<ActiveTimeSnapshot | null>(null);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    invoke<ActiveTimeSnapshot>("get_active_time").then(setT).catch(() => {});
    listen<ActiveTimeSnapshot>("active-time", (e) => setT(e.payload)).then((fn) => (unlisten = fn));
    return () => unlisten?.();
  }, []);
  return t;
}

export function formatDuration(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** 서버 연결 상태는 Rust 가 감시해서 바뀔 때만 보내 준다. */
export function useConnection(): ConnectionSnapshot | null {
  const [conn, setConn] = useState<ConnectionSnapshot | null>(null);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    invoke<ConnectionSnapshot>("get_connection_state").then(setConn).catch(() => {});
    listen<ConnectionSnapshot>("connection-state", (e) => setConn(e.payload)).then((fn) => (unlisten = fn));
    return () => unlisten?.();
  }, []);
  return conn;
}

export type BoxState = {
  hasBox: boolean;
  progressMs: number;
  intervalMs: number;
  running: boolean;
  receivedAtMs: number;
} | null;

/** 서버가 보내는 상자 타이머 상태(바뀔 때만 온다). */
export function useBoxState(): BoxState | undefined {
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
export function useRemainingMs(box: BoxState | undefined, ticking: boolean): number | null {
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

export type Town = { generation: number; nameKo: string };
export type TownsState = { towns: Town[]; selected: number };

export type TypeInfo = { id: number; nameKo: string };
export type Candidate = { speciesId: number; nameKo: string; types: TypeInfo[] };
export type Creature = {
  id: string;
  speciesId: number;
  nameKo: string;
  level: number;
  types: TypeInfo[];
  nature: { id: number; nameKo: string };
  ability: { id: number; nameKo: string; hidden: boolean };
  exp?: number;
  /** 현재 레벨이 시작되는 누적 경험치와, 다음 레벨이 시작되는 누적 경험치(최대 레벨이면 null) */
  levelBaseExp?: number;
  expToNext?: number | null;
  ivs?: StatValues;
  evs?: StatValues;
  /** 서버가 계산한 실제 능력치(아직 없을 수 있다). */
  stats?: StatValues;
  /** 지금 체력과 상태이상(전투 뒤에도 남는다) */
  hp?: number;
  status?: string | null;
  acquiredVia?: "starter" | "box" | "wild" | "egg";
  /** 교환으로 받았으면 true, 그때 원래 주인(어버이) 트레이너 이름 */
  traded?: boolean;
  originalTrainerName?: string | null;
  /** 이로치(1/100, 서버가 추첨) */
  shiny?: boolean;
  /** 모양(안농 글자 a~z·exclamation·question). 없으면 기본 모양 */
  form?: string;
};
export type StatValues = { hp: number; atk: number; def: number; spa: number; spd: number; spe: number };
export type StarterState =
  | { status: "choosing"; candidates: Candidate[]; rerollsLeft: number }
  | { status: "done" };
/** 2세대 열기 선물 상태(서버 GET /gift/starter) */
export type GiftState =
  | { status: "none" }
  | { status: "claimed" }
  | { status: "available"; candidates: Candidate[] };
export type CreaturesState = {
  representativeId: string | null;
  creatures: Creature[];
  /** 파티 순서대로 개체 id (party[0] = 대표). */
  party?: string[];
  boxes?: { box: number; slots: (string | null)[] }[];
};

/** 상자에서 함께 나온 기술머신 CD(25% 추가 보상) */
export type BoxCd = { moveId: number; nameKo: string; typeId: number };
export type BoxReward = ({ kind: "creature"; creature: Creature } | { kind: "egg" } | { kind: "hatched"; creature: Creature }) & { cd?: BoxCd };
export type EggHatchResponse = { creature: Creature; inputBalance: number; eggs: number };
export type BoxOpenResponse = { reward: BoxReward; inputBalance: number; eggs: number };

export function ItemImage({ url, name, size = 96 }: { url: string; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  // 다른 물건으로 바뀌면 실패 표시를 지운다(없는 그림 다음 물건의 그림까지 안 보이던 문제).
  useEffect(() => setFailed(false), [name, url]);
  // 그림을 못 불러오면(아직 없는 그림 등) 그림 없이 둔다.
  if (!url || failed) return <div style={{ width: size, height: size }} />;
  return (
    <img
      src={`${url}/sprites/items/${name}.png`}
      onError={() => setFailed(true)}
      width={size}
      height={size}
      alt=""
      style={{ imageRendering: "pixelated", display: "block", margin: "0 auto" }}
    />
  );
}

export function useServerUrl(): string {
  const [url, setUrl] = useState("");
  useEffect(() => {
    invoke<string>("get_server_url").then(setUrl).catch(() => {});
  }, []);
  return url;
}

/** 투명 여백을 잘라 크게 보이는 그림: box 크기 칸 가운데에 size 로 확대한 그림을 놓는다. */
export function CropSprite({ url, speciesId, size, box, shiny, form }: { url: string; speciesId: number; size: number; box: number; shiny?: boolean; form?: string }) {
  if (!url) return <div style={{ width: box, height: box }} />;
  return (
    <div className={shiny ? "shiny-spark" : undefined} style={{ width: box, height: box, overflow: "hidden", position: "relative" }}>
      <img
        src={`${url}${spriteRoot(shiny)}/${spriteKey(speciesId, form)}.png`}
        width={size}
        height={size}
        alt=""
        style={{ imageRendering: "pixelated", position: "absolute", left: (box - size) / 2, top: (box - size) / 2 + 4 }}
      />
    </div>
  );
}

/** 파티 패널용 작은 메뉴 아이콘(40×30). 정수 배율, 잘라 내지 않고 가운데. 없으면 정면 그림으로 대신한다. */
/** 메뉴 아이콘은 이로치 판이 없다(PokeAPI 7세대 아이콘): 그림은 그대로 두고 이로치면 작은 반짝임만 더한다(2026-12-01 결정). */
export function PartyIcon({ url, speciesId, box, form, shiny }: { url: string; speciesId: number; box: number; form?: string; shiny?: boolean }) {
  // 아이콘이 없다는 사실은 그림 주소별로 든다(칸을 재사용해 종이 바뀌어도 이전 실패가 남지 않게). 미리 받다가 알게 된 것도 쓴다.
  const src = `${url}/sprites/icons/${spriteKey(speciesId, form)}.png`;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (!url) return <div style={{ width: box, height: box }} />;
  if (failedSrc === src || iconKnownMissing(src)) return <CropSprite url={url} speciesId={speciesId} size={96} box={box} form={form} shiny={shiny} />;
  return (
    <div className={shiny ? "shiny-spark mini" : undefined} data-shiny={shiny ? "1" : undefined} style={{ width: box, height: box, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <img
        className="p-icon"
        src={src}
        width={40}
        height={30}
        alt=""
        style={{ imageRendering: "pixelated" }}
        onError={() => setFailedSrc(src)}
      />
    </div>
  );
}

export function Sprite({ url, speciesId, size, shiny, form }: { url: string; speciesId: number; size: number; shiny?: boolean; form?: string }) {
  if (!url) return <div style={{ width: size, height: size }} />;
  const img = (
    <img
      src={`${url}${spriteRoot(shiny)}/${spriteKey(speciesId, form)}.png`}
      width={size}
      height={size}
      alt=""
      style={{ imageRendering: "pixelated", display: "block", margin: "0 auto" }}
    />
  );
  return shiny ? <div className="shiny-spark" style={{ width: size, height: size, margin: "0 auto" }}>{img}</div> : img;
}


export type AuthSnapshot = {
  status: "checking" | "loggedOut" | "loggedIn";
  loginId?: string;
  role?: string;
  message?: string;
};

export function useAuth() {
  const [auth, setAuth] = useState<AuthSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let disposed = false;
    let pending = false;
    let revision = 0;
    let current: AuthSnapshot | null = null;
    let expired = false;
    setError(null);
    const timeout = setTimeout(() => {
      expired = true;
      setError(current?.status === "checking"
        ? "서버에서 로그인 정보를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요."
        : "앱을 초기화하지 못했습니다. 다시 시도해 주세요.");
    }, 15000);
    const apply = (next: AuthSnapshot) => {
      if (disposed) return;
      current = next;
      setAuth(next);
      if (!expired || next.status !== "checking") setError(null);
      if (next.status !== "checking") clearTimeout(timeout);
    };
    const poll = async () => {
      if (disposed || pending) return;
      pending = true;
      const before = revision;
      try {
        const next = await invoke<AuthSnapshot>("get_auth_state");
        // 조회 중 도착한 최신 로그인/로그아웃 이벤트를 이전 응답으로 덮지 않는다.
        if (before === revision) apply(next);
      } catch {
        // Windows에서 웹뷰가 Rust 상태 등록보다 먼저 뜨면 다음 주기에 재시도한다.
      } finally {
        pending = false;
      }
    };
    listen<AuthSnapshot>("auth-state", (e) => { revision++; apply(e.payload); })
      .then((fn) => {
        if (disposed) fn();
        else { unlisten = fn; void poll(); }
      })
      .catch(() => {}); // 이벤트 구독이 실패해도 주기 조회로 상태를 갱신한다.
    void poll();
    const interval = setInterval(() => {
      if (!expired && (!current || current.status === "checking" || !unlisten)) void poll();
    }, 500);
    return () => {
      disposed = true;
      clearTimeout(timeout);
      clearInterval(interval);
      unlisten?.();
    };
  }, [attempt]);
  return { auth, error, retry: () => setAttempt((n) => n + 1) };
}
