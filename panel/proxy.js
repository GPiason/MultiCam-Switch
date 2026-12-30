'use strict';
const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto');
const media=require('./media.js');
const probe=path.join(path.dirname(media.ffmpeg),'ffprobe.exe');
function info(file){
 return new Promise((ok,no)=>cp.execFile(probe,['-v','error','-protocol_whitelist','file','-f','mov','-show_entries','stream=codec_type,codec_name,codec_tag_string,width,height,nb_frames,avg_frame_rate,channels,sample_rate,start_time','-of','json',file],{windowsHide:true,timeout:60000},(e,s)=>{
  try{if(e)throw e;ok(JSON.parse(s).streams);}catch(_){no(Error('Falha ao verificar a mídia.'));}
 }));
}
async function generate(d,i,original,job,progress,av=false){
 if(original&&i!==0)throw Error('O MP4 corresponde somente à primeira faixa.');
 const [w,h,n,r,count]=d.tracks[i],W=w/2,H=h/2;
 if(W%2||H%2)throw Error('Half requer dimensões divisíveis por quatro.');
 const dir=path.join(path.dirname(d.file),'Proxies');
 const dest=path.join(dir,path.parse(d.file).name.slice(0,72)+'_'+d.key.slice(0,16)+'_V'+(i+1)+(av?'_AV':original?'_MP4':'')+'_Proxy.mov');
 const audio=streams=>streams.filter(s=>s.codec_type==='audio').map(s=>s.channels+'/'+s.sample_rate).join(',');
 const layout=original||av?audio(await info(d.file)):'';
 async function check(f){
  const streams=await info(f),v=streams.filter(s=>s.codec_type==='video'),a=v[0];
  if(v.length!==1||a.codec_tag_string!=='apco'||a.width!==W||a.height!==H||+a.nb_frames!==count||+a.start_time!==0||a.avg_frame_rate!==n+'/'+r||audio(streams)!==layout)
    throw Error('Proxy incompatível. Confira '+path.basename(f)+'. Nenhum arquivo foi substituído.');
  if((await media.describe(d.file)).key!==d.key)throw Error('O MP4 mudou durante a geração.');
  if(job.cancel)throw Error('Cancelado.');
 }
 if(fs.existsSync(dest)){await check(dest);return {dest,reused:true};}
 fs.mkdirSync(dir,{recursive:true});
 const tmp=dest+'.'+crypto.randomBytes(8).toString('hex')+'.part.mov';
 if(job.cancel)throw Error('Cancelado.');
 try{
  await new Promise((ok,no)=>{
   const previous=dest.replace(/_Proxy\.mov$/,'_AV_Proxy.mov');
   const args=!original&&!av&&fs.existsSync(previous)?
   ['-nostdin','-v','error','-n','-protocol_whitelist','file','-f','mov','-i',previous,'-map','0:v:0','-an','-map_chapters','-1','-c:v','copy','-progress','pipe:1','-nostats',tmp]:
   ['-nostdin','-hide_banner','-loglevel','error','-xerror','-n','-protocol_whitelist','file','-threads','3','-noautorotate','-f','mov','-i',d.file,'-map','0:v:'+i,
    ...(original||av?['-map','0:a?','-c:a','pcm_s16le']:['-an']),'-map_chapters','-1','-map_metadata','-1','-vf','scale='+W+':'+H+':flags=lanczos','-fps_mode','passthrough','-c:v','prores_ks','-profile:v','0','-pix_fmt','yuv422p10le','-threads:v','4','-progress','pipe:1','-nostats',tmp];
   const child=job.child=cp.spawn(media.ffmpeg,args,{windowsHide:true});
   let rest='',err='';
   child.stdout.on('data',buf=>{
    const lines=(rest+buf).split(/\r?\n/);rest=lines.pop();
    for(const line of lines)if(line.startsWith('frame='))progress(Math.min(99,Math.floor(+line.slice(6)*100/count)));
   });
   child.stderr.on('data',b=>err=(err+b).slice(-900));
   child.on('error',no);
   child.on('close',code=>{job.child=null;if(job.cancel)no(Error('Cancelado.'));else if(code)no(Error(/space left/i.test(err)?'Disco cheio.':'Falha do FFmpeg. '+err.slice(-200)));else ok();});
  });
  await check(tmp);
  // Publish only a completed file. Never overwrite a simultaneous job.
  try{fs.linkSync(tmp,dest);}catch(e){
   if(e.code==='EEXIST')throw Error('Outro proxy apareceu na pasta. Tente de novo.');
   await fs.promises.copyFile(tmp,dest,fs.constants.COPYFILE_EXCL);
  }
  return {dest,reused:false};
 }finally{try{fs.unlinkSync(tmp);}catch(_){}}
}
module.exports={generate};
if(typeof window!=='undefined')window.addEventListener('beforeunload',()=>{if(current)stop();});
let current=null;
function stop(){current.cancel=true;if(current.child)current.child.kill();}
module.exports.mount=function({host,state,doc,storage,av=()=>false}){
 const $=id=>doc.getElementById(id),rows=$('pxRows'),go=$('pxGo'),cancel=$('pxStop'),note=$('pxNote'),bar=$('pxProgress');
 let selected='',list=[];
 function draw(){
  if(current)return;
  const d=state(),key=d&&!d.multiple?d.key:'';
  go.disabled=!key;
  if(key===selected&&key&&list.every(t=>t.original||t.name==='V'+(t.i+1)+' '+(storage.getItem('dc3.'+key+'.'+t.i)||d.views[t.i].label)))return;
  selected=key;rows.textContent='';list=[];
  if(!key){rows.textContent='Selecione cortes de uma única gravação.';return;}
  function row(i,original){
   const v=d.views[i],label=doc.createElement('label'),box=doc.createElement('input');
   const name=storage.getItem('dc3.'+d.key+'.'+i)||v.label;
   box.type='checkbox';box.checked=!original&&v.w>v.h;
   label.appendChild(box);const desc=doc.createElement('span');desc.textContent=original?'MP4 original · V1 com áudio (extra)':'V'+(i+1)+' · '+name+' · '+v.w/2+' × '+v.h/2;label.appendChild(desc);
   rows.appendChild(label);list.push({i,original,box,name:original?'MP4':'V'+(i+1)+' '+name});
  }
  d.views.forEach((_,i)=>row(i,false));row(0,true);
 }
 cancel.onclick=()=>{if(current)stop();};
 go.onclick=async()=>{
  const d=state(),tasks=list.filter(t=>t.box.checked);
  if(current||!d||d.key!==selected||d.multiple)return;
  if(!tasks.length){note.textContent='Marque pelo menos uma faixa.';return;}
  const useAV=av();
  const job=current={};go.disabled=true;cancel.hidden=bar.hidden=false;bar.value=0;
  list.forEach(t=>t.box.disabled=true);
  const log=[];note.textContent='Conferindo projeto…';
  try{
   const token=await host('proxyProject',[]);
   for(const [k,t] of tasks.entries()){
    if(job.cancel)break;
    const status=p=>{bar.value=(k+p/100)/tasks.length*100;note.textContent=log.concat(t.name+' · '+p+'%').join('\n');};
    status(0);
    try{
     if((await media.describe(d.file)).key!==d.key)throw Error('Gravação alterada.');
     const ref=t.original?d.file:await media(d.file,t.i,useAV);
     const hasAudio=!t.original&&path.basename(ref).includes("-AV-");
     const title=path.parse(d.file).name+' ['+(storage.getItem('dc3.'+d.key+'.'+t.i)||d.views[t.i].label)+']'+(hasAudio?' + áudio':'');
     const currentPath=await host('existingProxy',[token,ref]);
     if(currentPath&&fs.existsSync(currentPath)){
       log.push(t.name+' · reutilizado · vínculo existente');continue;
     }
     const out=await generate(d,t.i,t.original,job,status,hasAudio);
     if(job.cancel)break;
     const result=await host('proxyAttach',[token,ref,out.dest,title,t.original]);
     log.push(t.name+' · '+(out.reused?'reutilizado':'gerado')+' · '+result);
    }catch(e){if(!job.cancel)log.push(t.name+' · '+e.message);}
   }
  }catch(e){log.push(e.message);}
  finally{
   if(job.cancel)log.push('Fila cancelada.');
   note.textContent=log.join('\n');current=null;cancel.hidden=bar.hidden=true;
   list.forEach(t=>t.box.disabled=false);draw();
  }
 };
 draw();return {draw};
};
