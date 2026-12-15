// Existing production service, code-only staging. NEVER activates or creates a payment.
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';import {resolve} from 'node:path';import {homedir,tmpdir} from 'node:os';import {execFileSync} from 'node:child_process';
import {activeVersion} from './prepare-existing-donation-readiness.mjs';
import {STRIPE_TEST_EVENTS,STRIPE_WEBHOOK_API_VERSIONS} from '../worker/stripe-verification.mjs';
import {sanitizedProductionInventory} from './audit-production-donations.mjs';
const root=resolve(import.meta.dirname,'..'),config=resolve(root,'worker/wrangler.toml'),base='https://ygvoice-contact.andyelft.workers.dev',baseline='f07d14b1-2335-4aad-8334-00db7a7a1a31';
try{
 if(process.argv.length>2)throw Error('No arguments accepted.');
 const preflight=async()=>{const r=await fetch(base+'/api/donations/preflight',{headers:{Origin:'https://ygvoice.org'},redirect:'error',signal:AbortSignal.timeout(35000)});const value=await r.json();return ['centralized-production-card-v1','centralized-production-card-v2'].includes(value?.integrationRevision)?value:null;};
 const wrangler=(args,cfg=config)=>{try{return execFileSync('npx',['--yes','wrangler@4.173.1',...args,'--config',cfg],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:240000,env:{...process.env,WRANGLER_SEND_METRICS:'false'}});}catch{throw Error('Existing Cloudflare authentication/operation failed. No credentials printed.');}};
 const history=()=>JSON.parse(wrangler(['deployments','list','--json'])),before=activeVersion(history()),version=JSON.parse(wrangler(['versions','view',before,'--json'])),inventory=sanitizedProductionInventory(version);
 if(version.id!==before||inventory.bindings.filter(b=>b.name==='CONTACT_LIMITS'&&b.type==='durable_object_namespace').length!==1||!inventory.encryptedStripeCredentialPresent)throw Error('Existing production foundation does not match verified inventory.');
 const bindings=version.resources.bindings;if(bindings.some(b=>b.name==='CENTRALIZED_STRIPE_LIVE_ENABLED'&&b.text==='true'))throw Error('Centralized live flag already enabled; staging will not proceed.');
 let report=await preflight();
 const dir=resolve(homedir(),'.ygvoice-production-verification','stage-'+Date.now());await mkdir(dir,{recursive:true,mode:0o700});
 await writeFile(resolve(dir,'version-before.json'),JSON.stringify(version,null,2),{mode:0o600});await writeFile(resolve(dir,'ROLLBACK.txt'),'npx wrangler@4.173.1 rollback '+before+' --config worker/wrangler.toml\n',{mode:0o600});
 if(report?.integrationRevision!=='centralized-production-card-v2'){
  if(before!==baseline&&report?.integrationRevision!=='centralized-production-card-v1')throw Error('Production version changed from audited baseline. Snapshot preserved; no overwrite attempted.');
  const cfg=await readFile(config,'utf8');if(!/^name = "ygvoice-contact"$/m.test(cfg)||!cfg.includes('class_name = "ContactLimits"'))throw Error('Unexpected production configuration.');
  const temp=await mkdtemp(resolve(tmpdir(),'ygv-production-stage-')),path=resolve(temp,'wrangler.toml');
  // No vars are submitted: preserve existing encrypted keys and current flags verbatim.
  await writeFile(path,cfg.replace(/^\[vars\][\s\S]*?(?=^\[)/m,'').replace('main = "index.mjs"','main = '+JSON.stringify(resolve(root,'worker/index.mjs'))),{mode:0o600});
  if(activeVersion(history())!==before)throw Error('Concurrent deployment detected. Stop.');
  wrangler(['deploy','--keep-vars','--message','Stage centralized card routes OFF; preserve existing project/contact services'],path);
  const after=activeVersion(history()),newVersion=JSON.parse(wrangler(['versions','view',after,'--json']));
  const normalized=b=>JSON.stringify([...b].sort((a,b)=>a.name.localeCompare(b.name)));
  if(normalized(bindings)!==normalized(newVersion.resources.bindings))throw Error('Binding inventory changed unexpectedly. Inspect saved rollback before proceeding.');
  report=await preflight();console.log('Staged only existing ygvoice-contact code; rollback '+before+'. No database, secret or flag changes.');
 }else console.log('Centralized production staging already present; deployment skipped.');
 if(report?.integrationRevision!=='centralized-production-card-v2'||report.liveCheckoutEnabled!==false)throw Error('Disabled production staging not verified. Inspect rollback snapshot.');
 const result={...report,requiredWebhookURL:base+'/api/donations/stripe/webhook',requiredWebhookEvents:STRIPE_TEST_EVENTS,acceptedWebhookAPIVersions:STRIPE_WEBHOOK_API_VERSIONS,websitePublished:false,newPaymentsCreated:false,existingSandboxEvidenceUnchanged:true,finalApprovalRequired:true};await writeFile(resolve(dir,'preflight.json'),JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result,null,2));console.log('Share only this sanitized report. No live activation performed.');
}catch(error){console.error(error.message);process.exitCode=1;}
