'use strict';
(function(){
 const req=typeof require==='function'?require:window.cep_node.require;
 const path=req('path'),dir=path.dirname(req('url').fileURLToPath(window.location.href));
 const reference=req(path.join(dir,'media.js'));
 const $=id=>document.getElementById(id),main=document.querySelector('main'),msg=document.querySelector('output');
 const minimal=$('prefs')&&$('prefs').tagName==='SECTION';
 if(minimal&&$('installedVersion')){
   try{req(path.join(dir,'update.js')).mount(document,localStorage,$('installedVersion').textContent);}
   catch(e){$('updateStatus').textContent='Atualizador indisponível.';}
 }
 const palette=['#76e5bf','#ffb77f','#84baff','#c3a2ff','#f78fae','#ffd76c'];
 function colorFor(i){
   const c=localStorage.getItem('mcs.color.'+i);
   return palette.includes(c)?c:(model.views[i].h>model.views[i].w?palette[3]:palette[i%palette.length]);
 }
 let busy=false,polling=false,last=null,model=null,version=0;
 const previews=window.MCSPreview && window.MCSPreview({
   req,ffmpeg:reference.ffmpeg,busy:()=>busy,read:()=>host('peek',[true]),redraw:draw,poll
 });
 const shortcuts=window.MCSKeys && window.MCSKeys({
   req,dir,redraw:draw,onMatch:()=>matchFrame(),
   selection:()=>model && {busy,recording:model.multiple?null:model.key,colors:model.views.map((_,i)=>colorFor(i)),palette,match:!!(last&&model.count===1&&/\.gpc$/i.test(model.sources.keys().next().value)),common:last?model.common:[],names:model.views.map((_,i)=>label(i))},
   onKey:i=>{
     if(!model||busy||!last||!model.common.includes(i)||model.active===i)return;
     return choose(i);
   }
 });
 const navigation=window.MCSMarkers && window.MCSMarkers({
   host,chapters:reference.chapters,syncKeys,
   state:()=>({busy,model,snapshot:last}),
   afterJump:()=>{if(previews)previews.pause();setTimeout(poll,0);}
 });
 const shorts=window.MCSShorts && window.MCSShorts({
   host,reference,path,state:()=>({model,snapshot:last,busy}),
   start:()=>{
     busy=true;version++;syncKeys();if(previews)previews.pause();
     main.querySelectorAll('button').forEach(b=>b.disabled=true);
     $('rename').disabled=true;
   },
   finish:success=>{
     if(success){model=null;last=null;msg.textContent='';}
     busy=false;draw();setTimeout(poll,0);
   }
 });
 if(window.MCSAudio)window.MCSAudio(host);
 let matching=false;
 async function matchFrame(){
   if(matching||busy)return;
   matching=true;
   const status=$('avStatus');
   try{
     status.textContent=await openSource();
   }catch(e){status.textContent=e.message;}
   finally{matching=false;}
 }
 async function openSource(){
   if(busy)throw Error('Aguarde o fim da troca.');
   const [id,input,at]=(await host('matchInspect',[])).split('|');
   const d=await reference.describe(input),i=d.active;
   const ref=await reference(d.file,i,true);
   if(!path.basename(ref).includes('-AV-'))throw Error('Gravação sem áudio.');
   const name=localStorage.getItem('dc3.'+d.key+'.'+i)||d.views[i].label;
   return host('sourceAV',[id,ref,path.parse(d.file).name+' ['+name+'] + áudio',at]);
 }
 const proxies=$('pxRows')&&$('pxRows').tagName==='DIV'?req(path.join(dir,'proxy.js')).mount({host,state:()=>model,doc:document,storage:localStorage}):null;
 if($('relocate')&&$('relocate').tagName==='DETAILS')req(path.join(dir,'relink.js')).mount({
   host,doc:document,storage:localStorage,cep:window.cep,
   start(){
     if(busy||matching||!$('pxStop').hidden)throw Error('Aguarde a operação atual terminar.');
     busy=true;version++;syncKeys();if(previews)previews.pause();
   },
   finish(){busy=false;last=null;model=null;draw();setTimeout(poll,0);}
 });
 if($('settingsBackup')&&$('settingsBackup').tagName==='DETAILS')req(path.join(dir,'backup.js')).mount({
   doc:document,store:localStorage,checkKeys:window.MCSCheckKeys,host,
   ready(){
     if(busy||matching||!$('pxStop').hidden||!$('names').hidden||!$('keySettings').hidden)
       throw Error('Conclua a operação atual antes de continuar.');
   },
   reload(){
     version++;model=null;last=null;
     if(shortcuts)shortcuts.reload();
     if(previews)previews.reload();
     draw();setTimeout(poll,0);
   }
 });
 function syncKeys(){if(shortcuts)shortcuts.sync();}
 function host(method,args){
   const code='GPDirect.'+method+'('+args.map(x=>JSON.stringify(x).replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029')).join(',')+')';
   return new Promise((resolve,reject)=>window.__adobe_cep__.evalScript(code,r=>{
     if(r && r.indexOf('OK|')===0)resolve(r.slice(3));
     else reject(Error(r&&r.indexOf('ERR|')===0?r.slice(4):'Reabra o Premiere e confira a instalação do MultiCam Switch.'));
   }));
 }
 const decoder=$('dcDecoder');
 if(decoder&&req('process').env.LOCALAPPDATA){
   const fs=req('fs'),base=path.join(req('process').env.LOCALAPPDATA,'GPiason','DuoCam2');
   const cfg=path.join(base,'decoder.cfg'),status=path.join(base,'decoder.last');
   const labels=['Automático','CPU','NVDEC','D3D11VA','Quick Sync'];
   let saved='0';
   try{
     fs.mkdirSync(base,{recursive:true});
     if(fs.existsSync(cfg)){
       const v=fs.readFileSync(cfg,'utf8');
       if(/^[0-4]$/.test(v))saved=v;
     }
   }catch(ignore){}
   decoder.value=saved;
   decoder.onchange=()=>{
     try{
       fs.writeFileSync(cfg,decoder.value,'ascii');saved=decoder.value;
       $('dcDecoderNote').textContent='Salvo. Reabra o projeto para aplicar aos clipes em uso.';
     }catch(e){decoder.value=saved;$('dcDecoderNote').textContent='Não foi possível salvar o modo.';}
   };
   function showDecoder(){
     if(document.hidden||!decoder.parentElement||!decoder.parentElement.open)return;
     try{
       const s=fs.readFileSync(status,'ascii');
       if(!/^[1-4][OFE]$/.test(s))return;
       $('dcLast').textContent='Última leitura registrada: '+labels[Number(s[0])]+
         (s[1]==='F'?' (recuperação após falha da GPU)':s[1]==='E'?' (falha)':'');
     }catch(ignore){}
   }
   setInterval(showDecoder,1500);
 }
 const directButton=$('directGpc'),directFile=$('directFile'),directNote=$('directNote');
 if(directButton&&directFile){
   directButton.onclick=()=>{if(!busy){directFile.value='';directFile.click();}};
   directFile.onchange=async()=>{
     const file=directFile.files[0];
     if(!file||busy)return;
     busy=true;version++;directButton.disabled=true;
     directNote.textContent='Lendo a gravação…';
     try{
       if(!file.path||!(/\.mp4$/i.test(file.path)))throw Error('Escolha o MP4 original.');
       const project=await host('proxyProject',[]);
       const d=await reference.describe(file.path);
       const ref=await reference(d.file,0,true);
       const name=localStorage.getItem('dc3.'+d.key+'.0')||d.views[0].label;
       const title=path.basename(d.file).replace(/\.mp4$/i,'')+' ['+name+']'+(path.basename(ref).includes('-AV-')?' + áudio':'');
       const rows=reference.chapters(d.file)||[],id='direct-'+Date.now();
       const cached=await host('begin',[id,d.key,rows.length]);
       if(cached!=='cached')for(let j=0;j<rows.length;j+=75)await host('append',[id,rows.slice(j,j+75)]);
       directNote.textContent=await host('directGpc',[project,id,ref,title,d.views[0].fps]);
     }catch(e){directNote.textContent=e.message||String(e);}
     finally{directButton.disabled=false;busy=false;last=null;poll();}
   };
 }
 if(minimal){
   const prefs=$('prefs'),home=$('switcher');
   function settings(open){
     if(open&&busy)return;
     home.hidden=open;prefs.hidden=!open;
     if(open&&previews)previews.pause();
     syncKeys();
     if(!open){draw();poll();}
   }
   $('openPrefs').onclick=()=>settings(true);
   $('goBack').onclick=()=>settings(false);
   $('emptyOpen').onclick=()=>directButton.click();
   prefs.addEventListener('toggle',e=>{
     if(e.target.tagName==='DETAILS'&&e.target.open)
       prefs.querySelectorAll('details').forEach(d=>{if(d!==e.target)d.open=false;});
   },true);
   document.addEventListener('keydown',e=>{
     if(e.key!=='Escape'||e.defaultPrevented)return;
     if(!$('keySettings').hidden)$('keyCancel').click();
     else if(!prefs.hidden)settings(false);
   });
   const fade=(el,ms)=>{
     let timer;
     new MutationObserver(()=>{
       clearTimeout(timer);el.hidden=false;
       const text=el.textContent;
       if(el===msg&&(/^\d+ faixas? ·/.test(text)||/^Selecione um trecho/.test(text))){el.hidden=true;return;}
       if(!text||el.classList.contains('error')||/confira|erro|falha|atenção|não |sem novo vínculo/i.test(text))return;
       timer=setTimeout(()=>{if(el.textContent===text)el.hidden=true;},ms);
     }).observe(el,{childList:true,characterData:true,subtree:true});
   };
   fade(msg,3200);fade(directNote,6500);fade($('avStatus'),4500);
 }
 function key(i){return 'dc3.'+model.key+'.'+i;}
 function label(i){return localStorage.getItem(key(i))||model.views[i].label;}
 function draw(){

   main.textContent='';$('names').hidden=true;$('rename').textContent='Renomear';$('rename').disabled=!model||model.multiple;
   if(previews)previews.reset();
   if(shorts)shorts.draw();
   if(proxies)proxies.draw();
   $('file').textContent=model?(model.count>1?model.count+' cortes · ':'')+(model.multiple?model.total+' gravações':path.basename(model.file)):'';
   if(minimal){
     $('empty').hidden=!!model;
     $('file').title=$('file').textContent;
     if(model&&model.count>1)$('file').textContent=model.count+' cortes'+(model.multiple?' · '+model.total+' gravações':'');
     if(!model)$('file').textContent='Sem seleção';
     $('openPrefs').disabled=busy;
     $('directGpc').disabled=busy;
   }
   syncKeys();
   if(!model)return;
   main.className=(model.common.length===4?'four ':'')+(previews&&previews.enabled()?'withFrames':'');
   model.views.forEach((v,i)=>{
     if(!model.common.includes(i))return;
     const b=document.createElement('button'),spec=document.createElement('small');
     b.style.setProperty('--c',colorFor(i));
     if(minimal){
         const text=document.createElement('span');text.className='camText';text.textContent=label(i);b.appendChild(text);
         b.oncontextmenu=e=>{e.preventDefault();if(!busy&&shortcuts)shortcuts.edit(i);};
       }else b.textContent=label(i);
       spec.textContent=model.multiple?("V"+(i+1)):v.w+' × '+v.h;b.appendChild(spec);
     b.title=model.multiple?'Faixa comum às gravações':'V'+(i+1)+' · '+Number(v.fps.toFixed(2))+' fps';
     if(minimal)b.title=label(i)+' · '+spec.textContent+' · '+b.title+' · Clique direito para editar';
     const binding=shortcuts && shortcuts.label(i);
     if(binding){
       const hint=document.createElement('kbd');
       hint.textContent=binding;
       b.appendChild(hint);b.title+=' · '+binding;
     }
     b.setAttribute('aria-pressed',String(model.active===i));
     if(model.active===i)b.className='active';
     if(previews)previews.attach(b,i);
     b.onclick=()=>choose(i);main.appendChild(b);
   });
   if(previews && previews.visible() && !polling)setTimeout(poll,0);
 }
 $('rename').onclick=()=>{
   if(!model||busy)return;
   const form=$('names');
   if(!form.hidden){
     form.querySelectorAll('input').forEach((input,i)=>{
       const name=input.value.trim();
       if(name)localStorage.setItem(key(i),name);else localStorage.removeItem(key(i));
     });draw();return;
   }
   form.textContent='';
   model.views.forEach((v,i)=>{
     const l=document.createElement('label'),input=document.createElement('input');
     l.textContent='V'+(i+1);input.placeholder=v.label;input.value=localStorage.getItem(key(i))||'';input.maxLength=26;
     l.appendChild(input);form.appendChild(l);
   });
   form.hidden=false;$('rename').textContent='Salvar';syncKeys();
   if(shorts)shorts.draw();
   if(previews)previews.pause();
 };
 async function poll(){
   if(busy||polling||document.hidden||(navigation&&navigation.jumping()))return;
   polling=true;const token=version;
   try{
     const want=previews && previews.visible();
     if(previews && !want)previews.pause();
     const snapshot=await host('peek',want?[true]:[]);
     if(token!==version)return;
     const now=want?snapshot.slice(snapshot.indexOf('\n')+1):snapshot;
     if(now===last){
       if(want)previews.update(snapshot,model);
       return;
     }
     last=now;model=null;draw();msg.className='';
     if(!now){msg.textContent='Selecione um trecho de vídeo na timeline.';return;}
     msg.textContent='Identificando faixas…';
     const rows=now.split('\n'),paths=[...new Set(rows.map(r=>r.split('|')[1]))];
     const sources=new Map(),keys=new Set();
     for(const file of paths){
       const d=await reference.describe(file);
       sources.set(file,d);keys.add(d.key);
     }
     if(token!==version)return;
     const all=Array.from(sources.values()),first=all[0];
     const title=(d,i)=>localStorage.getItem('dc3.'+d.key+'.'+i)||d.views[i].label;
     const common=first.views.map((_,i)=>i).filter(i=>all.every(d=>d.views[i] &&
       d.views[i].label===first.views[i].label && title(d,i)===title(first,i)));
     if(!common.length && !(shorts && all.every(d=>d.views.some(v=>v.h>v.w))))throw Error('Nenhuma faixa com o mesmo número e nome. Confira os nomes em cada gravação.');
     const active=all.every(d=>d.active===first.active)&&common.includes(first.active)?first.active:-1;
     model=Object.assign({},first,{active,sources,common,count:rows.length,total:keys.size,multiple:keys.size>1});
     draw();msg.textContent=common.length?common.length+' faixas · '+(active<0?'Seleção mista':label(active)):'Sem câmeras em comum. Cada gravação tem uma faixa vertical.';
     if(want)previews.update(snapshot,model);
   }catch(e){
     if(token===version){
       if(model){model=null;last=null;draw();}
       msg.className='error';msg.textContent=e.code==='ENOENT'?'Mídia offline. Abra Smart Relink para localizar a gravação.':e.message;
     }
   }
   finally{polling=false;if(navigation)navigation.sync();}
 }
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function restoreZoom(id){
   for(let attempt=0;attempt<2;attempt++){
     try{
       await wait(attempt?240:70);
       const state=await host('finishFX',[id,'attach']);
       if(state==='added')await wait(120);
       await host('finishFX',[id,'apply']);
       await wait(160);
       const [count,warning]=(await host('finishFX',[id,'verify'])).split('|');
       if(warning==='drift')throw Error('A curva ficou diferente da original. Confira a aceleração no Effect Controls.');
       return Number(count);
     }catch(err){
       if(err.message.startsWith('A curva'))throw Error('Imagem trocada. '+err.message);
       if(attempt)throw Error('Imagem trocada. Falha ao restaurar o zoom. '+err.message+' Confira a cópia da sequência.');
     }
   }
 }
 async function choose(angle){

   if(busy||!model||!model.common.includes(angle)||(navigation&&navigation.jumping()))return;
   if(minimal){$('openPrefs').disabled=true;$('directGpc').disabled=true;}
   const startedAt=Date.now();let imageAt=0;msg.title='';
   busy=true;version++;$('rename').disabled=true;syncKeys();
   if(shorts)shorts.draw();
   if(previews)previews.pause();
   main.querySelectorAll('button').forEach(b=>b.disabled=true);
   const n=model.count,name=label(angle);
   const warnings=new Set();
   let keyCount=0,completed=0,unverified=0,result='';
   msg.className='';msg.textContent='Conferindo os cortes…';
   try{
     if(!last || await host('peek',[])!==last)throw Error('Seleção alterada. Selecione novamente.');
     const originals={},jobs=new Map();
     for(const [file,d] of model.sources){
       if((await reference.describe(file)).key!==d.key)throw Error('Gravação alterada.');
       originals['p'+file]=d.file;
       const ref=await reference(d.file,angle,false);
       const title=path.basename(d.file).replace(/\.mp4$/i,'')+' ['+name+']'+(ref.includes('-AV-')?' + áudio':'');
       jobs.set(file,{ref,title,src:d.file,chapters:reference.chapters(d.file),key:d.key});
     }
     if(n>1 && Number(await host('prepare',[last,originals]))!==n)throw Error('Quantidade de cortes mudou.');
     for(let i=0;i<n;i++){
       msg.textContent=name+' · '+(i+1)+' de '+n;
       const [id,file]=(n>1?await host('focus',[i]):await host('inspect',[])).split('|');

       const d=await reference.describe(file);
       if(!jobs.has(file)||d.key!==jobs.get(file).key)throw Error('Gravação alterada.');
       const {src,ref,title,chapters}=jobs.get(file);
       const inline=chapters.length<=75&&JSON.stringify(chapters).length<8000;
       if(!inline){
         const cached=await host('begin',[id,d.key,chapters.length]);
         if(cached!=='cached')for(let j=0;j<chapters.length;j+=75)await host('append',[id,chapters.slice(j,j+75)]);
       }
       result=await host('change',[id,ref,name,title,src,n>1,inline?chapters:null,n===1?last:null]);
       imageAt=Date.now();
       const zoom=result.startsWith('@ZOOM@'),fast=result.startsWith('@FAST@');
       if(zoom||fast)result=result.slice(6);
       let linkError;
       const verifyAV=result.endsWith('@LINK');
       if(verifyAV&&!fast)await wait(90);
       try{
       if(result.startsWith('Áudio mantido'))warnings.add(result.split(' · ')[0]);
       if(result.endsWith('@LINK')){
         let status=await host('relink',[]);
         if(status==='@RETRY'){
           await new Promise(resolve=>setTimeout(resolve,120));
           status=await host('relink',[]);
         }

         result=result.slice(0,-5)+status;
       }
       }catch(err){linkError=err;}
       if(zoom){
         msg.textContent='Restaurando efeitos · '+(i+1)+' de '+n;
         keyCount+=await restoreZoom(id);
       }
       let confirmedDelay=false;
       if(fast){

         if(verifyAV){await wait(100);confirmedDelay=true;}
         try{await host('finishFX',[id,'verify']);}
         catch(_){keyCount+=await restoreZoom(id);}
       }
       if(verifyAV){
         const summary=result.slice(0,result.lastIndexOf(' • ')+3);
         for(let pass=0;pass<2;pass++){
           if(pass||!confirmedDelay)await wait(pass?130:100);
           const confirmed=await host('relink',[pass+1]);
           if(confirmed==='@RETRY'){
             if(pass)throw Error('Confira o vínculo do corte.');
             continue;
           }
           linkError=null;result=summary+confirmed;
           if(confirmed.startsWith('Vínculo solicitado')){unverified++;break;}
           if(confirmed.charAt(0)!=='~')break;
           if(pass)throw Error('O vínculo não se manteve. Confira o corte selecionado.');
           result=summary+confirmed.slice(1);
         }
       }
       if(linkError)throw linkError;
       if(n>1)await host('record',[i,ref]);
       completed++;
     }
     if(n>1)await host('restore',[]);
     model.active=angle;
     const current=await host('peek',[]);
     const updated=new Map();
     for(const row of current.split('\n')){
       const f=row.split('|')[1];
       if(f&&!updated.has(f))updated.set(f,await reference.describe(f));
     }
     model.sources=updated;last=current;
     if(!current||current.split('\n').length!==n)last=null;
     msg.textContent=n===1?result:name+' · '+completed+' cortes concluídos.'+(unverified?' Confira '+unverified+' vínculos.':'')+(warnings.size?' '+Array.from(warnings).join(' / '):'');
     const elapsed=Date.now()-startedAt;
     msg.textContent+=' · '+elapsed+' ms';
     msg.title=n===1?'Comando de imagem concluído em '+(imageAt-startedAt)+' ms. Total com verificações em '+elapsed+' ms.':'Tempo total dos cortes selecionados.';
     if(keyCount)msg.textContent+=' · '+keyCount+' keyframes verificados. Confira as curvas.';
   }catch(e){
     msg.className='error';msg.textContent=(n>1?completed+' de '+n+' confirmados. ':'')+e.message;
     if(completed>0 || e.message.includes('Imagem trocada')){
       last=await host('peek',[]).catch(()=>null);
       if(n===1 && last && !last.includes('\n')){
         const file=last.split('|')[1],d=await reference.describe(file).catch(()=>null);
         if(d){model.sources=new Map([[file,d]]);model.active=d.active;}else model=null;
       }else model=null;
     }
   }finally{busy=false;draw();}
 }
 setInterval(poll,window.MCSAudio&&window.MCSKeys&&window.MCSAudio.fast?220:700);poll();
})();
