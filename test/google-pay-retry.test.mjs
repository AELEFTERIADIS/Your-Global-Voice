import test from 'node:test';import assert from 'node:assert/strict';import {googleRetryRequest,googleRetryVerified} from '../scripts/retry-google-pay.mjs';
test('Google retry uses one separately persisted identity and the existing centralized card sandbox path',()=>{
 const id='00000000-0000-4000-8000-000000000001';assert.deepEqual(googleRetryRequest(id),{provider:'stripe',designationId:'general-support',amountCents:1000,frequency:'once',paymentMethod:'card',requestId:id});assert.throws(()=>googleRetryRequest('invalid'));
});
test('Google retry requires signed unique settlement and actual Google Pay, never Apple Pay or Link',()=>{
 const e={settled:true,settledGifts:1,uniquePayments:1,signedEvents:1},w={testMode:true,verified:true,actualWallet:'google_pay'};assert.equal(googleRetryVerified(e,w),true);
 for(const actualWallet of ['apple_pay','link',null])assert.equal(googleRetryVerified(e,{...w,actualWallet}),false);
 assert.equal(googleRetryVerified({...e,signedEvents:0},w),false);assert.equal(googleRetryVerified({...e,settled:false},w),false);assert.equal(googleRetryVerified({...e,uniquePayments:2},w),false);assert.equal(googleRetryVerified(e,{...w,testMode:false}),false);
});

import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {retryGooglePay} from '../scripts/retry-google-pay.mjs';
test('full isolated retry opens Chrome once, reuses its saved Session and leaves all original evidence byte-identical',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'ygv-google-retry-test-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const originalId='00000000-0000-4000-8000-000000000001',retryId='00000000-0000-4000-8000-000000000002',runId='d27fceb5-52fe-4989-b13f-81337c4b75dc';
 const original=JSON.stringify({runId,cases:{'google-pay':{session:{donationId:originalId}},'apple-pay':{walletVerified:true},'card-3ds':{authenticationVerified:true},'card-decline':{declineVerified:true}}});
 await writeFile(join(dir,'active-run.json'),original);const token=join(dir,'token');await writeFile(token,'fixture-admin-token-'.repeat(4),{mode:0o600});let created=0,opened=0,paid=false;
 const send=async(url,options)=>{
  const path=new URL(url).pathname,body=JSON.parse(options.body);assert.equal(new URL(url).origin,'https://ygvoice-donations-test.andyelft.workers.dev');
  if(path.endsWith('/google-pay-diagnostics'))return Response.json({testMode:true,accountMatched:true,configuration:{googlePayAvailable:true,googlePayPreference:'on'},sessionStatus:body.donationId===originalId?'complete':paid?'complete':'open'});
  if(path==='/test/donations'){created++;assert.notEqual(body.requestId,originalId);return Response.json({testMode:true,donationId:retryId,checkoutReference:'cs_test_fixture',approvalURL:'https://checkout.stripe.com/c/pay/cs_test_fixture'});}
  if(path.endsWith('/report')){assert.equal(body.donationId,retryId);return Response.json({testMode:true,source:'existing_test_ledger',donation:{id:retryId,designation_id:'general-support',amount_cents:1000,currency:'USD',status:paid?'completed':'pending'},options:{frequency:'once',payment_method:'card'},gifts:[{id:retryId,designation_id:'general-support',amount_cents:1000,currency:'USD',status:paid?'completed':'pending',payment_intent_id:paid?'pi_fixture':null}],events:paid?[{provider_event_id:'evt_fixture',event_type:'checkout.session.completed',donation_id:retryId}]:[]});}
  assert.ok(path.endsWith('/wallet-evidence'));assert.equal(body.donationId,retryId);return Response.json({testMode:true,verified:true,actualWallet:'google_pay'});
 };
 const dependencies={directory:dir,operatorTokenFile:token,send,platform:'darwin',openChrome:url=>{assert.equal(url,'https://checkout.stripe.com/c/pay/cs_test_fixture');opened++;paid=true;},sleep:async()=>{}};
 await retryGooglePay([],dependencies);await retryGooglePay([],dependencies);assert.equal(created,1);assert.equal(opened,1);assert.equal(await readFile(join(dir,'active-run.json'),'utf8'),original);const report=JSON.parse(await readFile(join(dir,'google-pay-isolated-report.json'),'utf8'));assert.equal(report.googlePayVerified,true);assert.equal(report.originalRunFileUnchanged,true);
});
