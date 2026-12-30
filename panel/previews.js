'use strict';
(function(){
  const pref='br.gpiason.multicamswitch.previews.v1';
  const limit=6*1024*1024, batch=4;
  const pad=(n,len=2)=>String(n).padStart(len,'0');
  function clock(t){
    const ms=Math.round(t*1000);
    return pad(Math.floor(ms/3600000))+':'+pad(Math.floor(ms/60000)%60)+':'+pad(Math.floor(ms/1000)%60)+','+pad(ms%1000,3);
  }
  function locate(snapshot,model){
    const rows=snapshot.split('\n');
    const [id,time,mode]=rows.shift().split('|');
    if(!id || !time || !['cursor','in'].includes(mode))return null;
    const row=rows.find(r=>r.indexOf(id+'|')===0);
    const d=row && model.sources.get(row.slice(id.length+1));
    if(!d || !d.tracks || !d.tracks.length)return null;
    const [,,num,den,count]=d.tracks[0], t=Number(time);
    if(!Number.isFinite(t) || t<0)return null;
    // Round off sub-tick noise at exact boundaries. Never round a partial frame to the next one.
    const frame=Math.floor(t*num/den+0.000001);
    if(frame<0 || frame>=count)return null;
    const slots=model.common;
    if(!slots.length || slots.some(i=>!Number.isInteger(i)||i<0||i>=d.tracks.length))return null;
    const groups=[];
    for(let i=0;i<slots.length;i+=batch)groups.push(slots.slice(i,i+batch));
    const seconds=frame*den/num;
    return {d,mode,frame,seconds,us:Math.floor(seconds*1000000),groups};
  }
  function args(file,us,slots){
    if(!Number.isSafeInteger(us)||us<0||!slots.length||slots.length>batch ||
       slots.some(i=>!Number.isInteger(i)||i<0||i>=32))throw Error('Faixas de prévia inválidas.');
    // One seek per group. Output is a small JPEG strip on stdout, never a disk file.
    const filters=slots.map((slot,i)=>
      '[0:v:'+slot+']scale=384:216:flags=fast_bilinear:force_original_aspect_ratio=decrease:force_divisible_by=2,'+
      'setsar=1,pad=384:216:(ow-iw)/2:(oh-ih)/2:color=0x101114,format=yuv420p[v'+i+']');
    if(slots.length>1)filters.push(slots.map((_,i)=>'[v'+i+']').join('')+'vstack=inputs='+slots.length+':shortest=1[out]');
    return ['-hide_banner','-loglevel','error','-nostdin','-threads','1','-ss',us+'us','-protocol_whitelist','file',
      '-f','mov','-i',file,'-filter_complex_threads','1','-filter_complex',filters.join(';'),
      '-map',slots.length>1?'[out]':'[v0]','-an','-sn','-dn','-frames:v','1','-q:v','4',
      '-c:v','mjpeg','-threads','1','-f','image2pipe','pipe:1'];
  }
  function extract(cp,ffmpeg,point,slots,job){
    return new Promise((resolve,reject)=>{
      job.child=cp.execFile(ffmpeg,args(point.d.file,point.us,slots),{
        encoding:null,windowsHide:true,timeout:12000,maxBuffer:1024*1024
      },(err,buf)=>{
        job.child=null;
        if(err||!buf||buf.length<4||buf[0]!==255||buf[1]!==216||buf[buf.length-2]!==255||buf[buf.length-1]!==217){
          reject(Error('Sem imagem'));return;
        }
        resolve('data:image/jpeg;base64,'+buf.toString('base64'));
      });
    });
  }
  function create({req,ffmpeg,read,redraw,poll,busy}){
    const $=id=>document.getElementById(id);
    const toggle=$('previewToggle'),line=$('previewLine');
    const cp=req('child_process'),path=req('path'),cells=new Map(),cache=new Map();
    let enabled=true,job=null,bytes=0;
    try{enabled=localStorage.getItem(pref)!=='off';}catch(_){}
    const visible=()=>enabled&&!document.hidden&&!$('switcher').hidden&&$('names').hidden&&!busy();
    function paintToggle(){
      toggle.setAttribute('aria-pressed',String(enabled));
      toggle.title=(enabled?'Ocultar':'Mostrar')+' miniaturas das câmeras';
      toggle.disabled=busy()||!$('names').hidden;
    }
    function caption(text){
      line.hidden=!text;
      line.textContent=text||'';line.title=text||'';
    }
    function remember(key,url){
      if(cache.has(key)){bytes-=cache.get(key).length;cache.delete(key);}
      cache.set(key,url);bytes+=url.length;
      while(bytes>limit||cache.size>32){
        const first=cache.keys().next().value;
        bytes-=cache.get(first).length;cache.delete(first);
      }
    }
    function cancel(){
      const old=job;job=null;
      if(old){
        clearTimeout(old.timer);
        if(old.child)try{old.child.kill();}catch(_){}
      }
    }
    function reset(){
      cancel();cells.clear();caption('');paintToggle();
    }
    function pause(){
      cancel();paintToggle();
    }
    function attach(button,i){
      if(!enabled)return;
      const cell=document.createElement('span');
      cell.className='cameraFrame';cell.setAttribute('aria-hidden','true');
      button.insertBefore(cell,button.firstChild);
      cells.set(i,cell);
    }
    function blank(symbol){
      for(const cell of cells.values()){
        cell.style.backgroundImage='none';cell.textContent=symbol;
      }
    }
    function show(slots,url){
      const n=slots.length;
      slots.forEach((slot,k)=>{
        const cell=cells.get(slot);
        if(!cell)return;
        cell.textContent='';
        cell.style.backgroundSize='100% '+(n*100)+'%';
        cell.style.backgroundPosition='center '+(n===1?0:100*k/(n-1))+'%';
        cell.style.backgroundImage='url("'+url+'")';
      });
    }
    function current(task){return job===task && visible();}
    async function matches(task){
      if(!current(task))return false;
      const actual=await read();
      if(!current(task))return false;
      if(actual===task.snapshot)return true;
      cancel();blank('…');caption('Aguardando o cursor parar…');
      return false;
    }
    async function load(task,point,missing,description){
      try{
        if(!await matches(task))return;
        caption('Carregando prévias…');
        let failures=0;
        for(const [slots,key] of missing){
          if(!current(task))return;
          let url;
          try{url=await extract(cp,ffmpeg,point,slots,task);}
          catch(_){
            if(!current(task))return;
            failures++;
            for(const i of slots)if(cells.has(i))cells.get(i).textContent='Sem prévia';
            continue;
          }
          if(!current(task))return;
          remember(key,url);
          if(!await matches(task))return;
          show(slots,url);
        }
        if(current(task))caption(failures?'Prévia incompleta. Os botões continuam disponíveis.':description);
      }catch(_){
        if(current(task)){blank('Sem prévia');caption('Não foi possível conferir o cursor.');}
      }
    }
    function update(snapshot,model){
      if(!visible()||!model||!cells.size)return;
      if(job && job.snapshot===snapshot)return;
      cancel();
      const task=job={snapshot,child:null,timer:null};
      try{
        const point=locate(snapshot,model);
        if(!point){blank('Sem prévia');caption('Prévia indisponível para este corte.');return;}
        const description=(point.mode==='cursor'?'No cursor':'Início do corte')+' · '+clock(point.seconds)+
          (model.multiple?' · '+path.basename(point.d.file):'');
        blank('…');
        const missing=[];
        for(const slots of point.groups){
          const key=point.d.key+'|'+point.frame+'|'+slots.join(',');
          if(cache.has(key)){
            const url=cache.get(key);remember(key,url);show(slots,url);
          }else missing.push([slots,key]);
        }
        if(!missing.length){caption(description);return;}
        caption('Aguardando o cursor parar…');
        task.timer=setTimeout(()=>load(task,point,missing,description),230);
      }catch(_){blank('Sem prévia');caption('Prévia indisponível.');}
    }
    toggle.onclick=()=>{
      if(busy()||!$('names').hidden)return;
      enabled=!enabled;
      try{localStorage.setItem(pref,enabled?'on':'off');}catch(_){}
      if(!enabled){cache.clear();bytes=0;}
      redraw();
    };
    document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();else poll();});
    window.addEventListener('beforeunload',cancel);
    paintToggle();
    return {visible,attach,reset,pause,update,enabled:()=>enabled,reload(){
      pause();enabled=localStorage.getItem(pref)!=='off';paintToggle();
      if(!enabled){cache.clear();bytes=0;}
    }};
  }
  if(typeof window!=='undefined')window.MCSPreview=create;
  else module.exports={locate,args,clock,extract,create};
})();
