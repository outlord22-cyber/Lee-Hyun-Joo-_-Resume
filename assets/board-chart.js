const won = n => new Intl.NumberFormat("ko-KR").format(n) + "원";
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}

const palette=["#276756","#a95b43","#5577a3","#a97a27","#876b9e","#628884"];
const pct=(amount,total)=>(100*amount/total).toFixed(1)+"%";
function legendRow(name,amount,color,total=0) {
  const row=el("li"),line=el("div",undefined,"rank-top"),label=el("span"),dot=el("i",undefined,"dot");
  dot.style.background=color;label.append(dot,document.createTextNode(name));
  line.append(label,el("strong",won(amount)+(total?" · "+pct(amount,total):"")));row.append(line);return row;
}
function ring(node,parts,caption,center,enabled=true) {
  const total=parts.reduce((n,p)=>n+p.amount,0);
  node.hidden=!enabled || total<=0 || parts.some(p=>p.amount<0);
  node.replaceChildren();
  if (node.hidden) return;
  let pos=0;
  const stops=parts.filter(p=>p.amount>0).map(p=>{
    const start=pos;pos+=100*p.amount/total;return p.color+" "+start+"% "+pos+"%";
  });
  node.style.background="conic-gradient("+stops.join(",")+")";
  const hole=el("span",undefined,"ring-hole");
  hole.append(el("small",caption),el("strong",center));node.append(hole);
}

export { el, legendRow, palette, pct, ring, won };
