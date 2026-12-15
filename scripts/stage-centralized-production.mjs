// Existing production service, code-only staging. NEVER activates or creates a payment.
import {setTimeout as delay} from 'node:timers/promises';
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';import {resolve} from 'node:path';import {homedir,tmpdir} from 'node:os';import {execFileSync} from 'node:child_process';
import {realpathSync} from 'node:fs';import {fileURLToPath} from 'node:url';
import {PRODUCTION_REVISION} from '../worker/centralized-stripe-production.mjs';
import {activeVersion} from './prepare-existing-donation-readiness.mjs';
import {STRIPE_TEST_EVENTS,STRIPE_WEBHOOK_API_VERSIONS} from '../worker/stripe-verification.mjs';
import {sanitizedProductionInventory} from './audit-production-donations.mjs';
const root=resolve(import.meta.dirname,'..'),config=resolve(root,'worker/wrangler.toml'),base='https://ygvoice-contact.andyelft.workers.dev',baseline='f07d14b1-2335-4aad-8334-00db7a7a1a31';
export async function stageCentralizedProduction({accountId,quiet=false}={}){
 if(accountId!==undefined&&!/^acct_[A-Za-z0-9]+$/.test(accountId))throw Error('Invalid confirmed account ID.');
 const preflight=async()=>{
  for(let attempt=0;attempt<31;attempt++){
   const r=await fetch(base+'/api/donations/preflight',{headers:{Origin:'https://ygvoice.org'},redirect:'error',signal:AbortSignal.timeout(35000)});
   if(r.status===429){if(attempt===30)throw Error('Existing readiness rate limit persists; no configuration was changed.');console.log('Waiting 30 seconds for the existing readiness limit; continuing automatically.');await delay(30000);continue;}
   if(r.status===404)return null;
   const value=await r.json();return ['centralized-production-card-v1','centralized-production-card-v2','centralized-production-card-v3',PRODUCTION_REVISION].includes(value?.integrationRevision)?value:null;
  }
 };
 const wrangler=(args,cfg=config)=>{try{return execFileSync('npx',['--yes','wrangler@4.173.1',...args,'--config',cfg],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:240000,env:{...process.env,WRANGLER_SEND_METRICS:'false'}});}catch{throw Error('Existing Cloudflare authentication/operation failed. No credentials printed.');}};
 const history=()=>JSON.parse(wrangler(['deployments','list','--json'])),before=activeVersion(history()),version=JSON.parse(wrangler(['versions','view',before,'--json'])),inventory=sanitizedProductionInventory(version);
 if(version.id!==before||inventory.bindings.filter(b=>b.name==='CONTACT_LIMITS'&&b.type==='durable_object_namespace').length!==1||!inventory.encryptedStripeCredentialPresent)throw Error('Existing production foundation does not match verified inventory.');
 const bindings=version.resources.bindings;if(bindings.some(b=>b.name==='CENTRALIZED_STRIPE_LIVE_ENABLED'&&b.text==='true'))throw Error('Centralized live flag already enabled; staging will not proceed.');
 let report=await preflight();
 const dir=resolve(homedir(),'.ygvoice-production-verification','stage-'+Date.now());await mkdir(dir,{recursive:true,mode:0o700});
 await writeFile(resolve(dir,'version-before.json'),JSON.stringify(version,null,2),{mode:0o600});await writeFile(resolve(dir,'ROLLBACK.txt'),'npx wrangler@4.173.1 rollback '+before+' --config worker/wrangler.toml\n',{mode:0o600});
 if(report?.integrationRevision!==PRODUCTION_REVISION||(accountId&&bindings.find(b=>b.name==='CENTRALIZED_STRIPE_ACCOUNT_ID')?.text!==accountId)){
  if(before!==baseline&&!['centralized-production-card-v1','centralized-production-card-v2','centralized-production-card-v3',PRODUCTION_REVISION].includes(report?.integrationRevision))throw Error('Production version changed from audited baseline. Snapshot preserved; no overwrite attempted.');
  const cfg=await readFile(config,'utf8');if(!/^name = "ygvoice-contact"$/m.test(cfg)||!cfg.includes('class_name = "ContactLimits"'))throw Error('Unexpected production configuration.');
  const temp=await mkdtemp(resolve(tmpdir(),'ygv-production-stage-')),path=resolve(temp,'wrangler.toml');
  // No vars are submitted: preserve existing encrypted keys and current flags verbatim.
  await writeFile(path,cfg.replace(/^\[vars\][\s\S]*?(?=^\[)/m,'').replace('main = "index.mjs"','main = '+JSON.stringify(resolve(root,'worker/index.mjs'))),{mode:0o600});
  if(activeVersion(history())!==before)throw Error('Concurrent deployment detected. Stop.');
  wrangler(['deploy','--keep-vars',...(accountId?['--var','CENTRALIZED_STRIPE_ACCOUNT_ID:'+accountId]:[]),'--message','Stage centralized cards OFF; preserve existing project/contact services'],path);
  const after=activeVersion(history()),newVersion=JSON.parse(wrangler(['versions','view',after,'--json']));
  const normalized=b=>JSON.stringify([...b].sort((a,b)=>a.name.localeCompare(b.name)));
  const retained=list=>list.filter(b=>!(accountId&&b.name==='CENTRALIZED_STRIPE_ACCOUNT_ID'));
  if(normalized(retained(bindings))!==normalized(retained(newVersion.resources.bindings))||(accountId&&!newVersion.resources.bindings.some(b=>b.name==='CENTRALIZED_STRIPE_ACCOUNT_ID'&&b.text===accountId)))throw Error('Binding inventory changed unexpectedly. Inspect saved rollback before proceeding.');
  for(let attempt=0;attempt<6;attempt++){report=await preflight();if(report?.integrationRevision===PRODUCTION_REVISION)break;if(attempt<5)await delay(2000);}
  if(!quiet)console.log('Existing Worker staged OFF; rollback '+before+'. Existing secrets/flags retained.');
 }else if(!quiet)console.log('Centralized production staging already present; deployment skipped.');
 if(report?.integrationRevision!==PRODUCTION_REVISION||report.liveCheckoutEnabled!==false)throw Error('Disabled production staging not verified. Inspect rollback snapshot.');
 const result={...report,requiredWebhookURL:base+'/api/donations/stripe/webhook',requiredWebhookEvents:STRIPE_TEST_EVENTS,acceptedWebhookAPIVersions:STRIPE_WEBHOOK_API_VERSIONS,websitePublished:false,newPaymentsCreated:false,existingSandboxEvidenceUnchanged:true,finalApprovalRequired:true};await writeFile(resolve(dir,'preflight.json'),JSON.stringify(result,null,2),{mode:0o600});if(!quiet){console.log(JSON.stringify(result,null,2));console.log('Share only this sanitized report. No live activation performed.');}return result;
}
let direct=false;try{direct=!!process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url));}catch{}
if(direct){if(process.argv.length>2){console.error('No arguments accepted.');process.exitCode=1;}else stageCentralizedProduction().catch(error=>{console.error(error.message);process.exitCode=1;});}
