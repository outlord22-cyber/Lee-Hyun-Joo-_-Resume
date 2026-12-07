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
