// Shared sandbox Stripe adapter for the existing donation ledger, not a device-specific service.
import {createPendingDonation,attachCheckoutReference} from './donation-ledger.mjs';
import {resolveTestDesignation,testDonationDesignations} from './donation-test-designations.mjs';
import {inspectDonationConstraints,inspectCentralizedStripeConstraints} from './donation-schema-contract.mjs';
// REST object schema is independent of the webhook destination's snapshot version.
import {STRIPE_API_VERSION,STRIPE_TEST_EVENTS,STRIPE_WEBHOOK_API_VERSIONS,verifyStripeSignature} from './stripe-verification.mjs';
export {STRIPE_API_VERSION,STRIPE_TEST_EVENTS,STRIPE_WEBHOOK_API_VERSIONS,verifyStripeSignature} from './stripe-verification.mjs';
class UnrelatedStripeObject extends Error {}
export class StripeWebhookRejection extends Error {}
const ref=x=>typeof x==='string'?x:x?.id;
const stmt=(env,sql,...values)=>env.DONATION_DB.prepare(sql).bind(...values);
function requireTest(env){if(env.DONATION_TEST_MODE!=='true'||!env.DONATION_DB||!/^sk_test_\S+$/.test(env.TEST_STRIPE_SECRET_KEY||''))throw Error('Sandbox secret and test ledger required.');}
async function api(env,path,send,options={}){
 const result=await send('https://api.stripe.com/v1/'+path,{...options,headers:{Authorization:'Bearer '+env.TEST_STRIPE_SECRET_KEY,'Stripe-Version':STRIPE_API_VERSION,...options.headers},signal:AbortSignal.timeout(15000)});
 if(!result.ok)throw Error('Stripe sandbox request failed.');const object=await result.json();
 if(object.object==='list'){if(!Array.isArray(object.data)||object.data.some(x=>x.livemode!==false)||object.has_more)throw Error('Unverified or incomplete Stripe list.');}
 else if(path!=='account'&&object.livemode!==false)throw Error('Live Stripe object rejected.');return object;
}
export async function verifyStripeTestAccount(env,send=fetch){
 requireTest(env);if(!/^acct_[a-zA-Z0-9]+$/.test(env.STRIPE_EXPECTED_ACCOUNT_ID||''))throw Error('Expected sandbox account must be confirmed.');
 const account=await api(env,'account',send);if(account.id!==env.STRIPE_EXPECTED_ACCOUNT_ID)throw Error('Stripe sandbox account mismatch.');
 return {accountId:account.id,matched:true};
}
function normalize(input){
 if(!input||Object.keys(input).some(k=>!['provider','designationId','projectId','amountCents','requestId','frequency','paymentMethod'].includes(k))||input.provider!=='stripe')throw Error('Invalid shared donation request.');
 const frequency=input.frequency??'once',paymentMethod=input.paymentMethod??'card';
 if(!['once','monthly'].includes(frequency)||!['card','ach'].includes(paymentMethod))throw Error('Unsupported Stripe frequency or payment method.');
 let designation=resolveTestDesignation(input.designationId);
 if(input.projectId){const project=resolveTestDesignation(input.projectId);if(project.projectId!==input.projectId||project.causeId!==designation.designationId)throw Error('Project/cause conflict.');designation=project;}
 return {frequency,paymentMethod,donation:{provider:'stripe',designationId:designation.designationId,amountCents:input.amountCents,requestId:input.requestId}};
}
function metadata(row,options){const a=resolveTestDesignation(row.designation_id);return {donation_id:row.id,designation_id:a.designationId,cause_id:a.causeId||'',project_id:a.projectId||'',frequency:options.frequency};}
function validateMetadata(row,options,actual){for(const [key,value] of Object.entries(metadata(row,options))){if(key==='frequency'&&actual?.frequency==null&&options.frequency==='once')continue;if((actual?.[key]||'')!==value)throw Error('Stripe donation attribution mismatch.');}}
async function optionsFor(env,row){const options=await stmt(env,'SELECT * FROM donation_checkout_options WHERE donation_id=?',row.id).first();if(!options)throw Error('Donation has no centralized checkout options.');return options;}
async function fromMetadata(env,object){
 if(!object.metadata?.donation_id)throw new UnrelatedStripeObject();
 const row=await stmt(env,'SELECT * FROM donations WHERE id=?',object.metadata.donation_id).first();if(!row||row.provider!=='stripe')throw Error('Unregistered Stripe donation.');
 const options=await optionsFor(env,row);validateMetadata(row,options,object.metadata);return {row,options};
}
function validateSession(row,options,session){
 if(!/^cs_test_/.test(session.id||'')||session.amount_total!==row.amount_cents||session.currency!=='usd'||session.mode!==(options.frequency==='monthly'?'subscription':'payment')||(row.checkout_reference&&row.checkout_reference!==session.id))throw Error('Session amount, currency or identity mismatch.');
 validateMetadata(row,options,session.metadata);
}
export async function createCentralStripeCheckout(env,input,send=fetch){
 requireTest(env);if(env.STRIPE_CENTRALIZED_TEST_ENABLED!=='true')throw Error('Centralized Stripe payment tests are disabled.');
 const normalized=normalize(input);
 // Reuse original amount/UUID validation before creating any provider objects.
 if(!(await inspectDonationConstraints(env.DONATION_DB)).verified||!(await inspectCentralizedStripeConstraints(env.DONATION_DB)).verified)throw Error('Existing ledger constraints differ; migration review required.');
 await verifyStripeTestAccount(env,send);
 if(!/^whsec_\S+$/.test(env.TEST_STRIPE_WEBHOOK_SECRET||''))throw Error('Configure the signed sandbox webhook first.');
 const bucket=Math.floor(Date.now()/60000),rate=await stmt(env,'INSERT INTO donation_checkout_rate_limits(bucket,count) VALUES (?,1) ON CONFLICT(bucket) DO UPDATE SET count=count+1 RETURNING count',bucket).first();if(rate.count>20)throw Error('Test checkout rate limit reached.');
 await stmt(env,'DELETE FROM donation_checkout_rate_limits WHERE bucket<?',bucket-60).run();
 const row=await createPendingDonation(env.DONATION_DB,normalized.donation,resolveTestDesignation);
 const existing=await stmt(env,'SELECT * FROM donation_checkout_options WHERE donation_id=?',row.id).first();
 if(!existing&&row.checkout_reference&&(normalized.frequency!=='once'||normalized.paymentMethod!=='card'))throw Error('Cannot reinterpret a legacy checkout.');
 await stmt(env,'INSERT INTO donation_checkout_options(donation_id,frequency,payment_method) VALUES (?,?,?) ON CONFLICT(donation_id) DO NOTHING',row.id,normalized.frequency,normalized.paymentMethod).run();
 const options=await optionsFor(env,row);if(options.frequency!==normalized.frequency||options.payment_method!==normalized.paymentMethod)throw Error('Request ID conflicts with existing frequency or method.');
 let session;
 if(row.checkout_reference){session=await api(env,'checkout/sessions/'+encodeURIComponent(row.checkout_reference),send);}
 else {
  if(Date.now()-Date.parse(row.created_at)>23*60*60*1000)throw Error('Old incomplete request needs operator reconciliation, not automatic recreation.');
  const name=testDonationDesignations.find(x=>x.id===row.designation_id).name;
  const params=new URLSearchParams({mode:options.frequency==='monthly'?'subscription':'payment','line_items[0][quantity]':'1','line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(row.amount_cents),'line_items[0][price_data][product_data][name]':'Sandbox donation: '+name,'payment_method_types[0]':options.payment_method==='ach'?'us_bank_account':'card',success_url:'https://ygvoice-donations-test.andyelft.workers.dev/return',cancel_url:'https://ygvoice-donations-test.andyelft.workers.dev/return'});
  if(options.frequency==='monthly')params.set('line_items[0][price_data][recurring][interval]','month');
  const target=options.frequency==='monthly'?'subscription_data':'payment_intent_data';
  for(const [key,value] of Object.entries(metadata(row,options)))if(value){params.set(`metadata[${key}]`,value);params.set(`${target}[metadata][${key}]`,value);}
  session=await api(env,'checkout/sessions',send,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'ledger-test:'+row.id},body:params.toString()});
 }
 validateSession(row,options,session);let url;try{url=new URL(session.url);}catch{throw Error('The original Session is no longer open.');}
 if(url.origin!=='https://checkout.stripe.com'||url.username||url.password)throw Error('Invalid Stripe Checkout URL.');
 if(!row.checkout_reference)await attachCheckoutReference(env.DONATION_DB,row.id,session.id);
 return {donationId:row.id,checkoutReference:session.id,approvalURL:url.href,testMode:true};
}
async function subscription(env,subId,created,send){
 const sub=await api(env,'subscriptions/'+encodeURIComponent(subId),send),{row,options}=await fromMetadata(env,sub),items=sub.items?.data;
 if(options.frequency!=='monthly'||items?.length!==1||items[0].quantity!==1||items[0].price?.unit_amount!==row.amount_cents||items[0].price?.currency!=='usd'||items[0].price?.recurring?.interval!=='month'||items[0].price?.recurring?.interval_count!==1)throw Error('Subscription identity or price mismatch.');
 const known=await stmt(env,'SELECT * FROM donation_stripe_subscriptions WHERE donation_id=? OR id=?',row.id,sub.id).first();if(known&&(known.id!==sub.id||known.donation_id!==row.id))throw Error('Donation has another subscription.');
 return {row,options,sub,statements:[stmt(env,'INSERT INTO donation_stripe_subscriptions(id,donation_id,status,observed_event_created) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,observed_event_created=excluded.observed_event_created WHERE excluded.observed_event_created>=observed_event_created',sub.id,row.id,sub.status,created)]};
}
async function stableUUID(value){const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));hash[6]=(hash[6]&15)|80;hash[8]=(hash[8]&63)|128;const hex=Array.from(hash.slice(0,16),b=>b.toString(16).padStart(2,'0')).join('');return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;}
async function verifiedPayment(env,row,piId,invoiceId,send){
 if(!/^pi_[a-zA-Z0-9]+$/.test(piId||''))throw Error('Missing payment reference.');
 const pi=await api(env,'payment_intents/'+encodeURIComponent(piId),send);
 if(pi.amount!==row.amount_cents||pi.currency!=='usd')throw Error('Payment amount mismatch.');
 if(!invoiceId){validateMetadata(row,await optionsFor(env,row),pi.metadata);}
 if(pi.status!=='succeeded')return {statements:[],settled:false};
 if(pi.amount_received!==row.amount_cents||!ref(pi.latest_charge))throw Error('Payment not settled as expected.');
 const charge=await api(env,'charges/'+encodeURIComponent(ref(pi.latest_charge)),send);
 if(ref(charge.payment_intent)!==pi.id||charge.amount!==row.amount_cents||charge.currency!=='usd'||charge.paid!==true||charge.captured!==true||!Number.isSafeInteger(charge.amount_refunded)||charge.amount_refunded<0||charge.amount_refunded>row.amount_cents||(invoiceId&&ref(charge.invoice)!==invoiceId))throw Error('Charge settlement or invoice mismatch.');
 const old=await stmt(env,'SELECT * FROM donation_stripe_payments WHERE payment_intent_id=? OR donation_id=?',pi.id,row.id).first();if(old&&(old.donation_id!==row.id||old.payment_intent_id!==pi.id||old.charge_id!==charge.id||(old.invoice_id||null)!==invoiceId))throw Error('Payment evidence conflict.');
 const refunded=Math.max(old?.refunded_cents||0,charge.amount_refunded),status=refunded===row.amount_cents?'refunded':refunded?'partially_refunded':'completed';
 return {settled:true,pi,charge,statements:[stmt(env,'INSERT INTO donation_stripe_payments(payment_intent_id,donation_id,invoice_id,charge_id,refunded_cents,disputed) VALUES (?,?,?,?,?,?) ON CONFLICT(payment_intent_id) DO UPDATE SET refunded_cents=MAX(refunded_cents,excluded.refunded_cents),disputed=MAX(disputed,excluded.disputed)',pi.id,row.id,invoiceId,charge.id,refunded,charge.disputed?1:0),stmt(env,"UPDATE donations SET status=? WHERE id=? AND status IN ('pending','completed','failed','partially_refunded','refunded')",status,row.id)]};
}
async function invoice(env,invoiceId,created,send){
 const inv=await api(env,'invoices/'+encodeURIComponent(invoiceId),send);if(!ref(inv.subscription))throw Error('Invoice has no subscription.');
 const result=await subscription(env,ref(inv.subscription),created,send),source=result.row;
 if(inv.currency!=='usd'||inv.total!==source.amount_cents||!['subscription_create','subscription_cycle','subscription_update'].includes(inv.billing_reason)||!Number.isSafeInteger(inv.created))throw Error('Unexpected subscription invoice.');
 const row=inv.billing_reason==='subscription_create'?source:{...source,id:await stableUUID('stripe-gift:'+inv.id),request_id:await stableUUID('stripe-request:'+inv.id),created_at:new Date(inv.created*1000).toISOString(),checkout_reference:inv.id};
 const known=await stmt(env,'SELECT * FROM donation_stripe_invoices WHERE id=? OR donation_id=?',inv.id,row.id).first();if(known&&(known.id!==inv.id||known.donation_id!==row.id||known.subscription_id!==result.sub.id))throw Error('Invoice identity conflict.');
 const statements=[...result.statements];
 if(row.id!==source.id)statements.push(stmt(env,"INSERT INTO donations(id,request_id,designation_id,provider,amount_cents,currency,status,checkout_reference,created_at) VALUES (?,?,?,'stripe',?,'USD','pending',?,?) ON CONFLICT(request_id) DO NOTHING",row.id,row.request_id,row.designation_id,row.amount_cents,inv.id,row.created_at));
 statements.push(stmt(env,'INSERT INTO donation_stripe_invoices(id,subscription_id,donation_id,status,observed_event_created) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,observed_event_created=excluded.observed_event_created WHERE excluded.observed_event_created>=observed_event_created',inv.id,result.sub.id,row.id,inv.status,created));
 if(inv.status==='paid'){
  if(inv.paid_out_of_band===true||inv.amount_paid!==row.amount_cents)throw Error('Unexpected invoice payment.');
  const verified=await verifiedPayment(env,row,ref(inv.payment_intent),inv.id,send);if(!verified.settled)throw Error('Invoice not settled yet.');statements.push(...verified.statements);
 }else if(inv.attempted&&inv.status==='open')statements.push(stmt(env,"UPDATE donations SET status='failed' WHERE id=? AND status IN ('pending','failed')",row.id));
 return {row,statements};
}
export async function reconcileCentralStripeObject(env,type,objectId,created,send=fetch){
 let statements=[],row;
 if(type.startsWith('checkout.session.')){
  const session=await api(env,'checkout/sessions/'+encodeURIComponent(objectId),send),found=await fromMetadata(env,session);row=found.row;validateSession(row,found.options,session);
  statements.push(stmt(env,'UPDATE donations SET checkout_reference=? WHERE id=? AND (checkout_reference IS NULL OR checkout_reference=?)',session.id,row.id,session.id));
  if(found.options.frequency==='monthly'&&ref(session.subscription))statements.push(...(await subscription(env,ref(session.subscription),created,send)).statements);
  if(found.options.frequency==='once'&&session.payment_status==='paid')statements.push(...(await verifiedPayment(env,row,ref(session.payment_intent),null,send)).statements);
  else if(session.status==='expired')statements.push(stmt(env,"UPDATE donations SET status='cancelled' WHERE id=? AND status='pending'",row.id));
  else if(type==='checkout.session.async_payment_failed'&&session.payment_status!=='paid')statements.push(stmt(env,"UPDATE donations SET status='failed' WHERE id=? AND status IN ('pending','failed')",row.id));
 }else if(type.startsWith('invoice.')){const result=await invoice(env,objectId,created,send);row=result.row;statements=result.statements;}
 else if(type.startsWith('customer.subscription.')){const result=await subscription(env,objectId,created,send);row=result.row;statements=result.statements;}
 else {
  let chargeId=objectId,dispute;
  if(type.startsWith('charge.dispute.')){dispute=await api(env,'disputes/'+encodeURIComponent(objectId),send);chargeId=ref(dispute.charge);}
  const charge=await api(env,'charges/'+encodeURIComponent(chargeId),send);
  if(ref(charge.invoice)){const result=await invoice(env,ref(charge.invoice),created,send);row=result.row;statements=result.statements;}
  else {const pi=await api(env,'payment_intents/'+encodeURIComponent(ref(charge.payment_intent)),send);row=(await fromMetadata(env,pi)).row;statements=(await verifiedPayment(env,row,pi.id,null,send)).statements;}
  if(dispute){
   if(!Number.isSafeInteger(dispute.amount)||dispute.amount<=0||dispute.amount>row.amount_cents||dispute.currency!=='usd')throw Error('Dispute amount mismatch.');
   statements.push(stmt(env,'INSERT INTO donation_stripe_disputes(id,payment_intent_id,status,amount_cents,observed_event_created) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,observed_event_created=excluded.observed_event_created WHERE excluded.observed_event_created>=observed_event_created',dispute.id,ref(charge.payment_intent),dispute.status,dispute.amount,created));
  }
 }
 if(!row)throw Error('No attributable donation.');
 // Derive status from durable payment/refund/dispute evidence, not arrival order.
 statements.push(stmt(env,`UPDATE donations SET status=CASE
 WHEN EXISTS(SELECT 1 FROM donation_stripe_disputes d JOIN donation_stripe_payments p ON p.payment_intent_id=d.payment_intent_id WHERE p.donation_id=donations.id AND d.status NOT IN ('won','warning_closed'))
 OR (EXISTS(SELECT 1 FROM donation_stripe_payments p WHERE p.donation_id=donations.id AND p.disputed=1) AND NOT EXISTS(SELECT 1 FROM donation_stripe_disputes d JOIN donation_stripe_payments p ON p.payment_intent_id=d.payment_intent_id WHERE p.donation_id=donations.id AND d.status IN ('won','warning_closed'))) THEN 'failed'
 WHEN (SELECT refunded_cents FROM donation_stripe_payments WHERE donation_id=donations.id)>=amount_cents THEN 'refunded'
 WHEN (SELECT refunded_cents FROM donation_stripe_payments WHERE donation_id=donations.id)>0 THEN 'partially_refunded'
 ELSE 'completed' END WHERE id=? AND EXISTS(SELECT 1 FROM donation_stripe_payments WHERE donation_id=donations.id)`,row.id));
 return {row,statements};
}
export async function centralStripeWebhook(request,env,send=fetch){
 requireTest(env);
 if(!(await inspectDonationConstraints(env.DONATION_DB)).verified||!(await inspectCentralizedStripeConstraints(env.DONATION_DB)).verified)throw Error('Ledger constraint verification failed.');
 let bytes=new Uint8Array(),size=0;const chunks=[],reader=request.body?.getReader();if(!reader)throw Error('Missing webhook body.');
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>262144){await reader.cancel();throw Error('Webhook body too large.');}chunks.push(value);}
 bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 try{await verifyStripeSignature(bytes,request.headers.get('Stripe-Signature'),env.TEST_STRIPE_WEBHOOK_SECRET);}catch{throw new StripeWebhookRejection('Invalid sandbox webhook signature.');}
 let event;try{event=JSON.parse(new TextDecoder().decode(bytes));}catch{throw new StripeWebhookRejection('Invalid webhook JSON.');}if(!/^evt_[a-zA-Z0-9]+$/.test(event.id||'')||event.livemode!==false||!STRIPE_WEBHOOK_API_VERSIONS.includes(event.api_version)||!Number.isSafeInteger(event.created)||event.account)throw new StripeWebhookRejection('Wrong webhook environment, API version or account context.');
 await verifyStripeTestAccount(env,send);
 if(!STRIPE_TEST_EVENTS.includes(event.type))return {ignored:true};
 if(await stmt(env,"SELECT id FROM donation_events WHERE provider='stripe' AND provider_event_id=?",event.id).first())return {duplicate:true};
 const objectId=ref(event.data?.object);if(!/^[a-zA-Z0-9_]+$/.test(objectId||''))throw Error('Invalid event object.');
 let result;try{result=await reconcileCentralStripeObject(env,event.type,objectId,event.created,send);}catch(error){if(error instanceof UnrelatedStripeObject)return {ignored:true};throw error;}
 const {row,statements}=result;
 statements.push(stmt(env,"INSERT INTO donation_events(donation_id,provider,provider_event_id,event_type,occurred_at,received_at) VALUES (?,'stripe',?,?,?,?) ON CONFLICT(provider,provider_event_id) DO NOTHING",row.id,event.id,event.type,new Date(event.created*1000).toISOString(),new Date().toISOString()));
 await env.DONATION_DB.batch(statements);return {received:true};
}
export async function reconcileCentralStripeDonation(env,donationId,send=fetch){
 requireTest(env);await verifyStripeTestAccount(env,send);const row=await stmt(env,"SELECT * FROM donations WHERE id=? AND provider='stripe'",donationId).first();if(!row)throw Error('Stripe donation not found.');
 const option=await stmt(env,'SELECT * FROM donation_checkout_options WHERE donation_id=?',row.id).first(),inv=await stmt(env,'SELECT id FROM donation_stripe_invoices WHERE donation_id=?',row.id).first();
 if(!option&&!inv)return null; // Let retained reconciliation serve historical one-time records.
 const type=inv?'invoice.paid':'checkout.session.completed',objectId=inv?.id||row.checkout_reference;if(!objectId)return {donationId:row.id,status:'pending',paymentVerified:false,testMode:true};
 const result=await reconcileCentralStripeObject(env,type,objectId,Math.floor(Date.now()/1000),send);await env.DONATION_DB.batch(result.statements);
 const stored=await stmt(env,'SELECT status FROM donations WHERE id=?',row.id).first();return {donationId:row.id,status:stored.status,paymentVerified:stored.status==='completed',testMode:true,attribution:resolveTestDesignation(row.designation_id)};
}

// Admin-only ledger evidence; no provider mutation or donor personal data.
export async function centralStripeReport(env,donationId){
 requireTest(env);if(!/^[a-f0-9-]{36}$/i.test(donationId||''))throw Error('Valid donation ID required.');
 const row=await stmt(env,"SELECT id,designation_id,amount_cents,currency,status FROM donations WHERE id=? AND provider='stripe'",donationId).first();if(!row)throw Error('Donation not found.');
 const subscription=await stmt(env,'SELECT id,status FROM donation_stripe_subscriptions WHERE donation_id=?',donationId).first();
 const options=await stmt(env,'SELECT frequency,payment_method FROM donation_checkout_options WHERE donation_id=?',donationId).first();
 const gifts=(await stmt(env,`SELECT d.id,d.designation_id,d.amount_cents,d.currency,d.status,p.payment_intent_id,p.refunded_cents,p.disputed,i.id AS invoice_id
 FROM donations d LEFT JOIN donation_stripe_payments p ON p.donation_id=d.id LEFT JOIN donation_stripe_invoices i ON i.donation_id=d.id
 WHERE d.id=? OR i.subscription_id=? ORDER BY d.created_at,d.id`,donationId,subscription?.id||'').all()).results;
 const events=(await stmt(env,`SELECT e.provider_event_id,e.event_type,e.donation_id FROM donation_events e
 WHERE e.provider='stripe' AND (e.donation_id=? OR e.donation_id IN (SELECT donation_id FROM donation_stripe_invoices WHERE subscription_id=?)) ORDER BY e.id`,donationId,subscription?.id||'').all()).results;
 return {testMode:true,donation:row,options,subscription,gifts,events,source:'existing_test_ledger',paymentVerified:gifts.some(g=>g.status==='completed'&&!!g.payment_intent_id),amountsAreGross:true};
}

export async function verifyCentralStripeWallet(env,donationId,expectedWallet,send=fetch){
 requireTest(env);await verifyStripeTestAccount(env,send);if(!['apple_pay','google_pay'].includes(expectedWallet))throw Error('Known wallet type required.');
 const row=await stmt(env,"SELECT d.*,p.charge_id,p.payment_intent_id FROM donations d JOIN donation_stripe_payments p ON p.donation_id=d.id WHERE d.id=? AND d.provider='stripe'",donationId).first();if(!row)throw Error('Settled Stripe evidence is required.');
 const charge=await api(env,'charges/'+encodeURIComponent(row.charge_id),send);if(ref(charge.payment_intent)!==row.payment_intent_id||charge.amount!==row.amount_cents||charge.currency!=='usd'||charge.paid!==true)throw Error('Wallet payment evidence mismatch.');
 const actual=charge.payment_method_details?.card?.wallet?.type||null,verified=actual===expectedWallet;
 if(verified)await stmt(env,"INSERT INTO donation_provider_settings(name,value,updated_at) VALUES (?,?,?) ON CONFLICT(name) DO NOTHING",'stripe_wallet_'+expectedWallet,JSON.stringify({accountId:env.STRIPE_EXPECTED_ACCOUNT_ID,donationId:row.id,paymentIntentId:row.payment_intent_id}),new Date().toISOString()).run();
 return {testMode:true,verified,expectedWallet,actualWallet:['apple_pay','google_pay'].includes(actual)?actual:null};
}
export async function advanceSandboxSubscription(env,donationId,requestId,send=fetch){
 requireTest(env);if(env.STRIPE_CENTRALIZED_TEST_ENABLED!=='true'||!/^[a-f0-9-]{36}$/i.test(requestId||''))throw Error('Enabled sandbox and valid request ID required.');await verifyStripeTestAccount(env,send);
 const source=await stmt(env,'SELECT id FROM donation_stripe_subscriptions WHERE donation_id=?',donationId).first();if(!source)throw Error('Known sandbox subscription required.');
 const result=await subscription(env,source.id,Math.floor(Date.now()/1000),send);if(result.sub.status!=='active')throw Error('Active sandbox subscription required.');
 const count=await stmt(env,"SELECT count(*) n FROM donation_stripe_invoices i JOIN donations d ON d.id=i.donation_id JOIN donation_stripe_payments p ON p.donation_id=d.id WHERE i.subscription_id=? AND d.status='completed'",source.id).first();if(count.n<1)throw Error('Initial subscription invoice must be settled first.');if(count.n>=2)return {testMode:true,alreadyObserved:true,subscriptionId:source.id};
 const name='stripe_cycle_'+source.id,now=Date.now();await stmt(env,'INSERT INTO donation_provider_settings(name,value,updated_at) VALUES (?,?,?) ON CONFLICT(name) DO NOTHING',name,JSON.stringify({requestId,startedAt:now}),new Date().toISOString()).run();
 const stored=JSON.parse((await stmt(env,'SELECT value FROM donation_provider_settings WHERE name=?',name).first()).value);if(stored.requestId!==requestId||now-stored.startedAt>23*60*60*1000)throw Error('Existing cycle request requires reconciliation; do not reset it.');
 const body=new URLSearchParams({billing_cycle_anchor:'now',proration_behavior:'none'});
 const updated=await api(env,'subscriptions/'+encodeURIComponent(source.id),send,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'sandbox-cycle:'+source.id+':'+requestId},body:body.toString()});if(updated.id!==source.id)throw Error('Subscription identity changed.');validateMetadata(result.row,result.options,updated.metadata);
 return {testMode:true,requested:true,subscriptionId:source.id,method:'sandbox_billing_cycle_anchor_now',naturalCalendarRenewalVerified:false};
}
export async function donationActivationReadiness(env,send=fetch){
 requireTest(env);const account=await verifyStripeTestAccount(env,send),constraints=await inspectDonationConstraints(env.DONATION_DB),extended=await inspectCentralizedStripeConstraints(env.DONATION_DB);
 const stripe=(await stmt(env,"SELECT DISTINCT d.designation_id FROM donations d JOIN donation_stripe_payments p ON p.donation_id=d.id WHERE EXISTS(SELECT 1 FROM donation_events e WHERE e.donation_id=d.id AND e.provider='stripe' AND e.provider_event_id LIKE 'evt_%')").all()).results.map(x=>x.designation_id);
 const paypal=(await stmt(env,"SELECT DISTINCT d.designation_id FROM donations d WHERE d.provider='paypal' AND EXISTS(SELECT 1 FROM donation_events e WHERE e.donation_id=d.id AND e.provider='paypal' AND e.provider_event_id LIKE 'WH-%') AND EXISTS(SELECT 1 FROM donation_events c WHERE c.donation_id=d.id AND c.provider='paypal' AND c.event_type='reconciled.completed')").all()).results.map(x=>x.designation_id);
 const methods=(await stmt(env,"SELECT DISTINCT o.payment_method,o.frequency FROM donation_checkout_options o JOIN donations d ON d.id=o.donation_id JOIN donation_stripe_payments p ON p.donation_id=d.id WHERE d.status='completed'").all()).results;
 const recurring=await stmt(env,"SELECT count(*) n FROM (SELECT i.subscription_id FROM donation_stripe_invoices i JOIN donations d ON d.id=i.donation_id JOIN donation_stripe_payments p ON p.donation_id=d.id WHERE d.status='completed' GROUP BY i.subscription_id HAVING count(*)>=2)").first();
 const wallet={};for(const name of ['apple_pay','google_pay']){const record=await stmt(env,'SELECT value FROM donation_provider_settings WHERE name=?','stripe_wallet_'+name).first();try{wallet[name]=JSON.parse(record?.value||'null')?.accountId===account.accountId;}catch{wallet[name]=false;}}
 const purposes=testDonationDesignations.map(x=>x.id),missing={stripePurposes:purposes.filter(id=>!stripe.includes(id)),paypalPurposes:purposes.filter(id=>!paypal.includes(id)),stripeMethods:['card','ach'].flatMap(payment_method=>['once','monthly'].filter(frequency=>!methods.some(x=>x.payment_method===payment_method&&x.frequency===frequency)).map(frequency=>payment_method+':'+frequency)),wallets:Object.keys(wallet).filter(k=>!wallet[k]),recurring:recurring.n<1};
 const refunds=(await stmt(env,"SELECT provider,count(*) n FROM donations d WHERE d.status='refunded' AND EXISTS(SELECT 1 FROM donation_events e WHERE e.donation_id=d.id AND (e.event_type='charge.refunded' OR e.event_type='PAYMENT.CAPTURE.REFUNDED')) GROUP BY provider").all()).results;missing.refunds=['stripe','paypal'].filter(p=>!refunds.some(x=>x.provider===p));const disputes=await stmt(env,'SELECT count(*) n FROM donation_stripe_disputes').first();missing.dispute=disputes.n===0;missing.cardScenarios=[];for(const scenario of ['decline','3ds']){const value=await stmt(env,'SELECT value FROM donation_provider_settings WHERE name=?','stripe_scenario_'+scenario).first();try{if(JSON.parse(value?.value||'null')?.accountId!==account.accountId)missing.cardScenarios.push(scenario);}catch{missing.cardScenarios.push(scenario);}}
 return {testMode:true,accountId:account.accountId,constraintsVerified:constraints.verified&&extended.verified,sandboxEvidenceComplete:constraints.verified&&extended.verified&&!missing.stripePurposes.length&&!missing.paypalPurposes.length&&!missing.stripeMethods.length&&!missing.wallets.length&&!missing.recurring&&!missing.refunds.length&&!missing.dispute&&!missing.cardScenarios.length,missing,liveCheckoutEnabled:false,liveActivationReady:false,finalApprovalRequired:true,liveReceivingAccountsAndCredentialsVerified:false};
}

export async function refundCentralStripeSandbox(env,donationId,requestId,send=fetch){
 requireTest(env);if(env.STRIPE_CENTRALIZED_TEST_ENABLED!=='true'||!/^[a-f0-9-]{36}$/i.test(requestId||''))throw Error('Enabled sandbox and stable refund request required.');await verifyStripeTestAccount(env,send);
 const row=await stmt(env,"SELECT d.*,p.charge_id,p.payment_intent_id FROM donations d JOIN donation_stripe_payments p ON p.donation_id=d.id WHERE d.id=? AND d.provider='stripe'",donationId).first();if(!row)throw Error('Settled sandbox gift required.');const charge=await api(env,'charges/'+row.charge_id,send);if(ref(charge.payment_intent)!==row.payment_intent_id||charge.amount!==row.amount_cents||charge.currency!=='usd')throw Error('Refund source mismatch.');if(charge.amount_refunded===row.amount_cents)return {testMode:true,alreadyRefunded:true};if(charge.amount_refunded!==0)throw Error('Partial prior refund requires review.');
 const now=Date.now(),name='stripe_refund_'+row.id;await stmt(env,'INSERT INTO donation_provider_settings(name,value,updated_at) VALUES (?,?,?) ON CONFLICT(name) DO NOTHING',name,JSON.stringify({requestId,startedAt:now}),new Date().toISOString()).run();const attempt=JSON.parse((await stmt(env,'SELECT value FROM donation_provider_settings WHERE name=?',name).first()).value);if(attempt.requestId!==requestId||now-attempt.startedAt>23*60*60*1000)throw Error('Existing refund requires reconciliation; do not recreate it.');
 const response=await send('https://api.stripe.com/v1/refunds',{method:'POST',headers:{Authorization:'Bearer '+env.TEST_STRIPE_SECRET_KEY,'Stripe-Version':STRIPE_API_VERSION,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':'sandbox-refund:'+row.id+':'+requestId},body:new URLSearchParams({payment_intent:row.payment_intent_id,amount:String(row.amount_cents)}).toString(),signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Sandbox refund request failed.');const refund=await response.json();
 // Refund objects do not carry livemode; their source Charge was verified above.
 if(ref(refund.charge)!==row.charge_id||refund.amount!==row.amount_cents||refund.currency!=='usd'||!['succeeded','pending'].includes(refund.status))throw Error('Sandbox refund evidence mismatch.');return {testMode:true,refundId:refund.id,status:refund.status,awaitingWebhook:true};
}

export async function verifySandboxCardScenario(env,donationId,scenario,send=fetch){
 requireTest(env);await verifyStripeTestAccount(env,send);if(!['decline','3ds'].includes(scenario))throw Error('Known sandbox scenario required.');
 const row=await stmt(env,"SELECT * FROM donations WHERE id=? AND provider='stripe'",donationId).first();if(!row?.checkout_reference)throw Error('Known sandbox Session required.');const options=await optionsFor(env,row),session=await api(env,'checkout/sessions/'+row.checkout_reference,send);validateSession(row,options,session);
 let verified=false;
 const diagnostics={sessionStatus:session.status||null,paymentStatus:null,amountReceivedCents:null,cardLast4:null,wallet:null,threeDSResult:null,declineCode:null,reason:'no_payment_intent'};
 if(ref(session.payment_intent)){
  const pi=await api(env,'payment_intents/'+ref(session.payment_intent),send);if(pi.amount!==row.amount_cents||pi.currency!=='usd')throw Error('Scenario payment mismatch.');validateMetadata(row,options,pi.metadata);
  diagnostics.paymentStatus=pi.status;diagnostics.amountReceivedCents=pi.amount_received;
  const code=pi.last_payment_error?.code;diagnostics.declineCode=/^[a-z_]{1,64}$/.test(code||'')?code:null;
  if(ref(pi.latest_charge)){
   const charge=await api(env,'charges/'+ref(pi.latest_charge),send);
   if(ref(charge.payment_intent)!==pi.id||charge.amount!==row.amount_cents||charge.currency!=='usd')throw Error('Scenario charge attribution mismatch.');
   const card=charge.payment_method_details?.card;
   diagnostics.cardLast4=/^\d{4}$/.test(card?.last4||'')?card.last4:null;
   diagnostics.wallet=card?.wallet?.type?(['apple_pay','google_pay','link'].includes(card.wallet.type)?card.wallet.type:'other'):null;
   const result=card?.three_d_secure?.result;
   diagnostics.threeDSResult=['authenticated','attempt_acknowledged','exempted','failed','not_supported','processing_error'].includes(result)?result:null;
  }
  if(scenario==='decline')verified=pi.status==='requires_payment_method'&&pi.amount_received===0&&pi.last_payment_error?.code==='card_declined'&&row.status!=='completed';
  else verified=pi.status==='succeeded'&&diagnostics.threeDSResult==='authenticated';
  diagnostics.reason=verified?'verified':scenario==='decline'&&pi.amount_received>0?'unexpected_settlement':diagnostics.wallet?'wallet_used_in_card_scenario':diagnostics.cardLast4&&diagnostics.cardLast4!==(scenario==='3ds'?'3220':'0002')?'different_card_used':scenario==='3ds'?'three_ds_not_authenticated':'provider_decline_not_observed';
 }

 if(verified)await stmt(env,'INSERT INTO donation_provider_settings(name,value,updated_at) VALUES (?,?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at','stripe_scenario_'+scenario,JSON.stringify({accountId:env.STRIPE_EXPECTED_ACCOUNT_ID,donationId}),new Date().toISOString()).run();
 return {testMode:true,scenario,verified,diagnosticsVersion:1,diagnostics};
}

// Read-only Google Pay diagnosis. No settings/evidence writes or Checkout creation.
export async function diagnoseSandboxGooglePay(env,donationId,send=fetch){
 requireTest(env);await verifyStripeTestAccount(env,send);
 if(!/^[a-f0-9-]{36}$/i.test(donationId||''))throw Error('Known donation required.');
 const row=await stmt(env,"SELECT * FROM donations WHERE id=? AND provider='stripe'",donationId).first();
 if(!row?.checkout_reference)throw Error('Existing sandbox Session required.');
 const options=await optionsFor(env,row),session=await api(env,'checkout/sessions/'+encodeURIComponent(row.checkout_reference),send);validateSession(row,options,session);
 const configs=await api(env,'payment_method_configurations?limit=100',send),configurationId=ref(session.payment_method_configuration_details?.id);
 const candidates=configs.data.filter(c=>configurationId?c.id===configurationId:c.is_default===true&&c.active===true),config=candidates.length===1?candidates[0]:null;
 let actualWallet=null,amountReceivedCents=0;
 if(ref(session.payment_intent)){
  const pi=await api(env,'payment_intents/'+encodeURIComponent(ref(session.payment_intent)),send);validateMetadata(row,options,pi.metadata);
  if(pi.amount!==row.amount_cents||pi.currency!=='usd')throw Error('Payment differs.');amountReceivedCents=pi.amount_received;
  if(ref(pi.latest_charge)){const charge=await api(env,'charges/'+encodeURIComponent(ref(pi.latest_charge)),send);if(ref(charge.payment_intent)!==pi.id||charge.amount!==row.amount_cents||charge.currency!=='usd')throw Error('Charge differs.');const wallet=charge.payment_method_details?.card?.wallet?.type;actualWallet=['google_pay','apple_pay','link'].includes(wallet)?wallet:wallet?'other':null;}
 }
 const configState=config?{source:configurationId?'session_configuration':'current_default',googlePayAvailable:config.google_pay?.available===true,googlePayPreference:config.google_pay?.display_preference?.value||'unknown'}:null;
 const settled=session.payment_status==='paid',automaticTaxEnabled=session.automatic_tax?.enabled===true,shippingAddressCollected=!!session.shipping_address_collection;
 const reason=settled?(actualWallet==='google_pay'?'google_pay_payment_observed':'settled_without_google_pay'):session.status==='expired'?'existing_session_expired':!session.payment_method_types?.includes('card')?'session_excludes_cards':!configState?'configuration_unverified':!configState.googlePayAvailable?'google_pay_unavailable_in_configuration':configState.googlePayPreference!=='on'?'google_pay_not_enabled':automaticTaxEnabled&&!shippingAddressCollected?'possible_automatic_tax_wallet_filter':'eligible_browser_profile_check_required';
 return {testMode:true,accountMatched:true,sessionStatus:session.status,paymentStatus:session.payment_status,amountReceivedCents,actualWallet,configuration:configState,automaticTaxEnabled,shippingAddressCollected,reason,browserEligibilityVerified:false,paymentCreated:false,configurationChanged:false};
}

// Admin-only, read-only ACH provider diagnostics using the existing sandbox credential.
export async function diagnoseSandboxAch(env,donationId,send=fetch,{invoiceId}={}){
 requireTest(env);const account=await verifyStripeTestAccount(env,send);
 if(!/^[a-f0-9-]{36}$/i.test(donationId||''))throw Error('Known donation required.');
 const row=await stmt(env,"SELECT * FROM donations WHERE id=? AND provider='stripe'",donationId).first();
 if(!row?.checkout_reference)throw Error('Existing ACH Session required.');
 const options=await optionsFor(env,row);if(options.payment_method!=='ach')throw Error('Registered ACH attempt required.');
 const session=await api(env,'checkout/sessions/'+encodeURIComponent(row.checkout_reference),send);validateSession(row,options,session);
 if(!session.payment_method_types?.includes('us_bank_account'))throw Error('Bank Checkout method differs.');
 let pi=null,pm=null,charge=null,sub=null,inv=null,piId=ref(session.payment_intent);
 if(options.frequency==='monthly'&&ref(session.subscription)){
  sub=await api(env,'subscriptions/'+encodeURIComponent(ref(session.subscription)),send);validateMetadata(row,options,sub.metadata);
  if(sub.id!==ref(session.subscription))throw Error('Subscription identity differs.');
  const selected=invoiceId||ref(sub.latest_invoice);
  if(selected){if(!/^in_[A-Za-z0-9]+$/.test(selected))throw Error('Invoice reference differs.');inv=await api(env,'invoices/'+selected,send);
   if(ref(inv.subscription)!==sub.id||inv.currency!=='usd'||inv.total!==row.amount_cents||inv.paid_out_of_band===true)throw Error('Subscription invoice attribution or amount differs.');piId=ref(inv.payment_intent);
  }
 }else if(invoiceId)throw Error('Invoice lookup requires this donation subscription.');
 if(piId){
  pi=await api(env,'payment_intents/'+encodeURIComponent(piId),send);if(!inv)validateMetadata(row,options,pi.metadata);
  if(pi.id!==piId||pi.amount!==row.amount_cents||pi.currency!=='usd')throw Error('ACH payment identity or amount differs.');
  if(ref(pi.payment_method)){pm=await api(env,'payment_methods/'+encodeURIComponent(ref(pi.payment_method)),send);if(pm.id!==ref(pi.payment_method))throw Error('ACH method identity differs.');}
  if(ref(pi.latest_charge)){charge=await api(env,'charges/'+encodeURIComponent(ref(pi.latest_charge)),send);if(charge.id!==ref(pi.latest_charge)||ref(charge.payment_intent)!==pi.id||charge.amount!==row.amount_cents||charge.currency!=='usd'||inv&&ref(charge.invoice)!==inv.id)throw Error('ACH Charge differs.');}
 }
 return {diagnosticsVersion:'ach-provider-v1',supportsMonthly:true,testMode:true,accountMatched:true,accountId:account.accountId,donationId:row.id,checkoutReference:session.id,
 session:{status:session.status,payment_status:session.payment_status},
 pi:pi?{status:pi.status,amount_received:pi.amount_received}:null,
 charge:charge?{status:charge.status,paid:charge.paid}:null,
 summary:{sessionStatus:session.status,subscriptionStatus:sub?.status||null,invoiceId:inv?.id||null,invoiceStatus:inv?.status||null,invoiceBillingReason:inv?.billing_reason||null,invoiceAmountPaidCents:inv?.amount_paid??null,paymentIntentStatus:pi?.status||null,paymentMethodType:pm?.type||null,chargeMethodType:charge?.payment_method_details?.type||null,amountCents:row.amount_cents,amountReceivedCents:pi?.amount_received||0,currency:'usd',chargeStatus:charge?.status||null,chargePaid:charge?.paid===true},
 paymentCreated:false,configurationChanged:false};
}
