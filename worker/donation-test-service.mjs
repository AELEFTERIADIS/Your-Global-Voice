import { paypalSandboxJSON, PayPalSandboxError } from './paypal-test-diagnostics.mjs';
import { resolveTestDesignation as resolveDesignation } from './donation-test-designations.mjs';
import { createPendingDonation, attachCheckoutReference } from './donation-ledger.mjs';
const stripe = 'https://api.stripe.com/v1/checkout/sessions';
const paypal = 'https://api-m.sandbox.paypal.com';
async function jsonResponse(response) { if (!response.ok) throw new Error('Test provider request failed.'); return response.json(); }
function paypalSensitive(env, token) {
 return [env.TEST_PAYPAL_CLIENT_ID,env.TEST_PAYPAL_CLIENT_SECRET,env.DONATION_TEST_ADMIN_TOKEN,env.TEST_STRIPE_SECRET_KEY,token,
  btoa(env.TEST_PAYPAL_CLIENT_ID+':'+env.TEST_PAYPAL_CLIENT_SECRET)];
}
async function paypalJSON(stage, env, url, options, send, token) {
 return paypalSandboxJSON(stage,url,options,send,paypalSensitive(env,token));
}
async function paypalToken(env, send) {
 const data=await paypalJSON('paypal_oauth',env,paypal + '/v1/oauth2/token', { method:'POST', headers:{ Authorization:'Basic '+btoa(env.TEST_PAYPAL_CLIENT_ID+':'+env.TEST_PAYPAL_CLIENT_SECRET), 'Content-Type':'application/x-www-form-urlencoded' }, body:'grant_type=client_credentials', signal:AbortSignal.timeout(10000) },send);
 if(typeof data?.access_token!=='string' || !data.access_token || /[\r\n]/.test(data.access_token))throw new PayPalSandboxError({stage:'paypal_oauth',status:200,reason:'invalid_response'});
 return data.access_token;
}
function configured(env, provider) {
 if (env.DONATION_TEST_MODE !== 'true' || !env.DONATION_DB) throw new Error('Test ledger is not configured.');
 if (!['stripe','paypal'].includes(provider)) throw new Error('Unknown test provider.');
 if (provider === 'stripe' ? !/^(sk|rk)_test_/.test(env.TEST_STRIPE_SECRET_KEY || '') : !env.TEST_PAYPAL_CLIENT_ID || !env.TEST_PAYPAL_CLIENT_SECRET) throw new Error('Test provider credentials are required.');
}
function validateApprovalURL(provider, value) {
 const url=new URL(value);
 if(url.username || url.password || (provider==='stripe'
  ? url.origin!=='https://checkout.stripe.com'
  : url.origin!=='https://www.sandbox.paypal.com' || !['/checkoutnow','/checkoutnow/'].includes(url.pathname)))throw new Error('Invalid test checkout destination.');
 return value;
}
function validateStripe(record, result) {
 const attribution=resolveDesignation(record.designation_id);
 if(!/^cs_test_/.test(record.checkout_reference || '') || result.id!==record.checkout_reference || result.livemode!==false || result.amount_total!==record.amount_cents || result.currency!=='usd' || result.metadata?.donation_id!==record.id || result.metadata?.designation_id!==record.designation_id || (result.metadata?.cause_id || null)!==attribution.causeId || (result.metadata?.project_id || null)!==attribution.projectId)throw new Error('Stripe attribution or amount mismatch.');
}
function validatePayPal(record, order) {
 const unit=order.purchase_units?.[0];
 if(order.id!==record.checkout_reference || order.purchase_units?.length!==1 || unit.custom_id!==record.id || unit.reference_id!==record.designation_id || unit.amount?.currency_code!=='USD' || unit.amount.value!==(record.amount_cents/100).toFixed(2))throw new Error('Sandbox order attribution mismatch.');
}
async function resumeCheckout(env, donation, send) {
 if(!['pending','completed'].includes(donation.status))throw new Error('Donation requires manual reconciliation.');
 let result, url;
 if(donation.provider==='stripe') {
  if(!/^cs_test_/.test(donation.checkout_reference))throw new Error('A test-mode Stripe Session is required.');
  result=await jsonResponse(await send(stripe+'/'+encodeURIComponent(donation.checkout_reference),{headers:{Authorization:'Bearer '+env.TEST_STRIPE_SECRET_KEY},signal:AbortSignal.timeout(15000)}));
  validateStripe(donation,result);
  if(result.status==='open')url=result.url;
 } else {
  const token=await paypalToken(env,send);
  result=await paypalJSON('paypal_order_read',env,paypal+'/v2/checkout/orders/'+encodeURIComponent(donation.checkout_reference),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)},send,token);
  validatePayPal(donation,result);
  if(['CREATED','PAYER_ACTION_REQUIRED'].includes(result.status))url=result.links?.find(link=>['payer-action','approve'].includes(link.rel))?.href;
 }
 return {donationId:donation.id,checkoutReference:donation.checkout_reference,...(url?{approvalURL:validateApprovalURL(donation.provider,url)}:{})};
}
async function completionEvidence(env, original) {
 const db=env.DONATION_DB;
 const record=await db.prepare('SELECT * FROM donations WHERE id = ?').bind(original.id).first();
 const count=await db.prepare('SELECT count(*) AS n FROM donations WHERE request_id = ?').bind(original.request_id).first();
 const events=await db.prepare('SELECT count(*) AS n FROM donation_events WHERE donation_id = ?').bind(original.id).first();
 const event=await db.prepare('SELECT * FROM donation_events WHERE donation_id = ?').bind(original.id).first();
 if(!record || record.status!=='completed' || record.checkout_reference!==original.checkout_reference || count?.n!==1 || events?.n!==1 || event?.provider!==record.provider || event.event_type!=='reconciled.completed' || event.provider_event_id!=='reconcile:'+record.checkout_reference+':completed')throw new Error('Persisted test payment evidence mismatch.');
 return {donationId:record.id,status:record.status,testMode:true,paymentVerified:true,provider:record.provider,checkoutReference:record.checkout_reference,amountCents:record.amount_cents,currency:record.currency,attribution:resolveDesignation(record.designation_id),donationCount:count.n,eventCount:events.n};
}
// Isolated test adapter: never called by the Production Worker or website.
export async function createTestCheckout(env, input, returnURL, send = fetch) {
 configured(env,input?.provider);
 const donation=await createPendingDonation(env.DONATION_DB,input,resolveDesignation);
 if(donation.checkout_reference) return resumeCheckout(env,donation,send);
 let reference, approvalURL;
 if(input.provider==='stripe') {
  const params=new URLSearchParams({mode:'payment','line_items[0][quantity]':'1','line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(donation.amount_cents),'line_items[0][price_data][product_data][name]':'Test donation: '+donation.designation_id,success_url:returnURL,cancel_url:returnURL});
  for(const [key,value] of Object.entries({donation_id:donation.id,designation_id:donation.designation_id,cause_id:donation.attribution.causeId,project_id:donation.attribution.projectId}))if(value) { params.set(`metadata[${key}]`,value);params.set(`payment_intent_data[metadata][${key}]`,value); }
  const result=await jsonResponse(await send(stripe,{method:'POST',headers:{Authorization:'Bearer '+env.TEST_STRIPE_SECRET_KEY,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'ledger-test:'+donation.id},body:params.toString(),signal:AbortSignal.timeout(15000)}));
  if(result.livemode!==false || !/^cs_test_/.test(result.id || ''))throw new Error('A test-mode Stripe Session is required.');
  reference=result.id; approvalURL=result.url;
 } else {
  const token=await paypalToken(env,send);
  const result=await paypalJSON('paypal_order_create',env,paypal+'/v2/checkout/orders',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','PayPal-Request-Id':donation.id},body:JSON.stringify({intent:'CAPTURE',purchase_units:[{reference_id:donation.designation_id,custom_id:donation.id,amount:{currency_code:'USD',value:(donation.amount_cents/100).toFixed(2)}}],payment_source:{paypal:{experience_context:{return_url:returnURL,cancel_url:returnURL,user_action:'PAY_NOW',shipping_preference:'NO_SHIPPING'}}}}),signal:AbortSignal.timeout(15000)},send,token);
  reference=result.id; approvalURL=result.links?.find(link=>['payer-action','approve'].includes(link.rel))?.href;
 }
 // If persistence fails, retry this request ID: provider idempotency recovers the same object.
 validateApprovalURL(input.provider,approvalURL);
 await attachCheckoutReference(env.DONATION_DB,donation.id,reference);
 return {donationId:donation.id,checkoutReference:reference,approvalURL};
}
export async function reconcileTestDonation(env, donationId, send = fetch) {
 if(typeof donationId!=='string' || !/^[a-f0-9-]{36}$/i.test(donationId))throw new Error('Invalid donation ID.');
 if(env.DONATION_TEST_MODE!=='true' || !env.DONATION_DB)throw new Error('Test ledger is not configured.');
 const record=await env.DONATION_DB.prepare('SELECT * FROM donations WHERE id = ?').bind(donationId).first();
 if(record?.checkout_reference?.startsWith('cs_synthetic_'))throw new Error('Synthetic records cannot use provider reconciliation.');
 if(!record?.checkout_reference)throw new Error('Donation checkout not found.');
 configured(env,record.provider);
 if(!['pending','completed'].includes(record.status))throw new Error('Donation requires manual reconciliation.');
 let completed=false;
 if(record.provider==='stripe') {
  if(!/^cs_test_/.test(record.checkout_reference))throw new Error('A test-mode Stripe Session is required.');
  const result=await jsonResponse(await send(stripe+'/'+encodeURIComponent(record.checkout_reference),{headers:{Authorization:'Bearer '+env.TEST_STRIPE_SECRET_KEY},signal:AbortSignal.timeout(15000)}));
  validateStripe(record,result);
  completed=result.payment_status==='paid' && result.status==='complete';
 } else {
  const token=await paypalToken(env,send);
  const result=await paypalJSON('paypal_order_read',env,paypal+'/v2/checkout/orders/'+encodeURIComponent(record.checkout_reference),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)},send,token);
  const unit=result.purchase_units?.[0],captures=unit?.payments?.captures;
  validatePayPal(record,result);
  completed=result.status==='COMPLETED';
  if(completed && (captures?.length!==1 || captures[0].status!=='COMPLETED' || captures[0].amount?.currency_code!=='USD' || captures[0].amount.value!==unit.amount.value))throw new Error('PayPal capture mismatch.');
 }
 if(!completed) { if(record.status==='completed')throw new Error('Provider state conflicts with completed ledger record.');return {donationId:record.id,status:'pending',testMode:true,paymentVerified:false}; }
 const now=new Date().toISOString(),eventId='reconcile:'+record.checkout_reference+':completed';
 // D1 batch is transactional. Event deduplication and state update succeed or roll back together.
 await env.DONATION_DB.batch([
  env.DONATION_DB.prepare("INSERT INTO donation_events (donation_id,provider,provider_event_id,event_type,occurred_at,received_at) VALUES (?, ?, ?, 'reconciled.completed', ?, ?) ON CONFLICT(provider,provider_event_id) DO NOTHING").bind(record.id,record.provider,eventId,now,now),
  env.DONATION_DB.prepare("UPDATE donations SET status = 'completed' WHERE id = ? AND status IN ('pending','completed')").bind(record.id)
 ]);
 return completionEvidence(env,record);
}

export async function captureTestPayPal(env, donationId, send = fetch) {
 configured(env,'paypal');
 if(typeof donationId!=='string' || !/^[a-f0-9-]{36}$/i.test(donationId))throw new Error('Invalid donation ID.');
 const record=await env.DONATION_DB.prepare('SELECT * FROM donations WHERE id = ?').bind(donationId).first();
 if(!record || record.provider!=='paypal' || !record.checkout_reference)throw new Error('PayPal test order not found.');
 if(!['pending','completed'].includes(record.status))throw new Error('Donation requires manual reconciliation.');
 const token=await paypalToken(env,send),url=paypal+'/v2/checkout/orders/'+encodeURIComponent(record.checkout_reference);
 const order=await paypalJSON('paypal_order_read',env,url,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(15000)},send,token);
 validatePayPal(record,order);
 if(record.status==='completed' && order.status!=='COMPLETED')throw new Error('Provider state conflicts with completed ledger record.');
 if(order.status!=='COMPLETED') {
  if(order.status!=='APPROVED')throw new Error('Sandbox buyer approval is required.');
  await paypalJSON('paypal_capture',env,url+'/capture',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','PayPal-Request-Id':'cap-'+record.id.replaceAll('-','')},body:'{}',signal:AbortSignal.timeout(15000)},send,token);
 }
 return reconcileTestDonation(env,donationId,send);
}


// Readiness only: authenticates against providers without creating orders, Sessions,
// payments, or D1 rows. Never returns credentials, tokens or raw provider responses.
export async function checkTestProviderCredentials(env, send = fetch) {
 if(env.DONATION_TEST_MODE!=='true')throw new Error('Sandbox mode is required.');
 const result=(state,extra={})=>({state,...extra,checkoutCreationVerified:false});
 const stripeCheck=async()=>{
  if(!env.TEST_STRIPE_SECRET_KEY)return result('not_configured');
  if(!/^(sk|rk)_test_\S+$/.test(env.TEST_STRIPE_SECRET_KEY))return result('test_key_required');
  let response;
  try {response=await send('https://api.stripe.com/v1/balance',{headers:{Authorization:'Bearer '+env.TEST_STRIPE_SECRET_KEY,'Stripe-Version':'2024-06-20'},signal:AbortSignal.timeout(10000)});}
  catch {return result('transport_error');}
  if(!response.ok)return result(response.status===401?'credentials_rejected':response.status===403?'permission_denied':response.status===429?'rate_limited':'provider_error',{httpStatus:response.status});
  try {
   const balance=await response.json();
   if(balance.object!=='balance'||balance.livemode!==false)return result('unexpected_mode_or_response');
   let accountId;
   try {
    const accountResponse=await send('https://api.stripe.com/v1/account',{headers:{Authorization:'Bearer '+env.TEST_STRIPE_SECRET_KEY,'Stripe-Version':'2024-06-20'},signal:AbortSignal.timeout(10000)});
    if(accountResponse.ok){const account=await accountResponse.json();if(/^acct_[a-zA-Z0-9]+$/.test(account.id||''))accountId=account.id;}
   } catch { /* Key authentication is still verified; identity remains unverified. */ }
   return result('authenticated',{testModeVerified:true,accountIdentityVerified:!!accountId,...(accountId?{accountId}:{})});
  } catch {return result('invalid_response');}
 };
 const paypalCheck=async()=>{
  if(!env.TEST_PAYPAL_CLIENT_ID||!env.TEST_PAYPAL_CLIENT_SECRET)return result('not_configured');
  try {await paypalToken(env,send);return result('authenticated',{sandboxEndpointVerified:true});}
  catch(error){
   const status=error instanceof PayPalSandboxError?error.diagnostic?.status:null;
   return result(status===401?'credentials_rejected':status===403?'permission_denied':status===429?'rate_limited':status?'provider_error':error instanceof PayPalSandboxError&&error.diagnostic?.reason==='invalid_response'?'invalid_response':'transport_error',status?{httpStatus:status}:{});
  }
 };
 const [stripeResult,paypalResult]=await Promise.all([stripeCheck(),paypalCheck()]);
 return {stripe:stripeResult,paypal:paypalResult};
}
