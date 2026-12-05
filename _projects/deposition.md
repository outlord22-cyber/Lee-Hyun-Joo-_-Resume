---
title: Deposition
display_title: Plasma Deposition | CNT 표면의 Si 성장 제어
gas: SiH₄ / H₂ Plasma · Ar Carrier
period: 2026.02.01 ~ 2026.08.01
order: 3
summary:
- SiH₄ 단독 조건에서 나타난 과도한 Si 성장과 응집을 줄이기 위해 H₂ 희석비와 공정 압력을 조정했습니다.
- 0.300 Torr, SiH₄:H₂ = 1:15 조건에서 CNT 표면에 Si를 증착했습니다. TEM 관찰 결과, 약 2–3 nm 크기의 Si 결절이 표면에 분산되어 있었습니다.
steps:
- heading: CNT 표면 형상과 선정 공정 조건
  anchor: growth-result
  image: /media/deposition.png
  caption: 회수한 분말의 CNT 표면을 관찰한 SEM 이미지
  measurements:
  - label: 공정 압력
    value: 0.300 Torr
  - label: SiH₄ 대 H₂ 유량비
    value: "1:15"
  - label: Ar Carrier 유량
    value: 10 slm
  - label: TEM 관찰 결과
    value: CNT 외부 표면에 약 2–3 nm 크기의 Si 결절이 분산 성장
- heading: OES로 확인한 Plasma 안정화 구간과 Si 계열 발광 변화
  anchor: oes-monitoring
  text: PPS 출구와 분말 회수 Trap 사이의 OES 포트에서 분광기의 전체 측정 파장 범위를 스캔했습니다. 주요 피크를 선정한 뒤, 시간에 따른 발광 세기 변화를 비교해 증착 중 Plasma가 안정되는 구간을 찾았습니다.
  points:
  - 방전 상태 · 750.5, 763.5, 707 nm에서 관측한 Ar I 인접 피크와 656.6 nm의 Hα 인접 피크를 추적해 발광 변동이 잦아드는 구간을 확인했습니다.
  - SiH₄ 분해와 CNT 유입 · 251.1 nm 피크를 원자 Si 발광 후보로 추적했습니다. CNT 투입 시 관찰한 신호 변화를 SiH₄ 분해 상태와 CNT의 반응부 유입을 살피는 간접 지표로 활용했습니다.
  - SiH 라디칼 · SiH 발광 세기를 Ar 기준 발광 세기로 나눈 비율(SiH/Ar_acti)이 서서히 상승한 뒤 일정해지는 구간을 확인했습니다. 이를 통해 SiH₄ 공급 중 SiH 상대 발광이 안정되는 시점을 구분했습니다.
  - 증착 종료점(EPD) · 현재 확보한 지표는 발광의 안정화 시점입니다. 이를 증착 종료 기준으로 쓰려면 반복 공정에서 신호 변화가 목표한 CNT 표면의 Si 성장 상태와 일치하는지 검증해야 합니다.
  image: /media/deposition-oes-tall.png
  mobile_image: /media/deposition-oes-tall-mobile.png
  image_alt: Five observed OES peaks and the qualitative rise and plateau of the SiH/Ar_acti emission ratio.
- heading: 연속 피복에서 국소 성장으로
  text: 처음에는 CNT 내부의 1–2 nm 기공을 Si로 채우는 방안을 검토했습니다. 기공보다 목표 입자가 커서 성장 위치를 외부 표면으로 옮겼습니다. SiH₄만 공급했을 때는 Si가 과도하게 성장·응집하며 표면을 넓게 덮는 경향을 보였습니다. 목표는 CNT 줄기를 따라 수 nm 크기의 Si 결절이 서로 떨어져 자라는 형상이었습니다.
- heading: H₂ 희석비와 공정 압력 조정
  text: SiH₄에 H₂를 희석하고 유량비와 압력을 조절하면서 CNT 표면의 피복 및 응집 경향을 비교했습니다. 0.300 Torr, SiH₄:H₂ = 1:15 조건에서 회수한 분말을 TEM으로 관찰해 목표한 결절 형상을 확인했습니다.
- heading: PPS 방전 영역에서의 증착과 하류 계측
  points:
  - 공급과 이송 · NPP PPS에 CNT 분말 공급부를 직접 설계·구축했습니다. Ar을 Carrier Gas로 사용해 CNT를 SiH₄·H₂와 동시에 공급하고, Trap 포집량을 비교해 이송과 체류 조건을 고려한 Ar 유량을 선정했습니다.
  - 표면 반응 · CNT가 PPS 방전 영역을 통과하는 동안 SiH₄ 해리로 생성된 Si 함유 반응종이 CNT 외부 표면의 성장에 기여합니다.
  - 계측과 회수 · PPS 출구와 하부 Trap 사이의 측면 OES 포트로 발광을 관측했습니다. 분말은 배관을 따라 Trap에 포집되며, 회수한 Si/CNT 복합 분말의 적용 대상은 음극재입니다.
  image: /media/pps-si-cnt.gif
  still: /media/pps-si-cnt-still.png
  image_alt: CNT 표면의 Si 성장과 분말 회수 과정을 보여주는 모식도입니다. 보라색은 PPS 방전 영역에서 하류 OES 관측 위치까지 이어지는 Plasma의 영향을 나타냅니다.
  caption: SiH₄ 단독 조건에서의 피복 경향과 H₂ 희석 조건에서의 결절 성장을 비교한 모식도. 아래에는 PPS 내부 반응, OES 관측 위치, 분말 회수 경로를 표시했습니다.
- heading: 공개 특허에서 확인한 PPS 관련 방전 구조
  text: NPP의 배기가스 처리용 Plasma 특허 KR102017811B1에는 페라이트 코어와 1차 권선이 토로이달 방전 채널에 전력을 유도 결합하고, 별도 Ignition 전극이 초기 방전을 돕는 실시예가 있습니다. 프로젝트에 사용한 PPS 모델의 내부 도면은 확인되지 않아 상단 애니메이션에는 분말이 통과하는 방전 영역을 표시했습니다.
references:
- label: NIST · 중성 Si의 251 nm 부근 기준 발광선
  url: https://physics.nist.gov/PhysRefData/Handbook/Tables/silicontable2.htm
- label: NIST · 중성 Ar의 기준 발광선
  url: https://physics.nist.gov/PhysRefData/Handbook/Tables/argontable3_a.htm
- label: NIST · 수소의 기준 발광선
  url: https://physics.nist.gov/PhysRefData/Handbook/Tables/hydrogentable2.htm
- label: NPP 특허 KR102017811B1 · 유도 결합 방전 채널과 초기 Ignition 전극
  url: https://patents.google.com/patent/KR102017811B1/ko
menu_order: 3
---
