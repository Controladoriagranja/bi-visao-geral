"use strict";
(()=>{
 const q=new URLSearchParams(location.search),frame=document.getElementById('overviewIndicatorFrame'),back=document.getElementById('overviewBack');
 function safeReturn(value){const input=new URLSearchParams(value||''),safe=new URLSearchParams();for(const key of ['visao','ano','mes','periodo']){const value=input.get(key);if(value&&/^[a-z0-9-]+$/.test(value))safe.set(key,value);}return safe.toString();}
 const saved=safeReturn(q.get('retorno'));back.href='visao-geral.html?'+saved;
 const allowed=new Set(['/bi-zootecnico/detalhes.html','/BI-PCP/index.html','/Bi-Matrizes/producao.html','/Bi-Matrizes/incubatorio.html','/bi-Logistica/otif.html']);
 try{const url=new URL(q.get('destino'));if(url.protocol!=='https:'||url.hostname!=='controladoriagranja.github.io'||!allowed.has(url.pathname))throw Error('Destino de relatório não reconhecido.');
  frame.src=url.href;frame.hidden=false;
  window.addEventListener('message',event=>{if(event.source!==frame.contentWindow||event.origin!==url.origin||event.data?.type!=='bi:overview-return')return;back.href='visao-geral.html?'+(saved||safeReturn(event.data.query));});
 }catch(error){document.getElementById('overviewIndicatorError').textContent=error.message;document.getElementById('overviewIndicatorError').hidden=false;}
 document.getElementById('overviewMaximize').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch(_){}};
})();
