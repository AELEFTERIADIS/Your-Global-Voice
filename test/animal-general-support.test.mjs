import test from 'node:test';import assert from 'node:assert/strict';
import {animalSupportAreas} from '../public/animal-general-support-options.js';import {donationIntent} from '../public/donation-intent.js';
import {productionIntent,productionMetadata,productionCheckoutParams,productionDonationDurable,productionDonationRequest} from '../worker/centralized-stripe-production.mjs';
const store=()=>{const records=new Map();return{get:async k=>records.get(k),put:async(k,v)=>records.set(k,structuredClone(v))};};
test('animal support preferences retain the existing general designation through once/monthly checkout and verified confirmation',async()=>{
 for(const area of animalSupportAreas)for(const frequency of ['once','monthly']){
  const input=donationIntent({purposeId:'animal-welfare',projectId:'animal-welfare',supportAreaId:area.id,amountUSD:'25',frequency,paymentMethod:'card',requestId:crypto.randomUUID()}),intent=productionIntent(input),metadata=productionMetadata(intent),params=productionCheckoutParams(intent);
  assert.equal(input.designationId,'animal-welfare');assert.equal(input.projectId,undefined);assert.equal(intent.projectId,null);assert.equal(metadata.designation_id,'animal-welfare');assert.equal(metadata.support_area_id,area.id);assert.equal(metadata.support_purpose,area.name);assert.equal(params.get('metadata[support_purpose]'),area.name);assert(params.get('line_items[0][price_data][product_data][name]').endsWith(area.name));
  for(const method of ['card','ach']){const p=productionCheckoutParams(productionIntent({...input,paymentMethod:method}));assert.equal(p.get('payment_method_types[0]'),method==='ach'?'us_bank_account':'card');assert.equal(p.get('metadata[support_area_id]'),area.id);}
  const records=store(),env={CENTRALIZED_STRIPE_LIVE_ENABLED:'true',CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture',STRIPE_SECRET_KEY:'sk_live_fixture_only'},session={id:'cs_live_fixture',url:'https://checkout.stripe.com/c/pay/cs_live_fixture',livemode:true,status:'open',currency:'usd',amount_total:2500,mode:frequency==='monthly'?'subscription':'payment',metadata};
  assert.equal((await productionDonationDurable(new Request('https://internal/donation/checkout',{method:'POST',body:JSON.stringify(intent)}),env,records,async()=>Response.json(session))).status,200);
  const saved=JSON.parse((await records.get('central-attempt')).fingerprint);assert.equal(saved.designationId,'animal-welfare');assert.equal(saved.supportAreaId,area.id);
  const response=await productionDonationDurable(new Request('https://internal/donation/confirmation',{method:'POST',body:'{}'}),env,records,async()=>Response.json({...session,status:'complete',payment_status:'paid'}));const receipt=await response.json();assert.equal(receipt.paymentVerified,true);assert.equal(receipt.project,null);assert.equal(receipt.supportPurpose,area.name);
 }
});
test('unrecognized areas and unrelated cause/project combinations cannot acquire animal support metadata',()=>{
 const base={provider:'stripe',designationId:'animal-welfare',amountCents:2500,frequency:'once',paymentMethod:'card',requestId:crypto.randomUUID()};
 assert.throws(()=>productionIntent({...base,supportAreaId:'unregistered'}));assert.throws(()=>productionIntent({...base,designationId:'human-rights-dignity',supportAreaId:'food-water'}));assert.throws(()=>productionIntent({...base,projectId:'stray-food-nutrition',supportAreaId:'food-water'}));
 assert.equal(productionIntent(base).supportAreaId,undefined);assert.equal(productionMetadata(productionIntent(base)).support_purpose,undefined);
});
test('signed authoritative animal general event retains area metadata without changing financial designation',async t=>{
 const intent=productionIntent({provider:'stripe',designationId:'animal-welfare',supportAreaId:'wildlife-protection',amountCents:2500,frequency:'once',paymentMethod:'card',requestId:crypto.randomUUID()}),metadata=productionMetadata(intent),stores=new Map(),env={STRIPE_SECRET_KEY:'sk_live_fixture_only',STRIPE_WEBHOOK_SECRET:'whsec_fixture_only',CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture'};
 env.CONTACT_LIMITS={idFromName:n=>n,get:name=>({fetch:async req=>{if(!stores.has(name))stores.set(name,store());return productionDonationDurable(req,env,stores.get(name));}})};
 const originalFetch=globalThis.fetch;t.after(()=>globalThis.fetch=originalFetch);globalThis.fetch=async url=>{assert.equal(url,'https://api.stripe.com/v1/checkout/sessions/cs_live_fixture');return Response.json({id:'cs_live_fixture',livemode:true,metadata,currency:'usd',amount_total:2500,payment_status:'paid',status:'complete'});};
 const event={id:'evt_animalgeneralfixture',type:'checkout.session.completed',api_version:'2026-09-30.endive',livemode:true,data:{object:{id:'cs_live_fixture'}}},raw=JSON.stringify(event),timestamp=Math.floor(Date.now()/1000),key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.STRIPE_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']),mac=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(timestamp+'.'+raw))).toString('hex');
 assert.equal((await productionDonationRequest(new Request('https://local/api/donations/stripe/webhook',{method:'POST',headers:{'Stripe-Signature':'t='+timestamp+',v1='+mac},body:raw}),env)).status,200);
 const saved=await stores.get('central-donation:event:evt_animalgeneralfixture').get('central-event');assert.equal(saved.designationId,'animal-welfare');assert.equal(saved.supportAreaId,'wildlife-protection');assert.equal(saved.supportPurpose,'Wildlife Protection');
});
