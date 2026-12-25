(() => {
 const media=matchMedia('(max-width:47.999rem)'),brand=document.querySelector('.header-brand'),wordmark=brand?.querySelector('.wordmark');
 if(!brand||!wordmark)return;
 const languages=[['en','English'],['es','Español'],['fr','Français'],['de','Deutsch'],['el','Ελληνικά'],['it','Italiano'],['pt','Português'],['ar','العربية'],['zh-CN','中文'],['hi','हिन्दी']];
 let copy,select;
 const stored=()=>{try{return localStorage.getItem('ygv-language')||'en';}catch{return'en';}};
 const fit=()=>{if(!select||!media.matches)return;const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');ctx.font=getComputedStyle(select).font;select.style.width=Math.ceil(ctx.measureText(select.selectedOptions[0].textContent).width+2)+'px';};
 const translate=()=>{
  if(!select)return;
  try{localStorage.setItem('ygv-language',select.value);}catch{}
  const target=new URL(location.pathname+location.search+location.hash,'https://ygvoice.org');target.searchParams.delete('_x_tr_sl');target.searchParams.delete('_x_tr_tl');target.searchParams.delete('_x_tr_hl');
  if(select.value==='en'){if(location.hostname.endsWith('.translate.goog'))location.assign(target.href);return;}
  const url=new URL('https://translate.google.com/translate');url.search=new URLSearchParams({sl:'en',tl:select.value,u:target.href}).toString();location.assign(url.href);
 };
 const update=()=>{
  if(media.matches&&!copy){
   document.body.classList.add('has-shared-mobile-header');brand.closest('.header-inner').classList.add('has-centered-mobile-brand','shared-mobile-header');
   copy=document.createElement('div');copy.className='header-brand-copy';wordmark.before(copy);copy.append(wordmark);
   const control=document.createElement('label');control.className='header-language home-language-control';
   select=document.querySelector('#mobile-home-language')||document.createElement('select');
   if(!select.id){select.id='header-language-select';for(const [value,label]of languages)select.add(new Option(label,value));}
   select.setAttribute('aria-label','Website language');control.htmlFor=select.id;
   control.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 6h14M5 18h14"/></svg>';
   control.append(select);control.insertAdjacentHTML('beforeend','<svg class="header-language-arrow" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="m3 4.5 3 3 3-3"/></svg>');
   copy.append(control);document.querySelector('.mobile-home-language')?.remove();
   const saved=stored();select.value=languages.some(l=>l[0]===saved)?saved:'en';
   select.addEventListener('change',()=>{fit();translate();});fit();
  }else if(!media.matches&&copy){document.body.classList.remove('has-shared-mobile-header');copy.before(wordmark);copy.remove();copy=undefined;select=undefined;brand.closest('.header-inner').classList.remove('has-centered-mobile-brand','shared-mobile-header');}
 };
 update();if(media.addEventListener)media.addEventListener('change',update);else media.addListener(update);
 document.fonts.ready.then(fit);window.addEventListener('resize',fit);
 if(select&&select.value!=='en'&&['ygvoice.org','www.ygvoice.org'].includes(location.hostname))translate();
})();
