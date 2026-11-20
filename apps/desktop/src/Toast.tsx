import { useEffect, useState } from "react";

/** 어느 화면에서든 잠깐 떠서 사라지는 알림. `window.dispatchEvent(new CustomEvent("kant:toast", { detail: string[] }))`. */
export function Toast() {
  const [lines, setLines] = useState<string[] | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const on = (e: Event) => {
      const d = (e as CustomEvent<string[]>).detail;
      if (!Array.isArray(d) || d.length === 0) return;
      setLines(d.slice(0, 4));
      clearTimeout(timer);
      timer = setTimeout(() => setLines(null), 4500);
    };
    window.addEventListener("kant:toast", on);
    return () => {
      window.removeEventListener("kant:toast", on);
      clearTimeout(timer);
    };
  }, []);
  if (!lines) return null;
  return (
    <div className="toast" role="status" onClick={() => setLines(null)}>
      {lines.map((l, i) => (
        <p key={i}>{l}</p>
      ))}
    </div>
  );
}
