(()=>{
 const phone=matchMedia('(max-width:47.999rem)');
 if(!phone.matches){location.replace(new URL('projects.html#projects-animal-welfare',location.href).href);return;}
 phone.addEventListener?.('change',()=>location.reload());
 const template=document.querySelector('#stray-project-content');
 if(template)document.querySelector('#main').replaceChildren(template.content.cloneNode(true));
 document.body.classList.add('stray-project-page');
 const root=document.querySelector('.stray-project');if(!root)return;const donate=root.querySelector('.stray-donate');root.addEventListener('change',event=>{if(!event.target.matches('[name="stray-purpose"]'))return;const target=new URL('donate.html',location.href);target.searchParams.set('cause','animal-welfare');target.searchParams.set('project',event.target.value);target.hash='donation-payment';donate.href=target.href;});
 // Reuse the approved About Us discretionary-hyphenation behavior, scoped to prose.
 // Soft hyphens are displayed only at a line ending, never as permanent word changes.
 const englishBreaks={"communities":[3,5,7],"information":[5,7],"protection":[3,6],"support":[3],"vulnerable":[3,6,7],"welfare":[3],"countless":[5],"struggle":[5],"survive":[3],"disease":[3],"abandonment":[4,7],"painful":[4],"reality":[4],"initiative":[3,6],"awareness":[5],"shelters":[4],"providing":[3,6],"veterinary":[3,6],"themselves":[4],"without":[4],"suffering":[3,6],"project":[4]};
 const prose=root.querySelector('.stray-more-copy');
 const applyLanguage=()=>{
  textObserver.disconnect();
  let selected='en';try{selected=localStorage.getItem('ygv-language')||'en';}catch{}
  const documentLanguage=document.documentElement.lang||'en';
  const language=documentLanguage.split('-')[0]==='en'&&selected!=='en'?selected:documentLanguage;
  for(const paragraph of prose.querySelectorAll('p')){
   paragraph.lang=language;paragraph.dir=/^(ar|he|fa|ur)(-|$)/.test(language)?'rtl':'ltr';
   const walker=document.createTreeWalker(paragraph,NodeFilter.SHOW_TEXT);let node;
   while(node=walker.nextNode()){
    const plain=node.data.replace(/\u00ad/g,'');
    const value=language.split('-')[0]==='en'?plain.replace(/[A-Za-z]{7,}/g,word=>{
     const points=(englishBreaks[word.toLowerCase()]||[]).filter(point=>point>=3&&word.length-point>=3);
     return [...word].map((letter,index)=>(points.includes(index)?'\u00ad':'')+letter).join('');
    }):plain;
    if(node.data!==value)node.data=value;
   }
  }
  textObserver.observe(prose,{subtree:true,childList:true,characterData:true});
 };
 const textObserver=new MutationObserver(applyLanguage);applyLanguage();
 new MutationObserver(applyLanguage).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 window.addEventListener('storage',event=>{if(event.key==='ygv-language')applyLanguage();});
})();
