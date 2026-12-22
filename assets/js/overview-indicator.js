"use strict";
(()=>{
 const q=new URLSearchParams(location.search),frame=document.getElementById('overviewIndicatorFrame'),back=document.getElementById('overviewBack');
 function safeReturn(value){const input=new URLSearchParams(value||''),safe=new URLSearchParams();for(const key of ['visao','ano','mes','periodo']){const value=input.get(key);if(value&&/^[a-z0-9,-]+$/.test(value))safe.set(key,value);}return safe.toString();}
 const saved=safeReturn(q.get('retorno'));back.href='./?'+saved;
 if(parent===window){back.hidden=false;document.body.classList.add('overview-standalone');}
 const allowed=new Set(['/bi-zootecnico/detalhes.html','/BI-PCP/index.html','/Bi-Matrizes/producao.html','/Bi-Matrizes/incubatorio.html','/bi-Logistica/otif.html','/bi-Logistica/index.html','/bi-fabrica-racao/custo-producao.html','/bi-fabrica-racao/diario-da-fabrica.html','/bi-fabrica-racao/producao-formula-realizado.html']);
 try{const url=new URL(q.get('destino'));if(url.protocol!=='https:'||url.hostname!=='controladoriagranja.github.io'||!allowed.has(url.pathname))throw Error('Destino de relatório não reconhecido.');
  frame.src=url.href;frame.hidden=false;
  const notify=()=>{if(parent!==window)parent.postMessage({type:'bi:overview-return',query:saved},location.origin);};
  frame.addEventListener('load',notify);window.addEventListener('load',notify);notify();
  window.addEventListener('message',event=>{if(event.source!==frame.contentWindow||event.origin!==url.origin||event.data?.type!=='bi:overview-return')return;back.href='./?'+(saved||safeReturn(event.data.query));notify();});
 }catch(error){document.getElementById('overviewIndicatorError').textContent=error.message;document.getElementById('overviewIndicatorError').hidden=false;}
})();
