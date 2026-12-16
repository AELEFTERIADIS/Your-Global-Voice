// One guarded upgrade of the EXISTING sandbox. Native recurring reference tables only.
import {readFile,writeFile,mkdir,mkdtemp,chmod} from 'node:fs/promises';import {homedir,tmpdir} from 'node:os';import {resolve} from 'node:path';import {execFileSync} from 'node:child_process';import {setTimeout as delay} from 'node:timers/promises';import {activeVersion,validateExistingVersion} from './prepare-existing-donation-readiness.mjs';
const root=resolve(import.meta.dirname,'..'),config=resolve(root,'worker/wrangler.ledger-test.toml'),database='ygvoice-donations-test',databaseId='32afbb53-9d54-45be-9a70-64c7d5832a9d';
export async function ensureRecurringSandbox(post){
 const inspect=()=>post('/test/paypal/subscriptions/readiness',{});let readiness;try{readiness=await inspect();}catch(error){if(error.httpStatus!==404)throw error;}
 if(readiness?.schemaReady&&readiness.sandboxFeaturesVersion==='recurring-payments-v2')return readiness;
 const execute=(args,selected=config)=>{try{return execFileSync('npx',['--yes','wrangler@4.173.1',...args,'--config',selected],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:240000,env:{...process.env,WRANGLER_SEND_METRICS:'false'}});}catch(error){const output=String(error.stderr||error.stdout||error.message||'').replace(/(?:Bearer\s+|(?:sk|rk)_(?:live|test)_)[A-Za-z0-9_.-]+/g,'[REDACTED]').replace(/(access_token|client_secret|api_token|authorization)([\"'\s:=]+)[^\s,}]+/gi,'$1$2[REDACTED]');throw Error('Existing sandbox operation '+args.slice(0,2).join(' ')+' exited '+(error.status??'transport')+': '+output.slice(-1800));}};
 const history=()=>JSON.parse(execute(['deployments','list','--json'])),before=activeVersion(history()),version=JSON.parse(execute(['versions','view',before,'--json']));validateExistingVersion(version,before);const bindings=version.resources.bindings;
 if(!bindings.some(b=>b.name==='STRIPE_EXPECTED_ACCOUNT_ID'&&b.text==='acct_1UPjs98UB0tJCYmG'))throw Error('Sandbox account differs.');
 const backup=resolve(homedir(),'.ygvoice-readiness-backups','recurring-'+Date.now());await mkdir(backup,{recursive:true,mode:0o700});await writeFile(resolve(backup,'version-before.json'),JSON.stringify(version,null,2),{mode:0o600});await writeFile(resolve(backup,'ROLLBACK.txt'),'npx wrangler@4.173.1 rollback '+before+' --config worker/wrangler.ledger-test.toml\nAdditive recurring tables may remain; existing ledger data is unchanged.\n',{mode:0o600});
 if(readiness?.sandboxFeaturesVersion!=='recurring-payments-v2'){
  const text=await readFile(config,'utf8');if(!text.includes('name = "ygvoice-donations-test"')||!text.includes('database_id = "'+databaseId+'"'))throw Error('Unexpected sandbox target.');
  const temp=await mkdtemp(resolve(tmpdir(),'ygv-recurring-sandbox-')),selected=resolve(temp,'wrangler.toml');let body=text.replace(/^\[vars\][\s\S]*?(?=^\[)/m,'').replace('main = "ledger-test.mjs"','main = '+JSON.stringify(resolve(root,'worker/ledger-test.mjs'))).replace('migrations_dir = "migrations"','migrations_dir = '+JSON.stringify(resolve(root,'worker/migrations')));
  const runtime=version.resources.script_runtime;if(runtime?.compatibility_date)body=body.replace(/^compatibility_date = .*$/m,'compatibility_date = '+JSON.stringify(runtime.compatibility_date));if(Array.isArray(runtime?.compatibility_flags))body=body.replace(/^compatibility_flags = .*$/m,'compatibility_flags = '+JSON.stringify(runtime.compatibility_flags));await writeFile(selected,body,{mode:0o600});
  if(activeVersion(history())!==before)throw Error('Concurrent sandbox deployment; stop.');execute(['deploy','--keep-vars','--message','Native sandbox recurring support; preserve completed payment evidence'],selected);
  const after=activeVersion(history()),updated=JSON.parse(execute(['versions','view',after,'--json']));validateExistingVersion(updated,after);const normalize=x=>JSON.stringify([...x].sort((a,b)=>a.name.localeCompare(b.name)));if(normalize(bindings)!==normalize(updated.resources.bindings))throw Error('Sandbox bindings changed unexpectedly; inspect backup.');
  for(let i=0;i<8;i++){try{readiness=await inspect();if(readiness.sandboxFeaturesVersion==='recurring-payments-v2')break;}catch(error){if(error.httpStatus!==404||i===7)throw error;}if(i===7)throw Error('New sandbox revision has not propagated; no checkout request was submitted.');await delay(1500);}
 }
 if(readiness.missingColumns?.length)throw Error('Existing recurring table shape differs. No destructive schema correction attempted.');
 if(!readiness.schemaReady){
  const exportFile=resolve(backup,'database-before.sql');execute(['d1','export',database,'--remote','--output',exportFile]);await chmod(exportFile,0o600);
  const migration=resolve(root,'worker/migrations/0004_paypal_subscriptions_test.sql'),sql=await readFile(migration,'utf8');if(/\b(DROP|DELETE|ALTER|UPDATE)\s+(?:TABLE\s+)?donation/i.test(sql))throw Error('Unexpected destructive recurring migration.');
  execute(['d1','execute',database,'--remote','--file',migration]);readiness=await inspect();
 }
 if(readiness.testMode!==true||readiness.schemaReady!==true||readiness.monthlyAchProviderSupport!==true)throw Error('Native sandbox recurring access remains unverified. No payment created.');
 console.log('Existing sandbox recurring support ready; completed evidence and all bindings retained. Backup: '+backup);return readiness;
}
