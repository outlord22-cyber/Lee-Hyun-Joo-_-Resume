---
title: Dry Cleaning
gas: NF₃ / O₂ Plasma
period: 기초 평가 2023.12–2024.06 · 고객사 이슈 대응 2025.04–09
order: 2
summary:
- 고객사 환경에서 발생한 세정 불량과 제품 이상을 NPP 평가 장비에서 재현하고 원인을 분리
- S사 Plasma Source의 NF₃ 분해 성능 저하를 RF·온도·표면 상태로 나눠 평가하고 개선안 검증과 재납품까지 담당
- Vacuum Line Conductance 개선을 통해 FTIR·QMS(RGA) 신호의 일관성과 반복 평가 재현성 확인
steps:
- heading: 1. S사 Plasma Source 분해 성능 저하 이슈 해결
  anchor: source-performance
  text: 2025.04.07–2025.09.01 · 고객사 이슈 재현 및 해결
  points:
  - 현상 재현 · S사에서 NF₃ 분해 성능이 낮아진 현상을 NPP 평가 장비에서 재현했습니다. 고객사·유관 부서와 평가 기준을 맞춘 후 전력 전달, 코어 온도, 내부 코팅의 영향을 차례로 분리했습니다.
  - RF 전력 전달 · Generator 출력단의 Octiv Sensor로 임피던스(R ≈ 40 Ω, X ≈ +5 Ω)와 반사전력 비율(약 1.5%)을 측정해 Matching 및 전력 전달 이상 가능성을 점검했습니다.
  - 열 상태 · Ferrite Core에 열전대를 부착해 공정 중 온도를 측정하고, 코어가 관리 범위 안에서 동작하는지 확인했습니다.
  - 내부 표면 · O₂ Passivation 전후의 NF₃ 분해율을 비교했습니다. 처리 후 분해율이 회복된 결과를 RF·온도 측정 결과와 종합해 내부 코팅 열화를 핵심 원인으로 판단했습니다.
  - 개선 및 검증 · 고객 기술 미팅에서 Anodizing에서 PEO로의 코팅 변경안과 Recipe 개선 방향을 제시했습니다. 후속 Etch Rate 평가와 제품 재납품까지 담당했습니다.
- heading: 2. Vacuum Line Conductance 개선
  anchor: vacuum-conductance
  text: 2024.03.01–2024.04.01 · Downstream 계측 신호의 재현성 개선
  points:
  - 현상 · NF₃ 분해 성능을 FTIR과 QMS(RGA)로 비교할 때 계측 위치와 Sampling Line에 따라 신호가 달라졌습니다.
  - 원인 검토 · 길이 100 cm 이상의 1/4″ 배관을 주요 유동 저항 후보로 선정하고 직경·길이·연결부를 검토했습니다. 분자류에서 원형 배관의 Conductance가 D³/L에 비례한다는 관계는 설계 참고값으로 사용했습니다.
  - 개선 결과 · 전달 저항과 벽면에서의 반응종 손실을 줄이는 방향으로 배관 구조를 변경했습니다. 변경 후 FTIR과 QMS 비교 신호의 일관성 및 반복 평가 재현성을 확인했습니다.
- heading: RPG에서 챔버 벽까지
  text: |-
    원격 Plasma 발생기(RPG)는 공정 챔버 앞에서 NF₃를 해리해 중성 F 라디칼을 공급합니다. 상단 모식도는 챔버 벽에 남은 실리콘(Si) 막을 예로 들어 가스의 이동과 반응을 보여줍니다.
  image: /media/rpg-dry-cleaning.gif
  still: /media/rpg-dry-cleaning-still.png
- heading: NF3 Cleaning 원리
  points:
  - Ignition · 상부 RPS 방전관에 가스를 공급하고 방전을 시작합니다.
  - 해리 · RF 1차 권선과 페라이트 코어를 통해 유도된 전기장이 폐루프 방전관의 전자를 가열합니다. 전자가 NF₃와 충돌하면 F 라디칼이 생성됩니다.
  - 수송 · 전달관에서 이온은 재결합과 벽 손실로 감소합니다. 중성 F 라디칼 중 일부도 F₂로 재결합하고, 나머지는 챔버에 도달합니다.
  - 세정 · F 라디칼이 챔버 벽의 Si 잔류막과 반응하고, 휘발성 SiF₄가 배기됩니다. 총괄 반응은 Si(s) + 4F → SiF₄(g)입니다.
- heading: 분해 성능 평가
  text: QMS(RGA)와 FTIR을 교차 검증해 NF₃의 Plasma ON/OFF 신호를 비교하고, 동일 측정 조건에서 1 − (NF₃ ON / NF₃ OFF) 지표로 상대 분해율 산출
- heading: 공정 변수 분석
  text: Gas Flow, Pressure, Ar 첨가에 따른 NF₃ 분해 지표 및 OES Emission Trend를 비교. OES는 발광 상태의 보조 지표로 사용하고 Radical 농도의 직접 정량과 구분
- heading: 공정 최적화
  text: 선행 공정 가스와 Chamber 상태를 반영해 Dry Cleaning 시간·유량을 조정하고, 과도한 노출에 따른 Wall/Source Coating 열화·Particle 발생 가능성도 검토
- heading: 배기 라인에서 PPS의 역할
  text: 공개 제품 자료에서 PPS(Plasma Pretreatment System)는 공정 챔버와 진공 펌프 사이의 배기 라인에 설치됩니다. PPS는 챔버를 빠져나온 미반응 가스와 부산물을 Plasma로 처리해 펌프에 쌓이는 부담을 줄이는 용도입니다.
references:
- label: NPP · 세정용 RPG의 용도와 페라이트 코어 소스
  url: https://www.newpower.co.kr/sub/sub_02_01.php
- label: NPP 특허 KR101950024B1 · 변압기 결합형 리액터와 1차 권선
  url: https://patents.google.com/patent/KR101950024B1/ko
- label: 미국 특허 US7862681B2 · 그림 3의 리액터와 가스 유입·배출 구조
  url: https://patents.google.com/patent/US7862681B2/en
- label: Microelectronic Engineering (2007) · NPP RPG로 수행한 산화막 식각 및 배기 부산물 분석
  url: https://doi.org/10.1016/j.mee.2006.11.007
- label: Gangoli et al. (2007) · NF₃ 해리와 전달 중 F 원자의 표면·기상 재결합
  url: https://doi.org/10.1088/0022-3727/40/17/020
- label: Huang et al. (2018) · Ar/NF₃/O₂ 원격 Plasma의 하전입자와 다운스트림 식각 모델
  url: https://doi.org/10.1116/1.5019673
- label: NPP 기업분석 (2023), 11쪽 · 배기 라인의 PPS 구성
  url: https://ssl.pstatic.net/imgstock/upload/research/company/1691449294018.pdf#page=11
menu_order: 1
---
