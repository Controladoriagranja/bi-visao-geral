"use strict";
window.OverviewNavigation=(()=>{
 function context(){const active=document.querySelector('[data-mode][aria-pressed="true"]');return new URLSearchParams({visao:active?.dataset.mode||'corrente',ano:document.getElementById('heatYear').value,mes:document.getElementById('heatMonth').value,periodo:document.getElementById('heatPeriod').value}).toString();}
 return {link:destination=>'indicador.html?'+new URLSearchParams({destino:destination,retorno:context()})};
})();
