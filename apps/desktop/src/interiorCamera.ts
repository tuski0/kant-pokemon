import { cameraOrigin } from "@kant/field";

/**
 * 실내 카메라: 바깥과 같은 칸 크기(배율 1)로 주인공을 가운데에 두고 따라간다.
 * 방이 화면보다 큰 축은 방 끝에서 멈추고, 작은 축은 가운데 정렬(음수 원점)한다.
 * 반환값은 방 왼쪽 위 픽셀이 화면 어디에 오는지를 뺀 카메라 원점(화면 = 방 − 원점).
 */
export function interiorCamera(px: number, py: number, tilePx: number, viewW: number, viewH: number, roomW: number, roomH: number): { x: number; y: number } {
  const c = cameraOrigin(px, py, tilePx, viewW, viewH);
  const axis = (v: number, view: number, room: number) => {
    const size = room * tilePx;
    return size <= view ? (size - view) / 2 : Math.min(Math.max(v, 0), size - view);
  };
  return { x: axis(c.x, viewW, roomW), y: axis(c.y, viewH, roomH) };
}
