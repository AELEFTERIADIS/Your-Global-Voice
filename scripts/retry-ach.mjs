// Operator-only isolated ACH retry. Uses existing sandbox backend and authenticated Stripe CLI.
// No deployments, credentials/configuration changes, or writes to the original test run.
import {readFile,writeFile,rename,stat} from 'node:fs/promises';import {realpathSync} from 'node:fs';import {homedir} from 'node:os';import {resolve} from 'node:path';import {randomUUID} from 'node:crypto';import {fileURLToPath} from 'node:url';import {execFileSync} from 'node:child_process';import {setTimeout as delay} from 'node:timers/promises';
import {retryGooglePay} from './retry-google-pay.mjs';import {validateSession,verifyLedgerReport} from './run-stripe-sandbox-verification.mjs';
const account='acct_1UPjs98UB0tJCYmG',run='d27fceb5-52fe-4989-b13f-81337c4b75dc',origin='https://ygvoice-donations-test.andyelft.workers.dev';
export const achCase=Object.freeze({designationId:'animal-welfare',amountCents:1000,frequency:'once',paymentMethod:'ach'});
const ref=value=>typeof value==='string'?value:value?.id;
export function expiredAchIsSafe(session,pi,charge,evidence,hasSignedExpiry){
 return session?.status==='expired'&&session.payment_status==='unpaid'&&evidence?.settled===false&&hasSignedExpiry===true&&(!pi||(['canceled','requires_payment_method'].includes(pi.status)&&pi.amount_received===0))&&(!charge||(charge.paid===false&&charge.status==='failed'));
}
export function settledAchIsVerified(evidence,provider,hasSignedAsyncSuccess){
 return evidence?.settled===true&&evidence.settledGifts===1&&evidence.uniqueGifts===1&&evidence.uniquePayments===1&&hasSignedAsyncSuccess===true&&provider?.paymentIntentStatus==='succeeded'&&provider.paymentMethodType==='us_bank_account'&&provider.chargeMethodType==='us_bank_account'&&provider.amountCents===1000&&provider.amountReceivedCents===1000&&provider.currency==='usd'&&provider.chargePaid===true&&provider.chargeStatus==='succeeded';
}
export async function retryAch(args=process.argv.slice(2)){
 if(args.some(x=>x!=='--report')||args.length>1)throw Error('Usage: retry-ach.mjs [--report]');
 const reportOnly=args.includes('--report'),dir=resolve(homedir(),'.ygvoice-stripe-sandbox-tests'),original=resolve(dir,'active-run.json'),raw=await readFile(original,'utf8'),state=JSON.parse(raw),old=state.cases?.['animals-ach'];
 if(state.runId!==run||!old?.session)throw Error('Known original isolated ACH attempt is required. No new run created.');
 await retryGooglePay(['--report']);const google=JSON.parse(await readFile(resolve(dir,'google-pay-isolated-report.json'),'utf8'));
 if(google.googlePayVerified!==true||google.wallet?.actualWallet!=='google_pay'||google.evidence?.signedEvents<1)throw Error('Google Pay signed settlement is not finalized. No ACH checkout created.');
 console.log('Google Pay finalized: actual google_pay, unique $10 settlement and signed webhook.');
 const get=path=>{
  try{const value=JSON.parse(execFileSync('stripe',[...(process.env.YGV_STRIPE_CLI_PROJECT?['--project-name',process.env.YGV_STRIPE_CLI_PROJECT]:[]),'get','/v1/'+path],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:35000}));if(value.error)throw Error();return value;}
  catch(error){if(error.code==='ENOENT')throw Error('Stripe CLI is unavailable. No ACH checkout created: direct sandbox provider verification is required first.');const detail=String(error.stderr||error.message||'unknown CLI error').replace(/\b(?:sk|rk|pk)_(?:live|test)_[^\s"'<>]+/g,'[redacted-key]').replace(/\bwhsec_[^\s"'<>]+/g,'[redacted-secret]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[redacted-email]').slice(0,500);throw Error('Existing Stripe CLI failed reading '+path.split('/')[0]+': '+detail+' No ACH checkout created by this verification failure.');}
 };
 const actualAccount=get('account');if(actualAccount.id!==account)throw Error('Stripe CLI is authenticated to '+actualAccount.id+', not intended sandbox '+account+'. Select the existing sandbox CLI profile (YGV_STRIPE_CLI_PROJECT) before proceeding. No checkout created.');
 const tokenFile=resolve(homedir(),'.ygvoice-donation-test-token'),info=await stat(tokenFile),token=(await readFile(tokenFile,'utf8')).trim();if((info.mode&0o077)!==0||token.length<32||/[\r\n]/.test(token))throw Error('Existing owner-only sandbox admin token required.');
 const post=async(path,data)=>{const response=await fetch(origin+path,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(35000)});if(!response.ok)throw Error('Existing sandbox '+path+' returned HTTP '+response.status+'. Preserve saved IDs.');const value=await response.json();if(value.testMode!==true)throw Error('Test mode not verified.');return value;};
 const inspectProvider=entry=>{
  validateSession(entry);const session=get('checkout/sessions/'+entry.checkoutReference);
  if(session.id!==entry.checkoutReference||session.livemode!==false||session.mode!=='payment'||session.currency!=='usd'||session.amount_total!==1000||session.metadata?.donation_id!==entry.donationId||!session.payment_method_types?.includes('us_bank_account'))throw Error('Bank Checkout identity, test mode, amount or method differs.');
  let pi=null,pm=null,charge=null;
  if(ref(session.payment_intent)){
   if(!/^pi_[A-Za-z0-9]+$/.test(ref(session.payment_intent)))throw Error('Payment ID differs.');pi=get('payment_intents/'+ref(session.payment_intent));
   if(pi.livemode!==false||pi.currency!=='usd'||pi.amount!==1000||pi.metadata?.donation_id!==entry.donationId)throw Error('Bank PaymentIntent attribution or amount differs.');
   if(ref(pi.payment_method)){if(!/^pm_[A-Za-z0-9]+$/.test(ref(pi.payment_method)))throw Error('Method ID differs.');pm=get('payment_methods/'+ref(pi.payment_method));if(pm.livemode!==false||pm.id!==ref(pi.payment_method))throw Error('Payment method differs.');}
   if(ref(pi.latest_charge)){if(!/^ch_[A-Za-z0-9]+$/.test(ref(pi.latest_charge)))throw Error('Charge ID differs.');charge=get('charges/'+ref(pi.latest_charge));if(charge.livemode!==false||ref(charge.payment_intent)!==pi.id||charge.currency!=='usd'||charge.amount!==1000)throw Error('Bank Charge differs.');}
  }
  const summary={sessionStatus:session.status,paymentIntentStatus:pi?.status||null,paymentMethodType:pm?.type||null,chargeMethodType:charge?.payment_method_details?.type||null,amountCents:1000,amountReceivedCents:pi?.amount_received||0,currency:'usd',chargeStatus:charge?.status||null,chargePaid:charge?.paid===true};return {session,pi,charge,summary};
 };
 const oldProvider=inspectProvider(old.session),oldLedger=await post('/test/stripe/report',{donationId:old.session.donationId}),oldEvidence=verifyLedgerReport(oldLedger,achCase,old.session.donationId),signedExpiry=oldLedger.events.some(e=>e.donation_id===old.session.donationId&&e.event_type==='checkout.session.expired');
 if(oldLedger.donation.status!=='cancelled'||!expiredAchIsSafe(oldProvider.session,oldProvider.pi,oldProvider.charge,oldEvidence,signedExpiry))throw Error('Original ACH attempt is not authoritatively expired with no pending/successful payment. No new checkout created.');
 console.log('Original ACH confirmed expired, with signed expiry and no pending or successful payment for that attempt.');
 const file=resolve(dir,'ach-isolated-retry.json');let saved;try{saved=JSON.parse(await readFile(file,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
 const expectedRequest=id=>({provider:'stripe',...achCase,requestId:id});
 if(saved&&(saved.runId!==run||saved.originalDonationId!==old.session.donationId||!/^[a-f0-9-]{36}$/i.test(saved.request?.requestId||'')||JSON.stringify(saved.request)!==JSON.stringify(expectedRequest(saved.request.requestId))))throw Error('Saved ACH retry differs; no replacement created.');
 if(!saved){if(reportOnly)throw Error('No isolated ACH retry saved. No checkout created in report mode.');saved={runId:run,originalDonationId:old.session.donationId,request:expectedRequest(randomUUID()),verified:false,sawProcessing:false};await writeFile(file,JSON.stringify(saved,null,2),{mode:0o600,flag:'wx'});}
 const persist=async()=>{await writeFile(file+'.tmp',JSON.stringify(saved,null,2),{mode:0o600});await rename(file+'.tmp',file);};
 if(!saved.session){if(reportOnly)throw Error('Retry request saved but no checkout created.');saved.session=await post('/test/donations',saved.request);validateSession(saved.session);if(saved.session.donationId===old.session.donationId)throw Error('Original donation was reused unexpectedly.');await persist();}
 const inspect=async()=>{
  const provider=inspectProvider(saved.session),ledger=await post('/test/stripe/report',{donationId:saved.session.donationId}),evidence=verifyLedgerReport(ledger,achCase,saved.session.donationId),asyncSuccess=ledger.events.some(e=>e.donation_id===saved.session.donationId&&e.event_type==='checkout.session.async_payment_succeeded');
  saved.provider=provider.summary;saved.evidence=evidence;saved.signedAsyncSuccess=asyncSuccess;saved.sawProcessing||=provider.pi?.status==='processing';saved.verified=settledAchIsVerified(evidence,provider.summary,asyncSuccess);saved.status=saved.verified?'verified_settled':provider.pi?.status==='processing'?'processing_not_settled':provider.pi?.status==='succeeded'?'awaiting_signed_async_success':provider.session.status==='expired'?'expired_not_successful':provider.pi?.status==='requires_action'?'awaiting_bank_verification':'awaiting_bank_authorization';await persist();return provider;
 };
 const publish=async()=>{const unchanged=(await readFile(original,'utf8'))===raw;if(!unchanged)throw Error('Original run changed concurrently. Stop.');const report={runId:run,googlePay:{verified:true,actualWallet:'google_pay',evidence:google.evidence},oldAch:{donationId:old.session.donationId,noPendingOrSuccessfulPayment:true,signedExpiry:true},ach:{donationId:saved.session.donationId,verified:saved.verified,status:saved.status,processingObserved:saved.sawProcessing,provider:saved.provider,evidence:saved.evidence,signedAsyncSuccess:saved.signedAsyncSuccess},originalRunFileUnchanged:true,productionChanged:false,deployed:false};await writeFile(resolve(dir,'ach-isolated-report.json'),JSON.stringify(report,null,2),{mode:0o600});console.log(JSON.stringify(report,null,2));};
 let provider=await inspect();
 if(reportOnly||saved.verified||provider.session.status==='expired'){await publish();return;}
 if(provider.session.status==='open'&&provider.pi?.status!=='processing'){
  if(process.platform!=='darwin')throw Error('Use the existing authenticated Mac to open the saved sandbox checkout.');execFileSync('open',['-a','Google Chrome',validateSession(saved.session)],{stdio:'ignore'});
  console.log('Opened one $10 ACH SANDBOX checkout. Select Stripe’s test bank. If manual test entry is offered: routing 110000000, account 000123456789. Use no real bank credentials. Keep Terminal open for asynchronous settlement verification.');
 }
 let stopped=false;const stop=()=>{stopped=true;};process.on('SIGINT',stop);
 try{const deadline=Date.now()+900000;while(!stopped&&!saved.verified&&Date.now()<deadline){await delay(10000);if(stopped)break;provider=await inspect();if(provider.session.status==='expired'||provider.pi?.status==='canceled')break;}}
 finally{process.off('SIGINT',stop);await persist();await publish();}
 if(!saved.verified)console.log('Not verified successful yet. Preserve this retry; --report rechecks the same payment later without creating another.');
}
let direct=false;try{direct=!!process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url));}catch{}
if(direct){console.log('Finalizing Google Pay and verifying the old ACH attempt before any isolated retry.');retryAch().catch(error=>{console.error(error.message);process.exitCode=1;});}
