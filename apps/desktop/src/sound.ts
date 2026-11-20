// 소리: 울음소리·배경음악은 서버가 주는 원작 파일(data:fetch 로 받은 것), 효과음은 Web Audio 로 합성한다.
// 크기·음소거는 이 기기에만 저장한다(localStorage). 소리를 막은 환경에서도 게임은 그대로 돌아가야 한다.

const KEY = "kant.sound";
export interface SoundSettings {
  volume: number;
  muted: boolean;
}
let settings: SoundSettings = { volume: 0.5, muted: false };
try {
  const raw = localStorage.getItem(KEY);
  if (raw) {
    const v = JSON.parse(raw) as Partial<SoundSettings>;
    settings = { volume: typeof v.volume === "number" ? Math.min(1, Math.max(0, v.volume)) : 0.5, muted: v.muted === true };
  }
} catch {
  /* 저장소를 못 읽어도 기본값으로 */
}

const listeners = new Set<() => void>();
export const getSound = (): SoundSettings => settings;
export const onSoundChange = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export function setSound(p: Partial<SoundSettings>) {
  settings = { ...settings, ...p, volume: Math.min(1, Math.max(0, p.volume ?? settings.volume)) };
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* 저장 실패는 무시 */
  }
  if (bgm) bgm.volume = bgmVolume();
  listeners.forEach((f) => f());
}

const BGM_SCALE = 0.35;
const bgmVolume = () => (settings.muted ? 0 : settings.volume * BGM_SCALE);

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, freqEnd: number, dur: number, type: OscillatorType, vol: number, delay = 0) {
  const c = audio();
  if (!c || settings.muted) return;
  const t0 = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + dur);
  g.gain.setValueAtTime(vol * settings.volume, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(c.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(dur: number, vol: number, kind: "lowpass" | "highpass" | "bandpass", f0: number, f1: number, delay = 0) {
  const c = audio();
  if (!c || settings.muted) return;
  const t0 = c.currentTime + delay;
  const buf = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const filt = c.createBiquadFilter();
  filt.type = kind;
  filt.frequency.setValueAtTime(f0, t0);
  filt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(vol * settings.volume, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filt).connect(g).connect(c.destination);
  src.start(t0);
}

export type Sfx = "buy" | "deny" | "throw" | "click" | "caught" | "pop" | "select" | "hit" | "super" | "weak" | "crit" | "miss" | "faint" | "statUp" | "statDown" | "status" | "heal" | "exp" | "levelUp" | "run";

/** 효과음(합성). */
export function sfx(name: Sfx) {
  switch (name) {
    case "select":
      tone(880, 880, 0.05, "square", 0.25);
      break;
    case "buy":
      tone(988, 988, 0.08, "square", 0.3);
      tone(1319, 1319, 0.18, "square", 0.3, 0.09);
      break;
    case "deny":
      tone(200, 160, 0.18, "sawtooth", 0.4);
      tone(160, 120, 0.22, "sawtooth", 0.4, 0.15);
      break;
    case "throw":
      noise(0.25, 0.4, "bandpass", 200, 1600);
      break;
    case "click":
      tone(700, 450, 0.05, "square", 0.3);
      break;
    case "caught":
      [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.12, "triangle", 0.4, i * 0.1));
      break;
    case "pop":
      noise(0.1, 0.5, "highpass", 3000, 800);
      tone(900, 300, 0.12, "square", 0.3);
      break;
    case "hit":
      noise(0.09, 0.9, "lowpass", 1800, 400);
      tone(140, 60, 0.1, "sine", 0.8);
      break;
    case "super":
      noise(0.14, 1, "lowpass", 3200, 500);
      tone(180, 50, 0.18, "square", 0.5);
      noise(0.08, 0.5, "highpass", 4000, 1500, 0.04);
      break;
    case "weak":
      noise(0.07, 0.4, "lowpass", 900, 300);
      tone(110, 70, 0.08, "sine", 0.4);
      break;
    case "crit":
      sfx("hit");
      tone(1600, 1200, 0.07, "square", 0.3, 0.06);
      break;
    case "miss":
      noise(0.28, 0.35, "bandpass", 300, 1800);
      break;
    case "faint":
      tone(520, 70, 0.7, "sawtooth", 0.4);
      break;
    case "statUp":
      [440, 554, 659, 880].forEach((f, i) => tone(f, f, 0.07, "triangle", 0.35, i * 0.06));
      break;
    case "statDown":
      [880, 659, 554, 440].forEach((f, i) => tone(f, f, 0.07, "triangle", 0.35, i * 0.06));
      break;
    case "status":
      tone(300, 220, 0.2, "sawtooth", 0.3);
      break;
    case "heal":
      [523, 659, 784].forEach((f, i) => tone(f, f, 0.1, "sine", 0.4, i * 0.08));
      break;
    case "exp":
      tone(660, 990, 0.12, "square", 0.25);
      break;
    case "levelUp":
      [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.14, "square", 0.3, i * 0.11));
      break;
    case "run":
      noise(0.35, 0.4, "bandpass", 2000, 300);
      break;
  }
}

const active = new Set<HTMLAudioElement>();

/** 울음소리(서버가 준 원작 파일). 파일이 없거나 재생이 막히면 조용히 넘어간다. */
export function playCry(baseUrl: string, speciesId: number) {
  if (settings.muted || !baseUrl) return;
  try {
    const a = new Audio(`${baseUrl}/audio/cries/${speciesId}.ogg`);
    a.volume = Math.min(1, settings.volume);
    active.add(a);
    a.addEventListener("ended", () => active.delete(a));
    a.addEventListener("error", () => active.delete(a));
    void a.play().catch(() => active.delete(a));
  } catch {
    /* 소리 없이 진행 */
  }
}

let bgm: HTMLAudioElement | null = null;
/** 배경음악 시작(반복). 이미 같은 곡이면 그대로 둔다. */
export function startBgm(baseUrl: string, name: "battle") {
  if (!baseUrl) return;
  const src = `${baseUrl}/audio/bgm/${name}.mp3`;
  if (bgm && bgm.src === src) {
    void bgm.play().catch(() => {});
    return;
  }
  stopBgm();
  try {
    bgm = new Audio(src);
    bgm.loop = true;
    bgm.volume = bgmVolume();
    void bgm.play().catch(() => {});
  } catch {
    bgm = null;
  }
}
export function stopBgm() {
  if (!bgm) return;
  bgm.pause();
  bgm = null;
}
