// 필드 걷기 키를 켤지 정하는 스위치. 아래 화면이 홈일 때만 켠다(Game 이 정하고 FieldView 가 읽는다).
let enabled = false;

export function setFieldKeysEnabled(on: boolean): void {
  enabled = on;
}

export function fieldKeysEnabled(): boolean {
  return enabled;
}
