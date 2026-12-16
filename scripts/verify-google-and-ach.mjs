// Operator evidence check only: no deployment, new Checkout, charge or production changes.
import {readFile,writeFile,stat} from 'node:fs/promises';import {realpathSync} from 'node:fs';import {homedir} from 'node:os';import {resolve} from 'node:path';import {fileURLToPath} from 'node:url';import {execFileSync} from 'node:child_process';
import {retryGooglePay} from './retry-google-pay.mjs';import {paymentCases,verifyLedgerReport,validateSession} from './run-stripe-sandbox-verification.mjs';
const account='acct_1UPjs98UB0tJCYmG',origin='https://ygvoice-donations-test.andyelft.workers.dev';
export function classifyAch(evidence,provider,amountCents){
 const methodVerified=provider?.verified===true&&provider.paymentMethodType==='us_bank_account';
 const amountVerified=provider?.verified===true&&provider.amountCents===amountCents&&provider.currency==='usd';
 const settled=evidence?.settled===true&&evidence.settledGifts===1&&evidence.uniquePayments===1&&evidence.signedEvents>0&&methodVerified&&amountVerified&&provider.paymentIntentStatus==='succeeded'&&provider.amountReceivedCents===amountCents;
 const status=settled?'verified_settled':provider?.paymentIntentStatus==='processing'?'processing_not_settled':provider?.paymentIntentStatus==='requires_action'?'awaiting_bank_verification':provider?.paymentIntentStatus==='requires_payment_method'?'awaiting_bank_payment_method':evidence?.settled?'ledger_settled_provider_details_unverified':'awaiting_async_settlement_or_provider_verification';
 return {verified:settled,status,paymentMethodVerified:methodVerified,providerAmountVerified:amountVerified};
}
export async function verifyGoogleAndAch(){
 if(process.argv.length>2)throw Error('No arguments required.');
 const dir=resolve(homedir(),'.ygvoice-stripe-sandbox-tests'),stateFile=resolve(dir,'active-run.json'),raw=await readFile(stateFile,'utf8'),state=JSON.parse(raw);
 await retryGooglePay(['--report']);
 const google=JSON.parse(await readFile(resolve(dir,'google-pay-isolated-report.json'),'utf8'));
 if(google.googlePayVerified!==true||google.wallet?.actualWallet!=='google_pay'||google.evidence?.signedEvents<1)throw Error('Google Pay signed settlement is not yet verified. No ACH action taken.');
 const item=paymentCases.find(c=>c.id==='animals-ach'),entry=state.cases?.[item.id];
 if(!entry?.session)throw Error('No prior isolated one-time ACH checkout is saved. Google Pay evidence retained; no new payment created.');
 validateSession(entry.session);
 const tokenFile=resolve(homedir(),'.ygvoice-donation-test-token'),info=await stat(tokenFile),token=(await readFile(tokenFile,'utf8')).trim();if((info.mode&0o077)!==0||token.length<32||/[\r\n]/.test(token))throw Error('Existing owner-only sandbox admin token required.');
 const response=await fetch(origin+'/test/stripe/report',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({donationId:entry.session.donationId}),signal:AbortSignal.timeout(35000)});if(!response.ok)throw Error('Existing ACH ledger report returned HTTP '+response.status);const ledger=await response.json(),evidence=verifyLedgerReport(ledger,item,entry.session.donationId);
 let provider={verified:false,reason:'existing_authenticated_stripe_cli_unavailable'};
 const get=path=>JSON.parse(execFileSync('stripe',['get','/v1/'+path],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:35000}));
 try{
  if(get('account').id!==account)provider={verified:false,reason:'stripe_cli_account_does_not_match_intended_sandbox'};
  else{
   const session=get('checkout/sessions/'+entry.session.checkoutReference);
   if(session.livemode!==false||session.id!==entry.session.checkoutReference||session.amount_total!==item.amountCents||session.currency!=='usd'||session.metadata?.donation_id!==entry.session.donationId)throw Error('Session differs.');
   const piId=typeof session.payment_intent==='string'?session.payment_intent:session.payment_intent?.id;
   provider={verified:true,sessionStatus:session.status,paymentIntentStatus:null,paymentMethodType:null,amountCents:session.amount_total,amountReceivedCents:0,currency:session.currency};
   if(piId){
    if(!/^pi_[A-Za-z0-9]+$/.test(piId))throw Error('Payment reference differs.');const pi=get('payment_intents/'+piId);
    if(pi.livemode!==false||pi.amount!==item.amountCents||pi.currency!=='usd'||pi.metadata?.donation_id!==entry.session.donationId)throw Error('Payment differs.');
    const pmId=typeof pi.payment_method==='string'?pi.payment_method:pi.payment_method?.id;
    if(pmId){if(!/^pm_[A-Za-z0-9]+$/.test(pmId))throw Error('Method reference differs.');const pm=get('payment_methods/'+pmId);if(pm.livemode!==false||pm.id!==pmId)throw Error('Method differs.');provider.paymentMethodType=pm.type;}
    provider.paymentIntentStatus=pi.status;provider.amountReceivedCents=pi.amount_received;
   }
  }
 }catch{provider={verified:false,reason:'stripe_cli_unavailable_unauthenticated_or_provider_response_not_verified'};}
 const unchanged=(await readFile(stateFile,'utf8'))===raw;
 const report={runId:state.runId,googlePay:{verified:true,actualWallet:'google_pay',evidence:google.evidence},ach:{donationId:entry.session.donationId,amountCents:item.amountCents,currency:'USD',configuredMethod:'ach',provider,evidence,signedEventTypes:[...new Set(ledger.events.map(e=>e.event_type))],...classifyAch(evidence,provider,item.amountCents)},originalRunFileUnchanged:unchanged,newPaymentsCreated:false,productionChanged:false,deployed:false};
 if(!unchanged)throw Error('Original run changed concurrently. Stop.');await writeFile(resolve(dir,'google-and-ach-verification.json'),JSON.stringify(report,null,2),{mode:0o600});console.log(JSON.stringify(report,null,2));
 if(report.ach.status==='processing_not_settled')console.log('ACH is processing. Keep the same attempt and await Stripe async settlement; do not create another payment.');
 if(!provider.verified)console.log('The existing APIs cannot expose exact ACH processing status or actual bank-method type. These remain unverified; no Stripe CLI setup, credentials or configurations were changed.');
}
let direct=false;try{direct=!!process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url));}catch{}
if(direct){console.log('Checking saved Google Pay and existing one-time ACH evidence.');verifyGoogleAndAch().catch(error=>{console.error(error.message);process.exitCode=1;});}
