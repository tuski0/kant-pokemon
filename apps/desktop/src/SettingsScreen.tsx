import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { InputSnapshot, ConnectionSnapshot } from "./hooks";
import { BadgeRow } from "./BadgeRow";
import { ChangelogScreen } from "./ChangelogScreen";
import { GameMenu, type MenuRow } from "./GameMenu";
import { controlName, getControls, setControls, useControls, bLabel } from "./keymap";
import { quitApp } from "./quitApp";
import { getSound, onSoundChange, setSound } from "./sound";
import { useFloatScale } from "./useFloatScale";
import { useBubbleScale } from "./useBubbleScale";
import { useBubbleMute } from "./bubbleMute";
import { useUpdater } from "./useUpdater";

type Props = {
  conn: ConnectionSnapshot | null;
  input: InputSnapshot | null;
  loginId: string;
  onLogout: () => void;
  loggingOut: boolean;
  onBack: () => void;
};

/** 설정: 4·5세대 옵션 화면처럼 ▲▼ 로 줄을 고르고 ◀▶ 로 값을 바꾼다. z(또는 클릭)로 실행·다음 값, x 로 돌아간다. */
export function SettingsScreen({ conn, input, loginId, onLogout, loggingOut, onBack }: Props) {
  const [snd, setSnd] = useState(getSound());
  useEffect(() => onSoundChange(() => setSnd({ ...getSound() })), []);
  const scheme = useControls();
  const float = useFloatScale();
  const bubble = useBubbleScale();
  const mute = useBubbleMute();
  const upd = useUpdater();
  // 채팅 알림(귓속말 배너 + 읽지 않은 수 표시). 이 기기에만 저장되며 Rust 가 판정한다.
  const [notify, setNotify] = useState(true);
  useEffect(() => {
    invoke<boolean>("get_chat_notify").then(setNotify).catch(() => {});
  }, []);
  const toggleNotify = () => {
    const next = !notify;
    setNotify(next);
    invoke("set_chat_notify", { enabled: next }).catch(() => {});
  };
  // 작은 채팅 창 위치·크기 초기화(저장한 자리를 지워 다시 내 대표 옆에서 열리게 한다).
  const [chatReset, setChatReset] = useState(false);
  const resetChatWindow = () => {
    invoke("reset_chat_window").catch(() => {});
    setChatReset(true);
  };
  // 업데이트 내역은 설정 안의 하위 화면이다. B 로 돌아오면 커서가 그 줄에 남는다.
  const [showLog, setShowLogRaw] = useState(false);
  const logSeen = useRef(false);
  const setShowLog = (v: boolean) => {
    if (v) logSeen.current = true;
    setShowLogRaw(v);
  };
  const [syncing, setSyncing] = useState(false);
  const syncNow = () => {
    setSyncing(true);
    invoke("sync_input_now")
      .catch(() => {}) // 결과·실패 사유는 lastStatus 로 표시된다
      .finally(() => setSyncing(false));
  };
  const pct = Math.round(snd.volume * 100);
  const rows: MenuRow[] = [
    {
      kind: "choice",
      id: "sound",
      label: "소리",
      value: snd.muted ? "꺼짐" : "켜짐",
      step: () => setSound({ muted: !snd.muted }),
    },
    {
      kind: "choice",
      id: "volume",
      label: "소리 크기",
      value: `${pct}%`,
      step: (dir, wrap) => {
        const next = pct + dir * 10;
        setSound({ volume: (wrap && next > 100 ? 0 : next) / 100 });
      },
    },
    {
      kind: "choice",
      id: "controls",
      label: "조작 방식",
      value: controlName(scheme),
      step: () => setControls(getControls() === "wasd" ? "arrows" : "wasd"),
    },
    { kind: "choice", id: "notify", label: "채팅 알림", value: notify ? "켜기" : "끄기", step: toggleNotify },
    { kind: "choice", id: "float", label: "플로팅 크기", value: `${float.percent}%`, step: float.step },
    { kind: "choice", id: "bubble", label: "말풍선 크기", value: `${bubble.percent}%`, step: bubble.step },
    { kind: "action", id: "bubblemute", label: mute.label, note: mute.note, run: mute.toggle },
    { kind: "action", id: "chatreset", label: "채팅 창 위치 초기화", note: chatReset ? "처음 상태로 되돌렸습니다" : undefined, run: resetChatWindow },
    { kind: "action", id: "update", label: upd.label, note: upd.note, run: upd.run, disabled: upd.disabled },
    { kind: "action", id: "changelog", label: "업데이트 내역", run: () => setShowLog(true) },
    { kind: "action", id: "sync", label: syncing ? "동기화 중..." : "입력 동기화", note: input?.lastStatus, run: syncNow, disabled: syncing || !input },
    { kind: "action", id: "logout", label: "로그아웃", note: loginId, run: onLogout, disabled: loggingOut },
    { kind: "action", id: "quit", label: "게임 종료", run: quitApp },
  ];
  const server = !conn ? "확인 중..." : conn.state === "connected" ? "연결됨" : `연결 확인 중 (${conn.secondsLeft ?? 0}초 안에 복구되지 않으면 종료)`;
  if (showLog) return <ChangelogScreen onBack={() => setShowLog(false)} />;
  return (
    <GameMenu title="설정" headNote={`${bLabel()} 돌아가기`} onHeadClick={onBack} rows={rows} onBack={onBack} initial={logSeen.current ? rows.findIndex((r) => r.id === "changelog") : 0}>
      <p className="gw-info">
        <BadgeRow /> · 서버 {server}
        {input && (
          <>
            <br />
            입력 서버 {input.serverBalance.toLocaleString()} + 전송 중 {input.inFlight.toLocaleString()} + 대기 {input.pending.toLocaleString()}
          </>
        )}
      </p>
    </GameMenu>
  );
}
