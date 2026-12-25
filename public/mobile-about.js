(()=>{
 const phone=matchMedia('(max-width:47.999rem)');const changed=()=>location.reload();if(phone.addEventListener)phone.addEventListener('change',changed);else phone.addListener(changed);
 if(!phone.matches)return;
 const template=document.querySelector('#mobile-about-content');if(!template)return;
 document.querySelector('#main').replaceChildren(template.content.cloneNode(true));document.body.classList.add('mobile-about-page');
 const root=document.querySelector('.mobile-about'),profiles=[...root.querySelectorAll('.ma-profile')];
 // Reviewed English breakpoints derived from LibreOffice's en_US hyphenation dictionary.
 // U+00AD is discretionary: browsers display it only when taking that line break.
 const englishBreaks={"assistance":[5],"collective":[3,6],"compassion":[3,6],"dignity":[3],"environmental":[4,7,10],"humanitarian":[5,6,9],"independent":[4,7],"international":[5,7],"multicultural":[3,5,8],"nonpartisan":[3,6,8],"nonprofit":[3],"organization":[4,6,8],"protection":[3,6],"solidarity":[3,4,7],"sustainable":[3,7],"welfare":[3]};
 const intro=root.querySelector('.ma-intro');
 const applyDiscretionaryHyphens=()=>{
  hyphenObserver.disconnect();
  let selected='en';try{selected=localStorage.getItem('ygv-language')||'en';}catch{}
  const documentLanguage=document.documentElement.lang||'en',lang=documentLanguage.split('-')[0]==='en'&&selected!=='en'?selected:documentLanguage;
  for(const paragraph of intro.querySelectorAll('p')){
   paragraph.lang=lang;
   const walker=document.createTreeWalker(paragraph,NodeFilter.SHOW_TEXT);let node;
   while(node=walker.nextNode()){
    const plain=node.data.replace(/\u00ad/g,'');
    const value=lang.split('-')[0]==='en'?plain.replace(/[A-Za-z]+/g,word=>{
     const breaks=englishBreaks[word.toLowerCase()];if(!breaks)return word;
     return [...word].map((letter,index)=>(breaks.includes(index)?'\u00ad':'')+letter).join('');
    }):plain;
    if(value!==node.data)node.data=value;
   }
  }
  hyphenObserver.observe(intro,{subtree:true,childList:true,characterData:true});
 };
 const hyphenObserver=new MutationObserver(applyDiscretionaryHyphens);
 applyDiscretionaryHyphens();new MutationObserver(applyDiscretionaryHyphens).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
 const preserveSupportWidth=()=>{const a=root.querySelector('.ma-support a'),s=getComputedStyle(a),probe=document.createElement('span');Object.assign(probe.style,{position:'absolute',visibility:'hidden',whiteSpace:'pre',font:s.font,letterSpacing:s.letterSpacing,wordSpacing:s.wordSpacing});probe.textContent='Support Our Mission';root.append(probe);const width=probe.getBoundingClientRect().width+a.querySelector('svg').getBoundingClientRect().width+parseFloat(s.columnGap)+parseFloat(s.paddingLeft)+parseFloat(s.paddingRight)+parseFloat(s.borderLeftWidth)+parseFloat(s.borderRightWidth);probe.remove();a.style.width=width+'px';};
 document.fonts.ready.then(preserveSupportWidth);window.addEventListener('resize',preserveSupportWidth);
 for(const profile of profiles){profile.addEventListener('toggle',()=>{if(profile.open)for(const other of profiles)if(other!==profile)other.open=false;});profile.querySelector('.ma-read-less').addEventListener('click',()=>{profile.open=false;profile.querySelector('summary').focus();});}
 let initialized=false;const questions=root.querySelector('.ma-questions');questions.addEventListener('toggle',()=>{if(!questions.open||initialized)return;initialized=true;const script=document.createElement('script');script.src='contact.js';script.onerror=()=>{document.querySelector('#contact-status').textContent='Unable to load the message service. Please email info@ygvoice.org.';};document.head.append(script);});
})();
