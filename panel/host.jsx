var GPDirect=(function(){
 function fail(msg){throw Error(msg);}
 function pathOf(p){return String(p.getMediaPath()).replace(/\//g,"\\");}
 function selected(all,src){
   var batch=[],used={};
   var seq=app.project.activeSequence;
   if(!seq)fail("Abra a timeline e selecione um trecho de vídeo.");
   var pair=null, tracks=seq.videoTracks;
   for(var i=0;i<tracks.numTracks;i++){
     var clips=tracks[i].clips;
     for(var j=0;j<clips.numItems;j++){
       var c=clips[j];
       if(!c.isSelected())continue;
       if(pair && !all)fail("Selecione apenas um vídeo. O áudio pode ficar selecionado.");
       pair=validate({seq:seq,c:c,track:i});
       if(tracks[i].isLocked && tracks[i].isLocked())fail("Faixa de vídeo bloqueada.");
       if(all){
         var original=typeof src==="string"?src:src["p"+pair.path];
         if(!original)fail("Origem não identificada.");
         checkFX(pair,snapshotFX(c));
         pair.original=original;
         var group=audioFor(pair,original,true);pair.audio=group;
         for(var g=0;g<group.length;g++){
           var key="a"+group[g][1];
           if(used[key])fail("Dois vídeos compartilham o mesmo áudio.");
           used[key]=true;
         }
         batch.push(pair);
       }
     }
   }
   if(!pair)fail("Selecione o trecho de vídeo na timeline.");
   return all?batch:pair;
 }

 function fxKind(c){
   var name=String(c.matchName||c.displayName||"").toLowerCase();
   if(/^(transform|transformar|transformação)$/i.test(String(c.displayName||"").replace(/^\s+|\s+$/g,"")))return "transform";
   if(/^(ae\.)?adbe geometry2?$/.test(name) || /^(transform|transformar|transformação)$/.test(name))return "transform";
   if(/(^|[. ])(motion|movimento)$/.test(name))return "motion";
   if(/(^|[. ])(opacity|opacidade)$/.test(name))return "opacity";
   if(/time[ _-]*(remap|warp)|remapeamento de tempo/.test(name))return "time";
   return "";
 }
 function fxValue(x){
   if(typeof x==="boolean" || (typeof x==="number" && isFinite(x)))return x;
   if(x && typeof x==="object" && x.length===2 && typeof x[0]==="number" && typeof x[1]==="number" && isFinite(x[0]) && isFinite(x[1]))return [x[0],x[1]];
   fail("Valor de efeito incompatível. Troca cancelada.");
 }
 function fxEqual(a,b){
   if(typeof a==="object" && a && a.length===2)return b && b.length===2 && fxEqual(a[0],b[0]) && fxEqual(a[1],b[1]);
   return a===b || (b!==null && typeof b!=="undefined" && Math.abs(Number(a)-Number(b))<0.00001);
 }
 function curveTime(ticks){var t=new Time();t.ticks=String(ticks);return t;}
 function differs(a,b){
   if(typeof a==="object")return !b || differs(a[0],b[0]) || differs(a[1],b[1]);
   return typeof b!=="number" || Math.abs(a-b)>0.00005*Math.max(1,Math.abs(a),Math.abs(b));
 }
 function between(a,b,f){
   if(typeof a==="object")return [between(a[0],b[0],f),between(a[1],b[1],f)];
   return a+(b-a)*f;
 }
 function captureCurve(p,row){
   row.samples=[];
   if(!p.getValueAtTime || row.keys.length<2)return;
   for(var k=1;k<row.keys.length;k++){
     var a=row.keys[k-1],b=row.keys[k],linear=true,hold=true;
     if(typeof a.value==="boolean")continue;
     for(var n=1;n<=3;n++){
       var tick=String(Math.round(Number(a.ticks)+(Number(b.ticks)-Number(a.ticks))*n/4));
       var value=fxValue(p.getValueAtTime(curveTime(tick)));
       row.samples.push({ticks:tick,value:value});
       if(differs(value,between(a.value,b.value,n/4)))linear=false;
       if(differs(value,a.value))hold=false;
     }
     if(!linear && hold)a.mode=4;
     else if(!linear){a.mode=5;b.mode=5;}
   }
 }
 function snapshotFX(clip){
   var cs=clip.components,fx={rows:[],count:0,transforms:[]},seen={};
   if(!cs || !cs.numItems)fail("O Premiere não expôs os efeitos. Corte preservado.");
   for(var i=0;i<cs.numItems;i++){
     var c=cs[i],kind=fxKind(c),ps=c.properties;
     if(kind==="time"){
       if(ps && ps.numItems && ps[0].isTimeVarying() && (ps[0].getKeys()||[]).length)fail("Remapeamento de tempo animado. Troca cancelada.");
       continue;
     }
     if(kind==="transform")kind+=""+fx.transforms.length;
     if(!kind || seen[kind])fail("Efeito adicional: "+(c.displayName||c.matchName)+". Troca cancelada para preservar o efeito.");
     seen[kind]=true;
     if(kind.indexOf("transform")===0)fx.transforms.push({match:String(c.matchName||""),name:String(c.displayName||"Transform")});
     if(!ps || !ps.numItems)fail("Não consegui ler "+c.displayName+".");
     for(var j=0;j<ps.numItems;j++){
       var prop=ps[j],row={kind:kind,index:j,name:String(prop.displayName),keys:[]};
       if(/mask|máscara/i.test(row.name))fail("Máscara detectada. Troca cancelada.");
       var varying=prop.isTimeVarying(),keys=varying?prop.getKeys():null;
       if(keys && keys.length){
         for(var k=0;k<keys.length;k++){
           row.keys.push({ticks:String(keys[k].ticks),value:fxValue(prop.getValueAtKey(keys[k]))});
           fx.count++;
         }
       }else{
         row.value=fxValue(varying?prop.getValueAtTime(clip.inPoint):prop.getValue());
       }
       captureCurve(prop,row);
       fx.rows.push(row);
     }
   }
   if(!seen.motion || !fx.rows.length)fail("Movimento indisponível. Corte preservado.");
   return fx;
 }
 function transformTarget(seq,index,clip,info){
   if(app.project.activeSequence.sequenceID!==seq.sequenceID)fail("Sequência alterada.");
   app.enableQE();
   var qs=qe.project.getActiveSequence(),tr=qs && qs.getVideoTrackAt(index),target=null,def=null;
   if(!tr)fail("Transform: faixa indisponível.");
   for(var i=0;i<tr.numItems;i++){
     var q=tr.getItemAt(i);
     if(!q || !q.start || !q.end || q.type==="Empty" || q.type==="Transition")continue;
     if(String(q.start.ticks)===String(clip.start.ticks) && String(q.end.ticks)===String(clip.end.ticks)){
       if(target)fail("Transform: dois itens na mesma posição.");
       target=q;
     }
   }
   if(!target || !target.addVideoEffect)fail("Transform: não localizei o corte na faixa V"+(index+1)+".");
   var names=[info.name,"Transform","Transformar","Transformação"];
   if(info.match)try{def=qe.project.getVideoEffectByName(info.match,true);}catch(ignore){}
   for(i=0;!def && i<names.length;i++)try{def=qe.project.getVideoEffectByName(names[i]);}catch(ignore2){}
   if(!def)fail("Transform indisponível no Premiere.");
   return {clip:target,effect:def};
 }
 function checkFX(pair,fx){
   for(var i=0;i<fx.transforms.length;i++)transformTarget(pair.seq,pair.track,pair.c,fx.transforms[i]);
 }
 function addTransform(seq,index,clip,info,ordinal){
   var target=transformTarget(seq,index,clip,info);
   target.clip.addVideoEffect(target.effect);
   var list=seq.videoTracks[index].clips;
   for(var i=0;i<list.numItems;i++)if(list[i].nodeId===clip.nodeId){
     var fresh=list[i],cs=fresh.components;
     for(var j=0;j<cs.numItems;j++)if(fxKind(cs[j])==="transform" && ordinal--===0){
       if(info.match && String(cs[j].matchName)!==info.match)fail("Transform de outra versão.");
       return fresh;
     }
   }
   fail("O Premiere não confirmou o Transform.");
 }
 function restoreFX(clip,fx,verify){
   var dest={},cs=clip.components,i,j;
   if(!fx.rows.length)return;
   var ordinal=0;
   fx.drift=false;
   for(i=0;i<cs.numItems;i++){
     var kind=fxKind(cs[i]);
     if(kind==="transform"){
       var info=fx.transforms[ordinal];
       if(!info || (info.match && String(cs[i].matchName)!==info.match))fail("Transform incompatível.");
       kind+=String(ordinal++);
     }
     dest[kind]=cs[i].properties;
   }
   function param(r){
     var ps=dest[r.kind],p=ps && ps[r.index];
     if(!p || String(p.displayName)!==r.name)fail("Parâmetro ausente: "+r.name);
     return p;
   }
   // Uniform Scale affects how Premiere interprets the other scale controls.
   if(!verify)for(var pass=0;pass<2;pass++)for(i=0;i<fx.rows.length;i++){
     var r=fx.rows[i],p=param(r),first=(r.kind==="motion" && r.index===3) || (r.kind.indexOf("transform")===0 && /uniform|composition|composição/i.test(r.name));
     if(first!==(pass===0))continue;
     if(r.keys.length){
       if(!p.isTimeVarying())p.setTimeVarying(true);
       var old=p.getKeys();
       if(old && old.length)for(j=old.length-1;j>=0;j--)p.removeKey(old[j]);
       for(j=0;j<r.keys.length;j++){
         var t=new Time();t.ticks=r.keys[j].ticks;
         p.addKey(t);p.setValueAtKey(t,r.keys[j].value,j===r.keys.length-1?1:0);
       }
       for(j=0;j<r.keys.length;j++)if(r.keys[j].mode){
         if(!p.setInterpolationTypeAtKey)fail("Interpolação indisponível: "+r.name);
         var code=p.setInterpolationTypeAtKey(curveTime(r.keys[j].ticks),r.keys[j].mode,true);
         if(typeof code==="number" && code!==0)fail("Interpolação recusada: "+r.name);
       }
     }else{
       if(p.isTimeVarying())p.setTimeVarying(false);
       if(!fxEqual(r.value,p.getValue()))p.setValue(r.value,1);
     }
   }
   for(i=0;i<fx.rows.length;i++){
     var row=fx.rows[i],prop=param(row);
     if(row.keys.length){
       var keys=prop.getKeys();
       if(!keys || keys.length!==row.keys.length)fail(row.name+" · quantidade de keyframes");
       for(j=0;j<keys.length;j++){
         if(String(keys[j].ticks)!==row.keys[j].ticks || !fxEqual(row.keys[j].value,prop.getValueAtKey(keys[j])))fail(row.name+" · keyframe "+(j+1));
       }
       if(verify)for(j=0;j<row.samples.length;j++){
         var sample=row.samples[j];
         if(differs(sample.value,prop.getValueAtTime(curveTime(sample.ticks))))fx.drift=true;
       }
     }else if(!fxEqual(row.value,prop.getValue()))fail(row.name+" · valor");
   }
 }
 function validate(pair){
   var seq=pair.seq;
   var x=pair.c, path=pathOf(x.projectItem);
   if(!/\.(mp4|gpc)$/i.test(path))fail("Selecione o MP4 original ou um trecho do MultiCam Switch.");
   if(x.getSpeed()!==1 || x.isSpeedReversed() || x.disabled)fail("Use um trecho ativo em velocidade normal.");
   var ticks=Number(seq.timebase);
   if(!(ticks>0) || Math.abs((x.outPoint.seconds-x.inPoint.seconds)-x.duration.seconds)>ticks/254016000000*0.51)
      fail("Duração ou velocidade incompatível.");
   pair.path=path;
   pair.id=[seq.sequenceID,pair.track,x.nodeId,x.start.ticks,x.end.ticks,x.inPoint.ticks,x.outPoint.ticks,x.projectItem.nodeId].join(":");
   return pair;
 }
 function inspect(){
   try{var s=selected();return "OK|"+s.id+"|"+s.path;}
   catch(e){return "ERR|"+e;}
 }
 function find(bin,path){
    for(var k=0;k<bin.children.numItems;k++){
      var item=bin.children[k];
      if(item.type===ProjectItemType.BIN){var sub=find(item,path);if(sub)return sub;}
      else if(pathOf(item).toLowerCase()===path.toLowerCase())return item;
    }
    return null;
 }
 var pending="", chapters=[];
 // Cache only immutable MP4 chapters. Timeline and ProjectItem markers are always reread.
 var chapterCache=[],chapterUpload=null;
 function begin(id,key,count){
   pending=id;chapters=[];chapterUpload=null;
   if(key&&count>0){
     for(var i=0;i<chapterCache.length;i++){
       var entry=chapterCache[i];
       if(entry.key===key && entry.rows.length===count){
         chapters=entry.rows.slice(0);return "OK|cached";
       }
     }
     chapterUpload={key:key,count:count};
   }
   return "OK|";
 }
 function append(id,rows){
   if(pending!==id)return "ERR|Seleção alterada.";
   for(var i=0;i<rows.length;i++)chapters.push(rows[i]);
   if(chapterUpload&&chapters.length===chapterUpload.count){
     chapterCache.push({key:chapterUpload.key,rows:chapters.slice(0)});
     if(chapterCache.length>4)chapterCache.shift();
     chapterUpload=null;
   }
   return "OK|";
 }
 function markers(item,master,current,frame){
   var dst=item.getMarkers(),seen={},todo=[],i,colors={},priority={},missing=0;
   var names={green:0,verde:0,red:1,vermelho:1,purple:2,roxo:2,orange:3,laranja:3,yellow:4,amarelo:4,white:5,branco:5,blue:6,azul:6,cyan:7,ciano:7};
   function tag(name){
     var a=/^\s*[\(\[]\s*([a-z]+)\s*[\)\]]/i.exec(name);
     return a && typeof names[a[1].toLowerCase()]==="number"?names[a[1].toLowerCase()]:-1;
   }
   function readColor(m,idx){
     var c;
     try{c=m.getColorByIndex(idx);}catch(ignore){}
     if(typeof c!=="number")try{c=m.getColorByIndex();}catch(ignore){}
     return typeof c==="number" && c>=0 && c<=7?c:-1;
   }
   function keyFor(t,n){return "$"+n+"|"+Math.round(t/frame);}
   function colorFor(k,c,rank){
     if(c>=0 && (!priority[k] || priority[k]<rank)){colors[k]=c;priority[k]=rank;}
   }
   if(!dst)fail("O Premiere recusou marcadores neste GPC.");
   function add(t,name,source,existing,index,original){
     var key=keyFor(t,name);
     if(!existing && source)colorFor(key,readColor(source,index),original?4:1);
     colorFor(key,tag(name),original?3:2);
     if(seen[key])return;
     seen[key]=true;
     if(!existing)todo.push([t,name,source]);
   }
   function collect(p,existing){
     if(!p)return;
     var mc=p.getMarkers();
     if(!mc || !mc.numMarkers)return;
     var n=mc.numMarkers,m=mc.getFirstMarker();
     for(var j=0;m && j<n;j++){
       add(m.start.seconds,String(m.name||""),m,existing,j,p===master);
       if(j+1<n)m=mc.getNextMarker(m);
     }
   }
   collect(item,true);collect(master,false);
   if(current.nodeId!==item.nodeId && (!master || current.nodeId!==master.nodeId))collect(current,false);
   for(i=0;i<chapters.length;i++)add(chapters[i][0],chapters[i][1]||"Capítulo "+(i+1),null,false);
   for(i=0;i<todo.length;i++){
     var row=todo[i],src=row[2],m=dst.createMarker(row[0]);
     if(!m)fail("Não consegui criar "+row[1]);
     m.name=row[1];
     if(src){
       if(src.comments)m.comments=src.comments;
       if(src.end.seconds>row[0])try{m.end=src.end.seconds;}catch(e){}

     }
     if(!src || src.type==="Chapter")try{m.setTypeAsChapter();}catch(e){}
     if(String(m.name||"")!==row[1] || Math.abs(m.start.seconds-row[0])>frame)fail("Confira o marcador "+row[1]);
   }
   var total=dst.numMarkers,cur=total?dst.getFirstMarker():null;
   for(i=0;i<total && cur;i++){
      var key=keyFor(cur.start.seconds,String(cur.name||"")),want=colors[key];
      if(typeof want==="number" && readColor(cur,i)!==want){
         try{cur.setColorByIndex(want,i);}catch(ignore){}
         if(readColor(cur,i)!==want){
           try{cur.setColorByIndex(want);}catch(ignore){}
           if(readColor(cur,i)!==want)missing++;
         }
      }
      if(i+1<total)cur=dst.getNextMarker(cur);
   }
   return total+" marcadores"+(missing?" ("+missing+" cores não confirmadas)":"");
 }
 function recordingAudio(path,src,ref){
   if(path.toLowerCase()===src.toLowerCase())return true;
   var k=String(ref).match(/-([0-9a-f]{24})\.gpc$/i);
   return !!(k&&String(path).toLowerCase().slice(-32)==="-av-"+k[1].toLowerCase()+".gpc");
 }
 function audioFor(s,src,strict){
   var ids=linked(s.c),notes={};
   var tracks=s.seq.audioTracks,v=s.c,out=[],tol=Number(s.seq.timebase)/254016000000*0.51;
   for(var i=0;i<tracks.numTracks;i++){
     var clips=tracks[i].clips;
     for(var j=0;j<clips.numItems;j++){
       var a=clips[j];
       var direct=ids && ids["x"+a.nodeId];
       if(!direct && a.start.seconds>=v.end.seconds-tol){if(strict)continue;break;}
       if(!direct && (a.end.seconds<=v.start.seconds+tol || !a.projectItem || !recordingAudio(pathOf(a.projectItem),src,s.path)))continue;
       var aligned=Math.abs((a.inPoint.seconds-v.inPoint.seconds)-(a.start.seconds-v.start.seconds))<=tol;
       var same=Math.abs(a.start.seconds-v.start.seconds)<=tol && Math.abs(a.end.seconds-v.end.seconds)<=tol;
       if(direct&&!strict){
         if(tracks[i].isLocked&&tracks[i].isLocked())fail("Desbloqueie A"+(i+1)+" para manter o vínculo.");
         out.push([i,String(a.nodeId),a.start.ticks,a.end.ticks,a.inPoint.ticks,a.outPoint.ticks]);continue;
       }
       if(strict){
         var locked=tracks[i].isLocked && tracks[i].isLocked();
         var at="A"+(i+1)+" em "+v.start.seconds.toFixed(2)+" s";
         var back=linked(a),bound=direct || (back && back["x"+v.nodeId]);
         if(bound){
           if(locked)fail(at+" está vinculada e bloqueada. Desbloqueie A"+(i+1)+" para manter o vínculo.");
           out.push([i,String(a.nodeId),a.start.ticks,a.end.ticks,a.inPoint.ticks,a.outPoint.ticks]);
           continue;
         }
         if(locked || !same || !aligned){
           notes["A"+(i+1)]=locked?"bloqueada":!same?"cortes diferentes":"fora de sincronia";
           continue;
         }
       }
       if(aligned && (same || a.isSelected()))out.push([i,String(a.nodeId),a.start.ticks,a.end.ticks,a.inPoint.ticks,a.outPoint.ticks]);
       else if(a.isSelected() || aligned || same)fail("Áudio com limites ou sincronismo diferentes. Confira os cortes e a seleção.");
     }
   }
   out.note="";
   for(var k in notes)if(notes.hasOwnProperty(k))out.note+=k+" ("+notes[k]+") ";
   return out;
 }
 var task=null;
 function linked(c){
   try{
     var l=c.getLinkedItems();
     if(!l)return null;
     var n=typeof l.numItems==="number"?l.numItems:l.length;
     if(typeof n!=="number")return null;
     var ids={};
     for(var i=0;i<n;i++)ids["x"+l[i].nodeId]=true;
     return ids;
   }catch(ignore){return null;}
 }
 function link(seq,video,group,previous){
   task=null;
   if(!group.length){video.setSelected(1,1);return "sem áudio correspondente";}
   task={previous:previous,seq:seq.sequenceID,video:String(video.nodeId),start:video.start.ticks,end:video.end.ticks,group:group,tries:0};
   video.setSelected(1,1);
   return "@LINK";
 }
 function relink(check){
   try{
     var seq=app.project.activeSequence,t=task,i,j,video=null;
     if(!t || !seq || t.seq!==seq.sequenceID)fail("A sequência mudou.");
     var picked=seq.getSelection(),matched=[],allowed={};
     for(i=0;i<picked.length;i++){
       var c=picked[i];
       if(String(c.nodeId)===t.video && c.start.ticks===t.start && c.end.ticks===t.end)video=c;
     }
     if(!video)fail("A seleção mudou. Clique no mesmo ângulo para refazer o vínculo.");
     allowed["x"+video.nodeId]=true;
     for(i=0;i<t.group.length;i++){
       var g=t.group[i],list=seq.audioTracks[g[0]].clips;
       for(j=0;j<list.numItems;j++){
         var a=list[j];
         if(String(a.nodeId)===g[1] && a.start.ticks===g[2] && a.end.ticks===g[3] && a.inPoint.ticks===g[4] && a.outPoint.ticks===g[5]){
           matched.push(a);allowed["x"+a.nodeId]=true;break;
         }
       }
     }
     if(matched.length!==t.group.length)fail("Os cortes de áudio mudaram.");
     function verified(){
       var ids=linked(video);
       var uncertain=false;
       for(var k=0;k<matched.length;k++){
         var back=linked(matched[k]);
         if(ids&&!ids["x"+matched[k].nodeId])return false;
         if((check||!ids)&&back&&!back["x"+video.nodeId])return false;
         if(!ids&&!back)uncertain=true;
       }
       if(uncertain)return null;
       return true;
     }
     var initial=verified();
     if(initial===null&&check)return "OK|Vínculo solicitado. Confira com Seleção vinculada ativa.";
     if(initial===true)return "OK|"+matched.length+" áudio(s) vinculado(s)";
     var residual=false;
     for(i=0;i<=matched.length;i++){
       var part=i===matched.length?video:matched[i],ids=linked(part);
       if(ids)for(var k in ids)if(ids.hasOwnProperty(k)){
          if(!allowed[k]&&t.previous&&k==="x"+t.previous){
            var gone=true;
            for(var vi=0;vi<seq.videoTracks.numTracks;vi++){
              var all=seq.videoTracks[vi].clips;
              for(var ci=0;ci<all.numItems;ci++)if(String(all[ci].nodeId)===t.previous){gone=false;break;}
              if(!gone)break;
            }
            if(gone){residual=true;continue;}
          }
          if(!allowed[k])fail("Já existe vínculo com outro corte. Nada foi desvinculado.");
          if(k!=="x"+part.nodeId)residual=true;
       }
     }
     function select(){
       var prev=seq.getSelection(),j;
       for(j=0;j<prev.length;j++)prev[j].setSelected(0,0);
       video.setSelected(1,1);
       for(j=0;j<matched.length;j++)matched[j].setSelected(1,1);
       var selectedNow=seq.getSelection();
       if(selectedNow.length!==matched.length+1)fail("Confira o bloqueio das faixas de áudio.");
       for(j=0;j<selectedNow.length;j++)if(!allowed["x"+selectedNow[j].nodeId])fail("Seleção inesperada.");
     }
     select();
     if(residual && (t.tries===0||check) && (!t.cleared||check===1)){
       seq.unlinkSelection();t.cleared=true;select();
     }
     t.tries++;
     var result=seq.linkSelection(),state=verified();
     if(state===true || (!check && state===null && result===true))return (check?"OK|~":"OK|")+matched.length+" áudio(s) vinculado(s)";
     if(t.tries===1 && (state===false || result===false))return "OK|@RETRY";
     if(state===null && result!==false)return "OK|Vínculo solicitado. Confira com Seleção vinculada ativa.";
     fail("Vínculo recusado. Vídeo e áudios selecionados. Confira a seleção antes de usar Ctrl+L.");
   }catch(e){return "ERR|Vínculo — "+String(e);}
 }
 // Optional first line for the preview. Keep the editing snapshot unchanged.
 // Only populated while the marker drawer is open. Navigation never edits a clip or a marker.
 var nav=null,navFocus=null;
 function navTicks(t){
   var n=Number(t.ticks);
   return isFinite(n)?n:Math.round(Number(t.seconds)*254016000000);
 }
 function navCount(mc){return mc?Number(mc.numMarkers)||0:0;}
 function navCollection(p){try{return p.getMarkers();}catch(e){return null;}}
 function navStamp(seq,items){
   var rows=[],counts={};
   for(var i=0;i<items.length;i++){
     var x=items[i];
     if(x.mediaType!=="Video" || !x.projectItem)continue;
     var p=x.projectItem,id="$"+p.nodeId;
     if(typeof counts[id]==="undefined")counts[id]=navCount(navCollection(p));
     rows.push([x.nodeId,p.nodeId,x.start.ticks,x.end.ticks,x.inPoint.ticks,x.outPoint.ticks,counts[id],x.disabled?1:0].join(","));
   }
   return [seq.sequenceID,seq.timebase,navCount(seq.markers),rows.sort().join(";")].join("/");
 }
 function markerStamp(){
   try{var seq=app.project.activeSequence;return "OK|"+(seq?navStamp(seq,seq.getSelection()):"");}
   catch(e){return "ERR|Confira a sequência ativa.";}
 }
 function markerClose(token){
   if(nav && token===nav.token){nav=null;navFocus=null;}
   return "OK|";
 }
 function markerStart(token,snapshot,originals){
   try{
     var p=app.project,seq=p.activeSequence;
     if(!seq)fail("Abra uma sequência para ver os marcadores.");
     if(peek()!=="OK|"+snapshot)fail("Seleção alterada. Atualize a lista.");
     var items=seq.getSelection(),frame=Number(seq.timebase),map={},masters={},out=[];
     if(!(frame>0))fail("Tempo da sequência indisponível.");
     var state={token:token,sid:String(seq.sequenceID),frame:frame,clips:[],groups:[],group:0};
     function group(id,mc){
       if(typeof map[id]==="number")return map[id];
       map[id]=state.groups.length;
       state.groups.push({mc:mc,n:navCount(mc),i:0,next:null,entries:[]});
       return map[id];
     }
     group("sequence",seq.markers);
     out.push(encodeURIComponent(navStamp(seq,items))+"|"+frame);
     for(var i=0;i<items.length;i++){
       var v=items[i];
       if(v.mediaType!=="Video" || !v.projectItem)continue;
       var item=v.projectItem,file=pathOf(item),src=originals["p"+file];
       if(!src)continue;
       try{validate({seq:seq,c:v,track:0});}catch(invalid){continue;}
       var key="$"+item.nodeId,g=typeof map[key]==="number"?map[key]:group(key,navCollection(item)),master=g;
       if(src.toLowerCase()!==file.toLowerCase()){
         var mk="$"+src;
         if(typeof masters[mk]==="undefined"){
           var original=null;
           try{original=find(p.rootItem,src);}catch(ignore){}
           masters[mk]=original?group("$"+original.nodeId,navCollection(original)):-1;
         }
         if(masters[mk]!==-1)master=masters[mk];
       }
       state.clips.push({id:String(v.nodeId),pid:String(item.nodeId),file:file,g:g,master:master});
       out.push([encodeURIComponent(file),g,master,v.start.ticks,v.end.ticks,v.inPoint.ticks,v.outPoint.ticks].join("|"));
     }
     nav=state;return "OK|"+out.join("\n");
   }catch(e){nav=null;return "ERR|"+e;}
 }
 function markerPage(token){
   try{
     var seq=app.project.activeSequence;
     if(!nav || nav.token!==token || !seq || String(seq.sequenceID)!==nav.sid)fail("Sequência alterada. Atualize a lista.");
     var out=[],bytes=0;
     while(nav.group<nav.groups.length && out.length<96 && bytes<20000){
       var g=nav.groups[nav.group];
       if(g.i>=g.n){nav.group++;continue;}
       if(navCount(g.mc)!==g.n)fail("Marcadores alterados. Atualize a lista.");
       var m=g.i?g.next:g.mc.getFirstMarker();
       if(!m)fail("Não foi possível ler a lista completa. Atualize os marcadores.");
       var c=-1;
       try{c=m.getColorByIndex(g.i);}catch(ignore){}
       if(typeof c!=="number" || c<0 || c>7)try{c=m.getColorByIndex();}catch(ignore){}
       if(typeof c!=="number" || c<0 || c>7)c=-1;
       var name=String(m.name||"");
       if(!name)try{name=String(m.comments||"");}catch(ignore){}
       var ticks=navTicks(m.start);
       var line=[nav.group,g.i,ticks,c,encodeURIComponent(name)].join("|");
       g.entries.push({m:m,t:ticks});
       out.push(line);bytes+=line.length;g.i++;
       g.next=g.i<g.n?g.mc.getNextMarker(m):null;
     }
     return "OK|"+(nav.group<nav.groups.length?"1":"0")+"\n"+out.join("\n");
   }catch(e){return "ERR|"+e;}
 }
 function markerGo(token,slot,source,group,index){
   try{
     var seq=app.project.activeSequence;
     if(!nav || nav.token!==token || !seq || String(seq.sequenceID)!==nav.sid || Number(seq.timebase)!==nav.frame)
       fail("Sequência alterada. Atualize os marcadores.");
     var t=Number(source),f=nav.frame,x=null,i;
     if(!isFinite(t) || t<0)fail("Posição inválida.");
     if(group>=0){
       var list=nav.groups[group],entry=list && list.entries[index];
       if(!entry || navCount(list.mc)!==list.n || Math.abs(entry.t-t)>16 || Math.abs(navTicks(entry.m.start)-t)>16)
         fail("Marcador alterado. Atualize a lista.");
     }
     var target=t,items=seq.getSelection();
     if(slot>=0){
       var clip=nav.clips[slot];
       if(!clip || (group>=0 && group!==clip.g && group!==clip.master))fail("Corte inválido.");
       for(i=0;i<items.length;i++){
         var v=items[i];
         if(v.mediaType==="Video" && String(v.nodeId)===clip.id && v.projectItem &&
            String(v.projectItem.nodeId)===clip.pid && pathOf(v.projectItem)===clip.file){x=v;break;}
       }
       if(!x)fail("O corte mudou. Atualize os marcadores.");
       validate({seq:seq,c:x,track:0});
       var a=navTicks(x.start),b=navTicks(x.end),from=navTicks(x.inPoint);
       if(t<from-16 || t>=navTicks(x.outPoint)-16)fail("O marcador saiu do corte. Atualize a lista.");
       target=Math.min(Math.round(b/f)-1,Math.max(Math.round(a/f),Math.round((a+t-from)/f)))*f;
     }else{
       if(group!==0)fail("Marcador de sequência inválido.");
       target=Math.round(target/f)*f;
     }
     if(!isFinite(target) || target<0)fail("Tempo inválido.");
     var ok=seq.setPlayerPosition(String(Math.round(target))),actual=navTicks(seq.getPlayerPosition());
     if(ok===false || !isFinite(actual) || Math.abs(actual-target)>f*0.51)fail("Confira o cursor no Premiere.");
     navFocus={sid:nav.sid,t:actual,id:x?String(x.nodeId):""};
     var hit=0;
     for(i=0;i<items.length;i++){
       var q=items[i];
       if(q.mediaType==="Video" && actual>=navTicks(q.start) && actual<navTicks(q.end)){hit=1;break;}
     }
     return "OK|"+actual+"|"+hit;
   }catch(e){return "ERR|"+e;}
 }
 function previewTime(seq,items){
   try{
     var pos=seq.getPlayerPosition(),cursor=Number(pos.seconds);
     if(navFocus && (navFocus.sid!==String(seq.sequenceID) || Math.abs(navFocus.t-navTicks(pos))>16))navFocus=null;
     if(!isFinite(cursor))return "";
     var pick=null,start=0,inside=false;
     for(var i=0;i<items.length;i++){
       var x=items[i];
       if(x.mediaType!=="Video" || !x.projectItem)continue;
       var a=Number(x.start.seconds),b=Number(x.end.seconds);
       if(!isFinite(a) || !(b>a))continue;
       var hit=cursor>=a && cursor<b;
       if(hit && navFocus && navFocus.id===String(x.nodeId)){pick=x;start=a;inside=true;break;}
       if(!pick || (hit && !inside) || (hit===inside && (hit?a>start:a<start))){
         pick=x;start=a;inside=hit;
       }
     }
     if((navFocus && !inside) || !pick || pick.disabled || pick.getSpeed()!==1 || pick.isSpeedReversed())return "";
     var t=Number(pick.inPoint.seconds)+(inside?cursor-start:0);
     if(!isFinite(t) || t<0 || t>=Number(pick.outPoint.seconds))return "";
     return pick.nodeId+"|"+t.toFixed(9)+"|"+(inside?"cursor":"in");
   }catch(e){return "";}
 }
 function peek(withPreview){
   try{
     var seq=app.project.activeSequence,rows=[];
     if(!seq)return withPreview===true?"OK|\n":"OK|";
     var items=seq.getSelection();
     for(var i=0;i<items.length;i++){
       var v=items[i];
       if(v.mediaType==="Video" && v.projectItem)rows.push(v.nodeId+"|"+pathOf(v.projectItem));
     }
     return "OK|"+(withPreview===true?previewTime(seq,items)+"\n":"")+rows.sort().join("\n");
   }catch(e){return "ERR|Confira a seleção.";}
 }
 var plan=[],sid="",done=[];
 function prepare(snapshot,src){
   try{
     plan=[];done=[];
     if(!snapshot || peek()!=="OK|"+snapshot)fail("A seleção mudou.");
     var pairs=selected(true,src),rows=[];
     sid=pairs[0].seq.sequenceID;
     for(var i=0;i<pairs.length;i++){
       var p=pairs[i];
       rows.push(p.c.nodeId+"|"+p.path);
       plan.push({audio:p.audio,original:p.original,id:p.id,track:p.track,path:p.path,start:p.c.start.ticks});
     }
     if(rows.sort().join("\n")!==snapshot)fail("Confira os vídeos selecionados.");
     return "OK|"+plan.length;
   }catch(e){plan=[];return "ERR|"+e;}
 }
 function focus(n,src){
   try{
     var seq=app.project.activeSequence,p=plan[n];
     if(!seq || seq.sequenceID!==sid || !p || n!==done.length)fail("A sequência mudou.");
     var tr=seq.videoTracks[p.track],list=tr.clips;
     for(var i=0;i<list.numItems;i++){
       var c=list[i];
       if(c.start.ticks!==p.start)continue;
       var pair=validate({seq:seq,c:c,track:p.track});
       if(pair.id!==p.id || pair.path!==p.path)fail("O corte mudou.");
       if(audioFor(pair,p.original,true).join("|")!==p.audio.join("|"))fail("O áudio mudou após a seleção.");
       var old=seq.getSelection();
       for(var k=0;k<old.length;k++)old[k].setSelected(0,0);
       c.setSelected(1,1);
       if(selected().id!==p.id)fail("Seleção inesperada.");
       return "OK|"+p.id+"|"+p.path;
     }
     fail("Corte não encontrado.");
   }catch(e){return "ERR|"+e;}
 }
 function record(n,path){
   try{
     var s=selected(),p=plan[n];
     if(n!==done.length || s.seq.sequenceID!==sid || s.track!==p.track || s.c.start.ticks!==p.start || s.path.toLowerCase()!==path.toLowerCase())fail("Confira o corte atual.");
     done.push({id:s.c.nodeId,audio:task && task.video===String(s.c.nodeId)?task.group:[]});
     return "OK|";
   }catch(e){return "ERR|"+e;}
 }
 function restore(){
   try{
     var seq=app.project.activeSequence;
     if(!seq || seq.sequenceID!==sid || done.length!==plan.length)fail("Confira a seleção.");
     for(var i=0;i<done.length;i++){
       var p=plan[i],list=seq.videoTracks[p.track].clips;
       for(var j=0;j<list.numItems;j++)if(list[j].nodeId===done[i].id){
         var group=done[i].audio;
         for(var k=0;k<group.length;k++){
           var a=seq.audioTracks[group[k][0]].clips;
           for(var m=0;m<a.numItems;m++)if(String(a[m].nodeId)===group[k][1]){a[m].setSelected(1,0);break;}
         }
         list[j].setSelected(1,i===done.length-1?1:0);break;
       }
     }
     return "OK|";
   }catch(e){return "ERR|"+e;}
 }
 var savedZoom=null;
 function finishFX(id,step){
   try{
     var t=savedZoom,seq=app.project.activeSequence;
     if(!t || t.id!==id || !seq || t.seq!==seq.sequenceID)fail("Sequência ou corte alterado.");
     var clips=seq.videoTracks[t.track].clips,clip=null;
     for(var i=0;i<clips.numItems;i++){
       var c=clips[i];
       if(c.nodeId===t.node && c.projectItem.nodeId===t.item && String(c.start.ticks)===t.start &&
          String(c.end.ticks)===t.end && String(c.inPoint.ticks)===t.origin){clip=c;break;}
     }
     if(!clip)fail("O corte substituído mudou ou saiu da timeline.");
     if(step==="guard"){
       var chosen=selected();
       if(chosen.track!==t.track || chosen.c.nodeId!==t.node)fail("Selecione apenas o último corte trocado.");
       return "OK|";
     }
     var cs=clip.components,found=0;
     if(!cs || !cs.numItems)fail("Movimento indisponível.");
     for(i=0;i<cs.numItems;i++)if(fxKind(cs[i])==="transform")found++;
     if(found>t.fx.transforms.length)fail("Há um Transform a mais no destino.");
     if(found<t.fx.transforms.length){
       if(step!=="attach")fail("Transform ausente.");
       for(var z=found;z<t.fx.transforms.length;z++)clip=addTransform(seq,t.track,clip,t.fx.transforms[z],z);
       return "OK|added";
     }
     if(step==="attach")return "OK|ready";
     restoreFX(clip,t.fx,step==="verify");
     return "OK|"+t.fx.count+(t.fx.drift?"|drift":"");
   }catch(e){return "ERR|"+String(e);}
 }
 function change(id,path,label,title,src,batchMode,inlineRows,snapshot){
   var changed=false,stage="seleção";
   try{
     if(snapshot && peek()!=="OK|"+snapshot)fail("Seleção alterada. Selecione novamente.");
     if(inlineRows){begin(id);append(id,inlineRows);}
     var s=selected(),p=app.project;
     if(s.id!==id)fail("A seleção mudou. Clique de novo.");
     if(!src || pending!==id || chapterUpload)fail("Selecione o clipe novamente.");
     if(!/^(CAMERA|JOGO|TRACK[0-9]+)-[a-f0-9]{24}\.gpc$/i.test(path.split(/[\\\/]/).pop()))fail("Troca bloqueada. A referência deve conter apenas vídeo.");
     var same=s.path.toLowerCase()===path.toLowerCase(),group=audioFor(s,src,batchMode);
     if(batchMode && (!plan[done.length] || plan[done.length].id!==id || group.join("|")!==plan[done.length].audio.join("|")))fail("O vínculo mudou. Selecione os cortes novamente.");
     var clip=s.c,seq=s.seq,start=clip.start.seconds,end=clip.end.seconds,from=clip.inPoint.seconds,to=clip.outPoint.seconds;
     var tol=Number(seq.timebase)/254016000000*0.49;
     var previousVideo=String(clip.nodeId),position=String(clip.start.ticks),finish=String(clip.end.ticks),origin=String(clip.inPoint.ticks);
     var track=seq.videoTracks[s.track];
     if(!/^[0-9]+$/.test(position) || Math.abs(Number(position)/254016000000-start)>tol ||
        Math.abs((end-start)-(to-from))>0.000001)fail("Posição ou duração incompatível. Timeline preservada.");
     function around(){
       var found=[],clips=track.clips;
       for(var i=0;i<clips.numItems;i++){
         var z=clips[i];
         if(String(z.start.ticks)===position && String(z.end.ticks)===finish)continue;
         if(z.end.seconds>start+tol && z.start.seconds<end-tol)fail("Sobreposição detectada.");
         if(Math.abs(z.end.seconds-start)<tol || Math.abs(z.start.seconds-end)<tol)
          found.push([z.projectItem.nodeId,z.start.ticks,z.end.ticks,z.inPoint.ticks,z.outPoint.ticks].join(":"));
       }
       return found.join("|");
     }
     stage="leitura de efeitos";
     var fx=same?null:snapshotFX(clip);
     if(fx)checkFX(s,fx);
     var neighbors=around();
     stage="importação";
     var item=same?clip.projectItem:find(p.rootItem,path);
     if(!item){
        var bin=null;
        for(var i=0;i<p.rootItem.children.numItems;i++){
           var b=p.rootItem.children[i];
           if(b.type===ProjectItemType.BIN && b.name==="MultiCam Switch")bin=b;
        }
        if(!bin)bin=p.rootItem.createBin("MultiCam Switch");
        p.importFiles([path],true,bin,false);item=find(p.rootItem,path);
     }
     if(!item || item.isOffline())fail("Confira se o Premiere carregou o importador DuoCam.prm e se o original está disponível.");
     if(title && /^(CAMERA|JOGO|TRACK[0-9]+)-(AV-)?[a-f0-9]+[.]gpc$/i.test(item.name))item.name=title;
     stage="marcadores";
     var master=s.path.toLowerCase()===src.toLowerCase()?clip.projectItem:find(p.rootItem,src);
     var count=markers(item,master,clip.projectItem,Number(seq.timebase)/254016000000);
     var summary=(group.note?"Áudio mantido sem novo vínculo: "+group.note+" · ":"")+label+" • "+count+" • ";
     if(same){stage="vínculo";return "OK|"+summary+link(seq,clip,group);}
     stage="marcas de vídeo";
     item.clearInPoint();item.clearOutPoint();
     var mode=/-AV-[a-f0-9]{24}\.gpc$/i.test(path)?4:1;
     item.setInPoint(from,mode);item.setOutPoint(to,mode);
     if(Math.abs(item.getInPoint(1).seconds-from)>tol || Math.abs(item.getOutPoint(1).seconds-to)>tol)
        fail("O Premiere não confirmou os limites do corte. Timeline preservada.");
     if(selected().id!==id || around()!==neighbors)fail("A seleção mudou durante a importação.");
     stage="troca de imagem";
     changed=true;
     track.overwriteClip(item,position);
     var list=seq.videoTracks[s.track].clips;
     for(var n=0;n<list.numItems;n++){
        var result=list[n];
        if(String(result.start.ticks)===position && result.projectItem.nodeId===item.nodeId &&
           String(result.end.ticks)===finish && String(result.inPoint.ticks)===origin && around()===neighbors){
           stage="vínculo";changed=false;
           savedZoom={id:id,seq:seq.sequenceID,track:s.track,node:result.nodeId,item:item.nodeId,start:position,end:finish,origin:origin,fx:fx};
           var quick=false;
           if(fx.count===0 && !fx.transforms.length){
             try{
               var dest=snapshotFX(result);
               if(!dest.count && !dest.transforms.length && dest.rows.length===fx.rows.length){
                 restoreFX(result,fx,true);
                 quick=true;
               }
             }catch(defer){quick=false;}
           }
           return (quick?"OK|@FAST@":"OK|@ZOOM@")+summary+link(seq,result,group,previousVideo);
        }
     }
     fail("O corte, a origem ou um trecho vizinho não coincidiu com a seleção.");
   }catch(e){return "ERR|"+stage+" — "+String(e)+(changed?" Confira o corte e use Ctrl+Z se necessário.":"");}
 }
 // Build a vertical edit in a verified duplicate. Never edit source TrackItems.
 function shortPlan(snapshot){
   var seq=app.project.activeSequence,items=seq && seq.getSelection(),rows=[],duration=0;
   if(!seq || !snapshot || peek()!=="OK|"+snapshot)fail("Seleção alterada. Confira os cortes.");
   var frame=Number(seq.timebase),ids=[String(seq.sequenceID),String(seq.timebase)],i;
   if(!(frame>0))fail("Tempo de sequência indisponível.");
   for(i=0;i<items.length;i++){
     var v=items[i];
     if(v.mediaType!=="Video")continue;
     var s=validate({seq:seq,c:v,track:0});
     var a=navTicks(v.start),b=navTicks(v.end),from=navTicks(v.inPoint),to=navTicks(v.outPoint);
     if(!(a>=0 && b>a && from>=0 && Math.abs((b-a)-(to-from))<32))fail("Use cortes em velocidade normal.");
     rows.push({start:a,end:b,from:from,to:to,file:s.path,clip:v,stamp:s.id});
   }
   if(!rows.length)fail("Selecione ao menos um trecho de vídeo.");
   rows.sort(function(a,b){return a.start-b.start;});
   for(i=0;i<rows.length;i++){
     var r=rows[i];
     if(i && r.start<rows[i-1].end-16)fail("Há vídeos selecionados sobrepostos. Selecione só um vídeo por instante.");
     ids.push(r.stamp);r.pos=duration;duration+=r.end-r.start;r.finish=duration;
   }
   return {source:seq,id:String(seq.sequenceID),rows:rows,frame:frame,length:duration,signature:ids.join(";")};
 }
 var shortChapters={};
 function shortInspect(snapshot){
   shortChapters={};
   try{return "OK|"+shortPlan(snapshot).signature;}catch(e){return "ERR|"+e;}
 }
 function shortAppend(file,rows){
   var key="$"+file;
   if(!shortChapters[key])shortChapters[key]=[];
   for(var i=0;i<rows.length;i++)shortChapters[key].push(rows[i]);
   return "OK|";
 }
 function shortName(p,source){
   var used={},i,n=1;
   for(i=0;i<p.sequences.numSequences;i++)used["$"+p.sequences[i].name]=true;
   var stem=String(source.name||"Sequência").slice(0,72);
   function name(){return "Short "+(n<10?"0":"")+n+" - "+stem;}
   while(used["$"+name()])n++;
   return name();
 }
 function shortItems(p,plan,jobs){
   var byPath={},bin=null,rows=plan.rows;
   for(var i=0;i<rows.length;i++){
     var r=rows[i],j=jobs["p"+r.file];
     if(!j || !(j.h>j.w && j.w>0) || !/\.gpc$/i.test(j.ref) || !/\.mp4$/i.test(j.src))fail("Referência vertical inválida.");
     r.job=j;
     if(byPath["$"+j.ref]){r.item=byPath["$"+j.ref];continue;}
     var it=find(p.rootItem,j.ref),fresh=!it;
     if(!it){
       if(!bin){
         for(var k=0;k<p.rootItem.children.numItems;k++){
           var b=p.rootItem.children[k];
           if(b.type===ProjectItemType.BIN && b.name==="MultiCam Switch")bin=b;
         }
         if(!bin)bin=p.rootItem.createBin("MultiCam Switch");
       }
       p.importFiles([j.ref],true,bin,false);it=find(p.rootItem,j.ref);
     }
     if(!it || it.isOffline())fail("Não consegui abrir a câmera vertical. Confira o leitor DuoCam.prm.");
     if(fresh){
       it.name=j.title;
       var master=r.file.toLowerCase()===j.src.toLowerCase()?r.clip.projectItem:find(p.rootItem,j.src);
       var old=chapters;
       try{chapters=shortChapters["$"+j.src]||[];markers(it,master,r.clip.projectItem,plan.frame/254016000000);}
       finally{chapters=old;}
     }
     byPath["$"+j.ref]=it;r.item=it;
   }
 }
 function shortClone(p,plan,before){
   var i,list=p.sequences;
   for(i=0;i<list.numSequences;i++)before["$"+list[i].sequenceID]=true;
   if(!before["$"+plan.id])fail("Sequência de origem não identificada.");
   var ok=plan.source.clone(),created=[];
   list=p.sequences;
   for(i=0;i<list.numSequences;i++){
     var seq=list[i];
     if(seq.sequenceID && !before["$"+seq.sequenceID])created.push(seq);
   }
   if(ok===false || created.length!==1 || String(created[0].sequenceID)===plan.id ||
      (plan.source.projectItem && created[0].projectItem && plan.source.projectItem.nodeId &&
       String(plan.source.projectItem.nodeId)===String(created[0].projectItem.nodeId)))
     fail("Não consegui identificar uma única cópia. Confira o painel Projeto.");
   return created[0];
 }
 function shortSelectNone(seq){
   var list=seq.getSelection();
   for(var i=0;i<list.length;i++)list[i].setSelected(0,0);
 }
 function shortUnlock(seq){
   var sets=[seq.videoTracks,seq.audioTracks],i,j,k,any=false;
   shortSelectNone(seq);
   for(k=0;k<sets.length;k++)for(i=0;i<sets[k].numTracks;i++){
     var tr=sets[k][i];
     if(tr.isLocked && tr.isLocked()){
       if(tr.setLocked)tr.setLocked(0);
       if(tr.isLocked())fail("A cópia tem uma faixa bloqueada. Desbloqueie "+(k?"A":"V")+(i+1)+" antes de criar o Short.");
     }
     for(j=0;j<tr.clips.numItems;j++){tr.clips[j].setSelected(1,0);any=true;}
   }
   if(any && seq.unlinkSelection)seq.unlinkSelection();
   shortSelectNone(seq);
 }
 function shortDimensions(seq,frame){
   var cfg=seq.getSettings();
   if(Number(seq.frameSizeHorizontal)!==1080 || Number(seq.frameSizeVertical)!==1920){
     cfg.videoFrameWidth=1080;cfg.videoFrameHeight=1920;
     seq.setSettings(cfg);
   }
   if(Number(seq.frameSizeHorizontal)!==1080 || Number(seq.frameSizeVertical)!==1920 ||
      Number(seq.timebase)!==frame)fail("O Premiere não confirmou 1080 × 1920 com o FPS original.");
 }
 function shortVideo(seq,row){
   var it=row.item,tol=0.000001,R=254016000000,from=row.from/R,to=row.to/R;
   var oldIn=it.getInPoint(1).seconds,oldOut=it.getOutPoint(1).seconds;
   function setRange(a,b){
     it.clearInPoint();it.clearOutPoint();
     if(a>0)it.setInPoint(a,1);
     if(b>a)it.setOutPoint(b,1);
   }
   try{
     setRange(from,to);
     if(Math.abs(it.getInPoint(1).seconds-from)>tol || Math.abs(it.getOutPoint(1).seconds-to)>tol)
       fail("Entrada ou saída vertical não confirmada.");
     seq.videoTracks[0].overwriteClip(it,String(row.pos));
   }finally{
     setRange(oldIn,oldOut);
   }
   var clips=seq.videoTracks[0].clips,c=clips[clips.numItems-1];
   if(!shortVideoOK(c,row))fail("Duração ou entrada do vídeo divergente. Confira a faixa vertical.");
   var scale=100*Math.min(1080/row.job.w,1920/row.job.h);
   if(Math.abs(scale-100)>0.001){
     var prop=null;
     for(var i=0;i<c.components.numItems;i++){
       var comp=c.components[i];
       if(fxKind(comp)!=="motion")continue;
       for(var j=0;j<comp.properties.numItems;j++){
         var q=comp.properties[j];
         if(/^(scale|escala)$/i.test(String(q.displayName))){prop=q;break;}
       }
       if(!prop)prop=comp.properties[1];
       break;
     }
     if(!prop || typeof prop.getValue()!=="number")fail("Escala vertical indisponível.");
     prop.setValue(scale,1);
     if(Math.abs(prop.getValue()-scale)>0.1)fail("A escala da faixa vertical não foi confirmada.");
   }
   return c;
 }
 function shortVideoOK(c,row){
   return c && c.projectItem && String(c.projectItem.nodeId)===String(row.item.nodeId) &&
     Math.abs(navTicks(c.start)-row.pos)<32 && Math.abs(navTicks(c.end)-row.finish)<32 &&
     Math.abs(navTicks(c.inPoint)-row.from)<32 && Math.abs(navTicks(c.outPoint)-row.to)<32;
 }
 function shortRanges(rows){
   var ranges=[];
   for(var i=0;i<rows.length;i++){
     var r=rows[i],prev=ranges[ranges.length-1];
     if(prev && Math.abs(prev.end-r.start)<32)prev.end=r.end;
     else ranges.push({start:r.start,end:r.end,pos:r.pos});
   }
   return ranges;
 }
 function shortAudioPlan(seq,ranges,video,jobs){
   var tracks=[],t,i,k;
   for(t=0;t<seq.audioTracks.numTracks;t++){
     var tr=seq.audioTracks[t],list=tr.clips,want=[],cut={},boundaries=[];
     for(i=0;i<list.numItems;i++){
       var c=list[i],s=navTicks(c.start),e=navTicks(c.end);
       // Match the cuts of the recording, but do not split continuous music at adjacent edits.
       var parts=ranges,origin="";
       try{origin=pathOf(c.projectItem).toLowerCase();}catch(ignore){}
       if(origin && ranges.length!==video.length){
         for(var j=0;j<video.length;j++){
           var pic=video[j],ref=jobs["p"+pic.file];
           if(ref && recordingAudio(origin,ref.src,ref.ref) && pic.start<e && pic.end>s &&
              Math.abs((navTicks(c.inPoint)-s)-(pic.from-pic.start))<7938001){parts=video;break;}
         }
       }
       for(k=0;k<parts.length;k++){
         var r=parts[k];
         if(s>=r.end-16)continue;
         if(e<=r.start+16)break;
         var left=Math.max(s,r.start),right=Math.min(e,r.end);
         if(right<=left+16)continue;
         var from=navTicks(c.inPoint),to=navTicks(c.outPoint);
         if(!c.projectItem)fail("Áudio sem origem em A"+(t+1)+".");
         if(left>s+16 || right<e-16){
           if(c.getSpeed()!==1 || c.isSpeedReversed() || Math.abs((e-s)-(to-from))>254016000)
             fail("Apare o áudio com velocidade alterada em A"+(t+1)+" antes de continuar.");
           if(left>s+16 && !cut["$"+left]){cut["$"+left]=true;boundaries.push(left);}
           if(right<e-16 && !cut["$"+right]){cut["$"+right]=true;boundaries.push(right);}
         }
         want.push({id:String(c.projectItem.nodeId),sourceIndex:i,left:left,right:right,
           start:r.pos+(left-r.start),end:r.pos+(right-r.start),from:from+(left-s),to:to-(e-right),disabled:!!c.disabled});
       }
     }
     tracks.push({want:want,boundaries:boundaries,muted:tr.isMuted?!!tr.isMuted():null});
   }
   return tracks;
 }
 function shortSplit(seq,trIndex,tick){
   // QE is needed only when a continuous sound spans an edge. The working
   // copy has its own ID and unique name. Never send QE a command in the source.
   try{
     if(String(app.project.activeSequence.sequenceID)!==String(seq.sequenceID))return;
     app.enableQE();
     seq.setPlayerPosition(String(tick));
     var q=qe.project.getActiveSequence();
     if(!q || String(q.name)!==String(seq.name) ||
        String(app.project.activeSequence.sequenceID)!==String(seq.sequenceID) ||
        Math.abs(navTicks(seq.getPlayerPosition())-tick)>16)return;
     var code=q.CTI && q.CTI.timecode;
     if(!code)code=curveTime(tick).getFormatted(seq.getSettings().videoFrameRate,seq.videoDisplayFormat);
     if(code)q.getAudioTrackAt(trIndex).razor(String(code),true,true);
   }catch(ignore){}
 }
 function shortAudioOK(c,w){
   // Allow at most one 32 kHz sample of rounding, not a video frame.
   var eps=7938001;
   return c && c.projectItem && String(c.projectItem.nodeId)===w.id &&
     !!c.disabled===w.disabled && Math.abs(navTicks(c.start)-w.start)<eps &&
     Math.abs(navTicks(c.end)-w.end)<eps && Math.abs(navTicks(c.inPoint)-w.from)<eps &&
     Math.abs(navTicks(c.outPoint)-w.to)<eps;
 }
 function shortPosition(c,w){
   if(shortAudioOK(c,w))return;
   var eps=7938001;
   // Trim a solitary overlap if the native cut was not available.
   if(navTicks(c.end)>w.right+eps)c.end=curveTime(w.right);
   if(navTicks(c.start)<w.left-eps){
     c.inPoint=curveTime(w.from);
     if(navTicks(c.start)<w.left-eps)c.start=curveTime(w.left);
   }
   var delta=w.start-navTicks(c.start);
   if(Math.abs(delta)>16){
     try{c.move(curveTime(delta));}catch(ignore){}
     if(Math.abs(navTicks(c.start)-w.start)>16)c.start=curveTime(w.start);
   }
   if(!shortAudioOK(c,w)){
     if(Math.abs(navTicks(c.end)-w.end)>=eps)c.end=curveTime(w.end);
     if(Math.abs(navTicks(c.inPoint)-w.from)>=eps)c.inPoint=curveTime(w.from);
     if(Math.abs(navTicks(c.outPoint)-w.to)>=eps)c.outPoint=curveTime(w.to);
   }
 }
 function shortAudio(seq,tracks,ranges){
   var t,i,k;
   for(t=0;t<tracks.length;t++){
     var cuts=tracks[t].boundaries;
     for(i=0;i<cuts.length;i++)shortSplit(seq,t,cuts[i]);
   }
   for(t=0;t<tracks.length;t++){
     var tr=seq.audioTracks[t],want=tracks[t].want;
     for(i=tr.clips.numItems-1;i>=0;i--){
       var c=tr.clips[i],s=navTicks(c.start),e=navTicks(c.end),hits=0;
       for(k=0;k<ranges.length;k++){
         if(e>ranges[k].start+16 && s<ranges[k].end-16)hits++;
       }
       if(hits>1)fail("A"+(t+1)+" atravessa intervalos separados. Corte esse áudio nos limites dos trechos e tente de novo.");
       if(!hits)c.remove(false,false);
     }
     // An uncut sound can stay continuous over adjacent pictures. Never
     // bridge an omitted interval or coalesce different source clips.
     if(tr.clips.numItems<want.length){
       for(i=want.length-1;i>0;i--){
         var prev=want[i-1],next=want[i];
         if(prev.sourceIndex!==next.sourceIndex || prev.id!==next.id ||
            prev.right!==next.left || prev.end!==next.start || prev.to!==next.from)continue;
         for(k=0;k<tr.clips.numItems;k++){
           var uncut=tr.clips[k];
           if(navTicks(uncut.start)<next.left-16 && navTicks(uncut.end)>next.left+16){
             prev.right=next.right;prev.end=next.end;prev.to=next.to;want.splice(i,1);break;
           }
         }
       }
     }
     if(tr.clips.numItems!==want.length)fail("Quantidade de trechos diferente em A"+(t+1)+".");
     for(i=0;i<want.length;i++){
       var part=tr.clips[i],w=want[i];
       if(!part.projectItem || String(part.projectItem.nodeId)!==w.id)fail("Origem do áudio mudou em A"+(t+1)+".");
       shortPosition(part,w);
       if(!shortAudioOK(tr.clips[i],w))fail("Não consegui manter o sincronismo em A"+(t+1)+". Confira os limites do áudio.");
     }
   }
 }
 function shortVerifyAudio(seq,tracks){
   var used=0;
   if(tracks.length!==seq.audioTracks.numTracks)fail("Número de faixas de áudio alterado.");
   for(var t=0;t<tracks.length;t++){
     var tr=seq.audioTracks[t],want=tracks[t].want;
     if(tr.clips.numItems!==want.length || (tracks[t].muted!==null && !!tr.isMuted()!==tracks[t].muted))
       fail("Confira a faixa A"+(t+1)+".");
     if(want.length)used++;
     for(var i=0;i<want.length;i++)if(!shortAudioOK(tr.clips[i],want[i]))fail("Verificação final de áudio falhou em A"+(t+1)+".");
   }
   return used;
 }
 function shortLinks(seq,rows){
   var links=0,uncertain=0;
   for(var i=0;i<rows.length;i++){
     var r=rows[i],group=[],video=seq.videoTracks[0].clips[i],source=r.job.src.toLowerCase();
     for(var t=0;t<seq.audioTracks.numTracks;t++){
       var clips=seq.audioTracks[t].clips;
       for(var j=0;j<clips.numItems;j++){
         var a=clips[j];
         if(navTicks(a.start)>r.pos+7938000)break;
         if(Math.abs(navTicks(a.start)-r.pos)>7938000 || Math.abs(navTicks(a.end)-r.finish)>7938000 ||
            Math.abs(navTicks(a.inPoint)-r.from)>7938000 || !recordingAudio(pathOf(a.projectItem),source,r.job.ref))continue;
         group.push([t,String(a.nodeId),a.start.ticks,a.end.ticks,a.inPoint.ticks,a.outPoint.ticks]);
       }
     }
     if(!group.length)continue;
     shortSelectNone(seq);
     try{
       link(seq,video,group);
       var result=relink();
       if(result==="OK|@RETRY")result=relink();
       if(/^OK\|\d+ /.test(result))links++;
       else uncertain++;
     }catch(e){uncertain++;}
     task=null;
   }
   shortSelectNone(seq);
   return {links:links,uncertain:uncertain};
 }
 function shortMarkers(seq,ranges){
   // Read only this duplicate's sequence markers. Source media markers are shared.
   var mc=seq.markers,n=navCount(mc),m=n?mc.getFirstMarker():null,keep=[],i;
   if(!n)return;
   for(i=0;m && i<n;i++){
     var t=navTicks(m.start),end=m.end?navTicks(m.end):t;
     for(var k=0;k<ranges.length;k++){
       var r=ranges[k];
       if(t>=r.start && t<r.end){
         var color=-1;
         try{color=m.getColorByIndex(i);}catch(ignore){}
         keep.push({name:m.name,comments:m.comments,color:color,type:m.type,
          at:r.pos+(t-r.start),finish:r.pos+(Math.min(r.end,end)-r.start)});
         break;
       }
     }
     if(i+1<n)m=mc.getNextMarker(m);
   }
   for(i=0;i<n;i++)mc.deleteMarker(mc.getFirstMarker());
   if(navCount(mc))fail("Marcadores antigos ainda presentes na cópia.");
   for(i=0;i<keep.length;i++){
     var a=keep[i];
     m=mc.createMarker(a.at/254016000000);
     m.name=a.name||"";if(a.comments)m.comments=a.comments;
     if(a.finish>a.at)m.end=a.finish/254016000000;
     if(a.type==="Chapter")m.setTypeAsChapter();
     if(a.color>=0)m.setColorByIndex(a.color,i);
   }
 }
 function shortBuild(snapshot,signature,jobs){
   var p=app.project,info=null,copy=null,createdID="",before={},stage="seleção",warnings=[],oldTask=task;
   try{
     info=shortPlan(snapshot);
     if(info.signature!==signature)fail("Os cortes mudaram. Selecione novamente.");
     var ranges=shortRanges(info.rows),title=shortName(p,info.source),i,k;
     stage="áudio da origem";
     var tracks=shortAudioPlan(info.source,ranges,info.rows,jobs);
     stage="leitura da câmera vertical";
     shortItems(p,info,jobs);
     if(shortPlan(snapshot).signature!==signature)fail("A edição mudou durante a importação.");
     stage="nova sequência";
     copy=shortClone(p,info,before);
     createdID=String(copy.sequenceID);
     if(!createdID || before["$"+createdID] || createdID===info.id)fail("A cópia não foi confirmada.");
     function guard(){
       if(!copy || createdID===info.id || String(copy.sequenceID)!==createdID ||
          !p.activeSequence || String(p.activeSequence.sequenceID)!==createdID)fail("A sequência ativa mudou.");
     }
     copy.name=title;
     if(String(copy.name)!==title && copy.projectItem)copy.projectItem.name=title;
     if(String(copy.name)!==title)fail("Não consegui identificar a cópia pelo novo nome.");
     if(!p.activeSequence || String(p.activeSequence.sequenceID)!==createdID)p.openSequence(createdID);
     guard();
     if(!copy.videoTracks.numTracks)fail("Sequência sem faixa de vídeo.");
     if(copy.markers && copy.markers===info.source.markers && navCount(copy.markers))fail("A cópia compartilha marcadores com a origem.");
     stage="faixas da cópia";
     shortUnlock(copy);guard();
     for(k=0;k<copy.videoTracks.numTracks;k++){
       var tr=copy.videoTracks[k];
       for(i=tr.clips.numItems-1;i>=0;i--)tr.clips[i].remove(false,false);
       if(tr.clips.numItems)fail("Não consegui preparar V"+(k+1)+" na cópia.");
     }
     if(copy.videoTracks[0].isMuted && copy.videoTracks[0].isMuted())copy.videoTracks[0].setMute(0);
     stage="formato vertical";
     shortDimensions(copy,info.frame);guard();
     stage="montagem do áudio";
     shortAudio(copy,tracks,ranges);guard();
     stage="marcadores da sequência";
     shortMarkers(copy,ranges);
     for(i=0;i<info.rows.length;i++){
       stage="vídeo "+(i+1)+" de "+info.rows.length;
       guard();shortVideo(copy,info.rows[i]);
     }
     stage="vínculos";
     guard();
     var links=shortLinks(copy,info.rows);
     if(links.uncertain)warnings.push("Confira o vínculo de "+links.uncertain+" corte(s).");
     stage="conferência final";
     guard();
     if(copy.videoTracks[0].clips.numItems!==info.rows.length)fail("Número inesperado de cortes.");
     for(i=0;i<info.rows.length;i++)
       if(!shortVideoOK(copy.videoTracks[0].clips[i],info.rows[i]))fail("O corte "+(i+1)+" ficou diferente.");
     var audioCount=shortVerifyAudio(copy,tracks);
     if(audioCount && links.links+links.uncertain<info.rows.length)warnings.push("Áudios sem cortes coincidentes ficam independentes.");
     if(Number(copy.frameSizeHorizontal)!==1080 || Number(copy.frameSizeVertical)!==1920)fail("Confira o tamanho da sequência.");
     try{copy.setInPoint(0);copy.setOutPoint(info.length/254016000000);}catch(e){warnings.push("Confira a saída da sequência.");}
     try{copy.setPlayerPosition("0");copy.videoTracks[0].clips[0].setSelected(1,1);}catch(ignore){}
     return "OK|"+[info.rows.length,info.length,audioCount,links.links,warnings.join(" "),copy.name].join("|");
   }catch(e){
     var note="";
     if(copy && info && createdID && createdID!==info.id && !before["$"+createdID]){
       try{
         if(p.activeSequence && String(p.activeSequence.sequenceID)===createdID)p.openSequence(info.id);
         if(String(copy.sequenceID)===createdID && p.activeSequence && String(p.activeSequence.sequenceID)===info.id &&
            p.deleteSequence(copy)===true)note=" A cópia incompleta foi removida.";
         else note=" Confira a cópia incompleta no projeto.";
       }catch(ignored){note=" Confira a cópia incompleta no projeto.";}
     }
     return "ERR|Criar Short · "+stage+" — "+String(e)+note;
   }finally{task=oldTask;shortChapters={};}
 }
 function matchInspect(){
   try{
     var s=selected();
     if(!/\.(gpc|mp4)$/i.test(s.path))fail("Selecione um vídeo do MultiCam Switch.");
     return "OK|"+s.id+"|"+s.path+"|"+s.seq.getPlayerPosition().seconds;
   }catch(e){return "ERR|"+String(e);}
 }
 function sourceAV(id,ref,title,atPress){
   try{
     var s=selected(),p=app.project,root=p.rootItem,it=find(root,ref),bin=null;
     if(s.id!==id)fail("Seleção alterada.");
     if(!it){
       for(var k=0;k<root.children.numItems;k++){
         var b=root.children[k];
         if(b.type===ProjectItemType.BIN&&b.name==="MultiCam Switch")bin=b;
       }
       if(!bin)bin=root.createBin("MultiCam Switch");
       p.importFiles([ref],true,bin,false);it=find(root,ref);
       if(it)it.name=title;
     }
     if(!it||it.isOffline()||selected().id!==id)fail("Confira a seleção e o arquivo original.");
     var x=s.c,at=atPress===undefined?s.seq.getPlayerPosition().seconds:Number(atPress);
     var from=x.inPoint.seconds;
     if(at>=x.start.seconds&&at<x.end.seconds)from+=at-x.start.seconds;
     it.clearInPoint();it.clearOutPoint();
     it.setInPoint(from,4);it.setOutPoint(x.outPoint.seconds,4);
     var opened=app.sourceMonitor.openProjectItem(it);
     if(typeof opened==="number"&&opened!==0)fail("Não foi possível abrir a Source.");
     return "OK|Entrada no ponto escolhido. Confira I e O na Source.";
   }catch(e){return "ERR|Source — "+String(e);}
 }
 function proxySwitch(toggle){
   try{
     var on=Number(app.getEnableProxies())===1;
     if(toggle)app.setEnableProxies(on?0:1);
     var current=Number(app.getEnableProxies())===1;
     if(toggle&&current===on)throw Error();
     return current?"OK|1":"OK|0";
   }catch(e){return "ERR|Use Toggle Proxies no Monitor do Programa.";}
 }
 function relinkItems(token,plan){
   try{
     if(proxyProject()!=="OK|"+token)fail("O projeto mudou. Examine novamente.");
     var items={},rows=[],todo=[],i,j,entry,it,done=[],proxyCount=0,issues=[];
     function norm(path){return String(path||"").replace(/\//g,"\\").toLowerCase();}
     function proxy(it){try{return String(it.getProxyPath()||"").replace(/\//g,"\\");}catch(e){return "";}}
     function walk(bin){
       for(var n=0;n<bin.children.numItems;n++){
         var x=bin.children[n],path="";
         if(x.type===ProjectItemType.BIN){walk(x);continue;}
         try{path=pathOf(x);}catch(skip){continue;}
         if(!/\.(mp4|gpc)$/i.test(path))continue;
         var id=String(x.nodeId);
         items["x"+id]=x;
         if(!plan)rows.push([id,path,proxy(x)].join("|"));
       }
     }
     walk(app.project.rootItem);
     if(!plan)return "OK|"+rows.join("\n");
     for(i=0;i<plan.length;i++){
       entry=plan[i];it=items["x"+entry.id];
       if(!it||norm(pathOf(it))!==norm(entry.old)||norm(proxy(it))!==norm(entry.beforeProxy))
         fail("A mídia mudou. Examine novamente.");
       if(norm(entry.old)!==norm(entry.next)&&!it.canChangeMediaPath())fail("O Premiere não permite reconectar "+it.name+".");
       todo.push(it);
     }
     try{
       for(i=0;i<plan.length;i++){
         entry=plan[i];it=todo[i];
         if(norm(entry.old)===norm(entry.next))continue;
         done.push(i);
         it.changeMediaPath(entry.next,false);
         if(norm(pathOf(it))!==norm(entry.next)||it.isOffline())fail("O Premiere não confirmou "+it.name+".");
       }
     }catch(problem){
       var partial=false;
       for(j=done.length-1;j>=0;j--){
         i=done[j];it=todo[i];
         try{
           if(norm(pathOf(it))!==norm(plan[i].old))it.changeMediaPath(plan[i].old,false);
           if(norm(pathOf(it))!==norm(plan[i].old))partial=true;
         }catch(ignore){partial=true;}
       }
       fail(String(problem)+(partial?" Reversão incompleta. Reabra a cópia salva sem salvar estas mudanças.":" Confira o projeto antes de salvar."));
     }
     for(i=0;i<plan.length;i++){
       entry=plan[i];it=todo[i];
       if(!entry.mov)continue;
       try{
         if(norm(proxy(it))!==norm(entry.mov)){
           if(proxy(it)&&norm(proxy(it))!==norm(entry.beforeProxy))throw Error();
           if(!it.canProxy())throw Error();
           it.attachProxy(entry.mov,0);
         }
         if(!it.hasProxy()||norm(proxy(it))!==norm(entry.mov))throw Error();
         proxyCount++;
       }catch(e){issues.push(String(it.name));}
     }
     return "OK|"+done.length+" itens reconectados · "+proxyCount+(proxyCount===1?" proxy confirmado.":" proxies confirmados.")+(issues.length?" Confira o proxy de "+issues.join(", ")+".":"");
   }catch(e){return "ERR|Smart Relink — "+String(e);}
 }
 function backupDialog(kind){
   try{
     var chosen=kind==="export"?Folder.selectDialog("Escolha uma pasta para o backup do MultiCam Switch"):
       File.openDialog("Importar configurações do MultiCam Switch","Backup JSON:*.json",false);
     return "OK|"+(chosen?chosen.fsName:"");
   }catch(e){return "ERR|Falha ao abrir a janela de arquivos. "+String(e);}
 }
 function proxyProject(){
   try{
     var p=app.project;
     if(!p||!p.path)return "ERR|Salve o projeto antes de continuar.";
     return "OK|"+String(p.documentID)+"|"+p.path;
   }catch(e){return "ERR|Abra e salve o projeto.";}
 }
 function existingProxy(token,ref){
   if(proxyProject()!=="OK|"+token)return "ERR|O projeto mudou.";
   try{
     var it=find(app.project.rootItem,ref);
     if(it&&it.hasProxy())return "OK|"+String(it.getProxyPath()||"");
   }catch(ignore){}
   return "OK|";
 }
 function proxyAttach(token,ref,mov,title,original){
   try{
     if(proxyProject()!=="OK|"+token)return "ERR|MOV pronto. Volte ao projeto inicial e repita para vincular.";
     var p=app.project,root=p.rootItem,it=find(root,ref),bin=null,k,b;
     if(!it&&!original){
       for(k=0;k<root.children.numItems;k++){
         b=root.children[k];
         if(b.type===ProjectItemType.BIN&&b.name==="MultiCam Switch")bin=b;
       }
       if(!bin)bin=root.createBin("MultiCam Switch");
       p.importFiles([ref],true,bin,false);it=find(root,ref);
       if(it)it.name=title;
     }
     if(!it||it.isOffline())return "ERR|MOV pronto. Importe o item e tente de novo.";
     function norm(s){return String(s).replace(/\//g,"\\").toLowerCase();}
     if(it.hasProxy())return norm(it.getProxyPath())===norm(mov)?"OK|vinculado":"OK|outro proxy mantido";
     if(!it.canProxy())return "OK|Premiere não permite proxy neste item";
     it.attachProxy(mov,0);
     return it.hasProxy()&&norm(it.getProxyPath())===norm(mov)?"OK|vinculado":"OK|vínculo não confirmado";
   }catch(e){return "ERR|MOV pronto. Vínculo não confirmado. "+String(e);}
 }
 function directGpc(project,id,ref,title,fps){
   try{
     if(proxyProject()!=="OK|"+project||pending!==id)fail("O projeto mudou. Tente novamente.");
     if(!/\.gpc$/i.test(ref)||!(fps>0))fail("Referência inválida.");
     var p=app.project,root=p.rootItem,it=find(root,ref),bin=null;
     if(!it){
       for(var k=0;k<root.children.numItems;k++){
         var b=root.children[k];
         if(b.type===ProjectItemType.BIN&&b.name==="MultiCam Switch"){bin=b;break;}
       }
       if(!bin)bin=root.createBin("MultiCam Switch");
       p.importFiles([ref],true,bin,false);
       it=find(root,ref);
       if(it)it.name=title;
     }
     if(!it||it.isOffline())fail("Confira a instalação do leitor DuoCam e o MP4.");
     var warning="";
     if(chapters.length)try{markers(it,null,it,1/fps);}catch(e){warning=" Confira os marcadores.";}
     var opened=app.sourceMonitor.openProjectItem(it);
     if(typeof opened==="number"&&opened!==0)return "OK|Abra o clipe pela pasta MultiCam Switch no Projeto."+warning;
     return "OK|Arraste o clipe do Monitor de origem para a timeline."+warning;
   }catch(e){return "ERR|DuoCam — "+String(e);}
 }
 return {directGpc:directGpc,backupDialog:backupDialog,existingProxy:existingProxy,relinkItems:relinkItems,matchInspect:matchInspect,sourceAV:sourceAV,proxySwitch:proxySwitch,proxyProject:proxyProject,proxyAttach:proxyAttach,shortInspect:shortInspect,shortAppend:shortAppend,shortBuild:shortBuild,
   markerStamp:markerStamp,markerStart:markerStart,markerPage:markerPage,markerGo:markerGo,markerClose:markerClose,
   finishFX:finishFX,prepare:prepare,focus:focus,record:record,restore:restore,peek:peek,relink:relink,begin:begin,append:append,inspect:inspect,change:change};
}());
