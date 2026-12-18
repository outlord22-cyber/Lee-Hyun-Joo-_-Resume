(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const tags=['정치','경제','사회','국제','산업·과학','생활·문화'];
  const select=$('days'),list=$('stories'),topics=$('topics'),notice=$('state');
  const dayKey=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const dateName=key=>{
    const d=new Date(key+'T00:00:00Z');
    return d.getUTCFullYear()+'년 '+(d.getUTCMonth()+1)+'월 '+d.getUTCDate()+'일 '+'일월화수목금토'[d.getUTCDay()]+'요일';
  };
  let news, dates=[], category='전체', compact=false, lastLoad=0, loading=false;
  let requested=new URL(location.href).searchParams.get('day');
  const node=(tag,cls,value)=>{
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(value!=null)el.textContent=value;
    return el;
  };
  const link=(item,text)=>{
    const el=node('a',null,text);
    const target=new URL(item.url);
    if(target.protocol==='https:')el.href=target.href;
    el.target='_blank'; el.rel='noopener noreferrer';
    el.setAttribute('aria-label',item.source+' · '+item.title+' (새 창)');
    el.title=item.title;
    return el;
  };
  function card(story,n,day){
    const article=node('article','story');
    const art=node('div','art');
    art.innerHTML=window.issueArt(story,n);
    const header=node('div','tile-header'),tag=node('span');
    const time=node('time',null,story.time);
    time.dateTime=day+'T'+story.time+':00+09:00';
    tag.append(node('i',null,String(n).padStart(2,'0')),story.group);
    header.append(tag,time);
    const title=node('h3');
    title.append(link(story,story.title));
    const sources=node('div','sources');
    for(const item of [story,...story.related])sources.append(link(item,item.source));
    article.append(art,header,title,node('p','lead',story.summary),sources);
    return article;
  }
  function conditions(code){
    if(code>=95)return ['뇌우','storm'];
    if((code>=71&&code<=77)||code===85||code===86)return ['눈','snow'];
    if(code>=51)return ['비','rain'];
    if(code>=45)return ['안개','mist'];
    return [['맑음','sun'],['대체로 맑음','light'],['구름 조금','light'],['흐림','cloud']][code]||['흐림','cloud'];
  }
  function renderWeather(edition){
    const weather=$('weather');
    const available=Boolean(edition.weather?.length);
    weather.hidden=$('forecast-source').hidden=!available;
    weather.replaceChildren();
    if(!available)return;
    for(const w of edition.weather){
      const [label,icon]=conditions(w.code);
      const cell=node('div','weather-cell');
      cell.title=w.city+' · '+label+' · '+edition.weather_at.slice(11,16)+' 예보 확인';
      cell.setAttribute('aria-label',w.city+' '+label+' 최저 '+w.low+'도, 최고 '+w.high+'도');
      const sun='<path d="M12 0v3M12 21v3M0 12h3M21 12h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2" stroke="#cf761c" stroke-width="1.8"/><circle cx="12" cy="12" r="7" fill="#fabb3c"/>';
      const sky='<path d="M9 21a5 5 0 0 1 0-10 7 7 0 0 1 14 1 4.6 4.6 0 0 1 0 9Z" fill="#dae8ee" stroke="#537687" stroke-width="1.5"/>';
      const precip={rain:'<path d="M11 23l-2 4m8-4-2 4m8-4-2 4" stroke="#237cb1" stroke-width="2"/>',snow:'<path d="M10 25h13" stroke="#3175a3" stroke-width="3" stroke-dasharray="3 2"/>',storm:'<path fill="#de8e11" d="M16 17l-5 7h5l-2 5 8-8h-5l3-4z"/>',mist:'<path d="M6 24h21m-18 3h13" stroke="#537687"/>'};
      cell.innerHTML='<svg viewBox="-1 -1 32 31" aria-hidden="true">'+(icon==='sun'?'<g transform="translate(3 2)">'+sun+'</g>':(icon==='light'?sun:'')+sky)+(precip[icon]||'')+'</svg>';
      cell.append(node('b',null,w.city),node('small',null,w.low+'°'),node('small',null,w.high+'°'));
      weather.append(cell);
    }
  }
  function cards(){
    $('export-info').replaceChildren();
    const day=select.value;
    const stories=news.days[day].stories.filter(s=>category==='전체'||s.group===category);
    $('selection').textContent=category==='전체'?'주요 이슈':category;
    $('quantity').textContent=stories.length+'건';
    list.replaceChildren(...stories.map((s,i)=>card(s,i+1,day)));
    for(const button of topics.children)button.setAttribute('aria-pressed',String(button.textContent===category));
  }
  function retry(message){
    notice.textContent=message;
    const button=node('button',null,'다시 확인');
    button.addEventListener('click',load);
    notice.append(button);
  }
  function render(){
    const day=select.value, today=dayKey(),edition=news.days[day];
    notice.replaceChildren();
    $('bulletin').hidden=!edition;
    select.parentElement.parentElement.hidden=!edition;
    if(!edition){retry('오늘 발행된 소식을 아직 확인하지 못했어요. 다음 수집 때 다시 확인합니다.');return;}
    $('earlier').disabled=select.selectedIndex===dates.length-1;
    $('later').disabled=select.selectedIndex===0;
    const current=day===today,latest=day===dates[0];
    const stale=Date.now()-Date.parse(edition.checked_at)>=86400000;
    const messages=[];
    if(!current)messages.push(dateName(day)+'에 모은 소식입니다.');
    if(latest&&!current)messages.push('오늘자 기사가 모이면 새 날짜로 바뀝니다.');
    if(latest&&stale)messages.push('마지막 확인 이후 24시간이 지났습니다.');
    if(latest&&!news.available)messages.push('수집에 실패해 마지막으로 확인한 기사를 표시합니다.');
    else if(latest&&news.missing.length)messages.push('일부 출처를 읽지 못했습니다. 아래에서 출처를 확인하세요.');
    if(latest&&current&&news.forecast_missing)messages.push(edition.weather.length?'새 날씨 예보를 불러오지 못해 '+edition.weather_at.slice(11,16)+' 예보를 표시합니다.':'날씨 예보를 확인하지 못했습니다.');
    if(messages.length)notice.textContent=messages.join(' ');
    if(!latest){
      const jump=node('button',null,'최신 뉴스');
      jump.addEventListener('click',()=>go(0));
      notice.append(jump);
    }
    $('last-check').classList.toggle('old',!current||stale||!news.available);
    $('last-check').textContent=(current?'오늘 ':day.slice(5).replace('-','.')+' ')+edition.checked_at.slice(11,16)+' 확인';
    $('last-check').append(node('span',null,'· 한국 시간'));
    $('coverage').textContent=latest&&news.missing.length?'일부 수집 실패 · '+news.missing.join(', '):'';
    renderWeather(edition);
    const choices=['전체',...tags.filter(t=>edition.stories.some(s=>s.group===t))];
    if(!choices.includes(category))category='전체';
    topics.replaceChildren(...choices.map(t=>{
      const button=node('button',null,t);
      button.addEventListener('click',()=>{category=t;cards();});
      return button;
    }));
    cards();
  }
  function go(index){
    if(!dates[index])return;
    select.selectedIndex=index;
    requested=index?dates[index]:null;
    const url=new URL(location.href);
    if(requested)url.searchParams.set('day',requested);
    else url.searchParams.delete('day');
    history.replaceState(null,'',url);
    category='전체';
    render();
  }
  $('earlier').addEventListener('click',()=>go(select.selectedIndex+1));
  $('later').addEventListener('click',()=>go(select.selectedIndex-1));
  select.addEventListener('change',()=>go(select.selectedIndex));
  $('compact').addEventListener('click',()=>{
    compact=!compact;
    list.classList.toggle('compact',compact);
    $('compact').textContent=compact?'요약 보기':'제목만 보기';
    $('compact').setAttribute('aria-pressed',String(compact));
  });
  // Use the same illustrations, headlines and date as the currently visible edition.
  const imageFrom=src=>new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>resolve(img);
    img.onerror=reject;
    img.src=src;
  });
  async function savePoster(){
    const day=select.value,edition=news.days[day],filter=category;
    const stories=edition.stories.filter(s=>filter==='전체'||s.group===filter);
    $('poster').disabled=true;
    $('export-info').textContent='이미지 만드는 중…';
    try {
      const [sky,...arts]=await Promise.all([imageFrom('../assets/daily/skyline.svg'),...stories.map((s,i)=>{
        const svg=window.issueArt(s,i).replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" width="720" height="360" ');
        return imageFrom('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg));
      })]);
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      const ink='#142f34', green='#146152', rust='#a44427', paper='#fbfaf5';
      const font=(size,weight=700)=>weight+' '+size+'px "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
      function label(t,x,y,sz,color=ink,weight=700){
        ctx.fillStyle=color;ctx.font=font(sz,weight);ctx.fillText(t,x,y);
      }
      function wrap(text,size,width){
        ctx.font=font(size);
        const lines=[];let line='';
        for(const token of text.split(/\s+/)){
          if(ctx.measureText((line+' '+token).trim()).width<=width){
            line=(line+' '+token).trim();continue;
          }
          if(line)lines.push(line);
          line='';
          for(const char of token){
            if(ctx.measureText(line+char).width>width){lines.push(line);line='';}
            line+=char;
          }
        }
        if(line)lines.push(line);
        return lines;
      }
      const cols=stories.length<3?stories.length:3;
      const w=(1080-64-(cols-1)*20)/cols;
      const imageHeight=Math.min(228,w/2),size=cols<3?36:28;
      const rows=[];
      for(let i=0;i<stories.length;i+=cols){
        const lines=stories.slice(i,i+cols).map(s=>wrap(s.title,size,w-8));
        rows.push({start:i,lines,height:Math.ceil(imageHeight+95+Math.max(...lines.map(r=>r.length))*(size+9))});
      }
      const hasWeather=!!edition.weather?.length;
      const top=hasWeather?292:229;
      canvas.width=1080;canvas.height=top+rows.reduce((a,r)=>a+r.height,0)+69;
      ctx.fillStyle=paper;ctx.fillRect(0,0,1080,canvas.height);
      ctx.fillStyle='#faf3e3';ctx.fillRect(0,0,1080,200);
      ctx.drawImage(sky,420,0,660,200);
      label('D A I L Y    B R I E F     /     '+filter,38,46,20,green);
      label('오늘의 뉴스',34,120,66);
      label(dateName(day),38,169,30);
      ctx.fillStyle=ink;ctx.fillRect(0,196,1080,5);
      if(hasWeather){
        edition.weather.forEach((city,i)=>{
          const left=35+i*258;
          label(city.city,left,247,23);
          label(conditions(city.code)[0],left+54,247,18,green);
          label(city.low+'° / '+city.high+'°',left+150,247,20);
        });
        ctx.fillRect(34,269,1012,1);
      }
      let y=top;
      for(const row of rows){
        row.lines.forEach((lines,j)=>{
          const n=row.start+j,story=stories[n],x=32+j*(w+20);
          ctx.save();ctx.beginPath();ctx.rect(x,y,w,imageHeight);ctx.clip();
          ctx.drawImage(arts[n],x,y+(imageHeight-w/2)/2,w,w/2);ctx.restore();
          label(String(n+1).padStart(2,'0')+'  '+story.group,x+2,y+imageHeight+31,20,rust);
          ctx.textAlign='right';label(story.source,x+w-4,y+imageHeight+31,18,green,500);ctx.textAlign='left';
          lines.forEach((t,k)=>label(t,x+2,y+imageHeight+size+47+k*(size+9),size));
        });
        y+=row.height;
      }
      ctx.fillStyle=ink;ctx.fillRect(0,y,1080,69);
      label('보도 기준  '+edition.checked_at.slice(0,16).replace('T',' ')+' KST     ·     '+stories.length+'건',34,y+43,21,paper);
      ctx.textAlign='right';label(hasWeather?'날씨  Open-Meteo  ·  CC BY 4.0':'DAILY BRIEF',1046,y+43,19,paper,500);
      const png=canvas.toDataURL('image/png');
      if(!png.startsWith('data:image/png;'))throw Error('export');
      const link=node('a',null,'다시 저장');
      link.href=png;
      link.download='오늘의뉴스_'+day+'_'+filter+'.png';
      $('export-info').replaceChildren('저장이 시작되지 않으면 다시 시도해 주세요. ',link);
      link.click();
      setTimeout(()=>{if(link.isConnected)$('export-info').replaceChildren();},60000);
    }catch{
      $('export-info').textContent='이미지를 저장할 수 없어요. 기본 브라우저에서 다시 시도해 주세요.';
    }finally{$('poster').disabled=false;}
  }
  $('poster').addEventListener('click',savePoster);

  async function load(){
    if(loading)return;
    loading=true;
    try{
      const response=await fetch('./daily.json',{cache:'no-store',signal:AbortSignal.timeout?.(15000)});
      if(!response.ok)throw Error('fetch');
      const snapshot=await response.json();
      const keys=Object.keys(snapshot.days).filter(k=>/^\d{4}-\d\d-\d\d$/.test(k)&&snapshot.days[k].stories.length).sort().reverse();
      news=snapshot;
      dates=keys;
      select.replaceChildren(...dates.map(key=>new Option(dateName(key),key)));
      if(dates.includes(requested))select.value=requested;
      render();
      lastLoad=Date.now();
    }catch{
      retry(news?'업데이트를 불러오지 못해 이전 소식을 표시합니다.':'뉴스를 불러오지 못했어요.');
    }finally{loading=false;}
  }
  load();
  function tick(){
    if(document.hidden)return;
    if(Date.now()-lastLoad>=15*60000)load();
    else if(news && select.value && select.value!==dayKey()&&!requested)render();
  }
  document.addEventListener('visibilitychange',tick);
  window.addEventListener('pageshow',tick);
  setInterval(tick,60000);
})();
