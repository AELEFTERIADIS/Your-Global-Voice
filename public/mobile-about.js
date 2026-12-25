(()=>{
 const phone=matchMedia('(max-width:47.999rem)');const changed=()=>location.reload();if(phone.addEventListener)phone.addEventListener('change',changed);else phone.addListener(changed);
 if(!phone.matches)return;
 const template=document.querySelector('#mobile-about-content');if(!template)return;
 document.querySelector('#main').replaceChildren(template.content.cloneNode(true));document.body.classList.add('mobile-about-page');
 const root=document.querySelector('.mobile-about'),profiles=[...root.querySelectorAll('.ma-profile')];
 for(const profile of profiles){profile.addEventListener('toggle',()=>{if(profile.open)for(const other of profiles)if(other!==profile)other.open=false;});profile.querySelector('.ma-read-less').addEventListener('click',()=>{profile.open=false;profile.querySelector('summary').focus();});}
 let initialized=false;const questions=root.querySelector('.ma-questions');questions.addEventListener('toggle',()=>{if(!questions.open||initialized)return;initialized=true;const script=document.createElement('script');script.src='contact.js';script.onerror=()=>{document.querySelector('#contact-status').textContent='Unable to load the message service. Please email info@ygvoice.org.';};document.head.append(script);});
})();
