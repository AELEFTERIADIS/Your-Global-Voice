import test from 'node:test';import assert from 'node:assert/strict';import {readSandboxAchDiagnostic} from '../scripts/ensure-sandbox-ach-diagnostic.mjs';
test('a transient diagnostic 404 reuses the same saved donation ID and never calls Checkout creation',async()=>{
 const id='00000000-0000-4000-8000-000000000001';let calls=0,sleeps=0;
 const result=await readSandboxAchDiagnostic(async(path,input)=>{assert.equal(path,'/test/stripe/ach-diagnostics');assert.deepEqual(input,{donationId:id});if(++calls<3){const error=Error('Not found');error.httpStatus=404;throw error;}return {diagnosticsVersion:'ach-provider-v1'};},id,{sleep:async()=>{sleeps++;}});
 assert.equal(result.diagnosticsVersion,'ach-provider-v1');assert.equal(calls,3);assert.equal(sleeps,2);
});
test('authentication/provider errors do not retry; persistent 404 is bounded',async()=>{
 for(const status of [400,403,503]){let calls=0;await assert.rejects(()=>readSandboxAchDiagnostic(async()=>{calls++;const error=Error();error.httpStatus=status;throw error;},'saved-id',{sleep:async()=>assert.fail('not transient routing')}));assert.equal(calls,1);}
 let calls=0;await assert.rejects(()=>readSandboxAchDiagnostic(async()=>{calls++;const error=Error();error.httpStatus=404;throw error;},'saved-id',{attempts:3,sleep:async()=>{}}));assert.equal(calls,3);
});
