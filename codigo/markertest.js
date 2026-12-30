'use strict';
// Direct tests of ExtendScript navigation and of the model used by the CEP drawer.
const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const nav=require('../panel/markers');
const R=254016000000,T=s=>({seconds:s,ticks:String(Math.round(s*R))});
let seq,ctx,host,orig={},cursor=0,jumps=0,reads=0,selection=[],token=0;
const items=[];
function collection(rows){
  const data=rows.map(([time,name,color,comment])=>({start:T(time),name,comments:comment,
    getColorByIndex(index){reads++;assert.strictEqual(index,data.indexOf(this));return color;}}));
  return {data,get numMarkers(){return data.length},getFirstMarker(){return data[0]},getNextMarker(m){return data[data.indexOf(m)+1]}};
}
function item(file,rows,src=file){
 const mc=collection(rows);
 const p={getMarkers:()=>mc,nodeId:50+items.length,getMediaPath:()=>file};
 items.push(p);items.numItems=items.length;orig['p'+file]=src;return p;
}
function clip(id,p,start,at,duration){
 return {mediaType:'Video',projectItem:p,nodeId:id,start:T(start),end:T(start+duration),duration:T(duration),inPoint:T(at),outPoint:T(at+duration),getSpeed:()=>1,isSpeedReversed:()=>false};
}
function initialize(){
 seq={timebase:String(R/60),sequenceID:44,getSelection:()=>selection,getPlayerPosition:()=>T(cursor),
   setPlayerPosition(t){assert.equal(typeof t,'string');assert(/^[0-9]+$/.test(t));jumps++;cursor=Number(t)/R;return true;},
   markers:collection([[1,'Abertura',4],[44,'Fim',6]])};
 ctx={app:{project:{activeSequence:seq,rootItem:{children:items}}},ProjectItemType:{BIN:2}};
 vm.runInNewContext(fs.readFileSync('panel/host.jsx','utf8'),ctx);host=ctx.GPDirect;
}
function unwrap(s){assert(s.startsWith('OK|'),s);return s.slice(3);}
function read(chapters=()=>[]){
 const key=String(++token),snapshot=unwrap(host.peek());
 const data=nav.parseHead(unwrap(host.markerStart(key,snapshot,orig)));
 let more=true,n=0;
 while(more){more=nav.page(data,unwrap(host.markerPage(key)));if(++n>100)throw Error('page loop');}
 const model={sources:new Map(Object.keys(orig).map(k=>[k.slice(1),{file:orig[k]}]))};
 const list=nav.assemble(data,model,chapters);
 const go=m=>host.markerGo(key,m.slot,String(m.t),m.group,m.index);
 return {key,list,go,n,stamp:data.stamp};
}
const source=path.resolve('Teste-4-Faixas.mp4'),ref=path.resolve('V2.gpc');
const native=item(source,[[2,'(cyan) trofeu',7],[3,'🔥 Café | 100% \nÁGUA',2],[4,'Exato',3],[5,'(green) final',0],[6,'Fora',4]]);
const gpc=item(ref,[[2,'(cyan) trofeu',1],[3.5,'Anotação GPC',6]],source);
const chapters=()=>[[0,'Inicio'],[2,'(cyan) trofeu'],[5,'(green) final']];
initialize();
const c1=clip(8,gpc,10,2,2),c2=clip(9,native,25,4,2);
selection=[c1,c2,{mediaType:'Audio'}];
let r=read(chapters);
assert.equal(r.list.length,7);
assert.equal(nav.search(r.list,'trofeu',7).length,1);
assert.equal(nav.search(r.list,'agua cafe',2).length,1);
assert(!r.list.find(m=>m.name==='Fora'||m.name==='Inicio'));
assert.equal(r.list.find(m=>m.name==='Exato').at,25*R);
assert.equal(r.list.find(m=>m.name==='Anotação GPC').at,11.5*R);
assert.equal(r.list.find(m=>m.name==='final').at,26*R);
unwrap(r.go(r.list.find(m=>m.name==='trofeu')));assert.equal(cursor,10);
assert(host.peek(true).startsWith('OK|8|2.000000000|cursor'));
unwrap(r.go(r.list[0]));assert.equal(cursor,1);assert(host.peek(true).startsWith('OK|\n'));
assert.equal(jumps,2);assert.equal(selection.length,3);
const target=r.list.find(m=>m.name==='Exato');
c2.start=T(200);c2.end=T(202);assert.notEqual(unwrap(host.markerStamp()),r.stamp);
unwrap(r.go(target));assert.equal(cursor,200);
c2.inPoint=T(4.5);c2.outPoint=T(6.5);
assert.match(r.go(target),/^ERR/);assert.equal(cursor,200);
selection=[c1];assert.match(r.go(target),/^ERR/);
seq.sequenceID=45;assert.match(r.go(r.list[0]),/^ERR/);assert.equal(jumps,3);
seq.sequenceID=44;
selection=[clip(11,native,30,2,2),clip(12,native,31,2,2)];
r=read();assert.equal(nav.search(r.list,'trofeu',7).length,2);
unwrap(r.go(r.list.find(m=>m.slot===0&&m.color===2)));
assert.equal(cursor,31);assert(host.peek(true).startsWith('OK|11|3.000000000|cursor'));
native.getMarkers().data[0].start=T(2.2);
assert.match(r.go(r.list.find(m=>m.slot===0&&m.color===7)),/^ERR/);
const many=Array.from({length:1500},(_,i)=>[i/2,'Evento '+i,i%8]);
many.push([5882,'Troféu final',7]);
const p=item(path.resolve('Longo.mp4'),many);
selection=[clip(30,p,8,0,5900),clip(31,p,6200,5881,2)];
reads=0;r=read();
assert(r.n>=16);assert.equal(reads,1503);assert.equal(r.list.length,1504);
const hits=nav.search(r.list,'trofeu FINAL',7);assert.equal(hits.length,2);
unwrap(r.go(hits[1]));assert.equal(cursor,6201);
assert.equal(nav.clock(hits[1].t),'01:38:02,000');
unwrap(host.markerClose(r.key));assert.match(r.go(hits[1]),/^ERR/);
selection=[clip(20,native,1,1,2)];selection[0].isSpeedReversed=()=>true;
r=read();assert.equal(r.list.length,2);
selection=[];r=read();assert.equal(r.list.length,2);unwrap(r.go(r.list[1]));assert.equal(cursor,44);
seq.timebase=String(R*1001/30000);
seq.markers=collection([[10.00001,'Subquadro',7]]);
r=read();unwrap(r.go(r.list[0]));assert(Math.abs(cursor-10.00001)<=1001/60000);
console.log('Markers OK - 1501 source markers, colors, repeats, trims, move, sequence, stale data, 29.97 fps.');
