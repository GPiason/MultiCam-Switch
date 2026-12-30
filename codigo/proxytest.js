'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'MCS41-'));
process.env.LOCALAPPDATA=dir;
const media=require('../panel/media'),proxy=require('../panel/proxy');
async function run(){
 const file=path.join(dir,'Gravação 01.mp4');
 fs.copyFileSync('Teste-3-Faixas.mp4',file);
 const d=await media.describe(file);
 const children=[];Object.defineProperty(children,'numItems',{get(){return this.length}});
 const p={path:'test.prproj',documentID:1,rootItem:{children,createBin(){return {};}},
 importFiles([f]){children.push({getMediaPath:()=>f,isOffline:()=>false,hasProxy(){return !!this.mov},getProxyPath(){return this.mov},canProxy:()=>true,attachProxy(m,x){assert.equal(x,0);this.mov=m;}})}};
 p.importFiles([file]);
 const ctx={app:{project:p},ProjectItemType:{BIN:2}};
 vm.runInNewContext(fs.readFileSync('panel/host.jsx','utf8'),ctx);
 const host=async(k,args)=>{const s=ctx.GPDirect[k](...args);if(!s.startsWith('OK|'))throw Error(s);return s.slice(3)};
 let on=0;ctx.app.getEnableProxies=()=>on;ctx.app.setEnableProxies=v=>{on=v;};
 assert.equal(await host('proxySwitch',[false]),'0');
 assert.equal(await host('proxySwitch',[true]),'1');
 assert.equal(await host('proxySwitch',[true]),'0');
 const el=()=>({children:[],appendChild(c){this.children.push(c)}});
 const fields={},doc={getElementById:k=>fields[k]||(fields[k]=el()),createElement:el,createTextNode:s=>s};
 proxy.mount({av:()=>true,doc,state:()=>d,storage:{getItem:()=>null},host});
 assert.deepEqual(fields.pxRows.children.map(c=>c.children[0].checked),[true,true,false,false]);
 assert.equal(fields.pxRows.children[1].children[1].textContent,'V2 · CÂMERA · 640 × 360');
 assert.equal(fields.pxRows.children[3].children[1].textContent,'MP4 original · V1 com áudio (extra)');
 await fields.pxGo.onclick();console.log(fields.pxNote.textContent);
 const list=()=>fs.readdirSync(path.join(dir,'Proxies'));
 assert(list().every(f=>f.endsWith('_AV_Proxy.mov')));
 for(const c of children.slice(1)){
   assert(c.getMediaPath().includes('-AV-'));
   const streams=JSON.parse(require('child_process').execFileSync(path.join(path.dirname(media.ffmpeg),'ffprobe.exe'),['-v','error','-show_streams','-of','json',c.mov])).streams;
   assert.equal(streams.filter(s=>s.codec_name==='pcm_s16le'&&s.channels===2).length,3);
 }
 assert.equal(list().length,2);assert(!list().some(x=>x.includes('V3')));
 assert(children[1].mov.includes('_V1_')&&children[2].mov.includes('_V2_')&&!children[0].mov);
 children[1].mov='previous.mov';children[2].mov=null;children[2].canProxy=()=>false;
 await fields.pxGo.onclick();console.log(fields.pxNote.textContent);
 assert(fields.pxNote.textContent.includes('outro proxy mantido')&&fields.pxNote.textContent.includes('não permite'));
 assert.equal(children[1].mov,'previous.mov');
 const extra=await proxy.generate(d,0,true,{},()=>{});assert(!extra.reused);
 await assert.rejects(host('proxyAttach',['wrong',file,extra.dest,'',true]));
 const job={};await assert.rejects(proxy.generate(d,2,false,job,()=>{job.cancel=true;job.child.kill()}),/Cancelado/);
 assert.equal(list().length,3);
 const video=await proxy.generate(d,1,false,{},()=>{});
 assert(!video.dest.endsWith('_AV_Proxy.mov'));
 assert.equal(JSON.parse(require('child_process').execFileSync(path.join(path.dirname(media.ffmpeg),'ffprobe.exe'),['-v','error','-show_streams','-of','json',video.dest])).streams.length,1);
 console.log('Proxy tests OK');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
