// Two failed sandbox scenarios only. Existing successful tests and original run stay intact.
import {readFile,writeFile,stat,rename} from 'node:fs/promises';
import {resolve} from 'node:path';import {homedir} from 'node:os';import {randomUUID} from 'node:crypto';import {setTimeout as delay} from 'node:timers/promises';
import {paymentCases,validateSession,verifyLedgerReport} from './run-stripe-sandbox-verification.mjs';
import {createSandboxCardBrowser} from './sandbox-card-browser.mjs';
import {verifiedDirectCardScenario} from './card-scenario-retry-policy.mjs';
import {safeReadinessReport,verifyExpectedStripeAccount} from './check-existing-donation-readiness.mjs';
const runId='d27fceb5-52fe-4989-b13f-81337c4b75dc',account='acct_1UPjs98UB0tJCYmG',base='https://ygvoice-donations-test.andyelft.workers.dev';
let browser,finalReport;
try{
 if(process.argv.length>2)throw Error('No arguments accepted.');
 const dir=resolve(homedir(),'.ygvoice-stripe-sandbox-tests'),originalPath=resolve(dir,'active-run.json'),originalRaw=await readFile(originalPath,'utf8'),original=JSON.parse(originalRaw);
 if(original.runId!==runId)throw Error('Expected original run required; no new run will be created.');
 const tokenPath=resolve(homedir(),'.ygvoice-donation-test-token'),info=await stat(tokenPath),token=(await readFile(tokenPath,'utf8')).trim();if((info.mode&0o077)!==0||token.length<32||/[\r\n]/.test(token))throw Error('Existing owner-only admin token required.');
 const post=async(path,body)=>{const r=await fetch(base+path,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(35000)});if(!r.ok)throw Error('Sandbox API returned HTTP '+r.status+'. Preserve saved attempts.');return r.json();};
 const ready=safeReadinessReport(await post('/test/readiness',{}));verifyExpectedStripeAccount(ready,account);if(!ready.constraints.verified)throw Error('Existing constraints not verified.');
 const file=resolve(dir,'card-scenario-retries.json');let state;try{state=JSON.parse(await readFile(file,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;state={version:1,runId,accountId:account,attempts:{}};}
 if(state.version!==1||state.runId!==runId||state.accountId!==account||!state.attempts||Object.keys(state.attempts).some(x=>!['card-3ds','card-decline'].includes(x)))throw Error('Unexpected retry state; do not overwrite it.');
 const save=async()=>{await writeFile(file+'.tmp',JSON.stringify(state,null,2),{mode:0o600});await rename(file+'.tmp',file);};
 const report=async()=>{const result={runId,accountId:account,originalRunFileUnchanged:(await readFile(originalPath,'utf8'))===originalRaw,scenarios:Object.fromEntries(Object.entries(state.attempts).map(([id,e])=>[id,{originalDonationId:e.originalDonationId,retryDonationId:e.session?.donationId,verified:e.verified===true,diagnostics:e.diagnostics,evidence:e.evidence||null}])),bothFailedScenariosResolved:['card-3ds','card-decline'].every(id=>state.attempts[id]?.verified===true),liveCheckoutEnabled:false,liveActivationReady:false,finalApprovalRequired:true};await writeFile(resolve(dir,'card-scenario-retries-report.json'),JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result,null,2));};
 finalReport=report;
 await save();
 for(const id of ['card-3ds','card-decline']){
  const item=paymentCases.find(x=>x.id===id),scenario=item.interaction,source=original.cases[id];if(!source?.session?.donationId)throw Error('Original scenario transaction missing.');
  let entry=state.attempts[id];if(entry?.verified){console.log(id+': prior retry passed; no payment repeated.');continue;}
  // Inspect the ORIGINAL transaction before permitting a single new attempt.
  const prior=await post('/test/stripe/scenario-evidence',{donationId:source.session.donationId,scenario});
  if(prior.diagnosticsVersion!==1)throw Error('Existing diagnostic endpoint required. No deployment/configuration attempted.');
  if(verifiedDirectCardScenario(prior,scenario)){state.attempts[id]={originalDonationId:source.session.donationId,verified:true,diagnostics:prior.diagnostics};await save();continue;}
  if(prior.diagnostics?.cardLast4!=='4242'||prior.diagnostics?.wallet!=='link'||prior.diagnostics?.paymentStatus!=='succeeded')throw Error('Original anomaly differs from the reviewed Link/4242 report; stop without creating a replacement.');
  entry??={originalDonationId:source.session.donationId,request:{provider:'stripe',designationId:'general-support',amountCents:1000,frequency:'once',paymentMethod:'card',requestId:randomUUID()},verified:false};
  const r=entry.request;if(entry.originalDonationId!==source.session.donationId||r?.provider!=='stripe'||r.designationId!=='general-support'||r.amountCents!==1000||r.frequency!=='once'||r.paymentMethod!=='card'||!/^[a-f0-9-]{36}$/i.test(r.requestId||''))throw Error('Saved retry request differs; stop.');
  state.attempts[id]=entry;await save();
  if(!entry.session){entry.session=await post('/test/donations',entry.request);validateSession(entry.session);await save();}
  const check=()=>post('/test/stripe/scenario-evidence',{donationId:entry.session.donationId,scenario});
  let current=await check();entry.diagnostics=current.diagnostics;
  if(current.diagnostics?.paymentStatus==='succeeded'&&!verifiedDirectCardScenario(current,scenario)){await save();throw Error('Retry settled without expected direct-card proof. No replacement will be created automatically.');}
  if(!verifiedDirectCardScenario(current,scenario)){
   browser??=await createSandboxCardBrowser();
   console.log(id+': opening the single saved retry in a fresh private context. Use only the prefilled test card; do not choose Link. Complete any Stripe test-authentication prompt.');
   await browser.openCheckout({url:validateSession(entry.session),item,session:entry.session});
   for(let i=0;i<80;i++){current=await check();entry.diagnostics=current.diagnostics;await save();if(verifiedDirectCardScenario(current,scenario)||current.diagnostics?.paymentStatus==='succeeded')break;await delay(3000);}
  }
  if(verifiedDirectCardScenario(current,scenario)){
   if(scenario==='3ds'){
    // Authenticated payment must also have its signed, attributed settlement evidence.
    for(let i=0;i<30;i++){entry.evidence=verifyLedgerReport(await post('/test/stripe/report',{donationId:entry.session.donationId}),item,entry.session.donationId);if(entry.evidence.settled)break;await delay(3000);}
    entry.verified=entry.evidence?.settled===true;
   }else entry.verified=true;
  }
  await save();await report();
  if(!entry.verified)throw Error(id+' remains unverified. Preserve this attempt; no successful tests or replacement payments repeated.');
 }
 await report();
 console.log('Only the two formerly invalid scenarios were checked. Share card-scenario-retries-report.json. Original run, successful tests and production remain unchanged.');
}catch(error){try{await finalReport?.();}catch{}console.error(error.message);process.exitCode=1;}finally{await browser?.close();}
