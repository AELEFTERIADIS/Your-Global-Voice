// Existing Google Pay attempt only. No payments, migrations, settings changes or evidence rewrites.
import {readFile,writeFile,mkdir,stat,mkdtemp} from 'node:fs/promises';
import {homedir,tmpdir} from 'node:os';import {resolve} from 'node:path';import {execFileSync} from 'node:child_process';
import {activeVersion,validateExistingVersion} from './prepare-existing-donation-readiness.mjs';
const root=resolve(import.meta.dirname,'..'),origin='https://ygvoice-donations-test.andyelft.workers.dev',config=resolve(root,'worker/wrangler.ledger-test.toml'),account='acct_1UPjs98UB0tJCYmG';
try{
 if(process.argv.length>2)throw Error('No arguments required.');
 const tokenFile=resolve(homedir(),'.ygvoice-donation-test-token'),info=await stat(tokenFile),token=(await readFile(tokenFile,'utf8')).trim();
 if((info.mode&0o077)!==0||token.length<32||/[\r\n]/.test(token))throw Error('Existing owner-only sandbox admin-token file required.');
 const stateFile=resolve(homedir(),'.ygvoice-stripe-sandbox-tests/active-run.json'),raw=await readFile(stateFile,'utf8'),state=JSON.parse(raw),entry=state.cases?.['google-pay'];
 if(!/^[a-f0-9-]{36}$/i.test(entry?.session?.donationId||''))throw Error('No existing Google Pay Session is saved. No payment or replacement was created.');
 const call=async()=>{const response=await fetch(origin+'/test/stripe/google-pay-diagnostics',{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({donationId:entry.session.donationId}),signal:AbortSignal.timeout(35000)});if(response.status===404)return null;if(!response.ok)throw Error('Google Pay diagnostic returned HTTP '+response.status+'. No payment or configuration change attempted.');return response.json();};
 let report=await call();
 if(!report){
  const wrangler=(args,selected=config)=>{try{return execFileSync('npx',['--yes','wrangler@4.173.1',...args,'--config',selected],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:240000,env:{...process.env,WRANGLER_SEND_METRICS:'false'}});}catch{throw Error('Existing Wrangler authentication or sandbox code update failed. No credentials printed; no payment created.');}};
  const before=activeVersion(JSON.parse(wrangler(['deployments','list','--json']))),version=JSON.parse(wrangler(['versions','view',before,'--json']));validateExistingVersion(version,before);
  const bindings=version.resources.bindings;
  if(!bindings.some(b=>b.name==='STRIPE_EXPECTED_ACCOUNT_ID'&&b.text===account))throw Error('Sandbox account binding differs. Stop.');
  const backup=resolve(homedir(),'.ygvoice-readiness-backups','google-pay-'+Date.now());await mkdir(backup,{recursive:true,mode:0o700});
  await writeFile(resolve(backup,'version-before.json'),JSON.stringify(version,null,2),{mode:0o600});await writeFile(resolve(backup,'ROLLBACK.txt'),'npx wrangler@4.173.1 rollback '+before+' --config worker/wrangler.ledger-test.toml\n',{mode:0o600});
  const text=await readFile(config,'utf8');if(!text.includes('name = "ygvoice-donations-test"')||!text.includes('database_id = "32afbb53-9d54-45be-9a70-64c7d5832a9d"'))throw Error('Unexpected sandbox target.');
  const temp=await mkdtemp(resolve(tmpdir(),'ygv-google-pay-diagnostic-')),patchConfig=resolve(temp,'wrangler.toml');
  await writeFile(patchConfig,text.replace(/^\[vars\][\s\S]*?(?=^\[)/m,'').replace('main = "ledger-test.mjs"','main = '+JSON.stringify(resolve(root,'worker/ledger-test.mjs'))).replace('migrations_dir = "migrations"','migrations_dir = '+JSON.stringify(resolve(root,'worker/migrations'))),{mode:0o600});
  if(activeVersion(JSON.parse(wrangler(['deployments','list','--json'])))!==before)throw Error('Concurrent sandbox deployment; stop.');
  wrangler(['deploy','--keep-vars','--message','Read-only diagnosis of existing Google Pay attempt'],patchConfig);
  const after=activeVersion(JSON.parse(wrangler(['deployments','list','--json']))),updated=JSON.parse(wrangler(['versions','view',after,'--json']));validateExistingVersion(updated,after);
  const normalize=list=>JSON.stringify([...list].sort((a,b)=>a.name.localeCompare(b.name)));
  if(normalize(bindings)!==normalize(updated.resources.bindings))throw Error('Sandbox bindings changed unexpectedly. Inspect saved rollback before continuing.');
  console.log('Read-only diagnostic added to existing sandbox Worker. Settings retained. Rollback: '+before);
  report=await call();
 }
 if(!report||report.testMode!==true||report.accountMatched!==true||report.paymentCreated!==false||report.configurationChanged!==false)throw Error('Unexpected diagnostic response.');
 let chromeVersion=null;try{chromeVersion=execFileSync('defaults',['read','/Applications/Google Chrome.app/Contents/Info','CFBundleShortVersionString'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{}
 const output={runId:state.runId,savedGooglePayStatus:entry.status,googlePay:report,chromeVersion,existingRunFileUnchanged:(await readFile(stateFile,'utf8'))===raw,completedTestsRepeated:false,productionChanged:false};
 const file=resolve(homedir(),'.ygvoice-stripe-sandbox-tests/google-pay-diagnostics.json');await writeFile(file,JSON.stringify(output,null,2),{mode:0o600});console.log(JSON.stringify(output,null,2));console.log('Sanitized report: '+file);
 const advice={settled_without_google_pay:'The saved Session is already paid using another method. The old runner skips settled cases even if wallet verification failed. Preserve this evidence; do not pay this Session again.',existing_session_expired:'The saved Google Pay Session expired. Preserve it. A separate Google-only sandbox attempt is required; do not restart the complete test run.',google_pay_not_enabled:'In the intended Stripe SANDBOX, enable Google Pay only in the payment-method configuration used by this Session. Do not change live settings.',google_pay_unavailable_in_configuration:'Stripe reports Google Pay unavailable in this sandbox configuration. Confirm its country/currency eligibility in the intended sandbox before retrying.',possible_automatic_tax_wallet_filter:'Automatic Tax is enabled without shipping-address collection. This can filter Google Pay; inspect this Session configuration before changing anything.',eligible_browser_profile_check_required:'The Session is open and its Google Pay configuration is enabled. Use a regular Google Chrome profile signed into Google with a supported card at wallet.google.com; check chrome://settings/payments for the setting allowing sites to check saved payment methods. Browser eligibility still requires inspection.',google_pay_payment_observed:'Stripe confirms this existing payment used Google Pay. No repeat payment needed.'};
 console.log(advice[report.reason]||'Inspect the sanitized reason before changing configuration.');
 if(report.reason==='eligible_browser_profile_check_required'&&process.platform==='darwin'){
  const url=new URL(entry.session.approvalURL);if(url.origin!=='https://checkout.stripe.com'||url.username||url.password)throw Error('Unexpected saved checkout destination.');execFileSync('open',['-a','Google Chrome',url.href],{stdio:'ignore'});console.log('Opened only the existing Google Pay checkout in Chrome. This diagnostic does not wait for payment; it has not verified browser eligibility.');
 }
}catch(error){console.error(error.message);process.exitCode=1;}
