'use strict';
const fs=require('fs'),path=require('path'),cp=require('child_process'),crypto=require('crypto');
const bin=path.join(process.env.ProgramFiles||process.env.PROGRAMFILES,'GPiason','MultiCam Switch','bin');
const store=path.join(process.env.LOCALAPPDATA,'GPiason','DuoCam2','Referencias');
const cache=new Map(),markers=new Map();
function inspect(file){
 return new Promise((resolve,reject)=>cp.execFile(path.join(bin,'ffprobe.exe'),
 ['-v','error','-protocol_whitelist','file','-f','mov','-select_streams','v','-show_entries','stream=width,height,avg_frame_rate,r_frame_rate,start_time,nb_frames,pix_fmt:stream_disposition=attached_pic:chapter=start_time:chapter_tags=title','-of','json',file],
 {windowsHide:true,timeout:30000,maxBuffer:16777216},(e,out)=>{
   if(e)return reject(Error('Não consegui ler o MP4. Confira o arquivo e o FFmpeg 9.0.2.'));
   try{
    const data=JSON.parse(out),streams=data.streams;
    markers.set(file,(data.chapters||[]).map(c=>[Number(c.start_time),String((c.tags||{}).title||'')]).filter(c=>Number.isFinite(c[0])&&c[0]>=0));
    if(streams.length<2 || streams.length>32 || streams.some(v=>v.disposition && v.disposition.attached_pic))throw Error('Escolha um MP4 com 2 a 32 vídeos, sem capa incorporada.');
    const tracks=streams.map(v=>{
      const [num,den]=v.avg_frame_rate.split('/').map(Number),fps=num/den;
      if(v.width<16||v.height<16||v.width>8192||v.height>4320||!Number.isInteger(+v.nb_frames)||+v.nb_frames<1 || +v.nb_frames>2147483647 ||
         !(fps>=1&&fps<=240)||num>1000000||den>100000||Math.abs(+v.start_time)>0.0001 ||
         v.r_frame_rate!==v.avg_frame_rate || !['yuv420p','yuvj420p'].includes(v.pix_fmt))
          throw Error('Use MP4 SDR 8 bits, taxa constante e vídeos iniciando em zero.');
      return [v.width,v.height,num,den,+v.nb_frames];
    });
    if(tracks.some(t=>t.slice(2).join()!==tracks[0].slice(2).join()))throw Error('Os vídeos precisam ter FPS e duração iguais.');
    resolve(tracks);
   }catch(err){reject(err);}
 }));
}
async function describe(input){
 let active=0;
 let file=input;
 if(/\.gpc$/i.test(input)){
    if(path.dirname(input).toLowerCase()!==store.toLowerCase() ||fs.statSync(input).size!==2088)throw Error('Referência de outra instalação.');
    const b=fs.readFileSync(input);
    if(b.readUInt32LE(0)!==0x32435047)throw Error('Referência inválida.');
    active=b.readUInt32LE(4);
    file=b.toString('utf16le',40).split('\0')[0];
 }
 if(!/^[a-z]:\\[^":]+\.mp4$/i.test(file)||file.length>1023)throw Error('Selecione um MP4 local.');
 const st=fs.statSync(file),key=crypto.createHash('sha256').update(file+'|'+st.size+'|'+st.mtimeMs).digest('hex').slice(0,24);
 if(!cache.has(key))cache.set(key,await inspect(file));
 const tracks=cache.get(key);
 if(active>=tracks.length)throw Error('A faixa selecionada não existe mais no original.');
 let horizontal=0,vertical=0;
 const views=tracks.map(([w,h,num,den],i)=>{
   let label;
   if(h>w)label=++vertical===1?'VERTICAL':'VERTICAL '+vertical;
   else label=['JOGO','CÂMERA'][horizontal++]||'FAIXA '+(i+1);
   return {w,h,label,fps:num/den};
 });
 return {file,key,active,views,tracks};
}
const layouts=new Map();
async function layout(file,key){
 if(layouts.has(key))return layouts.get(key);
 const streams=await new Promise((ok,no)=>cp.execFile(path.join(bin,'ffprobe.exe'),
 ['-v','error','-protocol_whitelist','file','-f','mov','-select_streams','a','-show_entries','stream=channels,sample_rate,start_time','-of','json',file],
 {windowsHide:true,timeout:30000},(e,s)=>{try{if(e)throw e;ok(JSON.parse(s).streams);}catch(_){no(Error('Falha ao ler o áudio.'));}}));
 if(!streams.length){layouts.set(key,0);return 0;}
 const rate=+streams[0].sample_rate;
 if(streams.length>8||![44100,48000].includes(rate)||streams.some(a=>![1,2].includes(a.channels)||+a.sample_rate!==rate||Math.abs(+a.start_time||0)>0.05))
   throw Error('Match Frame requer até 8 faixas mono/estéreo, alinhadas, em 44,1 ou 48 kHz. Desmarque Áudio na Source para usar somente vídeo.');
 let flags=0x41000000|streams.length|(rate===44100?65536:0);
 streams.forEach((a,i)=>{if(a.channels===1)flags|=1<<(8+i);});
 layouts.set(key,flags);return flags;
}
async function reference(input,angle,av=false){
 const {file,key,tracks}=await describe(input);
 if(!Number.isInteger(angle)||angle<0||angle>=tracks.length)throw Error('Faixa indisponível.');
 const flags=av?await layout(file,key):0;
 const st=fs.statSync(file), b=Buffer.alloc(2088);
 [0x32435047,angle,...tracks[angle]].forEach((x,i)=>b.writeUInt32LE(x,4*i));
 b.writeUInt32LE(flags,28);
 b.writeUInt32LE(st.size>>>0,32);b.writeUInt32LE(Math.floor(st.size/4294967296),36);
 b.write(file,40,'utf16le');
 fs.mkdirSync(store,{recursive:true});
 const name=path.join(store,(['JOGO-','CAMERA-'][angle]||'TRACK'+(angle+1)+'-')+(flags?'AV-':'')+key+'.gpc');
 if(!fs.existsSync(name))fs.writeFileSync(name,b,{flag:'wx'});
 else if(!fs.readFileSync(name).equals(b))throw Error('Conflito de referência. Nenhuma mídia alterada.');
 return name;
}
reference.chapters=file=>markers.get(file)||[];
reference.describe=describe;
reference.ffmpeg=path.join(bin,'ffmpeg.exe');
module.exports=reference;

