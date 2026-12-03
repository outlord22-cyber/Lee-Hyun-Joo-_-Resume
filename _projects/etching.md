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
  text: 400 kHz Plasma 방전을 연속 유지하면서 Etch 5 s → N₂ Blow 10 s를 1 Cycle로 하여 총 40 Cycle 적용. Source–Substrate 거리 15 cm, 200℃ 조건에서 500 μm 두께 Glass 양면 관통, Top 개구부 약 50 μm의 모래시계형 Profile 구현. 정상 영역 대비 식각 선택비 약 5.5:1 (식각률 비)
  image: /media/etching.png
  caption: Glass TGV Profile · 사용자가 제공한 원본 화면의 도식
menu_order: 2
---
