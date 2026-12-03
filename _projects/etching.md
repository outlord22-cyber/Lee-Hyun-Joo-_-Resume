---
title: Etching
gas: NF₃ / N₂ / O₂ Plasma
period: 2026.07.20 ~ 2026.08.31
order: 1
summary:
- 외부 Ion Bias 없이 F Radical을 이용한 Glass Laser Micro-crack 영역의 선택적 TGV 식각
- Etch Stop이 발생하지 않는 NF₃ 유량을 선정하고, Top 개구부 약 50 μm를 목표로 Recipe 최적화
- Hole 내부 Particle에 의한 Etch Stop을 방지하도록 N₂ Blow 도입; Blow 효과의 포화 시간과 과식각·Etch Stop을 고려한 Etch 시간을 각각 평가
- ARDE 및 Tapering 완화를 목표로 NF₃ 유량을 1.5 → 3 slm으로 단계적 증량해 500 μm Glass 관통 구현
steps:
- heading: Glass 양면 식각과 N₂ Blow
  points:
  - 시편 배치 · 300 mm Chuck 중앙에 4인치 Wafer를 놓고, Wafer 위의 절연체로 정사각형 Glass를 받쳐 하부에도 가스가 접근할 수 있는 간격을 확보했습니다.
  - Etch 5 s · 외부 Ion Bias 없이 Remote Plasma에서 공급한 F 라디칼이 Glass 양면의 레이저 미세균열을 따라 반응합니다. Glass의 SiO₂ 성분이 불소화되면 휘발성 SiF₄로 빠져나갈 수 있습니다.
  - N₂ Blow 10 s · N₂ 흐름으로 Hole 내부의 잔류 Particle 배출을 유도했습니다. 방전을 유지한 채 Etch–Blow를 40회 반복하고 NF₃ 유량을 1.5에서 3 slm까지 단계적으로 높여 500 μm Glass를 양면 관통했습니다.
  image: /media/tgv-etch-blow.gif
  still: /media/tgv-etch-blow-still.png
  caption: 절연체로 띄운 Glass의 양면 식각과 N₂ Blow. 단면은 1·20·40번째 Cycle을 골라 식각 진행을 개념적으로 보여줍니다.
- heading: 공정 목표
  text: Glass의 Laser Micro-crack 영역을 외부 Ion Bias 없이 Remote Plasma에서 생성한 F Radical의 화학 반응으로 선택 식각하는 TGV Recipe 개발
- heading: ① NF₃ 유량 선정
  text: NF₃ 공급량에 따른 식각 진행 여부와 Etch Stop 발생 조건을 평가해, 식각이 중단되지 않는 초기 유량 범위 선정
- heading: ② 목표 Hole 형상 및 ARDE 고려
  text: Top 개구부 약 50 μm를 목표로 Recipe를 조정하고, Hole 깊이 증가에 따른 반응종 전달 제한과 Etch Rate 저하(ARDE / RIE Lag)를 공정 최적화 인자로 고려
- heading: ③ Particle에 의한 Etch Stop 대응
  text: 식각 중 Particle이 좁은 Hole 내부로 유입·잔류해 Etch Stop을 유발하는 문제를 방지하기 위해 NF₃ Etch와 N₂ Blow를 교대로 반복하는 Gas-pulsed Sequence 구성. N₂ Blow는 Hole 내부 Particle 배출을 목적으로 적용
- heading: ④ Etch / Blow 시간 최적화
  text: N₂ Blow 시간별 제거 효과를 평가해 효과가 포화되는 시점을 확인한 뒤 Blow Time을 10 s로 설정. Radical 중심 식각에서는 Etch Time이 과도하면 과식각 또는 Etch Stop이 발생할 수 있어, 시간 조건별 결과를 검토해 Etch Time을 5 s로 선정
- heading: ⑤ Tapering 완화를 위한 NF₃ Flow-Ramping
  text: 식각 깊이 증가로 Hole 하부에 도달하는 유효 F Radical 공급이 제한되는 점을 고려해 NF₃ 유량을 1.5 → 3 slm으로 단계적으로 증가. 깊이에 따른 식각 진행 둔화를 보상하도록 Recipe 변경
- heading: 공정 조건 및 결과
  anchor: tgv-etch-result
  text: 400 kHz Plasma 방전을 연속 유지하면서 Etch 5 s → N₂ Blow 10 s를 1 Cycle로 하여 총 40 Cycle 적용. Source–Substrate 거리 15 cm, 200℃ 조건에서 500 μm 두께 Glass 양면 관통, Top 개구부 약 50 μm의 모래시계형 Profile 구현. 정상 영역 대비 식각 선택비 약 5.5:1 (식각률 비)
  image: /media/etching.png
  caption: Glass TGV Profile · 사용자가 제공한 원본 화면의 도식
- heading: Chamber 특성 정립 및 Etch 평가 표준화
  anchor: etch-evaluation
  text: 2024.02.01–2024.03.02 · 4인치 SiO₂ Wafer로 장비 자체의 위치별 식각 편차를 파악하고, 서로 다른 Plasma Source를 같은 기준으로 비교하는 평가 절차를 만들었습니다.
  points:
  - 평가 설계 · Plasma Source 3종과 NF₃ 유량 1–8 slm 조건에서 90회 이상 식각 평가를 수행했습니다.
  - 계측과 분석 · Ellipsometer로 Wafer의 같은 12개 지점에서 식각 전후 SiO₂ 막 두께를 측정했습니다. 위치별 Etch Rate와 Uniformity를 비교해 배기구 쪽의 편차를 확인하고, 이를 Chamber 고유 특성으로 기록했습니다.
  - 조건 관리 · Seasoning/Aging과 Dummy Wafer로 Chamber 벽의 상태를 관리하고, 압력·온도·전력·가스 조건을 통일했습니다.
  - 표준화 · Wafer 장착, Dry Cleaning, 두께 측정 위치와 데이터 기록 방법을 SOP로 작성·배포해 작업자와 장비 간 비교 기준을 맞췄습니다.
  - 결과 · 반복 평가에서 식각 전후 두께 기준 편차를 ±100 Å 범위로 관리하고, 공정 조건에 따른 변화와 Chamber의 위치별 편차를 구분할 수 있게 했습니다.
menu_order: 2
---
