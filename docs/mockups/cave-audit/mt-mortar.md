# 몰타르산 대조 기록 (jh-4-cave · jh-4-up · jh-4-low · jh-4-base)

작성: 2026-12-10. 근거: Bulbapedia "Mt. Mortar"(Items 표: 위치·필요 기술), 원작 그림 확대 비교.

## 읽은 문서 문장(요지)
- 입구 쪽 방 표: "East side, north of the upper exit to Route 42 (requires Rock Climb) (hidden)" Revive. 서쪽 Ether 는 "southwestern ladder" 로, 동쪽 Revive 는 "southeastern ladder" 로 닿음.
- 안쪽 층 표: "atop the western platform (requires Strength)", "raised path in the west (requires Rock Climb)", "North of the western entrance (requires Rock Climb)" Protector·Rare Candy, "North of the southeastern ladder to 2F (requires Rock Climb)" Full Incense, "Northern area ... platform ... (requires Surf and Waterfall)".
- 문서 표 이름(1F entrance·1F back·2F·B1F)과 우리 지도(jh-4-cave·low·up·base)의 대응은 문서만으로 확정하지 못했다.

## 원작 그림에서 확인한 것
- **암벽오르기 암벽 그림**(주황 갈색 거친 바위 조각): jh-4-cave 대각선 한 줄(오른쪽 아래 동쪽 위 단 쪽), jh-4-low 4곳(오른쪽 위 대각선, 왼쪽 가운데 대각선, 왼쪽 아래 세로 6칸, 오른쪽 세로 4칸). jh-4-up·jh-4-base 에는 없다.
- 위 4곳은 이전 지도에서 "걷는 칸"(jh-4-low 4곳)이거나 막힌 칸(jh-4-cave 대각선)이었다.

## 바꾼 점
| 지도 | 바뀐 것 |
|---|---|
| jh-4-cave | `rockclimb:` 5줄(대각선, 칸은 원래 막힘) 추가: `73,36-73,37` `72,37-72,38` `71,38-71,38` `70,38-70,39` `69,39-69,40` |
| jh-4-low | 암벽 4곳을 막힌 칸으로 바꾸고 `rockclimb:` 9줄: `60,24-60,25` `59,25-59,26` `58,26-58,26` `57,26-57,27` / `8,33-8,33` `9,33-9,34` `10,34-10,35` / `22,51-22,56` / `62,40-62,43` |
| jh-4-up · jh-4-base | 변경 없음(원작 그림과 겹쳐 보아 걷는 칸·계단·사다리가 맞다) |

## 원작과 확인하지 못한 것 (추측 포함)
- jh-4-low 의 **갈색 바닥**과 **청회색 바닥**이 서로 다른 높이인지(암벽오르기로만 이어지는지)는 확정하지 못했다. 지금은 모두 걷는 칸이고 암벽 4곳만 막았다. 갈색 바닥에만 있는 줍기 물건(예: mortar-low-… 중 일부)이 암벽오르기 기술 전까지 닿는지는 `validateMap` 의 둘레 이음(표시용)으로 "닿는 것으로 본다".
- 황토색 큰 면(바위 덩어리)은 계단·사다리가 없어 막힘으로 둔 이전 판정을 유지. Bulbapedia 는 몇몇 "platform" 위에 아이템이 있다고 하나(Strength/Surf 필요) 어느 면인지 그림과 맞춰 보지 못했다.
- 얇은 선(조금 튀어나온 턱) 방향: jh-4-up 은 이전 작업이 넣은 턱 61칸, jh-4-low 22칸을 믿고 손대지 않았다.
- 몰타르 입구 방 큰 아치 셋·빛 넷의 도착 짝은 변경 없음(이전 테스트가 왕복을 확인).
- 몰타르산 입구 방의 **대각선 한 줄이 암벽오르기인지** 원작 그림만 보고 판단했다(주황 갈색 조각이 같은 모양으로 jh-4-low 에도 있음).

## 추가 점검 (2026-12-10, 사용자 스크린샷 기준 정정)
연갈색 평평한 바위 윗면은 막힌 칸이 기본이다. 걷는 칸 중 연갈색 윗면 색이 큰 칸을 다시 훑어 유니온 4장·몰타르 4장·어둠 2장에서 남은 것이 없음을 확인했다(남은 둘은 jh-4-low 의 빛 출구 칸 19,64·41,64). jh-4-base (38,19) 한 칸만 윗면이라 막았다. 근거 문서(위에 아이템)와 올라가는 계단이 함께 확인된 윗면은 없다.
