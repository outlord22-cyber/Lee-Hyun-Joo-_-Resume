// Original newspaper illustrations. All paths and colours are fixed, never feed HTML.
(() => {
  const ink='#152f42', cream='#fff4d4', yellow='#ffbb42', red='#ed6146';
  const seq=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
  const path=(d,fill,extra='')=>'<path d="'+d+'" fill="'+fill+'" '+extra+'/>';
  const line=(d,color=ink,w=2)=>path(d,'none','stroke="'+color+'" stroke-width="'+w+'" stroke-linecap="round" stroke-linejoin="round"');
  const box=(x,y,w,h,f,r=0)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+f+'" rx="'+r+'"/>';
  const disc=(x,y,r,f)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+f+'"/>';
  const g=(transform,shapes)=>'<g transform="'+transform+'">'+shapes+'</g>';
  const bank=path('M65 48 120 17 175 48v7H65Z',ink)+path('M77 47 120 24 163 47Z',cream)+disc(120,37,6,yellow)+
    box(70,55,100,45,'#3e6375')+seq(6,i=>box(74+16*i,55,10,43,cream)+box(80+16*i,55,4,43,'#dfac7a'))+box(64,97,112,7,ink)+box(60,104,120,6,cream);
  const coin=(x,y)=>disc(x,y,21,ink)+disc(x,y-2,19,yellow)+disc(x,y-2,15,'#e3902e')+disc(x+1,y-1,14,'#ffda73')+line('M'+(x-10)+' '+(y-10)+'l5 18 5-13 5 13 5-18m-21 8h22',ink,2.7);
  const tower=(x,y,f)=>g('translate('+x+' '+y+')',box(0,0,32,100,f)+path('M32 0l11 9v91H32Z',ink)+seq(6,i=>box(3,6+i*13,24,6,ink)+box(6,6+i*13,4,6,cream)+box(17,6+i*13,8,6,i%2?yellow:'#8eb7c3')));
  const blocks=tower(48,60,'#87ada5')+tower(161,45,'#b67461')+tower(81,24,cream)+tower(124,53,'#e8976f')+path('M37 119v-12l10-18 9 18v12m112 0v-15l10-24 12 24v15',ink);
  const globe=disc(120,61,48,ink)+disc(120,60,45,'#39839a')+
    line('M75 60h90M82 37q36 9 76 0M82 83q36-9 76 0M120 15c-34 12-34 78 0 90 34-12 34-78 0-90V15','#b1e5cc',1.4)+
    path('M78 45l14-19 20-9 9 8-13 12-9 2 10 16-13 7-11-5zM105 63l16 4 7 9-16 22-5-12-6-9zM126 33l14-12 18 14-11 18-9-3-4-10-11 3zM132 50l14 4-1 13-9 15-4-16-8-6z',cream)+
    line('M76 57C46 75 44 95 87 87Q143 75 177 45Q202 21 161 31',red,3)+disc(176,45,6,red);
  const data=seq(3,i=>g('translate('+(51+i*47)+' '+(i===1?12:27)+')',path('M0 14 22 1 46 11 46 95 23 107 0 95Z',ink)+path('M0 14 22 1 46 11 23 24Z','#6c9fac')+path('M0 14 23 24V107L0 95Z','#385571')+
   seq(6,n=>line('M26 '+(29+n*12)+'l16-9','#7bdac6',4)+disc(10,24+n*12,2.6,n%3?yellow:cream))));
  const chip=g('translate(120 60) scale(1 .65) rotate(45)',seq(4,n=>g('rotate('+n*90+')',seq(8,i=>line('M'+(i*11-38)+' -46v-16l-6-6v-15',cream,3))))+box(-49,-48,100,100,ink,7)+box(-47,-54,96,96,'#26526e',7)+box(-35,-42,72,72,'#7fd5cc',4)+box(-28,-35,58,58,ink,4)+seq(4,i=>box(i*13-23,-30,10,46,i===1?yellow:'#5c9eab')));
  const paper=g('rotate(-9 114 64)',box(74,18,95,102,ink,4)+box(69,14,94,108,cream,4)+box(79,26,42,8,ink)+seq(4,i=>box(79,43+i*10,68-i%2*9,3,'#81949d'))+box(79,87,26,6,red));
  const court=paper+g('rotate(28 126 62)',box(102,55,98,12,ink,6)+box(122,57,76,4,'#bd6740',4)+box(89,33,35,58,ink,4)+box(93,37,27,48,'#a75137',2)+box(94,47,25,23,yellow)+box(84,28,44,11,ink,3)+box(84,81,44,11,ink,3))+box(47,104,79,10,ink,5)+box(53,98,67,9,'#b7613e',4);
  const civic=bank+line('M120 21V5',ink,2)+path('M121 5h24l-6 5 6 6h-24z',red);
  const power=path('M27 108V76l31-15v12l31-16v51zm65 0V81l30-18v45',ink)+box(35,85,48,9,cream)+seq(5,i=>box(37+i*10,85,3,9,'#698787'))+
    path('M51 65l3-34h13l4 31M81 60l3-41h14l3 58',ink)+line('M55 39h12m17-10h14m-14 8h14',red,5)+
    line('M130 109 160 13l30 96m-52-16 40-28h-37l42 28zM119 66h81m-75-19h70m-62-15h54m-38 14 28 20h-35l28-20z',ink,3)+
    line('M0 18Q84 52 133 32M187 32Q220 44 244 15M0 37Q81 57 125 47m70 0q35 4 48-18',ink,1.6)+path('M164 34l-21 33h14l-5 25 24-37h-16l10-21',yellow);
  const people=seq(5,i=>g('translate('+(44+38*i)+' '+(i===2?64:i%2?72:81)+')',disc(0,0,12,ink)+box(-16,12,32,53,i%2?'#477584':ink,12)))+
    g('rotate(-17 125 45)',box(102,48,13,30,ink,3)+box(71,31,64,26,ink,9)+path('M93 32l58-19v63L93 56Z',red)+box(147,11,10,67,ink,5)+box(90,30,8,29,cream))+line('M174 18l12-8m-9 19 19-3m-20 14 15 5',ink,3);
  const house=path('M48 65 120 10l72 55v4h-13v43H61V69H48Z',ink)+path('M66 61 120 22l53 39v51H66Z',cream)+path('M119 58c-17-20-39 4 0 28 39-24 18-48 0-28',red)+box(116,92,7,20,ink);
  const safe=path('M120 10 162 25v32q0 28-42 53-42-25-42-53V25Z',ink)+path('M120 17 155 30v30q0 21-35 42-35-21-35-42V30Z','#42817e')+line('M104 55V41a16 16 0 0 1 32 0v14',cream,6)+box(96,50,48,31,yellow,6)+disc(120,62,5,ink)+box(118,62,4,11,ink);
  const safety=path('M62 99V74a58 58 0 0 1 116 0v25Z',ink)+path('M67 91V73a53 53 0 0 1 106 0v18Z',yellow)+box(106,12,28,66,ink,7)+box(110,15,20,64,'#f79525',5)+box(51,80,138,18,ink,8)+box(55,84,130,8,cream,5)+line('M120 34v20',cream,5)+disc(120,65,3,cream);
  const book=path('M44 28q49-5 76 14 27-19 76-14v73q-50-4-76 12-26-16-76-12Z',ink)+path('M51 15q43-2 69 17 26-19 69-17v78q-44-2-69 15-25-17-69-15Z',cream)+line('M120 33v74',ink,3)+seq(5,i=>line('M61 '+(32+i*12)+'q24-1 47 10m24 0q23-11 47-10','#608487',2.4))+path('M145 19l14-3v55l-7-5-7 8Z',red);
  const finance=bank+coin(59,86)+coin(175,87);
  const display={finance,globe,chip,court,civic,power,people,house,safe,safety,book,blocks,data};
  const themes={
    finance:['#f7d699','#eea165'],globe:['#a4d3dc','#72a8b6'],chip:['#91c3d8','#427290'],court:['#e8bcad','#cd856c'],civic:['#b0c5e2','#8792bd'],power:['#ffcc82','#e97750'],people:['#efbca6','#d67c62'],house:['#f7d9ae','#dfa268'],safe:['#9bd6bf','#5eaaa1'],safety:['#b0c2c8','#6e858f'],book:['#f6d991','#d4aa62'],blocks:['#a6d2cf','#6e97a7'],data:['#a2dfd2','#539e9b']};
  const rules=[[/데이터\s*센터|클라우드/,'data'],[/반도체|마이크론|메모리|인공지능|하이닉스|삼성전자|HBM|AI\b/i,'chip'],[/발전소|전력|발전|송전|공장|산업단지|에너지/,'power'],[/주택|월세|부동산|아파트|분양|집값|지역개발/,'blocks'],[/육아|휴직|가정|출산|아이돌봄|가족/,'house'],[/학생총회|시위|집회|규탄|파업/,'people'],[/보안|개인정보|해킹|유출/,'safe'],[/위험물|고립|재난|붕괴|화재|실종|사고|구조대|안전/,'safety'],[/판결|대법|헌재|위증|법원|기소|영장|형량|재판|선고|유죄|무죄/,'court'],[/회담|국제|정상|협상|페루|미중|무역|협정|EU |유엔|국가간/,'globe'],[/도서|교육|학비|학기|과정|수능|장학|학교|대학/,'book']];
  const defaults={'사회':'blocks','정치':'civic','경제':'finance','산업·과학':'chip','국제':'globe','생활·문화':'book'};
  window.issueArt=(story,i)=>{
    const id=rules.find(([reg])=>reg.test(story.title))?.[1]||defaults[story.group]||'globe';
    const [top,low]=themes[id];
    return '<svg viewBox="0 0 240 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs><pattern id="dots'+i+'" width="5" height="5" patternUnits="userSpaceOnUse">'+disc(1,1,.8,ink)+'</pattern></defs>'+
      box(0,0,240,120,top)+disc(154,45,38,cream)+
      path('M0 76l38-21 65 24 34-18 34 12 32-21 37 8v60H0Z',low)+
      path('M0 35h60l-12-4H23L9 28H0Zm183 10h57v-7h-17l-6 3h-24z',cream)+
      '<g opacity=".21">'+box(0,66,240,56,'url(#dots'+i+')')+'</g>'+
      path('M0 110l60-15 61 7 83-11 36 10v21H0Z',low)+
      line('M20 24q5-1 8 3 2-5 7-5m6-6q4-1 6 2 2-3 6-3',ink,1.35)+
      display[id]+path('M0 108l47 3 46-1 57-1 53-4 37 3v12H0Z',ink)+line('M36 114h45m71 1h60',low,1.6)+'</svg>';
  };
})();
