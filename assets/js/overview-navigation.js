"use strict";
window.OverviewNavigation=(()=>{
 function context(){const active=document.querySelector('[data-mode][aria-pressed="true"]');return new URLSearchParams({visao:active?.dataset.mode||'corrente',ano:[...document.getElementById('heatYear').selectedOptions].map(o=>o.value).join(','),mes:[...document.getElementById('heatMonth').selectedOptions].map(o=>o.value).join(','),periodo:[...document.getElementById('heatPeriod').selectedOptions].map(o=>o.value).join(',')}).toString();}
 return {link:destination=>'indicador.html?'+new URLSearchParams({destino:destination,retorno:context()})};
})();

// Mesmo controle nativo cinza dos históricos gerais, sem miniatura azul.
window.OverviewHistoryScroll=(chart,host,count,left=75)=>{
 const visible=Math.max(2,Math.floor((chart.getWidth()-left-35)/105)),span=Math.max(0,count-visible);
 chart.setOption({dataZoom:[{type:'inside',disabled:true,xAxisIndex:0,filterMode:'none',startValue:span,endValue:Math.max(0,count-1)}]},{replaceMerge:['dataZoom']});
 const scroll=document.createElement('div');scroll.className='heat-history-scroll';scroll.style.marginLeft=left+'px';scroll.setAttribute('aria-label','Percorrer períodos do histórico');scroll.hidden=!span;scroll.append(document.createElement('div'));host.after(scroll);
 if(span){scroll.firstElementChild.style.width=(scroll.clientWidth*count/visible)+'px';scroll.onscroll=()=>{const max=scroll.scrollWidth-scroll.clientWidth;if(max<=0)return;const start=Math.round(scroll.scrollLeft/max*span);chart.dispatchAction({type:'dataZoom',startValue:start,endValue:start+visible-1});};scroll.scrollLeft=scroll.scrollWidth;}
};
