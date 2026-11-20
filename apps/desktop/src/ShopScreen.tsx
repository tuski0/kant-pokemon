import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { ShopResponse } from "@kant/shared";
import { useUi } from "./ui";
import { sfx } from "./sound";

const ERRORS: Record<string, string> = {
  invalid_qty: "살 수 없는 개수입니다(한 번에 99개까지, 가방에 99개까지)",
  request_id_required: "요청이 올바르지 않습니다",
  not_enough_input: "입력 횟수가 모자랍니다",
  already_owned: "이미 가지고 있습니다",
  invalid_item: "살 수 없는 물건입니다",
};
const isAccept = (e: KeyboardEvent) => e.key === "Enter" || e.key === "z" || e.key === "Z";

type Phase = "list" | "confirm" | "buying";

/** 임시 상점: 러닝슈즈·자전거를 입력 횟수로 산다. 진짜 상점(건물)이 생기면 그쪽에 연결한다. */
export function ShopScreen({ balance, onBack }: { balance: number | null; onBack: () => void }) {
  const { setOwned } = useUi();
  const [shop, setShop] = useState<ShopResponse | null>(null);
  const [sel, setSel] = useState(0);
  const [phase, setPhase] = useState<Phase>("list");
  const [yes, setYes] = useState(true);
  const [qty, setQty] = useState(1);
  // 쌓이는 물건은 요청마다 고유 번호를 보낸다. 같은 구매를 다시 보내도 서버가 한 번만 처리한다.
  const requestId = useRef("");
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);
  // 구매 결과를 화면 가운데에 크게 잠깐 보여 준다(성공/실패가 한눈에 보이게).
  const [flash, setFlash] = useState<{ ok: boolean; text: string; k: number } | null>(null);
  const show = (ok: boolean, text: string) => {
    setFlash({ ok, text, k: Date.now() });
    sfx(ok ? "buy" : "deny");
  };
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1400);
    return () => clearTimeout(t);
  }, [flash?.k]);

  const load = () =>
    invoke<ShopResponse>("get_shop")
      .then((s) => {
        setShop(s);
        setOwned(s.items.filter((i) => i.owned).map((i) => i.id));
      })
      .catch(() => setMsg({ text: "서버에 연결할 수 없습니다", err: true }));
  useEffect(() => {
    void load();
  }, []);

  // 키보드로 고른 줄이 아래에 가려져 있으면 보이게 스크롤한다.
  useEffect(() => {
    document.querySelector(".shop-item.on")?.scrollIntoView({ block: "nearest" });
  }, [sel, shop]);

  const item = shop?.items[sel];
  const buy = async () => {
    if (!item) return;
    setPhase("buying");
    try {
      await invoke("sync_input_now").catch(() => {}); // 방금 친 횟수까지 서버에 맞춘 뒤 산다
      const s = await invoke<ShopResponse>("buy_item", item.stack ? { item: item.id, qty, requestId: requestId.current } : { item: item.id });
      requestId.current = "";
      setShop(s);
      setOwned(s.items.filter((i) => i.owned).map((i) => i.id));
      const done = item.stack ? `${item.nameKo} ${qty}개를 샀습니다!` : `${item.nameKo}을(를) 샀습니다!`;
      setMsg({ text: item.stack ? done : `${done} ${item.hint}`, err: false });
      show(true, done);
      setQty(1);
    } catch (e) {
      const why = ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
      setMsg({ text: why, err: true });
      show(false, `사지 못했습니다. ${why}`);
      if (String(e) === "already_owned") void load();
    }
    setPhase("list");
  };
  const act = useRef({ buy });
  act.current = { buy };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !shop) return;
      if (phase === "list") {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          {
            setQty(1);
            setSel((s) => Math.min(shop.items.length - 1, Math.max(0, s + (e.key === "ArrowDown" ? 1 : -1))));
          }
        } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && shop.items[sel]?.stack) {
          e.preventDefault();
          const d = (e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? 10 : 1);
          setQty((q) => Math.min(99, Math.max(1, q + d)));
        } else if (isAccept(e) && !e.repeat) {
          e.preventDefault();
          const it = shop.items[sel]!;
          if (!it.stack && it.owned) setMsg({ text: ERRORS.already_owned!, err: true });
          else {
            setMsg(null);
            setYes(true);
            requestId.current = crypto.randomUUID();
            setPhase("confirm");
          }
        }
      } else if (phase === "confirm") {
        // 캡처 단계: 게임 전체의 Esc(홈으로)보다 먼저 받아 확인 창만 닫는다.
        if (e.key.startsWith("Arrow")) {
          e.preventDefault();
          setYes((y) => !y);
        } else if (isAccept(e) && !e.repeat) {
          e.preventDefault();
          if (yes) void act.current.buy();
          else setPhase("list");
        } else if (e.key === "Escape" || e.key === "x" || e.key === "X") {
          e.preventDefault();
          setPhase("list");
        }
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [shop, sel, phase, yes]);

  return (
    <div className="sub">
      <div className="sub-head">
        <h2>상점</h2>
        <button className="btn back" onClick={onBack} aria-label="돌아가기">✕ 돌아가기</button>
      </div>
      <div className="sub-body">
        <p className="hint">가진 입력 {balance === null ? "…" : balance.toLocaleString()}회 · 위아래로 고르고 Enter · 볼은 ◀ ▶ 로 개수(Shift 는 10개씩)</p>
        {shop?.items.map((it, i) => (
          <button
            key={it.id}
            className={`shop-item${i === sel ? " on" : ""}${it.owned ? " owned" : ""}`}
            onClick={() => {
              setSel(i);
              if (phase === "list" && (it.stack || !it.owned)) {
                setMsg(null);
                setYes(true);
                requestId.current = crypto.randomUUID();
                setPhase("confirm");
              }
            }}
          >
            <span>{i === sel ? "▶ " : "　"}{it.nameKo}</span>
            <span>
              {it.stack
                ? `${i === sel ? `◀ ${qty} ▶ ` : ""}${it.price.toLocaleString()}회 (보유 ${it.count})`
                : it.owned
                  ? "가짐"
                  : `${it.price.toLocaleString()}회`}
            </span>
          </button>
        ))}
        {(phase === "confirm" || phase === "buying") && item && (
          <div className="shop-confirm" role="dialog" aria-modal="true">
            <p>{item.stack ? `${item.nameKo} ${qty}개를 ${(item.price * qty).toLocaleString()}회에 살까요?` : `${item.nameKo}을(를) ${item.price.toLocaleString()}회에 살까요?`}</p>
            <p className="shop-confirm-hint">◀ ▶ 로 고르고 Enter · x 취소</p>
            <div className="onboard-yn">
              <button className={yes ? "on" : ""} disabled={phase === "buying"} onClick={() => void buy()}>
                {yes ? "▶ " : "　"}예
              </button>
              <button className={!yes ? "on" : ""} disabled={phase === "buying"} onClick={() => setPhase("list")}>
                {!yes ? "▶ " : "　"}아니요
              </button>
            </div>
          </div>
        )}
        {flash && (
          <div className={flash.ok ? "shop-flash ok" : "shop-flash fail"} role="status" key={flash.k}>
            <strong>{flash.ok ? "구매 성공!" : "구매 실패"}</strong>
            <span>{flash.text}</span>
          </div>
        )}
        {msg && <p style={{ color: msg.err ? "#b3261e" : "#1a5fb4", margin: "8px 0 0", fontSize: 13 }}>{msg.text}</p>}
      </div>
    </div>
  );
}
