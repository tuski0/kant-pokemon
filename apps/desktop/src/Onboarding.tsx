import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { TRAINERS, validateTrainerName } from "@kant/shared";
import { useServerUrl } from "./hooks";
import { CONFIRM_LINE, FAREWELL_LINE, GREET_LINES, NAME_ASK_LINE, moveFocus } from "./onboardFlow";
import { type Composer, type PadKey, type PadPage, backspace, display, emptyComposer, movePad, padRows, pressChar, pressJamo } from "./hangul";
import { useUi } from "./ui";
import { aLabel, arrowOf, bLabel, dirLabel, isA, isB, isBKey, useControls } from "./keymap";

const skip = (e: KeyboardEvent) => e.ctrlKey || e.metaKey || e.altKey;

/** 위 화면: 큰 그림 + 글자가 하나씩 찍히는 대화창. 찍히는 중 A 키·클릭 = 바로 다 보임, 다 찍힌 뒤 = onAdvance. */
export function OnboardTop() {
  const { scene } = useUi();
  const url = useServerUrl();
  const [shown, setShown] = useState(0);
  const text = scene?.text ?? "";
  useEffect(() => {
    setShown(0);
    if (!text) return;
    const t = setInterval(() => setShown((n) => (n >= text.length ? n : n + 1)), 35);
    return () => clearInterval(t);
  }, [text]);
  const done = shown >= text.length;
  const press = () => {
    if (!scene?.onAdvance) return;
    if (!done) setShown(text.length);
    else scene.onAdvance();
  };
  const pressRef = useRef(press);
  pressRef.current = press;
  const cancelRef = useRef<(() => void) | undefined>(undefined);
  cancelRef.current = done ? scene?.onCancel : undefined;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (skip(e) || e.repeat) return;
      if (isB(e) && cancelRef.current) {
        e.preventDefault();
        cancelRef.current();
        return;
      }
      if (!isA(e) || !scene?.onAdvance) return;
      e.preventDefault();
      pressRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [scene?.onAdvance]);
  if (!scene) return null;
  return (
    <div className="result onboard">
      <div className="result-art">
        {scene.title && (
          <div className="title-art">
            <div className="title-ball" />
            <div className="title-name">KANT Poké</div>
            <div className="title-sub">입력으로 키우는 포켓몬</div>
          </div>
        )}
        {scene.art && (
          <div key={scene.artKey} className={`onboard-art onboard-${scene.anim}`}>
            <img src={`${url}${scene.art}`} width={160} height={160} alt="" style={{ imageRendering: "pixelated", display: "block" }} />
            {scene.caption && <div className="onboard-caption">{scene.caption}</div>}
          </div>
        )}
      </div>
      {text && (
        <button className={scene.tone === "err" ? "dialog onboard-dialog err" : "dialog onboard-dialog"} onClick={press}>
          <span>{text.slice(0, shown)}</span>
          {done && scene.onAdvance && <span className="onboard-more">▼</span>}
        </button>
      )}
    </div>
  );
}

/** 박사 인사: 위 화면에 박사와 대사, 아래 화면에는 안내만. */
export function GreetStep({ onDone }: { onDone: () => void }) {
  useControls();
  const { setScene } = useUi();
  const [i, setI] = useState(0);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  useEffect(() => {
    setScene({
      art: "/sprites/trainers/professor.png",
      artKey: "professor",
      anim: "fade",
      text: GREET_LINES[i]!,
      onAdvance: () => (i + 1 < GREET_LINES.length ? setI(i + 1) : doneRef.current()),
    });
  }, [i, setScene]);
  useEffect(() => () => setScene(null), [setScene]);
  return <p className="onboard-hint">{aLabel()} 로 넘기기 ({i + 1}/{GREET_LINES.length})</p>;
}

type LookPhase = "pick" | "confirm" | "saving" | "farewell";

/** 주인공 모습 고르기. 한 번 정하면 바꿀 수 없다. */
export function LookStep({ onDone }: { onDone: (id: string) => void }) {
  useControls();
  const url = useServerUrl();
  const { setScene, setTrainer } = useUi();
  const [sel, setSel] = useState(0);
  const [phase, setPhase] = useState<LookPhase>("pick");
  const [yes, setYes] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const cur = TRAINERS[sel]!;
  const chosenId = useRef<string>(cur.id);
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    // 고르는 중·확인 중 모두 커서가 가리키는 주인공을 보인다(저장 뒤에는 cur 가 곧 고른 주인공).
    const art = `/sprites/trainers/${cur.id}.png`;
    const base = { art, anim: "slide" as const, caption: cur.nameKo };
    if (phase === "pick") setScene({ ...base, artKey: `pick-${cur.id}`, text: "" });
    else if (phase === "confirm") setScene({ ...base, artKey: `pick-${cur.id}`, text: CONFIRM_LINE });
    else if (phase === "saving") setScene({ ...base, artKey: `pick-${cur.id}`, text: "" });
    else setScene({ ...base, artKey: `pick-${cur.id}`, text: FAREWELL_LINE, onAdvance: () => doneRef.current(chosenId.current) });
  }, [phase, cur, setScene]);
  useEffect(() => () => setScene(null), [setScene]);

  const save = async () => {
    chosenId.current = cur.id;
    setPhase("saving");
    setError(null);
    try {
      await invoke("set_trainer", { trainer: cur.id });
    } catch (e) {
      if (String(e) !== "trainer_already_set") {
        setError("서버에 연결할 수 없습니다");
        setPhase("confirm");
        return;
      }
    }
    setTrainer(cur.id);
    setPhase("farewell");
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (skip(e)) return;
      if (phase === "pick") {
        const ak = arrowOf(e);
        if (ak) {
          e.preventDefault();
          setSel((s) => moveFocus(s, ak, TRAINERS.length));
        } else if (isA(e) && !e.repeat) {
          e.preventDefault();
          setYes(true);
          setPhase("confirm");
        }
      } else if (phase === "confirm") {
        if (arrowOf(e)) {
          e.preventDefault();
          setYes((y) => !y);
        } else if (isA(e) && !e.repeat) {
          e.preventDefault();
          if (yes) void saveRef.current();
          else setPhase("pick");
        } else if (isB(e)) setPhase("pick");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, yes]);

  if (phase === "farewell") return <p className="onboard-hint">{aLabel()} 로 넘기기</p>;
  return (
    <section className="onboard-look">
      <div className="onboard-grid">
        {TRAINERS.map((o, i) => (
          <button
            key={o.id}
            className={i === sel ? "onboard-cell on" : "onboard-cell"}
            disabled={phase === "saving"}
            onClick={() => {
              setSel(i);
              if (phase === "pick") {
                setYes(true);
                setPhase("confirm");
              }
            }}
            aria-label={o.nameKo}
          >
            <span className="onboard-stand">
              <img src={`${url}/field/hero-${o.id}-walk.png`} alt="" width={192} height={192} style={{ imageRendering: "pixelated", display: "block" }} />
            </span>
          </button>
        ))}
      </div>
      {phase === "pick" && <p className="onboard-hint">{dirLabel()}로 고르고 {aLabel()}</p>}
      {(phase === "confirm" || phase === "saving") && (
        <div className="onboard-yn">
          <button className={yes ? "on" : ""} disabled={phase === "saving"} onClick={() => void save()}>
            {yes ? "▶ " : "　"}예
          </button>
          <button className={!yes ? "on" : ""} disabled={phase === "saving"} onClick={() => setPhase("pick")}>
            {!yes ? "▶ " : "　"}아니요
          </button>
        </div>
      )}
      {error && <p style={{ color: "#b3261e" }}>{error}</p>}
    </section>
  );
}

type NamePhase = "input" | "confirm" | "saving" | "farewell";

const NAME_ERRORS: Record<string, string> = {
  name_taken: "이미 쓰고 있는 이름입니다",
  invalid_name: "쓸 수 없는 이름입니다",
  network: "서버에 연결할 수 없습니다",
};

/** 이름 입력: 아래 화면 미니 키패드에서 화살표로 글자를 골라 입력한다. 한 번 정하면 바꿀 수 없다. */
export function NameStep({ onDone }: { onDone: (name: string) => void }) {
  useControls();
  const { setScene, trainer } = useUi();
  const [comp, setComp] = useState<Composer>(emptyComposer);
  const [page, setPage] = useState<PadPage>("ko");
  const [cur, setCur] = useState({ r: 0, c: 0 });
  const [phase, setPhase] = useState<NamePhase>("input");
  const [yes, setYes] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const rows = padRows(page);
  const typed = display(comp);
  const valid = validateTrainerName(typed);
  const savedName = useRef("");
  const doneRef = useRef(onDone);
  doneRef.current = onDone;

  useEffect(() => {
    const art = trainer ? `/sprites/trainers/${trainer}.png` : null;
    const base = { art, artKey: "name-trainer", anim: "fade" as const };
    if (phase === "input") setScene({ ...base, caption: `${typed}▁`, text: NAME_ASK_LINE });
    else if (phase === "confirm" || phase === "saving")
      setScene({ ...base, caption: typed, text: `이름은 「${typed}」 — 이대로 정할까요? 나중에 바꿀 수 없습니다` });
    else setScene({ ...base, caption: savedName.current, text: `${savedName.current}! 좋은 이름이구나.`, onAdvance: () => doneRef.current(savedName.current) });
  }, [phase, typed, trainer, setScene]);
  useEffect(() => () => setScene(null), [setScene]);

  const press = (k: PadKey) => {
    setError(null);
    if (k.kind === "char") setComp((s) => (/[ㄱ-ㅣ]/.test(k.ch) ? pressJamo(s, k.ch) : pressChar(s, k.ch)));
    else if (k.kind === "page") {
      setPage(k.page);
      setCur({ r: 0, c: 0 });
    } else if (k.kind === "back") setComp((s) => backspace(s));
    else if (!valid) setError("이름을 완성해 주세요(한글은 글자를 끝까지 만들어야 합니다)");
    else {
      setYes(true);
      setPhase("confirm");
    }
  };
  const pressRef = useRef(press);
  pressRef.current = press;

  const save = async () => {
    if (!valid) return;
    setPhase("saving");
    setError(null);
    try {
      await invoke("set_trainer_name", { name: valid.name });
    } catch (e) {
      const code = String(e);
      if (code !== "name_already_set") {
        setError(NAME_ERRORS[code] ?? NAME_ERRORS.network!);
        setPhase("input");
        return;
      }
    }
    savedName.current = valid.name;
    setPhase("farewell");
  };
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (skip(e)) return;
      if (phase === "input") {
        const ak = arrowOf(e);
        if (ak) {
          e.preventDefault();
          setCur((c) => movePad(c, ak, padRows(page)));
        } else if (isA(e) && !e.repeat) {
          e.preventDefault();
          const k = padRows(page)[cur.r]?.[cur.c];
          if (k) pressRef.current(k);
        } else if (e.code === "Backspace" || isBKey(e)) {
          e.preventDefault();
          setComp((s) => backspace(s));
        }
      } else if (phase === "confirm") {
        if (arrowOf(e)) {
          e.preventDefault();
          setYes((y) => !y);
        } else if (isA(e) && !e.repeat) {
          e.preventDefault();
          if (yes) void saveRef.current();
          else setPhase("input");
        } else if (isB(e)) setPhase("input");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, page, cur, yes]);

  if (phase === "farewell") return <p className="onboard-hint">{aLabel()} 로 넘기기</p>;
  return (
    <section className="name-pad">
      {rows.map((row, r) => (
        <div key={r} className={r === rows.length - 1 ? "name-row ctl" : r === 0 ? "name-row num" : "name-row"}>
          {row.map((k, c) => {
            const label = k.kind === "char" ? k.ch : k.label;
            const on = r === cur.r && c === cur.c;
            const active = k.kind === "page" && k.page === page;
            return (
              <button
                key={label + c}
                className={`name-key${on ? " on" : ""}${active ? " active" : ""}`}
                disabled={phase !== "input"}
                onClick={() => {
                  setCur({ r, c });
                  press(k);
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      ))}
      {phase === "input" && <p className="onboard-hint">{dirLabel()}로 고르고 {aLabel()} · 지우기 {bLabel()}</p>}
      {(phase === "confirm" || phase === "saving") && (
        <div className="onboard-yn">
          <button className={yes ? "on" : ""} disabled={phase === "saving"} onClick={() => void save()}>
            {yes ? "▶ " : "　"}예
          </button>
          <button className={!yes ? "on" : ""} disabled={phase === "saving"} onClick={() => setPhase("input")}>
            {!yes ? "▶ " : "　"}아니요
          </button>
        </div>
      )}
      {error && <p style={{ color: "#b3261e", textAlign: "center", fontSize: 12, margin: "4px 0" }}>{error}</p>}
    </section>
  );
}
