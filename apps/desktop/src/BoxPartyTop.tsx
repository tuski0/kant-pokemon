import { PartyPanel } from "./PartyPanel";
import { PARTY_SLOTS } from "./party";
import { useServerUrl } from "./hooks";
import type { BoxView } from "./ui";

/** 박스에서 위 화면에 보이는 파티 목록. 방향키·클릭으로 고른다. */
export function BoxPartyTop({ view }: { view: BoxView }) {
  const url = useServerUrl();
  return (
    <div className="boxparty">
      <p className="boxparty-title">{view.title}</p>
      <div className="party-grid">
        {Array.from({ length: PARTY_SLOTS }, (_, i) => (
          <PartyPanel key={i} c={view.rows[i] ?? null} lead={i === 0} url={url} state={i === view.sel ? "sel" : ""} onClick={() => view.rows[i] && view.onSelect(i)} />
        ))}
      </div>
    </div>
  );
}
