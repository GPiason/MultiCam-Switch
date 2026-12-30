'use strict';
// Run from the MultiCam directory. Only the DOM and Premiere are simulated.
// Media inspection, GPC resolution and FFmpeg frame extraction use the actual files.
const assert=require('assert'),vm=require('vm'),fs=require('fs'),path=require('path');
const cp=require('child_process');
const base=path.resolve('./test-native/preview34');
fs.mkdirSync(base,{recursive:true});process.env.LOCALAPPDATA=base;
const media=require('../panel/media.js'),preview=require('../panel/previews.js');
const original=path.resolve('Teste-4-Faixas.mp4');
const other=path.join(base,'gravação 2.mp4');
fs.copyFileSync(original,other);
const time=seconds=>({seconds,ticks:String(Math.round(seconds*254016000000))});
function clip(nodeId,file,start,inPt){
  return {mediaType:'Video',nodeId,projectItem:{getMediaPath:()=>file},start:time(start),end:time(start+2),
    inPoint:time(inPt),outPoint:time(inPt+2),getSpeed:()=>1,isSpeedReversed:()=>false};
}
const later=clip(1,other,12,1),first=clip(99,original,10,3);
let selected=[later,first,{mediaType:'Audio'}],cursor=10.55;
const seq={getSelection:()=>selected,getPlayerPosition:()=>time(cursor)};
const hostEnv={app:{project:{activeSequence:seq}}};
vm.runInNewContext(fs.readFileSync('panel/host.jsx','utf8'),hostEnv);
const host=hostEnv.GPDirect;
const snap=()=>host.peek(true).slice(3);
const run=s=>vm.runInNewContext(s,hostEnv);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f){
  for(let i=0;i<180;i++){if(f())return;await sleep(30);}
  throw Error('Timeout '+get('previewLine').textContent+' / '+get('output').textContent);
}
function element(tag='div'){
  return {tagName:tag,hidden:false,kids:[],style:{setProperty(){}},setAttribute(k,v){this[k]=v},
    set textContent(s){this.text=s;this.kids=[]},get textContent(){return this.text},
    get firstChild(){return this.kids[0]},appendChild(e){this.kids.push(e)},insertBefore(e){this.kids.unshift(e)},
    querySelectorAll(){return this.kids}};
}
const nodes={},get=id=>nodes[id]||(nodes[id]=element(id));
const events={},register=(key,fn)=>(events[key]||(events[key]=[])).push(fn);
const document={hidden:false,getElementById:get,querySelector:get,createElement:element,addEventListener:register};
const window={location:{href:require('url').pathToFileURL(path.resolve('panel/index.html')).href},addEventListener:register,
  __adobe_cep__:{evalScript(s,cb){assert(/^GPDirect\.peek\(/.test(s),s);cb(run(s))},registerKeyEventsInterest(){}}};
get('names').hidden=get('keySettings').hidden=true;
let poll,requests=0,fail=false,delay=false,kills=0;
const runner={execFile(file,args,opts,done){
  requests++;assert.equal(file,media.ffmpeg);assert(opts.windowsHide);
  assert([original,other].includes(args[args.indexOf('-i')+1]));
  assert.equal(args[args.length-1],'pipe:1');
  if(fail){setTimeout(()=>done(Error('simulated decoder failure')),10);return {kill(){}};}
  if(delay){setTimeout(()=>done(null,Buffer.from([255,216,0,0,255,217])),450);return {kill(){kills++}};}
  return cp.execFile(file,Array.from(args),opts,done);
}};
const store=new Map();
const ui={window,document,require:name=>name==='child_process'?runner:require(name),
 localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},
 setTimeout,clearTimeout,clearInterval,setInterval(fn,ms){if(ms===700)poll=fn}};
const cell=i=>get('main').kids[i].kids[0];
const ready=()=>String(cell(0).style.backgroundImage||'').startsWith('url("data:image/jpeg;base64,');
(async()=>{
  const d=await media.describe(original),e=await media.describe(other);
  const model={sources:new Map([[original,d],[other,e]]),common:[0,1,2,3]};
  assert.equal(host.peek(), 'OK|'+snap().split('\n').slice(1).join('\n'));
  assert.equal(preview.locate(snap(),model).frame,213);
  cursor=12;assert.equal(preview.locate(snap(),model).d.file,other);
  assert.equal(preview.locate(snap(),model).frame,60);
  cursor=14;assert.equal(preview.locate(snap(),model).frame,180);
  assert.equal(preview.locate(snap(),model).mode,'in');
  cursor=10;first.isSpeedReversed=()=>true;assert(!preview.locate(snap(),model));first.isSpeedReversed=()=>false;
  const long={sources:new Map([['x',{tracks:[[100,100,60000,1001,900000]]}]]),common:[0]};
  assert.equal(preview.locate('1|'+(412000*1001/60000).toFixed(9)+'|cursor\n1|x',long).frame,412000);
  assert.equal(preview.clock(5882),'01:38:02,000');
  assert.throws(()=>preview.args('x',123,['0;1']));
  assert.equal(preview.locate('1|8|cursor\n1|'+original,model),null);
  cursor=10.55;
  for(const key of [d.key,e.key])store.set('dc3.'+key+'.2','LIVE');
  for(const file of ['keys.js','previews.js','panel.js']){
    const code=fs.readFileSync('panel/'+file,'utf8').replace('700);poll();','700);window.ready=poll();');
    vm.runInNewContext(code,ui);
  }
  await window.ready;await until(ready);
  assert.equal(requests,1);assert.equal(get('main').kids.length,4);
  assert(get('previewLine').textContent.includes('00:00:03,550'));
  assert(get('previewLine').textContent.includes('Teste-4-Faixas'));
  assert.equal(cell(3).style.backgroundPosition,'center 100%');
  assert.equal(cell(0).style.backgroundSize,'100% 400%');
  const initial=cell(0).style.backgroundImage;assert(initial.length>1000);
  await poll();await sleep(280);assert.equal(requests,1);
  cursor=11.25;await poll();cursor=11.5;await sleep(300);assert.equal(requests,1);
  cursor=10.55;await poll();assert(ready());assert.equal(requests,1);
  cursor=12.25;await poll();await until(ready);
  assert.equal(requests,2);assert(get('previewLine').textContent.includes('gravação 2.mp4'));
  assert.notEqual(cell(0).style.backgroundImage,initial);
  selected=[clip(77,await media(original,3),10,3)];cursor=10.55;await poll();
  assert(ready());assert.equal(cell(0).style.backgroundImage,initial);assert.equal(requests,2);
  assert.equal(get('main').kids[3].className,'active');
  delay=true;cursor=11.2;await poll();await until(()=>requests===3);
  cursor=10.55;await poll();assert.equal(kills,1);delay=false;
  await sleep(550);assert.equal(cell(0).style.backgroundImage,initial);
  fail=true;cursor=11.3;await poll();await until(()=>get('previewLine').textContent.includes('incompleta'));
  assert(get('main').kids.every(b=>!b.disabled && typeof b.onclick==='function'));
  assert(!get('output').className);fail=false;
  get('previewToggle').onclick();await sleep(300);assert.equal(requests,4);
  assert.equal(get('previewToggle')['aria-pressed'],'false');
  assert.equal(store.get('br.gpiason.multicamswitch.previews.v1'),'off');
  assert.equal(get('main').kids[0].kids[0].tagName,'small');
  get('previewToggle').onclick();await until(ready);assert.equal(requests,5);
  document.hidden=true;events.visibilitychange.forEach(f=>f());cursor=11.6;await poll();await sleep(300);assert.equal(requests,5);
  document.hidden=false;selected=[];await poll();assert.equal(get('main').kids.length,0);assert(get('previewLine').hidden);
  events.beforeunload.forEach(f=>f());
  console.log('Previews OK - original, GPC, cache, 4 streams, moving cursor, cancellation, error recovery, toggle.');
})().catch(err=>{console.error(err);process.exitCode=1});
