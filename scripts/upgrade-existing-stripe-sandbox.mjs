// Explicit, guarded upgrade of the EXISTING test Worker and database only.
import{execFileSync}from'node:child_process';import{readFile,writeFile,mkdir,stat,chmod}from'node:fs/promises';import{homedir}from'node:os';import{resolve}from'node:path';
import{activeVersion,validateExistingVersion}from'./prepare-existing-donation-readiness.mjs';
import{safeReadinessReport}from'./check-existing-donation-readiness.mjs';
import{inspectDonationConstraints,inspectCentralizedStripeConstraints}from'../worker/donation-schema-contract.mjs';
import{donationRegistry}from'../worker/donation-registry.mjs';
const origin='https://ygvoice-donations-test.andyelft.workers.dev',root=resolve(import.meta.dirname,'..'),config=resolve(root,'worker/wrangler.ledger-test.toml');
const account='acct_1UPjs09zTn6gsqhi',database='ygvoice-donations-test';
try{
 const args=process.argv.slice(2);if(args.length!==3||args[0]!=='--account-confirmed'||args[1]!==account||args[2]!=='--exposed-key-revoked-and-replaced')throw Error('Stop: independently confirm the sandbox account, revoke the exposed key and replace the EXISTING test Worker secret first. Then use --account-confirmed '+account+' --exposed-key-revoked-and-replaced.');
 const cfg=await readFile(config,'utf8');if(!cfg.includes('name = "ygvoice-donations-test"')||!cfg.includes('database_id = "32afbb53-9d54-45be-9a70-64c7d5832a9d"')||!cfg.includes('STRIPE_CENTRALIZED_TEST_ENABLED = "false"')||!cfg.includes('STRIPE_EXPECTED_ACCOUNT_ID = "'+account+'"'))throw Error('Unexpected test configuration.');
 const tokenFile=resolve(homedir(),'.ygvoice-donation-test-token'),info=await stat(tokenFile),token=(await readFile(tokenFile,'utf8')).trim();if((process.platform!=='win32'&&(info.mode&0o077)!==0)||token.length<32||/[\r\n]/.test(token))throw Error('Existing owner-only admin-token file is required.');
 const backup=resolve(homedir(),'.ygvoice-readiness-backups','central-stripe-'+new Date().toISOString().replace(/[:.]/g,'-'));await mkdir(backup,{recursive:true,mode:0o700});
 const save=(name,data)=>writeFile(resolve(backup,name),typeof data==='string'?data:JSON.stringify(data,null,2),{mode:0o600});
 const wrangler=async(args,json=false,selectedConfig=config)=>{let output;try{output=execFileSync(process.platform==='win32'?'npx.cmd':'npx',['--yes','wrangler@4.173.1',...args,'--config',selectedConfig],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:32*1024*1024,timeout:240000,env:{...process.env,WRANGLER_SEND_METRICS:'false'}});}catch(error){await save('last-command-error.log',String(error.stdout||'')+'\n'+String(error.stderr||''));throw Error('Wrangler stopped. Inspect private logs; do not rerun a migration blindly.');}if(!json)return output;try{return JSON.parse(output);}catch{await save('invalid-wrangler-output.log',output);throw Error('Invalid Wrangler JSON; inspect private logs.');}};
 const query=async sql=>{const data=await wrangler(['d1','execute',database,'--remote','--json','--command',sql],true);if(!Array.isArray(data)||data.some(x=>x.success!==true))throw Error('Read-only database inspection failed.');return data.flatMap(x=>x.results||[]);};
 const history=await wrangler(['deployments','list','--json'],true),before=activeVersion(history),version=await wrangler(['versions','view',before,'--json'],true);validateExistingVersion(version,before);await save('active-version-before.json',version);await save('deployments-before.json',history);await save('ROLLBACK.txt','After confirming this version contains the REPLACEMENT secret, from this checkout:\nnpx wrangler@4.173.1 rollback '+before+' --config worker/wrangler.ledger-test.toml\nDo not roll back to a version containing the exposed secret. Additive schema is retained; no table drops are required.\n');console.log('Preserved post-rotation rollback version: '+before+'\nPrivate backup: '+backup);
 const readyResponse=await fetch(origin+'/test/readiness',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(35000)});if(!readyResponse.ok)throw Error('Existing readiness endpoint failed; stop before database changes.');const ready=safeReadinessReport(await readyResponse.json());if(ready.providers.stripe.state!=='authenticated'||ready.providers.stripe.testModeVerified!==true||ready.providers.stripe.accountId!==account||ready.providers.paypal.state!=='authenticated')throw Error('Replacement key/sandbox account or existing PayPal credentials not verified.');await save('sanitized-readiness-before.json',ready);
 const definitions=await query("SELECT name,sql FROM sqlite_master WHERE type IN ('table','trigger') AND name NOT LIKE 'sqlite_%'");await save('schema-before.json',definitions);const adapter={prepare(){return{all:async()=>({results:definitions})};}};
 if(!(await inspectDonationConstraints(adapter)).verified)throw Error('Existing ledger constraints do not match the retained foundation. Stop for review.');
 const designations=await query('SELECT id,kind,cause_id FROM donation_designations');for(const expected of donationRegistry){const actual=designations.find(d=>d.id===expected.id);if(!actual||actual.kind!==expected.kind||(actual.cause_id||null)!==(expected.causeId||null))throw Error('Existing designation identity differs.');}
 const operation=designations.find(x=>x.id==='support-operations');if(operation&&(operation.kind!=='general'||operation.cause_id!==null))throw Error('Operations designation already has a conflicting identity.');
 const ext=await inspectCentralizedStripeConstraints(adapter),partial=definitions.some(x=>x.name==='donation_checkout_options'||x.name==='donation_stripe_payments');
 if(!ext.verified&&partial)throw Error('Partial or different centralized schema exists; no automatic repair attempted.');
 await wrangler(['d1','export',database,'--remote','--skip-confirmation','--output',resolve(backup,'database-before.sql')]);await chmod(resolve(backup,'database-before.sql'),0o600);
 if(activeVersion(await wrangler(['deployments','list','--json'],true))!==before)throw Error('Worker version changed during preflight; stop.');
 if(!ext.verified){
  // An isolated LOCAL migration directory contains only 0003: never replay 0001/0002.
  // Wrangler migrations apply rolls this one migration back atomically on error.
  const migrationDirectory=resolve(backup,'migration-0003-only');await mkdir(migrationDirectory,{mode:0o700});
  await writeFile(resolve(migrationDirectory,'0003_centralized_stripe_test.sql'),await readFile(resolve(root,'worker/migrations/0003_centralized_stripe_test.sql')),{mode:0o600});
  const migrationConfig=resolve(backup,'existing-test-migration.toml');
  await writeFile(migrationConfig,'name = "ygvoice-donations-test"\n[[d1_databases]]\nbinding = "DONATION_DB"\ndatabase_name = "ygvoice-donations-test"\ndatabase_id = "32afbb53-9d54-45be-9a70-64c7d5832a9d"\nmigrations_dir = '+JSON.stringify(migrationDirectory)+'\n',{mode:0o600});
  await wrangler(['d1','migrations','apply',database,'--remote','--force'],false,migrationConfig);
 }
 const afterSchema=await query("SELECT name,sql FROM sqlite_master WHERE type IN ('table','trigger') AND name NOT LIKE 'sqlite_%'");if(!(await inspectCentralizedStripeConstraints({prepare(){return{all:async()=>({results:afterSchema})};}})).verified)throw Error('Additive schema verification failed; stop before deployment.');
 await save('schema-after.json',afterSchema);
 await save('deploy-output.log',await wrangler(['deploy','--keep-vars','--message','Centralized sandbox Stripe adapter; payment tests disabled']));
 const after=activeVersion(await wrangler(['deployments','list','--json'],true)),newVersion=await wrangler(['versions','view',after,'--json'],true);validateExistingVersion(newVersion,after);const bindings=newVersion.resources.bindings;
 if(!bindings.some(b=>b.name==='STRIPE_CENTRALIZED_TEST_ENABLED'&&b.text==='false')||!bindings.some(b=>b.name==='STRIPE_EXPECTED_ACCOUNT_ID'&&b.text===account))throw Error('Cannot confirm sandbox checkout remains disabled.');
 await save('active-version-after.json',newVersion);console.log('Existing test service upgraded: '+after+'\nCentralized Stripe payment tests remain DISABLED. No Sessions or payments were created. Configure its signed webhook before enabling sandbox tests. Production and website were not deployed.');
}catch(error){console.error(error.message);process.exitCode=1;}
