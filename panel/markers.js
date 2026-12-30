'use strict';
(function(){
  const rate=254016000000;
  const palette=[
    ['Verde','#65d579'],['Vermelho','#ff6469'],['Roxo','#be89ed'],['Laranja','#ff995e'],
    ['Amarelo','#f6d54c'],['Branco','#f1f3fa'],['Azul','#599aff'],['Ciano','#4addf2'],['Sem cor','#858993']
  ];
  const tags={green:0,verde:0,red:1,vermelho:1,purple:2,roxo:2,orange:3,laranja:3,yellow:4,amarelo:4,white:5,branco:5,blue:6,azul:6,cyan:7,ciano:7};
  const fold=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const pad=(x,n=2)=>String(x).padStart(n,'0');
  function clock(ticks){
    const ms=Math.round(ticks/(rate/1000));
    return pad(Math.floor(ms/3600000))+':'+pad(Math.floor(ms/60000)%60)+':'+pad(Math.floor(ms/1000)%60)+','+pad(ms%1000,3);
  }
  function named(s,color){
    let name=String(s||'').trim();
    const m=/^[([]\s*([a-z]+)\s*[)\]]\s*/i.exec(name);
    if(m && typeof tags[m[1].toLowerCase()]==='number'){
      if(color<0 || color>7)color=tags[m[1].toLowerCase()];
      name=name.slice(m[0].length).trim();
    }
    return {name:name||'Sem nome',color:Number.isInteger(color)&&color>=0&&color<=7?color:8};
  }
  function parseHead(s){
    const lines=s.split('\n'),[stamp,f]=lines.shift().split('|');
    if(!(Number(f)>0))throw Error('Não consegui ler o tempo da sequência.');
    return {stamp:decodeURIComponent(stamp),frame:Number(f),groups:new Map(),clips:lines.map(row=>{
      const [file,g,m,start,end,from,to]=row.split('|');
      return {file:decodeURIComponent(file),g:+g,m:+m,start:+start,end:+end,from:+from,to:+to};
    })};
  }
  function page(meta,s){
    const rows=s.split('\n'),more=rows.shift()==='1';
    for(const line of rows){
      if(!line)continue;
      const [g,i,t,c,title]=line.split('|'),group=Number(g);
      if(!meta.groups.has(group))meta.groups.set(group,[]);
      if(Number.isFinite(+t)&&+t>=0)meta.groups.get(group).push({
        group,index:+i,t:+t,...named(decodeURIComponent(title),Number(c))
      });
    }
    return more;
  }
  function lowerBound(rows,value){
    let lo=0,hi=rows.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(rows[mid].t<value)lo=mid+1;else hi=mid;}
    return lo;
  }
  function assemble(meta,model,chapters){
    const {frame,groups,clips}=meta,list=[],embedded=new Map();
    function add(m,slot,at,file){
      list.push({...m,slot,at,file,search:fold(m.name),uid:[slot,m.group,m.index,m.t].join('/')});
    }
    for(const m of groups.get(0)||[])add(m,-1,Math.round(m.t/frame)*frame,'Sequência');
    clips.forEach((clip,slot)=>{
      const descriptor=model && model.sources.get(clip.file),src=descriptor?descriptor.file:clip.file;
      if(!embedded.has(src)){
        const data=(chapters(src)||[]).map(([seconds,title],index)=>({
          t:Math.round(seconds*rate),group:-1,index,...named(title||'Capítulo '+(index+1),-1)
        })).filter(r=>Number.isFinite(r.t)&&r.t>=0).sort((a,b)=>a.t-b.t);
        embedded.set(src,data);
      }
      const file=src.split(/[\\/]/).pop(),seen=new Set();
      function include(rows){
        if(!rows)return;
        for(let i=lowerBound(rows,clip.from-16);i<rows.length;i++){
          const m=rows[i];
          if(m.t>=clip.to-16)break;
          const key=Math.round(m.t/frame)+'|'+m.name;
          if(seen.has(key))continue;
          seen.add(key);
          const at=Math.min(Math.round(clip.end/frame)-1,
            Math.max(Math.round(clip.start/frame),Math.round((clip.start+m.t-clip.from)/frame)))*frame;
          if(at>=clip.start-16 && at<clip.end-16)add(m,slot,at,file);
        }
      }
      include(groups.get(clip.m));
      if(clip.g!==clip.m)include(groups.get(clip.g));
      include(embedded.get(src));
    });
    list.sort((a,b)=>a.at-b.at || a.slot-b.slot || a.index-b.index);
    return list;
  }
  function search(list,q,color){
    const words=fold(q).split(/\s+/).filter(Boolean);
    return list.filter(m=>(color<0||m.color===color)&&words.every(w=>m.search.includes(w)));
  }
  function create({host,state,chapters,afterJump,syncKeys}){
    const $=s=>document.getElementById(s),make=tag=>document.createElement(tag);
    const toggle=$('markerToggle'),drawer=$('markerDrawer'),query=$('markerQuery'),results=$('markerResults');
    let token='',loaded=null,stamp='',reading=false,checking=false,jumping=false,checkedAt=0;
    let entries=[],filtered=[],color=-1,pageSize=50,active='',serial=0;
    const shown=()=>!drawer.hidden&&!$('switcher').hidden&&!document.hidden;
    const matches=id=>id===token&&shown()&&!state().busy&&state().snapshot===loaded;
    function note(text,error=false){
      $('markerInfo').textContent=text;
      $('markerInfo').className=error?'warning':'';
    }
    function colors(){
      const box=$('markerColors');box.textContent='';
      const used=new Set(entries.map(m=>m.color));
      if(!used.has(color))color=-1;
      for(let i=-1;i<palette.length;i++){
        if(i!==-1&&!used.has(i))continue;
        const el=make('button'),label=i===-1?'Todas':palette[i][0];
        el.className=i===-1?'allColors':'colorChip';
        if(i===-1)el.textContent='Todas';
        else el.style.setProperty('--ink',palette[i][1]);
        el.title=label;el.setAttribute('aria-label',label);el.setAttribute('aria-pressed',String(i===color));
        el.onclick=()=>{color=color===i?-1:i;colors();render();};
        box.appendChild(el);
      }
      box.hidden=used.size<1;
    }
    function highlight(){
      for(const el of results.querySelectorAll('button'))el.setAttribute('aria-current',String(el.markUID===active));
    }
    function render(expand=false){
      const scroll=expand?results.scrollTop:0;
      if(!expand)pageSize=50;
      filtered=search(entries,query.value,color);
      results.textContent='';
      const n=filtered.length;
      const total=n===entries.length ? (n+' '+(n===1?'marcador':'marcadores')) : n+' de '+entries.length;
      note(!entries.length?'Nenhum marcador na sequência ou nos cortes selecionados.':
           (color<0?'':palette[color][0]+' · ')+(n?total:'Nenhum resultado'));
      for(let i=0;i<Math.min(pageSize,n);i++){
        const m=filtered[i],b=make('button'),dot=make('i'),label=make('span'),time=make('time');
        b.className='markRow';b.markUID=m.uid;
        b.style.setProperty('--ink',palette[m.color][1]);
        b.setAttribute('aria-current',String(active===m.uid));
        b.title=m.name+' · '+palette[m.color][0]+'\n'+m.file+(m.slot===-1?'':' · '+clock(m.t))+'\nTimeline · '+clock(m.at);
        b.setAttribute('aria-label',b.title);
        label.textContent=m.name;
        time.textContent=clock(m.at);
        b.appendChild(dot);b.appendChild(label);
        if(m.slot<0){const badge=make('small');badge.textContent='SEQ';b.appendChild(badge);}
        b.appendChild(time);
        b.onclick=()=>go(m);
        results.appendChild(b);
      }
      if(n>pageSize){
        const more=make('button');more.className='moreMarkers';more.textContent='Mostrar mais ('+(n-pageSize)+')';
        more.onclick=()=>{pageSize+=50;render(true);};results.appendChild(more);
      }
      results.scrollTop=scroll;
    }
    function clear(){
      if(token)host('markerClose',[token]).catch(()=>{});
      token='';loaded=null;stamp='';reading=false;entries=[];filtered=[];
      results.textContent='';$('markerColors').textContent='';$('markerCount').textContent='';
    }
    async function load(){
      const s=state();
      if(!shown()||s.busy||jumping||s.snapshot===null)return;
      clear();reading=true;checkedAt=Date.now();loaded=s.snapshot;
      const id=token=String(++serial)+'-'+Date.now();
      note('Lendo marcadores…');
      const originals={};
      if(s.model)for(const [file,d] of s.model.sources)originals['p'+file]=d.file;
      try{
        const meta=parseHead(await host('markerStart',[id,loaded,originals]));
        let more=true;
        while(more){
          if(!matches(id))return;
          const data=await host('markerPage',[id]);
          if(!matches(id))return;
          more=page(meta,data);
          if(more)await new Promise(r=>setTimeout(r,5));
        }
        if(!matches(id))return;
        entries=assemble(meta,s.model,chapters);
        stamp=meta.stamp;active='';colors();render();$('markerCount').textContent=String(entries.length);
      }catch(e){
        if(token===id)note(e.message,true);
      }finally{
        if(token===id){reading=false;checkedAt=Date.now();if(!matches(id))loaded=null;}
      }
    }
    async function sync(){
      if(!shown())return;
      const s=state();
      if(s.busy||jumping||s.snapshot===null)return;
      if(s.snapshot!==loaded){load();return;}
      if(reading||checking||Date.now()-checkedAt<2400)return;
      const id=token;checking=true;checkedAt=Date.now();
      try{
        const now=await host('markerStamp',[]);
        if(matches(id)&&!jumping&&now!==stamp)load();
      }catch(e){if(token===id)note(e.message,true);}
      finally{checking=false;}
    }
    async function go(m){
      if(jumping||reading||!token||!matches(token))return;
      const id=token;
      jumping=true;query.blur();
      try{
        const response=await host('markerGo',[id,m.slot,String(m.t),m.group,m.index]);
        if(id!==token)return;
        const [at,hit]=response.split('|');
        active=m.uid;highlight();
        if(Math.abs(Number(at)-m.at)>16){loaded=null;note('Corte movido. Atualizando…');}
        else note(hit==='1'?'Na timeline · '+clock(Number(at)):'Fora da seleção. Selecione o corte no cursor para ver as câmeras.');
        afterJump();
      }catch(e){if(id===token){note(e.message,true);checkedAt=0;}}
      finally{jumping=false;syncKeys();sync();}
    }
    toggle.onclick=()=>{
      drawer.hidden=!drawer.hidden;toggle.setAttribute('aria-expanded',String(!drawer.hidden));
      $('switcher').setAttribute('data-markers',String(!drawer.hidden));
      if(drawer.hidden){query.blur();clear();}
      else{load();query.focus();}
    };
    $('markerRefresh').onclick=load;
    query.oninput=()=>{if(!reading)render();};
    query.onfocus=query.onblur=syncKeys;
    query.onkeydown=e=>{
      if(e.isComposing)return;
      if(e.key==='Enter'&&filtered.length){e.preventDefault();if(!e.repeat)go(filtered[0]);}
      if(e.key==='Escape'){e.preventDefault();if(query.value){query.value='';render();}else query.blur();}
      if(e.key==='ArrowDown'&&filtered.length){e.preventDefault();results.querySelectorAll('button')[0].focus();}
    };
    results.onkeydown=e=>{
      if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
      const all=Array.from(results.querySelectorAll('button')),i=all.indexOf(e.target);
      if(i<0)return;
      e.preventDefault();
      const next=i+(e.key==='ArrowDown'?1:-1);
      if(next<0)query.focus();else if(all[next])all[next].focus();
    };
    window.addEventListener('beforeunload',clear);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();else sync();});
    return {sync,jumping:()=>jumping};
  }
  if(typeof window!=='undefined')window.MCSMarkers=create;
  else module.exports={parseHead,page,assemble,search,clock,named};
})();
