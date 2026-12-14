import type { MoveDetail, MoveSlotView } from "@kant/shared";
import { TYPE_COLOR, TYPE_KO } from "./BattleScreen";

const CLS_KO = { physical: "물리", special: "특수", status: "변화" } as const;
export const moveStats = (m: MoveDetail) => `${TYPE_KO[m.typeId] ?? "?"} · ${CLS_KO[m.cls]} · 위력 ${m.power ?? "-"} · 명중 ${m.accuracy ?? "-"} · PP ${m.pp}`;

/** 잊을 기술 고르기 목록(`<ul className="moves-list">` 안에 넣는다). 기술 관리의 forget 단계와 이상한사탕 기술 배우기가 같이 쓴다. */
export function ForgetList({ current, sel, onSel, onPick }: { current: MoveSlotView[]; sel: number; onSel: (i: number) => void; onPick: (i: number) => void }) {
  return (
    <>
      {current.map((m, i) => (
        <li key={m.moveId}>
          <button
            className={i === sel ? "bs-move on" : "bs-move"}
            onClick={() => {
              onSel(i);
              onPick(i);
            }}
          >
            <span className="bs-type" style={{ background: TYPE_COLOR[m.typeId] ?? "#999" }}>{TYPE_KO[m.typeId] ?? "?"}</span>
            <span className="bs-mname">{m.nameKo}</span>
            <span className="bs-pp">잊기</span>
          </button>
        </li>
      ))}
    </>
  );
}

/** 새로 배울 기술(위)과 지금 고른 잊을 기술의 타입·분류·위력·명중·PP·설명을 나란히 보여 준다. */
export function MoveCompare({ forget, incoming }: { forget: MoveDetail | undefined; incoming: MoveDetail }) {
  return (
    <div className="moves-info">
      <p>새 기술 · {incoming.nameKo}: {moveStats(incoming)}</p>
      {incoming.desc && <p className="moves-desc">{incoming.desc}</p>}
      {forget && <p>잊을 기술 · {forget.nameKo}: {moveStats(forget)}</p>}
      {forget?.desc && <p className="moves-desc">{forget.desc}</p>}
    </div>
  );
}
