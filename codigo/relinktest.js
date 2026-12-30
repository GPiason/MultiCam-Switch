'use strict';
const fs=require('fs'),path=require('path'),assert=require('assert'),vm=require('vm'),os=require('os');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'MultiCam-Relink-'));
process.env.LOCALAPPDATA=dir;
const media=require('../panel/media'),rl=require('../panel/relink'),px=require('../panel/proxy');
async function test(){
 const before=path.join(dir,'Origem'),after=path.join(dir,'Novo disco ç');
 fs.mkdirSync(before);const file=path.join(before,'Captura á.mp4'),next=path.join(after,path.basename(file));
 fs.copyFileSync('Teste-4-Faixas.mp4',file);
 const d=await media.describe(file),refs=[];
 for(let i=0;i<4;i++)refs.push(await media(file,i,false));
 refs.push(await media(file,1,true));
 const mov=(await px.generate(d,0,false,{},()=>{})).dest;
 const items=[file,...refs,file].map((f,i)=>({nodeId:i+1,location:f,proxy:i===1?mov:'',name:'item'+i,
   getMediaPath(){return this.location},getProxyPath(){return this.proxy},hasProxy(){return !!this.proxy},
   canProxy(){return true},attachProxy(file,hi){assert.equal(hi,0);this.proxy=file;},
   canChangeMediaPath(){return !this.block},changeMediaPath(dest,override){assert.strictEqual(override,false);if(!this.refuse)this.location=dest;},
   isOffline(){return !fs.existsSync(this.location)}}));
 items.numItems=items.length;
 const children=[{type:2,children:items}];children.numItems=1;
 const p={documentID:1,path:'edit.prproj',rootItem:{children}};
 const ctx={app:{project:p},ProjectItemType:{BIN:2}};
 vm.runInNewContext(fs.readFileSync('panel/host.jsx','utf8'),ctx);
 const host=async(m,args)=>{const res=vm.runInNewContext('GPDirect.'+m+'('+args.map(a=>JSON.stringify(a)).join(',')+')',ctx);if(!res.startsWith('OK|'))throw Error(res);return res.slice(3)};
 const names=new Map([['dc3.'+d.key+'.2','LIVE']]),storage={getItem:k=>names.get(k),setItem:(k,v)=>names.set(k,v)};
 assert.equal((await rl.scan(host)).groups.length,0);
 const original=refs.map(f=>fs.readFileSync(f)),oldPaths=items.map(i=>i.location);
 fs.renameSync(before,after);
 const g=(await rl.scan(host)).groups[0];
 assert.equal(g.items.length,7);
 await assert.rejects(rl.prepare(g,path.resolve('Teste-3-Faixas.mp4')),/Tamanho/);
 const slash=next.replace(/\\/g,'/');
 for(const value of [slash,[slash],'"'+next+'"',require('url').pathToFileURL(next).href,encodeURI(slash),'/'+slash,slash.replace(/^([A-Z]):/,'/$1'),{fsName:next}])assert.equal(rl.localMP4(value),next);
 assert.throws(()=>rl.localMP4('C:\\fakepath\\x.mp4'));
 assert.throws(()=>rl.localMP4('file://remote/share/test.mp4'));
 const plan=await rl.prepare(g,next);
 assert(!plan.partial);assert.equal(plan.angles,4);assert.equal(plan.rows.filter(x=>x.mov).length,1);
 p.documentID=2;await assert.rejects(rl.apply(plan,host,storage),/projeto mudou/);p.documentID=1;
 items[2].block=true;await assert.rejects(rl.apply(plan,host,storage),/não permite/);items[2].block=false;
 items[3].refuse=true;await assert.rejects(rl.apply(plan,host,storage),/não confirmou/);items[3].refuse=false;
 assert.deepEqual(items.map(i=>i.location),oldPaths);
 const el=()=>({kids:[],hidden:false,querySelectorAll(){return this.kids;},appendChild(b){this.kids.push(b);}});
 const fields={},doc={getElementById:id=>fields[id]||(fields[id]=el()),createElement:el};
 let completed=0;
 rl.mount({doc,host,storage,start(){},finish(){completed++;},cep:{fs:{showOpenDialogEx(){return {err:0,data:slash};}}}});
 await fields.rlScan.onclick();assert.equal(fields.rlRows.kids.length,1);
 fields.rlRows.kids[0].onclick();
 for(let i=0;i<200&&fields.rlApply.disabled;i++)await new Promise(r=>setTimeout(r,25));
 assert(!fields.rlApply.hidden,fields.rlStatus.textContent);
 fields.rlPath.value='bad';fields.rlPath.oninput();assert(fields.rlApply.hidden);
 await fields.rlTest.onclick();assert(fields.rlApply.hidden);
 fields.rlPath.value='"'+next+'"';await fields.rlTest.onclick();assert(!fields.rlApply.hidden);
 await fields.rlApply.onclick();assert.equal(completed,1);
 console.log(fields.rlStatus.textContent);
 assert.equal(await host('existingProxy',[g.token,items[1].location]),items[1].proxy);
 assert.equal(items[0].location,next);assert.equal(items[6].location,next);
 for(let i=0;i<refs.length;i++){
  const item=items[i+1],r=await media.describe(item.location);
  assert.equal(r.file,next);assert.equal(r.active,i<4?i:1);
  assert(original[i].equals(fs.readFileSync(refs[i])));
 }
 assert.equal(names.get('dc3.'+plan.d.key+'.2'),'LIVE');
 assert.equal(items[1].proxy.toLowerCase(),path.join(after,'Proxies',path.basename(mov)).toLowerCase());
 assert.equal((await rl.scan(host)).groups.length,0);
 console.log('Relink OK');
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
