import { ItemImage, useServerUrl } from "./hooks";
import type { BagView } from "./ui";

/** 주머니별 색(무난한 톤). bg = 화면 바탕, panel = 위 이름판, body·dark·light = 가방 그림. */
export const BAG_COLOR: Record<string, { bg: string; panel: string; body: string; dark: string; light: string }> = {
  items: { bg: "#2f3f58", panel: "#9db3d4", body: "#5d7aa6", dark: "#3f557a", light: "#8aa5cf" },
  ball: { bg: "#4f3434", panel: "#d6a3a3", body: "#a65d5d", dark: "#7a3f3f", light: "#cf8a8a" },
  heal: { bg: "#2f4f3c", panel: "#9dd4b0", body: "#5da676", dark: "#3f7a55", light: "#8acfa2" },
  status: { bg: "#2f4a50", panel: "#9dcdd4", body: "#5d9ca6", dark: "#3f6f7a", light: "#8ac4cf" },
  evo: { bg: "#4a3a2a", panel: "#d4bf9d", body: "#a68a5d", dark: "#7a623f", light: "#cfb08a" },
  tool: { bg: "#3a3a44", panel: "#bdbdc9", body: "#7c7c8c", dark: "#55556a", light: "#a6a6b8" },
  tm: { bg: "#43334f", panel: "#bba3cf", body: "#7a5f96", dark: "#563f6e", light: "#a389bd" },
  key: { bg: "#4f4330", panel: "#d2bf94", body: "#a08650", dark: "#6e5a30", light: "#c9ad78" },
};

/** 도트풍 어깨가방과 작은 주머니·병. 주머니마다 색이 다르다. 48x40 칸을 그대로 늘려 그린다. */
export function BagArt({ pocket, size = 48 }: { pocket: string; size?: number }) {
  const c = BAG_COLOR[pocket] ?? BAG_COLOR.items!;
  const K = "#1f1f2b";
  const gold = "#ecd98c";
  return (
    <svg viewBox="0 0 48 40" width={size} height={(size * 40) / 48} shapeRendering="crispEdges" aria-hidden="true">
      {/* 손잡이 */}
      <rect x="10" y="2" width="12" height="2" fill={K} />
      <rect x="8" y="4" width="2" height="7" fill={K} />
      <rect x="22" y="4" width="2" height="7" fill={K} />
      <rect x="10" y="4" width="2" height="6" fill={c.dark} />
      <rect x="20" y="4" width="2" height="6" fill={c.dark} />
      {/* 몸통 */}
      <rect x="2" y="10" width="30" height="27" fill={K} />
      <rect x="3" y="11" width="28" height="25" fill={c.body} />
      <rect x="3" y="11" width="3" height="22" fill={c.light} />
      <rect x="3" y="32" width="28" height="4" fill={c.dark} />
      {/* 덮개 */}
      <rect x="3" y="11" width="28" height="11" fill={c.dark} />
      <rect x="3" y="11" width="28" height="2" fill={c.light} />
      <rect x="3" y="22" width="28" height="1" fill={K} />
      <rect x="12" y="22" width="10" height="3" fill={K} />
      <rect x="13" y="22" width="8" height="2" fill={c.dark} />
      {/* 바느질 */}
      <rect x="5" y="20" width="2" height="1" fill={c.light} />
      <rect x="9" y="20" width="2" height="1" fill={c.light} />
      <rect x="23" y="20" width="2" height="1" fill={c.light} />
      <rect x="27" y="20" width="2" height="1" fill={c.light} />
      {/* 걸쇠 */}
      <rect x="14" y="19" width="6" height="7" fill={K} />
      <rect x="15" y="20" width="4" height="5" fill={gold} />
      <rect x="16" y="22" width="2" height="2" fill={K} />
      {/* 옆 주머니 */}
      <rect x="5" y="27" width="9" height="7" fill={K} />
      <rect x="6" y="28" width="7" height="5" fill={c.body} />
      <rect x="6" y="28" width="7" height="1" fill={c.light} />
      {/* 어깨끈 */}
      <rect x="31" y="14" width="3" height="3" fill={K} />
      <rect x="32" y="15" width="1" height="1" fill={gold} />
      {/* 작은 주머니(끈 달린) */}
      <rect x="34" y="27" width="12" height="11" fill={K} />
      <rect x="35" y="28" width="10" height="9" fill={c.light} />
      <rect x="35" y="33" width="10" height="4" fill={c.body} />
      <rect x="37" y="26" width="6" height="2" fill={K} />
      <rect x="38" y="25" width="4" height="1" fill={gold} />
      <rect x="39" y="30" width="2" height="2" fill="#fbfbf8" />
      {/* 병 */}
      <rect x="35" y="15" width="9" height="10" fill={K} />
      <rect x="36" y="18" width="7" height="6" fill="#c9d8ee" />
      <rect x="36" y="21" width="7" height="3" fill={c.light} />
      <rect x="38" y="13" width="3" height="3" fill={K} />
      <rect x="39" y="14" width="1" height="1" fill={gold} />
    </svg>
  );
}

/** 위 화면의 가방: 고른 물건의 이름판(이름, 그림 상자, 개수)과 설명. */
export function BagTop({ view }: { view: BagView }) {
  const url = useServerUrl();
  const c = BAG_COLOR[view.pocketKey] ?? BAG_COLOR.items!;
  const it = view.item;
  return (
    <div className="bag-top" style={{ backgroundColor: c.bg }}>
      <div className="bag-panel" style={{ background: c.panel }}>
        {it ? (
          <>
            <div className="bag-panel-name">{it.nameKo}</div>
            <div className="bag-panel-row">
              <span className="bag-icon-box">
                <ItemImage url={url} name={it.sprite} size={40} />
              </span>
              {it.count !== null && <span className="bag-panel-n">×{it.count}</span>}
            </div>
          </>
        ) : (
          <div className="bag-panel-name">{view.pocketLabel}</div>
        )}
      </div>
      <p className="bag-desc">{it ? it.desc : "이 주머니에는 아무것도 없다."}</p>
    </div>
  );
}
