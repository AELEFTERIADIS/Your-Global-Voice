import {paypalSandboxNative} from './donation-test-service.mjs';import {createPendingDonation} from './donation-ledger.mjs';import {resolveTestDesignation} from './donation-test-designations.mjs';
import {inspectMonthlyPayPalPlan,paypalUsdCents,ensureMonthlyPayPalPlan,verifyMonthlyPayPalPlan,verifyPayPalSubscription,monthlyApprovalURL,readPayPalSubscriptionPayments,verifiedMonthlyTransaction} from './paypal-subscriptions-native.mjs';
const tables=['donation_paypal_subscriptions','donation_paypal_subscription_payments'];
const query=(env,sql,...values)=>env.DONATION_DB.prepare(sql).bind(...values),required=env=>{if(env.DONATION_TEST_MODE!=='true'||!env.DONATION_DB)throw Error('Existing sandbox required.');};
const cache=env=>({get:async key=>{const r=await query(env,'SELECT value FROM donation_provider_settings WHERE name=?','paypal_monthly_'+key).first();return r?JSON.parse(r.value):null;},put:async(key,value)=>query(env,'INSERT INTO donation_provider_settings(name,value,updated_at) VALUES(?,?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at','paypal_monthly_'+key,JSON.stringify(value),new Date().toISOString()).run()});
export async function paypalSubscriptionReadiness(env,send=fetch){
 required(env);const list=(await query(env,"SELECT name FROM sqlite_master WHERE type='table'").all()).results,missing=tables.filter(t=>!list.some(r=>r.name===t)),missingColumns=[];
 const requiredColumns={donation_paypal_subscriptions:['id','donation_id','plan_id','status','approval_url','created_at'],donation_paypal_subscription_payments:['transaction_id','subscription_id','donation_id','status','amount_cents','currency','occurred_at']};
 for(const table of tables.filter(t=>!missing.includes(t))){const columns=(await query(env,'PRAGMA table_info('+table+')').all()).results;for(const column of requiredColumns[table])if(!columns.some(c=>c.name===column))missingColumns.push(table+'.'+column);}
 if(missing.length||missingColumns.length)return {testMode:true,sandboxFeaturesVersion:'recurring-payments-v3',schemaReady:false,missingTables:missing,missingColumns};
 let nativeSubscriptionAccess=false,diagnostic;try{await paypalSandboxNative(env,'/v1/billing/plans?page_size=1',{},send);nativeSubscriptionAccess=true;}catch(error){diagnostic=error.diagnostic||{reason:'native_subscription_access_unverified'};}return {testMode:true,sandboxFeaturesVersion:'recurring-payments-v3',schemaReady:true,nativeSubscriptionAccess,diagnostic,monthlyAchProviderSupport:true};
}
async function stored(env,donationId,send){
 const row=await query(env,"SELECT * FROM donations WHERE id=? AND provider='paypal'",donationId).first(),saved=await query(env,'SELECT * FROM donation_paypal_subscriptions WHERE donation_id=?',donationId).first();if(!row||!saved)throw Error('Known sandbox subscription required.');
 const api=(path,options)=>paypalSandboxNative(env,path,options,send),plan=await api('/v1/billing/plans/'+saved.plan_id),sub=await api('/v1/billing/subscriptions/'+saved.id);
 verifyMonthlyPayPalPlan(plan,row.amount_cents,await cache(env).get('product'));verifyPayPalSubscription(sub,{requestId:row.id},plan);if(sub.id!==saved.id)throw Error('Subscription identity differs.');return {row,saved,sub,plan,api};
}
export async function createPayPalSubscriptionTest(env,input,send=fetch){
 let phase='request_validation';try{required(env);if(input.provider!=='paypal'||input.frequency!=='monthly'||Object.keys(input).some(k=>!['provider','frequency','designationId','amountCents','requestId'].includes(k)))throw Error('Invalid monthly PayPal request.');
 phase='existing_ledger_request';const row=await createPendingDonation(env.DONATION_DB,{provider:'paypal',designationId:input.designationId,amountCents:input.amountCents,requestId:input.requestId},resolveTestDesignation);let saved=await query(env,'SELECT * FROM donation_paypal_subscriptions WHERE donation_id=?',row.id).first();
 if(row.checkout_reference&&!/^I-[A-Z0-9]+$/.test(row.checkout_reference))throw Error('Cannot reinterpret a completed or one-time checkout.');
 if(!saved){
  if(Date.now()-Date.parse(row.created_at)>5*60*60*1000)throw Error('Old incomplete request needs review, not automatic recreation.');
  phase='native_product_and_plan';const api=(path,options)=>paypalSandboxNative(env,path,options,send),plan=await ensureMonthlyPayPalPlan(input.amountCents,api,cache(env));
  phase='subscription_create';const created=await api('/v1/billing/subscriptions',{method:'POST',headers:{'PayPal-Request-Id':'ygv-test-monthly:'+input.requestId,Prefer:'return=representation'},body:JSON.stringify({plan_id:plan.id,custom_id:row.id,application_context:{brand_name:'Your Global Voice',shipping_preference:'NO_SHIPPING',user_action:'SUBSCRIBE_NOW',return_url:'https://ygvoice-donations-test.andyelft.workers.dev/return',cancel_url:'https://ygvoice-donations-test.andyelft.workers.dev/return'}})});if(!/^I-[A-Z0-9]{5,48}$/.test(created.id||''))throw Error('Native subscription ID differs.');phase='canonical_subscription_read';const sub=await api('/v1/billing/subscriptions/'+created.id);if(sub.id!==created.id)throw Error('Native subscription ID differs.');verifyPayPalSubscription(sub,{requestId:row.id},plan);const approval=monthlyApprovalURL(sub,true);
  phase='subscription_reference_save';await env.DONATION_DB.batch([query(env,'INSERT INTO donation_paypal_subscriptions(id,donation_id,plan_id,status,approval_url,created_at) VALUES(?,?,?,?,?,?) ON CONFLICT(donation_id) DO NOTHING',sub.id,row.id,plan.id,sub.status,approval,new Date().toISOString()),query(env,"UPDATE donations SET checkout_reference=? WHERE id=? AND status='pending' AND (checkout_reference IS NULL OR checkout_reference=?)",sub.id,row.id,sub.id)]);saved=await query(env,'SELECT * FROM donation_paypal_subscriptions WHERE donation_id=?',row.id).first();if(saved.id!==sub.id)throw Error('Subscription allocation differs.');
 }
 return {testMode:true,provider:'paypal',frequency:'monthly',donationId:row.id,checkoutReference:saved.id,approvalURL:saved.approval_url};
 }catch(error){error.paypalSandboxPhase=phase;throw error;}
}
async function stableId(value){const b=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));b[6]=(b[6]&15)|80;b[8]=(b[8]&63)|128;const h=[...b.slice(0,16)].map(n=>n.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);}
export async function paypalSubscriptionSignedEvent(event,env,send=fetch){
 required(env);let subId=event.event_type.startsWith('BILLING.SUBSCRIPTION.')?event.resource?.id:event.resource?.billing_agreement_id;const transactionId=event.resource?.sale_id||event.resource?.id;if(!subId&&event.event_type.startsWith('PAYMENT.SALE.'))subId=(await query(env,'SELECT subscription_id FROM donation_paypal_subscription_payments WHERE transaction_id=?',transactionId).first())?.subscription_id;if(!/^I-[A-Z0-9]{5,48}$/.test(subId||''))return {ignored:true};
 const saved=await query(env,'SELECT * FROM donation_paypal_subscriptions WHERE id=?',subId).first();if(!saved)return {ignored:true};if(await query(env,"SELECT id FROM donation_events WHERE provider='paypal' AND provider_event_id=?",event.id).first())return {duplicate:true};
 const {row,sub,api}=await stored(env,saved.donation_id,send),now=new Date().toISOString();let giftId=row.id;const statements=[query(env,'UPDATE donation_paypal_subscriptions SET status=? WHERE id=?',sub.status,sub.id)];
 if(event.event_type.startsWith('PAYMENT.SALE.')){
  const transactions=await readPayPalSubscriptionPayments(sub,api,{atTime:event.create_time}),transaction=transactions.find(t=>t.id===transactionId);if(!transaction)throw Error('Signed sale is not in the canonical subscription history.');
  const money=transaction.amount_with_breakdown?.gross_amount;if(money?.currency_code!=='USD'||paypalUsdCents(money.value)!==row.amount_cents)throw Error('Recurring amount differs.');
  let payment=await query(env,'SELECT * FROM donation_paypal_subscription_payments WHERE transaction_id=?',transaction.id).first();
  if(!payment&&transaction.status==='COMPLETED'){
   const first=await query(env,'SELECT transaction_id FROM donation_paypal_subscription_payments WHERE subscription_id=? LIMIT 1',sub.id).first();giftId=first?await stableId('paypal-monthly-gift:'+transaction.id):row.id;
   if(first)statements.push(query(env,"INSERT INTO donations(id,request_id,designation_id,provider,amount_cents,currency,status,checkout_reference,created_at) VALUES(?,?,?,'paypal',?,'USD','pending',?,?) ON CONFLICT(request_id) DO NOTHING",giftId,await stableId('paypal-monthly-request:'+transaction.id),row.designation_id,row.amount_cents,transaction.id,transaction.time));
   statements.push(query(env,'INSERT INTO donation_paypal_subscription_payments(transaction_id,subscription_id,donation_id,status,amount_cents,currency,occurred_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(transaction_id) DO NOTHING',transaction.id,sub.id,giftId,transaction.status,row.amount_cents,'USD',transaction.time));
  }else if(payment)giftId=payment.donation_id;
  else if(transaction.status!=='COMPLETED')giftId=row.id;
  if(transaction.status==='COMPLETED')statements.push(query(env,"UPDATE donations SET status='completed' WHERE id=? AND status='pending'",giftId));
  else if(payment&&['REFUNDED','PARTIALLY_REFUNDED','FAILED','DECLINED'].includes(transaction.status)){const status={REFUNDED:'refunded',PARTIALLY_REFUNDED:'partially_refunded',FAILED:'failed',DECLINED:'failed'}[transaction.status];statements.push(query(env,'UPDATE donation_paypal_subscription_payments SET status=? WHERE transaction_id=?',transaction.status,transaction.id),query(env,'UPDATE donations SET status=? WHERE id=?',status,giftId));}
 }
 statements.push(query(env,"INSERT INTO donation_events(donation_id,provider,provider_event_id,event_type,occurred_at,received_at) VALUES(?,'paypal',?,?,?,?) ON CONFLICT(provider,provider_event_id) DO NOTHING",giftId,event.id,event.event_type,event.create_time||now,now));await env.DONATION_DB.batch(statements);return {received:true};
}
export async function paypalSubscriptionTestReport(env,donationId,send=fetch){
 required(env);const {row,sub,plan,api}=await stored(env,donationId,send),transactions=await readPayPalSubscriptionPayments(sub,api),payments=(await query(env,'SELECT p.*,d.status donation_status FROM donation_paypal_subscription_payments p JOIN donations d ON d.id=p.donation_id WHERE subscription_id=?',sub.id).all()).results,events=(await query(env,"SELECT e.provider_event_id,e.event_type,e.donation_id FROM donation_events e WHERE e.provider='paypal' AND (e.donation_id=? OR e.donation_id IN (SELECT donation_id FROM donation_paypal_subscription_payments WHERE subscription_id=?))",row.id,sub.id).all()).results;
 const paid=payments.filter(p=>p.donation_status==='completed'&&transactions.some(t=>t.id===p.transaction_id&&verifiedMonthlyTransaction(t,row.amount_cents))&&events.some(e=>e.donation_id===p.donation_id&&e.event_type==='PAYMENT.SALE.COMPLETED'&&e.provider_event_id.startsWith('WH-'))),next=sub.billing_info?.next_billing_time;
 return {testMode:true,provider:'paypal',frequency:'monthly',donationId:row.id,subscriptionId:sub.id,subscriptionStatus:sub.status,amountCents:row.amount_cents,currency:'USD',attribution:resolveTestDesignation(row.designation_id),planMonthlyVerified:plan.billing_cycles[0].frequency.interval_unit==='MONTH',initialPaymentVerified:paid.length>=1,renewalScheduled:Number.isFinite(Date.parse(next))&&Date.parse(next)>Date.now(),nextBillingTime:next||null,actualRenewalObserved:paid.length>=2,verifiedPayments:paid.length,uniquePayments:new Set(paid.map(p=>p.transaction_id)).size,signedSaleEvents:events.filter(e=>e.event_type==='PAYMENT.SALE.COMPLETED').length,monthlyVerified:sub.status==='ACTIVE'&&paid.length>=1&&Number.isFinite(Date.parse(next))&&Date.parse(next)>Date.now()};
}

// Read-only: inspect the cached native plan; never create or edit provider resources.
export async function inspectCachedPayPalMonthlyPlan(env,amountCents,send=fetch){
 required(env);if(!Number.isSafeInteger(amountCents)||amountCents<100||amountCents>1000000)throw Error('Invalid monthly USD amount.');
 const productId=await cache(env).get('product'),planId=await cache(env).get('plan-usd-month-'+amountCents);
 if(!productId||!/^P-[A-Z0-9]{10,48}$/.test(planId||''))return {testMode:true,readOnly:true,valid:false,reason:'Existing cached plan is unavailable; no replacement created.'};
 const plan=await paypalSandboxNative(env,'/v1/billing/plans/'+planId,{},send);if(plan.id!==planId)throw Error('Native plan ID differs.');
 return {testMode:true,readOnly:true,...inspectMonthlyPayPalPlan(plan,amountCents,productId)};
}
