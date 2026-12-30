'use strict';
(function(){
  // Per recording, never assume VERTICAL has the same stream index across files.
  function options(model){
    const byRecording=new Map();
    if(model)for(const d of model.sources.values()){
      if(byRecording.has(d.key))continue;
      const angles=[];
      d.views.forEach((v,i)=>{if(v.h>v.w)angles.push(i);});
      byRecording.set(d.key,{d,angles});
    }
    return Array.from(byRecording.values());
  }
  window.MCSShorts=function({host,reference,path,state,start,finish}){
    const $=id=>document.getElementById(id);
    const button=$('makeShort'),picker=$('shortPicker'),box=$('shortNote');
    let generation=0;
    function note(text,alert=false){
      $('shortText').textContent=text;
      box.hidden=!text;box.className=alert?'warning':'';
    }
    $('shortDismiss').onclick=()=>note('');
    function draw(){
      generation++;
      picker.hidden=true;picker.textContent='';
      const {busy,model,snapshot}=state();
      button.disabled=busy||!model||!snapshot||!$('names').hidden;
      button.title=model?'Criar uma sequência 1080 × 1920 com '+model.count+' corte(s) e os áudios dos mesmos intervalos.':'Selecione cortes de vídeo na timeline.';
    }
    function name(d,i){
      return localStorage.getItem('dc3.'+d.key+'.'+i)||d.views[i].label;
    }
    function ask(entry,chosen,token,next){
      const {d,angles}=entry;
      picker.textContent='';picker.hidden=false;
      const heading=document.createElement('div');
      heading.textContent='Qual vertical usar em '+path.basename(d.file)+'?';
      picker.appendChild(heading);
      for(const i of angles){
        const b=document.createElement('button'),v=d.views[i];
        b.textContent='V'+(i+1)+' · '+name(d,i)+' · '+v.w+' × '+v.h;
        b.onclick=()=>{
          if(token!==generation)return;
          chosen.set(d.key,i);return next();
        };
        picker.appendChild(b);
      }
      const cancel=document.createElement('button');
      cancel.textContent='Cancelar';cancel.onclick=draw;picker.appendChild(cancel);
    }
    async function build(model,snapshot,chosen){
      if(state().busy || state().model!==model || state().snapshot!==snapshot)return;
      let success=false;
      draw();button.disabled=true;start();
      try{
        note('Conferindo cortes e faixas verticais…');
        const signature=await host('shortInspect',[snapshot]);
        const jobs={},refs=new Map();
        for(const [file,d] of model.sources){
          const i=chosen.get(d.key),v=d.views[i];
          const current=await reference.describe(file);
          if(current.key!==d.key || current.file!==d.file)throw Error('A gravação mudou. Selecione os cortes novamente.');
          if(!v || !(v.h>v.w))throw Error('Faixa vertical indisponível.');
          if(!refs.has(d.key)){
            refs.set(d.key,await reference(d.file,i));
            const chapters=reference.chapters(d.file)||[];
            for(let off=0;off<chapters.length;off+=75)
              await host('shortAppend',[d.file,chapters.slice(off,off+75)]);
          }
          jobs['p'+file]={src:d.file,ref:refs.get(d.key),w:v.w,h:v.h,
            title:path.basename(d.file).replace(/\.mp4$/i,'')+' ['+name(d,i)+']'};
        }
        note('Montando o Short em uma nova sequência…');
        await new Promise(r=>setTimeout(r,25));
        const result=await host('shortBuild',[snapshot,signature,jobs]);
        success=true;
        const [n,ticks,tracks,links,warning,...rest]=result.split('|');
        const centis=Math.round(Number(ticks)/2540160000);
        const duration=(centis>=6000?Math.floor(centis/6000)+' min ':'')+((centis%6000)/100).toFixed(2).replace('.',',')+' s';
        const summary=rest.join('|')+' · 1080 × 1920\n'+n+(n==='1'?' corte':' cortes')+' · '+duration+
          ' · '+(tracks==='0'?'sem áudio':tracks+(tracks==='1'?' faixa de áudio':' faixas de áudio'));
        note(summary+(warning?'\n'+warning:''),!!warning);
      }catch(err){note(err.message||String(err),true);}
      finally{finish(success);}
    }
    button.onclick=()=>{
      if(button.disabled)return;
      if(!picker.hidden){draw();return;}
      note('');
      const {model,snapshot}=state(),sources=options(model);
      if(!model||!snapshot||!sources.length)return;
      const missing=sources.find(entry=>!entry.angles.length);
      if(missing){note('Sem vídeo vertical em '+path.basename(missing.d.file)+'. Selecione apenas gravações com imagem em pé.',true);return;}
      const chosen=new Map(),ambiguous=[];
      for(const entry of sources){
        if(entry.angles.length===1)chosen.set(entry.d.key,entry.angles[0]);
        else ambiguous.push(entry);
      }
      const token=++generation;
      function next(){
        if(token!==generation)return;
        if(ambiguous.length)return ask(ambiguous.shift(),chosen,token,next);
        return build(model,snapshot,chosen);
      }
      return next();
    };
    return {draw};
  };
})();
