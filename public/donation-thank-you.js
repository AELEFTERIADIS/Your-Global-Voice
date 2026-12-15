const heading=document.querySelector('#heading'),message=document.querySelector('#message'),details=document.querySelector('#details');
async function verify(){
 try{
  let saved;try{saved=JSON.parse(sessionStorage.getItem('ygv-donation-attempt'));}catch{}
  const requestId=new URLSearchParams(location.search).get('request_id')||sessionStorage.getItem('ygv-donation-confirmation-reference')||saved?.requestId;
  if(requestId)try{sessionStorage.setItem('ygv-donation-confirmation-reference',requestId);}catch{}
  history.replaceState(null,'',location.pathname);
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(requestId||''))throw Error('Your payment reference is unavailable in this browser. Please contact support to confirm your donation. Do not pay again.');
  const response=await fetch('https://ygvoice-contact.andyelft.workers.dev/api/donations/confirmation',{method:'POST',credentials:'omit',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId})});
  if(!response.ok)throw Error('We could not verify your donation right now. Please contact support before making another payment.');
  const result=await response.json();
  if(result.paymentVerified!==true)throw Error('Your payment has not yet been confirmed. Please check your Stripe receipt or contact support. Do not pay again.');
  heading.textContent='Thank You for Your Donation';message.textContent='Your donation has been verified. Thank you for supporting a more compassionate world.';
  for(const [label,value] of [['Purpose',result.purpose],['Project',result.project],['Amount',new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(result.amountCents/100)],['Frequency',result.frequency==='monthly'?'Monthly':'One-time']]){
   if(!value)continue;const row=document.createElement('div'),term=document.createElement('dt'),description=document.createElement('dd');term.textContent=label;description.textContent=value;row.append(term,description);details.append(row);
  }details.hidden=false;
 }catch(error){heading.textContent='Donation Confirmation';message.textContent=error.message;}
}
verify();
