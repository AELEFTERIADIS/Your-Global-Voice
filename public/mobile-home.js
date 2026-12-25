(() => {
 const select=document.querySelector('#mobile-home-language');
 if(!select)return;
 const measure=document.createElement('canvas').getContext('2d');
 const fitSelector=()=>{if(!matchMedia('(max-width:47.999rem)').matches)return;measure.font=getComputedStyle(select).font;select.style.width=Math.ceil(measure.measureText(select.selectedOptions[0].textContent).width+2)+'px';};
 const causes=document.querySelector('.mobile-home-causes');
 if(causes){
  const phone=matchMedia('(max-width:47.999rem)');
  let frame=0,scale=1;
  const fitTitles=()=>{
   frame=0;
   if(!phone.matches){causes.style.removeProperty('--cause-title-scale');scale=1;return;}
   const titles=[...causes.querySelectorAll('.mobile-home-cause > span')];
   const probe=document.createElement('span');
   Object.assign(probe.style,{position:'absolute',visibility:'hidden',pointerEvents:'none',whiteSpace:'pre',width:'max-content',maxWidth:'none',padding:'0',margin:'0',border:'0'});
   probe.setAttribute('aria-hidden','true');causes.append(probe);
   let shared=1;
   for(const title of titles){
    const style=getComputedStyle(title),card=title.parentElement,cardStyle=getComputedStyle(card);
    const baseSize=parseFloat(style.fontSize)/scale;
    probe.style.fontFamily=style.fontFamily;probe.style.fontWeight=style.fontWeight;probe.style.fontStyle=style.fontStyle;probe.style.fontSize=baseSize+'px';probe.style.letterSpacing=style.letterSpacing;
    const inner=card.clientWidth-parseFloat(cardStyle.paddingLeft)-parseFloat(cardStyle.paddingRight);
    const available=inner-2*Math.max(2,inner*.06);
    // Measure the approved explicit lines, including translated nested text.
    let text='';const walk=node=>{for(const child of node.childNodes){if(child.nodeType===3)text+=child.textContent;else if(child.nodeName==='BR')text+='\n';else walk(child);}};walk(title);
    for(const line of text.split('\n')){probe.textContent=line.trim();const width=probe.getBoundingClientRect().width;if(width>0)shared=Math.min(shared,available/width);}
   }
   probe.remove();
   const next=Math.max(0,Math.min(1,shared));
   if(Math.abs(next-scale)>.0001){scale=next;causes.style.setProperty('--cause-title-scale',String(scale));}
  };
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(fitTitles);};
  document.fonts.ready.then(schedule);document.fonts.addEventListener?.('loadingdone',schedule);
  window.addEventListener('resize',schedule);select.addEventListener('change',schedule);
  if(phone.addEventListener)phone.addEventListener('change',schedule);else phone.addListener(schedule);
  if('ResizeObserver' in window)new ResizeObserver(schedule).observe(causes);
  // Translation can replace text nodes without changing the selector value.
  const observer=new MutationObserver(schedule);
  for(const title of causes.querySelectorAll('.mobile-home-cause > span'))observer.observe(title,{subtree:true,characterData:true,childList:true});
  schedule();
 }
 const mountHeaderLanguage=()=>{
  if(!matchMedia('(max-width:47.999rem)').matches)return;
  const header=document.querySelector('.site-header .header-language');if(!header)return;
  const control=document.createElement('label');control.className=header.className+' home-language-control';control.htmlFor=select.id;
  const icons=[...header.querySelectorAll('svg')];control.append(icons[0],select,icons[1]);
  select.setAttribute('aria-label','Website language');
  header.replaceWith(control);document.querySelector('.mobile-home-language')?.remove();
  fitSelector();
 };
 if(document.readyState!=='complete')document.addEventListener('DOMContentLoaded',mountHeaderLanguage,{once:true});else mountHeaderLanguage();
 fitSelector();document.fonts.ready.then(fitSelector);window.addEventListener('resize',fitSelector);
 select.addEventListener('change',()=>{
  fitSelector();
  if(!matchMedia('(max-width:47.999rem)').matches||select.value==='en')return;
  const url=new URL('https://translate.google.com/translate');
  url.search=new URLSearchParams({sl:'en',tl:select.value,u:'https://ygvoice.org/'}).toString();
  window.location.assign(url.href);
 });
})();
