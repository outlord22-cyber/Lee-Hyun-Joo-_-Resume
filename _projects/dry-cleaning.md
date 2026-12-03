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
  caption: 뉴파워프라즈마의 공개 특허에 기초해 단순화한 구조입니다. 민트색 점은 중성 F 원자, 챔버 오른쪽의 황색 층은 Si 잔류막입니다. 입자 수와 이동 속도는 정성적으로 표현했습니다.
- heading: NF₃ 분해율과 챔버 세정률을 따로 보는 이유
  text: |-
    소스에서 | RF 전류가 1차 권선에 흐르면 페라이트 코어의 자속이 변하고, 폐루프 방전관을 따라 전기장이 유도됩니다. 이 전기장에서 에너지를 얻은 전자가 NF₃와 충돌해 F 원자를 만듭니다. 대표적인 해리 경로는 e⁻ + NF₃ → e⁻ + NF₂ + F입니다.
    전달관에서 | 전력 결합 영역을 벗어나면 벽에서의 중성화와 재결합으로 하전입자가 감소합니다. 잔류 이온의 양은 압력과 수송 거리 등에 따라 달라집니다. 중성 F 원자도 일부는 벽에서 F₂로 재결합하므로, 입구의 NF₃ 분해율만으로 벽면에 도달하는 F 플럭스를 알 수 없습니다.
    챔버 벽에서 | 표면에 도달한 F가 Si와 반응해 휘발성 SiF₄를 형성하고, 생성물은 배기로 빠져나갑니다. Si(s) + 4F → SiF₄(g)는 여러 표면 반응을 합친 총괄식입니다. SiO₂나 SiNₓ 잔류막은 막 조성과 가스 조성에 따라 제거 경로가 달라집니다.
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
