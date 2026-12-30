'use strict';
// Real MP4s / GPC references. The Premiere DOM and panel elements below are fixtures.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
process.env.LOCALAPPDATA=path.resolve('./test-native/short40');
const media=require('../panel/media');
const three=path.resolve('Teste-3-Faixas.mp4'),four=path.resolve('Teste-4-Faixas.mp4');
const R=254016000000;
class Time{
  constructor(s=0){this.seconds=s;}
  set seconds(s){this.ticks=String(Math.round(s*R))}
  get seconds(){return Number(this.ticks)/R}
}
const time=t=>new Time(t),array=(kind,items)=>Object.defineProperty(items,kind,{get(){return this.length}});
const list=(...items)=>array('numItems',items);
let id=0;
function markers(){
 const all=[];
 return {all,get numMarkers(){return all.length},getFirstMarker(){return all[0]},
   getNextMarker(m){return all[all.indexOf(m)+1]},deleteMarker(m){assert(all.includes(m));all.splice(all.indexOf(m),1)},
   createMarker(t){
     const v={start:time(t),end:time(t),name:'',color:0,type:'Comment',comments:'',
       setTypeAsChapter(){this.type='Chapter'},setColorByIndex(c,i){assert.equal(all.indexOf(this),i);this.color=c},
       getColorByIndex(i){assert.equal(all.indexOf(this),i);return this.color}};
     all.push(v);all.sort((a,b)=>a.start.seconds-b.start.seconds);return v;
   }};
}
function mediaItem(file){
 const mc=markers();
 return {nodeId:++id,type:1,name:path.basename(file),file,from:0,to:8,isOffline:()=>false,getMediaPath(){return this.file},
   getMarkers:()=>mc,getInPoint(){return time(this.from)},getOutPoint(){return time(this.to)},
   setInPoint(t){this.from=t},setOutPoint(t){this.to=t},clearInPoint(){this.from=0},clearOutPoint(){this.to=8}};
}
function track(type,locked=false){
 const tr={type,clips:list(),isMuted(){return !!this.muted},isLocked(){return locked},setLocked(v){locked=!!v},
   add(o,t,d,from,sel=false){
     const c={mediaType:type,nodeId:++id,start:time(t),end:time(t+d),duration:time(d),inPoint:time(from),outPoint:time(from+d),
       components:list({matchName:'AE.ADBE Motion',properties:list({displayName:'Scale',value:100,setValue(v){this.value=v},getValue(){return this.value}})}),
       selected:sel,links:[],projectItem:o,disabled:false,volume:0,getSpeed(){return 1},isSpeedReversed:()=>false,
       getLinkedItems(){return list(...this.links)},isSelected(){return this.selected},setSelected(v){this.selected=!!v},
       remove(ripple){assert.equal(ripple,false);assert(tr.clips.includes(this));tr.clips.splice(tr.clips.indexOf(this),1)},
       move(delta){this.start=time(this.start.seconds+delta.seconds);this.end=time(this.end.seconds+delta.seconds)}};
     tr.clips.push(c);tr.clips.sort((a,b)=>a.start.seconds-b.start.seconds);return c;
   },
   overwriteClip(item,pos){assert.equal(type,'Video');assert(/^\d+$/.test(pos));this.add(item,Number(pos)/R,item.to-item.from,item.from)},
   copy(){
     const other=track(type,locked);other.muted=this.muted;
     for(const c of this.clips){
       const b=other.add(c.projectItem,c.start.seconds,c.end.seconds-c.start.seconds,c.inPoint.seconds,c.selected);
       b.volume=c.volume;b.disabled=c.disabled;
     }return other;
   },
   razor(tc){
     const t=Number(tc)/R,item=this.clips.find(c=>c.start.seconds<t&&c.end.seconds>t);
     if(!item)return;
     const right=this.add(item.projectItem,t,item.end.seconds-t,item.inPoint.seconds+t-item.start.seconds);
     right.volume=item.volume;right.disabled=item.disabled;
     item.end=time(t);item.outPoint=time(right.inPoint.seconds);
   }};
 return tr;
}
function fixture(opts={}){
 const src=mediaItem(three),second=mediaItem(four),song=mediaItem('music.wav'),extra=mediaItem('adjustment');
 src.getMarkers().createMarker(2).name='Troféu';
 const root={type:2,children:list(src,second,song,extra),createBin(name){const d={name,type:2,children:list()};this.children.push(d);return d}};
 const p={rootItem:root,sequences:array('numSequences',[]),deletions:[],imports:[],openSequence(key){
   this.activeSequence=this.sequences.find(s=>s.sequenceID===key);return !!this.activeSequence;},
   deleteSequence(s){assert.notEqual(s.sequenceID,'original');assert.equal(this.activeSequence.sequenceID,'original');this.deletions.push(s.sequenceID);this.sequences.splice(this.sequences.indexOf(s),1);return true;},
   importFiles(files,silent,bin){for(const f of files){p.imports.push(f);bin.children.push(mediaItem(f));}}};
 function seq(key){
   const s={sequenceID:key,name:'Gameplay',timebase:String(R/60),frameSizeHorizontal:1920,frameSizeVertical:1080,
     markers:markers(),projectItem:{nodeId:++id},cti:time(11),videoTracks:array('numTracks',[track('Video'),track('Video')]),
     audioTracks:array('numTracks',[track('Audio'),track('Audio'),track('Audio',true),track('Audio')]),
     getSelection(){return [...this.videoTracks,...this.audioTracks].flatMap(t=>t.clips).filter(c=>c.selected)},
     unlinkSelection(){for(const c of this.getSelection())c.links=[]},
     linkSelection(){const parts=this.getSelection();assert(parts.every(c=>c.projectItem!==song));if(opts.badLink)return false;for(const c of parts)c.links=parts.filter(a=>a!==c);return true},
     getSettings(){return {videoFrameWidth:this.frameSizeHorizontal,videoFrameHeight:this.frameSizeVertical}},
     setSettings(cfg){assert.notEqual(this.sequenceID,'original');if(opts.badSettings)return false;this.frameSizeHorizontal=cfg.videoFrameWidth;this.frameSizeVertical=cfg.videoFrameHeight;return true;},
     setInPoint(t){this.in=t},setOutPoint(t){this.out=t},
     setPlayerPosition(t){this.cti=time(Number(t)/R)},getPlayerPosition(){return this.cti},
     clone(){
       const dup=seq('copy-'+id);
       for(const name of ['audioTracks','videoTracks'])dup[name]=array('numTracks',this[name].map(tr=>tr.copy()));
       for(const m of this.markers.all){const dest=dup.markers.createMarker(m.start.seconds);dest.name=m.name;dest.color=m.color;}
       if(opts.badVideo)dup.videoTracks[0].overwriteClip=function(){};
       if(opts.badAudio)dup.audioTracks[1].clips[0].projectItem=song;
       p.activeSequence=dup;return true;
     }};
   p.sequences.push(s);return s;
 }
 const s=seq('original');p.activeSequence=s;
 s.markers.createMarker(2).name='Fora';
 const mark=s.markers.createMarker(11);mark.name='Vitória';mark.color=7;
 s.markers.createMarker(20.5).name='Final';
 // Selection API returns these cuts in reverse timeline order.
 const first=s.videoTracks[1].add(src,10,2,2,true);
 const last=s.videoTracks[0].add(second,opts.overlap?11:20,1.5,4,!opts.single);
 s.videoTracks[0].add(extra,24,2,0);
 for(let i=0;i<3;i++){
   const tr=s.audioTracks[i],a=tr.add(src,10,2,2,i===0);
   a.volume=-4-i;tr.add(src,13,1,5);tr.add(second,20,1.5,4);
 }
 s.audioTracks[1].muted=true;
 if(!opts.noMusic)s.audioTracks[3].add(song,5,22,0).volume=-8;
 if(opts.adjacent){
   last.start=time(12);last.end=time(13.5);last.projectItem=src;
   for(let i=0;i<3;i++){
     const tr=s.audioTracks[i];
     tr.clips.length=0;tr.add(src,10,3.5,2).volume=-4-i;
   }
 }
 if(opts.silent)s.audioTracks=array('numTracks',[]);
 const qe={project:{getActiveSequence(){
   const selected=p.activeSequence;assert.notEqual(selected,s);
   return {name:opts.wrongQE?'Other':selected.name,CTI:{timecode:selected.cti.ticks},
     getAudioTrackAt(i){return {razor(tc){if(!opts.noSplit)selected.audioTracks[i].razor(tc)}}}};
 }}};
 const ctx={app:{project:p,enableQE(){}},ProjectItemType:{BIN:2},Time,qe};
 vm.runInNewContext(fs.readFileSync('panel/host.jsx','utf8'),ctx);
 const signature=()=>JSON.stringify([s.name,s.cti,s.frameSizeHorizontal,s.frameSizeVertical,
   s.markers.all,[...s.videoTracks,...s.audioTracks].map(tr=>[tr.isLocked(),tr.isMuted(),tr.clips.map(c=>[c.nodeId,c.projectItem.nodeId,c.selected,c.start.ticks,c.end.ticks,c.inPoint.ticks,c.outPoint.ticks,c.volume])])]);
 return {p,s,ctx,first,last,signature,src,second,song};
}
function element(tag='div'){
 return {tagName:tag,kids:[],hidden:true,disabled:false,style:{setProperty(){}},setAttribute(){},appendChild(c){this.kids.push(c)},
   set textContent(s){this.txt=s;this.kids=[]},get textContent(){return this.txt},querySelectorAll(){return this.kids}};
}
async function mount(f){
 const nodes={},get=id=>nodes[id]||(nodes[id]=element());
 const window={location:{href:require('url').pathToFileURL(path.resolve('panel/index.html')).href},
   __adobe_cep__:{evalScript(s,cb){cb(vm.runInNewContext(s,f.ctx))}}};
 const ctx={require,document:{getElementById:get,querySelector:get,createElement:element},window,localStorage:{getItem(){return null}},setTimeout,setInterval(){}};
 for(const file of ['shorts','panel'])vm.runInNewContext(fs.readFileSync('panel/'+file+'.js','utf8').replace('700);poll();','700);window.ready=poll();'),ctx);
 await window.ready;assert(!get('makeShort').disabled,get('output').textContent);
 return get;
}
async function checkChoices(){
 const cp=require('child_process'),tmp=fs.mkdtempSync(path.join(require('os').tmpdir(),'MCS40-'));
 const dual=path.join(tmp,'Duas verticais.mp4'),flat=path.join(tmp,'Horizontal.mp4');
 // No encoding of user footage. Stream copy only from the shipped test card.
 function remux(dst,maps){
   const args=['-nostdin','-v','error','-i',four];
   for(const index of maps)args.push('-map','0:v:'+index);
   cp.execFileSync(media.ffmpeg,args.concat(['-c','copy','-map_chapters','0','-n',dst]),{windowsHide:true});
 }
 try{
   remux(dual,[0,3,3]);remux(flat,[0,1]);
   const f=fixture({single:true,noMusic:true});
   f.src.file=flat;
   let get=await mount(f);await get('makeShort').onclick();
   assert.match(get('shortText').textContent,/Sem vídeo vertical/);assert.equal(f.p.sequences.length,1);assert.equal(f.p.imports.length,0);
   f.src.file=dual;get=await mount(f);
   await get('makeShort').onclick();assert(!get('shortPicker').hidden);
   const choices=get('shortPicker').kids;
   assert.match(choices[1].textContent,/V2/);assert.match(choices[2].textContent,/V3/);
   choices[3].onclick();assert.equal(f.p.sequences.length,1);
   await get('makeShort').onclick();
   await get('shortPicker').kids[2].onclick();
   assert.notEqual(f.s,f.p.activeSequence,get('shortText').textContent);
   assert.equal((await media.describe(f.p.activeSequence.videoTracks[0].clips[0].projectItem.file)).active,2);
   console.log('Missing/dual vertical detection and cancel OK');
 }finally{
   for(const file of [flat,dual])if(fs.existsSync(file))fs.unlinkSync(file);
   fs.rmdirSync(tmp);
 }
}
async function run(opts={}){
 const f=fixture(opts);
 if(opts.gpc)f.first.projectItem=mediaItem(await media(three,1));
 const get=await mount(f),before=f.signature();
 await get('makeShort').onclick();
 const status=get('shortText').textContent;
 assert.equal(f.signature(),before,'source was edited');
 assert(f.s.audioTracks.length===0||f.s.audioTracks[2].isLocked());
 if(opts.fail){
   assert.equal(f.p.activeSequence,f.s,status);assert.equal(f.p.sequences.length,1);
   assert.match(status,opts.fail);assert.equal(f.p.deletions.length,opts.overlap?0:1);return;
 }
 const out=f.p.activeSequence;
 assert.notEqual(out,f.s,status);assert.equal(f.p.sequences.length,2);
 assert.equal(out.frameSizeHorizontal,1080);assert.equal(out.frameSizeVertical,1920);
 assert.equal(out.videoTracks[0].clips.length,opts.single?1:2);
 assert.equal(out.videoTracks[1].clips.length,0);
 const [a,b]=out.videoTracks[0].clips;
 assert.equal((await media.describe(a.projectItem.file)).active,2);
 assert.equal(a.start.seconds,0);assert.equal(a.end.seconds,2);assert.equal(a.inPoint.seconds,2);
 assert(a.projectItem.getMarkers().all.some(m=>m.name==='Troféu'));
 assert(a.projectItem.getMarkers().all.some(m=>m.name==='(cyan) trofeu' && m.color===7));
 if(!opts.single){
   assert.equal((await media.describe(b.projectItem.file)).active,opts.adjacent?2:3);
   assert.equal(b.start.seconds,2);assert.equal(b.end.seconds,3.5);assert.equal(b.inPoint.seconds,4);
   if(!opts.adjacent)assert.equal(out.markers.all[1].start.seconds,2.5);
 }
 assert.equal(out.markers.all[0].start.seconds,1);assert.equal(out.markers.all[0].color,7);
 assert.equal(out.out,opts.single?2:3.5);
 if(!opts.silent){
   for(let i=0;i<3;i++)assert.equal(out.audioTracks[i].clips[0].volume,-4-i);
   assert(out.audioTracks[1].isMuted());
   if(opts.adjacent&&opts.noSplit){assert.equal(out.audioTracks[0].clips.length,1);assert.match(status,/independentes/);}
   else if(!opts.badLink)assert.equal(a.links.length,3,status);
   else assert.match(status,/vínculo/);
   if(!opts.noMusic){
     const song=out.audioTracks[3].clips;
     assert.equal(song[0].inPoint.seconds,5);assert.equal(song[0].volume,-8);
     if(opts.adjacent){assert.equal(song.length,1);assert.equal(song[0].end.seconds,3.5);}
     else if(!opts.single){assert.equal(song[1].inPoint.seconds,15);assert.equal(song[1].start.seconds,2);}
   }
 }
 console.log(status.split('\n').join(' / '));
}
(async()=>{
 for(const o of [{},{single:true},{gpc:true},{badLink:true},{silent:true},{noMusic:true},
    {single:true,noSplit:true},{adjacent:true},{adjacent:true,noSplit:true},
    {overlap:true,fail:/sobrepostos/},{badSettings:true,fail:/1080/},{badAudio:true,fail:/Origem do áudio/},
    {badVideo:true,fail:/vídeo divergente/},{wrongQE:true,fail:/atravessa/},{noSplit:true,fail:/atravessa/}])await run(o);
 const f=fixture(),h=f.ctx.GPDirect,snap=h.peek().slice(3),key=h.shortInspect(snap).slice(3);
 f.first.start=time(5);f.first.end=time(7);
 assert.match(h.shortBuild(snap,key,{}),/cortes mudaram/);assert.equal(f.p.sequences.length,1);
 await checkChoices();
 console.log('Short scenarios OK');
})().catch(e=>{console.error(e);process.exitCode=1});
