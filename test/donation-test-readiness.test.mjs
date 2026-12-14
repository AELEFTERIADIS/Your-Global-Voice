import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFile} from 'node:fs/promises';
import {testReadiness,inspectExistingTestSchema} from '../worker/donation-test-readiness.mjs';
import {checkTestProviderCredentials} from '../worker/donation-test-service.mjs';
import handler from '../worker/ledger-test.mjs';
const schema=await readFile(new URL('../worker/migrations/0001_donation_ledger.sql',import.meta.url),'utf8');
function fixture(){const sql=new DatabaseSync(':memory:');sql.exec(schema);const queries=[];const db={prepare(query){queries.push(query);assert.match(query,/^(PRAGMA table_info\([a-z_]+\)|SELECT name,sql FROM sqlite_master)/);return {all:async()=>({results:sql.prepare(query).all()})};}};return {sql,queries,env:{DONATION_TEST_MODE:'true',DONATION_DB:db,TEST_STRIPE_SECRET_KEY:'sk_test_fixture_only',TEST_PAYPAL_CLIENT_ID:'sandbox-client-fixture',TEST_PAYPAL_CLIENT_SECRET:'sandbox-secret-fixture',DONATION_TEST_ADMIN_TOKEN:'admin-fixture-'.repeat(4)}};}
function transport(calls){return async(url,options)=>{calls.push({url,options});if(url==='https://api.stripe.com/v1/account')return Response.json({id:'acct_fixture',email:'not-returned@example.org'});if(url==='https://api.stripe.com/v1/balance'){assert.equal(options.method,undefined);return Response.json({object:'balance',livemode:false,available:[]});}assert.equal(url,'https://api-m.sandbox.paypal.com/v1/oauth2/token');assert.equal(options.method,'POST');assert.equal(options.body,'grant_type=client_credentials');return Response.json({access_token:'secret-oauth-token-fixture'});};}
test('readiness reuses the existing schema and authenticates without creating provider objects or touching ledger records',async()=>{
 const f=fixture(),calls=[];try{const before=f.sql.prepare('SELECT count(*) n FROM donations').get().n;const result=await testReadiness(f.env,transport(calls));assert.equal(result.schema.compatibleWithExistingAdapter,true);assert.equal(result.schema.constraintsVerified,false);assert.equal(result.providers.stripe.state,'authenticated');assert.equal(result.providers.stripe.testModeVerified,true);assert.equal(result.providers.paypal.state,'authenticated');assert.equal(result.paymentCreated,false);assert.equal(result.monthlyVerified,false);assert.equal(result.achVerified,false);assert.equal(result.providers.stripe.checkoutCreationVerified,false);assert.equal(f.sql.prepare('SELECT count(*) n FROM donations').get().n,before);assert.equal(calls.length,3);assert.equal(result.providers.stripe.accountId,'acct_fixture');const json=JSON.stringify(result);for(const secret of [f.env.TEST_STRIPE_SECRET_KEY,f.env.TEST_PAYPAL_CLIENT_ID,f.env.TEST_PAYPAL_CLIENT_SECRET,f.env.DONATION_TEST_ADMIN_TOKEN,'secret-oauth-token-fixture'])assert.ok(!json.includes(secret));}finally{f.sql.close();}
});
test('rotated or revoked Stripe credentials return rejection without echoing Stripe messages',async()=>{
 const f=fixture();try{const report=await checkTestProviderCredentials(f.env,async(url,options)=>url.includes('stripe.com')?Response.json({error:{message:f.env.TEST_STRIPE_SECRET_KEY}},{status:401}):transport([])(url,options));assert.equal(report.stripe.state,'credentials_rejected');assert.equal(report.stripe.httpStatus,401);assert.equal(report.paypal.state,'authenticated');assert.ok(!JSON.stringify(report).includes(f.env.TEST_STRIPE_SECRET_KEY));}finally{f.sql.close();}
});
test('missing, live or restricted-without-balance-permission keys never produce false credential success',async()=>{
 const f=fixture();try{for(const key of ['', 'sk_live_do_not_send','rk_live_do_not_send']){let called=false;const env={...f.env,TEST_STRIPE_SECRET_KEY:key,TEST_PAYPAL_CLIENT_ID:''};const result=await checkTestProviderCredentials(env,async()=>{called=true;throw Error('should not call');});assert.equal(called,false);assert.equal(result.stripe.state,key?'test_key_required':'not_configured');}const result=await checkTestProviderCredentials({...f.env,TEST_STRIPE_SECRET_KEY:'rk_test_fixture'},async(url,options)=>url.includes('stripe.com')?new Response(null,{status:403}):transport([])(url,options));assert.equal(result.stripe.state,'permission_denied');assert.equal(result.stripe.checkoutCreationVerified,false);}finally{f.sql.close();}
});
test('wrong Stripe mode, malformed responses and transport errors fail safely',async()=>{
 const f=fixture();try{for(const [send,state] of [[async()=>Response.json({object:'balance',livemode:true}),'unexpected_mode_or_response'],[async()=>new Response('not json'),'invalid_response'],[async()=>{throw Error(f.env.TEST_STRIPE_SECRET_KEY);},'transport_error']]){const report=await checkTestProviderCredentials({...f.env,TEST_PAYPAL_CLIENT_ID:''},send);assert.equal(report.stripe.state,state);assert.ok(!JSON.stringify(report).includes(f.env.TEST_STRIPE_SECRET_KEY));}}finally{f.sql.close();}
});
test('PayPal rotation failures are reported without returning provider text or credentials',async()=>{
 const f=fixture();try{const report=await checkTestProviderCredentials({...f.env,TEST_STRIPE_SECRET_KEY:''},async()=>Response.json({error:'invalid_client',error_description:f.env.TEST_PAYPAL_CLIENT_SECRET},{status:401}));assert.equal(report.paypal.state,'credentials_rejected');assert.ok(!JSON.stringify(report).includes(f.env.TEST_PAYPAL_CLIENT_SECRET));}finally{f.sql.close();}
});
test('schema inventory reports missing columns without reading donor rows or running migrations',async()=>{
 const f=fixture();try{f.sql.exec('DROP TABLE donation_events');const report=await inspectExistingTestSchema(f.env.DONATION_DB);assert.equal(report.compatibleWithExistingAdapter,false);assert.ok(report.tables.donation_events.missingRequiredColumns.includes('provider_event_id'));assert.equal(report.rowsRead,false);assert.equal(report.rowsWritten,false);assert.equal(f.queries.length,3);}finally{f.sql.close();}
});
test('existing test Worker readiness endpoint requires the existing admin token and test environment',async t=>{
 const f=fixture(),calls=[];t.mock.method(globalThis,'fetch',transport(calls));
 const request=token=>new Request('https://ygvoice-donations-test.andyelft.workers.dev/test/readiness',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:'{}'});
 try{assert.equal((await handler.fetch(request(),f.env)).status,403);assert.equal(calls.length,0);assert.equal((await handler.fetch(request(f.env.DONATION_TEST_ADMIN_TOKEN),{...f.env,DONATION_TEST_MODE:'false'})).status,503);assert.equal(calls.length,0);const result=await handler.fetch(request(f.env.DONATION_TEST_ADMIN_TOKEN),f.env);assert.equal(result.status,200);assert.equal((await result.json()).readinessVersion,'donation-readiness-v1');assert.equal(result.headers.get('cache-control'),'no-store');}finally{f.sql.close();}
});

test('operator report strips unrecognized provider fields and rejects arbitrary provider states',async()=>{
 const {safeReadinessReport}=await import('../scripts/check-existing-donation-readiness.mjs');const f=fixture();try{const result=await testReadiness(f.env,transport([]));result.providers.stripe.raw=f.env.TEST_STRIPE_SECRET_KEY;result.secret=f.env.DONATION_TEST_ADMIN_TOKEN;const report=safeReadinessReport(result);assert.ok(!JSON.stringify(report).includes(f.env.TEST_STRIPE_SECRET_KEY));assert.ok(!JSON.stringify(report).includes(f.env.DONATION_TEST_ADMIN_TOKEN));result.providers.stripe.state=f.env.TEST_STRIPE_SECRET_KEY;assert.throws(()=>safeReadinessReport(result));}finally{f.sql.close();}
});

test('operator preflight refuses split deployments, wrong database, additional bindings and missing schema columns',async()=>{
 const {activeVersion,validateExistingVersion,validateSchema}=await import('../scripts/prepare-existing-donation-readiness.mjs');
 const versionId='dff3c4c8-1111-4111-8111-111111111111';
 assert.equal(activeVersion([{created_on:'2026-01-01',versions:[{version_id:versionId,percentage:100}]}]),versionId);
 assert.throws(()=>activeVersion([{versions:[{version_id:versionId,percentage:50}]}]));
 const bindings=[{name:'DONATION_DB',type:'d1',id:'32afbb53-9d54-45be-9a70-64c7d5832a9d'},{name:'DONATION_TEST_MODE',type:'plain_text',text:'true'},...['DONATION_TEST_ADMIN_TOKEN','TEST_STRIPE_SECRET_KEY','TEST_PAYPAL_CLIENT_ID','TEST_PAYPAL_CLIENT_SECRET'].map(name=>({name,type:'secret_text'}))];
 validateExistingVersion({id:versionId,resources:{bindings}},versionId);
 assert.throws(()=>validateExistingVersion({id:versionId,resources:{bindings:[...bindings,{name:'EXTRA_SERVICE',type:'service'}]}},versionId));
 assert.throws(()=>validateExistingVersion({id:versionId,resources:{bindings:bindings.map(b=>b.name==='DONATION_DB'?{...b,id:'other-db'}:b)}},versionId));
 assert.throws(()=>validateSchema([]));
});

test('replacement-key verification requires actual authentication and the independently confirmed sandbox account',async()=>{
 const {verifyExpectedStripeAccount}=await import('../scripts/check-existing-donation-readiness.mjs');
 const expected='acct_1UPjs98UB0tJCYmG';
 const report={providers:{stripe:{state:'authenticated',testModeVerified:true,accountIdentityVerified:true,accountId:expected}}};
 assert.deepEqual(verifyExpectedStripeAccount(report,expected),{expectedStripeAccount:expected,verified:true});
 for(const change of [{accountId:'acct_1UPjs09zTn6gsqhi'},{state:'credentials_rejected'},{testModeVerified:false},{accountIdentityVerified:false}])assert.throws(()=>verifyExpectedStripeAccount({providers:{stripe:{...report.providers.stripe,...change,expectedAccountMatched:true}}},expected));
});
