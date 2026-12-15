// One resumable owner procedure; no live-enable operation, no sandbox test execution.
import {readFile,writeFile,mkdir} from 'node:fs/promises';import {realpathSync} from 'node:fs';
import {resolve} from 'node:path';import {homedir} from 'node:os';import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline/promises';import {Writable} from 'node:stream';import {execFileSync} from 'node:child_process';import {randomUUID} from 'node:crypto';import {setTimeout as delay} from 'node:timers/promises';
import {stageCentralizedProduction} from './stage-centralized-production.mjs';import {activeVersion} from './prepare-existing-donation-readiness.mjs';
import {pendingProductionActions} from './production-readiness-policy.mjs';import {STRIPE_TEST_EVENTS} from '../worker/stripe-verification.mjs';import {preparePages} from './prepare-pages.mjs';
const base='https://ygvoice-contact.andyelft.workers.dev',webhook=base+'/api/donations/stripe/webhook',root=resolve(import.meta.dirname,'..');
export async function runProductionProcedure(io){
 let report,signingSecret,releasePrepared=false,releaseArtifact;const completed=[];
 const finish=async(error)=>{const result={preflight:report||null,completedActions:completed,remainingActions:report?.liveCheckoutEnabled===false?pendingProductionActions(report):['service_verification'],readyForActivationApproval:report?.liveCheckoutEnabled===false&&report?.readyForActivationApproval===true&&releasePrepared&&!error,activationPerformed:false,websitePublished:false,successfulSandboxEvidencePreserved:true,completedPaymentTestsRepeated:false,finalApprovalRequired:true,releaseArtifact:releaseArtifact||null,...(error?{stoppedReason:error}:{})};await io.save(result);return result;};
 try{
  report=await io.stage();
  for(let cycle=0;cycle<4;cycle++){
   const actions=pendingProductionActions(report);
   if(actions.includes('live_credential')){
    const key=await io.secret('The current credential is '+report.credentialKind+'. Enter the intended LIVE Stripe key locally; it will be stored only as CENTRALIZED_STRIPE_SECRET_KEY. Existing STRIPE_SECRET_KEY remains unchanged.');
    if(!/^(?:sk|rk)_live_\S+$/.test(key||''))return finish('A live credential was not supplied. Existing credentials preserved.');
    await io.putSecret('CENTRALIZED_STRIPE_SECRET_KEY',key);completed.push('Dedicated live credential stored; existing project key untouched.');report=await io.refresh();continue;
   }
   if(actions.includes('service_verification'))return finish('Existing production service could not be verified. No further settings changed.');
   if(actions.includes('credential_permissions_or_provider_access')){
    if(!await io.dashboard({kind:'permissions',errors:report.verificationErrors}))return finish('Paused for provider access/permissions.');
    report=await io.refresh();continue;
   }
   break;
  }
  if(pendingProductionActions(report).some(x=>['live_credential','service_verification','credential_permissions_or_provider_access','account_identity'].includes(x)))return finish('Credential/account verification remains incomplete.');
  for(let attempt=0;!report.accountMatched&&attempt<3;attempt++){
   const confirmed=await io.confirmAccount(report.accountId);
   if(confirmed==='KEY'){
    const key=await io.secret('Enter the intended organization LIVE key locally. The legacy project credential will not be changed.');
    if(!/^(?:sk|rk)_live_\S+$/.test(key||''))return finish('Correct receiving-account credential not supplied. Existing project credential preserved.');
    await io.putSecret('CENTRALIZED_STRIPE_SECRET_KEY',key);report=await io.refresh();completed.push('Owner-selected centralized receiving credential stored separately.');
    if(pendingProductionActions(report).includes('credential_permissions_or_provider_access')){if(!await io.dashboard({kind:'permissions',errors:report.verificationErrors}))return finish('Paused for intended-account key permissions.');report=await io.refresh();}
    if(!report.accountId||pendingProductionActions(report).some(x=>['live_credential','service_verification','credential_permissions_or_provider_access'].includes(x)))return finish('Intended receiving-account access remains incomplete.');
    continue;
   }
   if(confirmed!==report.accountId)return finish('Receiving-account ownership not confirmed.');
   report=await io.stage({accountId:confirmed});completed.push('Owner-confirmed receiving account saved.');
  }
  if(!report.accountMatched)return finish('Receiving-account ownership still unconfirmed. No activation performed.');
  for(let cycle=0;cycle<3;cycle++){
   const pending=pendingProductionActions(report),tasks=pending.filter(x=>['stripe_account_readiness','card_only_settings','production_webhook','checkout_permission_verification','credential_permissions_or_provider_access'].includes(x));
   if(!tasks.length)break;
   if(!await io.dashboard({kind:'settings',tasks,errors:report.verificationErrors||[],webhookURL:webhook,events:STRIPE_TEST_EVENTS,apiVersion:'2026-09-30.endive'}))return finish('Paused for owner dashboard actions.');
   report=await io.refresh();
  }
  if(pendingProductionActions(report).some(x=>['stripe_account_readiness','card_only_settings','production_webhook','checkout_permission_verification','credential_permissions_or_provider_access'].includes(x)))return finish('Provider settings/capabilities remain incomplete. Successful phases preserved.');
  if(!report.signedWebhookProbeVerified){
   signingSecret=await io.secret('Enter the signing secret for THIS live webhook destination locally (hidden). It is never written to logs or files.');
   if(!/^whsec_\S+$/.test(signingSecret||''))return finish('A webhook signing secret was not supplied. Existing credentials preserved.');
   if(!report.webhookSecretPresent){await io.putSecret('STRIPE_WEBHOOK_SECRET',signingSecret);completed.push('Missing production webhook secret encrypted.');report=await io.refresh();}
   let verified=await io.probe(signingSecret);
   if(!verified){
    if(!await io.confirmWebhookUpdate())return finish('Signature probe could not be verified; the existing stored value was preserved.');
    await io.putSecret('STRIPE_WEBHOOK_SECRET',signingSecret);completed.push('Owner-authorized production webhook secret aligned.');verified=await io.probe(signingSecret);
   }
   signingSecret=undefined;
   if(!verified)return finish('Signature verification remains incomplete. No payment confirmation claimed.');
   completed.push('Signed nonfinancial webhook probe verified.');report=await io.refresh();
  }
  if(report.readyForActivationApproval===true){releaseArtifact=await io.prepareRelease();if(!releaseArtifact?.sourceCommit||!releaseArtifact?.path)throw Error('Reviewed release identity missing.');releasePrepared=true;completed.push('Reviewed Pages artifact prepared locally; not published.');}
  return finish();
 }catch{return finish('Procedure stopped safely. No activation performed. Successful phases remain saved in the existing services; the same procedure resumes them.');}
 finally{signingSecret=undefined;}
}
async function main(){
 if(process.argv.length>2||!process.stdin.isTTY)throw Error('Run this procedure interactively, with stdin from /dev/tty.');
 const directory=resolve(homedir(),'.ygvoice-production-verification');await mkdir(directory,{recursive:true,mode:0o700});
 const command=(args,input)=>{try{return execFileSync('npx',['--yes','wrangler@4.173.1',...args,'--config',resolve(root,'worker/wrangler.toml')],{cwd:root,encoding:'utf8',stdio:['pipe','pipe','pipe'],...(input?{input}:{}),timeout:240000,env:{...process.env,WRANGLER_SEND_METRICS:'false'}});}catch{throw Error('Existing Cloudflare operation failed. No credential values printed.');}};
 const ask=async(message,hidden=false)=>{process.stderr.write(message+'\n');const output=hidden?new Writable({write(chunk,encoding,done){done();}}):process.stdout;if(hidden)output.isTTY=true;const rl=createInterface({input:process.stdin,output,terminal:true});try{return (await rl.question(hidden?'':'> ')).trim();}finally{rl.close();if(hidden)process.stderr.write('\n');}};
 const refresh=async()=>{let last;for(let i=0;i<3;i++){try{const r=await fetch(base+'/api/donations/preflight',{headers:{Origin:'https://ygvoice.org'},redirect:'error',signal:AbortSignal.timeout(35000)});if(r.status===429)throw Error('Readiness rate limit reached; retain state and resume later.');const value=await r.json();if(value.liveCheckoutEnabled!==false)throw Error('Centralized checkout must remain OFF.');if(value.integrationRevision)return value;last=Error('Preflight unavailable.');}catch(error){last=error;}if(i<2)await delay(3000);}throw last;};
 const snapshot=()=>{const id=activeVersion(JSON.parse(command(['deployments','list','--json']))),v=JSON.parse(command(['versions','view',id,'--json']));if(v.id!==id||v.resources.bindings.some(b=>b.name==='CENTRALIZED_STRIPE_LIVE_ENABLED'&&b.text==='true'))throw Error('Concurrent activation or invalid deployment.');return v;};
 const io={
  stage:options=>stageCentralizedProduction({...options,quiet:true}),refresh,
  secret:message=>ask(message+' Press Enter without a value to pause.',true),
  confirmAccount:id=>ask('Independently confirm in the LIVE Stripe dashboard that '+id+' belongs to Your Global Voice, then type that exact account ID. If it is NOT your intended account, type KEY to supply the correct live credential separately. Enter alone pauses.'),
  dashboard:async info=>{
   console.log('\nONE OWNER DASHBOARD STEP — current gaps only:\n'+JSON.stringify(info,null,2));
   if(info.kind==='permissions')console.log('While in the same dashboard, inspect the existing card-only settings and this webhook destination; change only missing settings, never duplicate the destination.\n'+JSON.stringify({webhookURL:webhook,events:STRIPE_TEST_EVENTS,apiVersion:'2026-09-30.endive'},null,2));
   console.log('Use the existing LIVE Stripe account. For settings gaps: Cards ON; Link, Apple Pay and Google Pay OFF. Reuse the exact webhook URL if it exists; do not duplicate it. For permission gaps: allow the reported reads and Checkout Sessions Write on the existing restricted key. Account onboarding requirements must be completed by its owner.');
   return (await ask('After completing only these gaps, type DONE to continue here, or press Enter to pause.')).toUpperCase()==='DONE';
  },
  confirmWebhookUpdate:async()=> (await ask('The signature probe was not accepted. Existing credentials are unchanged. Only if you independently confirmed this destination needs secret alignment, type UPDATE to update STRIPE_WEBHOOK_SECRET with the supplied secret, preserving rollback; Enter pauses without changes.'))==='UPDATE',
  putSecret:async(name,value)=>{
   if(!['CENTRALIZED_STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET'].includes(name))throw Error('Secret name not allowed.');
   const before=snapshot(),backup=resolve(directory,'before-'+name+'-'+Date.now()+'.json');await writeFile(backup,JSON.stringify(before,null,2),{mode:0o600});
   if(snapshot().id!==before.id)throw Error('Concurrent deployment; stop.');
   command(['secret','put',name],value+'\n');
   let after;for(let attempt=0;attempt<5;attempt++){after=snapshot();if(after.resources.bindings.some(b=>b.name===name&&b.type==='secret_text'))break;if(attempt<4)await delay(1500);}
   const without=list=>JSON.stringify(list.filter(b=>b.name!==name).sort((a,b)=>a.name.localeCompare(b.name)));
   if(without(before.resources.bindings)!==without(after.resources.bindings)||!after.resources.bindings.some(b=>b.name===name&&b.type==='secret_text'))throw Error('Unexpected binding change; inspect preserved snapshot.');
   await delay(2000);
   for(let attempt=0;attempt<3;attempt++){
    const seen=await refresh();
    const installed=name==='STRIPE_WEBHOOK_SECRET'?seen.webhookSecretPresent:seen.credentialSource==='centralized_secret'&&!seen.verificationErrors?.some(e=>e.check==='account_identity'&&e.reason==='authentication_rejected');
    if(installed)break;if(attempt<2)await delay(2000);
   }
  },
  probe:async secret=>{
   const timestamp=Math.floor(Date.now()/1000),body=JSON.stringify({id:'evt_'+randomUUID().replaceAll('-',''),api_version:'2026-09-30.endive',livemode:false,type:'checkout.session.completed',data:{object:{id:'cs_test_signatureprobe'}}}),key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']),mac=new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(timestamp+'.'+body))),sig=Array.from(mac,b=>b.toString(16).padStart(2,'0')).join('');
   for(let attempt=0;attempt<3;attempt++){const r=await fetch(webhook,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','Stripe-Signature':'t='+timestamp+',v1='+sig},body,signal:AbortSignal.timeout(35000)});if(r.ok){const result=await r.json();if(result.ignoredTestEvent===true&&result.paymentConfirmed===false)return true;}if(attempt<2)await delay(2000);}return false;
  },
  prepareRelease:async()=>{const sourceCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),folder=resolve(directory,'pages-candidate-'+Date.now());await preparePages(folder,base);const info={sourceCommit,path:folder,published:false};await writeFile(resolve(directory,'reviewed-release.json'),JSON.stringify(info,null,2),{mode:0o600});console.log('Prepared approved website artifact locally: '+folder);return info;},
  save:async report=>{await writeFile(resolve(directory,'final-readiness.json'),JSON.stringify(report,null,2),{mode:0o600});console.log('\nFINAL REPORT\n'+JSON.stringify(report,null,2));console.log('Saved final-readiness.json. No live activation performed.');}
 };
 const result=await runProductionProcedure(io);if(!result.readyForActivationApproval)process.exitCode=2;
}
let direct=false;try{direct=!!process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url));}catch{}
if(direct)main().catch(()=>{console.error('Production preparation stopped safely. No credentials printed; no activation performed. Preserve the latest report and resume this same procedure.');process.exitCode=1;});
