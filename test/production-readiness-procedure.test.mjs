import test from 'node:test';import assert from 'node:assert/strict';
import {runProductionProcedure} from '../scripts/complete-production-readiness.mjs';
import {pendingProductionActions} from '../scripts/production-readiness-policy.mjs';
function ready(){return {liveCheckoutEnabled:false,credentialKind:'standard_live',verificationErrors:[],accountId:'acct_owner',accountMatched:true,liveKeyVerified:true,checkoutPermissionProbePassed:true,cardCapabilityVerified:true,cardConfigurationVerified:true,walletRestrictionsVerified:true,webhookConfigured:true,webhookSecretPresent:true,signedWebhookProbeVerified:true,readyForActivationApproval:true};}
test('a ready resumed procedure skips all credentials/settings/prompts and never activates',async()=>{
 let artifact=0,saved;const forbidden=()=>assert.fail('Completed phase repeated');
 const result=await runProductionProcedure({stage:async()=>ready(),refresh:forbidden,secret:forbidden,putSecret:forbidden,dashboard:forbidden,confirmAccount:forbidden,probe:forbidden,prepareRelease:async()=>{artifact++;return {sourceCommit:'reviewed-commit',path:'/private/artifact'};},save:async x=>saved=x});
 assert.equal(result.readyForActivationApproval,true);assert.equal(result.activationPerformed,false);assert.equal(result.websitePublished,false);assert.equal(artifact,1);assert.equal(saved,result);
});
test('one procedure performs only missing owner steps, preserving the old project secret and all sandbox tests',async()=>{
 let report={...ready(),credentialKind:'standard_test',accountMatched:false,cardConfigurationVerified:false,walletRestrictionsVerified:false,webhookConfigured:false,webhookSecretPresent:false,signedWebhookProbeVerified:false,readyForActivationApproval:false};const calls=[];let secrets=0,saved;
 const recompute=()=>{report.readyForActivationApproval=report.credentialKind==='standard_live'&&report.accountMatched&&report.webhookConfigured&&report.webhookSecretPresent&&report.signedWebhookProbeVerified;return {...report};};
 const result=await runProductionProcedure({
  stage:async options=>{calls.push(['stage',options]);if(options?.accountId)report.accountMatched=true;return recompute();},refresh:async()=>recompute(),
  secret:async()=>++secrets===1?'sk_live_fixture_only':'whsec_fixture_only',
  putSecret:async(name)=>{calls.push(['secret',name]);if(name==='CENTRALIZED_STRIPE_SECRET_KEY')report.credentialKind='standard_live';else if(name==='STRIPE_WEBHOOK_SECRET')report.webhookSecretPresent=true;else assert.fail('Legacy secret must not be changed');},
  confirmAccount:async id=>{calls.push(['confirm',id]);return id;},dashboard:async info=>{calls.push(['dashboard',info.kind]);report.cardConfigurationVerified=true;report.walletRestrictionsVerified=true;report.webhookConfigured=true;return true;},
  probe:async()=>{calls.push(['probe']);report.signedWebhookProbeVerified=true;return true;},confirmWebhookUpdate:()=>assert.fail('Working secret not to be replaced'),prepareRelease:async()=>{calls.push(['artifact']);return {sourceCommit:'reviewed-commit',path:'/private/artifact'};},save:async x=>saved=x
 });
 assert.equal(result.readyForActivationApproval,true);assert.equal(result.activationPerformed,false);assert.equal(result.completedPaymentTestsRepeated,false);assert.equal(calls.filter(x=>x[0]==='dashboard').length,1);assert.equal(calls.some(x=>x[1]==='STRIPE_SECRET_KEY'),false);assert.ok(!JSON.stringify(saved).includes('fixture_only'));
});
test('cancelled owner confirmation and transient provider failures preserve configuration and do not claim readiness',async()=>{
 let saved;const forbidden=()=>assert.fail('No mutation allowed');
 const result=await runProductionProcedure({stage:async()=>({...ready(),accountMatched:false}),confirmAccount:async()=>'',putSecret:forbidden,prepareRelease:forbidden,save:async x=>saved=x});assert.equal(result.readyForActivationApproval,false);assert.equal(result.activationPerformed,false);assert.deepEqual(saved.remainingActions,['confirm_receiving_account']);
 assert.deepEqual(pendingProductionActions({...ready(),verificationErrors:[{check:'account_identity',reason:'provider_or_network_error'}]}),['service_verification']);
 assert.throws(()=>pendingProductionActions({...ready(),liveCheckoutEnabled:true}));
});
test('an artifact failure cannot produce an activation-ready report even when provider checks pass',async()=>{
 const result=await runProductionProcedure({stage:async()=>ready(),prepareRelease:async()=>{throw Error('local artifact unavailable');},save:async()=>{}});assert.equal(result.readyForActivationApproval,false);assert.equal(result.activationPerformed,false);assert.ok(result.stoppedReason);
});

test('a mismatched existing webhook secret is preserved unless its owner authorizes alignment',async()=>{
 let saved,puts=0;const report={...ready(),signedWebhookProbeVerified:false,readyForActivationApproval:false};
 const result=await runProductionProcedure({stage:async()=>report,secret:async()=>'whsec_fixture_only',probe:async()=>false,confirmWebhookUpdate:async()=>false,putSecret:async()=>puts++,prepareRelease:()=>assert.fail('no ready artifact'),save:async x=>saved=x});
 assert.equal(puts,0);assert.equal(result.readyForActivationApproval,false);assert.deepEqual(result.remainingActions,['webhook_signature_probe']);assert.ok(!JSON.stringify(saved).includes('whsec_fixture_only'));
});
test('provider failures do not trigger credential replacement, dashboard changes or live activation',async()=>{
 const forbidden=()=>assert.fail('No owner mutation needed for transient service errors');
 const result=await runProductionProcedure({stage:async()=>({...ready(),verificationErrors:[{check:'account_identity',reason:'provider_or_network_error'}]}),secret:forbidden,putSecret:forbidden,dashboard:forbidden,prepareRelease:forbidden,save:async()=>{}});
 assert.equal(result.readyForActivationApproval,false);assert.deepEqual(result.remainingActions,['service_verification']);
});

test('owner can correct a wrong receiving account within the same procedure without overwriting the legacy key',async()=>{
 let report={...ready(),accountId:'acct_other',accountMatched:false},confirmations=0;const writes=[];
 const result=await runProductionProcedure({stage:async options=>{if(options?.accountId){assert.equal(options.accountId,'acct_owner');report.accountMatched=true;}return {...report};},refresh:async()=>({...report}),
 confirmAccount:async id=>++confirmations===1?'KEY':id,secret:async()=>'sk_live_correct_fixture',putSecret:async name=>{writes.push(name);report.accountId='acct_owner';},prepareRelease:async()=>({sourceCommit:'reviewed-commit',path:'/private/artifact'}),save:async()=>{}});
 assert.equal(result.readyForActivationApproval,true);assert.deepEqual(writes,['CENTRALIZED_STRIPE_SECRET_KEY']);assert.equal(result.activationPerformed,false);
});

test('service failures identify the exact pre-response Worker error instead of a generic configuration warning',async()=>{
 const failure={method:'GET',endpoint:'https://api.stripe.com/v1/account',httpStatus:null,stripeRequestId:null,workerOrNetworkError:{name:'TypeError',message:'Invalid redirect value.'}};
 const result=await runProductionProcedure({stage:async()=>({...ready(),verificationErrors:[{check:'account_identity',reason:'provider_or_network_error'}],stripeRequests:[failure]}),save:async()=>{}});
 assert.match(result.stoppedReason,/GET https:\/\/api.stripe.com\/v1\/account/);assert.match(result.stoppedReason,/before an HTTP response/);assert.match(result.stoppedReason,/Invalid redirect value/);assert.equal(result.readyForActivationApproval,false);
});
