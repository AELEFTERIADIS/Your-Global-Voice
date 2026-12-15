import test from 'node:test';import assert from 'node:assert/strict';
import {sanitizedProductionInventory} from '../scripts/audit-production-donations.mjs';
test('production audit exposes binding names and database identity, never credentials or plain-text values',()=>{
 const report=sanitizedProductionInventory({id:'existing-version',resources:{bindings:[{name:'STRIPE_SECRET_KEY',type:'secret_text',value:'do-not-print'},{name:'STRIPE_WEBHOOK_SECRET',type:'secret_text',value:'do-not-print'},{name:'DONATION_DB',type:'d1',id:'existing-db'},{name:'OTHER',type:'plain_text',text:'do-not-print'}]}});
 assert.equal(report.encryptedStripeCredentialPresent,true);assert.equal(report.encryptedWebhookCredentialPresent,true);assert.ok(!JSON.stringify(report).includes('do-not-print'));assert.equal(report.bindings.find(b=>b.name==='DONATION_DB').databaseId,'existing-db');
 assert.throws(()=>sanitizedProductionInventory({}));
});
