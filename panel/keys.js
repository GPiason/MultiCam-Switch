'use strict';
(function () {
  const storage = 'br.gpiason.multicamswitch.keys.v1';
  const modifiers=['','Alt','Ctrl','Ctrl+Alt','Shift','Alt+Shift','Ctrl+Shift','Ctrl+Alt+Shift'];
  const keys={
    8:'Backspace',13:'Enter',32:'Espaço',33:'PgUp',34:'PgDn',35:'End',36:'Home',
    37:'←',38:'↑',39:'→',40:'↓',45:'Insert',46:'Delete',
    106:'Num ×',107:'Num +',108:'Num ,',109:'Num −',110:'Num .',111:'Num /'
  };
  for (let n=0;n<10;n++) { keys[48+n]=String(n);keys[96+n]='Num '+n; }
  for (let n=1;n<=24;n++) if(n!==12) keys[111+n]='F'+n;
  for (let n=65;n<=90;n++) keys[n]=String.fromCharCode(n);
  // Windows VK_OEM_* captions depend on the keyboard layout.
  const punctuation={186:';',187:'=',188:',',189:'-',190:'.',191:'/',192:'Grave',
    193:'ABNT 1',194:'ABNT 2',219:'[',220:'\\',221:']',222:"'",223:'OEM 8',226:'OEM 102'};
  Object.assign(keys,punctuation);
  function allowed(mods,vk) {
    if(!Number.isInteger(mods)||mods<0||mods>7||!Number.isInteger(vk)||!keys[vk])return false;
    if((mods&1) && (vk===115 || vk===32))return false;
    if((mods&3)===3 && vk===46)return false;
    return vk!==8 || mods!==0;
  }
  function modsOf(e) {
    const altGr=e.getModifierState && e.getModifierState('AltGraph');
    return (altGr?3:((e.altKey?1:0)|(e.ctrlKey?2:0))) | (e.shiftKey?4:0);
  }
  const symbol=s=>typeof s==='string' && /^[\x21-\x7e\u00a1-\u00ff]$/.test(s);
  function label(pair,legends) {
    if(!pair)return '';
    const [mods,vk]=pair;
    const cap=punctuation[vk] && legends && symbol(legends[vk]) ? legends[vk] : keys[vk];
    return (mods?modifiers[mods]+'+':'')+cap;
  }
  const defaults = () => Array.from({length:32},(_,i)=>i<4?[1,49+i]:null);
  function validate(rows,legends) {
    if (!Array.isArray(rows) || rows.length!==32) throw Error('Configuração inválida.');
    const used = new Map();
    rows.forEach((pair,i)=>{
      if (pair===null) return;
      if (!Array.isArray(pair) || pair.length!==2 || !allowed(pair[0],pair[1]))
        throw Error('Escolha outra tecla para V'+(i+1)+'.');
      const hotkey = pair.join(',');
      if (used.has(hotkey)) throw Error(label(pair,legends)+' se repete em V'+used.get(hotkey)+' e V'+(i+1)+'.');
      used.set(hotkey,i+1);
    });
    return used.size;
  }
  window.MCSCheckKeys=function(data){
    if(!data||typeof data.enabled!=='boolean'||(!validate(data.rows,data.legends)&&data.enabled))
      throw Error('Atalhos inválidos.');
    if(data.legends!==undefined){
      if(!data.legends||typeof data.legends!=='object'||Array.isArray(data.legends))
        throw Error('Legendas de teclas inválidas.');
      for(const [key,value] of Object.entries(data.legends))
        if(!Object.prototype.hasOwnProperty.call(punctuation,key)||!symbol(value))throw Error('Legenda de tecla inválida.');
    }
  };
  function read() {
    try {
      const data = JSON.parse(localStorage.getItem(storage));
      if (data && typeof data.enabled==='boolean' && (validate(data.rows) || !data.enabled))
        return {enabled:data.enabled,rows:data.rows,legends:data.legends||{}};
    } catch (_) {}
    return {enabled:false,rows:defaults(),legends:{}};
  }

  // The only commands accepted from the helper are registrations and numeric slot IDs.
  function connect(req,dir,trigger,status) {
    let child=null, rev=0, desired='', accepted=0, failed=false, heartbeat=null, deadline=null;
    function shutdown() {
      clearInterval(heartbeat);
      clearTimeout(deadline);
      const proc=child;
      child=null;
      accepted=0;
      if (proc) {
        try { proc.stdin.end('QUIT\n'); } catch (_) {}
        setTimeout(()=>{ if(proc.exitCode==null && !proc.killed) proc.kill(); },1500);
      }
    }
    function abort(proc) {
      if (child!==proc) return;
      failed=true;
      shutdown();
      status('Atalhos da timeline indisponíveis. Clique no painel para usar as teclas aqui. Confira MultiCamKeys.exe.');
    }
    function send(s) {
      if (!child) return;
      try { child.stdin.write(s+'\n'); } catch (_) { abort(child); }
    }
    function start() {
      let proc;
      try {
        proc=req('child_process').spawn(req('path').join(dir,'MultiCamKeys.exe'),[],{
          windowsHide:true,stdio:['pipe','pipe','ignore']
        });
      } catch (_) { abort(null); return; }
      child=proc;
      proc.on('error',()=>abort(proc));
      proc.on('exit',()=>abort(proc));
      proc.stdin.on('error',()=>abort(proc));
      proc.stdout.on('error',()=>abort(proc));
      let buffer='';
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data',chunk=>{
        if (child!==proc) return;
        buffer+=chunk;
        const lines=buffer.split('\n');
        buffer=lines.pop();
        if (buffer.length>1024) { abort(proc);return; }
        for (const line of lines) {
          if (child!==proc) return;
          const [op,serial,value]=line.trim().split('|');
          if (op==='ERROR') { abort(proc);return; }
          if (serial!==String(rev)) continue;
          if (op==='SET') {
            clearTimeout(deadline);
            accepted=rev;
          } else if (op==='ACTIVE' && accepted===rev) {
            const blocked=(value||'').split(',').filter(Boolean).map(x=>x.split(':'));
            const issues=[];
            const group=(code)=>blocked.filter(x=>x[1]===code).map(x=>'V'+(Number(x[0])+1)).join(', ');
            if(group('1409')) issues.push('Tecla ocupada em '+group('1409')+'. Edite em Atalhos.');
            if(group('5')) issues.push('Windows negou o atalho em '+group('5')+'. Clique no painel para usar a tecla aqui.');
            for(const [id,code] of blocked){
              if(code!=='1409' && code!=='5') issues.push('Atalho de V'+(Number(id)+1)+' indisponível na timeline (Windows '+code+').');
            }
            status(issues.join(' '));
          } else if (op==='IDLE') {
            status('');
          } else if (op==='KEY' && accepted===rev && /^(?:[0-9]|[12][0-9]|3[01])$/.test(value)) {
            const slot=Number(value);
            if (desired.split(';').some(s=>s.split(',')[0]===value)) trigger(slot);
          }
        }
      });
      heartbeat=setInterval(()=>send('PING'),1500);
    }
    return {
      sync(payload) {
        if (payload===desired) return;
        desired=payload;
        rev++;accepted=0;
        if (failed) return;
        status('');
        if (!child && !payload) return;
        if (!child) start();
        if (!child) return;
        clearTimeout(deadline);
        const proc=child;
        deadline=setTimeout(()=>abort(proc),4500);
        send('SET|'+rev+'|'+payload);
      },
      reset() {
        shutdown();
        desired='';failed=false;rev++;
        status('');
      }
    };
  }

  window.MCSKeys = function ({req,dir,onKey,onMatch,redraw,selection}) {
    const $=id=>document.getElementById(id);
    let config=read(), draft=[], legends={}, fields=[], shown=4, canUse=false, listening=null;
    const status=text=>{
      $('keyStatus').textContent=text;
      $('keyStatus').hidden=!text;
    };
    let matchSlot=-1;
    const binding=i=>i===matchSlot?[0,70]:config.rows[i];
    const trigger=i=>{
      if(i===matchSlot&&canUse&&onMatch){
        const sel=selection();
        if(sel&&sel.match&&!sel.busy&&!document.hidden&&$('keySettings').hidden&&$('names').hidden&&
          !(document.activeElement&&document.activeElement.id==='markerQuery'))onMatch();
        return;
      }
      if (canUse && config.enabled && config.rows[i] && $('keySettings').hidden &&
          $('names').hidden && !document.hidden) onKey(i);
    };
    const broker=connect(req,dir,trigger,status);
    let panelKeys=[];
    function setPanelKeys(slots) {
      panelKeys=slots.map(i=>{
        const [mods,keyCode]=binding(i);
        return {i,keys:{keyCode,ctrlKey:!!(mods&2),altKey:!!(mods&1),shiftKey:!!(mods&4),metaKey:false}};
      });
      try {
        const cep=window.__adobe_cep__;
        if (cep && typeof cep.registerKeyEventsInterest==='function')
          cep.registerKeyEventsInterest(slots.length ? JSON.stringify(panelKeys.map(x=>x.keys)) : '');
      } catch (_) { /* The native helper can continue independently. */ }
    }
    document.addEventListener('keydown',event=>{
      if (!canUse || event.metaKey || event.isComposing || event.defaultPrevented ||
          (event.target && (event.target.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName)))) return;
      const pair=panelKeys.find(({i,keys:k})=>k.keyCode===event.keyCode && binding(i)[0]===modsOf(event));
      if (!pair) return;
      event.preventDefault();event.stopPropagation();
      if (!event.repeat) trigger(pair.i);
    });

    function sync() {
      const sel=selection();
      const visible=!document.hidden && !$('switcher').hidden && $('keySettings').hidden && $('names').hidden &&
        !(document.activeElement && document.activeElement.id==='markerQuery');
      const ready=!!(visible && sel && !sel.busy);
      const match=!!(ready&&sel.match&&onMatch);
      canUse=ready&&(config.enabled||match);
      $('shortcuts').disabled=!!(sel && sel.busy) || !$('names').hidden;
      $('shortcuts').className=config.enabled ? 'armed' : '';
      $('shortcuts').title=config.enabled ? 'Configurar ou desligar atalhos' : 'Configurar atalhos';
      const slots=ready&&config.enabled ? sel.common.filter(i=>{
        const pair=config.rows[i];
        return pair&&!(onMatch&&pair[0]===0&&pair[1]===70);
      }) : [];
      matchSlot=-1;
      if(match){
        for(let n=31;n>=0;n--)if(!slots.includes(n)){matchSlot=n;break;}
        if(matchSlot<0)matchSlot=slots.pop();
        slots.push(matchSlot);
      }
      setPanelKeys(slots);
      broker.sync(slots.map(i=>[i,...binding(i)].join(',')).join(';'));
    }
    function refresh() {
      const counts=new Map();
      for(const pair of draft)if(pair)counts.set(pair.join(','),(counts.get(pair.join(','))||0)+1);
      fields.forEach(({input,clear,row},i)=>{
        const text=label(draft[i],legends);
        row.className=text.length>12?'long':'';
        input.value=text;
        input.title=text ? 'Alterar '+text : 'Definir atalho';
        input.className=text.length>14?'compact':'';
        input.setAttribute('aria-invalid',String(!!draft[i] && counts.get(draft[i].join(','))>1));
        clear.disabled=!draft[i];
      });
      $('keyNotice').hidden=!draft.some(pair=>pair && !(pair[0]&3));
      try {
        validate(draft,legends);
        $('keyError').textContent='';$('keySave').disabled=false;
      } catch(e) {
        $('keyError').textContent=e.message;$('keySave').disabled=true;
      }
    }
    function stopListening() {
      const input=listening;
      if(!input)return;
      listening=null;
      input.blur();
      refresh();
    }
    function setKey(i,pair) {
      draft[i]=pair;
      refresh();
    }
    function field(i,caption) {
      // A real text input keeps the key event in CEP while the field is focused.
      // The field never accepts typed or pasted text.
      const input=document.createElement('input');
      let captured=0;
      input.type='text';input.autocomplete='off';input.spellcheck=false;input.placeholder='Sem tecla';
      input.setAttribute('aria-label','Atalho de '+caption);
      input.setAttribute('aria-describedby','keyGuide');
      input.onbeforeinput=input.onpaste=input.ondrop=input.oncut=e=>e.preventDefault();
      input.onfocus=()=>{
        if($('keySettings').hidden)return;
        listening=input;captured=0;
        input.className='listening';input.value='Pressione…';
        $('keyError').textContent='';
      };
      input.onblur=()=>{
        if(listening===input){listening=null;refresh();}
      };
      input.onkeyup=e=>{
        if(listening!==input)return;
        if(captured){
          e.preventDefault();e.stopPropagation();
          if((e.keyCode||e.which)===captured)stopListening();
          return;
        }
        const mods=modsOf(e);
        input.value=mods?modifiers[mods]+'+…':'Pressione…';
      };
      input.onkeydown=e=>{
        if(listening!==input || $('keySettings').hidden || document.hidden)return;
        const vk=e.keyCode||e.which;
        if(vk===9)return; // Tab moves between fields.
        e.preventDefault();e.stopPropagation();
        if(e.repeat || e.isComposing || captured)return;
        if(vk===27){stopListening();return;}
        const mods=modsOf(e);
        if(e.metaKey || vk===91 || vk===92){
          $('keyError').textContent='Escolha uma combinação sem a tecla Windows.';return;
        }
        if(vk===16 || vk===17 || vk===18 || (vk>=160 && vk<=165)){
          input.value=mods?modifiers[mods]+'+…':'Pressione…';return;
        }
        if(vk===8 && !mods){captured=vk;setKey(i,null);return;}
        if(!allowed(mods,vk)){
          $('keyError').textContent='Tecla reservada ou indisponível. Escolha outra tecla.';return;
        }
        if(punctuation[vk] && symbol(e.key))legends[vk]=e.key.toUpperCase();
        captured=vk;setKey(i,[mods,vk]);
      };
      return input;
    }
    function rows(bindings) {
      const sel=selection();
      stopListening();
      $('keyRows').textContent='';
      draft=bindings.slice();fields=[];
      for (let i=0;i<shown;i++) {
        const t='V'+(i+1);
        const caption=sel && sel.names[i] ? t+' · '+sel.names[i] : t;
        const row=document.createElement('div'), name=document.createElement('span');
        name.textContent=caption;name.title=caption;
        const input=field(i,caption),clear=document.createElement('button');
        clear.textContent='×';clear.title='Limpar atalho de '+caption;
        clear.setAttribute('aria-label',clear.title);
        clear.onclick=()=>{stopListening();setKey(i,null);};
        row.appendChild(name);row.appendChild(input);row.appendChild(clear);
        $('keyRows').appendChild(row);
        fields.push({input,clear,row});
      }
      refresh();
    }
    const minimal=$('prefs')&&$('prefs').tagName==='SECTION';
    let editing=-1,source=null,color=null;
    function camera(i){
      if(!minimal||!source||!fields[i]||i>=source.names.length)return;
      stopListening();editing=i;
      $('editCam').hidden=false;$('keyDefault').hidden=true;
      $('keyHeading').textContent='Editar câmera · V'+(i+1);
      const name=$('camName');
      name.value=source.names[i];name.disabled=!source.recording;
      name.title=source.recording?'Nome nesta gravação':'Selecione apenas uma gravação para renomear';
      color=source.colors[i];
      const box=$('swatches');box.textContent='';
      const colors=['Menta','Pêssego','Azul','Lilás','Rosa','Amarelo'];
      source.palette.forEach((c,j)=>{
        const b=document.createElement('button');
        b.style.background=c;b.title=colors[j];b.setAttribute('aria-label',colors[j]);
        b.setAttribute('aria-pressed',String(c===color));
        b.onclick=()=>{color=c;Array.from(box.children).forEach(x=>x.setAttribute('aria-pressed',String(x===b)));};
        box.appendChild(b);
      });
      fields.forEach((f,j)=>{f.row.hidden=j!==i;});
    }
    function show(open,index) {
      stopListening();
      $('switcher').hidden=open;$('keySettings').hidden=!open;
      if(minimal){
        $('prefs').hidden=true;$('editCam').hidden=true;
        $('keyDefault').hidden=false;editing=-1;
        $('keyHeading').textContent='Câmeras e atalhos';
      }
      if (open) {
        const sel=selection();
        shown=Math.max(4,sel?sel.names.length:0,config.rows.reduce((last,row,i)=>row?i+1:last,0));
        $('keyEnabled').checked=config.enabled;
        legends=Object.assign({},config.legends);
        rows(config.rows);
        if(minimal){
          source=sel;
          $('keyGuide').textContent='Clique na tecla e pressione o atalho. Esc cancela e Backspace limpa.'+(index==null&&sel?' Clique no nome para editar a câmera.':'');
          if(sel)fields.forEach((f,i)=>{
            if(i>=sel.names.length)return;
            const name=f.row.firstChild;
            name.className='editLine';name.tabIndex=0;name.setAttribute('role','button');
            name.onclick=()=>camera(i);
            name.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();camera(i);}};
          });
          if(index!=null)camera(index);
        }
      }
      sync();
    }
    $('shortcuts').onclick=()=>show(true);
    $('keyCancel').onclick=()=>{show(false);if(minimal)redraw();};
    $('keyDefault').onclick=()=>rows(defaults());
    $('keySave').onclick=()=>{
      stopListening();
      const enabled=$('keyEnabled').checked;
      try {
        if (!validate(draft,legends) && enabled) throw Error('Defina pelo menos um atalho.');
        if(onMatch&&enabled&&draft.some(r=>r&&r[0]===0&&r[1]===70))throw Error('F está reservado para Match Frame. Use uma combinação para a câmera.');
        const next={enabled,rows:draft.slice(),legends:{}};
        for(const pair of draft){
          if(pair && punctuation[pair[1]] && symbol(legends[pair[1]]))
            next.legends[pair[1]]=legends[pair[1]];
        }
        const changes=[[storage,JSON.stringify(next)]];
        if(minimal&&editing>=0){
          const now=selection();
          if(!now||now.recording!==source.recording||!now.names[editing])throw Error('A seleção mudou. Cancele e abra a câmera novamente.');
          if(source.recording){
            const name=$('camName').value.trim();
            if(!name)throw Error('Digite o nome da câmera.');
            if(name!==source.names[editing])changes.push(['dc3.'+source.recording+'.'+editing,name]);
          }
          changes.push(['mcs.color.'+editing,color]);
        }
        const old=changes.map(([k])=>[k,localStorage.getItem(k)]);
        try{for(const [k,v] of changes)localStorage.setItem(k,v);}
        catch(e){for(const [k,v] of old)if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);throw e;}
        config=next;
      } catch (e) { $('keyError').textContent=e.message;return; }
      broker.reset();show(false);redraw();
    };
    window.addEventListener('beforeunload',()=>{setPanelKeys([]);broker.reset();});
    window.addEventListener('blur',stopListening);
    document.addEventListener('visibilitychange',()=>{if(document.hidden)stopListening();sync();});
    return {sync,edit(i){show(true,i);},reload(){broker.reset();config=read();sync();}, label:i=>config.enabled && !(onMatch&&config.rows[i]&&config.rows[i].join(',')==='0,70') ? label(config.rows[i],config.legends) : ''};
  };
})();
