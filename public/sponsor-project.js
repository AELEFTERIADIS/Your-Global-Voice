import {representationOptions} from './ambassador-options.js';
import {partnershipTypes} from './partnership-options.js';
import {expertiseOptions} from './expertise-options.js';
import {fundraiserTypes} from './fundraiser-options.js';
import {sponsorTypes,sponsorshipAreas,sponsorshipTypes} from './sponsorship-options.js';
const initiative=document.body.hasAttribute('data-initiative-page');
const ambassador=document.body.hasAttribute('data-ambassador-page');
const partnership=document.body.hasAttribute('data-partnership-page');
const fundraiser=document.body.hasAttribute('data-fundraiser-page'),expertise=document.body.hasAttribute('data-expertise-page');
const panel=document.querySelector('.volunteer-page-form'),form=panel?.querySelector('form');
if(panel&&form){
 document.body.classList.add('sponsor-project-page');
 const main=document.querySelector('#main');
 panel.id=initiative?'initiative-application':ambassador?'ambassador-application':partnership?'partnership-application':expertise?'expertise-application':fundraiser?'fundraiser-application':'sponsorship-application';
 panel.querySelector('.mgi-popup-title').textContent=initiative?'Suggest an Initiative':ambassador?'Become an Ambassador':partnership?'Partner With Us':expertise?'Share Your Expertise':fundraiser?'Start a Fundraiser':'Sponsor a Project';
 const headingIcon=panel.querySelector('.mgi-popup-heading>span:first-child');
 headingIcon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7h7l2 2h9v12H3ZM3 7V3h7l2 2h9v4"/></svg>';
 if(fundraiser)headingIcon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M15 8H10a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H9m3-11v14"/></svg>';
 if(expertise)headingIcon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3H3v6a3 3 0 1 1 0 6v6h6a3 3 0 1 1 6 0h6v-6a3 3 0 1 0 0-6V3h-6a3 3 0 1 0-6 0Z"/></svg>';
 if(partnership)headingIcon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 7 5-3 5 2 5-2 5 3-2 10-6 4-5-2-7-7m5-6 5 5 4-3m-9 6 8 7m-4-10 8 7"/></svg>';
 if(ambassador)headingIcon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3m-8-6 2 3-2 3-2-3Z"/></svg>';
 if(initiative)headingIcon.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18h6m-5 4h4M8 14a6 6 0 1 1 8 0c-1 1-1 2-1 4H9c0-2 0-3-1-4Z"/></svg>';
 const oldIntro=panel.querySelector('.mgi-popup-intro'),intro=oldIntro.cloneNode(false);oldIntro.replaceWith(intro);intro.textContent=initiative?'Great ideas can inspire meaningful change':ambassador?'Be a voice for positive change':partnership?'Together, we can create lasting change':expertise?'Your expertise can make a difference':fundraiser?'Together, we can inspire generosity':'Together, we can make a difference';intro.style.removeProperty('font-size');
 // The independent page keeps navigation as links, without a modal or overlay.
 const back=document.querySelector('.volunteer-return'),close=document.createElement('a');
 close.href=back.href;close.className='sponsorship-close';close.setAttribute('aria-label',initiative?'Close initiative inquiry and return to Get Involved':ambassador?'Close ambassador inquiry and return to Get Involved':partnership?'Close partnership inquiry and return to Get Involved':expertise?'Close expertise inquiry and return to Get Involved':fundraiser?'Close fundraiser inquiry and return to Get Involved':'Close sponsorship inquiry and return to Get Involved');close.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>';panel.prepend(close);
 const grid=form.querySelector('.mc-grid'),nameField=form.querySelector('#contact-name').closest('.mc-field');
 const field=(id,name,label,required=false)=>{const node=nameField.cloneNode(true),input=node.querySelector('input');node.querySelector('label').htmlFor=id;node.querySelector('label').textContent=label;input.id=id;input.name=name;input.value='';input.placeholder=label;input.required=required;input.maxLength=(name==='firstName'||name==='lastName')?59:120;input.autocomplete=name==='firstName'?'given-name':name==='lastName'?'family-name':name==='organization'?'organization':'organization-title';return node;};
 // Keep the approved Volunteer Full Name field and validation unchanged.
 let syncSponsor=()=>{};
 if(!expertise&&!ambassador&&!initiative){
 const asLabel=partnership?'Partnering As':fundraiser?'Fundraising As':'Sponsoring As';
 const sponsoring=field('sponsoring-as',partnership?'partneringAs':fundraiser?'fundraisingAs':'sponsoringAs',asLabel+' *',true),select=document.createElement('select');select.id='sponsoring-as';select.name=partnership?'partneringAs':fundraiser?'fundraisingAs':'sponsoringAs';select.required=true;select.setAttribute('aria-label',asLabel+' (required)');
 const placeholder=new Option(asLabel+' *','');select.append(placeholder,...sponsorTypes.map(x=>new Option(x,x)));sponsoring.querySelector('input').replaceWith(select);const sponsorControl=select.closest('.mc-control');sponsorControl.classList.add('sponsorship-select-control');const sponsorChevron=document.createElement('span');sponsorChevron.className='sponsorship-select-chevron';sponsorChevron.setAttribute('aria-hidden','true');sponsorControl.append(sponsorChevron);grid.prepend(sponsoring);
 const organization=field('sponsor-organization','organization','Organization / Group Name *',true),position=(fundraiser||partnership)?null:field('sponsor-position','position','Position or Title (optional)');nameField.after(...[organization,position].filter(Boolean));
 syncSponsor=()=>{const show=select.value&&select.value!=='Individual';for(const node of [organization,position].filter(Boolean)){node.hidden=!show;node.querySelector('input').disabled=!show;}organization.querySelector('input').required=Boolean(show&&select.value!=='Other');const organizationLabel=select.value==='Other'?'Organization / Group Name (optional)':'Organization / Group Name *';organization.querySelector('input').placeholder=organizationLabel;organization.querySelector('label').textContent=organizationLabel;};select.addEventListener('change',syncSponsor);syncSponsor();
 }
 form.querySelector('[name="applicationVariant"]').value=initiative?'Suggest an Initiative':ambassador?'Become an Ambassador':partnership?'Partner With Us':expertise?'Share Your Expertise':fundraiser?'Start a Fundraiser':'Sponsor a Project';
 const blocks=[...form.querySelectorAll('.mgi-volunteer-block')];
 if(initiative)blocks.splice(1,1)[0].remove();
 const configureBlock=(block,title,values,name)=>{block.querySelector('.mgi-block-title').textContent=title;const fieldset=block.querySelector('fieldset');fieldset.removeAttribute('aria-required');fieldset.replaceChildren();const legend=document.createElement('legend');legend.className='mgi-sr-only';legend.textContent=title;fieldset.append(legend);for(const [index,value] of values.entries()){const label=document.createElement('label'),input=document.createElement('input'),text=document.createElement('span');input.type='checkbox';input.name=name;input.value=value;text.textContent=value;label.append(input,text);if((name==='initiativeInterests'||name==='ambassadorInterests'||name==='partnershipAreas'||name==='sponsorshipAreas'||name==='fundraisingAreas'||name==='expertiseInterests')&&index<4)label.style.color=['#743d95','#ba1726','#8b4c20','#198329'][index];fieldset.append(label);}block.open=false;};
 configureBlock(blocks[0],'Areas of Interest *',sponsorshipAreas,initiative?'initiativeInterests':ambassador?'ambassadorInterests':partnership?'partnershipAreas':expertise?'expertiseInterests':fundraiser?'fundraisingAreas':'sponsorshipAreas');if(!initiative)configureBlock(blocks[1],ambassador?'Areas of Representation *':partnership?'Type of Partnership *':expertise?'Areas of Expertise *':fundraiser?'Type of Fundraiser *':'Type of Sponsorship *',ambassador?representationOptions:partnership?partnershipTypes:expertise?expertiseOptions:fundraiser?fundraiserTypes:sponsorshipTypes,ambassador?'areasOfRepresentation':partnership?'partnershipTypes':expertise?'areasOfExpertise':fundraiser?'fundraiserTypes':'sponsorshipTypes');
 if(expertise||ambassador)blocks[1].querySelector('summary>svg').replaceWith(headingIcon.firstElementChild.cloneNode(true));
 // Require at least one selection per group without requiring every checkbox.
 for(const block of blocks){
  const inputs=[...block.querySelectorAll('input[type="checkbox"]')];block.querySelector('fieldset').setAttribute('aria-required','true');
  const validate=()=>inputs[0].setCustomValidity(inputs.some(input=>input.checked)?'':'Please select at least one '+(block===blocks[0]?'area of interest.':ambassador?'area of representation.':partnership?'type of partnership.':expertise?'area of expertise.':fundraiser?'type of fundraiser.':'type of sponsorship.'));
  inputs.forEach(input=>input.addEventListener('change',validate));inputs[0].addEventListener('invalid',()=>{block.open=true;});form.addEventListener('reset',()=>setTimeout(validate,0));validate();
 }
 if(!expertise&&!partnership&&!ambassador&&!initiative){
 const preferred=field('sponsor-preferred-project',fundraiser?'fundraisingGoal':'preferredProject',fundraiser?'Fundraising Goal (optional)':'Preferred Project (optional)');preferred.querySelector('input').autocomplete='off';preferred.querySelector('input').maxLength=200;blocks[1].after(preferred);
 }
 if(initiative){
  const titleField=field('initiative-title','initiativeTitle','Initiative Title *',true),titleInput=titleField.querySelector('input');
  titleInput.autocomplete='off';titleInput.maxLength=200;titleField.querySelector('.mc-control svg').replaceWith(headingIcon.firstElementChild.cloneNode(true));blocks[0].after(titleField);
  const validateTitle=()=>titleInput.setCustomValidity(titleInput.value.trim()?'':'Please enter an initiative title.');titleInput.addEventListener('input',validateTitle);form.addEventListener('reset',()=>setTimeout(validateTitle,0));validateTitle();
 }
 const message=form.querySelector('#contact-message');message.placeholder='Your Message';message.required=true;form.querySelector('label[for="contact-message"]').textContent='Your Message *';message.setAttribute('aria-label','Your Message (required)');message.setAttribute('aria-required','true');
 const messageRequired=document.createElement('span');messageRequired.className='sponsorship-required-marker';messageRequired.textContent='*';messageRequired.setAttribute('aria-hidden','true');message.closest('.mc-control').append(messageRequired);
 const validateMessage=()=>{if(!message.value.trim())message.setCustomValidity('Please enter your message.');};message.addEventListener('input',validateMessage);form.addEventListener('submit',validateMessage,true);form.addEventListener('reset',()=>setTimeout(validateMessage,0));validateMessage();
 const otherCountry=form.querySelector('.country-manual');otherCountry.querySelector('label').textContent='Country / Location *';otherCountry.querySelector('input').placeholder='Country / Location *';
 form.querySelector('.mc-actions button').textContent='Submit';
 const closing=document.createElement('p');closing.className='sponsorship-closing';closing.textContent='Thank you for your interest in supporting our mission';form.after(closing);
 form.addEventListener('reset',()=>{setTimeout(syncSponsor,0);for(const block of blocks)block.open=false;});
 document.fonts.ready.then(()=>intro.style.removeProperty('font-size'));
 // Browser and translation services retain native text and document language.
 const language=()=>{panel.lang=document.documentElement.lang||'en';panel.dir=/^(ar|he|fa|ur)(-|$)/.test(panel.lang)?'rtl':'ltr';};language();new MutationObserver(language).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
}
