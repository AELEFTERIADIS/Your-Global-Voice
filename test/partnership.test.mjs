import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validateInquiry,providerTransport} from '../scripts/contact-delivery.mjs';
import {partnershipTypes} from '../public/partnership-options.js';
import {preparePages} from '../scripts/prepare-pages.mjs';
import {createPreviewServer} from '../scripts/server.mjs';
const valid=()=>({applicationVariant:'Partner With Us',mobileApplicationType:'Participate',partneringAs:'Individual',name:'Preview Applicant',email:'preview@example.org',subject:'Partnerships & Collaboration',location:'Greece',partnershipAreas:['Animal Welfare'],partnershipTypes:['Community Partnership'],message:'Partner With Us Inquiry\n\nAdditional information:\nWe would like to collaborate.',consent:'yes'});
test('partnership required fields and exact multi-select options are validated server-side',()=>{
 assert.deepEqual(partnershipTypes,['Strategic Partnership','Community Partnership','Corporate Partnership','Humanitarian Collaboration','Joint Projects & Initiatives','Institutional Partnership','Educational & Research Partnership','Resource & In-kind Support','Media & Awareness Partnership','Open to discussion','Other']);
 assert.equal(validateInquiry(valid()),null);
 for(const change of [{name:''},{email:'invalid'},{partneringAs:''},{partneringAs:'Business / Company'},{location:''},{location:'United States'},{location:'Other'},{partnershipAreas:[]},{partnershipTypes:[]},{partnershipTypes:['Unknown']},{partnershipTypes:['Other','Other']},{consent:'no'},{message:'Partner With Us Inquiry\n\nAdditional information:\n  '},{message:'Partner With Us Inquiry\n\nAdditional information:\n'+'word '.repeat(1001)}])assert.ok(validateInquiry({...valid(),...change}),JSON.stringify(change));
 assert.equal(validateInquiry({...valid(),partneringAs:'Business / Company',organization:'Example Group',location:'United States',usState:'New York',partnershipTypes:['Other','Open to discussion']}),null);
 assert.equal(validateInquiry({...valid(),partneringAs:'Other',location:'Other',locationOther:'An island'}),null);
});
test('partnership reuses the existing email provider and routes a distinct inquiry to info',async()=>{
 let email;
 const send=providerTransport({CONTACT_MAIL_API_KEY:'simulated-only',CONTACT_MAIL_FROM:'contact@example.org'},async(url,options)=>{assert.equal(url,'https://api.resend.com/emails');email=JSON.parse(options.body);return {ok:true,json:async()=>({id:'simulated-partnership'})};});
 assert.equal(await send(valid()),'simulated-partnership');assert.deepEqual(email.to,['info@ygvoice.org']);assert.equal(email.reply_to,'preview@example.org');assert.equal(email.subject,'Your Global Voice: Partnership Inquiry');
});
test('partnership routes and static release preserve existing secure contact API configuration',async t=>{
 const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 for(const route of ['/partner-with-us','/partner-with-us/','/partner-with-us.html']){const r=await fetch(`http://127.0.0.1:${server.address().port}`+route);assert.equal(r.status,200);assert.match(await r.text(),/data-partnership-page/);assert.match(r.headers.get('content-security-policy'),/connect-src 'self'/);}
 const temp=await mkdtemp(join(tmpdir(),'ygv-partnership-'));t.after(()=>rm(temp,{recursive:true,force:true}));await preparePages(join(temp,'site'),'https://ygvoice-contact.andyelft.workers.dev');
 const html=await readFile(join(temp,'site','partner-with-us','index.html'),'utf8');assert.match(html,/name="ygv-contact-api" content="https:\/\/ygvoice-contact\.andyelft\.workers\.dev"/);assert.match(html,/src="\.\.\/sponsor-project\.js\?v=/);assert.doesNotMatch(html,/\.\.\/https:/);
 const involved=await readFile(new URL('../public/get-involved.html',import.meta.url),'utf8');assert.match(involved,/class="mgi-option mgi-navigation" href="partner-with-us\/"/);
});
