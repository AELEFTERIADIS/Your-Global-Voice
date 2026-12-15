// Read existing sandbox transactions only. Never creates Sessions, charges or migrations.
import {readFile,writeFile,mkdir,stat,mkdtemp} from 'node:fs/promises';
import {homedir,tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {activeVersion,validateExistingVersion} from './prepare-existing-donation-readiness.mjs';
import {safeReadinessReport,verifyExpectedStripeAccount} from './check-existing-donation-readiness.mjs';
const root=resolve(import.meta.dirname,'..'),origin='https://ygvoice-donations-test.andyelft.workers.dev',account='acct_1UPjs98UB0tJCYmG',run='d27fceb5-52fe-4989-b13f-81337c4b75dc';
try {
 if(process.argv.length>2)throw Error('This command accepts no arguments.');
 const tokenPath=resolve(homedir(),'.ygvoice-donation-test-token'),info=await stat(tokenPath),token=(await readFile(tokenPath,'utf8')).trim();
 if((info.mode&0o077)!==0||token.length<32||/[\r\n]/.test(token))throw Error('Existing owner-only operator token required.');
 const statePath=resolve(homedir(),'.ygvoice-stripe-sandbox-tests/active-run.json'),raw=await readFile(statePath,'utf8'),state=JSON.parse(raw);
 if(state.runId!==run||!['card-3ds','card-decline'].every(id=>/^[a-f0-9-]{36}$/i.test(state.cases?.[id]?.session?.donationId||'')))throw Error('Expected existing run and both original transactions required.');
 const call=async(path,body)=>{const r=await fetch(origin+path,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(35000)});if(!r.ok)throw Error('Existing test API returned HTTP '+r.status);return r.json();};
 const ready=safeReadinessReport(await call('/test/readiness',{}));verifyExpectedStripeAccount(ready,account);if(!ready.constraints.verified)throw Error('Database constraints are not verified.');
 const inspect=id=>call('/test/stripe/scenario-evidence',{donationId:state.cases[id].session.donationId,scenario:id==='card-3ds'?'3ds':'decline'});
 let first=await inspect('card-3ds');
 if(first.diagnosticsVersion!==1){
  // Code-only patch to the same existing test Worker. All remote vars/secrets retained.
  const backup=resolve(homedir(),'.ygvoice-readiness-backups','card-diagnostics-'+Date.now());await mkdir(backup,{recursive:true,mode:0o700});
  const config=resolve(root,'worker/wrangler.ledger-test.toml');
  const wrangler=(args,selected=config)=>{let value;try{value=execFileSync('npx',['--yes','wrangler@4.173.1',...args,'--config',selected],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:240000,env:{...process.env,WRANGLER_SEND_METRICS:'false'}});}catch{throw Error('Existing Wrangler authentication/operation failed. No credentials printed.');}return value;};
  const before=activeVersion(JSON.parse(wrangler(['deployments','list','--json']))),version=JSON.parse(wrangler(['versions','view',before,'--json']));validateExistingVersion(version,before);
  const bindings=version.resources.bindings;
  if(!bindings.some(b=>b.name==='STRIPE_EXPECTED_ACCOUNT_ID'&&b.text===account)||!bindings.some(b=>b.name==='STRIPE_CENTRALIZED_TEST_ENABLED'&&b.text==='true'))throw Error('Unexpected sandbox identity or state.');
  await writeFile(resolve(backup,'version-before.json'),JSON.stringify(version,null,2),{mode:0o600});
  await writeFile(resolve(backup,'ROLLBACK.txt'),'npx wrangler@4.173.1 rollback '+before+' --config worker/wrangler.ledger-test.toml\n',{mode:0o600});
  const text=await readFile(config,'utf8');if(!text.includes('name = "ygvoice-donations-test"')||!text.includes('database_id = "32afbb53-9d54-45be-9a70-64c7d5832a9d"'))throw Error('Unexpected test target.');
  const temporary=await mkdtemp(resolve(tmpdir(),'ygv-card-diagnostics-')),patchConfig=resolve(temporary,'wrangler.toml');
  const patch=text.replace(/^\[vars\][\s\S]*?(?=^\[)/m,'').replace('main = "ledger-test.mjs"','main = '+JSON.stringify(resolve(root,'worker/ledger-test.mjs'))).replace('migrations_dir = "migrations"','migrations_dir = '+JSON.stringify(resolve(root,'worker/migrations')));
  await writeFile(patchConfig,patch,{mode:0o600});
  if(activeVersion(JSON.parse(wrangler(['deployments','list','--json'])))!==before)throw Error('Concurrent deployment detected; stop.');
  wrangler(['deploy','--keep-vars','--message','Inspect existing card scenarios; no payment/configuration changes'],patchConfig);
  const after=activeVersion(JSON.parse(wrangler(['deployments','list','--json']))),updated=JSON.parse(wrangler(['versions','view',after,'--json']));validateExistingVersion(updated,after);
  if(JSON.stringify([...bindings].sort((a,b)=>a.name.localeCompare(b.name)))!==JSON.stringify([...updated.resources.bindings].sort((a,b)=>a.name.localeCompare(b.name))))throw Error('Binding inventory changed unexpectedly. Inspect saved rollback version; do not proceed.');
  console.log('Same test Worker code updated. Rollback: '+before+'. No migrations, new resources or payment Sessions.');
  first=await inspect('card-3ds');
 }
 const results={'card-3ds':first,'card-decline':await inspect('card-decline')};
 if(Object.values(results).some(x=>x.diagnosticsVersion!==1||x.testMode!==true))throw Error('Diagnostic response version not verified.');
 const report={runId:run,accountId:account,results,existingRunFileUnchanged:(await readFile(statePath,'utf8'))===raw,newPaymentsCreated:false,liveCheckoutEnabled:false,liveActivationReady:false,finalApprovalRequired:true};
 const output=resolve(homedir(),'.ygvoice-stripe-sandbox-tests/card-scenario-diagnostics.json');await writeFile(output,JSON.stringify(report,null,2),{mode:0o600});console.log(JSON.stringify(report,null,2));console.log('Sanitized report: '+output);
} catch(error){console.error(error.message);process.exitCode=1;}
