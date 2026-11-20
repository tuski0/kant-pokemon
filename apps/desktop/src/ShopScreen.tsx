import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { SHOP_CATEGORIES, type ShopResponse } from "@kant/shared";
import { ItemImage, useServerUrl } from "./hooks";
import { sfx } from "./sound";
import { useUi } from "./ui";

const ERRORS: Record<string, string> = {
  not_enough_input: "입력 횟수가 모자랍니다",
  already_owned: "이미 가지고 있습니다",
  invalid_item: "살 수 없는 물건입니다",
  invalid_qty: "살 수 없는 개수입니다(한 번에 99개까지, 가방에 99개까지)",
  request_id_required: "요청이 올바르지 않습니다",
};
const isAccept = (e: KeyboardEvent) => e.key === "Enter" || e.key === "z" || e.key === "Z";

type Phase = "list" | "confirm" | "buying";

/** 상점: 볼 / 회복약 / 상태 회복 / 중요한 물건. ◀ ▶ 로 종류를 넘기고, 고른 물건에서 Enter 로 개수를 정해 산다. */
export function ShopScreen({ balance, onBack }: { balance: number | null; onBack: () => void }) {
  const url = useServerUrl();
  const { setOwned, setBagView } = useUi();
  const [shop, setShop] = useState<ShopResponse | null>(null);
  const [catIdx, setCatIdx] = useState(0);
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

  const cat = SHOP_CATEGORIES[catIdx]!;
  const list = (shop?.items ?? []).filter((i) => i.cat === cat.id);
  const item = list[Math.min(sel, Math.max(0, list.length - 1))];

  // 키보드로 고른 줄이 아래에 가려져 있으면 보이게 스크롤한다.
  useEffect(() => {
    document.querySelector(".shop-item.on")?.scrollIntoView({ block: "nearest" });
  }, [sel, catIdx, shop]);

  // 고른 물건의 이름판·설명은 위 화면에 보인다(가방과 같은 모양).
  useEffect(() => {
    setBagView({
      pocketKey: cat.id,
      pocketLabel: cat.nameKo,
      item: item ? { nameKo: item.nameKo, sprite: item.id, desc: item.hint, count: item.stack ? item.count : null } : null,
    });
  }, [cat.id, item?.id, item?.count, item?.hint, setBagView]);
  useEffect(() => () => setBagView(null), [setBagView]);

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
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const act = useRef({ buy });
  act.current = { buy };

  const openConfirm = () => {
    if (!item) return;
    if (!item.stack && item.owned) {
      setMsg({ text: ERRORS.already_owned!, err: true });
      return;
    }
    setMsg(null);
    setYes(true);
    setQty(1);
    requestId.current = crypto.randomUUID();
    setPhase("confirm");
  };
  const openRef = useRef(openConfirm);
  openRef.current = openConfirm;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || !shop) return;
      if (phase === "list") {
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          setSel((s) => Math.min(list.length - 1, Math.max(0, s + (e.key === "ArrowDown" ? 1 : -1))));
        } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
          e.preventDefault();
          sfx("select");
          setCatIdx((c) => (c + (e.key === "ArrowRight" ? 1 : -1) + SHOP_CATEGORIES.length) % SHOP_CATEGORIES.length);
          setSel(0);
        } else if (isAccept(e) && !e.repeat) {
          e.preventDefault();
          openRef.current();
        } else if (e.key === "Escape" || e.key === "x" || e.key === "X" || e.key === "Backspace") {
          // 상점을 나간다(건물 안이면 점원 앞으로 돌아간다)
          e.preventDefault();
          e.stopPropagation();
          onBackRef.current();
        }
      } else if (phase === "confirm") {
        // 캡처 단계: 게임 전체의 Esc(홈으로)보다 먼저 받아 확인 창만 닫는다.
        if (e.key === "ArrowUp" || e.key === "ArrowDown") {
          e.preventDefault();
          if (item?.stack) setQty((q) => Math.min(99, Math.max(1, q + (e.key === "ArrowUp" ? 1 : -1) * (e.shiftKey ? 10 : 1))));
        } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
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
  }, [shop, list.length, item?.id, phase, yes]);

  return (
    <div className="shop-root">
      <div className="shop-head">
      <div className="sub-head">
        <h2>상점</h2>
        <button className="btn back" onClick={onBack} aria-label="돌아가기">✕ 돌아가기</button>
      </div>
        <p className="hint">가진 입력 {balance === null ? "…" : balance.toLocaleString()}회</p>
        <div className="shop-tabs" role="tablist">
          {SHOP_CATEGORIES.map((c, i) => (
            <button key={c.id} role="tab" aria-selected={i === catIdx} className={i === catIdx ? "shop-tab on" : "shop-tab"} onClick={() => (setCatIdx(i), setSel(0))}>
              {c.nameKo}
            </button>
          ))}
        </div>
      </div>
      <div className="shop-list">
        {list.map((it, i) => (
          <button
            key={it.id}
            className={`shop-item${i === sel ? " on" : ""}${!it.stack && it.owned ? " owned" : ""}`}
            onClick={() => {
              setSel(i);
              if (phase === "list") openRef.current();
            }}
          >
            <span className="shop-name">
              {i === sel ? "▶ " : "　"}
              <ItemImage url={url} name={it.id} size={24} />
              {it.nameKo}
            </span>
            <span>{!it.stack && it.owned ? "가짐" : `${it.price.toLocaleString()}회${it.stack ? ` (보유 ${it.count})` : ""}`}</span>
          </button>
        ))}
        {(phase === "confirm" || phase === "buying") && item && (
          <div className="shop-confirm" role="dialog" aria-modal="true">
            <p>{item.stack ? `${item.nameKo} ${qty}개를 ${(item.price * qty).toLocaleString()}회에 살까요?` : `${item.nameKo}을(를) ${item.price.toLocaleString()}회에 살까요?`}</p>
            <p className="shop-confirm-hint">{item.stack ? "▲ ▼ 개수(Shift 10개씩) · " : ""}◀ ▶ 로 고르고 Enter · x 취소</p>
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
