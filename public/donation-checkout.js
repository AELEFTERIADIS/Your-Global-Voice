import {donationIntent} from './donation-intent.js';
// Functional connection only. No styles or approved content are replaced.
const configuration=document.querySelector('meta[name="ygv-donation-api"]');
const expectedMode=configuration?.dataset.mode==='live'?'live':'sandbox';
const status={available:false,mode:null,methods:{}};let busy=false;
const root=()=>document.querySelector('.mobile-donate')||document.querySelector('.give-central')||document.querySelector('.donation-page .donation-selector');
function announce(text){const node=document.querySelector('.mobile-donate #payment-status,.give-central #give-review-status,.donation-page #payment-status');if(node){node.hidden=false;node.setAttribute('role','status');node.textContent=text;}}
function actionMethod(button){if(button?.matches('.donation-method-choice'))return button.classList.contains('donation-ach')?'ach':button.classList.contains('donation-paypal')?'paypal':'card';const element=root();return element?.querySelector('[name="md-method"]:checked,[name="giving-method"]:checked')?.value||'card';}
function selection(button){
 const element=root();if(!element)throw Error('Donation controls are unavailable.');
 let purposeId='general-support',projectId;
 if(element.classList.contains('mobile-donate')){purposeId=element.querySelector('#md-purpose').value;const project=element.querySelector('#md-project');if(!project.disabled)projectId=project.value;}
 else if(element.classList.contains('give-central')){purposeId=element.querySelector('[name="give-cause"]:checked').value;const project=element.querySelector('#give-project');if(!project.closest('.give-project-choice').hidden)projectId=project.value;}
 else {const group=document.querySelector('#donation-cause-field');if(group&&!group.hidden)purposeId=group.querySelector('select').value;}
 const amount=element.querySelector('[name="giving-amount"]:checked')?.value,frequency=element.querySelector('[name="giving-frequency"]:checked')?.value||'once';
 const method=actionMethod(button),area=new URL(location.href).searchParams.get('supportArea'),supportAreaId=element.classList.contains('mobile-donate')&&purposeId==='animal-welfare'&&(!projectId||projectId===purposeId)&&area?area:undefined;return {purposeId,projectId,...(supportAreaId?{supportAreaId}:{}),amountUSD:amount==='custom'?element.querySelector('#giving-custom').value:amount,frequency,method};
}
function supported(button){try{const s=selection(button);return status.available&&status.mode===expectedMode&&status.methods[s.method]?.includes(s.frequency);}catch{return false;}}
function refresh(){
 const element=root();
 // Expose an activated bank method in the retained legacy selector using its
 // existing button structure and styles; never add an unavailable method.
 if(configuration&&status.available&&element?.classList.contains('donation-selector')&&status.methods.ach?.length&&!document.querySelector('.donation-method-choice.donation-ach')){
  const choices=element.querySelector('.donation-payment-actions'),card=choices?.querySelector('.donation-method-choice:not(.donation-paypal)');
  if(card){const bank=card.cloneNode(true);bank.classList.add('donation-ach');bank.href='#payment-status';bank.removeAttribute('target');bank.removeAttribute('rel');bank.querySelector('.payment-choice-label').textContent='Bank Account (ACH)';bank.querySelector('.payment-choice-detail').textContent='Secure bank checkout';choices.append(bank);}
 }
 const frequency=element?.querySelector('[name="giving-frequency"]:checked')?.value||'once';if(configuration&&element){for(const radio of element.querySelectorAll('[name="md-method"],[name="giving-method"]'))radio.disabled=!status.available||!status.methods[radio.value]?.includes(frequency);const ach=element.querySelector('[name="md-method"][value="ach"]');if(ach){const enabled=status.available&&status.methods.ach?.includes(frequency);ach.disabled=!enabled;const note=ach.closest('label').querySelector('small');if(note)note.hidden=!!enabled;}}
 const button=document.querySelector('.md-donate');if(button&&configuration)button.disabled=busy||!supported(button);
}
async function request(path,data){const url=new URL(path,new URL(configuration.content.endsWith('/')?configuration.content:configuration.content+'/',location.href));const response=await fetch(url,{method:data?'POST':'GET',credentials:expectedMode==='live'?'omit':'same-origin',redirect:'error',headers:data?{'Content-Type':'application/json'}:{},...(data?{body:JSON.stringify(data)}:{})});let value;try{value=await response.json();}catch{throw Error('Checkout service returned an unreadable response. No payment is confirmed.');}if(!response.ok)throw Error(typeof value.message==='string'?value.message:'Checkout could not be started. Please keep your selections and try again.');return value;}
// Static production gateway remains gated server-side; private reviews default to sandbox.
if(configuration){
 const base=new URL(configuration.content,location.href);configuration.content=base.href.replace(/\/$/,'');
 if(expectedMode==='live'?base.href!=='https://ygvoice-contact.andyelft.workers.dev/api/donations':base.origin!==location.origin){configuration.remove();throw Error('Untrusted donation gateway.');}
 request('status').then(value=>{if(value.mode!==expectedMode||(expectedMode==='sandbox'&&value.liveCheckoutEnabled!==false)||(expectedMode==='live'&&value.available===true&&value.liveCheckoutEnabled!==true))throw Error('Checkout mode is not verified.');Object.assign(status,{available:value.available===true,mode:value.mode,methods:value.methods||{}});if(expectedMode==='live'&&status.available){const element=root(),notice=element?.querySelector('#payment-status'),designation=element?.querySelector('.give-designation-note');if(notice)notice.textContent=element.classList.contains('mobile-donate')?'':'Your donation purpose, amount and frequency are sent to secure checkout.';if(designation)designation.textContent='Your selected cause or project is recorded with your donation.';}refresh();}).catch(()=>{status.available=false;refresh();});
 new MutationObserver(refresh).observe(document.querySelector('#main'),{childList:true,subtree:true});document.addEventListener('change',refresh);
}
document.addEventListener('click',async event=>{
 const button=event.target.closest('.md-donate,.give-central .give-hope-action,.donation-page .donation-method-choice');if(!button)return;
 if(!configuration){if(button.matches('a.donation-method-choice')){event.preventDefault();event.stopImmediatePropagation();announce('Online checkout is temporarily unavailable. Please use Other Ways to Donate.');}return;}
 event.preventDefault();event.stopImmediatePropagation();if(busy)return;
 if(!supported(button)){announce('This payment method and frequency are not currently available. No payment was started.');return;}
 let paypalWindow;
 try{
  if(expectedMode==='live'&&!['card','ach','paypal'].includes(actionMethod(button)))throw Error('This payment method is not available.');
  if(expectedMode==='sandbox'&&actionMethod(button)==='paypal'){paypalWindow=window.open('about:blank','ygv-paypal-sandbox');if(paypalWindow)paypalWindow.opener=null;else throw Error('Allow the PayPal sandbox window, then retry with the same selections.');}
  busy=true;refresh();const selected=selection(button);if(selected.method==='paypal'&&!status.methods.paypal?.includes(selected.frequency))throw Error('This PayPal frequency is not available.');
  const fingerprint=JSON.stringify(selected);let saved;try{saved=JSON.parse(sessionStorage.getItem('ygv-donation-attempt'));}catch{}
  if(!saved||saved.fingerprint!==fingerprint){saved={fingerprint,requestId:crypto.randomUUID()};sessionStorage.setItem('ygv-donation-attempt',JSON.stringify(saved));}
  const input=donationIntent({...selected,paymentMethod:selected.method==='paypal'?'card':selected.method,requestId:saved.requestId});if(selected.method==='paypal')input.provider='paypal';
  announce(expectedMode==='live'?(input.provider==='paypal'?'Opening secure PayPal checkout.':'Opening secure Stripe checkout.'):'Opening secure SANDBOX checkout. No real payment will be processed.');const response=await request('checkout',input);
  if(expectedMode==='live'?(response.testMode!==false||response.mode!=='live'||!(input.provider==='paypal'?(input.frequency==='monthly'?/^I-[A-Z0-9]{5,48}$/:/^[A-Z0-9]{10,32}$/):/^cs_live_[A-Za-z0-9]+$/).test(response.checkoutReference||'')):response.testMode!==true)throw Error('Checkout mode differs.');const target=new URL(response.approvalURL);
  const provider=input.provider==='paypal'?'paypal':'stripe',allowed=provider==='paypal'?(expectedMode==='live'?'https://www.paypal.com':'https://www.sandbox.paypal.com'):'https://checkout.stripe.com';if(target.origin!==allowed||target.username||target.password)throw Error('Unexpected Checkout destination.');
  if(provider==='paypal'&&expectedMode==='sandbox'){
   paypalWindow.location=target.href;announce('Complete PayPal Sandbox approval in the opened window. Waiting for verified capture.');
   for(let i=0;i<120;i++){await new Promise(resolve=>setTimeout(resolve,4000));const result=await request('paypal-status',{donationId:response.donationId});if(result.paymentVerified===true){announce('Sandbox payment verified. Thank you. No real payment was processed.');sessionStorage.removeItem('ygv-donation-attempt');return;}}
   announce('PayPal sandbox payment is not yet verified. Keep this page open or check the saved test report before retrying.');
  }else location.assign(target.href);
 }catch(error){try{if(paypalWindow&&!paypalWindow.closed&&paypalWindow.location.href==='about:blank')paypalWindow.close();}catch{}announce(error.message);}finally{busy=false;refresh();}
},true);

// Support the return URL of checkouts created before the confirmation page existed.
if(expectedMode==='live'&&new URLSearchParams(location.search).get('checkout')==='returned'){let attempt;try{attempt=JSON.parse(sessionStorage.getItem('ygv-donation-attempt'));}catch{}location.replace('donation-thank-you.html'+(attempt?.requestId?'?request_id='+encodeURIComponent(attempt.requestId):''));}
