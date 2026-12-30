'use strict';
// Exercise the actual shortcut fields, local storage and CEP fallback with a small DOM fixture.
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const code=fs.readFileSync('panel/keys.js','utf8');
const storage='br.gpiason.multicamswitch.keys.v1';
const legacy={enabled:true,rows:Array.from({length:32},(_,i)=>[[1,49],[7,101],[2,81],[5,115-1]][i]||null)};
let saved=JSON.stringify(legacy);
const mount=()=>{
  let active=null, interests=[];
  const nodes={},events={},calls=[];
  const element=tag=>({
    tagName:tag.toUpperCase(),kids:[],hidden:false,disabled:false,
    appendChild(c){this.kids.push(c)},setAttribute(k,v){this[k]=v},
    set textContent(s){this.text=s;this.kids=[]},get textContent(){return this.text},
    focus(){if(active===this)return;if(active)active.blur();active=this;this.onfocus()},
    blur(){if(active===this){active=null;this.onblur()}}
  });
  const get=id=>nodes[id]||(nodes[id]=element('div'));
  const register=(k,fn)=>events[k]=fn;
  const window={addEventListener:register,__adobe_cep__:{registerKeyEventsInterest(s){interests=s?JSON.parse(s):[]}}};
  const document={hidden:false,addEventListener:register,createElement:element,getElementById:get};
  get('names').hidden=get('keySettings').hidden=true;
  const localStorage={getItem(k){assert.equal(k,storage);return saved},setItem(k,s){assert.equal(k,storage);saved=s}};
  vm.runInNewContext(code,{document,window,localStorage,clearTimeout,clearInterval,setTimeout,setInterval});
  const keys=window.MCSKeys({req(){throw Error('Offline test')},dir:'.',onKey:i=>calls.push(i),
    selection:()=>({busy:false,common:[0,1,2,3],names:['JOGO','CÂMERA','LIVE','VERTICAL']}),redraw(){}});
  keys.sync();
  const input=i=>get('keyRows').kids[i].kids[1];
  const event=(vk,mods=0,other={})=>Object.assign({
    keyCode:vk,ctrlKey:!!(mods&2),altKey:!!(mods&1),shiftKey:!!(mods&4),target:active,preventDefault(){this.defaultPrevented=true},stopPropagation(){this.stopped=true}
  },other);
  function down(vk,mods,other){
    const e=event(vk,mods,other);
    if(active)active.onkeydown(e);
    if(!e.stopped)events.keydown(e);
    return e;
  }
  function press(vk,mods,other){
    const e=down(vk,mods,other);
    if(active)active.onkeyup(event(vk,mods,other));
    return e;
  }
  const assign=(i,vk,mods,extra)=>{input(i).focus();return press(vk,mods,extra)};
  const click=id=>{if(active)active.blur();if(!get(id).disabled)get(id).onclick()};
  return {keys,get,calls,down,press,input,assign,click,events,document,interests:()=>interests};
};
let t=mount();
assert.equal(t.keys.label(1),'Ctrl+Alt+Shift+Num 5');
assert.equal(t.keys.label(3),'Alt+Shift+F3');
t.click('shortcuts');
assert.equal(t.interests().length,0);
assert(t.get('keyEnabled').checked);
assert(t.get('keyRows').kids.every(r=>r.kids[1].tagName==='INPUT'));
t.input(0).focus();
assert(t.down(17,2).defaultPrevented);assert.equal(t.input(0).value,'Ctrl+…');
t.down(16,6);assert.equal(t.input(0).value,'Ctrl+Shift+…');
t.press(27);assert.equal(t.input(0).value,'Alt+1');
t.assign(0,81,2);assert.equal(t.get('keySave').disabled,true);
assert.equal(t.input(0)['aria-invalid'],'true');assert.equal(t.input(2)['aria-invalid'],'true');
t.click('keySave');assert.deepStrictEqual(JSON.parse(saved),legacy);
t.assign(0,70,6);assert.equal(t.input(0).value,'Ctrl+Shift+F');
t.input(0).focus();t.down(17,2);t.events.blur();assert.equal(t.input(0).value,'Ctrl+Shift+F');
t.assign(0,8);assert.equal(t.input(0).value,'');
t.get('keyRows').kids[2].kids[2].onclick();assert.equal(t.input(2).value,'');
t.click('keyCancel');assert.deepStrictEqual(JSON.parse(saved),legacy);
t.click('shortcuts');
for(const [vk,mod,extra] of [[123,0],[115,1],[46,3],[32,1],[91,0,{metaKey:true}]]){
  t.assign(0,vk,mod,extra);assert(t.get('keyError').textContent);t.press(27);assert.equal(t.input(0).value,'Alt+1');
}
t.input(0).focus();assert(!t.down(9,0).defaultPrevented);t.input(0).blur();
t.input(0).focus();t.down(80,0,{repeat:true});t.press(27);assert.equal(t.input(0).value,'Alt+1');
t.input(0).focus();t.down(65,0);t.down(65,0,{repeat:true});t.press(65,0,{repeat:true});assert.equal(t.input(0).value,'A');
t.assign(0,49);t.assign(1,97);t.assign(2,188,6,{key:','});t.assign(3,117);
assert.deepEqual([0,1,2,3].map(i=>t.input(i).value),['1','Num 1','Ctrl+Shift+,','F6']);
assert(!t.get('keySave').disabled);assert(!t.get('keyNotice').hidden);
assert.deepStrictEqual(t.calls,[]);
t.click('keySave');t=mount();
assert.deepStrictEqual(t.interests().map(k=>k.keyCode),[49,97,188,117]);
t.press(49);t.press(97);t.press(188,6);t.press(117);t.press(188,2);
t.press(49,0,{target:{tagName:'INPUT'}});t.press(97,0,{repeat:true});
assert.deepStrictEqual(t.calls,[0,1,2,3]);
t.click('shortcuts');
t.assign(2,186,0,{key:'ç'});t.assign(3,107,4);
t.click('keySave');t=mount();
assert.equal(t.keys.label(2),'Ç');assert.equal(t.keys.label(3),'Shift+Num +');
t.click('shortcuts');t.click('keyDefault');t.click('keySave');
assert.equal(t.keys.label(2),'Alt+3');
t.click('shortcuts');
for(let i=0;i<4;i++)t.assign(i,8);
t.click('keySave');assert.match(t.get('keyError').textContent,/pelo menos um/);
t.get('keyEnabled').checked=false;t.click('keySave');t=mount();t.click('shortcuts');
assert.equal(t.input(0).value,'');assert(!t.get('keyEnabled').checked);
console.log('Captura OK - migração, teclas, cancelamento, conflitos, gravação e reabertura');
