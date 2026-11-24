/** 이로치 표시 조각. 그림 경로 접두사와 이름 옆 ★. (hooks.tsx 와 따로 둔다: 테스트가 hooks 를 통째로 가짜로 바꿔도 영향이 없게) */
export const spriteRoot = (shiny?: boolean): string => (shiny ? "/sprites/shiny" : "/sprites");

export function ShinyMark({ shiny }: { shiny?: boolean }) {
  return shiny ? <b className="shiny-star" title="이로치">★</b> : null;
}
