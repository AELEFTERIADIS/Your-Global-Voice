import {animalSupportArea} from './animal-general-support-options.js';
const phone=matchMedia('(max-width:47.999rem)');if(!phone.matches){location.replace(new URL('projects.html#projects-animal-welfare',location.href).href);}else{
phone.addEventListener?.('change',()=>location.reload());const template=document.querySelector('#animal-general-content');document.querySelector('#main').replaceChildren(template.content.cloneNode(true));document.body.classList.add('stray-project-page');const root=document.querySelector('.animal-general');
for(const label of root.querySelectorAll('[data-area]')){const area=animalSupportArea(label.dataset.area);label.style.setProperty('--area-color',area.color);}
const donate=root.querySelector('.stray-donate');root.addEventListener('change',event=>{if(!event.target.matches('[name="animal-support-area"]'))return;const area=animalSupportArea(event.target.value);if(!area)return;const target=new URL('donate.html',location.href);target.searchParams.set('designation','animal-welfare');target.searchParams.set('supportArea',area.id);target.hash='donation-payment';donate.href=target.href;});
 // Reuse the approved About Us discretionary-hyphenation behavior, scoped to prose.
 // Soft hyphens are displayed only at a line ending, never as permanent word changes.
 const englishBreaks={"abandonment":[4,7],"advancing":[2,6],"animals":[2,3],"compassionate":[3,6,10],"contribution":[3,6,8],"countless":[5],"cruelty":[3],"deprived":[2],"essential":[2,5],"exploitation":[2,8],"initiatives":[3,6],"mission":[3],"neglect":[2],"prevent":[3],"promote":[3],"protect":[3],"protection":[3,6],"provide":[3],"respond":[2],"suffering":[3,6],"support":[3],"treatment":[5],"veterinary":[3,6],"vulnerable":[3,6,7],"welfare":[3],"worldwide":[5]};
 const prose=root;
 const applyLanguage=()=>{
  textObserver.disconnect();
  let selected='en';try{selected=localStorage.getItem('ygv-language')||'en';}catch{}
  const documentLanguage=document.documentElement.lang||'en';
  const language=documentLanguage.split('-')[0]==='en'&&selected!=='en'?selected:documentLanguage;
  for(const paragraph of prose.querySelectorAll('.animal-general-prose,.stray-more-copy p')){
   paragraph.lang=language;paragraph.dir=/^(ar|he|fa|ur)(-|$)/.test(language)?'rtl':'ltr';
   const walker=document.createTreeWalker(paragraph,NodeFilter.SHOW_TEXT);let node;
   while(node=walker.nextNode()){
    const plain=node.data.replace(/\u00ad/g,'');
    const value=language.split('-')[0]==='en'?plain.replace(/[A-Za-z]{7,}/g,word=>{
     const points=(englishBreaks[word.toLowerCase()]||[]).filter(point=>point>=2&&word.length-point>=3);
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
}
