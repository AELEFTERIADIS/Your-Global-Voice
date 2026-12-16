import test from 'node:test';import assert from 'node:assert/strict';import {productionIntent,productionMetadata,productionCheckoutParams,productionDonationDurable,productionDonationRequest} from '../worker/centralized-stripe-production.mjs';import {readLiveBankPayment} from '../worker/stripe-bank-state.mjs';
const id='00000000-0000-4000-8000-000000000001';const input=extra=>({provider:'stripe',designationId:'animal-welfare',amountCents:1000,frequency:'once',paymentMethod:'ach',requestId:id,...extra});
function store(){const map=new Map();return {get:async key=>map.get(key),put:async(key,value)=>map.set(key,structuredClone(value))};}
function objects(intent){return {pi:{id:'pi_fixture',livemode:true,currency:'usd',amount:1000,amount_received:1000,status:'succeeded',payment_method:'pm_fixture',latest_charge:'ch_fixture',metadata:productionMetadata(intent)},charge:{id:'ch_fixture',livemode:true,payment_intent:'pi_fixture',payment_method:'pm_fixture',currency:'usd',amount:1000,paid:true,captured:true,status:'succeeded',amount_refunded:0,payment_method_details:{type:'us_bank_account'}}};}
test('native ACH Checkout preserves centralized metadata, while absent activation flags block new bank Sessions',async()=>{
 const intent=productionIntent(input()),p=productionCheckoutParams(intent);assert.equal(p.get('payment_method_types[0]'),'us_bank_account');assert.equal(p.get('metadata[payment_method]'),'ach');assert.equal(p.get('metadata[designation_id]'),'animal-welfare');
 const card=productionIntent(input({paymentMethod:'card'}));assert.equal(Object.hasOwn(card,'paymentMethod'),false);assert.equal(Object.hasOwn(productionMetadata(card),'payment_method'),false);
 const request=x=>new Request('https://internal/donation/checkout',{method:'POST',body:JSON.stringify(x)});const env={CENTRALIZED_STRIPE_LIVE_ENABLED:'true'};
 assert.equal((await productionDonationDurable(request(intent),env,store(),()=>assert.fail('no Stripe call'))).status,503);
 assert.equal((await productionDonationDurable(request(productionIntent(input({frequency:'monthly'}))),{...env,CENTRALIZED_STRIPE_ACH_LIVE_ENABLED:'true'},store(),()=>assert.fail('monthly bank disabled'))).status,503);
});
test('bank processing and failure cannot be marked successful, and actual Charge method and received amount must match',async()=>{
 const intent=productionIntent(input()),o=objects(intent),read=async path=>path.startsWith('payment_intents/')?o.pi:o.charge;
 assert.equal((await readLiveBankPayment(intent,'pi_fixture',read)).paymentVerified,true);
 o.pi.status='processing';o.pi.amount_received=0;o.charge.paid=false;o.charge.status='pending';assert.deepEqual(await readLiveBankPayment(intent,'pi_fixture',read),{status:'processing',paymentVerified:false});
 o.pi.status='requires_payment_method';o.pi.last_payment_error={code:'bank_account_unusable'};o.charge.status='failed';assert.equal((await readLiveBankPayment(intent,'pi_fixture',read)).status,'failed');
 o.pi.status='succeeded';o.pi.amount_received=1000;o.charge.paid=true;o.charge.status='succeeded';o.charge.payment_method_details.type='card';await assert.rejects(()=>readLiveBankPayment(intent,'pi_fixture',read));
 o.charge.payment_method_details.type='us_bank_account';o.pi.amount_received=999;await assert.rejects(()=>readLiveBankPayment(intent,'pi_fixture',read));
});
async function signed(event){const secret='whsec_fixture_only',timestamp=Math.floor(Date.now()/1000),raw=JSON.stringify(event),key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']),bytes=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(timestamp+'.'+raw)));return new Request('https://test/api/donations/stripe/webhook',{method:'POST',headers:{'Stripe-Signature':'t='+timestamp+',v1='+[...bytes].map(n=>n.toString(16).padStart(2,'0')).join('')},body:raw});}
test('signed async events record authoritative pending, failed and settled bank states without changing production settings',async t=>{
 const intent=productionIntent(input()),o=objects(intent),stores=new Map(),session={id:'cs_live_fixture',livemode:true,currency:'usd',amount_total:1000,mode:'payment',status:'complete',payment_status:'unpaid',payment_intent:'pi_fixture',metadata:productionMetadata(intent)};
 const env={STRIPE_SECRET_KEY:'sk_live_fixture_only',STRIPE_WEBHOOK_SECRET:'whsec_fixture_only',CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture',CONTACT_LIMITS:{idFromName:n=>n,get:n=>({fetch:async req=>{if(!stores.has(n))stores.set(n,store());return productionDonationDurable(req,env,stores.get(n));}})}};
 t.mock.method(globalThis,'fetch',async url=>Response.json(url.includes('checkout/sessions/')?session:url.includes('payment_intents/')?o.pi:o.charge));
 o.pi.status='processing';o.pi.amount_received=0;o.charge.status='pending';o.charge.paid=false;
 const send=async(type,n)=>{const response=await productionDonationRequest(await signed({id:'evt_fixture'+n,api_version:'2026-09-30.endive',livemode:true,type,created:1700000000+n,data:{object:{id:session.id}}}),env);assert.equal(response.status,200);return stores.get('central-donation:request:'+id).get('central-bank-state');};
 assert.equal((await send('checkout.session.completed',1)).status,'processing');
 o.pi.status='requires_payment_method';o.pi.last_payment_error={code:'bank_account_unusable'};o.charge.status='failed';assert.equal((await send('checkout.session.async_payment_failed',2)).status,'failed');
 o.pi.status='succeeded';o.pi.amount_received=1000;o.charge.status='succeeded';o.charge.paid=true;session.payment_status='paid';assert.equal((await send('checkout.session.async_payment_succeeded',3)).status,'settled');
});
test('monthly ACH confirmation uses the recorded initial invoice rather than an unrelated later renewal',async()=>{
 const intent=productionIntent(input({frequency:'monthly'})),o=objects(intent),storage=store();o.charge.invoice='in_initial';
 await storage.put('central-attempt',{sessionId:'cs_live_fixture',accountId:'acct_fixture',fingerprint:JSON.stringify(intent)});await storage.put('central-bank-state',{initialInvoiceId:'in_initial',status:'settled'});
 const session={id:'cs_live_fixture',livemode:true,currency:'usd',amount_total:1000,mode:'subscription',status:'complete',payment_status:'paid',subscription:'sub_fixture',metadata:productionMetadata(intent)},invoice={id:'in_initial',livemode:true,subscription:'sub_fixture',billing_reason:'subscription_create',currency:'usd',total:1000,status:'paid',amount_paid:1000,payment_intent:'pi_fixture'},sub={id:'sub_fixture',livemode:true,latest_invoice:'in_renewal',metadata:productionMetadata(intent)};
 const send=async url=>{assert.ok(!url.endsWith('in_renewal'));return Response.json(url.includes('checkout/sessions/')?session:url.includes('invoices/')?invoice:url.includes('subscriptions/')?sub:url.includes('payment_intents/')?o.pi:o.charge);};
 const response=await productionDonationDurable(new Request('https://internal/donation/confirmation',{method:'POST',body:'{}'}),{STRIPE_SECRET_KEY:'sk_live_fixture_only',CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture'},storage,send);assert.equal((await response.json()).paymentVerified,true);
});

test('bank availability is separately gated; unverified/deferred monthly ACH stays unavailable while cards keep working',async t=>{
 const {STRIPE_TEST_EVENTS}=await import('../worker/stripe-verification.mjs');
 const env={CONTACT_SITE_ORIGINS:'https://ygvoice.org',STRIPE_SECRET_KEY:'sk_live_fixture_only',STRIPE_WEBHOOK_SECRET:'whsec_fixture_only',CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture',CENTRALIZED_STRIPE_LIVE_ENABLED:'true'};
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(env.STRIPE_SECRET_KEY+'\n'+env.STRIPE_WEBHOOK_SECRET+'\n'+env.CENTRALIZED_STRIPE_ACCOUNT_ID)),tag=[...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('');
 env.CONTACT_LIMITS={idFromName:n=>n,get:n=>({fetch:async()=>Response.json(n.includes('webhook-proof')?{tag,liveEventObserved:true}:{allowed:true})})};
 const off={display_preference:{value:'off'}},on={available:true,display_preference:{value:'on'}};
 t.mock.method(globalThis,'fetch',async(url,options)=>Response.json(url.endsWith('/account')?{id:'acct_fixture',charges_enabled:true,capabilities:{card_payments:'active',us_bank_account_ach_payments:'active'}}:url.endsWith('/balance')?{livemode:true}:options.method==='POST'?{error:{type:'invalid_request_error',param:'mode'}}:{has_more:false,data:url.includes('payment_method_configurations')?[{is_default:true,active:true,livemode:true,card:on,us_bank_account:on,apple_pay:off,google_pay:off,link:off}]:[{livemode:true,status:'enabled',url:'https://ygvoice-contact.andyelft.workers.dev/api/donations/stripe/webhook',api_version:'2026-09-30.endive',enabled_events:STRIPE_TEST_EVENTS}]},{status:options.method==='POST'?400:200}));
 const status=async()=> (await(await productionDonationRequest(new Request('https://test/api/donations/status',{headers:{Origin:'https://ygvoice.org','CF-Connecting-IP':'192.0.2.1'}}),env)).json()).methods;
 assert.deepEqual(await status(),{card:['once','monthly']});env.CENTRALIZED_STRIPE_ACH_LIVE_ENABLED='true';assert.deepEqual(await status(),{card:['once','monthly'],ach:['once']});
 env.CENTRALIZED_STRIPE_ACH_MONTHLY_ENABLED='true';assert.deepEqual(await status(),{card:['once','monthly'],ach:['once','monthly']});
});
