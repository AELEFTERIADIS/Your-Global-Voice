// Reuse the existing sandbox Worker and all saved bindings; never deploy production.
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';import {homedir,tmpdir} from 'node:os';import {resolve} from 'node:path';import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {activeVersion,validateExistingVersion} from './prepare-existing-donation-readiness.mjs';
const root=resolve(import.meta.dirname,'..'),config=resolve(root,'worker/wrangler.ledger-test.toml'),account='acct_1UPjs98UB0tJCYmG';
// Retry only the read-only diagnostic during deployment propagation; never Checkout creation.
export async function readSandboxAchDiagnostic(post,donationId,{attempts=8,sleep=delay}={}){
 for(let attempt=0;attempt<attempts;attempt++){
  try{return await post('/test/stripe/ach-diagnostics',{donationId});}
  catch(error){if(error.httpStatus!==404||attempt===attempts-1)throw error;await sleep(1500);}
 }
 throw Error('ACH diagnostic lookup did not run.');
}
export async function ensureSandboxAchDiagnostic(post,donationId){
 const inspect=()=>readSandboxAchDiagnostic(post,donationId);let report;
 try{report=await inspect();}catch(error){if(error.httpStatus!==404)throw error;}
 if(!report||report.diagnosticsVersion!=='ach-provider-v1'){
  const wrangler=(args,selected=config)=>{try{return execFileSync('npx',['--yes','wrangler@4.173.1',...args,'--config',selected],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:240000,env:{...process.env,WRANGLER_SEND_METRICS:'false'}});}catch{throw Error('Existing Cloudflare sandbox authentication or code deployment failed. No Stripe CLI, credentials or production changes requested.');}};
  const before=activeVersion(JSON.parse(wrangler(['deployments','list','--json']))),version=JSON.parse(wrangler(['versions','view',before,'--json']));validateExistingVersion(version,before);
  const bindings=version.resources.bindings;
  if(!bindings.some(b=>b.name==='STRIPE_EXPECTED_ACCOUNT_ID'&&b.text===account)||!bindings.some(b=>b.name==='STRIPE_CENTRALIZED_TEST_ENABLED'&&b.text==='true'))throw Error('Existing sandbox account or checkout guard differs. Stop without changing settings.');
  const backup=resolve(homedir(),'.ygvoice-readiness-backups','ach-diagnostic-'+Date.now());await mkdir(backup,{recursive:true,mode:0o700});
  await writeFile(resolve(backup,'version-before.json'),JSON.stringify(version,null,2),{mode:0o600});await writeFile(resolve(backup,'ROLLBACK.txt'),'npx wrangler@4.173.1 rollback '+before+' --config worker/wrangler.ledger-test.toml\n',{mode:0o600});
  const text=await readFile(config,'utf8');if(!text.includes('name = "ygvoice-donations-test"')||!text.includes('database_id = "32afbb53-9d54-45be-9a70-64c7d5832a9d"'))throw Error('Unexpected sandbox deployment target.');
  const temp=await mkdtemp(resolve(tmpdir(),'ygv-ach-diagnostic-')),patchConfig=resolve(temp,'wrangler.toml');
  let patch=text.replace(/^\[vars\][\s\S]*?(?=^\[)/m,'').replace('main = "ledger-test.mjs"','main = '+JSON.stringify(resolve(root,'worker/ledger-test.mjs'))).replace('migrations_dir = "migrations"','migrations_dir = '+JSON.stringify(resolve(root,'worker/migrations')));
  const runtime=version.resources.script_runtime;if(runtime?.compatibility_date)patch=patch.replace(/^compatibility_date = .*$/m,'compatibility_date = '+JSON.stringify(runtime.compatibility_date));if(Array.isArray(runtime?.compatibility_flags))patch=patch.replace(/^compatibility_flags = .*$/m,'compatibility_flags = '+JSON.stringify(runtime.compatibility_flags));
  await writeFile(patchConfig,patch,{mode:0o600});
  if(activeVersion(JSON.parse(wrangler(['deployments','list','--json'])))!==before)throw Error('Concurrent sandbox deployment detected; stop.');
  wrangler(['deploy','--keep-vars','--message','Read-only sandbox ACH provider diagnostics; existing credentials and payment evidence retained'],patchConfig);
  const after=activeVersion(JSON.parse(wrangler(['deployments','list','--json']))),updated=JSON.parse(wrangler(['versions','view',after,'--json']));validateExistingVersion(updated,after);
  const normalize=list=>JSON.stringify([...list].sort((a,b)=>a.name.localeCompare(b.name)));
  if(normalize(bindings)!==normalize(updated.resources.bindings))throw Error('Sandbox bindings changed unexpectedly. Inspect saved rollback before proceeding.');
  console.log('Existing SANDBOX Worker diagnostic updated. All bindings retained. Rollback: '+before);
  report=await inspect();
 }
 if(report?.diagnosticsVersion!=='ach-provider-v1'||report.testMode!==true||report.accountMatched!==true||report.accountId!==account||report.donationId!==donationId||report.paymentCreated!==false||report.configurationChanged!==false)throw Error('ACH sandbox provider diagnostic is not verified.');
 return report;
}
