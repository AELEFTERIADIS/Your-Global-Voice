(()=>{
 const phone=matchMedia('(max-width:47.999rem)'),template=document.querySelector('#mobile-projects-content');if(!template)return;
 phone.addEventListener?.('change',()=>location.reload());if(!phone.matches)return;
 const main=document.querySelector('#main');main.replaceChildren(template.content.cloneNode(true));document.body.classList.add('mobile-projects-page');
 const root=main.querySelector('.mobile-projects');
 const language=()=>{const lang=document.documentElement.lang||'en';root.lang=lang;root.dir=/^(ar|he|fa|ur)(-|$)/.test(lang)?'rtl':'ltr';};language();new MutationObserver(language).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
})();
