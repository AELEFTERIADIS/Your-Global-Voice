import test from 'node:test';
import assert from 'node:assert/strict';
import {generalCauseSupportNames,donationPurposeLabel} from '../worker/donation-registry.mjs';
import {donationIntent} from '../public/donation-intent.js';
import {productionIntent,productionCheckoutParams,productionDonationDurable} from '../worker/centralized-stripe-production.mjs';
const causes=['human-rights-dignity','humanitarian-assistance','animal-welfare','environmental-conservation'];
test('all four general support selections retain their canonical attribution in hosted Checkout and saved donation attempts',async()=>{
 for(const id of causes)for(const frequency of ['once','monthly']){
  const requestId=crypto.randomUUID(),request=donationIntent({purposeId:id,projectId:id,amountUSD:'10',frequency,paymentMethod:'card',requestId}),intent=productionIntent(request),params=productionCheckoutParams(intent);
  assert.equal(params.get('line_items[0][price_data][product_data][name]'),'Your Global Voice — '+generalCauseSupportNames[id]);assert.equal(donationPurposeLabel(id,{generalCauseSupport:true}),generalCauseSupportNames[id]);
  assert.equal(request.designationId,id);assert.equal(request.projectId,undefined);
  assert.equal(params.get('metadata[designation_id]'),id);assert.equal(params.get('metadata[cause_id]'),id);assert.equal(params.get('metadata[project_id]'),null);
  assert.equal(params.get((frequency==='monthly'?'subscription_data':'payment_intent_data')+'[metadata][designation_id]'),id);
  const records=new Map(),storage={get:async k=>records.get(k),put:async(k,v)=>records.set(k,structuredClone(v))};
  const metadata=Object.fromEntries([...params].filter(([k])=>k.startsWith('metadata[')).map(([k,v])=>[k.slice(9,-1),v]));
  const response=await productionDonationDurable(new Request('https://internal/donation/checkout',{method:'POST',body:JSON.stringify(intent)}),{CENTRALIZED_STRIPE_LIVE_ENABLED:'true',CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture',STRIPE_SECRET_KEY:'sk_live_fixture_only'},storage,async()=>Response.json({id:'cs_live_fixture',url:'https://checkout.stripe.com/c/pay/cs_live_fixture',livemode:true,status:'open',currency:'usd',amount_total:1000,mode:frequency==='monthly'?'subscription':'payment',metadata}));
  assert.equal(response.status,200);const saved=JSON.parse(records.get('central-attempt').fingerprint);assert.equal(saved.designationId,id);assert.equal(saved.causeId,id);assert.equal(saved.projectId,null);
  const confirmation=await productionDonationDurable(new Request('https://internal/donation/confirmation',{method:'POST',body:'{}'}),{CENTRALIZED_STRIPE_ACCOUNT_ID:'acct_fixture',STRIPE_SECRET_KEY:'sk_live_fixture_only'},storage,async()=>Response.json({id:'cs_live_fixture',livemode:true,status:'complete',payment_status:'paid',currency:'usd',amount_total:1000,mode:frequency==='monthly'?'subscription':'payment',metadata}));
  assert.equal(confirmation.status,200);const receipt=await confirmation.json();assert.equal(receipt.paymentVerified,true);assert.equal(receipt.purpose,generalCauseSupportNames[id]);assert.equal(receipt.project,null);
 }
});
