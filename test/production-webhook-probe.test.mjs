import test from 'node:test';import assert from 'node:assert/strict';
import {probeProductionWebhook} from '../scripts/probe-production-webhook.mjs';import {verifyStripeSignature} from '../worker/stripe-verification.mjs';
const ready={accountId:'acct_1UPjs09zTn6gsqhi',liveCheckoutEnabled:false,verificationErrors:[],accountMatched:true,liveKeyVerified:true,checkoutPermissionProbePassed:true,cardCapabilityVerified:true,cardConfigurationVerified:true,walletRestrictionsVerified:true,webhookConfigured:true,webhookSecretPresent:true,signedWebhookProbeVerified:false,readyForActivationApproval:false,actualLiveEventObserved:false};
test('isolated probe signs the raw nonfinancial body, never sends the secret and rechecks live readiness',async()=>{
 const secret='whsec_fixture_probe_only',calls=[];let acknowledged=false;
 const result=await probeProductionWebhook({readSecret:async()=>secret,send:async(url,options)=>{
  calls.push({url,options});assert.equal(options.redirect,'manual');assert.equal(new URL(url).origin,'https://ygvoice-contact.andyelft.workers.dev');assert.ok(!JSON.stringify(options).includes(secret));
  if(url.endsWith('/preflight'))return Response.json({...ready,signedWebhookProbeVerified:acknowledged,readyForActivationApproval:acknowledged});
  assert.equal(url.endsWith('/stripe/webhook'),true);assert.equal(options.method,'POST');const body=JSON.parse(options.body);assert.equal(body.livemode,false);assert.equal(body.api_version,'2026-09-30.endive');await verifyStripeSignature(new TextEncoder().encode(options.body),options.headers['Stripe-Signature'],secret);acknowledged=true;return Response.json({received:true,ignoredTestEvent:true,paymentConfirmed:false});
 }});
 assert.equal(calls.length,3);assert.equal(result.readyForActivationApproval,true);assert.equal(result.liveCheckoutEnabled,false);assert.equal(result.paymentCreated,false);assert.equal(result.stripeOriginatedDeliveryVerified,false);
});
test('already verified proof skips secret input and never repeats the webhook probe',async()=>{
 let calls=0;const result=await probeProductionWebhook({readSecret:()=>assert.fail('No repeated secret prompt'),send:async()=>{calls++;return Response.json({...ready,signedWebhookProbeVerified:true,readyForActivationApproval:true});}});assert.equal(calls,1);assert.equal(result.probeAlreadyVerified,true);
});
test('unconfirmed account or failed acknowledgement cannot pass or modify existing settings',async()=>{
 await assert.rejects(probeProductionWebhook({readSecret:()=>assert.fail('No secret when account differs'),send:async()=>Response.json({...ready,accountId:'acct_wrong'})}),/prerequisites/);
 let calls=0;await assert.rejects(probeProductionWebhook({readSecret:async()=>'whsec_fixture_probe_only',send:async url=>{calls++;return url.endsWith('/preflight')?Response.json(ready):Response.json({message:'Not accepted'},{status:503});}}),/HTTP 503/);assert.equal(calls,2);
});
