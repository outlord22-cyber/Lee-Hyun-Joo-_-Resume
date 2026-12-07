const won = value => Math.round(value).toLocaleString("ko-KR") + "원";
const monthLabel = key => Number(key.slice(5)) + "월";
const rangeLabel = keys => keys.length === 1 ? monthLabel(keys[0]) : monthLabel(keys[0]) + "~" + monthLabel(keys.at(-1));
const keyFor = row => row.category + " · " + row.detail;

function monthlyAverage(records, periods, key) {
  const periodSet = new Set(periods);
  const matching = records.filter(row => periodSet.has(row.month) && keyFor(row) === key);
  return {
    amount: matching.reduce((n,row) => n + row.amount, 0) / periods.length,
    count: matching.reduce((n,row) => n + row.count, 0),
    active: new Set(matching.filter(row => row.count > 0).map(row => row.month)).size
  };
}

export function spendingAdvice(allRows, selected, completeMonths, chosenMonth, bucketOf) {
  const flexible = allRows.filter(row => bucketOf(row) === "flex");
  const end = chosenMonth || completeMonths.at(-1);
  const dates = completeMonths.filter(p => p <= end);
  const span = chosenMonth ? 1 : 3;
  if ((!chosenMonth || dates.includes(chosenMonth)) && dates.length >= span + 3) {
    const recent = dates.slice(-span), older = dates.slice(0,-span);
    let best;
    for (const label of new Set(flexible.map(keyFor))) {
      const now = monthlyAverage(flexible,recent,label), past = monthlyAverage(flexible,older,label);
      const delta = now.amount - past.amount;
      if (past.active < 2 || now.active < span || now.count < 3 || past.amount <= 0 || delta <= 0) continue;
      if (!best || delta > best.delta) best = {label, now, past, delta};
    }
    if (best) {
      const {label, now, past, delta} = best;
      const name = label.split(" · ").at(-1);
      return {
        title:name + " 지출의 증가세부터 점검해봐.",
        evidence:rangeLabel(older) + " 월평균 " + won(past.amount) + "에서 " + rangeLabel(recent) +
          (span > 1 ? " 월평균 " : " ") + won(now.amount) + "으로 " + Math.round(delta / past.amount * 100) +
          "% 늘었어. 반복해서 발생한 조정 가능 항목 중 월평균 증가액이 가장 커.",
        action:name === "배달" ? "지난 기간 수준을 기준으로, 한 달 배달 예산을 약 " + Math.round(past.amount/10000) +
          "만 원으로 잡아봐. 최근 평균과의 차이는 월 " + won(delta) + "이야." :
          "다음 한 달은 이 항목의 결제 횟수와 한도를 정하고, 지난 기간의 월평균과 비교해봐."
      };
    }
  }
  const totals = new Map();
  for (const r of selected.filter(row => bucketOf(row) === "flex")) {
    const k = r.id.startsWith("m") ? r.category : r.detail;
    const item = totals.get(k) || {amount:0,count:0};
    item.amount += r.amount; item.count += r.count; totals.set(k,item);
  }
  const top = [...totals].filter(([,v]) => v.amount>0 && v.count>=2).sort((a,b)=>b[1].amount-a[1].amount)[0];
  if (!top) return {title:"아직 특정 습관을 지적할 근거가 부족해.",evidence:"반복 결제나 비교할 기간이 더 쌓이면 우선순위를 계산해.",action:"‘확인 필요’에서 용도가 분명한 지출을 먼저 분류해봐."};
  return {title:top[0]+" 결제부터 돌아봐.",evidence:"선택 기간 "+top[1].count+"회 결제, 순지출 "+won(top[1].amount)+
    ". 두 번 이상 결제한 조정 가능 항목 가운데 순지출이 가장 커.",action:"이 중에서 다음 달에도 꼭 유지할 결제가 무엇인지 먼저 골라봐."};
}

const productRules = [
  ["주방도구·부품", /프라이팬|후라이팬|냄비|조리도구|주방도구|주방\s*부품|조리\s*부품|냄비뚜껑|칼날부품|압력솥\s*패킹|실리콘\s*주걱|뒤집개|도마|채칼|칼갈이|쿠킹호일|에어프라이어\s*(부품|바스켓)/i],
  ["세제·청소용품", /세탁세제|주방세제|세제|섬유유연제|표백제|락스|청소포|수세미|클리너|세정제|베이킹소다|욕실청소/i],
  ["화장품·미용", /화장품|립스틱|립틴트|립밤|아이섀도|파운데이션|마스카라|선크림|선쿠션|수분크림|클렌징폼|클렌징오일|토너패드|세럼|스킨로션/i],
  ["반려동물용품", /반려견|반려묘|강아지|고양이|배변패드|고양이모래/i],
  ["생활·위생용품", /두루마리\s*휴지|미용티슈|키친타월|칫솔|치약|치실|물티슈|샴푸|바디워시/i],
  ["식재료·먹거리", /식재료|밀키트|닭가슴살|계란|달걀|양파|대파|두부|고추장|간장|참기름|올리브유|파스타면|즉석밥|삼겹살|식용유/i]
];
export function productGroup(name) {
  const matched=productRules.filter(([,pattern])=>pattern.test(name));
  return matched.length===1 ? matched[0][0] : "품목 확인 필요";
}

// Accept pasted spreadsheet cells or CSV, including quoted amounts with thousands separators.
function fields(line, separator) {
  const parts=[];let text="",quoted=false;
  for (let i=0;i<line.length;i++) {
    const ch=line[i];
    if (ch==='"') {
      if (quoted && line[i+1]==='"') {text+='"';i++;}
      else quoted=!quoted;
    } else if (ch===separator && !quoted) {parts.push(text.trim());text="";}
    else text+=ch;
  }
  if (quoted) throw Error("따옴표 짝을 확인해 주세요.");
  parts.push(text.trim());return parts;
}
function itemDate(raw) {
  const match=raw.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
  if (!match) return null;
  const iso=match[1]+"-"+match[2].padStart(2,"0")+"-"+match[3].padStart(2,"0");
  const date=new Date(iso+"T00:00:00Z");
  return Number.isFinite(+date) && date.toISOString().slice(0,10)===iso ? iso : null;
}
export const orderHeader="주문일,상품명,실결제금액,품목";
export function parseOrders(raw) {
  if (raw.length>500000) throw Error("상품 목록은 50만 자까지 입력할 수 있어요.");
  const lines=raw.replace(/^\uFEFF/,"").split(/\r\n?|\n/).map(v=>v.trim()).filter(Boolean);
  if (!lines.length) return [];
  const separator=lines[0].includes("\t")?"\t":",";
  const orders=[];let magnitude=0;
  for (const [i,line] of lines.entries()) {
    const cells=fields(line,separator);
    if (i===0 && ["주문일","날짜","거래일"].includes(cells[0])) {
      if (cells[1]!=="상품명" || !["실결제금액","금액","상품별 실결제금액"].includes(cells[2]) ||
          cells.length<3 || cells.length>4 || (cells.length===4 && cells[3]!=="품목")) throw Error("표의 열 순서는 주문일, 상품명, 실결제금액, 품목이에요.");
      continue;
    }
    const [day,name="",rawAmount="",manualGroup=""]=cells;
    const date=itemDate(day),number=rawAmount.replace(/\s*원$/,"");
    const amount=Number(number.replaceAll(",",""));
    if (!date || !name || name.length>250 || cells.length<3 || cells.length>4 || manualGroup.length>60 || /^[-\d,.]+$/.test(manualGroup) ||
        !/^-?(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(number) || !Number.isSafeInteger(amount) || Math.abs(amount)>1e12)
      throw Error((i+1)+"행의 날짜·상품명·금액을 확인해 주세요. 금액의 천 단위 쉼표는 큰따옴표로 감싸거나 생략해 주세요.");
    magnitude+=Math.abs(amount);
    if (!Number.isSafeInteger(magnitude)) throw Error("금액 합계 범위를 확인해 주세요.");
    orders.push({date,name,amount,group:manualGroup || productGroup(name)});
  }
  return orders;
}
