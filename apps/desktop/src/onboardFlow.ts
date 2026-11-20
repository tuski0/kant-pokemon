/** 처음 시작 흐름: 박사 인사 → 모습 고르기 → (이름) → 스타팅 → 홈. 순수 함수라 테스트한다. */
export type OnboardStep = "greet" | "look" | "name" | "starter" | "home";

export interface OnboardContext {
  hasTrainer: boolean;
  hasName: boolean;
  hasStarter: boolean;
}

/** 로그인 직후 어느 단계에서 시작할지. 트레이너가 있으면 인사·모습 고르기는 건너뛴다. */
export function initialStep(ctx: OnboardContext): OnboardStep {
  if (!ctx.hasTrainer) return "greet";
  return afterLook(ctx);
}

function afterLook(ctx: OnboardContext): OnboardStep {
  if (!ctx.hasName) return "name";
  return ctx.hasStarter ? "home" : "starter";
}

export function nextStep(step: OnboardStep, ctx: OnboardContext): OnboardStep {
  switch (step) {
    case "greet":
      return "look";
    case "look":
      return afterLook(ctx);
    case "name":
      return ctx.hasStarter ? "home" : "starter";
    default:
      return "home";
  }
}

/** 박사 인사 대사(새로 쓴 문장). */
export const GREET_LINES = [
  "어서 오렴! 기다리고 있었단다.",
  "이 세계에는 포켓몬이라는 신기한 친구들이 함께 살고 있지.",
  "키보드를 치면 포켓몬이 함께 자란단다. 네가 일하는 동안에도 말이야.",
  "그럼 먼저, 너에 대해 알려 주겠니?",
];
export const NAME_ASK_LINE = "이름을 알려 주겠니? 아래 글자판에서 골라 보렴.";
export const CONFIRM_LINE = "이 모습으로 할까요? 나중에 바꿀 수 없습니다";
export const FAREWELL_LINE = "좋아! 멋진 모습이구나.";

/** 3x3 격자에서 화살표로 옮긴 다음 칸(가장자리에서는 멈춘다). */
export function moveFocus(sel: number, key: string, count: number, cols = 3): number {
  let n = sel;
  if (key === "ArrowRight" && sel % cols < cols - 1) n = sel + 1;
  else if (key === "ArrowLeft" && sel % cols > 0) n = sel - 1;
  else if (key === "ArrowDown") n = sel + cols;
  else if (key === "ArrowUp") n = sel - cols;
  return n >= 0 && n < count ? n : sel;
}
