// 플레이어 교환 화면. 위 화면에는 상대가 내놓은 포켓몬과 문장(TradeTop), 아래 화면에는 내 파티에서 고르기·확인 창(TradeBottom).
// 창이 떠 있는 동안 걷기·메뉴 키는 이 창이 먼저 받아서 막는다. Enter 는 전체 채팅용이라 지나가게 둔다(글자 입력칸에 포커스가 있을 때도 건드리지 않는다).
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./trade.css";
import { CropSprite, useServerUrl, type CreaturesState } from "./hooks";
import { aLabel, arrowOf, bLabel, dirLabel, isA, isB, isEnter, useControls } from "./keymap";
import { PartyPanel } from "./PartyPanel";
import { PARTY_SLOTS } from "./party";
import { sfx } from "./sound";
import { isTyping } from "./typing";
import { withSubjectParticle, withWaParticle } from "./josa";
import { acceptTradeInvite, cancelTrade, cancelTradeInvite, closeTradeResult, confirmTrade, declineTradeInvite, dismissTradeInfo, expireTrade, offerTrade, useTrade } from "./tradeState";
import { TRADE_PAGE, confirmQuestion, endText, moveBoxSel } from "./tradeLogic";
import type { TradeMonInfo } from "@kant/shared";

export const INFO_AUTO_CLOSE_MS = 7000;

function MonCard({ info, url, label }: { info: TradeMonInfo; url: string; label: string }) {
  return (
    <div className="trade-card">
      <div className="trade-card-label">{label}</div>
      <div className="trade-card-art">
        <CropSprite url={url} speciesId={info.speciesId} size={140} box={104} />
      </div>
      <div className="trade-card-info">
        <strong>{info.nameKo}</strong> <span>Lv.{info.level}</span>
        <div>{info.types.map((t) => t.nameKo).join(" / ") || "-"}</div>
        <div>성격 {info.nature}</div>
        <div>특성 {info.ability}</div>
      </div>
    </div>
  );
}

/** 위 화면: 교환 중이면 상대 포켓몬 + 문장, 아니면 신청·수락 상황 문장(원작 대화창 모양). */
export function TradeTop() {
  const { ui, trade, end, partnerName } = useTrade();
  const url = useServerUrl();
  if (trade || end) {
    let text = "";
    if (end) text = endText(end, partnerName);
    else if (trade) {
      if (trade.phase === "confirm") text = confirmQuestion(trade);
      else if (trade.foeChosen) text = `${withSubjectParticle(trade.partner.name)} 포켓몬을 골랐다. 내놓을 포켓몬을 고르자.`;
      else text = `${withSubjectParticle(trade.partner.name)} 포켓몬을 고르는 중…`;
    }
    return (
      <div className="trade-top" role="status">
        <div className="trade-cards">
          {trade && !end && (
            <>
              {trade.phase === "confirm" && trade.foeMon ? <MonCard info={trade.foeMon} url={url} label={`${trade.partner.name}의 포켓몬`} /> : <div className="trade-wait">{trade.foeChosen ? "고른 포켓몬은 비밀…" : "고르는 중…"}</div>}
              {trade.myMon && <MonCard info={trade.myMon} url={url} label="내가 내놓는 포켓몬" />}
            </>
          )}
          {end?.result === "done" && end.got && <MonCard info={end.got} url={url} label="받은 포켓몬" />}
        </div>
        <div className="duel-top trade-dialog-wrap">
          <div className="duel-dialog">{text}</div>
        </div>
      </div>
    );
  }
  let text: string | null = null;
  if (ui.kind === "out") text = `${withWaParticle(ui.name)} 교환을 신청했다…`;
  else if (ui.kind === "in") text = `${withSubjectParticle(ui.name)} 교환을 신청했다! 받을까요?`;
  else if (ui.kind === "info") text = ui.text;
  if (!text) return null;
  return (
    <div className="duel-top" role="status">
      <button className="duel-dialog" disabled={ui.kind !== "info"} onClick={dismissTradeInfo}>
        {text}
      </button>
    </div>
  );
}

/** 아래 화면: 신청·수락 창 / 파티에서 고르기 / 확인 창 / 결과. 창이 없을 때는 아무것도 그리지 않고 키도 가로채지 않는다. */
export function TradeBottom() {
  useControls();
  const { ui, trade, end } = useTrade();
  const url = useServerUrl();
  const [cursor, setCursor] = useState(0);
  const [sel, setSel] = useState(0);
  const [repick, setRepick] = useState(false);
  // 내놓을 수 있는 포켓몬 = 박스에 있는 포켓몬 전부(박스 번호·칸 순서). 교환은 박스 포켓몬끼리 한다.
  const [party, setParty] = useState<{ id: string; speciesId: number; nameKo: string; level: number; hp?: number; maxHp?: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tradeId = trade?.tradeId ?? null;

  // 교환이 시작되면 내 파티를 읽는다(내놓을 포켓몬 목록)
  useEffect(() => {
    if (!tradeId) return;
    setSel(0);
    setRepick(false);
    setError(null);
    invoke<CreaturesState>("get_creatures")
      .then((d) => {
        const byId = new Map(d.creatures.map((c) => [c.id, c]));
        const ids = (d.boxes ?? []).flatMap((b) => b.slots.filter((x): x is string => !!x));
        setParty(ids.flatMap((id) => {
          const c = byId.get(id);
          return c ? [{ id, speciesId: c.speciesId, nameKo: c.nameKo, level: c.level, hp: c.hp, maxHp: c.stats?.hp }] : [];
        }));
      })
      .catch(() => setError("박스를 불러오지 못했다."));
  }, [tradeId]);

  // 신청 창이 새로 열리면 커서를 맨 위로
  const inviteId = ui.kind === "in" || ui.kind === "out" ? ui.inviteId : "";
  useEffect(() => setCursor(0), [ui.kind, inviteId, trade?.phase]);

  // 30초 신청 시간 / 안내 자동 닫힘
  useEffect(() => {
    if (ui.kind === "out" || ui.kind === "in") {
      const t = setTimeout(() => expireTrade(), Math.max(0, ui.expiresAt - Date.now()) + 20);
      return () => clearTimeout(t);
    }
    if (ui.kind === "info") {
      const t = setTimeout(() => dismissTradeInfo(), INFO_AUTO_CLOSE_MS);
      return () => clearTimeout(t);
    }
  }, [ui]);

  // 교환이 끝났을 때 효과음
  useEffect(() => {
    if (end?.result === "done") sfx("caught");
    else if (end) sfx("deny");
  }, [end]);

  const picking = !!trade && !end && (trade.phase === "choose" || repick);
  const confirming = !!trade && !end && !picking;
  const active = ui.kind !== "none" || !!trade || !!end;

  const run = async (f: () => Promise<string | null>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const e = await f();
    setBusy(false);
    if (e) {
      sfx("deny");
      setError(e);
    }
  };
  const pick = (i: number) => {
    const c = party[i];
    if (!c || !trade) return;
    if (c.id === trade.myOfferId) {
      setRepick(false);
      return;
    }
    void run(async () => {
      const e = await offerTrade(c.id);
      if (!e) setRepick(false);
      return e;
    });
  };
  const confirmChoose = (i: number) => {
    if (i === 0) void run(confirmTrade);
    else void run(cancelTrade);
  };

  const onKeyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  onKeyRef.current = (e) => {
    if (!active || isTyping(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (isEnter(e)) return; // Enter 는 전체 채팅용: 막지 않고 지나가게 한다
    // 이 창이 떠 있는 동안 다른 화면의 키 처리(걷기·메뉴)가 같이 반응하지 않게 먼저 받는다
    e.stopImmediatePropagation();
    e.preventDefault();
    if (e.repeat) return;
    if (end) {
      if (isA(e)) closeTradeResult();
      return;
    }
    const ak = arrowOf(e);
    if (trade) {
      if (picking) {
        if (ak) {
          sfx("select");
          setSel((s) => moveBoxSel(s, ak, party.length));
        } else if (isA(e)) pick(sel);
        else if (isB(e)) {
          if (repick) setRepick(false);
          else void run(cancelTrade);
        }
      } else if (confirming) {
        if (ak) setCursor(ak === "ArrowLeft" || ak === "ArrowUp" ? 0 : 1);
        else if (isA(e)) confirmChoose(cursor);
        else if (isB(e)) setRepick(true); // 다시 고르기
      }
      return;
    }
    if (ui.kind === "in") {
      if (ak === "ArrowUp" || ak === "ArrowLeft" || ak === "ArrowDown" || ak === "ArrowRight") setCursor((c) => (c === 0 ? 1 : 0));
      else if (isA(e)) (cursor === 0 ? acceptTradeInvite : declineTradeInvite)();
      else if (isB(e)) declineTradeInvite();
    } else if (ui.kind === "out") {
      if (isB(e)) cancelTradeInvite();
    } else if (ui.kind === "info") {
      if (isA(e) || isB(e)) dismissTradeInfo();
    }
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => onKeyRef.current(e);
    window.addEventListener("keydown", f, true);
    return () => window.removeEventListener("keydown", f, true);
  }, []);

  if (!active) return null;

  if (end) {
    return (
      <div className="trade-bottom">
        <div className="trade-body">
          <button className="bs-btn on" onClick={closeTradeResult}>
            ▶ 필드로 돌아가기
          </button>
          <p className="hint">{aLabel()} · 클릭으로 닫기</p>
        </div>
      </div>
    );
  }

  if (trade) {
    const page = Math.floor(sel / TRADE_PAGE);
    const pages = Math.max(1, Math.ceil(party.length / TRADE_PAGE));
    return (
      <div className="trade-bottom">
        <div className="trade-body">
          {picking && (
            <>
              <p className="hint">{repick ? "다시 고를 포켓몬을 선택하세요" : "내놓을 박스 포켓몬을 고르세요"}</p>
              {party.length === 0 ? (
                <p className="hint">박스에 포켓몬이 없다. 교환은 박스에 있는 포켓몬끼리 한다.</p>
              ) : (
                <div className="party-grid bs-party">
                  {Array.from({ length: TRADE_PAGE }, (_, i) => {
                    const idx = page * TRADE_PAGE + i;
                    const c = party[idx];
                    const offered = !!c && c.id === trade.myOfferId;
                    return (
                      <PartyPanel
                        key={i}
                        c={c ? { speciesId: c.speciesId, nameKo: offered ? `${c.nameKo} ⇄` : c.nameKo, level: c.level, hp: c.hp, maxHp: c.maxHp } : null}
                        lead={false}
                        url={url}
                        state={idx === sel ? "sel" : ""}
                        disabled={false}
                        onClick={() => {
                          if (!c) return;
                          setSel(idx);
                          pick(idx);
                        }}
                      />
                    );
                  })}
                </div>
              )}
              <div className="bs-grid trade-pager">
                <button className="bs-btn" disabled={page === 0} onClick={() => setSel(Math.max(0, (page - 1) * TRADE_PAGE))}>
                  ◀ 이전
                </button>
                <span className="hint">
                  {page + 1} / {pages} 쪽 · 박스 {party.length}마리
                </span>
                <button className="bs-btn" disabled={page + 1 >= pages} onClick={() => setSel((page + 1) * TRADE_PAGE)}>
                  다음 ▶
                </button>
              </div>
            </>
          )}
          {confirming && (
            <div className="bs-confirm" role="alertdialog" aria-label="교환할까요?">
              <p className="bs-confirm-q">교환할까요?</p>
              {trade.myConfirmed ? (
                <p className="hint">{withSubjectParticle(trade.partner.name)} 정하기를 기다리는 중…</p>
              ) : trade.foeConfirmed ? (
                <p className="hint">{withSubjectParticle(trade.partner.name)} 교환하기로 했다.</p>
              ) : null}
              <div className="bs-grid">
                {["예", "아니요"].map((t, i) => (
                  <button key={t} className={i === cursor ? "bs-btn on" : "bs-btn"} disabled={busy || (i === 0 && trade.myConfirmed)} onClick={() => (setCursor(i), confirmChoose(i))}>
                    {i === cursor ? "▶ " : ""}
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="bs-grid">
            <button className="bs-btn trade-cancel" disabled={busy} onClick={() => void run(cancelTrade)}>
              교환 취소
            </button>
          </div>
          <p className="hint bs-hint">
            {picking
              ? `${dirLabel()}로 고르고 ${aLabel()} 선택 · ${bLabel()} ${repick ? "뒤로" : "교환 취소"}`
              : `${dirLabel()}로 고르고 ${aLabel()} 선택 · ${bLabel()} 다시 고르기`}
          </p>
          {error && <p className="bs-err">{error}</p>}
        </div>
      </div>
    );
  }

  if (ui.kind === "in") {
    return (
      <div className="duel-bottom">
        <div className="duel-menu" role="menu">
          {["예", "아니요"].map((l, i) => (
            <button key={l} role="menuitem" className={i === cursor ? "duel-row duel-row-on" : "duel-row"} onMouseEnter={() => setCursor(i)} onClick={() => (i === 0 ? acceptTradeInvite() : declineTradeInvite())}>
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
          <button className="duel-row duel-row-on" onClick={cancelTradeInvite}>
            취소
          </button>
        </div>
      </div>
    );
  }
  return null;
}
