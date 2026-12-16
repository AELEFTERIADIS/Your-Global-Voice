import test from 'node:test';import assert from 'node:assert/strict';
import {productionIntent,productionCheckoutParams,productionDonationRequest,productionDonationDurable,productionPreflight} from '../worker/centralized-stripe-production.mjs';
const requestId='00000000-0000-4000-8000-000000000001';
const input=(extra={})=>({provider:'stripe',designationId:'human-rights-dignity',projectId:'voices-for-dignity',amountCents:12345,frequency:'once',paymentMethod:'card',requestId,...extra});
function store(){const m=new Map();return {get:async k=>m.get(k),put:async(k,v)=>m.set(k,structuredClone(v))};}
test('centralized production extends hosted Checkout with exact metadata/custom amounts/monthly without accepting other methods',()=>{
 for(const frequency of ['once','monthly']){
  const i=productionIntent(input({frequency})),p=productionCheckoutParams(i);assert.equal(p.get('payment_method_types[0]'),'card');assert.equal(p.get('line_items[0][price_data][unit_amount]'),'12345');assert.equal(p.get('metadata[project_id]'),'voices-for-dignity');assert.equal(p.get('metadata[cause_id]'),'human-rights-dignity');assert.equal(p.get('mode'),frequency==='monthly'?'subscription':'payment');assert.equal(p.get('line_items[0][price_data][recurring][interval]'),frequency==='monthly'?'month':null);assert.equal(p.get((frequency==='monthly'?'subscription_data':'payment_intent_data')+'[metadata][donation_id]'),requestId);
 }
 for(const change of [{paymentMethod:'wire'},{provider:'paypal'},{amountCents:0},{designationId:'animal-welfare'},{requestId:'bad'},{frequency:'yearly'},{success_url:'https://evil.example'}])assert.throws(()=>productionIntent(input(change)));
 assert.equal(productionIntent(input({designationId:'support-operations',projectId:undefined})).designationId,'support-operations');
});
test('new production public route and internal checkout remain closed without explicit new activation flag',async()=>{
 const env={CONTACT_SITE_ORIGINS:'https://ygvoice.org',CONTACT_LIMITS:{idFromName:n=>n,get:()=>({fetch:async()=>Response.json({allowed:true})})}};
 const request=new Request('https://test/api/donations/checkout',{method:'POST',headers:{Origin:'https://ygvoice.org','CF-Connecting-IP':'192.0.2.1','Content-Type':'application/json'},body:JSON.stringify(input())});
 assert.equal((await productionDonationRequest(request,env)).status,503);
 assert.equal((await productionDonationDurable(new Request('https://internal/donation/checkout',{method:'POST',body:'{}'}),{},store(),()=>assert.fail('no Stripe call'))).status,503);
 assert.equal((await productionDonationRequest(new Request('https://test/api/donations/status',{headers:{Origin:'https://evil.example'}}),env)).status,403);
});
test('existing production infrastructure provides single immutable retry identity and shared Stripe Session transport',async()=>{
 const intent=productionIntent(input()),p=productionCheckoutParams(intent),metadata=Object.fromEntries([...p].filter(([k])=>k.startsWith('metadata[')).map(([k,v])=>[k.slice(9,-1),v]));
 const env={CENTRALIZED_STRIPE_LIVE_ENABLED:'true',CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture',STRIPE_SECRET_KEY:'sk_live_fixture_only'},storage=store();let posts=0;
 const send=async(url,options)=>{if(options.method==='POST'){posts++;assert.equal(options.headers['Idempotency-Key'],'ygv-centralized-live:'+requestId);}return Response.json({id:'cs_live_fixture',url:'https://checkout.stripe.com/c/pay/cs_live_fixture',livemode:true,status:'open',currency:'usd',amount_total:12345,mode:'payment',metadata});};
 const req=x=>new Request('https://internal/donation/checkout',{method:'POST',body:JSON.stringify(x)});
 assert.equal((await productionDonationDurable(req(intent),env,storage,send)).status,200);
 assert.equal((await productionDonationDurable(req(intent),env,storage,send)).status,200);assert.equal(posts,1);
 assert.equal((await productionDonationDurable(req({...intent,amountCents:12346}),env,storage,send)).status,409);
});
test('production preflight distinguishes live key/account/capabilities and unverified wallets without enabling checkout',async()=>{
 const env={STRIPE_SECRET_KEY:'sk_live_fixture_only',CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture_only'};
 const send=async url=>Response.json(url.endsWith('/account')?{id:'acct_fixture',charges_enabled:true,capabilities:{card_payments:'active'}}:url.endsWith('/balance')?{livemode:true}:{has_more:false,data:[]});
 const p=await productionPreflight(env,send);assert.equal(p.accountMatched,true);assert.equal(p.liveKeyVerified,true);assert.equal(p.cardCapabilityVerified,true);assert.equal(p.walletRestrictionsVerified,false);assert.equal(p.webhookConfigured,false);assert.equal(p.available,false);assert.equal(p.liveCheckoutEnabled,false);
 const disabled=await productionPreflight({STRIPE_SECRET_KEY:'sk_test_fixture'},()=>assert.fail('no live request'));assert.equal(disabled.available,false);
});

async function signedProductionEvent(event,secret='whsec_fixture_only'){
 const raw=JSON.stringify(event),timestamp=Math.floor(Date.now()/1000),key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const mac=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(timestamp+'.'+raw)));
 return new Request('https://test/api/donations/stripe/webhook',{method:'POST',headers:{'Stripe-Signature':'t='+timestamp+',v1='+Array.from(mac,b=>b.toString(16).padStart(2,'0')).join('')},body:raw});
}
function webhookEnv(){const stores=new Map(),env={CONTACT_SITE_ORIGINS:'https://ygvoice.org',STRIPE_SECRET_KEY:'sk_live_fixture_only',STRIPE_WEBHOOK_SECRET:'whsec_fixture_only',CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture'};env.CONTACT_LIMITS={idFromName:n=>n,get:name=>({fetch:async req=>{if(!stores.has(name))stores.set(name,store());return productionDonationDurable(req,env,stores.get(name));}})};return {env,stores};}
test('signed test delivery verifies production webhook secret without claiming a live payment; forged payloads do nothing',async()=>{
 const f=webhookEnv(),event={id:'evt_fixture',api_version:'2026-09-30.endive',livemode:false,data:{object:{id:'cs_test_fixture'}}};
 assert.equal((await productionDonationRequest(await signedProductionEvent(event,'whsec_wrong'),f.env)).status,503);assert.equal(f.stores.size,0);
 const result=await (await productionDonationRequest(await signedProductionEvent(event),f.env)).json();assert.equal(result.paymentConfirmed,false);assert.equal(result.ignoredTestEvent,true);assert.equal(f.stores.size,1);
});
test('live signed webhook retrieves authoritative attribution, deduplicates receipts and never trusts the snapshot',async t=>{
 const f=webhookEnv(),i=productionIntent(input()),metadata=Object.fromEntries([...productionCheckoutParams(i)].filter(([k])=>k.startsWith('metadata[')).map(([k,v])=>[k.slice(9,-1),v]));
 const originalFetch=globalThis.fetch;t.after(()=>{globalThis.fetch=originalFetch;});
 let amount=12345;globalThis.fetch=async url=>{assert.equal(url,'https://api.stripe.com/v1/checkout/sessions/cs_live_fixture');return Response.json({id:'cs_live_fixture',livemode:true,metadata,currency:'usd',amount_total:amount,payment_status:'paid',status:'complete'});};
 const event={id:'evt_fixture',type:'checkout.session.completed',api_version:'2026-09-30.endive',livemode:true,data:{object:{id:'cs_live_fixture',metadata:{designation_id:'fake'},amount_total:1}}};
 assert.equal((await productionDonationRequest(await signedProductionEvent(event),f.env)).status,200);
 const receipt=f.stores.get('central-donation:event:evt_fixture');assert.equal((await receipt.get('central-event')).designationId,'voices-for-dignity');
 await productionDonationRequest(await signedProductionEvent(event),f.env);assert.equal(f.stores.size,2);
 amount=1;assert.equal((await productionDonationRequest(await signedProductionEvent({...event,id:'evt_second'}),f.env)).status,503);assert.equal(f.stores.has('central-donation:event:evt_second'),false);
});

test('activation eligibility requires independent account, wallet restrictions and signed probe; a separate flag alone cannot activate',async t=>{
 const {STRIPE_TEST_EVENTS}=await import('../worker/stripe-verification.mjs');const f=webhookEnv(),originalFetch=globalThis.fetch;t.after(()=>{globalThis.fetch=originalFetch;});let walletOff=true;
 globalThis.fetch=async (url,options)=>{
  if(options.method==='POST'){assert.equal(options.body,'mode=ygv_invalid_permission_probe');return Response.json({error:{type:'invalid_request_error',param:'mode'}},{status:400});}
  if(url.endsWith('/account'))return Response.json({id:'acct_fixture',charges_enabled:true,capabilities:{card_payments:'active'}});
  if(url.endsWith('/balance'))return Response.json({livemode:true});
  if(url.includes('/payment_method_configurations'))return Response.json({has_more:false,data:[{is_default:true,active:true,livemode:true,card:{available:true,display_preference:{value:'on'}},...Object.fromEntries(['apple_pay','google_pay','link'].map(k=>[k,{display_preference:{value:walletOff?'off':'on'}}]))}]});
  if(url.includes('/webhook_endpoints'))return Response.json({has_more:false,data:[{livemode:true,status:'enabled',url:'https://ygvoice-contact.andyelft.workers.dev/api/donations/stripe/webhook',api_version:'2026-09-30.endive',enabled_events:STRIPE_TEST_EVENTS}]});
  assert.fail('No other provider operation permitted: '+url);
 };
 const request=()=>new Request('https://test/api/donations/preflight',{headers:{Origin:'https://ygvoice.org','CF-Connecting-IP':'192.0.2.2'}});
 let p=await (await productionDonationRequest(request(),f.env)).json();assert.equal(p.available,false);assert.equal(p.readyForActivationApproval,false);
 await productionDonationRequest(await signedProductionEvent({id:'evt_probe',livemode:false,api_version:'2026-09-30.endive'}),f.env);
 p=await (await productionDonationRequest(request(),f.env)).json();assert.equal(p.readyForActivationApproval,true);assert.equal(p.available,false);assert.equal(p.actualLiveEventObserved,false);assert.equal(p.signedWebhookProbeVerified,true);
 f.env.CENTRALIZED_STRIPE_LIVE_ENABLED='true';p=await (await productionDonationRequest(request(),f.env)).json();assert.equal(p.available,true);assert.deepEqual(p.methods,{card:['once','monthly']});
 walletOff=false;p=await (await productionDonationRequest(request(),f.env)).json();assert.equal(p.available,false);
 walletOff=true;f.env.STRIPE_WEBHOOK_SECRET='whsec_rotated';p=await (await productionDonationRequest(request(),f.env)).json();assert.equal(p.available,false);assert.equal(p.signedWebhookProbeVerified,false);
});

test('credential diagnostics recognize restricted live keys without replacing secrets or treating test keys as live',async()=>{
 const {stripeCredentialKind}=await import('../worker/centralized-stripe-production.mjs');
 for(const [value,kind] of [[undefined,'missing'],['sk_test_fixture','standard_test'],['rk_test_fixture','restricted_test'],['rk_live_fixture','restricted_live'],['sk_live_fixture','standard_live'],[' quoted key ','unrecognized']])assert.equal(stripeCredentialKind(value),kind);
 let calls=0;const env={STRIPE_SECRET_KEY:'rk_live_fixture',CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture'};
 const report=await productionPreflight(env,async(url,options)=>{calls++;assert.equal(options.headers.Authorization,'Bearer rk_live_fixture');if(options.method==='POST'){assert.equal(options.body,'mode=ygv_invalid_permission_probe');return Response.json({error:{type:'invalid_request_error',param:'mode'}},{status:400});}if(url.endsWith('/account'))return Response.json({id:'acct_fixture',charges_enabled:true,capabilities:{card_payments:'active'}});if(url.endsWith('/balance'))return Response.json({livemode:true});return Response.json({}, {status:403});});
 assert.equal(calls,5);assert.equal(report.credentialKind,'restricted_live');assert.equal(report.accountMatched,true);assert.equal(report.liveKeyVerified,true);assert.equal(report.available,false);
 assert.deepEqual(report.verificationErrors.map(x=>[x.check,x.reason]),[['payment_configuration','permission_denied'],['webhook_inventory','permission_denied']]);
 assert.ok(!JSON.stringify(report).includes('rk_live_fixture'));
 const paused=await productionPreflight({STRIPE_SECRET_KEY:'sk_test_fixture'},()=>assert.fail('test key must not call production API'));assert.equal(paused.credentialKind,'standard_test');assert.equal(paused.liveKeyVerified,false);
});

test('a dedicated centralized credential never replaces the existing legacy project credential',async()=>{
 const env={STRIPE_SECRET_KEY:'sk_test_existing_project',CENTRALIZED_STRIPE_SECRET_KEY:'rk_live_centralized_fixture',CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture'};
 const report=await productionPreflight(env,async(url,options)=>{assert.equal(options.headers.Authorization,'Bearer rk_live_centralized_fixture');if(options.method==='POST')return Response.json({error:{type:'invalid_request_error',param:'mode'}},{status:400});if(url.endsWith('/account'))return Response.json({id:'acct_fixture',charges_enabled:true,capabilities:{card_payments:'active'}});if(url.endsWith('/balance'))return Response.json({livemode:true});return Response.json({has_more:false,data:[]});});
 assert.equal(report.liveKeyVerified,true);assert.equal(report.credentialSource,'centralized_secret');assert.equal(env.STRIPE_SECRET_KEY,'sk_test_existing_project');assert.ok(!JSON.stringify(report).includes('rk_live_centralized_fixture'));
});
test('every server-registered project uses the same centralized native Checkout contract without new payment routes',async()=>{
 const {donationRegistry}=await import('../worker/donation-registry.mjs');
 for(const d of donationRegistry){const i=productionIntent({provider:'stripe',designationId:d.kind==='project'?d.causeId:d.id,...(d.kind==='project'?{projectId:d.id}:{}),amountCents:1000,frequency:'monthly',paymentMethod:'card',requestId});const p=productionCheckoutParams(i);assert.equal(p.get('mode'),'subscription');assert.equal(p.get('metadata[designation_id]'),d.id);assert.equal(p.get('subscription_data[metadata][designation_id]'),d.id);}
});

test('preflight preserves endpoint, HTTP status and sanitized Stripe diagnostics without exposing credentials',async()=>{
 const env={STRIPE_SECRET_KEY:'rk_live_private_fixture'},report=await productionPreflight(env,async(url,options)=>{assert.equal(options.redirect,'manual');return Response.json({error:{type:'invalid_request_error',code:'permission_denied',param:'account',message:'Denied for rk_live_private_fixture and rk_live_masked***123 and owner@example.org'}},{status:403,headers:{'Request-Id':'req_diagnosticfixture'}});});
 assert.equal(report.stripeRequests[0].endpoint,'https://api.stripe.com/v1/account');assert.equal(report.stripeRequests[0].httpStatus,403);assert.equal(report.stripeRequests[0].stripeRequestId,'req_diagnosticfixture');assert.equal(report.stripeRequests[0].stripeError.code,'permission_denied');
 assert.ok(!JSON.stringify(report).includes('rk_live_'));assert.ok(!JSON.stringify(report).includes('owner@example.org'));
});
test('a pre-response Worker failure is distinguished from a Stripe HTTP response',async()=>{
 const report=await productionPreflight({STRIPE_SECRET_KEY:'rk_live_fixture'},async()=>{throw new TypeError('Invalid redirect value. Use follow or manual.');});
 assert.equal(report.stripeRequests[0].httpStatus,null);assert.equal(report.stripeRequests[0].stripeRequestId,null);assert.equal(report.stripeRequests[0].workerOrNetworkError.name,'TypeError');assert.match(report.stripeRequests[0].workerOrNetworkError.message,/Invalid redirect/);
});

test('read-only confirmation requires stored identity, paid live Session and exact attribution',async()=>{
 const intent=productionIntent(input({amountCents:1000})),storage=store(),env={CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture',STRIPE_SECRET_KEY:'sk_live_fixture_only'};
 const request=()=>new Request('https://internal/donation/confirmation',{method:'POST',body:'{}'});
 assert.equal((await productionDonationDurable(request(),env,storage,()=>assert.fail('no lookup for unknown reference'))).status,404);
 await storage.put('central-attempt',{accountId:'acct_fixture',sessionId:'cs_live_fixture',fingerprint:JSON.stringify(intent)});
 const session={id:'cs_live_fixture',livemode:true,currency:'usd',amount_total:1000,mode:'payment',status:'complete',payment_status:'paid',metadata:Object.fromEntries([...productionCheckoutParams(intent)].filter(([k])=>k.startsWith('metadata[')).map(([k,v])=>[k.slice(9,-1),v])),customer_email:'private@example.com'};
 const send=async(url,options)=>{assert.ok(url.endsWith('/checkout/sessions/cs_live_fixture'));assert.equal(options.method,undefined);return Response.json(session);};
 const result=await(await productionDonationDurable(request(),env,storage,send)).json();assert.equal(result.paymentVerified,true);assert.equal(result.amountCents,1000);assert.equal(result.project,'Voices for Dignity');assert.ok(!JSON.stringify(result).includes('private@example.com'));
 session.payment_status='unpaid';assert.equal((await(await productionDonationDurable(request(),env,storage,send)).json()).paymentVerified,false);
 session.payment_status='paid';session.amount_total=999;await assert.rejects(()=>productionDonationDurable(request(),env,storage,send));
 assert.equal(productionCheckoutParams(intent).get('success_url'),'https://ygvoice.org/donation-thank-you.html?request_id='+requestId);
});

test('hosted Apple Pay and Google Pay require explicit opt-in; Link remains excluded without changing card Session creation',async()=>{
 const config={is_default:true,active:true,livemode:true,card:{available:true,display_preference:{value:'on'}},apple_pay:{available:true,display_preference:{value:'on'}},google_pay:{available:true,display_preference:{value:'on'}},link:{display_preference:{value:'off'}}};
 const env={STRIPE_SECRET_KEY:'sk_live_fixture_only',CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture'};
 const send=async url=>Response.json(url.endsWith('/account')?{id:'acct_fixture',charges_enabled:true,capabilities:{card_payments:'active'}}:url.endsWith('/balance')?{livemode:true}:{has_more:false,data:url.includes('/payment_method_configurations')?[config]:[]});
 assert.equal((await productionPreflight(env,send)).walletRestrictionsVerified,false);
 const enabled=await productionPreflight({...env,CENTRALIZED_STRIPE_WALLETS_ENABLED:'true'},send);assert.equal(enabled.walletRestrictionsVerified,true);assert.deepEqual(enabled.hostedWallets,{optedIn:true,applePay:true,googlePay:true});
 config.google_pay.available=false;const unavailable=await productionPreflight({...env,CENTRALIZED_STRIPE_WALLETS_ENABLED:'true'},send);assert.equal(unavailable.cardConfigurationVerified,true);assert.equal(unavailable.walletRestrictionsVerified,true);assert.equal(unavailable.hostedWallets.googlePay,false);
 config.link.display_preference.value='on';assert.equal((await productionPreflight({...env,CENTRALIZED_STRIPE_WALLETS_ENABLED:'true'},send)).walletRestrictionsVerified,false);
 const p=productionCheckoutParams(productionIntent(input()));assert.equal(p.get('payment_method_types[0]'),'card');assert.equal(p.get('payment_method_types[1]'),null);
});
