// Standalone, single-purpose local probe. No deployments, setup, key replacement or payments.
import {createHmac,randomUUID} from 'node:crypto';import {realpathSync} from 'node:fs';import {fileURLToPath} from 'node:url';import {createInterface} from 'node:readline/promises';import {Writable} from 'node:stream';
const base='https://ygvoice-contact.andyelft.workers.dev',accountId='acct_1UPjs09zTn6gsqhi';
const required=['accountMatched','liveKeyVerified','checkoutPermissionProbePassed','cardCapabilityVerified','cardConfigurationVerified','walletRestrictionsVerified','webhookConfigured','webhookSecretPresent'];
function assertConfigured(p){if(p?.accountId!==accountId||p?.liveCheckoutEnabled!==false||p?.verificationErrors?.length!==0||!required.every(k=>p[k]===true))throw Error('Current production prerequisites are not verified. Nothing was configured or activated.');}
export async function probeProductionWebhook({readSecret,send=fetch}={}){
 const preflight=async()=>{const r=await send(base+'/api/donations/preflight',{headers:{Origin:'https://ygvoice.org'},redirect:'manual',signal:AbortSignal.timeout(35000)});if(!r.ok)throw Error('Readiness request returned HTTP '+r.status+'. No settings changed.');const p=await r.json();assertConfigured(p);return p;};
 const before=await preflight();let result=before,receipt=null,secret;
 try{
  if(!before.signedWebhookProbeVerified){
   secret=(await readSecret()).trim();if(!/^whsec_\S+$/.test(secret))throw Error('No valid signing secret supplied. No probe sent.');
   const timestamp=Math.floor(Date.now()/1000),body=JSON.stringify({id:'evt_'+randomUUID().replaceAll('-',''),api_version:'2026-09-30.endive',livemode:false,type:'checkout.session.completed',data:{object:{id:'cs_test_signatureprobe'}}}),signature=createHmac('sha256',secret).update(timestamp+'.'+body).digest('hex');
   secret=undefined;
   const response=await send(base+'/api/donations/stripe/webhook',{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json','Stripe-Signature':'t='+timestamp+',v1='+signature},body,signal:AbortSignal.timeout(35000)});
   if(!response.ok)throw Error('Probe returned HTTP '+response.status+'. Existing settings were not changed. Check readiness before retrying.');
   receipt=await response.json();if(receipt.ignoredTestEvent!==true||receipt.paymentConfirmed!==false)throw Error('Expected nonfinancial probe acknowledgement was not received. Activation remains unapproved.');
   result=await preflight();
  }
  if(result.signedWebhookProbeVerified!==true||result.readyForActivationApproval!==true)throw Error('Probe/readiness is not yet verified. No activation performed.');
  return {accountId,probeAlreadyVerified:before.signedWebhookProbeVerified===true,signedWebhookProbeVerified:true,readyForActivationApproval:true,liveCheckoutEnabled:false,paymentCreated:false,configurationChanged:false,stripeOriginatedDeliveryVerified:result.actualLiveEventObserved===true,finalApprovalRequired:true,...(receipt?{acknowledgement:{ignoredTestEvent:true,paymentConfirmed:false}}:{})};
 }finally{secret=undefined;}
}
async function main(){
 if(process.argv.length>2||!process.stdin.isTTY)throw Error('Run locally in Terminal with stdin from /dev/tty. No secrets in command arguments.');
 const result=await probeProductionWebhook({readSecret:async()=>{process.stderr.write('Paste the existing LIVE destination signing secret (whsec_…, hidden). Do not use a Stripe CLI listen secret.\n');const hidden=new Writable({write(chunk,encoding,done){done();}});hidden.isTTY=true;const rl=createInterface({input:process.stdin,output:hidden,terminal:true});try{return await rl.question('');}finally{rl.close();process.stderr.write('\n');}}});
 console.log(JSON.stringify(result,null,2));
}
let direct=false;try{direct=!!process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url));}catch{}
if(direct)main().catch(error=>{console.error(error.message);process.exitCode=1;});
