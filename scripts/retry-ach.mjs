// Operator-only isolated ACH retry using existing authenticated sandbox backend.
// Only the approved sandbox diagnostic may deploy; no credentials/configuration changes or original-run writes.
import {readFile,writeFile,rename,stat} from 'node:fs/promises';import {realpathSync} from 'node:fs';import {homedir} from 'node:os';import {resolve} from 'node:path';import {randomUUID} from 'node:crypto';import {fileURLToPath} from 'node:url';import {execFileSync} from 'node:child_process';import {setTimeout as delay} from 'node:timers/promises';
import {readSandboxAchDiagnostic,ensureSandboxAchDiagnostic} from './ensure-sandbox-ach-diagnostic.mjs';import {retryGooglePay} from './retry-google-pay.mjs';import {validateSession,verifyLedgerReport} from './run-stripe-sandbox-verification.mjs';
const account='acct_1UPjs98UB0tJCYmG',run='d27fceb5-52fe-4989-b13f-81337c4b75dc',origin='https://ygvoice-donations-test.andyelft.workers.dev';
export const achCase=Object.freeze({designationId:'animal-welfare',amountCents:1000,frequency:'once',paymentMethod:'ach'});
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
 const tokenFile=resolve(homedir(),'.ygvoice-donation-test-token'),info=await stat(tokenFile),token=(await readFile(tokenFile,'utf8')).trim();if((info.mode&0o077)!==0||token.length<32||/[\r\n]/.test(token))throw Error('Existing owner-only sandbox admin token required.');
 const post=async(path,data)=>{const response=await fetch(origin+path,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(35000)});if(!response.ok){const error=Error('Existing sandbox '+path+' returned HTTP '+response.status+'. Preserve saved IDs.');error.httpStatus=response.status;throw error;}const value=await response.json();if(value.testMode!==true)throw Error('Test mode not verified.');return value;};
 const initial=await ensureSandboxAchDiagnostic(post,old.session.donationId);
 const inspectProvider=async entry=>{
  validateSession(entry);const report=await readSandboxAchDiagnostic(post,entry.donationId);
  if(report.diagnosticsVersion!=='ach-provider-v1'||report.accountId!==account||report.accountMatched!==true||report.checkoutReference!==entry.checkoutReference||report.donationId!==entry.donationId||report.summary?.amountCents!==1000||report.summary.currency!=='usd'||report.paymentCreated!==false||report.configurationChanged!==false)throw Error('ACH provider diagnostic identity or amount differs.');return report;
 };
 const oldProvider=initial,oldLedger=await post('/test/stripe/report',{donationId:old.session.donationId}),oldEvidence=verifyLedgerReport(oldLedger,achCase,old.session.donationId),signedExpiry=oldLedger.events.some(e=>e.donation_id===old.session.donationId&&e.event_type==='checkout.session.expired');
 if(oldLedger.donation.status!=='cancelled'||!expiredAchIsSafe(oldProvider.session,oldProvider.pi,oldProvider.charge,oldEvidence,signedExpiry))throw Error('Original ACH attempt is not authoritatively expired with no pending/successful payment. No new checkout created.');
 console.log('Original ACH confirmed expired, with signed expiry and no pending or successful payment for that attempt.');
 const file=resolve(dir,'ach-isolated-retry.json');let saved;try{saved=JSON.parse(await readFile(file,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
 const expectedRequest=id=>({provider:'stripe',...achCase,requestId:id});
 if(saved&&(saved.runId!==run||saved.originalDonationId!==old.session.donationId||!/^[a-f0-9-]{36}$/i.test(saved.request?.requestId||'')||JSON.stringify(saved.request)!==JSON.stringify(expectedRequest(saved.request.requestId))))throw Error('Saved ACH retry differs; no replacement created.');
 if(!saved){if(reportOnly)throw Error('No isolated ACH retry saved. No checkout created in report mode.');saved={runId:run,originalDonationId:old.session.donationId,request:expectedRequest(randomUUID()),verified:false,sawProcessing:false};await writeFile(file,JSON.stringify(saved,null,2),{mode:0o600,flag:'wx'});}
 const persist=async()=>{await writeFile(file+'.tmp',JSON.stringify(saved,null,2),{mode:0o600});await rename(file+'.tmp',file);};
 if(!saved.session){if(reportOnly)throw Error('Retry request saved but no checkout created.');saved.session=await post('/test/donations',saved.request);validateSession(saved.session);if(saved.session.donationId===old.session.donationId)throw Error('Original donation was reused unexpectedly.');await persist();}
 const inspect=async()=>{
  const provider=await inspectProvider(saved.session),ledger=await post('/test/stripe/report',{donationId:saved.session.donationId}),evidence=verifyLedgerReport(ledger,achCase,saved.session.donationId),asyncSuccess=ledger.events.some(e=>e.donation_id===saved.session.donationId&&e.event_type==='checkout.session.async_payment_succeeded');
  saved.provider=provider.summary;saved.evidence=evidence;saved.signedAsyncSuccess=asyncSuccess;saved.sawProcessing||=provider.pi?.status==='processing';saved.verified=settledAchIsVerified(evidence,provider.summary,asyncSuccess);saved.status=saved.verified?'verified_settled':provider.pi?.status==='processing'?'processing_not_settled':provider.pi?.status==='succeeded'?'awaiting_signed_async_success':provider.session.status==='expired'?'expired_not_successful':provider.pi?.status==='requires_action'?'awaiting_bank_verification':'awaiting_bank_authorization';await persist();return provider;
 };
 const publish=async()=>{const unchanged=(await readFile(original,'utf8'))===raw;if(!unchanged)throw Error('Original run changed concurrently. Stop.');const report={runId:run,googlePay:{verified:true,actualWallet:'google_pay',evidence:google.evidence},oldAch:{donationId:old.session.donationId,noPendingOrSuccessfulPayment:true,signedExpiry:true},ach:{donationId:saved.session.donationId,verified:saved.verified,status:saved.status,processingObserved:saved.sawProcessing,provider:saved.provider,evidence:saved.evidence,signedAsyncSuccess:saved.signedAsyncSuccess},originalRunFileUnchanged:true,productionChanged:false,productionDeployed:false};await writeFile(resolve(dir,'ach-isolated-report.json'),JSON.stringify(report,null,2),{mode:0o600});console.log(JSON.stringify(report,null,2));};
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
