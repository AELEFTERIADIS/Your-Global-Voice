import {inspectDonationConstraints} from './donation-schema-contract.mjs';
import { checkTestProviderCredentials } from './donation-test-service.mjs';
const required={
 donation_designations:['id','kind','name','cause_id'],
 donations:['id','request_id','designation_id','provider','amount_cents','currency','status','checkout_reference','created_at'],
 donation_events:['id','donation_id','provider','provider_event_id','event_type','occurred_at','received_at']
};
// These are fixed internal table names, not user-supplied SQL identifiers.
export async function inspectExistingTestSchema(db){
 const tables={};let compatible=true;
 for(const [table,columns] of Object.entries(required)){
  const result=await db.prepare('PRAGMA table_info('+table+')').all();
  const names=result.results.map(column=>column.name);
  tables[table]={columns:names,missingRequiredColumns:columns.filter(name=>!names.includes(name))};
  if(tables[table].missingRequiredColumns.length)compatible=false;
 }
 return {compatibleWithExistingAdapter:compatible,tables,scope:'column_inventory_only',constraintsVerified:false,rowsRead:false,rowsWritten:false};
}
export async function testReadiness(env,send=fetch){
 if(env.DONATION_TEST_MODE!=='true'||!env.DONATION_DB)throw new Error('Test ledger is not configured.');
 // Verify readable schema before calling providers. Never modify it here.
 const schema=await inspectExistingTestSchema(env.DONATION_DB);
 const constraints=await inspectDonationConstraints(env.DONATION_DB);
 const providers=await checkTestProviderCredentials(env,send);
 if(providers.stripe.accountId)providers.stripe.expectedAccountMatched=!!env.STRIPE_EXPECTED_ACCOUNT_ID&&providers.stripe.accountId===env.STRIPE_EXPECTED_ACCOUNT_ID;
 return {readinessVersion:'donation-readiness-v1',integrationRevision:'shared-donation-system-v1',sandboxCheckoutEnabled:env.STRIPE_CENTRALIZED_TEST_ENABLED==='true',testMode:true,schema,constraints,providers,
  paymentCreated:false,monthlyVerified:false,achVerified:false,walletsVerified:false,
  webhookVerified:false,productionChanged:false};
}
