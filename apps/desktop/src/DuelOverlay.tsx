// 플레이어 대전 신청·수락 창. 위 화면에는 문장(DuelTop), 아래 화면에는 고르는 창(DuelBottom).
// 창이 떠 있는 동안 걷기·메뉴 키는 이 창이 먼저 받아서 막는다(글자 입력칸에 포커스가 있을 때는 건드리지 않는다).
import { useEffect, useState } from "react";
import { dirOf, isA, isB, isEnter } from "./keymap";
import { isTyping } from "./typing";
import { withSubjectParticle, withWaParticle } from "./josa";
import { acceptDuelInvite, cancelDuelInvite, closeDuelUi, declineDuelInvite, dismissDuelInfo, expireDuelUi, sendDuelInvite, useDuel } from "./duelState";
import { sendTradeInvite } from "./tradeState";
import { DuelBattleBottom, DuelBattleTop } from "./DuelBattleScreen";

export const SELECT_ROWS = ["대전 신청", "교환 신청", "취소"] as const;
export const INFO_AUTO_CLOSE_MS = 7000;

/** 위 화면: 대전 중이면 전투 장면, 아니면 신청·수락 상황 문장(원작 대화창 모양). */
export function DuelTop() {
  const { duel } = useDuel();
  return duel ? <DuelBattleTop /> : <DuelInviteTop />;
}

function DuelInviteTop() {
  const { ui } = useDuel();
  let text: string | null = null;
  if (ui.kind === "select") text = `${withWaParticle(ui.name)} 무엇을 할까?`;
  else if (ui.kind === "out") text = `${ui.name}에게 대전을 신청했다…`;
  else if (ui.kind === "in") text = `${withSubjectParticle(ui.name)} 대전을 신청했다! 받을까요?`;
  else if (ui.kind === "info") text = ui.text;
  if (!text) return null;
  return (
    <div className="duel-top" role="status">
      <button className="duel-dialog" disabled={ui.kind !== "info"} onClick={dismissDuelInfo}>
        {text}
      </button>
    </div>
  );
}

/** 아래 화면: 대전 중이면 전투 메뉴, 아니면 신청·수락 창 + 키 처리. 창이 없을 때는 아무것도 그리지 않고 키도 가로채지 않는다. */
export function DuelBottom() {
  const { duel } = useDuel();
  return duel ? <DuelBattleBottom /> : <DuelInviteBottom />;
}

function DuelInviteBottom() {
  const { ui } = useDuel();
  const [cursor, setCursor] = useState(0);
  const kind = ui.kind;
  const id = ui.kind === "select" ? ui.targetId : ui.kind === "in" || ui.kind === "out" ? ui.inviteId : "";

  // 창이 새로 열리면 커서를 맨 위로
  useEffect(() => setCursor(0), [kind, id]);

  // 30초 신청 시간 / 안내 자동 닫힘
  useEffect(() => {
    if (ui.kind === "out" || ui.kind === "in") {
      const t = setTimeout(() => expireDuelUi(), Math.max(0, ui.expiresAt - Date.now()) + 20);
      return () => clearTimeout(t);
    }
    if (ui.kind === "info") {
      const t = setTimeout(() => dismissDuelInfo(), INFO_AUTO_CLOSE_MS);
      return () => clearTimeout(t);
    }
  }, [ui]);

  const rows = ui.kind === "select" ? SELECT_ROWS.length : ui.kind === "in" ? 2 : 0;
  const choose = (i: number) => {
    if (ui.kind === "select") {
      if (i === 0) sendDuelInvite();
      else if (i === 1) {
        // 교환 신청: 선택 창을 닫고 교환 쪽 흐름(대기 창 등)으로 넘긴다
        const { targetId, name } = ui;
        closeDuelUi();
        sendTradeInvite(targetId, name);
      }
      else closeDuelUi();
    } else if (ui.kind === "in") {
      if (i === 0) acceptDuelInvite();
      else declineDuelInvite();
    }
  };

  useEffect(() => {
    if (kind === "none") return;
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      // 이 창이 떠 있는 동안 다른 화면의 키 처리(걷기·메뉴)가 같이 반응하지 않게 먼저 받는다
      e.stopImmediatePropagation();
      e.preventDefault();
      if (e.repeat) return;
      if (ui.kind === "select" || ui.kind === "in") {
        const d = dirOf(e);
        if (d === "up" || d === "left") setCursor((c) => (c + rows - 1) % rows);
        else if (d === "down" || d === "right") setCursor((c) => (c + 1) % rows);
        else if (isA(e) || isEnter(e)) choose(cursor);
        else if (isB(e)) {
          if (ui.kind === "select") closeDuelUi();
          else declineDuelInvite();
        }
      } else if (ui.kind === "out") {
        if (isB(e)) cancelDuelInvite();
      } else if (ui.kind === "info") {
        if (isA(e) || isB(e) || isEnter(e)) dismissDuelInfo();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  if (ui.kind === "select" || ui.kind === "in") {
    const labels = ui.kind === "select" ? [...SELECT_ROWS] : ["예", "아니요"];
    return (
      <div className="duel-bottom">
        <div className="duel-menu" role="menu">
          {ui.kind === "select" && <div className="duel-menu-title">{withWaParticle(ui.name)}</div>}
          {labels.map((l, i) => (
            <button key={l} role="menuitem" className={i === cursor ? "duel-row duel-row-on" : "duel-row"} onMouseEnter={() => setCursor(i)} onClick={() => choose(i)}>
              {l}
            </button>
          ))}
        </div>
      </div>
    );
  }
  if (ui.kind === "out") {
    return (
      <div className="duel-bottom">
        <div className="duel-menu">
          <div className="duel-menu-title">응답을 기다리는 중…</div>
          <button className="duel-row duel-row-on" onClick={cancelDuelInvite}>
            취소
          </button>
        </div>
      </div>
    );
  }
  return null;
}
