import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { type AuthSnapshot, type StarterState, useAuth } from "./hooks";
import { quitApp } from "./quitApp";
import { GameMenu, MenuHint, NoticeWindow, type MenuRow } from "./GameMenu";
import { Game } from "./Game";
import { useUi } from "./ui";
import { type TrainerResponse } from "@kant/shared";
import { GreetStep, LookStep, NameStep } from "./Onboarding";
import { StarterStep } from "./StarterStep";
import { type OnboardStep, initialStep, nextStep } from "./onboardFlow";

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
const TABS: Tab[] = ["login", "signup", "reset"];
const TAB_LABEL: Record<Tab, string> = { login: "로그인", signup: "가입", reset: "비밀번호 재설정" };
const TAB_DEFAULT_TEXT: Record<Tab, string> = {
  login: "아이디와 비밀번호를 입력해 주세요.",
  signup: `초대 코드를 입력해 가입해 주세요.\n${ID_RULE}\n${PW_RULE}`,
  reset: `재설정 코드와 새 비밀번호를 입력해 주세요.\n${ID_RULE}\n${PW_RULE}`,
};

/** 위 화면: 로그인 전 타이틀과 안내 대화창. 메시지(오류·안내)는 이 대화창에 나온다. */
function TitleScene({ text, tone }: { text: string; tone?: "err" }) {
  const { setScene } = useUi();
  useEffect(() => {
    setScene({ art: null, artKey: "title", anim: "fade", text, title: true, tone });
  }, [text, tone, setScene]);
  useEffect(() => () => setScene(null), [setScene]);
  return null;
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

  const submit = async () => {
    if (busy) return;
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

  const rows: MenuRow[] = [
    {
      kind: "choice",
      id: "mode",
      label: "모드",
      value: TAB_LABEL[tab],
      step: (dir, wrap) => {
        const i = TABS.indexOf(tab) + dir;
        const n = TABS.length;
        switchTab(TABS[wrap ? (i + n) % n : Math.min(n - 1, Math.max(0, i))]!);
      },
    },
  ];
  if (tab !== "login") rows.push({ kind: "field", id: "code", label: tab === "reset" ? "재설정 코드" : "초대 코드", value: code, onChange: setCode });
  rows.push({ kind: "field", id: "loginId", label: "아이디", value: loginId, onChange: setLoginId });
  rows.push({ kind: "field", id: "pw", label: tab === "reset" ? "새 비밀번호" : "비밀번호", value: password, onChange: setPassword, secret: true });
  if (tab !== "login") rows.push({ kind: "field", id: "pw2", label: "비밀번호 확인", value: password2, onChange: setPassword2, secret: true });
  rows.push({
    kind: "action",
    id: "submit",
    label: busy ? "처리 중..." : tab === "signup" ? "가입" : tab === "reset" ? "비밀번호 바꾸기" : "로그인",
    run: () => void submit(),
    disabled: busy,
  });
  rows.push({ kind: "action", id: "quit", label: "게임 종료", run: quitApp });

  return (
    <>
      <TitleScene text={error ?? notice ?? TAB_DEFAULT_TEXT[tab]} tone={error ? "err" : undefined} />
      <GameMenu title="KANT Poké" rows={rows} enterSelects initial={1} onSubmit={() => void submit()}>
      </GameMenu>
      <MenuHint>▲▼ 줄 이동 · Enter 다음 칸/선택 · 모드 줄에서 ◀▶ 로 바꾸기</MenuHint>
    </>
  );
}


const STARTER_ERROR_TEXT: Record<string, string> = {
  no_rerolls_left: "더 이상 다시 뽑을 수 없습니다",
  already_chosen: "이미 스타팅을 골랐습니다",
  gamedata_missing: "서버에 게임 데이터가 없습니다. 운영자에게 알려 주세요",
  trainer_required: "먼저 주인공을 골라야 합니다",
  name_required: "이름을 먼저 정해야 합니다",
  not_in_offer: "후보에 없는 포켓몬입니다. 화면을 새로 고칩니다",
  network: "서버에 연결할 수 없습니다",
};

function starterErrorText(e: unknown): string {
  return STARTER_ERROR_TEXT[String(e)] ?? "서버에 연결할 수 없습니다";
}

/** 로그인 후: 스타팅을 아직 안 골랐으면 선택 화면, 골랐으면 게임 화면(홈·상자 등). */
function LoggedInContent({ loginId, onLogout, loggingOut }: { loginId: string; onLogout: () => void; loggingOut: boolean }) {
  const [starter, setStarter] = useState<StarterState | null>(null);
  const [trainerInfo, setTrainerInfo] = useState<TrainerResponse | null>(null);
  const [name, setName] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<OnboardStep | null>(null);
  const { setTrainer } = useUi();
  const refresh = () => {
    invoke<TrainerResponse>("get_trainer")
      .then((t) => { setTrainerInfo(t); setTrainer(t.trainer); })
      .catch((e) => setError(starterErrorText(e)));
    invoke<{ name: string | null }>("get_trainer_name")
      .then((n) => setName(n.name))
      .catch((e) => setError(starterErrorText(e)));
    invoke<StarterState>("get_starter")
      .then((s) => { setStarter(s); setError(null); })
      .catch((e) => setError(starterErrorText(e)));
  };
  useEffect(refresh, []);
  useEffect(() => () => setTrainer(null), [setTrainer]);

  if (error) return <NoticeWindow title="KANT Poké" text={error} action={{ label: "다시 시도", run: refresh }} />;
  if (!starter || !trainerInfo || name === undefined) return <NoticeWindow title="KANT Poké" text="불러오는 중..." />;
  const ctx = { hasTrainer: trainerInfo.trainer !== null, hasName: name !== null, hasStarter: starter.status !== "choosing" };
  const cur = step ?? initialStep(ctx);
  if (cur === "greet") return <GreetStep onDone={() => setStep(nextStep("greet", ctx))} />;
  if (cur === "look")
    return <LookStep onDone={(id) => { setTrainerInfo({ ...trainerInfo, trainer: id as never }); setStep(nextStep("look", { ...ctx, hasTrainer: true })); }} />;
  if (cur === "name")
    return <NameStep onDone={(n) => { setName(n); setStep(nextStep("name", { ...ctx, hasName: true })); }} />;
  if (starter.status === "choosing") return <StarterStep state={starter} onChange={refresh} />;
  return <Game loginId={loginId} onLogout={onLogout} loggingOut={loggingOut} />;
}

export function App() {
  const { auth, error: authError, retry: retryAuth } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const logout = () => {
    setLoggingOut(true);
    invoke("logout")
      .catch(() => {})
      .finally(() => setLoggingOut(false));
  };

  return (
    <main style={{ padding: 8 }}>
      {authError ? (
        <>
          <TitleScene text={authError} tone="err" />
          <NoticeWindow title="KANT Poké" text={authError} action={{ label: "다시 시도", run: retryAuth }} />
        </>
      ) : (!auth || auth.status === "checking") && (
        <>
          <TitleScene text="로그인 정보를 확인하는 중..." />
          <NoticeWindow title="KANT Poké" text="로그인 확인 중..." />
        </>
      )}
      {auth?.status === "loggedOut" && <LoggedOutView initialMessage={auth.message} />}
      {auth?.status === "loggedIn" && (
        <LoggedInContent key={auth.loginId} loginId={auth.loginId ?? ""} onLogout={logout} loggingOut={loggingOut} />
      )}
    </main>
  );
}
