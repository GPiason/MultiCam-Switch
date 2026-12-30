'use strict';
window.MCSAudio=function(host){
 const b=document.getElementById('pxToggle'),status=document.getElementById('avStatus');
 let pending=false;
 async function sync(toggle){
   if(pending)return;
   pending=true;b.disabled=true;
   try{
     const on=(await host('proxySwitch',[toggle]))==='1';
     if(b.querySelector&&b.querySelector('svg')){
       b.title=on?'Proxies ligados · Desativar':'Proxies desligados · Ativar';
       b.setAttribute('aria-label',b.title);
     }else b.textContent=on?'Proxies ligados':'Proxies desligados';
     b.style.color=on?'#7de7cb':'#ccc';b.setAttribute('aria-pressed',String(on));
     if(toggle)status.textContent=on?'Preferência global ligada para itens com proxy vinculado.':'Preferência global desligada.';
   }catch(e){if(b.querySelector&&b.querySelector('svg'))b.title='Estado dos proxies indisponível';else b.textContent='Proxies · ?';if(toggle)status.textContent=e.message;}
   finally{pending=false;b.disabled=false;}
 }
 b.onclick=()=>sync(true);
 window.addEventListener('focus',()=>sync(false));
 setInterval(()=>{if(!document.hidden)sync(false);},4000);
 sync(false);
};
window.MCSAudio.fast=true;
