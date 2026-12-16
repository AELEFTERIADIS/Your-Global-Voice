import test from 'node:test';import assert from 'node:assert/strict';
import {diagnoseSandboxGooglePay} from '../worker/centralized-stripe-test.mjs';
function fixture(){
 const id='00000000-0000-4000-8000-000000000001',row={id,designation_id:'general-support',provider:'stripe',amount_cents:1000,checkout_reference:'cs_test_fixture'},metadata={donation_id:id,designation_id:'general-support',cause_id:'',project_id:'',frequency:'once'};
 const session={id:row.checkout_reference,livemode:false,amount_total:1000,currency:'usd',mode:'payment',metadata,status:'open',payment_status:'unpaid',payment_method_types:['card']};
 const config={id:'pmc_fixture',livemode:false,is_default:true,active:true,google_pay:{available:true,display_preference:{value:'on'}}};
 const pi={id:'pi_fixture',livemode:false,amount:1000,amount_received:1000,currency:'usd',metadata,latest_charge:'ch_fixture'},charge={id:'ch_fixture',livemode:false,amount:1000,currency:'usd',payment_intent:pi.id,payment_method_details:{card:{wallet:{type:'google_pay'}}}};
 const env={DONATION_TEST_MODE:'true',TEST_STRIPE_SECRET_KEY:'sk_test_fixture_only',STRIPE_EXPECTED_ACCOUNT_ID:'acct_fixture',DONATION_DB:{prepare:sql=>{assert.match(sql,/^SELECT /);return {bind:()=>({first:async()=>sql.includes('donation_checkout_options')?{frequency:'once'}:row})};}}};
 const send=async(url,options)=>{assert.equal(options.method,undefined);const path=new URL(url).pathname;return Response.json(path.endsWith('/account')?{id:'acct_fixture'}:path.includes('/checkout/sessions/')?session:path.endsWith('/payment_method_configurations')?{object:'list',has_more:false,data:[config]}:path.includes('/payment_intents/')?pi:charge);};
 return {id,env,session,config,pi,charge,send};
}
test('Google Pay diagnosis distinguishes eligible configuration, disabled preference and expired Session without writes',async()=>{
 const f=fixture();let r=await diagnoseSandboxGooglePay(f.env,f.id,f.send);assert.equal(r.reason,'eligible_browser_profile_check_required');assert.equal(r.browserEligibilityVerified,false);assert.equal(r.paymentCreated,false);assert.equal(r.configurationChanged,false);
 f.config.google_pay.display_preference.value='off';r=await diagnoseSandboxGooglePay(f.env,f.id,f.send);assert.equal(r.reason,'google_pay_not_enabled');
 f.session.status='expired';r=await diagnoseSandboxGooglePay(f.env,f.id,f.send);assert.equal(r.reason,'existing_session_expired');
});
test('Google Pay diagnosis identifies a settled Link/card fallback instead of falsely verifying Google Pay',async()=>{
 const f=fixture();f.session.status='complete';f.session.payment_status='paid';f.session.payment_intent=f.pi.id;f.charge.payment_method_details.card.wallet.type='link';
 let r=await diagnoseSandboxGooglePay(f.env,f.id,f.send);assert.equal(r.reason,'settled_without_google_pay');assert.equal(r.actualWallet,'link');
 f.charge.payment_method_details.card.wallet.type='google_pay';r=await diagnoseSandboxGooglePay(f.env,f.id,f.send);assert.equal(r.reason,'google_pay_payment_observed');
 f.charge.amount=999;await assert.rejects(()=>diagnoseSandboxGooglePay(f.env,f.id,f.send));
});
test('Google Pay diagnosis rejects mismatched sandbox accounts and live objects',async()=>{
 const f=fixture();f.env.STRIPE_EXPECTED_ACCOUNT_ID='acct_other';await assert.rejects(()=>diagnoseSandboxGooglePay(f.env,f.id,f.send));f.env.STRIPE_EXPECTED_ACCOUNT_ID='acct_fixture';f.session.livemode=true;await assert.rejects(()=>diagnoseSandboxGooglePay(f.env,f.id,f.send));
});
