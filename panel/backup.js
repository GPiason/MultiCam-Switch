'use strict';
const fs=require('fs'),path=require('path'),crypto=require('crypto');
const keys='br.gpiason.multicamswitch.keys.v1',previews='br.gpiason.multicamswitch.previews.v1';
const undo='br.gpiason.multicamswitch.beforeRestore.v1';
const format='MultiCam Switch Settings',limit=8*1024*1024;
const nameKey=/^dc3\.[a-f0-9]{24}\.(?:[0-9]|[12][0-9]|3[01])$/;
const colorKey=/^mcs\.color\.(?:[0-9]|[12][0-9]|3[01])$/;
const owned=k=>colorKey.test(k)||k===keys||k===previews||nameKey.test(k);
function raw(store){
 const result={};
 for(let i=0;i<store.length;i++){
  const key=store.key(i);
  if(owned(key))result[key]=store.getItem(key);
 }
 return result;
}
function validate(data,checkKeys){
 if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Configuração inválida.');
 for(const [k,v] of Object.entries(data)){
  if(!owned(k)||typeof v!=='string')throw Error('Campo desconhecido no backup.');
  if(k===keys)checkKeys(JSON.parse(v));
  else if(colorKey.test(k)){if(!/^#[0-9a-f]{6}$/i.test(v))throw Error('Cor inválida.');}
  else if(k===previews){
   if(v!=='on'&&v!=='off')throw Error('Preferência de miniaturas inválida.');
  }else if(!v.trim()||v.length>26||/[\x00-\x1f]/.test(v))throw Error('Nome de câmera inválido.');
 }
 return data;
}
const digest=data=>crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');
function read(file,checkKeys){
 if(!file||!path.isAbsolute(file)||!file.toLowerCase().endsWith('.json'))throw Error('Selecione um backup JSON.');
 const st=fs.statSync(file);
 if(!st.isFile()||st.size>limit)throw Error('Arquivo inválido ou maior que 8 MB.');
 let obj;
 try{obj=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}catch(e){throw Error('Não consegui ler o JSON. Confira o arquivo.');}
 if(!obj||obj.format!==format||obj.schema!==1||!obj.settings)throw Error('Este arquivo não é um backup compatível do MultiCam Switch.');
 if(digest(obj.settings)!==obj.checksum)throw Error('Backup alterado ou incompleto. Escolha outra cópia.');
 return validate(obj.settings,checkKeys);
}
function save(folder,store,checkKeys,prefix='MultiCam-Switch'){
 const settings=validate(raw(store),checkKeys),date=new Date().toISOString();
 const body=JSON.stringify({format,schema:1,created:date,settings,checksum:digest(settings)},null,2);
 if(Buffer.byteLength(body)>limit)throw Error('O backup ultrapassa 8 MB.');
 const file=path.join(folder,prefix+'-'+date.replace(/[:.]/g,'-')+'-'+crypto.randomBytes(3).toString('hex')+'.json');
 fs.writeFileSync(file,body,{flag:'wx',encoding:'utf8'});
 read(file,checkKeys);
 return file;
}
function replace(store,values){
 for(const key of Object.keys(raw(store)))if(!Object.prototype.hasOwnProperty.call(values,key))store.removeItem(key);
 for(const [k,v] of Object.entries(values))if(store.getItem(k)!==v)store.setItem(k,v);
}
function restore(store,data,checkKeys,exact=false){
 validate(data,checkKeys);
 const old=raw(store),previous=store.getItem(undo);
 const next={...data};
 if(!exact)for(const [k,v] of Object.entries(old))if((colorKey.test(k)||nameKey.test(k))&&!(k in next))next[k]=v;
 const folder=path.join(process.env.LOCALAPPDATA,'GPiason','MultiCamSwitch','Backups');
 fs.mkdirSync(folder,{recursive:true});
 const copy=save(folder,store,checkKeys,'Antes-de-restaurar');
 try{
  replace(store,next);
  store.setItem(undo,copy);
 }catch(err){
  try{
   replace(store,old);
   if(previous===null)store.removeItem(undo);else store.setItem(undo,previous);
  }catch(ignore){throw Error('Falha ao reverter. A cópia anterior está em '+copy);}
  throw Error('Não foi possível salvar. Configuração anterior recuperada.');
 }
 return copy;
}
function summary(data){
 const config=data[keys]?JSON.parse(data[keys]):null;
 const names=Object.keys(data).filter(k=>nameKey.test(k));
 const count=new Set(names.map(k=>k.split('.')[1])).size;
 const shortcuts=config?config.rows.filter(Boolean).length:4;
 return shortcuts+' atalhos '+(config&&config.enabled?'ativos':'configurados (desligados)')+
  '\n'+names.length+' nomes · '+count+' gravações\nMiniaturas '+(data[previews]==='on'?'ligadas':'desligadas');
}
function mount({doc,store,checkKeys,host,ready,reload}){
 const $=id=>doc.getElementById(id),msg=$('bkMsg'),saveBtn=$('bkSave'),load=$('bkLoad'),back=$('bkUndo'),apply=$('bkApply'),cancel=$('bkCancel');
 let plan=null;
 function reset(){
  plan=null;apply.hidden=cancel.hidden=true;
  back.hidden=!store.getItem(undo);
 }
 function preview(file,exact){
  const data=read(file,checkKeys);
  plan={file,exact,checksum:digest(data)};
  msg.textContent=path.basename(file)+'\n'+summary(data)+'\n'+(exact?'Recuperar a configuração anterior completa?':'Substituir atalhos, miniaturas e nomes correspondentes? Os demais nomes serão mantidos.');
  apply.hidden=cancel.hidden=false;
 }
 async function action(kind){
  reset();msg.textContent='';
  const buttons=[saveBtn,load,back];
  buttons.forEach(b=>b.disabled=true);
  try{
   ready();
   const loc=kind==='undo'?store.getItem(undo):await host('backupDialog',[kind]);
   if(!loc)return;
   if(kind==='export'){
    const file=save(loc,store,checkKeys);
    msg.textContent='Backup salvo e verificado.\n'+file+'\n'+summary(raw(store));
   }else preview(loc,kind==='undo');
  }catch(e){msg.textContent=e.message;}
  finally{buttons.forEach(b=>b.disabled=false);}
 }
 saveBtn.onclick=()=>action('export');load.onclick=()=>action('import');back.onclick=()=>action('undo');
 cancel.onclick=()=>{reset();msg.textContent='Nenhuma alteração.';};
 apply.onclick=()=>{
  if(!plan)return;
  try{
   ready();
   const data=read(plan.file,checkKeys);
   if(digest(data)!==plan.checksum)throw Error('O arquivo mudou. Selecione novamente.');
   const copy=restore(store,data,checkKeys,plan.exact);
   reset();msg.textContent='Configurações restauradas.\nCópia anterior em '+copy;
   reload();
  }catch(e){reset();msg.textContent=e.message;}
 };
 reset();
}
module.exports={raw,validate,save,read,restore,mount};
