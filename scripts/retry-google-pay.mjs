// One isolated Google Pay retry on the existing sandbox. Original run is never rewritten.
import {readFile,writeFile,rename,stat} from 'node:fs/promises';import {realpathSync} from 'node:fs';import {homedir} from 'node:os';import {resolve} from 'node:path';import {randomUUID} from 'node:crypto';import {execFileSync} from 'node:child_process';import {setTimeout as delay} from 'node:timers/promises';import {fileURLToPath} from 'node:url';
import {validateSession,verifyLedgerReport} from './run-stripe-sandbox-verification.mjs';
export const googleRetryCase=Object.freeze({designationId:'general-support',amountCents:1000,frequency:'once',paymentMethod:'card'});
const origin='https://ygvoice-donations-test.andyelft.workers.dev',runId='d27fceb5-52fe-4989-b13f-81337c4b75dc',uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function googleRetryRequest(requestId){if(!uuid.test(requestId||''))throw Error('Valid saved retry UUID required.');return {provider:'stripe',...googleRetryCase,requestId};}
export function googleRetryVerified(evidence,wallet){return evidence?.settled===true&&evidence.settledGifts===1&&evidence.uniquePayments===1&&evidence.signedEvents>=1&&wallet?.testMode===true&&wallet.verified===true&&wallet.actualWallet==='google_pay';}
export async function retryGooglePay(args=process.argv.slice(2),{directory=resolve(homedir(),'.ygvoice-stripe-sandbox-tests'),operatorTokenFile=resolve(homedir(),'.ygvoice-donation-test-token'),send=fetch,platform=process.platform,openChrome=url=>execFileSync('open',['-a','Google Chrome',url],{stdio:'ignore'}),sleep=delay}={}){
 if(args.some(x=>x!=='--report')||args.length>1)throw Error('Usage: retry-google-pay.mjs [--report]');
 const reportOnly=args.includes('--report'),dir=directory,original=resolve(dir,'active-run.json'),raw=await readFile(original,'utf8'),state=JSON.parse(raw);
 if(state.runId!==runId||!uuid.test(state.cases?.['google-pay']?.session?.donationId||''))throw Error('Original saved Google Pay attempt not found. No new run created.');
 const tokenFile=operatorTokenFile,info=await stat(tokenFile),token=(await readFile(tokenFile,'utf8')).trim();if((info.mode&0o077)!==0||token.length<32||/[\r\n]/.test(token))throw Error('Existing owner-only sandbox admin token required.');
 const post=async(path,input)=>{const r=await send(origin+path,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(35000)});if(!r.ok)throw Error('Existing sandbox '+path+' returned HTTP '+r.status+'. Preserve this retry; no replacement will be created.');const value=await r.json();if(value.testMode!==true)throw Error('Sandbox mode not verified.');return value;};
 const path=resolve(dir,'google-pay-isolated-retry.json');let saved;
 try{saved=JSON.parse(await readFile(path,'utf8'));}catch(error){if(error.code!=='ENOENT')throw error;}
 const publish=async()=>{
  const unchanged=(await readFile(original,'utf8'))===raw;
  const result={runId,originalDonationId:state.cases['google-pay'].session.donationId,retryDonationId:saved?.session?.donationId||null,googlePayVerified:saved?.verified===true,status:saved?.status||'not_started',evidence:saved?.evidence||null,wallet:saved?.wallet?{verified:saved.wallet.verified===true,actualWallet:saved.wallet.actualWallet}:null,diagnostics:saved?.diagnostics||null,originalRunFileUnchanged:unchanged,productionChanged:false,completedTestsRepeated:false};
  await writeFile(resolve(dir,'google-pay-isolated-report.json'),JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result,null,2));if(!unchanged)throw Error('Original run changed concurrently. Stop.');
 };
 const persist=async()=>{await writeFile(path+'.tmp',JSON.stringify(saved,null,2),{mode:0o600});await rename(path+'.tmp',path);};
 if(saved){if(saved.runId!==runId||saved.originalDonationId!==state.cases['google-pay'].session.donationId||JSON.stringify(saved.request)!==JSON.stringify(googleRetryRequest(saved.request?.requestId)))throw Error('Saved retry differs. Preserve it; no new attempt created.');}
 else{
  if(reportOnly){await publish();return;}
  const check=await post('/test/stripe/google-pay-diagnostics',{donationId:state.cases['google-pay'].session.donationId});
  if(check.accountMatched!==true||check.configuration?.googlePayAvailable!==true||check.configuration.googlePayPreference!=='on')throw Error('Google Pay is not yet reported available and ON by the existing sandbox configuration. No new checkout created.');
  saved={runId,originalDonationId:state.cases['google-pay'].session.donationId,request:googleRetryRequest(randomUUID()),status:'prepared',verified:false};
  // Exclusive creation prevents two local invocations from allocating separate retries.
  await writeFile(path,JSON.stringify(saved,null,2),{mode:0o600,flag:'wx'});
 }
 if(!saved.session){if(reportOnly){await publish();return;}saved.session=await post('/test/donations',saved.request);validateSession(saved.session);if(saved.session.donationId===saved.originalDonationId)throw Error('Retry reused original donation unexpectedly.');saved.status='checkout_created';await persist();}
 const inspect=async()=>{
  saved.evidence=verifyLedgerReport(await post('/test/stripe/report',{donationId:saved.session.donationId}),googleRetryCase,saved.session.donationId);
  if(saved.evidence.settled){saved.wallet=await post('/test/stripe/wallet-evidence',{donationId:saved.session.donationId,wallet:'google_pay'});saved.verified=googleRetryVerified(saved.evidence,saved.wallet);saved.status=saved.verified?'google_pay_verified':'settled_using_another_method';}
  saved.diagnostics=await post('/test/stripe/google-pay-diagnostics',{donationId:saved.session.donationId});await persist();
 };
 await inspect();
 if(reportOnly||saved.evidence.settled||saved.diagnostics.sessionStatus!=='open'){await publish();return;}
 if(platform!=='darwin')throw Error('Open this saved retry from your authenticated Mac in Google Chrome. No further checkout created.');
 const url=validateSession(saved.session);openChrome(url);
 console.log('Opened ONE Google Pay sandbox retry in Chrome. Choose Google Pay only. Leave this Terminal open; settlement and actual wallet verification are automatic. No other scenarios will run.');
 let stopped=false;const stop=()=>{stopped=true;};process.on('SIGINT',stop);
 try{
  const deadline=Date.now()+600000;
  while(!stopped&&Date.now()<deadline&&!saved.evidence.settled){await sleep(4000);if(stopped)break;await inspect();if(saved.diagnostics.sessionStatus==='expired')break;}
 }finally{process.off('SIGINT',stop);await persist();await publish();}
}
let direct=false;try{direct=!!process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url));}catch{}
if(direct){console.log('Resuming the isolated Google Pay sandbox retry.');retryGooglePay().catch(error=>{console.error(error.message);process.exitCode=1;});}
