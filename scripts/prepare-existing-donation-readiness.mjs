// One operator command for the EXISTING test Worker. No migrations or new resources.
import {execFileSync} from 'node:child_process';
import {readFile,mkdir,writeFile,stat} from 'node:fs/promises';
import {homedir} from 'node:os';import {Writable} from 'node:stream';import {createInterface} from 'node:readline/promises';import {resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
import {runReadiness} from './check-existing-donation-readiness.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),config=resolve(root,'worker/wrangler.ledger-test.toml');
const worker='ygvoice-donations-test',database='ygvoice-donations-test',databaseId='32afbb53-9d54-45be-9a70-64c7d5832a9d';
async function ensureTokenFile(file){
 try{await stat(file);return;}catch(error){if(error.code!=='ENOENT')throw error;}
 if(!process.stdin.isTTY)throw Error('Existing admin-token file is absent; run this command in an interactive terminal.');
 process.stderr.write('Enter the EXISTING donation test admin token (hidden, stored locally): ');
 const silent=new Writable({write(chunk,encoding,done){done();}});silent.isTTY=true;
 const input=createInterface({input:process.stdin,output:silent,terminal:true});let token;
 try{token=(await input.question('')).trim();}finally{input.close();process.stderr.write('\n');}
 if(token.length<32||/[\r\n]/.test(token)||/^(sk_|rk_|whsec_)/.test(token))throw Error('Invalid admin token. Do not enter a Stripe key here.');
 await writeFile(file,token+'\n',{mode:0o600,flag:'wx'});
}
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export function activeVersion(deployments){
 const rows=Array.isArray(deployments)?deployments:deployments?.deployments;
 if(!Array.isArray(rows)||!rows.length)throw Error('No deployment history returned. Nothing will be deployed.');
 const sorted=[...rows].sort((a,b)=>String(b.created_on).localeCompare(String(a.created_on)));
 const versions=sorted[0].versions;
 if(!Array.isArray(versions)||versions.length!==1||versions[0].percentage!==100||!uuid.test(versions[0].version_id||''))throw Error('Expected one active 100% test version. Stop for review.');
 return versions[0].version_id;
}
export function validateExistingVersion(version,expectedId){
 if(version.id!==expectedId)throw Error('Version changed during inspection. Stop for review.');
 const bindings=version.resources?.bindings;if(!Array.isArray(bindings))throw Error('Version binding inventory is unavailable.');
 const db=bindings.find(b=>b.name==='DONATION_DB');if(db?.type!=='d1'||db.id!==databaseId)throw Error('Test database binding does not match the verified existing database.');
 if(!bindings.some(b=>b.name==='DONATION_TEST_MODE'&&b.type==='plain_text'&&b.text==='true'))throw Error('Deployed test mode is not verified.');
 for(const name of ['DONATION_TEST_ADMIN_TOKEN','TEST_STRIPE_SECRET_KEY','TEST_PAYPAL_CLIENT_ID','TEST_PAYPAL_CLIENT_SECRET'])if(!bindings.some(b=>b.name===name&&b.type==='secret_text'))throw Error('Required encrypted test binding is missing: '+name);
 const allowed=new Set(['DONATION_DB','DONATION_TEST_MODE','DONATION_TEST_ADMIN_TOKEN','TEST_STRIPE_SECRET_KEY','TEST_PAYPAL_CLIENT_ID','TEST_PAYPAL_CLIENT_SECRET','STRIPE_CENTRALIZED_TEST_ENABLED','STRIPE_EXPECTED_ACCOUNT_ID','TEST_STRIPE_WEBHOOK_SECRET','TEST_PAYPAL_WEBHOOK_ID']);
 if(bindings.some(b=>!allowed.has(b.name)))throw Error('Additional deployed bindings require review before this patch is deployed.');
}
export function validateSchema(rows){
 const required={donation_designations:['id','kind','name','cause_id'],donations:['id','request_id','designation_id','provider','amount_cents','currency','status','checkout_reference','created_at'],donation_events:['id','donation_id','provider','provider_event_id','event_type','occurred_at','received_at']};
 if(!Array.isArray(rows))throw Error('Schema inventory is invalid.');
 for(const [table,columns] of Object.entries(required))for(const column of columns)if(!rows.some(r=>r.table_name===table&&r.column_name===column))throw Error('Existing schema differs from the retained adapter. Stop before deployment.');
}
export async function prepareReadiness(deploy=false){
 const text=await readFile(config,'utf8');
 if(!text.includes('name = "'+worker+'"')||!text.includes('database_id = "'+databaseId+'"')||!text.includes('main = "ledger-test.mjs"'))throw Error('Unexpected test Wrangler configuration.');
 // Require the existing token before considering any test deployment; never print it.
 const tokenFile=resolve(homedir(),'.ygvoice-donation-test-token');
 await ensureTokenFile(tokenFile);
 try{const info=await stat(tokenFile),token=(await readFile(tokenFile,'utf8')).trim();if((process.platform!=='win32'&&(info.mode&0o077)!==0)||token.length<32||/[\r\n]/.test(token))throw Error();}
 catch{throw Error('Existing owner-only ~/.ygvoice-donation-test-token is required. No deployment attempted.');}
 const directory=resolve(homedir(),'.ygvoice-readiness-backups',new Date().toISOString().replace(/[:.]/g,'-'));
 await mkdir(directory,{recursive:true,mode:0o700});let logIndex=0;
 const save=async(name,value)=>writeFile(resolve(directory,name),typeof value==='string'?value:JSON.stringify(value,null,2),{mode:0o600});
 const wrangler=async(args,json=false)=>{
  let output;
  try{output=execFileSync(process.platform==='win32'?'npx.cmd':'npx',['--yes','wrangler@4.173.1',...args,'--config',config],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:16*1024*1024,timeout:180000,env:{...process.env,WRANGLER_SEND_METRICS:'false'}});}
  catch(error){await save('command-failure-'+(++logIndex)+'.log',String(error.stdout||'')+'\n'+String(error.stderr||''));throw Error('Wrangler access or operation failed; see private backup logs. No provider credential validity is established.');}
  if(!json)return output;
  try{return JSON.parse(output);}catch{await save('unexpected-output-'+(++logIndex)+'.log',output);throw Error('Wrangler did not return the expected JSON. Stop for review.');}
 };
 const deployments=await wrangler(['deployments','list','--json'],true),versionId=activeVersion(deployments);
 await save('deployments-before.json',deployments);
 const version=await wrangler(['versions','view',versionId,'--json'],true);await save('active-version-before.json',version);
 const rollbackCommand=['npx wrangler@4.173.1 rollback',versionId,'--config worker/wrangler.ledger-test.toml','--message "Restore pre-readiness test version"'].join(' ');
 await save('ROLLBACK.txt','Run from the same repository checkout:\n'+rollbackCommand+'\n');
 validateExistingVersion(version,versionId);
 const tables=['donation_designations','donations','donation_events'];
 const sql=tables.map(name=>`SELECT '${name}' AS table_name, name AS column_name FROM pragma_table_info('${name}')`).join(' UNION ALL ');
 const inventory=await wrangler(['d1','execute',database,'--remote','--json','--command',sql],true);
 if(!Array.isArray(inventory)||inventory.some(x=>x.success!==true))throw Error('Remote read-only schema inspection failed.');
 validateSchema(inventory.flatMap(x=>x.results||[]));await save('schema-columns-before.json',inventory);
 const definitions=await wrangler(['d1','execute',database,'--remote','--json','--command',"SELECT type,name,tbl_name,sql FROM sqlite_master WHERE tbl_name IN ('donation_designations','donations','donation_events') ORDER BY type,name"],true);
 await save('schema-definitions-before.json',definitions);
 console.log('Rollback version preserved: '+versionId+'\nPrivate backup directory: '+directory);
 if(!deploy){console.log('Read-only preflight passed. No deployment or migration performed.');return;}
 if(!versionId.startsWith('dff3c4c8'))throw Error('Active version is not the dashboard-confirmed dff3c4c8 baseline. Backup saved; review before deploying.');
 // Repeat the check immediately before updating the one authorized test service.
 if(activeVersion(await wrangler(['deployments','list','--json'],true))!==versionId)throw Error('Active deployment changed; stop without overwriting it.');
 console.log('Updating only '+worker+'; existing secrets/variables retained, no migrations.');
 const deployed=await wrangler(['deploy','--keep-vars','--message','Admin-only readiness diagnostics; preserve existing test flows']);
 await save('deploy-output.log',deployed);
 const after=await wrangler(['deployments','list','--json'],true);await save('deployments-after.json',after);
 const newVersion=activeVersion(after);
 if(newVersion===versionId)throw Error('New deployment is not yet confirmed. Backup preserved; check Worker history before retrying.');
 validateExistingVersion(await wrangler(['versions','view',newVersion,'--json'],true),newVersion);
 console.log('Test diagnostic version deployed: '+newVersion);
 console.log('Checking existing test credentials. A rejected credential will be reported; no key is changed automatically.');
 await runReadiness();
 console.log('No checkout Session, payment, migration, production deployment or website update was performed.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 if(process.argv.slice(2).some(x=>x!=='--deploy')){console.error('Usage: node scripts/prepare-existing-donation-readiness.mjs [--deploy]');process.exitCode=1;}
 else prepareReadiness(process.argv.includes('--deploy')).catch(error=>{console.error(error.message);process.exitCode=1;});
}
