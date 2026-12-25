(()=>{
 const media=matchMedia('(max-width:47.999rem)');
 const changed=()=>location.reload();if(media.addEventListener)media.addEventListener('change',changed);else media.addListener(changed);
 if(!media.matches)return;
 const template=document.querySelector('#mobile-contact-content');if(!template&&!document.body.classList.contains('mobile-about-page'))return;
 if(template){document.querySelector('#main').replaceChildren(template.content.cloneNode(true));document.body.classList.add('mobile-home-page','mobile-contact-page');}
 const form=document.querySelector('[data-mobile-contact]'),message=form.querySelector('[name=message]'),counter=document.querySelector('#mc-count');
 const count=()=>{counter.textContent=message.value.length.toLocaleString('en-US')+' / 2,000';};
 message.addEventListener('input',count);form.addEventListener('reset',()=>setTimeout(count,0));
 form.addEventListener('formdata',event=>{const data=event.formData;const phone=data.get('phone')?.trim();data.set('message','Country: '+data.get('country')+(phone?'\nPhone Number: '+(phone.startsWith('+')?'':data.get('dialCode')+' ')+phone:'')+'\n\n'+message.value);});
})();
