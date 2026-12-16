import test from 'node:test';import assert from 'node:assert/strict';import {classifyAch} from '../scripts/verify-google-and-ach.mjs';
test('ACH requires actual bank method, exact received amount, signed event and unique settled donation',()=>{
 const e={settled:true,settledGifts:1,uniquePayments:1,signedEvents:1},p={verified:true,paymentMethodType:'us_bank_account',amountCents:1000,currency:'usd',amountReceivedCents:1000,paymentIntentStatus:'succeeded'};
 assert.equal(classifyAch(e,p,1000).verified,true);
 for(const change of [{paymentMethodType:'card'},{amountReceivedCents:0},{amountCents:999},{currency:'eur'},{verified:false}])assert.equal(classifyAch(e,{...p,...change},1000).verified,false);
 assert.equal(classifyAch({...e,signedEvents:0},p,1000).verified,false);assert.equal(classifyAch({...e,uniquePayments:2},p,1000).verified,false);
});
test('ACH processing, bank verification and missing provider access cannot pass settlement',()=>{
 const e={settled:false},p={verified:true,paymentMethodType:'us_bank_account',amountCents:1000,currency:'usd',amountReceivedCents:0,paymentIntentStatus:'processing'};
 assert.deepEqual(classifyAch(e,p,1000),{verified:false,status:'processing_not_settled',paymentMethodVerified:true,providerAmountVerified:true});
 assert.equal(classifyAch(e,{...p,paymentIntentStatus:'requires_action'},1000).status,'awaiting_bank_verification');assert.equal(classifyAch({settled:true},null,1000).verified,false);
});
