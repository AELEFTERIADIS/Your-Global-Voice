import test from 'node:test';import assert from 'node:assert/strict';
import {verifiedDirectCardScenario} from '../scripts/card-scenario-retry-policy.mjs';
const auth={testMode:true,scenario:'3ds',diagnosticsVersion:1,verified:true,diagnostics:{wallet:null,cardLast4:'3220',paymentStatus:'succeeded',threeDSResult:'authenticated',amountReceivedCents:1000}};
const decline={testMode:true,scenario:'decline',diagnosticsVersion:1,verified:true,diagnostics:{wallet:null,cardLast4:'0002',paymentStatus:'requires_payment_method',amountReceivedCents:0,declineCode:'card_declined'}};
test('only provider-proven direct-card authentication and zero-received decline satisfy retries',()=>{
 assert.equal(verifiedDirectCardScenario(auth,'3ds'),true);assert.equal(verifiedDirectCardScenario(decline,'decline'),true);
 for(const sample of [auth,decline]){
  for(const patch of [{verified:false},{testMode:false},{diagnosticsVersion:0}])assert.equal(verifiedDirectCardScenario({...sample,...patch},sample.scenario),false);
  for(const patch of [{wallet:'link'},{wallet:'apple_pay'},{cardLast4:'4242'},{paymentStatus:'processing'}])assert.equal(verifiedDirectCardScenario({...sample,diagnostics:{...sample.diagnostics,...patch}},sample.scenario),false);
 }
 assert.equal(verifiedDirectCardScenario({...auth,diagnostics:{...auth.diagnostics,threeDSResult:'exempted'}},'3ds'),false);
 assert.equal(verifiedDirectCardScenario({...decline,diagnostics:{...decline.diagnostics,paymentStatus:'succeeded',amountReceivedCents:1000}},'decline'),false);
});
test('the reported Link/4242 settlements cannot pass either failed scenario',()=>{
 for(const scenario of ['3ds','decline'])assert.equal(verifiedDirectCardScenario({testMode:true,scenario,diagnosticsVersion:1,verified:false,diagnostics:{sessionStatus:'complete',paymentStatus:'succeeded',amountReceivedCents:1000,cardLast4:'4242',wallet:'link',threeDSResult:null,declineCode:null}},scenario),false);
});
