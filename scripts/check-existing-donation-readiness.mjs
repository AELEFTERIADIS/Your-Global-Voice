// Authenticated diagnostics only; never creates donations, migrates D1 or deploys.
import {readFile,stat} from 'node:fs/promises';
import {homedir} from 'node:os';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const endpoint='https://ygvoice-donations-test.andyelft.workers.dev/test/readiness';
const states=new Set(['not_configured','test_key_required','transport_error','credentials_rejected','permission_denied','rate_limited','provider_error','authenticated','unexpected_mode_or_response','invalid_response']);
export function safeReadinessReport(value){
 if(value?.readinessVersion!=='donation-readiness-v1'||value.testMode!==true)throw Error('Unexpected test readiness response; nothing is verified.');
 const providers={};
 for(const name of ['stripe','paypal']){
  const p=value.providers?.[name];if(!p||!states.has(p.state)||p.checkoutCreationVerified!==false)throw Error('Invalid provider readiness response.');
  providers[name]={state:p.state,checkoutCreationVerified:false};
  if(Number.isInteger(p.httpStatus)&&p.httpStatus>=100&&p.httpStatus<=599)providers[name].httpStatus=p.httpStatus;
  for(const k of ['testModeVerified','sandboxEndpointVerified','accountIdentityVerified','expectedAccountMatched'])if(typeof p[k]==='boolean')providers[name][k]=p[k];
  if(name==='stripe'&&/^acct_[a-zA-Z0-9]+$/.test(p.accountId||''))providers[name].accountId=p.accountId;
 }
 const tables={};
 for(const name of ['donation_designations','donations','donation_events']){
  const t=value.schema?.tables?.[name];if(!t)throw Error('Incomplete schema inventory.');
  const clean=fields=>{if(!Array.isArray(fields)||fields.some(x=>typeof x!=='string'||!/^[a-z_][a-z0-9_]{0,63}$/.test(x)))throw Error('Invalid column inventory.');return fields;};
  tables[name]={columns:clean(t.columns),missingRequiredColumns:clean(t.missingRequiredColumns)};
 }
 return {worker:'ygvoice-donations-test',testMode:true,providers,constraints:{verified:value.constraints?.verified===true,mismatches:Array.isArray(value.constraints?.mismatches)?value.constraints.mismatches.filter(x=>typeof x==='string'&&/^[a-z_]+$/.test(x)):[]},schema:{tables,compatibleWithExistingAdapter:value.schema.compatibleWithExistingAdapter===true,constraintsVerified:false},paymentCreated:false,monthlyVerified:false,achVerified:false,walletsVerified:false,webhookVerified:false};
}
export function verifyExpectedStripeAccount(report,expectedAccount){
 if(!/^acct_[a-zA-Z0-9]+$/.test(expectedAccount||''))throw Error('Valid expected Stripe account ID required.');
 const stripe=report.providers.stripe;
 if(stripe.state!=='authenticated'||stripe.testModeVerified!==true||stripe.accountIdentityVerified!==true||stripe.accountId!==expectedAccount)throw Error('Replacement Stripe credential or intended sandbox identity is NOT verified. Do not run the upgrade.');
 return {expectedStripeAccount:expectedAccount,verified:true};
}
export async function runReadiness(expectedAccount){
 const tokenFile=resolve(homedir(),'.ygvoice-donation-test-token');let token;
 try{const info=await stat(tokenFile);if(process.platform!=='win32'&&(info.mode&0o077)!==0)throw Error('permissions');token=(await readFile(tokenFile,'utf8')).trim();if(token.length<32||/[\r\n]/.test(token))throw Error('format');}
 catch{throw Error('The existing admin-token file is missing, invalid or readable by others. Use ~/.ygvoice-donation-test-token with owner-only permissions. Do not paste the token in chat or commands.');}
 let response;try{response=await fetch(endpoint,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(35000)});}catch{throw Error('Cannot reach the existing test Worker; credentials remain unverified.');}
 if(response.status===404)throw Error('The existing Worker does not yet have /test/readiness. Deploy only the reviewed test-Worker patch first.');
 if(!response.ok)throw Error('Existing test readiness request returned HTTP '+response.status+'. No credential validity is established.');
 let value;try{value=await response.json();}catch{throw Error('Invalid readiness response.');}
 const report=safeReadinessReport(value);
 console.log(JSON.stringify(report,null,2));
 if(expectedAccount)console.log(JSON.stringify({credentialVerification:verifyExpectedStripeAccount(report,expectedAccount)},null,2));
 return report;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2);
 if(args.length!==0&&(args.length!==2||args[0]!=='--expect-stripe-account'||!/^acct_[a-zA-Z0-9]+$/.test(args[1]))) {console.error('Usage: node scripts/check-existing-donation-readiness.mjs [--expect-stripe-account acct_…]');process.exitCode=1;}
 else runReadiness(args[1]).catch(error=>{console.error(error.message);process.exitCode=1;});
}
