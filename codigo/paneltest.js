const vm=require('vm'),assert=require('assert'),fs=require('fs'),path=require('path');
process.env.LOCALAPPDATA=path.resolve('./test-native');
const ref=require('../panel/media.js');
if(process.argv.includes('many'))ref.chapters=()=>Array.from({length:501},(_,i)=>[i*.01,'chapter '+i]);
const time=seconds=>({seconds,ticks:String(Math.round(seconds*254016000000))});
const previewMode=process.argv.includes('preview');
const timeIn=previewMode?1.25:148.85,timeOut=previewMode?3.80:151.40;
let next=1, writes=0;
function item(file){
 let from=0,to=0;
 const markers={all:[],get numMarkers(){return this.all.length},getFirstMarker(){return this.all[0]},getNextMarker(m){return this.all[this.all.indexOf(m)+1]},createMarker(t){let m={color:1,getColorByIndex(i){assert.strictEqual(i,markers.all.indexOf(this));return this.color},setColorByIndex(c,i){assert.strictEqual(i,markers.all.indexOf(this));this.color=c},name:'',start:time(t),end:time(t),setTypeAsChapter(){this.type='Chapter'}};this.all.push(m);return m}};
 return {nodeId:next++,getMarkers:()=>markers,getMediaPath:()=>file,isOffline:()=>false,clearInPoint(){},clearOutPoint(){},
 setInPoint(x){from=x},setOutPoint(x){to=x},getInPoint:()=>time(from),getOutPoint:()=>time(to)};
}
function clip(source,t,selected){
 return {components:list({matchName:'AE.ADBE Motion',properties:list({displayName:'Scale',getValue:()=>100,isTimeVarying:()=>false})}),nodeId:next++,start:time(t),end:time(t+2.55),duration:time(2.55),inPoint:time(timeIn),outPoint:time(timeOut),
 getSpeed:()=>1,isSpeedReversed:()=>false,isSelected:()=>selected,setSelected(x){selected=x;},projectItem:source};
}
function list(...items){items.numItems=items.length;return items;}
function bin(){return {type:2,children:list(),createBin(name){let b=bin();b.name=name;this.children.numItems=this.children.push(b);return b}};}
const original=item(path.resolve(process.argv[2])),untouched=clip(original,0,false);
const clips=list(untouched,clip(original,2.55,true),clip(original,5.10,false)),audio={id:1};
const seq={sequenceID:1,timebase:'4233600000',videoTracks:{numTracks:1,0:{clips,
 overwriteClip(p,t){assert.strictEqual(t,time(2.55).ticks);assert.equal(p.getInPoint().seconds,timeIn);assert.equal(p.getOutPoint().seconds,timeOut);clips[1]=clip(p,2.55,false);writes++;}}},audioTracks:[audio]};
const project={activeSequence:seq,rootItem:bin(),importFiles(files,_,b){b.children.numItems=b.children.push(item(files[0]))}};
const src=original.getMediaPath();
project.rootItem.children=list(original);
for(let i=0;i<500;i++)original.getMarkers().createMarker(i+0.3).name='Ação | '+i;
original.getMarkers().all.forEach((m,i)=>m.color=i%8);
const sound=[clip(original,2.55,true),clip(original,2.55,true),clip(original,2.55,true),clip(item('music.wav'),2.55,true)];
seq.audioTracks=sound.map(c=>({clips:list(c)}));seq.audioTracks.numTracks=4;
seq.getSelection=()=>clips.concat(sound).filter(c=>c.isSelected());
let links=0;
seq.linkSelection=()=>{assert.deepStrictEqual(seq.getSelection(),[clips[1],...sound.slice(0,3)]);links++;
 if(links===1)return false;
 clips[1].getLinkedItems=()=>list(...sound.slice(0,3));return undefined};
const context={app:{project},ProjectItemType:{BIN:2}};
vm.runInNewContext(fs.readFileSync('panel/host.jsx','utf8'),context);
const host=context.GPDirect;

(async()=>{
 const target=await ref(src,2);
 clips.forEach(c=>c.mediaType="Video");
 clips[2].setSelected(1);
 const second=sound.slice(0,3).map(()=>clip(original,5.10,true));
 second.forEach((c,i)=>{seq.audioTracks[i].clips=list(sound[i],c)});
 seq.getSelection=()=>clips.concat(sound,second).filter(c=>c.isSelected());
 seq.videoTracks[0].overwriteClip=(p,t)=>{
  const i=clips.findIndex(c=>c.start.ticks===t);
  assert(i>0);clips[i]=clip(p,clips[i].start.seconds,false);clips[i].mediaType="Video";writes++;
 };
 seq.linkSelection=()=>{
   const group=clips[1].isSelected()?sound.slice(0,3):second;
   const v=group===second?clips[2]:clips[1];
   assert.deepStrictEqual(seq.getSelection(),[v,...group]);
   v.getLinkedItems=()=>list(...group);links++;
   if(process.argv.includes('late')){
     const stale=!v.started;v.started=true;
     for(const a of group)a.getLinkedItems=()=>list(v,...group);
     if(stale)setTimeout(()=>{for(const a of group)a.getLinkedItems=()=>list(...group);},25);
     seq.unlinkSelection=()=>{for(const c of seq.getSelection())c.getLinkedItems=()=>list();};
   }
   return true;
 };

 const other=path.resolve('./test-native/second.mp4');
 fs.copyFileSync(src,other);
 const keyTest=process.argv.includes('keys'),four=process.argv.includes('four');
 const single=process.argv.includes('single');
 if(single){
   clips[2].setSelected(false);
   second.forEach(c=>c.setSelected(false));
 }
 const viewCount=four?4:3,vertical=viewCount-1;
 const mapping='0,1,49;1,1,55;2,1,51'+(four?';3,1,52':'');
 const secondFile=process.argv.includes('mixed')?other:src;
 const secondItem=item(secondFile);
 second.forEach(c=>c.projectItem=secondItem);
 clips[2].projectItem=item(await ref(secondFile,1));
 const el=(tag='')=>({kids:[],tagName:tag.toUpperCase(),style:{setProperty(){}},setAttribute(k,v){this[k]=v},focus(){this.onfocus()},blur(){this.onblur()},appendChild(c){this.kids.push(c)},insertBefore(c){this.frame=c},querySelectorAll(){return this.kids},set textContent(v){this.value=v;this.kids=[]},get textContent(){return this.value}});
 const nodes={},get=k=>nodes[k]||(nodes[k]=el());
 const document={createElement:el,getElementById:get,querySelector:get};
 let uploads=0;const window={location:{href:require('url').pathToFileURL(path.resolve('panel/index.html')).href},__adobe_cep__:{evalScript(code,cb){if(code.startsWith('GPDirect.append('))uploads++;cb(vm.runInNewContext(code,context))}}};
 let interval,child,revision,bindings,started=0,interests=[];
 const store=new Map(),events={};
 if(four){
   for(const file of [src,secondFile]){
     const desc=await ref.describe(file);
     store.set('dc3.'+desc.key+'.2','LIVE');
     assert.equal(desc.views[vertical].label,'VERTICAL');
   }
 }
 const ui={window,require,document,setTimeout,clearTimeout,clearInterval,setInterval(fn,ms){if(ms===700)interval=fn},
   localStorage:{getItem(k){return store.get(k)||null},setItem(k,v){store.set(k,v)},removeItem(k){store.delete(k)}}};
 if(keyTest){
   const {EventEmitter}=require('events');
   window.__adobe_cep__.registerKeyEventsInterest=v=>{interests=v?JSON.parse(v):[]};
   get('names').hidden=get('keySettings').hidden=true;
   document.addEventListener=window.addEventListener=(type,fn)=>{
     const old=events[type];events[type]=old?e=>{old(e);fn(e)}:fn;
   };
   ui.require=name=>name!=='child_process'?require(name):{execFile:require('child_process').execFile,spawn(file,args,options){
     assert.equal(path.basename(file),'MultiCamKeys.exe');assert(options.windowsHide);assert.equal(args.length,0);
     child=new EventEmitter();started++;
     const p=child;
     p.stdin=new EventEmitter();p.stdout=new EventEmitter();p.stdout.setEncoding=()=>{};
     p.stdin.write=s=>{
       const [cmd,serial,payload]=s.trim().split('|');
       assert.equal(cmd,'SET');
       revision=serial;bindings=payload;
       p.stdout.emit('data','SET|'+revision+'|'+(payload?payload.split(';').length:0)+'\r\n');
     };
     p.stdin.end=s=>{assert.equal(s,'QUIT\n');p.exitCode=0;p.emit('exit',0)};
     return p;
   }};
   vm.runInNewContext(fs.readFileSync('panel/keys.js','utf8'),ui);
 }
 if(previewMode){
   assert(keyTest);
   seq.getPlayerPosition=()=>time(3.80);
   vm.runInNewContext(fs.readFileSync('panel/previews.js','utf8'),ui);
 }
 if(process.argv.includes('av42')){
   window.MCSAudio=()=>()=>true;
   for(const tr of seq.audioTracks){tr.isLocked=()=>!!tr.lock;tr.setLocked=x=>{throw Error('unexpected lock');};}
   const overwrite=seq.videoTracks[0].overwriteClip;
   seq.videoTracks[0].overwriteClip=function(p,t){
     assert(seq.audioTracks.every(tr=>!tr.isLocked()));
     assert(!p.getMediaPath().includes('-AV-'));assert.equal(fs.readFileSync(p.getMediaPath()).readUInt32LE(28),0);
     return overwrite.call(this,p,t);
   };
 }
 vm.runInNewContext(fs.readFileSync('panel/panel.js','utf8').replace('700);poll();','700);window.ready=poll();'),ui);
 await window.ready;
 const press=(slot,rev=revision)=>child.stdout.emit('data','KEY|'+rev+'|'+slot+'\r\n');
 const panelKey=(code,changes={})=>{
   let used=false;
   events.keydown(Object.assign({keyCode:code,altKey:true,ctrlKey:false,shiftKey:false,
     preventDefault(){used=true},stopPropagation(){}},changes));
   return used;
 };
 const waitUntil=async fn=>{
   for(let i=0;i<150;i++){if(fn())return;await new Promise(r=>setTimeout(r,20));}
   assert.fail(get('output').textContent+' / '+get('previewLine').textContent);
 };
 async function checkPreview(){
   if(!previewMode)return;
   await waitUntil(()=>get('main').kids.length===viewCount && get('main').kids.every(b=>
     b.frame && String(b.frame.style.backgroundImage).startsWith('url("data:image/jpeg;base64,')));
   assert.match(get('previewLine').textContent,/00:00:02,500/);
 }
 await checkPreview();
 if(keyTest){
   assert.equal(started,0);
   get('shortcuts').onclick();
   get('keyEnabled').checked=true;
   const key=get('keyRows').kids[1].kids[1];
   assert.equal(key.tagName,'INPUT');
   const bind=(code,alt=true)=>{
     key.focus();
     const ev={keyCode:code,altKey:alt,preventDefault(){},stopPropagation(){}};
     key.onkeydown(ev);key.onkeyup(ev);
   };
   bind(49);
   assert.match(get('keyError').textContent,/repete/);
   assert.equal(get('keySave').disabled,true);
   bind(115);
   assert.match(get('keyError').textContent,/outra tecla/);
   key.blur();bind(55);
   assert.equal(get('keySave').disabled,false);
   assert.equal(key.value,'Alt+7');
   assert.equal(writes,0);get('keySave').onclick();
   assert.equal(started,1);assert.equal(bindings,mapping);
   assert.equal(get('main').kids[1].kids[1].textContent,'Alt+7');
   assert.deepEqual(interests.map(k=>k.keyCode),four?[49,55,51,52]:[49,55,51]);
   if(four){
     assert.equal(get('main').kids[2].textContent,'LIVE');
     assert.equal(get('main').kids[3].kids[1].textContent,'Alt+4');
   }
   child.stdout.emit('data','ACTIVE|'+revision+'|1:1409,2:5\r\n');
   assert.match(get('keyStatus').textContent,/V2/);
   assert.match(get('keyStatus').textContent,/negou.*V3/);
   assert(!panelKey(51,{target:{tagName:'INPUT'}}));assert(!panelKey(51,{ctrlKey:true}));
   assert(panelKey(51,{repeat:true}));
   const stale=revision;
   document.hidden=true;events.visibilitychange();
   assert.equal(interests.length,0);assert(!panelKey(51));
   assert.equal(bindings,'');press(2,stale);press(2);
   document.hidden=false;events.visibilitychange();
   get('shortcuts').onclick();assert.equal(bindings,'');press(0);
   get('keyCancel').onclick();
   if(secondFile===src){
      get('rename').onclick();assert.equal(bindings,'');press(2);
      get('rename').onclick();
   }
   press(2,stale);press(viewCount);press(31);
   await new Promise(r=>setTimeout(r,25));
   assert.equal(writes,0);assert.equal(links,0);
   if(single){
     const untouchedRight=clips[2];
     press(0);await new Promise(r=>setTimeout(r,25));
     assert.equal(writes,0);
     const withF=mapping+';31,0,70';
     let opened=null,at=3;
     seq.getPlayerPosition=()=>time(at);
     context.app.sourceMonitor={openProjectItem(it){opened=it;return 0;}};
     async function testMatch(angle,viaKey){
       const before=writes,prior=seq.audioTracks.map(tr=>[...tr.clips]);
       opened=null;
       if(viaKey)assert(panelKey(70,{altKey:false}));else press(31);
       await waitUntil(()=>opened!==null);
       assert(opened.getMediaPath().includes('-AV-'));
       assert.equal((await ref.describe(opened.getMediaPath())).active,angle);
       assert.equal(opened.getInPoint().seconds,timeIn+(at-2.55));
       assert.equal(opened.getOutPoint().seconds,timeOut);
       assert.deepStrictEqual(seq.audioTracks.map(tr=>[...tr.clips]),prior);
       assert.equal(writes,before);
       await new Promise(ok=>setTimeout(ok,15));
     }
     press(vertical);await waitUntil(()=>links===1 && bindings===withF);
     assert.equal((await ref.describe(clips[1].projectItem.getMediaPath())).active,vertical);
     await checkPreview();assert.equal(clips[1].start.seconds,2.55);
     assert.equal(clips[1].duration.seconds,2.55);
     assert.equal(clips[1].inPoint.seconds,timeIn);
     assert.equal(clips[1].outPoint.seconds,timeOut);
     await testMatch(vertical,false);
     assert(!panelKey(70,{altKey:false,target:{tagName:'INPUT'}}));
     assert(panelKey(49));await waitUntil(()=>links===2 && bindings===withF);
     assert.equal((await ref.describe(clips[1].projectItem.getMediaPath())).active,0);
     assert.strictEqual(clips[2],untouchedRight);assert.strictEqual(clips[0],untouched);
     assert.equal(writes,2);assert.equal(links,2);assert.equal(seq.getSelection().length,4);
     at=4;await testMatch(0,true);
     const run=window.__adobe_cep__.evalScript;
     window.__adobe_cep__.evalScript=(q,cb)=>cb('ERR|Seleção indisponível');
     await interval();assert.equal(bindings,'');assert.equal(interests.length,0);
     window.__adobe_cep__.evalScript=run;
     await interval();assert.equal(bindings,withF);
     get('shortcuts').onclick();get('keyEnabled').checked=false;get('keySave').onclick();
     assert.equal(bindings,'31,0,70');await testMatch(0,false);
     for(let a=1;a<vertical;a++){
       await get('main').kids[a].onclick();
       assert.equal(bindings,'31,0,70');
       await testMatch(a,false);
     }
     const finalWrites=writes;
     clips[1].setSelected(false);await interval();assert.equal(bindings,'');
     press(1);assert(!panelKey(51));assert.equal(writes,finalWrites);
     events.beforeunload();
     console.log('Atalhos OK - 1 corte, '+viewCount+' faixas');
     return;
   }
   clips[2].setSelected(false);
   press(2);
   // The preview requests a fresh selection immediately after a stale click.
   if(previewMode)await waitUntil(()=>get('file').textContent===path.basename(src));
   else await waitUntil(()=>get('output').textContent.includes('Seleção alterada'));
   assert.equal(writes,0);clips[2].setSelected(true);
   if(previewMode){await interval();await checkPreview();}
 }
 for(const angle of [vertical,0]){
   assert.equal(get('main').kids.length,viewCount,get('output').textContent);
   if(keyTest){
     const old=revision;
     if(angle===0)assert(panelKey(49));else press(angle);
     press(angle,old);press(1);
     await waitUntil(()=>get('output').textContent.includes('2 cortes concluídos') && bindings!=='');
     press(angle);
   } else {
     const before=process.hrtime.bigint();
     await get('main').kids[angle].onclick();
     if(process.argv.includes('bench'))console.log('2 cuts ms',Number(process.hrtime.bigint()-before)/1e6);
   }
   assert(get('output').textContent.includes('2 cortes concluídos'),get('output').textContent);
   for(let i of [1,2]){
     const d=await ref.describe(clips[i].projectItem.getMediaPath());
     assert.equal(d.file,i===1?src:secondFile);
     assert.equal(d.active,angle);
   }
   await checkPreview();assert.equal(seq.getSelection().length,8);
 }
 if(process.argv.includes("av42")){
   assert(seq.audioTracks.every(tr=>!tr.isLocked()));assert.equal(seq.audioTracks.length,4);
   for(const [i,items] of [[1,sound.slice(0,3)],[2,second]])assert.deepStrictEqual([...clips[i].getLinkedItems()],items);
   clips[2].setSelected(false);
   seq.getPlayerPosition=()=>time(3);
   let opened;
   context.app.sourceMonitor={openProjectItem(it){opened=it;}};
   const av=await ref(src,0,true);
   const id=context.GPDirect.inspect().split('|')[1];
   assert(context.GPDirect.sourceAV(id,av,'Source').startsWith('OK|'));
   assert.equal(opened.getMediaPath(),av);assert.equal(opened.getInPoint().seconds,timeIn+0.45);
   assert.equal(writes,4);
   clips[2].setSelected(true);
 }assert.equal(links,process.argv.includes("late")?8:4);assert.equal(writes,4);
 if(process.argv.includes('many'))assert.equal(uploads,7*(secondFile===src?1:2));
 if(keyTest){
   get('shortcuts').onclick();get('keyEnabled').checked=false;get('keySave').onclick();
   assert.equal(child.exitCode,0);assert.equal(started,1);
   get('shortcuts').onclick();get('keyEnabled').checked=true;get('keySave').onclick();
   assert.equal(started,2);assert.equal(bindings,mapping);
   child.emit('error',Error('helper indisponível'));
   assert.match(get('keyStatus').textContent,/indisponíveis/);
   assert.equal(get('main').kids.length,viewCount);
   assert(panelKey(55));await waitUntil(()=>writes===6 && links===6 && interests.length===viewCount);
   assert.equal((await ref.describe(clips[1].projectItem.getMediaPath())).active,1);
   events.beforeunload();
 }
 console.log(keyTest?'Atalhos OK':'UI OK',get('file').textContent);
})();
