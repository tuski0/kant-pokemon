// 이스터에그 ③ 개발자 방(2026-12-14): '만든 사람'의 도감 완성 증서 말. 완성 판정과 지급은 서버가 하고(POST /devroom/certificate), 앱은 응답에 맞는 말만 보여 준다.
import type { DevroomCertResponse } from "@kant/shared";

export function devroomCertText(r: Pick<DevroomCertResponse, "already">): string {
  return r.already
    ? "증서, 잘 보관하고 있죠? 다음 세대가 열리면 또 놀러 와요."
    : "…정말 다 채웠네요! 이 증서는 우리 팀 모두가 사인한 거예요. 고양이 발도장도 찍혀 있어요. 고마워요, 끝까지 해 줘서. [도감 완성 증서]를 받았다!";
}

const ERRORS: Record<string, string> = {
  not_complete: "도감을 다 채우면 나한테 와 봐요. 환상의 포켓몬은 빼고요!",
  battle_active: "지금은 받을 수 없다.",
  duel_active: "지금은 받을 수 없다.",
  trade_active: "지금은 받을 수 없다.",
};
export const devroomCertError = (e: unknown): string => ERRORS[String(e)] ?? "서버에 연결할 수 없습니다";
