'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto'),cp=require('child_process');
const media=require('./media');
const store=path.join(process.env.LOCALAPPDATA,'GPiason','DuoCam2','Referencias');
const norm=s=>path.normalize(s).toLowerCase();
const exists=f=>!!f&&fs.existsSync(f);
function readRef(f){
 if(norm(path.dirname(f))!==norm(store))return null;
 const m=/^(?:JOGO|CAMERA|TRACK\d+)-(AV-)?([a-f0-9]{24})\.gpc$/i.exec(path.basename(f));
 if(!m||fs.statSync(f).size!==2088)return null;
 const b=fs.readFileSync(f),file=b.toString('utf16le',40).split('\0')[0];
 if(b.readUInt32LE(0)!==0x32435047||!/^[a-z]:\\[^":]+\.mp4$/i.test(file))return null;
 const angle=b.readUInt32LE(4),av=!!b.readUInt32LE(28);
 if(angle>31||av!==!!m[1])return null;
 return {file,key:m[2],angle,av,header:b.slice(0,40),size:b.readUInt32LE(32)+4294967296*b.readUInt32LE(36)};
}
async function scan(host){
 const token=await host('proxyProject',[]);
 const text=await host('relinkItems',[token,null]);
 const groups=new Map(),masters=[],unreadable=[];
 for(const line of text.split('\n').filter(Boolean)){
  const [id,old,beforeProxy='']=line.split('|'),item={id,old,beforeProxy};
  if(/\.mp4$/i.test(old)){masters.push(item);continue;}
  let ref;
  try{ref=readRef(old);}catch(_){}
  if(!ref){unreadable.push(old);continue;}
  const k=norm(ref.file);
  if(!groups.has(k))groups.set(k,{file:ref.file,token,items:[]});
  groups.get(k).items.push({...item,ref});
 }
 for(const m of masters){
  const g=groups.get(norm(m.old));
  if(g)g.items.push(m);
 }
 return {groups:[...groups.values()].filter(g=>!exists(g.file)),unreadable};
}
function probe(f){
 return new Promise((resolve,reject)=>cp.execFile(path.join(path.dirname(media.ffmpeg),'ffprobe.exe'),
  ['-v','error','-protocol_whitelist','file','-f','mov','-show_entries','stream=codec_type,width,height,avg_frame_rate,nb_frames,channels,sample_rate','-of','json',f],
  {windowsHide:true,timeout:30000},(e,data)=>{try{if(e)throw e;resolve(JSON.parse(data).streams);}catch(err){reject(err);}}));
}
async function proxyFor(item,d,oldFile){
 const prev=item.beforeProxy;
 if(!prev)return '';
 if(exists(prev))return prev;
 const name=path.basename(prev),folder=path.dirname(d.file);
 const rel=path.relative(path.dirname(oldFile),prev);
 const paths=[path.join(folder,'Proxies',name),path.join(folder,name)];
 if(!path.isAbsolute(rel)&&!rel.startsWith('..'))paths.unshift(path.join(folder,rel));
 const found=[...new Map(paths.filter(exists).map(f=>[norm(f),f])).values()];
 if(found.length!==1||!/\.(mov|mp4)$/i.test(found[0]))return '';
 const track=d.tracks[item.ref?item.ref.angle:0];
 const [w,h,n,r,count]=track;
 try{
  const streams=await probe(found[0]),vid=streams.filter(v=>v.codec_type==='video'),v=vid[0];
  if(vid.length!==1||v.width*h!==v.height*w||+v.nb_frames!==count||v.avg_frame_rate!==n+'/'+r)return '';
  const layout=s=>s.filter(x=>x.codec_type==='audio').map(x=>x.channels+'/'+x.sample_rate).join(',');
  if(layout(streams)!==(!item.ref||item.ref.av?layout(await probe(d.file)):''))return '';
  return found[0];
 }catch(_){return '';}
}
function localMP4(raw){
 if(Array.isArray(raw))raw=raw[0];
 if(raw&&typeof raw==='object')raw=raw.fsName||raw.path||raw.fullName;
 let f=String(raw||'').trim().replace(/^"(.*)"$/,'$1');
 if(/^file:/i.test(f)){
   if(!/^file:(?:\/{1,3}|\/\/localhost\/)[a-z]:\//i.test(f))throw Error('Use um MP4 em disco local.');
   f=require('url').fileURLToPath(f);
 }
 f=f.replace(/^\/([a-z]):\//i,'$1:/').replace(/^\/([a-z])\//i,'$1:/').replace(/\//g,'\\');
 if(!/^[a-z]:\\[^":\x00-\x1f]+\.mp4$/i.test(f)||/^.:\\fakepath\\/i.test(f))
   throw Error('Caminho incompleto. Cole o caminho completo do novo MP4 abaixo.');
 f=path.win32.normalize(f);
 if(!exists(f)&&/%[0-9a-f]{2}/i.test(f)){
   try{const decoded=decodeURIComponent(f);if(/^[a-z]:\\[^":\x00-\x1f]+\.mp4$/i.test(decoded)&&exists(decoded))f=path.win32.normalize(decoded);}catch(ignore){}
 }
 if(!exists(f))throw Error('MP4 não encontrado em '+f+'. Confira a pasta e o disco.');
 return f;
}
async function prepare(group,file){
 file=localMP4(file);
 if(exists(group.file))throw Error('O MP4 anterior está disponível. Examine novamente.');
 const st=fs.statSync(file),refs=group.items.filter(x=>x.ref);
 if(!refs.length||refs.some(x=>x.ref.size!==st.size))throw Error('Tamanho diferente da gravação original.');
 const identity=crypto.createHash('sha256').update(group.file+'|'+st.size+'|'+st.mtimeMs).digest('hex').slice(0,24);
 const partial=refs.some(x=>x.ref.key!==identity);
 if(partial&&path.basename(group.file).toLowerCase()!==path.basename(file).toLowerCase())
   throw Error('Nome e data mudaram. Restaure o nome original para conferir a gravação.');
 const d=await media.describe(file),rows=[];
 for(const item of group.items){
  const {ref,id,old,beforeProxy}=item;
  if(ref){
   const v=d.tracks[ref.angle];
   if(!v||v.some((val,j)=>val!==ref.header.readUInt32LE(8+4*j)))
    throw Error('A faixa V'+(ref.angle+1)+' não corresponde à gravação original.');
   const now=readRef(old);
   if(!now||norm(now.file)!==norm(group.file)||!now.header.equals(ref.header))throw Error('A referência mudou. Examine de novo.');
  }
  const mov=await proxyFor(item,d,group.file);
  rows.push({id,old,beforeProxy,mov,next:file});
 }
 return {group,d,rows,partial,angles:new Set(refs.map(x=>x.ref.angle)).size};
}
async function apply(plan,host,storage){
 const {group,d,rows}=plan;
 if(await host('proxyProject',[])!==group.token)throw Error('O projeto mudou. Examine novamente.');
 if(exists(group.file)||(await media.describe(d.file)).key!==d.key)throw Error('A gravação mudou. Examine novamente.');
 for(let i=0;i<rows.length;i++){
  const row=rows[i],ref=group.items[i].ref;
  if(row.mov&&!exists(row.mov))throw Error('Proxy movido. Examine novamente.');
  if(!ref)continue;
  const current=readRef(row.old);
  if(!current||!current.header.equals(ref.header)||norm(current.file)!==norm(group.file))throw Error('A referência mudou. Examine novamente.');
  row.next=await media(d.file,ref.angle,ref.av);
  if(!readRef(row.next).header.equals(ref.header))throw Error('Confira as faixas de áudio e vídeo da gravação.');
 }
 const result=await host('relinkItems',[group.token,rows]);
 try{
  for(const k of new Set(group.items.filter(x=>x.ref).map(x=>x.ref.key))){
   d.views.forEach((v,i)=>{
    const name=storage.getItem('dc3.'+k+'.'+i),key='dc3.'+d.key+'.'+i;
    if(name&&!storage.getItem(key))storage.setItem(key,name);
   });
  }
 }catch(_){return result+' Confira os nomes das câmeras.';}
 return result;
}
function mount({doc,host,storage,cep,start,finish}){
 const $=id=>doc.getElementById(id),list=$('rlRows'),note=$('rlStatus'),file=$('rlFile'),scanBtn=$('rlScan'),go=$('rlApply'),cancel=$('rlCancel');
 const manual=$('rlManual'),input=$('rlPath'),test=$('rlTest');
 let group=null,plan=null,waiting=false;
 test.onclick=()=>choose(input.value);
 input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();choose(input.value);}};
 input.oninput=()=>{plan=null;go.hidden=true;note.textContent='';};
 function controls(lock){
  input.disabled=test.disabled=waiting=scanBtn.disabled=go.disabled=cancel.disabled=lock;
  list.querySelectorAll('button').forEach(b=>b.disabled=lock);
 }
 function clear(){manual.hidden=true;input.value='';plan=null;go.hidden=cancel.hidden=true;note.textContent='';file.value='';}
 cancel.onclick=clear;
 async function choose(f){
  if(!group||waiting)return;
  plan=null;go.hidden=true;cancel.hidden=false;
  controls(true);note.textContent='Conferindo gravação e proxies…';
  try{
   f=localMP4(f);input.value=f;plan=await prepare(group,f);
   const linked=plan.rows.filter(x=>x.mov).length,missing=plan.rows.filter(x=>x.beforeProxy&&!x.mov).length;
   note.textContent=group.file+'\n→ '+f+'\n'+plan.angles+' câmeras · '+plan.rows.length+' itens · '+linked+' proxies compatíveis.'+
    (missing?'\n'+missing+' proxies ausentes ou incompatíveis. A mídia original poderá ser usada.':'')+
    (plan.partial?'\nA data mudou. Confirme se esta é a mesma gravação.':'\nTamanho, data e faixas conferidos.');
   go.hidden=cancel.hidden=false;
  }catch(e){manual.hidden=false;note.textContent=e.message;}
  finally{controls(false);}
 }
 file.onchange=()=>{if(file.files.length)choose(file.files[0].path);};
 scanBtn.onclick=async()=>{
  clear();list.textContent='';controls(true);note.textContent='Examinando o projeto…';
  try{
   const result=await scan(host);
   for(const g of result.groups){
    const b=doc.createElement('button');b.textContent='Localizar · '+g.file;
    b.onclick=()=>{
     clear();group=g;manual.hidden=false;
     list.querySelectorAll('button').forEach(el=>el.className=el===b?'chosen':'');
     try{if(cep&&cep.fs&&cep.fs.showOpenDialogEx){
      const dialog=cep.fs.showOpenDialogEx(false,false,'Localizar '+path.basename(g.file),'',['mp4']);
      if(dialog&&!dialog.err){if(dialog.data&&dialog.data.length)choose(dialog.data);return;}
     }}catch(ignore){}
     file.click();
    };
    list.appendChild(b);
   }
   note.textContent=(result.groups.length?'Escolha uma gravação acima.':'Nenhum MP4 ausente identificado pelas referências disponíveis.')+
    (result.unreadable.length?'\n'+result.unreadable.length+' referências .gpc indisponíveis. Confira o projeto.':'');
  }catch(e){note.textContent=e.message;}
  finally{controls(false);}
 };
 go.onclick=async()=>{
  if(!plan||waiting)return;
  let started=false;
  try{
   start();started=true;controls(true);note.textContent='Reconectando…';
   const msg=await apply(plan,host,storage);
   note.textContent=msg+' Confira a timeline antes de salvar.';
  }catch(e){note.textContent=e.message;}
  finally{
   if(started){manual.hidden=true;plan=null;go.hidden=cancel.hidden=true;list.textContent='';controls(false);finish();}
  }
 };
}
module.exports={scan,prepare,apply,mount,localMP4};
