// Explicit operator test only. Creates ONE sandbox Session, never submits a payment.
import {readFile,stat,writeFile} from 'node:fs/promises';import {homedir} from 'node:os';import{resolve}from'node:path';
const origin='https://ygvoice-donations-test.andyelft.workers.dev';
const file=process.argv[2];if(!file){console.error('Usage: node scripts/test-centralized-stripe-sandbox.mjs <request.json> [--report]');process.exitCode=1;}
else try{
 const path=resolve(file),input=JSON.parse(await readFile(path,'utf8')),tokenFile=resolve(homedir(),'.ygvoice-donation-test-token'),info=await stat(tokenFile);
 if(process.platform!=='win32'&&(info.mode&0o077)!==0)throw Error('Admin-token file must be owner-only.');
 const token=(await readFile(tokenFile,'utf8')).trim();if(token.length<32||/[\r\n]/.test(token))throw Error('Existing admin token required.');
 const report=process.argv.includes('--report'),sessionFile=path+'.session.json';
 const saved=report?JSON.parse(await readFile(sessionFile,'utf8')):null;
 const response=await fetch(origin+(report?'/test/stripe/report':'/test/donations'),{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(report?{donationId:saved.donationId}:input),signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error('Test Worker returned HTTP '+response.status+'. No success is claimed; keep the same request ID.');
 const data=await response.json();if(data.testMode!==true)throw Error('Expected sandbox response.');
 if(report){console.log(JSON.stringify(data,null,2));}
 else {
  if(!/^cs_test_[a-zA-Z0-9]+$/.test(data.checkoutReference||''))throw Error('Expected a test Session.');
  const url=new URL(data.approvalURL);if(url.origin!=='https://checkout.stripe.com'||url.username||url.password)throw Error('Invalid Checkout destination.');
  await writeFile(sessionFile,JSON.stringify(data,null,2),{mode:0o600});
  console.log('Sandbox Session ready. Open this URL and use Stripe test details only:\n'+url.href+'\nAfter webhook delivery, rerun with --report. Keep the same request file for retries.');
 }
}catch{console.error('Sandbox test did not complete. Check the existing test configuration and local request/token files; no credential or raw provider response was printed.');process.exitCode=1;}
