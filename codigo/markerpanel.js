'use strict';
// Integration test: real FFprobe chapters and JPEG previews. Timeline, DOM and keyboard broker are fixtures.
const assert=require('assert'),path=require('path'),vm=require('vm'),fs=require('fs'),cp=require('child_process');
const {EventEmitter}=require('events');
const media=require('../panel/media'),file=path.resolve('Teste-4-Faixas.mp4');
const T=s=>({seconds:s,ticks:String(Math.round(s*254016000000))});
let cursor=11.4,jumps=0,poll,registered='',setup=0;
const item={nodeId:7,getMediaPath:()=>file,getMarkers:()=>({numMarkers:0})};
const clip={nodeId:17,mediaType:'Video',projectItem:item,start:T(10),end:T(15),duration:T(5),
  inPoint:T(1),outPoint:T(6),getSpeed:()=>1,isSpeedReversed:()=>false};
const marker={name:'Prévia da sequência',start:T(12),getColorByIndex:()=>6};
const seq={sequenceID:99,timebase:'4233600000',getSelection:()=>[clip],getPlayerPosition:()=>T(cursor),
  setPlayerPosition(t){cursor=Number(t)/254016000000;jumps++;return true},
  markers:{numMarkers:1,getFirstMarker:()=>marker}};
const ctx={app:{project:{activeSequence:seq}}};
vm.runInNewContext(fs.readFileSync('panel/host.jsx','utf8'),ctx);
const nodes={},events={},get=id=>nodes[id]||(nodes[id]=Object.assign(element('div'),{id}));
function element(tag){
  return {tagName:tag.toUpperCase(),hidden:false,kids:[],value:'',style:{setProperty(k,v){this[k]=v;}},
    setAttribute(k,v){this[k]=v},appendChild(x){this.kids.push(x)},insertBefore(x){this.kids.unshift(x)},
    set textContent(x){this._text=x;this.kids=[]},get textContent(){return this._text},
    querySelectorAll(tag){return this.kids.filter(x=>x.tagName===tag.toUpperCase())},
    focus(){document.activeElement=this;if(this.onfocus)this.onfocus()},
    blur(){if(document.activeElement!==this)return;document.activeElement=null;if(this.onblur)this.onblur()}};
}
function listen(event,fn){(events[event]||(events[event]=[])).push(fn);}
const document={createElement:element,getElementById:get,querySelector:get,activeElement:null,hidden:false,addEventListener:listen};
const window={location:{href:require('url').pathToFileURL(path.resolve('panel/index.html')).href},addEventListener:listen,
  __adobe_cep__:{registerKeyEventsInterest(){},evalScript(code,cb){
    assert(/^GPDirect\.(peek|markerStart|markerClose|markerStamp|markerPage|markerGo)\(/.test(code),code);
    if(code.startsWith('GPDirect.markerStart'))setup++;
    cb(vm.runInNewContext(code,ctx));
  }}};
for(const k of ['markerDrawer','keySettings','names'])get(k).hidden=true;
const child={execFile:cp.execFile,spawn(){
  const p=new EventEmitter();p.stdout=new EventEmitter();p.stdout.setEncoding=()=>{};
  p.stdin=new EventEmitter();p.stdin.write=line=>{
    const [cmd,rev,data]=line.trim().split('|');if(cmd!=='SET')return;
    registered=data;p.stdout.emit('data','SET|'+rev+'|0\n');
  };p.stdin.end=()=>{p.exitCode=0;};return p;
}};
const settings={enabled:true,rows:Array.from({length:32},(_,i)=>i<4?[0,65+i]:null)};
const ui={window,document,require:n=>n==='child_process'?child:require(n),setTimeout,clearTimeout,clearInterval,
  setInterval(fn,ms){if(ms===700)poll=fn;},
  localStorage:{getItem(k){return k.endsWith('.keys.v1')?JSON.stringify(settings):null},setItem(){}}};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(test){
  for(let i=0;i<200;i++){if(test())return;await sleep(25);}
  assert.fail([get('output').textContent,get('markerInfo').textContent,get('previewLine').textContent].join(' / '));
}
(async()=>{
  try{
    for(const script of ['keys','previews','markers','panel'])
      vm.runInNewContext(fs.readFileSync('panel/'+script+'.js','utf8').replace('700);poll();','700);window.ready=poll();'),ui);
    await window.ready;
    assert.equal(setup,0);assert(registered);assert.equal(media.chapters(file).length,3);
    const q=get('markerQuery'),list=get('markerResults');
    get('markerToggle').onclick();await until(()=>list.kids.length===3);
    assert.equal(registered,'');assert.equal(document.activeElement,q);
    assert.equal(list.kids[0].kids[1].textContent,'trofeu');
    assert.equal(list.kids[0].kids[2].textContent,'00:00:11,000');
    const cyan=get('markerColors').kids.find(b=>b.title==='Ciano');assert(cyan);cyan.onclick();
    assert.equal(list.kids.length,1);
    q.value='TROFÉU';q.oninput();assert.equal(list.kids.length,1);
    assert.equal(jumps,0);
    q.onkeydown({key:'Enter',preventDefault(){}});
    await until(()=>get('previewLine').textContent.includes('00:00:02,000'));
    assert(registered);assert.equal(jumps,1);assert.equal(cursor,11);
    assert.equal(get('main').kids.length,4);
    for(const b of get('main').kids)assert(b.kids[0].style.backgroundImage.includes('data:image/jpeg;base64,'));
    assert.equal(get('main').kids[0].className,'active');
    q.value='';q.oninput();
    get('markerColors').kids[0].onclick();assert.equal(list.kids.length,3);
    await list.kids[1].onclick();
    await until(()=>get('previewLine').textContent.includes('00:00:03,000'));
    assert.equal(cursor,12);
    clip.start=T(25);clip.end=T(30);
    await list.kids[2].onclick();await until(()=>list.kids.length===3 && setup>=2);
    assert.equal(cursor,29);assert.equal(list.kids[2].kids[2].textContent,'00:00:29,000');
    marker.name='Novo nome';await get('markerRefresh').onclick();
    assert.equal(list.kids[0].kids[1].textContent,'Novo nome');
    assert.equal(jumps,3);assert.equal(clip.projectItem,item);
    get('markerToggle').onclick();assert(get('markerDrawer').hidden);assert.equal(list.kids.length,0);
    const count=setup;await poll();assert.equal(setup,count);
    console.log('Panel OK - MP4, cyan, typing without shortcuts, seek, previews, moved clip, refresh, collapse.');
  }finally{for(const fn of events.beforeunload||[])fn();}
})().catch(err=>{console.error(err);process.exitCode=1;});
