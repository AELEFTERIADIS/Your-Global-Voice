(() => {
 const select=document.querySelector('#mobile-home-language');
 if(!select)return;
 const measure=document.createElement('canvas').getContext('2d');
 const fitSelector=()=>{if(!matchMedia('(max-width:47.999rem)').matches)return;measure.font=getComputedStyle(select).font;select.style.width=Math.ceil(measure.measureText(select.selectedOptions[0].textContent).width+15)+'px';};
 fitSelector();document.fonts.ready.then(fitSelector);window.addEventListener('resize',fitSelector);
 select.addEventListener('change',()=>{
  fitSelector();
  if(!matchMedia('(max-width:47.999rem)').matches||select.value==='en')return;
  const url=new URL('https://translate.google.com/translate');
  url.search=new URLSearchParams({sl:'en',tl:select.value,u:'https://ygvoice.org/'}).toString();
  window.location.assign(url.href);
 });
})();
