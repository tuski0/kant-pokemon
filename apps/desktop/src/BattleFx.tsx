import { useEffect, useRef } from "react";
import { type FxCall, shapeOf, type Shape } from "./fxKinds";
import { TYPE_COLOR } from "./BattleScreen";

// 필드(위 화면 전투 장면) 안의 위치(%). 상대는 오른쪽 위, 내 포켓몬은 왼쪽 아래.
const POS = { 0: { x: 27, y: 66 }, 1: { x: 72, y: 36 } } as const;
const STATUS_COLOR: Record<string, string> = { par: "#f8d030", slp: "#a890f0", frz: "#98d8d8", brn: "#f08030", psn: "#a040a0", tox: "#7a2f8a" };

function particle(host: HTMLElement, shape: Shape, color: string, size: number): HTMLDivElement {
  const el = document.createElement("div");
  el.className = `bfx bfx-${shape}`;
  el.style.setProperty("--c", color);
  el.style.width = el.style.height = `${size}px`;
  host.appendChild(el);
  return el;
}
const fly = (el: HTMLElement, kf: Keyframe[], dur: number, delay = 0) => {
  const a = el.animate(kf, { duration: dur, delay, fill: "both", easing: "ease-out" });
  a.onfinish = () => el.remove();
};
const at = (p: { x: number; y: number }) => ({ left: `${p.x}%`, top: `${p.y}%` });

/** 위 화면 전투 장면에 겹쳐 그리는 연출 층. 요청(fx)이 올 때마다 알갱이를 만들어 움직이고 스스로 지운다. */
export function BattleFxLayer({ fx, url }: { fx: FxCall | null; url: string }) {
  const host = useRef<HTMLDivElement>(null);
  const ball = useRef<HTMLImageElement | null>(null);
  useEffect(() => {
    const h = host.current;
    if (!h || !fx) return;
    if (fx.kind === "throw") {
      ball.current?.remove();
      const el = document.createElement("img");
      el.className = "bfx-ball";
      el.src = `${url}/sprites/items/${fx.item}.png`;
      h.appendChild(el);
      ball.current = el;
      const a = POS[0];
      const b = POS[1];
      el.animate(
        [
          { left: `${a.x}%`, top: `${a.y}%`, transform: "translate(-50%,-50%) rotate(0deg)" },
          { left: `${(a.x + b.x) / 2}%`, top: `${Math.min(a.y, b.y) - 30}%`, transform: "translate(-50%,-50%) rotate(360deg)" },
          { left: `${b.x}%`, top: `${b.y + 6}%`, transform: "translate(-50%,-50%) rotate(720deg)" },
        ],
        { duration: 650, fill: "forwards", easing: "ease-in-out" },
      );
      return;
    }
    if (fx.kind === "ballshake") {
      ball.current?.animate([{ transform: "translate(-50%,-50%) rotate(0deg)" }, { transform: "translate(-50%,-50%) rotate(-28deg)" }, { transform: "translate(-50%,-50%) rotate(0deg)" }, { transform: "translate(-50%,-50%) rotate(28deg)" }, { transform: "translate(-50%,-50%) rotate(0deg)" }], { duration: 700, iterations: fx.times });
      return;
    }
    if (fx.kind === "caught" || fx.kind === "broke") {
      const p = POS[1];
      if (fx.kind === "broke") {
        ball.current?.remove();
        ball.current = null;
      }
      for (let i = 0; i < 8; i++) {
        const el = particle(h, "star", fx.kind === "caught" ? "#f8d030" : "#fff", 14);
        Object.assign(el.style, at({ x: p.x, y: p.y + 6 }));
        const ang = (i / 8) * Math.PI * 2;
        fly(el, [{ transform: "translate(-50%,-50%) scale(0.4)", opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(ang) * 46}px), calc(-50% + ${Math.sin(ang) * 34}px)) scale(1.2)`, opacity: 0 }], 600);
      }
      return;
    }
    if (fx.kind === "shake") {
      h.parentElement?.animate([{ transform: "translate(0,0)" }, { transform: "translate(-6px,3px)" }, { transform: "translate(6px,-3px)" }, { transform: "translate(-4px,2px)" }, { transform: "translate(0,0)" }], { duration: 320 });
      return;
    }
    if (fx.kind === "attack") {
      const from = POS[fx.from];
      const to = POS[fx.from === 0 ? 1 : 0];
      const color = TYPE_COLOR[fx.typeId] ?? "#fff";
      const shape = shapeOf(fx.typeId);
      const burst = (delay: number) => {
        for (let i = 0; i < 7; i++) {
          const el = particle(h, shape === "bolt" ? "star" : shape, color, 12 + (i % 3) * 4);
          Object.assign(el.style, at(to));
          const ang = (i / 7) * Math.PI * 2;
          fly(el, [{ transform: "translate(-50%,-50%) scale(0.4)", opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(ang) * 34}px), calc(-50% + ${Math.sin(ang) * 26}px)) scale(1.1)`, opacity: 0 }], 420, delay);
        }
      };
      if (fx.style === "contact") {
        burst(220);
      } else if (fx.style === "projectile") {
        for (let i = 0; i < 3; i++) {
          const el = particle(h, shape, color, 18 - i * 3);
          Object.assign(el.style, at(from));
          fly(el, [{ left: `${from.x}%`, top: `${from.y}%`, opacity: 1, transform: "translate(-50%,-50%) rotate(0deg)" }, { left: `${to.x}%`, top: `${to.y}%`, opacity: 1, transform: "translate(-50%,-50%) rotate(360deg)" }], 420, i * 70);
        }
        burst(480);
      } else {
        // 변화 기술: 쓰는 쪽에서 타입 색 빛이 퍼진다
        for (let i = 0; i < 6; i++) {
          const el = particle(h, "ring", color, 20);
          Object.assign(el.style, at(from));
          fly(el, [{ transform: "translate(-50%,-50%) scale(0.2)", opacity: 0.9 }, { transform: "translate(-50%,-50%) scale(2.2)", opacity: 0 }], 520, i * 80);
        }
      }
      if (fx.quake) h.parentElement?.animate([{ transform: "translate(0,0)" }, { transform: "translate(-8px,0)" }, { transform: "translate(8px,0)" }, { transform: "translate(0,0)" }], { duration: 450, iterations: 2 });
      return;
    }
    const p = POS[fx.on];
    if (fx.kind === "stage") {
      for (let i = 0; i < 4; i++) {
        const el = document.createElement("div");
        el.className = "bfx-arrow";
        el.textContent = fx.up ? "▲" : "▼";
        el.style.color = fx.up ? "#e8503a" : "#3a78e8";
        el.style.left = `${p.x - 8 + i * 5}%`;
        h.appendChild(el);
        const y0 = fx.up ? p.y + 8 : p.y - 14;
        const y1 = fx.up ? p.y - 14 : p.y + 8;
        fly(el, [{ top: `${y0}%`, opacity: 0 }, { top: `${(y0 + y1) / 2}%`, opacity: 1 }, { top: `${y1}%`, opacity: 0 }], 650, i * 110);
      }
    } else if (fx.kind === "ailment") {
      const color = STATUS_COLOR[fx.status] ?? "#fff";
      for (let i = 0; i < 6; i++) {
        const el = particle(h, "orb", color, 10);
        Object.assign(el.style, at(p));
        const ang = (i / 6) * Math.PI * 2;
        fly(el, [{ transform: `translate(calc(-50% + ${Math.cos(ang) * 36}px), calc(-50% + ${Math.sin(ang) * 26}px))`, opacity: 0.9 }, { transform: `translate(calc(-50% + ${Math.cos(ang + 1.6) * 36}px), calc(-50% + ${Math.sin(ang + 1.6) * 26}px))`, opacity: 0 }], 620, i * 60);
      }
    } else if (fx.kind === "heal") {
      for (let i = 0; i < 5; i++) {
        const el = document.createElement("div");
        el.className = "bfx-arrow";
        el.textContent = "✚";
        el.style.color = "#48c048";
        el.style.left = `${p.x - 8 + i * 4}%`;
        h.appendChild(el);
        fly(el, [{ top: `${p.y + 6}%`, opacity: 0 }, { top: `${p.y - 4}%`, opacity: 1 }, { top: `${p.y - 14}%`, opacity: 0 }], 700, i * 90);
      }
    }
  }, [fx?.k]);
  return <div className="bt-fx" ref={host} />;
}
