// Read-only audit of EXISTING services. No deployments, payment creation or configuration.
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {homedir} from 'node:os';import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';import {realpathSync} from 'node:fs';
import {activeVersion} from './prepare-existing-donation-readiness.mjs';
export function sanitizedProductionInventory(version){
 if(!version||!Array.isArray(version.resources?.bindings))throw Error('Deployed binding inventory unavailable.');
 return {versionId:version.id,bindings:version.resources.bindings.map(b=>({name:b.name,type:b.type,...(b.type==='d1'?{databaseId:b.id}:{})})),encryptedStripeCredentialPresent:version.resources.bindings.some(b=>b.name==='STRIPE_SECRET_KEY'&&b.type==='secret_text'),encryptedWebhookCredentialPresent:version.resources.bindings.some(b=>/STRIPE.*WEBHOOK.*SECRET/.test(b.name)&&b.type==='secret_text')};
}
export async function auditProductionDonations(){
 const root=resolve(import.meta.dirname,'..'),config=resolve(root,'worker/wrangler.toml');
 const cfg=await readFile(config,'utf8');if(!/^name = "ygvoice-contact"$/m.test(cfg))throw Error('Unexpected production target.');
 const [worker,centralized,frontend]=await Promise.all(['worker/index.mjs','worker/centralized-stripe-test.mjs','public/donation-checkout.js'].map(p=>readFile(resolve(root,p),'utf8')));
 const report={scope:'read_only_production_verification',sandboxEvidencePreserved:true,completedPaymentTestsRepeated:false,liveCheckoutActivated:false,liveActivationReady:false,finalApprovalRequired:true,repositoryFindings:{productionWorker:'ygvoice-contact',legacyDignityEndpointPresent:worker.includes('/api/projects/dignity/checkout'),centralizedProductionRoutePresent:worker.includes('productionDonationRequest')&&worker.includes('/api/donations/'),sandboxAdapterRemainsIsolated:centralized.includes("env.DONATION_TEST_MODE!=='true'"),frontendRequiresSandboxGateway:frontend.includes("value.mode!=='sandbox'")},deployedInventory:null,databaseInventory:null,publicChecks:{},unverified:['Intended live Stripe receiving account identity and card capabilities','Production centralized Checkout with cause/project attribution, custom amounts and monthly subscriptions','Production ledger isolation from sandbox records','Signed live webhook endpoint and replay-safe reconciliation','Public endpoint validation, abuse limits and idempotent retries','ACH, PayPal and hosted wallet restrictions in provider Checkout','Exact reviewed release and rollback target'],blockers:[]};
 const command=args=>execFileSync('npx',['--yes','wrangler@4.173.1',...args,'--config',config],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:120000,env:{...process.env,WRANGLER_SEND_METRICS:'false'}});
 try{
  const before=activeVersion(JSON.parse(command(['deployments','list','--json'])));
  const version=JSON.parse(command(['versions','view',before,'--json']));if(version.id!==before)throw Error();report.deployedInventory=sanitizedProductionInventory(version);
  const databases=JSON.parse(command(['d1','list','--json']));if(!Array.isArray(databases))throw Error();report.databaseInventory=databases.map(d=>({name:d.name,id:d.uuid||d.id}));
  if(activeVersion(JSON.parse(command(['deployments','list','--json'])))!==before)report.blockers.push('Production deployment changed during audit; repeat inventory before any release.');
 }catch{report.blockers.push('Existing Cloudflare authentication or read-only metadata access was unavailable. No configuration attempted.');}
 for(const [name,url,headers] of [['website','https://ygvoice.org/donate.html',{}],['legacyStripeStatus','https://ygvoice-contact.andyelft.workers.dev/api/projects/dignity/checkout/status',{Origin:'https://ygvoice.org'}]]){
  try{const r=await fetch(url,{method:'GET',headers,redirect:'error',signal:AbortSignal.timeout(15000)});const value=name==='website'?await r.text():await r.json();report.publicChecks[name]={httpStatus:r.status,...(name==='website'?{centralizedModulePresent:typeof value==='string'&&value.includes('donation-checkout.js'),gatewayMetaPresent:typeof value==='string'&&/name=["']ygv-donation-api["']/.test(value)}:{legacyAvailabilityReported:value.available===true,liveCredentialValidityNotEstablished:true})};}catch{report.publicChecks[name]={verified:false};}
 }
 if(!report.repositoryFindings.centralizedProductionRoutePresent)report.blockers.push('Reviewed production source has no centralized donation route; the legacy project endpoint cannot establish full donation-system readiness.');
 if(!report.repositoryFindings.centralizedProductionRoutePresent&&report.repositoryFindings.sandboxAdapterRemainsIsolated)report.blockers.push('Existing centralized adapter is guarded for sandbox use. Do not swap live keys into the test Worker.');
 if(report.repositoryFindings.frontendRequiresSandboxGateway)report.blockers.push('Reviewed frontend intentionally rejects live API responses; an explicit reviewed activation release is still required.');
 report.blockers.push('Live activation requires production implementation verification and explicit approval; sandbox success alone does not satisfy this gate.');
 const directory=resolve(homedir(),'.ygvoice-production-verification');await mkdir(directory,{recursive:true,mode:0o700});const file=resolve(directory,'read-only-audit.json');await writeFile(file,JSON.stringify(report,null,2),{mode:0o600});console.log(JSON.stringify(report,null,2));console.log('Sanitized audit: '+file);return report;
}
let direct=false;try{direct=!!process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url));}catch{}
if(direct)auditProductionDonations().catch(()=>{console.error('Read-only production audit stopped. No payment/configuration changes attempted.');process.exitCode=1;});
