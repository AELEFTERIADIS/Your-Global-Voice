import test from 'node:test';import assert from 'node:assert/strict';import {centralizedPayPalReadiness,centralizedPayPalDurable,centralizedPayPalWebhook} from '../worker/centralized-paypal-production.mjs';
const id='00000000-0000-4000-8000-000000000001',intent={designationId:'general-support',kind:'general',causeId:null,projectId:null,amountCents:1000,frequency:'once',requestId:id};let serial=0;
function fixture(){
 const data=new Map(),storage={get:async k=>data.get(k),put:async(k,v)=>data.set(k,structuredClone(v))};
 const env={CENTRALIZED_PAYPAL_LIVE_ENABLED:'true',CENTRALIZED_PAYPAL_MERCHANT_ID:'MERCHANT1234567',PAYPAL_CENTRALIZED_WEBHOOK_ID:'WEBHOOK123456789',PAYPAL_CLIENT_ID:'test'+(++serial),PAYPAL_CLIENT_SECRET:'test'};let created=0,captured=0,signature='SUCCESS';
 const capture={id:'CAPTURE123456789',status:'COMPLETED',amount:{currency_code:'USD',value:'10.00'},supplementary_data:{related_ids:{order_id:'AAAAAAAAAAAAAAA'}}};
 const order={id:'AAAAAAAAAAAAAAA',status:'CREATED',payer:{email_address:'private@example.com'},purchase_units:[{reference_id:'general-support',custom_id:id,amount:{currency_code:'USD',value:'10.00'},payee:{merchant_id:env.CENTRALIZED_PAYPAL_MERCHANT_ID}}],links:[{rel:'payer-action',href:'https://www.paypal.com/checkoutnow?token=AAAAAAAAAAAAAAA'}]};
 const send=async(url,options={})=>{
  assert.equal(new URL(url).origin,'https://api-m.paypal.com');assert.equal(options.redirect,options.method==='POST'&&url.endsWith('/token')?undefined:'manual');const path=new URL(url).pathname;
  if(path.endsWith('/token'))return Response.json({access_token:'fixture-token',expires_in:3600});
  if(path.endsWith('/notifications/webhooks'))return Response.json({webhooks:[{id:env.PAYPAL_CENTRALIZED_WEBHOOK_ID,url:'https://ygvoice-contact.andyelft.workers.dev/api/donations/paypal/webhook',event_types:['PAYMENT.CAPTURE.COMPLETED','PAYMENT.CAPTURE.DENIED','PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED'].map(name=>({name}))}]});
  if(path.endsWith('/verify-webhook-signature'))return Response.json({verification_status:signature});
  if(path==='/v2/checkout/orders'&&options.method==='POST'){created++;const body=JSON.parse(options.body);assert.equal(body.purchase_units[0].custom_id,id);assert.equal(body.purchase_units[0].amount.value,'10.00');assert.ok(body.payment_source.paypal.experience_context.return_url.includes('provider=paypal'));return Response.json(order);}
  if(path.endsWith('/capture')){assert.equal(order.status,'APPROVED');captured++;order.status='COMPLETED';order.purchase_units[0].payments={captures:[capture]};return Response.json(order);}
  if(path.includes('/payments/captures/'))return Response.json(capture);
  assert.ok(path.endsWith('/checkout/orders/'+order.id));return Response.json(order);
 };
 const req=(action,value={})=>new Request('https://internal/central-paypal/'+action,{method:'POST',body:JSON.stringify(value)});
 env.CONTACT_LIMITS={idFromName:n=>n,get:()=>({fetch:r=>centralizedPayPalDurable(r,env,storage,send)})};
 return {env,storage,data,send,req,order,capture,get created(){return created;},get captured(){return captured;},set signature(v){signature=v;}};
}
function event(cert='https://api.paypal.com/v1/notifications/certs/CERT-fixture'){
 return new Request('https://test/api/donations/paypal/webhook',{method:'POST',headers:{'paypal-cert-url':cert,'paypal-auth-algo':'SHA256withRSA','paypal-transmission-id':'fixture-transmission','paypal-transmission-sig':'fixture-signature','paypal-transmission-time':'2026-11-01T00:00:00Z'},body:JSON.stringify({id:'WH-FIXTURE-ONE',event_type:'PAYMENT.CAPTURE.COMPLETED',resource:{id:'CAPTURE123456789',amount:{currency_code:'USD',value:'99999.00'}}})});
}
test('centralized PayPal remains OFF by default and rejects monthly without native provider calls',async()=>{
 const f=fixture();delete f.env.CENTRALIZED_PAYPAL_LIVE_ENABLED;assert.equal((await centralizedPayPalReadiness(f.env,()=>assert.fail('default OFF'))).available,false);assert.equal((await centralizedPayPalDurable(f.req('checkout',intent),f.env,f.storage,()=>assert.fail('default OFF'))).status,503);
 f.env.CENTRALIZED_PAYPAL_LIVE_ENABLED='true';assert.equal((await centralizedPayPalDurable(f.req('checkout',{...intent,frequency:'monthly'}),f.env,f.storage,()=>assert.fail('monthly unsupported'))).status,503);
});
test('one-time native checkout is idempotent, captures only after approval and confirms only signed canonical capture',async()=>{
 const f=fixture();assert.equal((await centralizedPayPalReadiness(f.env,f.send)).available,true);
 assert.equal((await centralizedPayPalDurable(f.req('checkout',intent),f.env,f.storage,f.send)).status,200);assert.equal((await centralizedPayPalDurable(f.req('checkout',intent),f.env,f.storage,f.send)).status,200);assert.equal(f.created,1);
 assert.equal((await centralizedPayPalDurable(f.req('checkout',{...intent,amountCents:1100}),f.env,f.storage,f.send)).status,409);
 assert.equal((await(await centralizedPayPalDurable(f.req('confirmation'),f.env,f.storage,f.send)).json()).paymentVerified,false);assert.equal(f.captured,0);
 f.order.status='APPROVED';assert.equal((await(await centralizedPayPalDurable(f.req('confirmation'),f.env,f.storage,f.send)).json()).status,'processing');assert.equal(f.captured,1);
 f.signature='FAILURE';assert.equal((await centralizedPayPalWebhook(event(),f.env,f.send)).status,400);
 f.signature='SUCCESS';assert.equal((await centralizedPayPalWebhook(event(),f.env,f.send)).status,200);assert.equal((await(await centralizedPayPalWebhook(event(),f.env,f.send)).json()).duplicate,true);
 const result=await(await centralizedPayPalDurable(f.req('confirmation'),f.env,f.storage,f.send)).json();assert.equal(result.paymentVerified,true);assert.equal(result.amountCents,1000);assert.equal(f.captured,1);assert.doesNotMatch(JSON.stringify(result),/private@example.com/);
});
test('recipient mismatch, forged certificate destination and changed capture amounts cannot confirm payment',async()=>{
 const f=fixture();f.order.purchase_units[0].payee.merchant_id='OTHER123456789';await assert.rejects(()=>centralizedPayPalDurable(f.req('checkout',intent),f.env,f.storage,f.send));
 const g=fixture();await centralizedPayPalDurable(g.req('checkout',intent),g.env,g.storage,g.send);g.order.status='APPROVED';await centralizedPayPalDurable(g.req('confirmation'),g.env,g.storage,g.send);g.capture.amount.value='9.99';assert.equal((await centralizedPayPalWebhook(event(),g.env,g.send)).status,503);
 assert.equal((await centralizedPayPalWebhook(event('https://evil.example/cert'),g.env,()=>assert.fail('untrusted certificate'))).status,503);
});
test('monthly native subscription remains separate from cards, idempotent and unconfirmed until signed canonical payment',async()=>{
 const f=fixture();f.env.CENTRALIZED_PAYPAL_MONTHLY_ENABLED='true';let sub,created=0;const plan={id:'P-AAAAAAAAAAAAAAA',product_id:'PROD-FIXTURE',status:'ACTIVE',billing_cycles:[{tenure_type:'REGULAR',sequence:1,total_cycles:0,frequency:{interval_unit:'MONTH',interval_count:1},pricing_scheme:{fixed_price:{currency_code:'USD',value:'10.00'}}}]},transactions=[];
 const send=async(url,options={})=>{const p=new URL(url).pathname;if(p==='/v1/billing/subscriptions'&&options.method==='POST'){created++;sub={id:'I-AAAAAAAAAAAA',custom_id:id,plan_id:plan.id,status:'APPROVAL_PENDING',create_time:new Date().toISOString(),links:[{rel:'approve',href:'https://www.paypal.com/webapps/billing/subscriptions?ba_token=fixture'}]};return Response.json({id:sub.id,status:sub.status,links:sub.links});}if(p.endsWith('/transactions'))return Response.json({transactions});if(p==='/v1/billing/subscriptions/'+sub?.id)return Response.json(sub);if(p==='/v1/billing/plans/'+plan.id)return Response.json(plan);return f.send(url,options);};
 f.env.CONTACT_LIMITS={idFromName:n=>n,get:n=>({fetch:r=>n.includes('catalog:')?Response.json(plan):centralizedPayPalDurable(r,f.env,f.storage,send)})};
 const monthly={...intent,frequency:'monthly'};assert.equal((await centralizedPayPalDurable(f.req('checkout',monthly),f.env,f.storage,send)).status,200);await centralizedPayPalDurable(f.req('checkout',monthly),f.env,f.storage,send);assert.equal(created,1);
 assert.equal((await(await centralizedPayPalDurable(f.req('confirmation'),f.env,f.storage,send)).json()).paymentVerified,false);sub.status='ACTIVE';transactions.push({id:'SALE-MONTHLY',time:new Date().toISOString(),status:'COMPLETED',amount_with_breakdown:{gross_amount:{currency_code:'USD',value:'10.0'}}});
 assert.equal((await(await centralizedPayPalDurable(f.req('confirmation'),f.env,f.storage,send)).json()).paymentVerified,false);
 const request=()=>new Request('https://test/api/donations/paypal/webhook',{method:'POST',headers:{'paypal-cert-url':'https://api.paypal.com/v1/notifications/certs/CERT-fixture','paypal-auth-algo':'SHA256withRSA','paypal-transmission-id':'fixture','paypal-transmission-sig':'fixture','paypal-transmission-time':new Date().toISOString()},body:JSON.stringify({id:'WH-MONTHLY-SIGNED',event_type:'PAYMENT.SALE.COMPLETED',create_time:new Date().toISOString(),resource:{id:'SALE-MONTHLY',billing_agreement_id:sub.id}})});
 f.signature='FAILURE';assert.equal((await centralizedPayPalWebhook(request(),f.env,send)).status,400);f.signature='SUCCESS';assert.equal((await centralizedPayPalWebhook(request(),f.env,send)).status,200);assert.equal((await(await centralizedPayPalWebhook(request(),f.env,send)).json()).duplicate,true);
 const paid=await(await centralizedPayPalDurable(f.req('confirmation'),f.env,f.storage,send)).json();assert.equal(paid.paymentVerified,true);assert.equal(paid.frequency,'monthly');assert.equal(paid.amountCents,1000);transactions[0].status='REFUNDED';assert.equal((await(await centralizedPayPalDurable(f.req('confirmation'),f.env,f.storage,send)).json()).paymentVerified,false);
});

test('failed proof persistence never marks an event consumed before a successful retry',async()=>{
 const f=fixture();await centralizedPayPalDurable(f.req('checkout',intent),f.env,f.storage,f.send);f.order.status='APPROVED';await centralizedPayPalDurable(f.req('confirmation'),f.env,f.storage,f.send);
 const put=f.storage.put;let fail=true;f.storage.put=async(key,value)=>{if(fail&&key==='central-paypal-attempt'&&value.signedCaptureId){fail=false;throw Error('Fixture storage interruption');}return put(key,value);};
 assert.equal((await centralizedPayPalWebhook(event(),f.env,f.send)).status,503);assert.equal(f.data.has('central-paypal-event:WH-FIXTURE-ONE'),false);assert.equal((await centralizedPayPalWebhook(event(),f.env,f.send)).status,200);assert.equal((await(await centralizedPayPalDurable(f.req('confirmation'),f.env,f.storage,f.send)).json()).paymentVerified,true);assert.equal(f.captured,1);
});

test('read-only inspection verifies optional configuration without enabling PayPal',async()=>{
 const f=fixture();delete f.env.CENTRALIZED_PAYPAL_LIVE_ENABLED;delete f.env.CENTRALIZED_PAYPAL_MONTHLY_ENABLED;
 const {subscriptionEvents}=await import('../worker/paypal-subscriptions-native.mjs');const send=async(url,options={})=>{if(url.includes('/v1/billing/plans?')){assert.equal(options.method,undefined);return Response.json({plans:[]});}if(url.endsWith('/notifications/webhooks'))return Response.json({webhooks:[{id:f.env.PAYPAL_CENTRALIZED_WEBHOOK_ID,url:'https://ygvoice-contact.andyelft.workers.dev/api/donations/paypal/webhook',event_types:['PAYMENT.CAPTURE.COMPLETED','PAYMENT.CAPTURE.DENIED','PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED',...subscriptionEvents].map(name=>({name}))}]});return f.send(url,options);};
 const result=await centralizedPayPalReadiness(f.env,send,{inspectDisabled:true});assert.equal(result.configurationReady,true);assert.equal(result.monthlyConfigurationReady,true);assert.equal(result.available,false);assert.deepEqual(result.frequency,['once']);assert.equal(f.created,0);
});
