# 0.10.0.0 시간대 테마

2026-11-30 준비. 기존 비공개 테스터 플라이트(`Mini Workstation Hub - Private Test`)용 업데이트입니다.

## 바뀐 점

- 네온 테마와 테마 전환 메뉴·버튼을 없앴습니다. 기본 녹색은 그대로 두고, PC 시각을 따라 아침엔 금빛, 밤엔 푸른빛이 창 바탕에 아주 옅게 섞입니다(창 바탕 약 3~6%, 머리 줄 약 10~20%). 05·07·…·03시가 기준점이고 그 사이는 천천히 이어집니다.
- 여섯 창을 가로지르는 느린 빛 한 줄기, 창 가장자리를 도는 옅은 빛, 천천히 떠오르는 작은 빛 입자, 밤의 별빛이 들어갑니다. 초당 20프레임으로 제한하고, 창이 가려지면 멈추며, Windows의 애니메이션 줄이기 설정을 따릅니다.
- 제목 표시줄과 창 테두리 색이 시각을 따라 바뀝니다. 매크로 패드만 `· Mini Workstation Hub`를 유지하고, 나머지 창 제목에는 시간대 이모지와 보조 위젯의 현재 날씨 이모지·기온이 붙습니다.
- 예전 설정 파일의 `neon` 값은 녹색으로 읽습니다. 데이터 삭제나 이전이 필요 없습니다.

## 심사 참고

Private testing update for the existing full-trust x64 desktop app. No new capabilities, permissions, services or network endpoints. The neon theme option was removed; window colours now follow the local clock with a subtle tint and low-frame-rate ambient animation that respects the Windows "reduce animations" setting. Window titles show a time-of-day emoji and, when the user has chosen a city in the widget panel, the current weather from the existing Open-Meteo forecast. First-run and window/menu verification need no account or device. Privacy notice: https://github.com/feed-mina/Workstation_Hub/blob/main/docs/privacy.md
