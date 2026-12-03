---
title: Deposition
gas: SiH₄ / H₂ Plasma
period: 2026.02.01 ~ 2026.08.01
order: 3
summary:
- PPS 기반 CNT Powder 공급 셋업을 Gas Line과 연동해 직접 설계·구축하고, 하류 Trap 회수 경로 구성
- CNT 내부 1–2 nm 기공 충진에서 CNT 표면의 Si Nodular Growth로 공정 목표 전환
- SiH₄ 단독 조건의 과도한 기상 반응·피복 경향을 검토하고 H₂ 희석과 압력·가스 비율 조정
- 0.300 Torr · SiH₄:H₂ = 1:15 · Ar Carrier 10 slm 조건에서 약 3–4 nm Si Nodular 형성, TEM 관찰
steps:
- heading: PPS에서 Si/CNT 음극재를 만드는 과정
  points:
  - 동시 공급 · Ar을 Carrier Gas로 사용해 CNT 분말을 이송하면서 SiH₄와 H₂를 함께 공급했습니다. Ar 유량으로 분말 이송과 PPS 반응 영역에서의 체류 조건을 조정했습니다.
  - PPS 내부 반응 · CNT가 방전 영역을 통과하는 동안 SiH₄ 해리로 생성된 Si 함유 반응종이 CNT 외부 표면의 Si 성장에 기여합니다. 회수한 분말의 TEM 이미지에서 약 3–4 nm의 Si 결절을 확인했습니다.
  - 하류 계측·회수 · PPS 출구와 Trap 사이에 설치한 OES 포트로 발광을 관찰했습니다. 분말은 같은 배관을 따라 하부 Trap으로 이동해 Si/CNT 음극재로 회수됩니다.
  image: /media/pps-si-cnt.gif
  still: /media/pps-si-cnt-still.png
  caption: NPP PPS를 통과하는 CNT의 표면 증착과 하류 분말 회수. 측면 OES 포트는 PPS 출구와 Trap 사이의 발광을 관측합니다.
- heading: 공정 목표 및 방향 전환
  text: CNT 내부 1–2 nm 기공에 Si를 성장시키는 초기 목표를 검토했으나, 기공 치수와 목표 성장 크기의 물리적 제약을 고려해 CNT 외부 표면에 Si를 국소적으로 분산 성장시키는 Nodular Deposition으로 개발 방향을 변경
- heading: ① Powder 공정 장비 구성
  text: PPS(Plasma Pre-treatment System) 기반 CNT Powder 공급 셋업을 Gas Line과 연계해 직접 설계·구축. CNT를 반응 영역으로 이송하고 처리 후 Powder가 하류 Trap에 포집되도록 공급·회수 경로 구성
- heading: ② 초기 공정 문제 분석
  text: SiH₄ 단독 조건에서 Si의 과도한 성장·응집 및 연속 피복 경향을 확인. 목표로 한 수 nm급 Nodular 구조 형성이 어려워 기상 반응과 표면 성장의 경쟁을 고려한 조건 조정 필요성 도출
- heading: ③ Gas Chemistry 최적화
  text: SiH₄ 단독 공급에서 H₂ 희석 공정으로 전환하고, SiH₄:H₂ 비율과 압력을 조절해 과도한 성장·응집 경향을 완화하면서 CNT 표면의 국소 성장 조건 탐색
- heading: ④ Powder Transport 조건 검토
  text: Ar Carrier 유량을 사용해 Powder 이송 조건을 설정하고, 공정 압력과 가스 조성 변화에 따른 반응 영역 내 체류시간(Residence Time) 및 CNT 표면 증착 형상을 함께 고려해 공정 조건 조정
- heading: ⑤ 선정 공정 조건
  text: 0.300 Torr, SiH₄:H₂ = 1:15, Ar Carrier 10 slm 조건을 중심으로 CNT 표면 Si 성장 형상 평가
- heading: 공정 결과 및 검증
  text: CNT 줄기 표면에 약 3–4 nm 크기의 Si 입자가 Nodular(포도송이형) 형태로 분산 성장한 것을 TEM 이미지로 확인. 공정 목표 전환부터 장비 구성·가스 조건 변경·형상 검증까지 수행
  image: /media/deposition.png
  caption: CNT 표면 관찰 이미지 · 사용자가 제공한 원본 화면에서 발췌
- heading: 공개 특허에서 확인한 PPS 관련 방전 구조
  text: NPP의 배기가스 처리용 Plasma 특허 KR102017811B1에는 페라이트 코어와 1차 권선이 토로이달 방전 채널에 전력을 유도 결합하고, 별도 Ignition 전극이 초기 방전을 돕는 실시예가 있습니다. 프로젝트에 사용한 PPS 모델의 내부 도면은 확인되지 않아 상단 애니메이션에는 분말이 통과하는 방전 영역을 표시했습니다.
references:
- label: NPP 특허 KR102017811B1 · 유도 결합 방전 채널과 초기 Ignition 전극
  url: https://patents.google.com/patent/KR102017811B1/ko
menu_order: 3
---
