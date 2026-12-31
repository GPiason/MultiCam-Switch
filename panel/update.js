'use strict';
const crypto=require('crypto'), https=require('https'), fs=require('fs'), path=require('path');
const key=`-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEA8Y6eaCFtHwaR9akb2mg+
8MHm89FB3rd93XJoIvaz52Q6PB62UgWcMEmFlMkEGhPUeHjyXX4boFQAWPfCHfnr
MdQURHRwL/dWAQYN4BUVxc3YX8zucEM85u+pP5Z+92ZS4OgrBwTAAUXRpA6zuQVr
7VLWy+aK1Mel1nKs3dnXa3fFc+sMLfnzVvnmBBE4GYcquqrDgDdee3pxove/EfGz
Wpgb9c6YGYmWwRIOYmZpAQ7F8FCLwzzBwvgUGTD96UWyy02ZG6aVIDfA1zaqZfqq
C65XESEVXkbV3hbpFm7SAW3QXdUF4e/dMIVtUDpN5pNKNjoGgH9qDFedCELhTXHT
ffIlelTd6RQ1mwacin6VGEKyyHL/zsZNsANY8NZnBd+QrYwGnxGeEMDQUDLCYczI
YCMwActNARrGj13+lLe+b6U3hhmCIsk8Ozx7rktQEYQkOEu61/cIEJHht0Hu4jvs
SJ+CBMiJZys1gSzY6AopQEcHYvLxUZ1XHlzwnn+eh0stAgMBAAE=
-----END PUBLIC KEY-----`;
const repo='GPiason/MultiCam-Switch';
const latest='https://api.github.com/repos/'+repo+'/releases/latest';
const stable=/^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/;
function newer(v,installed){
 if(!stable.test(v)||!stable.test(installed))return false;
 const a=v.split('.'),b=installed.split('.');
 for(let i=0;i<3;i++)if(a[i]!==b[i])return +a[i]>+b[i];
 return false;
}
function verify(release,installed){
 if(release.draft||release.prerelease||!/^v/.test(release.tag_name)||!newer(release.tag_name.slice(1),installed))return null;
 const m=/<!-- mcs-v1 ([A-Za-z0-9+/=]+)\.([A-Za-z0-9+/=]+) -->/.exec(release.body);
 if(!m||!crypto.verify('sha256',Buffer.from(m[1],'base64'),key,Buffer.from(m[2],'base64')))throw Error('Assinatura da atualiza\u00e7\u00e3o inv\u00e1lida ou ausente.');
 const info=JSON.parse(Buffer.from(m[1],'base64').toString('utf8'));
 if('v'+info.version!==release.tag_name||!Number.isSafeInteger(info.size)||info.size<1||info.size>16777216||
    !/^[A-F0-9]{64}$/.test(info.sha256)||typeof info.notes!=='string'||info.notes.length>600)throw Error('Dados de atualiza\u00e7\u00e3o inv\u00e1lidos.');
 const name='MultiCam-Switch-'+info.version+'-Windows-x64.exe';
 const url='https://github.com/'+repo+'/releases/download/v'+info.version+'/'+name;
 if(!release.assets.some(a=>a.name===name&&a.size===info.size&&a.browser_download_url===url))throw Error('Instalador indispon\u00edvel.');
 return {name,url,info};
}
function get(url,limit,progress,remaining=4){
 return new Promise((resolve,reject)=>{
  const u=new (require('url').URL)(url);
  if(u.protocol!=='https:'||u.username||u.password||u.port||!['api.github.com','github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(u.hostname)||remaining<0)throw Error('Endere\u00e7o de download inv\u00e1lido.');
  const req=https.get(u,{headers:{'User-Agent':'MultiCam-Switch'},rejectUnauthorized:true},res=>{
   if([301,302,303,307,308].includes(res.statusCode)&&res.headers.location){
    res.resume();return resolve(get(res.headers.location,limit,progress,remaining-1));
   }
   if(res.statusCode!==200){res.resume();return reject(Error('GitHub indispon\u00edvel ('+res.statusCode+').'));}
   const chunks=[];let size=0;
   res.on('error',reject);
   res.on('aborted',()=>reject(Error('Download interrompido.')));
   res.on('data',part=>{
    size+=part.length;
    if(size>limit){reject(Error('Tamanho inv\u00e1lido.'));res.destroy();return;}
    chunks.push(part);if(progress)progress(Math.floor(size*100/limit));
   });
   res.on('end',()=>resolve(Buffer.concat(chunks)));
  });
  const timer=setTimeout(()=>req.destroy(Error('Tempo esgotado.')),30000);
  req.on('close',()=>clearTimeout(timer));req.on('error',reject);
 });
}
async function check(v,storage){
 const release=JSON.parse((await get(latest,1048576)).toString('utf8'));
 const item=verify(release,v);
 if(storage){
  if(item)storage.setItem('mcs.pending',JSON.stringify(release));
  else storage.removeItem('mcs.pending');
 }
 return item;
}
function validate(buf,info){
 if(buf.length!==info.size||crypto.createHash('sha256').update(buf).digest('hex').toUpperCase()!==info.sha256)throw Error('Falha de integridade. Instala\u00e7\u00e3o cancelada.');
}
async function download(item,progress){
 const buf=await get(item.url,item.info.size,progress);
 validate(buf,item.info);
 const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'MCS-'));
 const file=path.join(dir,item.name);
 fs.writeFileSync(file,buf,{flag:'wx'});
 validate(fs.readFileSync(file),item.info);
 return file;
}
function mount(doc,storage,v){
 const el=id=>doc.getElementById(id),auto=el('autoUpdate'),checkBtn=el('checkUpdate'),install=el('installUpdate'),later=el('laterUpdate');
 const day=86400000;
 let item=null,busy=false;
 auto.checked=storage.getItem('mcs.auto')!=='off';
 function render(){
  el('openPrefs').classList.toggle('hasUpdate',!!item);
  el('aboutTitle').textContent=item?'Sobre \u00b7 atualiza\u00e7\u00e3o dispon\u00edvel':'Sobre';
  el('updateNotes').textContent=item?'Vers\u00e3o '+item.info.version+' dispon\u00edvel\n'+item.info.notes:'';
  install.hidden=later.hidden=!item;
 }
 function lock(value){busy=value;checkBtn.disabled=install.disabled=later.disabled=value;}
 const say=s=>{el('updateStatus').textContent=s;};
 async function run(manual){
  if(busy)return;
  const age=Date.now()-Number(storage.getItem('mcs.checked')||0);
  if(!manual&&(!auto.checked||(age>=0&&age<day)))return;
  lock(true);
  if(manual)say('Verificando\u2026');
  try{
   item=await check(v,storage);
   storage.setItem('mcs.checked',String(Date.now()));
   render();say(item||!manual?'':'Voc\u00ea j\u00e1 usa a vers\u00e3o mais recente.');
  }catch(e){if(manual)say('N\u00e3o foi poss\u00edvel verificar. '+e.message);}
  finally{lock(false);}
 }
 checkBtn.onclick=()=>run(true);
 auto.onchange=()=>{storage.setItem('mcs.auto',auto.checked?'on':'off');if(auto.checked)run(false);};
 try{
  const pending=storage.getItem('mcs.pending');
  if(pending){item=verify(JSON.parse(pending),v);render();}
 }catch(e){storage.removeItem('mcs.pending');}
 later.onclick=()=>{storage.removeItem('mcs.pending');item=null;render();say('Confira novamente em Verificar agora.');};
 install.onclick=async()=>{
  if(busy||!item)return;
  lock(true);say('Iniciando download\u2026');
  try{
   const file=await download(item,n=>say('Baixando\u2026 '+n+'%'));
   await new Promise((resolve,reject)=>{
    const child=require('child_process').spawn(file,['/wait'],{detached:true,stdio:'ignore',shell:false});
    child.once('error',reject);child.once('spawn',()=>{child.unref();resolve();});
   });
   say('Salve seu projeto e feche os aplicativos da Adobe. Continue no instalador.');
  }catch(e){say('Atualiza\u00e7\u00e3o interrompida. '+e.message);}
  finally{lock(false);}
 };
 setTimeout(()=>run(false),5000);setInterval(()=>run(false),3600000);
}
module.exports={mount,check,verify,newer,validate,download};
