---
title: Dry Cleaning
gas: NF₃ / O₂ Plasma
period: 2023.12.11 ~ 2024.06.01
order: 2
summary:
- QMS(RGA)·FTIR 교차 검증으로 NF₃ Dissociation을 평가하고, OES 발광 변화는 플라즈마 상태 지표로 활용
- Gas Flow·Pressure·Ar 첨가에 따른 가스 분해 특성 및 발광 신호의 상대 변화를 비교
- Dry Cleaning 성능과 Chamber Wall·Source Coating 손상 가능성을 함께 고려한 공정 조건 설정
steps:
- heading: RPG에서 챔버 벽까지
  text: |-
    원격 플라즈마 발생기(RPG)는 공정 챔버 앞에서 NF₃를 해리해 중성 F 라디칼을 공급합니다. 아래 모식도는 챔버 벽에 남은 실리콘(Si) 막을 예로 들어 가스의 이동과 반응을 보여줍니다.
  image: /media/rpg-dry-cleaning.gif
  still: /media/rpg-dry-cleaning-still.png
- heading: NF3 Cleaning 원리
  points:
  - 점화 · 상부 가스 입구 근처의 점화 전극이 방전을 시작합니다. 그림은 이 전극을 사용하는 특허 실시예를 보여줍니다.
  - 해리 · RF 1차 권선과 페라이트 코어를 통해 유도된 전기장이 폐루프 방전관의 전자를 가열합니다. 전자가 NF₃와 충돌하면 F 라디칼이 생성됩니다.
  - 수송 · 전달관에서 이온은 재결합과 벽 손실로 감소합니다. 중성 F 라디칼 중 일부도 F₂로 재결합하고, 나머지는 챔버에 도달합니다.
  - 세정 · F 라디칼이 챔버 벽의 Si 잔류막과 반응하고, 휘발성 SiF₄가 배기됩니다. 총괄 반응은 Si(s) + 4F → SiF₄(g)입니다.
- heading: 분해 성능 평가
  text: QMS(RGA)와 FTIR을 교차 검증해 NF₃의 Plasma ON/OFF 신호를 비교하고, 동일 측정 조건에서 1 − (NF₃ ON / NF₃ OFF) 지표로 상대 분해율 산출
- heading: 공정 변수 분석
  text: Gas Flow, Pressure, Ar 첨가에 따른 NF₃ 분해 지표 및 OES Emission Trend를 비교. OES는 발광 상태의 보조 지표로 사용하고 Radical 농도의 직접 정량과 구분
- heading: Downstream 전달 검토
  text: Source에서 생성된 F Radical의 Chamber 도달·표면 반응을 고려해 배관 Conductance와 Wall Recombination Loss가 실제 Dry Cleaning 결과에 미치는 영향 분석
- heading: 공정 최적화
  text: 선행 공정 가스와 Chamber 상태를 반영해 Dry Cleaning 시간·유량을 조정하고, 과도한 노출에 따른 Wall/Source Coating 열화·Particle 발생 가능성도 검토
- heading: 문제 재현 및 원인 분리
  text: NF₃ 분해 성능 저하 시 Gas Supply·RF Electrical·Thermal·Coating 요인을 분리 점검하여 반복 평가 가능한 Troubleshooting 절차 정립
- heading: 배기 라인에서 PPS의 역할
  text: 공개 제품 자료에서 PPS(Plasma Pretreatment System)는 공정 챔버와 진공 펌프 사이의 배기 라인에 설치됩니다. PPS는 챔버를 빠져나온 미반응 가스와 부산물을 플라즈마로 처리해 펌프에 쌓이는 부담을 줄이는 용도입니다.
references:
- label: 뉴파워프라즈마 · 세정용 RPG의 용도와 페라이트 코어 소스
  url: https://www.newpower.co.kr/sub/sub_02_01.php
- label: 뉴파워프라즈마 특허 KR101950024B1 · 변압기 결합형 리액터와 1차 권선
  url: https://patents.google.com/patent/KR101950024B1/ko
- label: 미국 특허 US7862681B2 · 그림 3의 상부 점화 전극(370), 가스 입구(340) 및 하부 출구(350)
  url: https://patents.google.com/patent/US7862681B2/en
- label: Microelectronic Engineering (2007) · 뉴파워프라즈마 RPG로 수행한 산화막 식각 및 배기 부산물 분석
  url: https://doi.org/10.1016/j.mee.2006.11.007
- label: Gangoli et al. (2007) · NF₃ 해리와 전달 중 F 원자의 표면·기상 재결합
  url: https://doi.org/10.1088/0022-3727/40/17/020
- label: Huang et al. (2018) · Ar/NF₃/O₂ 원격 플라즈마의 하전입자와 다운스트림 식각 모델
  url: https://doi.org/10.1116/1.5019673
- label: 뉴파워프라즈마 기업분석 (2023), 11쪽 · 배기 라인의 PPS 구성
  url: https://ssl.pstatic.net/imgstock/upload/research/company/1691449294018.pdf#page=11
menu_order: 1
---
