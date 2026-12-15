// Operator-only sandbox tests, existing Worker/database. No deployment or migrations.
import {readFile,writeFile,mkdir,rename,stat} from 'node:fs/promises';
import {realpathSync} from 'node:fs';import {homedir} from 'node:os';import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';import {createHash,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';import {setTimeout as delay} from 'node:timers/promises';
import {createInterface} from 'node:readline';
import {safeReadinessReport,verifyExpectedStripeAccount} from './check-existing-donation-readiness.mjs';
export const expectedAccount='acct_1UPjs98UB0tJCYmG';
const worker='https://ygvoice-donations-test.andyelft.workers.dev';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const stripeCases=[
 ['mission-card','general-support',1000,'once','card'],
 ['rights-card','human-rights-dignity',2500,'once','card'],
 ['humanitarian-card','humanitarian-assistance',5000,'once','card'],
 ['animals-card','animal-welfare',10000,'once','card'],
 ['environment-card','environmental-conservation',25000,'once','card'],
 ['operations-card','support-operations',50000,'once','card'],
 ['project-custom-card','voices-for-dignity',12345,'once','card'],
 ['monthly-card','general-support',2500,'monthly','card'],
 ['animals-ach','animal-welfare',1000,'once','ach'],
 ['monthly-ach','environmental-conservation',1000,'monthly','ach'],
 ['card-3ds','general-support',1000,'once','card','3ds'],
 ['card-decline','general-support',1000,'once','card','decline'],
 ['card-dispute','general-support',1000,'once','card','dispute'],
 ['apple-pay','general-support',1000,'once','card','apple_pay'],
 ['google-pay','general-support',1000,'once','card','google_pay']
].map(([id,designationId,amountCents,frequency,paymentMethod,interaction='standard'])=>Object.freeze({id,designationId,amountCents,frequency,paymentMethod,interaction,provider:'stripe'}));
export const paymentCases=Object.freeze([...stripeCases,...['general-support','human-rights-dignity','humanitarian-assistance','animal-welfare','environmental-conservation','support-operations','voices-for-dignity'].map((designationId,index)=>Object.freeze({id:'paypal-'+designationId,designationId,amountCents:1000+index,frequency:'once',paymentMethod:'paypal',interaction:'paypal',provider:'paypal'}))]);
export function verificationCases(cardOnly=false,walletOnly=false){if(cardOnly&&walletOnly)throw Error('Choose one test scope.');if(walletOnly)return paymentCases.filter(item=>['apple_pay','google_pay'].includes(item.interaction));return cardOnly?paymentCases.filter(item=>item.provider==='stripe'&&item.paymentMethod==='card'&&!['apple_pay','google_pay'].includes(item.interaction)):paymentCases;}
export function caseRequest(runId,item){
 if(!UUID.test(runId||'')||!paymentCases.some(c=>c===item))throw Error('Invalid saved test run.');
 const hex=createHash('sha256').update('ygv-central-stripe-v1:'+runId.toLowerCase()+':'+item.id).digest('hex').slice(0,32);
 return {provider:item.provider,designationId:item.designationId,amountCents:item.amountCents,...(item.provider==='stripe'?{frequency:item.frequency,paymentMethod:item.paymentMethod}:{}),requestId:`${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`};
}
export function validateSession(session,provider='stripe'){
 if(provider==='paypal'){if(!UUID.test(session?.donationId||'')||!/^[A-Z0-9]{10,32}$/.test(session.checkoutReference||''))throw Error('Invalid Sandbox PayPal order.');const url=new URL(session.approvalURL);if(url.origin!=='https://www.sandbox.paypal.com'||url.username||url.password||!['/checkoutnow','/checkoutnow/'].includes(url.pathname))throw Error('Unexpected Sandbox PayPal URL.');return url.href;}
 if(session?.testMode!==true||!UUID.test(session.donationId||'')||!/^cs_test_[a-zA-Z0-9]+$/.test(session.checkoutReference||''))throw Error('Expected a sandbox checkout Session.');
 const url=new URL(session.approvalURL);if(url.origin!=='https://checkout.stripe.com'||url.username||url.password)throw Error('Unexpected Checkout URL.');return url.href;
}
export function verifyLedgerReport(report,item,donationId){
 if(report?.testMode!==true||report.source!=='existing_test_ledger'||report.donation?.id!==donationId||report.donation.designation_id!==item.designationId||report.donation.amount_cents!==item.amountCents||report.donation.currency!=='USD'||report.options?.frequency!==item.frequency||report.options?.payment_method!==item.paymentMethod||!Array.isArray(report.gifts)||!report.gifts.length||!Array.isArray(report.events))throw Error('Ledger attribution, amount or checkout options mismatch.');
 const ids=new Set(),payments=new Set(),invoices=new Set(),events=new Set();
 for(const gift of report.gifts){
  if(!UUID.test(gift.id||'')||ids.has(gift.id)||gift.designation_id!==item.designationId||gift.amount_cents!==item.amountCents||gift.currency!=='USD')throw Error('Gift identity, attribution or amount mismatch.');ids.add(gift.id);
  for(const [value,set,prefix] of [[gift.payment_intent_id,payments,'pi_'],[gift.invoice_id,invoices,'in_']])if(value){if(!value.startsWith(prefix)||set.has(value))throw Error('Duplicate or invalid provider evidence.');set.add(value);}
 }
 for(const e of report.events){if(!/^evt_[a-zA-Z0-9]+$/.test(e.provider_event_id||'')||events.has(e.provider_event_id)||!ids.has(e.donation_id))throw Error('Unverified or duplicate webhook event.');events.add(e.provider_event_id);}
 const paid=report.gifts.filter(g=>g.status==='completed'&&/^pi_[a-zA-Z0-9]+$/.test(g.payment_intent_id||''));
 if(paid.length){
  for(const gift of paid){const accepted=item.frequency==='monthly'?['invoice.paid']:['checkout.session.completed','checkout.session.async_payment_succeeded'];if(!report.events.some(e=>e.donation_id===gift.id&&accepted.includes(e.event_type)))throw Error('Payment has no accepted signed settlement event.');if(item.frequency==='monthly'&&!gift.invoice_id)throw Error('Monthly payment has no canonical invoice.');}
  if(item.frequency==='monthly'&&!/^sub_[a-zA-Z0-9]+$/.test(report.subscription?.id||''))throw Error('Missing subscription evidence.');
 }
 return {settled:paid.length>0,settledGifts:paid.length,uniqueGifts:ids.size,uniquePayments:payments.size,signedEvents:events.size,status:report.donation.status,subscriptionStatus:report.subscription?.status||null,renewalVerified:item.frequency==='monthly'&&paid.length>=2,refundVerified:report.gifts.some(g=>g.id===donationId&&g.status==='refunded'&&g.refunded_cents===item.amountCents&&report.events.some(e=>e.donation_id===g.id&&e.event_type==='charge.refunded')),disputeVerified:report.events.some(e=>e.donation_id===donationId&&e.event_type==='charge.dispute.created')&&report.gifts.some(g=>g.id===donationId&&g.status==='failed'&&!!g.payment_intent_id)};
}
export function cardLaunchEvidence(state){
 const missing=[];
 for(const item of verificationCases(true).filter(x=>x.interaction==='standard')){
  const entry=state.cases[item.id]||{},e=entry.evidence||{};
  if(!e.settled&&!entry.refundVerified)missing.push('settlement:'+item.id);
  if(item.frequency==='monthly'&&!e.renewalVerified)missing.push('renewal:'+item.id);
 }
 for(const [id,key,label] of [['card-3ds','authenticationVerified','3ds_authentication'],['card-decline','declineVerified','card_decline'],['mission-card','refundVerified','signed_card_refund']])if(state.cases[id]?.[key]!==true)missing.push(label);
 if(!state.cases['card-dispute']?.evidence?.disputeVerified)missing.push('signed_card_dispute');
 return {scope:'card_only',missing,localRunEvidenceComplete:missing.length===0,liveCheckoutEnabled:false,liveActivationReady:false,finalApprovalRequired:true,additionalRequirements:['Current provider/account and database verification','Production credential and signed webhook verification','Public checkout gateway security review','Disable unverified methods and hosted wallets','Explicit live activation approval']};
}
export function publicSummary(state){
 return {runId:state.runId,cardLaunch:cardLaunchEvidence(state),testMode:true,worker:'ygvoice-donations-test',expectedAccount,
  cases:paymentCases.map(item=>{const value=state.cases[item.id]||{};return {case:item.id,purpose:item.designationId,amountCents:item.amountCents,frequency:item.frequency,method:item.paymentMethod,provider:item.provider,interaction:item.interaction,status:value.status||'not_started',evidence:value.evidence||null,refundVerified:value.refundVerified===true,scenarioDiagnostics:['3ds','decline'].includes(item.interaction)?value.scenarioDiagnostics:undefined,authenticationVerified:item.interaction==='3ds'?value.authenticationVerified===true:undefined,declineVerified:item.interaction==='decline'?value.declineVerified===true:undefined,walletVerification:['apple_pay','google_pay'].includes(item.interaction)?value.walletVerified?'verified_by_stripe_charge':'not_verified':undefined};}),
  remainingManualGates:paymentCases.flatMap(item=>{const entry=state.cases[item.id]||{},e=entry.evidence||{};return [...(item.paymentMethod==='ach'&&!e.settled?['pending_ACH:'+item.id]:[]),...(item.frequency==='monthly'&&!e.renewalVerified?['renewal:'+item.id]:[]),...(['apple_pay','google_pay'].includes(item.interaction)&&!entry.walletVerified?['wallet:'+item.id]:[]),...(item.interaction==='3ds'&&!entry.authenticationVerified?['authentication:card-3ds']:[]),...(item.interaction==='decline'&&!entry.declineVerified?['decline:card-decline']:[]),...(item.interaction==='dispute'&&!e.disputeVerified?['dispute:card-dispute']:[]),...(item.provider==='paypal'&&!e.paypalWebhookVerified&&!entry.refundVerified?['paypal_signed_settlement:'+item.id]:[]),...(['mission-card','paypal-general-support'].includes(item.id)&&!entry.refundVerified?['refund:'+item.id]:[])];}),liveCheckoutEnabled:false,websiteChanged:false};
}
export function verifyPayPalCompletion(report,item,donationId){
 if(report?.donationId!==donationId||report.testMode!==true||report.provider!=='paypal'||report.paymentVerified!==true||report.status!=='completed'||report.amountCents!==item.amountCents||report.currency!=='USD'||report.attribution?.designationId!==item.designationId||report.donationCount!==1||report.eventCount<1)throw Error('Sandbox PayPal completion evidence mismatch.');
 return {settled:true,status:'completed',uniqueGifts:1,provider:'paypal',events:report.eventCount,paypalWebhookVerified:report.signedWebhookEvents>0};
}
async function readToken(){const file=resolve(homedir(),'.ygvoice-donation-test-token'),info=await stat(file);if(process.platform!=='win32'&&(info.mode&0o077)!==0)throw Error('Admin-token file must be owner-only.');const token=(await readFile(file,'utf8')).trim();if(token.length<32||/[\r\n]/.test(token))throw Error('Existing test admin token required.');return token;}
async function post(path,body,token){
 let response;try{response=await fetch(worker+path,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(35000)});}catch{throw Error('Cannot reach existing sandbox Worker. Keep the saved run; no credential verification is established.');}
 if(!response.ok)throw Error('Sandbox '+path+' returned HTTP '+response.status+'. Stop and keep the saved run IDs; do not create a replacement donation.');
 try{return await response.json();}catch{throw Error('Invalid sandbox response.');}
}
export async function runSandboxVerification(args=process.argv.slice(2),{openCheckout,expectedRunId}={}){
 if(args.some(x=>!['--report','--new-run','--card-only','--wallet-only'].includes(x))||args.includes('--report')&&args.includes('--new-run'))throw Error('Usage: run-stripe-sandbox-verification.mjs [--report | --new-run]');
 const walletOnly=args.includes('--wallet-only');
 if(walletOnly&&args.includes('--new-run'))throw Error('Wallet testing must resume the existing run.');
 const selectedCases=verificationCases(args.includes('--card-only'),walletOnly);
 const token=await readToken(),ready=safeReadinessReport(await post('/test/readiness',{},token));verifyExpectedStripeAccount(ready,expectedAccount);if(!ready.constraints.verified||!ready.schema.compatibleWithExistingAdapter)throw Error('Deployed test ledger constraints are not verified.');
 console.log('Confirmed intended Stripe sandbox and existing ledger. No production changes.');
 const directory=resolve(homedir(),'.ygvoice-stripe-sandbox-tests');await mkdir(directory,{recursive:true,mode:0o700});const stateFile=resolve(directory,'active-run.json');let state;
 try{state=JSON.parse(await readFile(stateFile,'utf8'));}catch(error){if(error.code!=='ENOENT')throw Error('Existing test state is unreadable. Preserve it; do not start another run.');}
 if(walletOnly&&!state)throw Error('Existing saved sandbox run required. No new run created.');
 if(args.includes('--new-run')&&state)await writeFile(resolve(directory,'archived-'+state.runId+'.json'),JSON.stringify(state,null,2),{mode:0o600,flag:'wx'});
 if(expectedRunId&&(!state||state.runId!==expectedRunId||args.includes('--new-run')))throw Error('Expected saved run is missing or different; no new run created.');
 if(!state||args.includes('--new-run'))state={version:1,runId:randomUUID(),cases:{}};
 if(state.version!==1||!UUID.test(state.runId||'')||!state.cases||Object.keys(state.cases).some(k=>!paymentCases.some(c=>c.id===k)))throw Error('Unsupported saved run; preserve it for review.');
 for(const item of paymentCases){const entry=state.cases[item.id];if(entry&&JSON.stringify(entry.request)!==JSON.stringify(caseRequest(state.runId,item)))throw Error('Saved request differs from the fixed test plan. Stop without creating a replacement.');}
 const save=async()=>{const tmp=stateFile+'.tmp';await writeFile(tmp,JSON.stringify(state,null,2),{mode:0o600});await rename(tmp,stateFile);};
 const summaryFile=resolve(directory,'sanitized-report.json'),saveSummary=async()=>{await writeFile(summaryFile,JSON.stringify(publicSummary(state),null,2),{mode:0o600});};
 let stopping=false;
 const evidenceFor=async(item,entry,allowCapture=true)=>{if(item.provider==='paypal'){const status=await post('/test/paypal/status',{donationId:entry.session.donationId},token);if(status.refundVerified)return {settled:false,refundVerified:true,status:status.status,provider:'paypal'};if(status.paymentVerified)return verifyPayPalCompletion(status,item,entry.session.donationId);if(allowCapture&&(status.buyerApproved||status.completed))return verifyPayPalCompletion(await post('/test/paypal/capture',{donationId:entry.session.donationId},token),item,entry.session.donationId);return {settled:false,status:status.status,provider:'paypal'};}return verifyLedgerReport(await post('/test/stripe/report',{donationId:entry.session.donationId},token),item,entry.session.donationId);};
 const finishEvidence=async(item,entry,evidence,mutate=true)=>{
  if(item.interaction==='decline'){const check=await post('/test/stripe/scenario-evidence',{donationId:entry.session.donationId,scenario:'decline'},token);entry.scenarioDiagnostics=check.diagnostics||entry.scenarioDiagnostics;entry.declineVerified=entry.declineVerified===true||check.verified===true;if(entry.declineVerified)entry.status='decline_verified_by_provider';}
  if(!evidence.settled&&!evidence.disputeVerified)return evidence;
  if(item.interaction==='dispute'&&!evidence.disputeVerified&&mutate){for(let i=0;i<40&&!stopping;i++){await delay(3000);evidence=await evidenceFor(item,entry,false);if(evidence.disputeVerified)break;}}
  if(item.provider==='stripe'&&item.interaction==='3ds'){const check=await post('/test/stripe/scenario-evidence',{donationId:entry.session.donationId,scenario:'3ds'},token);entry.scenarioDiagnostics=check.diagnostics||entry.scenarioDiagnostics;entry.authenticationVerified=entry.authenticationVerified===true||check.verified===true;}
  if(item.provider==='stripe'&&['apple_pay','google_pay'].includes(item.interaction)){
   const wallet=await post('/test/stripe/wallet-evidence',{donationId:entry.session.donationId,wallet:item.interaction},token);entry.walletVerified=entry.walletVerified===true||wallet.verified===true;
  }
  if(item.provider==='stripe'&&item.frequency==='monthly'&&!evidence.renewalVerified&&mutate){
   await post('/test/stripe/advance-subscription',{donationId:entry.session.donationId,requestId:entry.request.requestId},token);
   console.log('Sandbox renewal requested using an idempotent billing-cycle reset; waiting for its signed invoice event.');
   for(let i=0;i<40&&!stopping;i++){await delay(3000);evidence=await evidenceFor(item,entry,false);if(evidence.renewalVerified)break;}
  }
  if(item.provider==='paypal'&&!evidence.paypalWebhookVerified&&mutate){
   for(let i=0;i<30&&!stopping;i++){await delay(3000);evidence=await evidenceFor(item,entry,false);if(evidence.paypalWebhookVerified)break;}
  }
  return evidence;
 };
 await save();console.log('Resumable run: '+state.runId+'\nPrivate progress: '+stateFile+'\nShare only the final sanitized report, not Session URLs or tokens.');
 if(args.includes('--report')){
  for(const item of selectedCases){const entry=state.cases[item.id];if(!entry?.session)continue;const evidence=await finishEvidence(item,entry,await evidenceFor(item,entry,false),false);entry.evidence=evidence;if(evidence.refundVerified){entry.refundVerified=true;entry.status='refund_verified_by_webhook';}else if(evidence.disputeVerified)entry.status='dispute_verified_by_webhook';else if(evidence.settled&&item.interaction==='decline')entry.status='unexpected_settlement_in_decline_case';else if(evidence.settled)entry.status=item.provider==='paypal'?'verified_sandbox_capture':'settled_by_signed_webhook';await save();}
  await saveSummary();console.log(JSON.stringify(publicSummary(state),null,2));return;
 }
 if(!process.stdin.isTTY)throw Error('Run in an interactive terminal (redirect stdin from /dev/tty if using a combined bash command).');
 const rl=createInterface({input:process.stdin,output:process.stdout});let command='';
 rl.on('line',line=>{const value=line.trim().toLowerCase();if(['s','p','d'].includes(value))command=value;});
 const signal=()=>{stopping=true;command='p';};process.on('SIGINT',signal);
 let lastCreation=0;
 try{for(const item of selectedCases){
  if(stopping||command==='p')break;
  let entry=state.cases[item.id];
  if(entry?.session){const evidence=await finishEvidence(item,entry,await evidenceFor(item,entry));entry.evidence=evidence;if(evidence.refundVerified){entry.refundVerified=true;entry.status='refund_verified_by_webhook';await save();continue;}if(evidence.disputeVerified){entry.status='dispute_verified_by_webhook';await save();continue;}if(evidence.settled){if(item.interaction==='decline'){entry.status='unexpected_settlement_in_decline_case';await save();console.log('Decline case unexpectedly settled; preserving its evidence for investigation, without repeating it.');continue;}entry.status=item.provider==='paypal'?'verified_sandbox_capture':'settled_by_signed_webhook';await save();continue;}if(item.paymentMethod==='ach'&&entry.status==='ACH_pending_not_passed'){await save();console.log(item.id+': existing ACH settlement remains pending; no Checkout reopened.');continue;}if(entry.status==='decline_verified_by_provider'||entry.status==='skipped'&&!walletOnly)continue;}
  if(entry?.status==='skipped'&&!walletOnly)continue;
  command='';entry??={request:caseRequest(state.runId,item),status:'pending'};state.cases[item.id]=entry;await save();
  console.log('\n'+item.id+': '+item.designationId+' · $'+(item.amountCents/100).toFixed(2)+' · '+item.frequency+' · '+item.paymentMethod);
  if(!entry.session){
   await delay(Math.max(0,8000-(Date.now()-lastCreation)));lastCreation=Date.now();
   const session=await post('/test/donations',entry.request,token);validateSession(session,item.provider);entry.session=session;await save();
   const repeat=await post('/test/donations',entry.request,token);validateSession(repeat,item.provider);if(repeat.donationId!==session.donationId||repeat.checkoutReference!==session.checkoutReference)throw Error('Idempotency verification failed. Stop immediately.');entry.idempotencyVerified=true;await save();
  }
  const url=validateSession(entry.session,item.provider);entry.status='pending';
  if(item.interaction==='paypal')console.log('Approve using your PayPal SANDBOX buyer account, not the receiving merchant account. Capture and ledger checks are automatic after approval.');
  else if(item.interaction==='decline')console.log('Use Stripe test card 4000 0000 0000 0002. After the decline is visible, type d then Enter here.');
  else if(item.interaction==='dispute')console.log('Use Stripe dispute test card 4000 0000 0000 0259. The test passes only after signed dispute evidence.');
  else if(item.interaction==='3ds')console.log('Use Stripe 3DS test card 4000 0000 0000 3220; complete the test authentication challenge.');
  else if(item.interaction==='apple_pay'||item.interaction==='google_pay')console.log('Use '+item.interaction+' if available on your eligible device. Its actual wallet type still requires Stripe/device confirmation; type s if unavailable.');
  else if(item.paymentMethod==='ach')console.log('Use ONLY Stripe sandbox bank/Financial Connections test options. Complete test mandate/verification; never enter real bank credentials.');
  else console.log('Use Stripe test card 4242 4242 4242 4242, future expiry and test CVC.');
  console.log('Controls: s + Enter = skip; p + Enter = pause safely. Successful signed webhook evidence advances automatically.');
  const browser=item.interaction==='apple_pay'?'Safari':'Google Chrome';
  try{if(openCheckout&&item.provider==='stripe'&&item.paymentMethod==='card'&&!['apple_pay','google_pay'].includes(item.interaction)){const result=await openCheckout({url,item,session:entry.session});if(result?.outcome==='declined')command='d';}else if(process.platform==='darwin')execFileSync('open',['-a',browser,url],{stdio:'ignore'});else if(process.platform==='linux')execFileSync('xdg-open',[url],{stdio:'ignore'});else throw Error();}
  catch{console.log('Open this private Stripe test URL manually:\n'+url);}
  const deadline=Date.now()+(item.paymentMethod==='ach'?120000:600000);let lastNotice=0;
  while(Date.now()<deadline){
   if(stopping||command==='p'){entry.status='paused';break;}
   if(command==='s'){entry.status='skipped';command='';break;}
   let evidence=await evidenceFor(item,entry);entry.evidence=evidence;
   if(evidence.disputeVerified){entry.status='dispute_verified_by_webhook';break;}
   if(evidence.settled){evidence=await finishEvidence(item,entry,evidence);entry.evidence=evidence;if(item.interaction==='decline'){entry.status='unexpected_settlement_in_decline_case';console.log('Unexpected settlement retained for investigation; remaining independent cases will continue.');break;}entry.status=item.provider==='paypal'?'verified_sandbox_capture':'settled_by_signed_webhook';console.log(item.provider==='paypal'?'Verified sandbox approval/capture and immutable ledger attribution.':'Verified: signed settlement event, correct attribution/amount and unique payment evidence.');break;}
   if(item.interaction==='decline'&&command==='d'){const check=await post('/test/stripe/scenario-evidence',{donationId:entry.session.donationId,scenario:'decline'},token);entry.scenarioDiagnostics=check.diagnostics||entry.scenarioDiagnostics;entry.declineVerified=entry.declineVerified===true||check.verified===true;entry.status=entry.declineVerified?'decline_verified_by_provider':'decline_observed_no_settlement';command='';console.log('No settled gift recorded after your reported decline. The UI observation is manual evidence.');break;}
   if(Date.now()-lastNotice>30000){console.log('Waiting for signed webhook settlement; current ledger status: '+evidence.status);lastNotice=Date.now();}
   await save();await delay(3000);
  }
  if(entry.status==='pending'){entry.status=item.paymentMethod==='ach'?'ACH_pending_not_passed':'webhook_settlement_not_verified';console.log('Not passed yet. Keep the same run; inspect Stripe webhook delivery if payment completed.');if(item.paymentMethod!=='ach')stopping=true;}
  await save();await saveSummary();if(stopping||command==='p')break;
 }}finally{rl.close();process.off('SIGINT',signal);await save();await saveSummary();}
 if(!stopping&&command!=='p')for(const [id,path] of [['mission-card','/test/stripe/refund'],['paypal-general-support','/test/paypal/refund']]){
  const item=selectedCases.find(c=>c.id===id),entry=state.cases[id];if(!item)continue;if(!entry?.session||entry.refundVerified||!entry.evidence?.settled)continue;
  try{await post(path,{donationId:entry.session.donationId,requestId:entry.request.requestId},token);for(let i=0;i<40;i++){await delay(3000);const evidence=await evidenceFor(item,entry,false);entry.evidence=evidence;if(evidence.refundVerified){entry.refundVerified=true;entry.status='refund_verified_by_webhook';break;}}}catch{entry.refundTest='not_verified';}
  await save();await saveSummary();
 }
 console.log('\nSanitized report: '+summaryFile+'\n'+JSON.stringify(publicSummary(state),null,2));
 console.log('Resume with the SAME command; use --report to recheck delayed ACH/renewals without creating Sessions. Sandbox monthly subscriptions remain active until you cancel them in the SANDBOX after testing.');
}
let direct=false;try{direct=!!process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url));}catch{}
if(direct)runSandboxVerification().catch(error=>{console.error(error.message);process.exitCode=1;});
