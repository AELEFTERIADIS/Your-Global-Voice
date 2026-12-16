import test from 'node:test';import assert from 'node:assert/strict';import {expiredAchIsSafe,settledAchIsVerified} from '../scripts/retry-ach.mjs';
test('expired ACH cannot be replaced while processing, successful, authorized or missing its signed expiry',()=>{
 const s={status:'expired',payment_status:'unpaid'},e={settled:false};assert.equal(expiredAchIsSafe(s,null,null,e,true),true);
 for(const status of ['processing','succeeded','requires_action','requires_confirmation','requires_capture'])assert.equal(expiredAchIsSafe(s,{status,amount_received:0},null,e,true),false);
 assert.equal(expiredAchIsSafe(s,{status:'canceled',amount_received:0},null,e,true),true);assert.equal(expiredAchIsSafe(s,{status:'requires_payment_method',amount_received:0},null,e,true),true);
 assert.equal(expiredAchIsSafe(s,null,{paid:false,status:'pending'},e,true),false);assert.equal(expiredAchIsSafe(s,null,null,e,false),false);assert.equal(expiredAchIsSafe(s,{status:'canceled',amount_received:1000},null,e,true),false);
});
test('ACH settlement requires actual bank type, exact amount, one record and signed asynchronous success',()=>{
 const e={settled:true,settledGifts:1,uniqueGifts:1,uniquePayments:1},p={paymentIntentStatus:'succeeded',paymentMethodType:'us_bank_account',chargeMethodType:'us_bank_account',amountCents:1000,amountReceivedCents:1000,currency:'usd',chargePaid:true,chargeStatus:'succeeded'};
 assert.equal(settledAchIsVerified(e,p,true),true);assert.equal(settledAchIsVerified(e,p,false),false);
 for(const change of [{paymentIntentStatus:'processing'},{paymentMethodType:'card'},{chargeMethodType:'card'},{amountReceivedCents:0},{amountCents:999},{chargePaid:false}])assert.equal(settledAchIsVerified(e,{...p,...change},true),false);
 assert.equal(settledAchIsVerified({...e,uniquePayments:2},p,true),false);
});
