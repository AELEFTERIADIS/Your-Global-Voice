const heading=document.querySelector('#heading'),message=document.querySelector('#message'),details=document.querySelector('#details');
let pendingChecks=0;
async function verify(){
 try{
  let saved;try{saved=JSON.parse(sessionStorage.getItem('ygv-donation-attempt'));}catch{}
  const params=new URLSearchParams(location.search),incoming=params.get('request_id'),provider=incoming?(params.get('provider')==='paypal'?'paypal':'stripe'):sessionStorage.getItem('ygv-donation-confirmation-provider')||'stripe';
  const requestId=incoming||sessionStorage.getItem('ygv-donation-confirmation-reference')||saved?.requestId;
  if(requestId)try{sessionStorage.setItem('ygv-donation-confirmation-reference',requestId);sessionStorage.setItem('ygv-donation-confirmation-provider',provider);}catch{}
  history.replaceState(null,'',location.pathname);
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(requestId||''))throw Error('Your payment reference is unavailable in this browser. Please contact support to confirm your donation. Do not pay again.');
  const response=await fetch('https://ygvoice-contact.andyelft.workers.dev/api/donations/confirmation',{method:'POST',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId,...(provider==='paypal'?{provider}:{})})});
  if(!response.ok)throw Error('We could not verify your donation right now. Please contact support before making another payment.');
  const result=await response.json();
  if(result.paymentVerified!==true){
   const waiting=['processing','pending','unconfirmed'].includes(result.status);
   heading.textContent=waiting?'Your Donation Is Processing':result.status==='requires_action'?'Bank Verification Required':'Donation Not Confirmed';
   message.textContent=waiting?'Your payment is still being verified. Some payment methods take additional time. Please do not make another payment.':result.status==='requires_action'?"Please follow Stripe’s bank-verification instructions. Your donation is not yet confirmed.":'A successful payment has not been confirmed. Please contact support before trying again.';
   if(waiting&&pendingChecks++<12)setTimeout(verify,5000);return;
  }
  heading.textContent='Thank You for Your Donation';message.textContent='Your donation has been verified. Thank you for supporting a more compassionate world.';
  for(const [label,value] of [['Purpose',result.purpose],['Project',result.project],['Support Purpose',result.supportPurpose],['Amount',new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(result.amountCents/100)],['Frequency',result.frequency==='monthly'?'Monthly':'One-time']]){
   if(!value)continue;const row=document.createElement('div'),term=document.createElement('dt'),description=document.createElement('dd');term.textContent=label;description.textContent=value;row.append(term,description);details.append(row);
  }details.hidden=false;
 }catch(error){heading.textContent='Donation Confirmation';message.textContent=error.message;}
}
verify();
