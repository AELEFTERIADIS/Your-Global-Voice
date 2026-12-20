(() => {
 const media=matchMedia('(max-width:47.999rem)'),brand=document.querySelector('.header-brand'),wordmark=brand?.querySelector('.wordmark');
 if(!brand||!wordmark)return;
 let copy;
 const update=()=>{
  if(media.matches&&!copy){
   brand.closest('.header-inner').classList.add('has-centered-mobile-brand');
   copy=document.createElement('div');copy.className='header-brand-copy';wordmark.before(copy);copy.append(wordmark);
   const button=document.createElement('button');button.className='header-language';button.type='button';button.setAttribute('aria-label','Website language: English (design preview)');button.setAttribute('aria-disabled','true');button.title='Language selection preview';
   button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18M5 6h14M5 18h14"/></svg><span>English</span><svg class="header-language-arrow" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 4.5 3 3 3-3"/></svg>';
   copy.append(button);
  }else if(!media.matches&&copy){copy.before(wordmark);copy.remove();copy=undefined;brand.closest('.header-inner').classList.remove('has-centered-mobile-brand');}
 };
 update();if(media.addEventListener)media.addEventListener('change',update);else media.addListener(update);
})();
