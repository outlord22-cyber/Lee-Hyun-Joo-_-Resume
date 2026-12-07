export const kinds={expense:"생활비 지출",income:"수입",saving:"저축 납입",invest:"투자 매수",repay:"대출 원금 상환",interest:"대출 이자",borrow:"대출 실행"};
export const kindOf=e=>e.kind||"expense";
export const isSpending=e=>["expense","interest"].includes(kindOf(e));
export function beyond(date,end,entry,loaded=0){
 return !end || date>end || (date===end && !!entry.kind && entry.createdAt>loaded);
}
export function projectPositions(base,entries) {
 const input=base||{asOf:"",investments:[],loans:[]};
 const investments=input.investments.map(x=>({...x})),loans=input.loans.map(x=>({...x}));
 let asOf=input.asOf;
 for(const e of [...entries].sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt-b.createdAt)){
   if(!beyond(e.date,input.asOf,e,input.loadedAt))continue;
   if(e.kind==="invest"){
     let h=investments.find(x=>x.name===e.account);
     if(!h){h={name:e.account,cost:0,value:0};investments.push(h);}
     h.cost+=e.amount;h.value+=e.amount;
   }else if(e.kind==="borrow"||e.kind==="repay"){
     let matches=loans.filter(l=>l.name===e.account);
     if(!matches.length && e.kind==="borrow"){
       const loan={name:e.account,group:"가계부",balance:0,rate:0,rateUnknown:true,maturity:null};
       loans.push(loan);matches=[loan];
     }
     if(!matches.length)continue;
     let rest=e.amount;
     if(e.kind==="borrow")matches[0].balance+=rest;
     else for(const l of matches){const used=Math.min(l.balance,rest);l.balance-=used;rest-=used;}
   }else continue;
   if(e.date>asOf)asOf=e.date;
 }
 return base||asOf?{...input,asOf,baseAsOf:input.asOf,investments,loans}:null;
}
export function projectAssets(base,entries){
 if(!base)return null;
 const out={...base,accounts:base.accounts.map(a=>({...a})),deposits:base.deposits.map(d=>({...d})),investment:{...base.investment}};
 let latest=base.asOf,cashDelta=0,loanPrincipal=0;const delta=(amt,day)=>{cashDelta+=amt;if(day>latest)latest=day;};
 for(const e of entries){
   if(beyond(e.date,base.asOf,e,base.loadedAt)){
     delta(["income","borrow"].includes(e.kind)?e.amount:-e.amount,e.date);
     if(e.kind==="borrow")loanPrincipal+=e.amount;
     if(e.kind==="repay")loanPrincipal-=e.amount;
     if(e.kind==="saving"){
       let a=out.accounts.find(a=>a.name===e.account);
       if(!a){a={name:e.account,balance:0};out.accounts.push(a);}a.balance+=e.amount;
       const month=e.date.slice(0,7);let d=out.deposits.find(d=>d.month===month);
       if(!d){d={month,installment:0,subscription:0};out.deposits.push(d);}
       d[e.account.includes("청약")?"subscription":"installment"]+=e.amount;
     }
     if(e.kind==="invest"){out.investment.cost+=e.amount;out.investment.value+=e.amount;}
   }
   for(const r of e.reimbursements||[]){
     if(beyond(r.date,base.asOf,{...e,createdAt:r.recordedAt||e.createdAt},base.loadedAt))delta(r.amount,r.date);
   }
 }
 out.cash+=cashDelta;out.loanPrincipal=loanPrincipal;out.asOf=latest;out.baseAsOf=base.asOf;
 out.deposits.sort((a,b)=>a.month.localeCompare(b.month));return out;
}
