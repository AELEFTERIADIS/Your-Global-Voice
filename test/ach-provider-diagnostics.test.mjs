import test from 'node:test';import assert from 'node:assert/strict';import {diagnoseSandboxAch} from '../worker/centralized-stripe-test.mjs';import handler from '../worker/ledger-test.mjs';
function fixture(){
 const id='00000000-0000-4000-8000-000000000001',metadata={donation_id:id,designation_id:'animal-welfare',cause_id:'animal-welfare',project_id:'',frequency:'once'},row={id,designation_id:'animal-welfare',provider:'stripe',amount_cents:1000,checkout_reference:'cs_test_fixture'};
 const options={frequency:'once',payment_method:'ach'},session={id:'cs_test_fixture',livemode:false,amount_total:1000,currency:'usd',mode:'payment',metadata,status:'complete',payment_status:'unpaid',payment_method_types:['us_bank_account'],payment_intent:'pi_fixture'};
 const pi={id:'pi_fixture',livemode:false,amount:1000,amount_received:0,currency:'usd',metadata,status:'processing',payment_method:'pm_fixture',latest_charge:'ch_fixture'},pm={id:'pm_fixture',livemode:false,type:'us_bank_account',us_bank_account:{last4:'6789',account_holder_type:'individual'}},charge={id:'ch_fixture',livemode:false,payment_intent:'pi_fixture',amount:1000,currency:'usd',status:'pending',paid:false,payment_method_details:{type:'us_bank_account',us_bank_account:{bank_name:'PRIVATE BANK DETAIL'}}};
 const env={DONATION_TEST_MODE:'true',TEST_STRIPE_SECRET_KEY:'sk_test_fixture_only',STRIPE_EXPECTED_ACCOUNT_ID:'acct_fixture',DONATION_TEST_ADMIN_TOKEN:'fixture-admin-'.repeat(4),DONATION_DB:{prepare:sql=>{assert.match(sql,/^SELECT /);return {bind:()=>({first:async()=>sql.includes('donation_checkout_options')?options:row})};}}};
 const send=async(url,request)=>{assert.equal(request.method,undefined);const path=new URL(url).pathname;return Response.json(path.endsWith('/account')?{id:'acct_fixture'}:path.includes('/checkout/sessions/')?session:path.includes('/payment_intents/')?pi:path.includes('/payment_methods/')?pm:charge);};
 return {id,env,options,session,pi,pm,charge,send};
}
test('read-only sandbox diagnostic exposes actual ACH processing and bank method without bank details',async()=>{
 const f=fixture(),r=await diagnoseSandboxAch(f.env,f.id,f.send);assert.equal(r.diagnosticsVersion,'ach-provider-v1');assert.equal(r.summary.paymentIntentStatus,'processing');assert.equal(r.summary.paymentMethodType,'us_bank_account');assert.equal(r.summary.chargeMethodType,'us_bank_account');assert.equal(r.summary.amountReceivedCents,0);assert.equal(r.paymentCreated,false);assert.equal(r.configurationChanged,false);assert.doesNotMatch(JSON.stringify(r),/PRIVATE BANK DETAIL|6789|account_holder_type/);
 f.pi.status='succeeded';f.pi.amount_received=1000;f.charge.status='succeeded';f.charge.paid=true;const paid=await diagnoseSandboxAch(f.env,f.id,f.send);assert.equal(paid.summary.amountReceivedCents,1000);assert.equal(paid.charge.paid,true);
});
test('expired attempt without PaymentIntent is distinguished from pending or successful payment',async()=>{
 const f=fixture();f.session.status='expired';delete f.session.payment_intent;const r=await diagnoseSandboxAch(f.env,f.id,f.send);assert.equal(r.pi,null);assert.equal(r.charge,null);assert.equal(r.session.status,'expired');assert.equal(r.summary.amountReceivedCents,0);
});
test('ACH diagnostic rejects live mode, another account, wrong amount and non-ACH registry options',async()=>{
 const f=fixture();f.env.DONATION_TEST_MODE='false';await assert.rejects(()=>diagnoseSandboxAch(f.env,f.id,f.send));f.env.DONATION_TEST_MODE='true';f.env.STRIPE_EXPECTED_ACCOUNT_ID='acct_other';await assert.rejects(()=>diagnoseSandboxAch(f.env,f.id,f.send));f.env.STRIPE_EXPECTED_ACCOUNT_ID='acct_fixture';f.pi.amount=999;await assert.rejects(()=>diagnoseSandboxAch(f.env,f.id,f.send));f.pi.amount=1000;f.options.payment_method='card';await assert.rejects(()=>diagnoseSandboxAch(f.env,f.id,f.send));
});
test('existing sandbox admin authentication protects the new read-only ACH endpoint',async()=>{
 const f=fixture();assert.equal((await handler.fetch(new Request('https://test/test/stripe/ach-diagnostics',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({donationId:f.id})}),f.env)).status,403);
});

test('authenticated ACH route returns its provider response through the actual sandbox handler',async t=>{
 const f=fixture();t.mock.method(globalThis,'fetch',f.send);
 const request=new Request('https://test/test/stripe/ach-diagnostics',{method:'POST',headers:{Authorization:'Bearer '+f.env.DONATION_TEST_ADMIN_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({donationId:f.id})});
 const response=await handler.fetch(request,f.env);assert.equal(response.status,200);const value=await response.json();assert.equal(value.diagnosticsVersion,'ach-provider-v1');assert.equal(value.donationId,f.id);assert.equal(value.summary.paymentIntentStatus,'processing');assert.equal(value.summary.paymentMethodType,'us_bank_account');
});
