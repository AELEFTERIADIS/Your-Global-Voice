// Consolidated authenticated-Mac execution. No production deployment/activation.
import{execFileSync}from'node:child_process';import{readFile,stat}from'node:fs/promises';import{resolve}from'node:path';import{homedir}from'node:os';
import{createDonationReviewServer}from'./donation-review-server.mjs';import{runSandboxVerification}from'./run-stripe-sandbox-verification.mjs';import{createSandboxCardBrowser}from'./sandbox-card-browser.mjs';
const base='https://ygvoice-donations-test.andyelft.workers.dev',root=resolve(import.meta.dirname,'..');
try{
 const cardOnly=process.argv.includes('--card-only');
 const reportOnly=process.argv.includes('--report'),resumeOnly=process.argv.includes('--resume-only')||cardOnly;if(process.argv.slice(2).some(x=>!['--report','--resume-only','--card-only'].includes(x)))throw Error('Usage: complete-donation-sandbox.mjs [--report | --resume-only]');
 const tokenFile=resolve(homedir(),'.ygvoice-donation-test-token'),info=await stat(tokenFile),token=(await readFile(tokenFile,'utf8')).trim();if((process.platform!=='win32'&&(info.mode&0o077)!==0)||token.length<32||/[\r\n]/.test(token))throw Error('Existing owner-only test admin token file required.');
 const call=async(path,body)=>{const response=await fetch(base+path,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(35000)});if(!response.ok)throw Error(path+' returned HTTP '+response.status);return response.json();};
 if(reportOnly){await runSandboxVerification(['--report',...(cardOnly?['--card-only']:[])],{expectedRunId:cardOnly?'d27fceb5-52fe-4989-b13f-81337c4b75dc':undefined});console.log(JSON.stringify(await call('/test/activation-readiness',{}),null,2));}
 else {
  const ready=await call('/test/readiness',{});if(ready.integrationRevision!=='shared-donation-system-v1'||ready.sandboxCheckoutEnabled!==true){
   if(resumeOnly)throw Error('Resume requires the existing integration; no deployment or configuration attempted.');
   execFileSync(process.execPath,[resolve(root,'scripts/upgrade-existing-stripe-sandbox.mjs'),'--account-confirmed','acct_1UPjs98UB0tJCYmG','--exposed-key-revoked-and-replaced','--sandbox-testing'],{cwd:root,stdio:'inherit'});
  }else console.log('Existing Worker already has this sandbox integration; deployment and migration skipped.');
  const setup=[];
  try{if(!resumeOnly){const configured=await call('/test/paypal/configure-webhook',{});console.log('PayPal sandbox destination verified/reused: '+configured.webhookId);}}catch{setup.push('PayPal Sandbox app webhook permission/configuration was not verified. No duplicate destination was intentionally created.');}
  execFileSync(process.execPath,[resolve(root,'scripts/build.mjs')],{cwd:root,stdio:'inherit'});
  const server=await createDonationReviewServer({token,cardOnly});await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
  const preview='http://127.0.0.1:'+server.address().port+'/donate.html';console.log('Actual approved Donate forms, private interactive SANDBOX review:\n'+preview+'\nThe public website and live checkout are unchanged.');
  try{if(process.platform==='darwin')execFileSync('open',['-a','Google Chrome',preview],{stdio:'ignore'});}catch{}
  let browser;try{browser=await createSandboxCardBrowser();}catch{console.log('Automatic sandbox card entry is unavailable here. Hosted test windows will open for manual completion.');}
  const cleanup=async()=>{server.close();try{await browser?.close();}catch{}process.exitCode=0;};
  try{await runSandboxVerification(cardOnly?['--card-only']:[],{openCheckout:browser?.openCheckout,expectedRunId:cardOnly?'d27fceb5-52fe-4989-b13f-81337c4b75dc':undefined});}catch{setup.push('Payment verification stopped. Resume the same command; saved request IDs prevent intentional duplicate charges.');}
  let activation;try{activation=await call('/test/activation-readiness',{});}catch{setup.push('Final sandbox evidence report was unavailable; successful activation is not claimed.');}
  console.log('FINAL CHECKLIST\n'+JSON.stringify({setup,activation,manualOnly:['Complete provider bank/wallet/buyer authentication when a hosted test requires it.','Resolve any missing sandbox evidence listed above; incomplete/pending tests are not passes.','Authorize live credentials/receiving accounts and explicitly approve final live activation only after successful testing.'],liveCheckoutEnabled:false},null,2));
  console.log('The interactive preview remains running. Ctrl+C closes the private preview/browser. Re-run this SAME command to resume; --report checks existing payments without new Sessions.');process.once('SIGINT',cleanup);
 }
}catch{console.error('Authenticated sandbox execution stopped. Check existing Mac/Cloudflare access and retain the saved run. No credentials or raw provider responses were printed; production success is not claimed.');process.exitCode=1;}
