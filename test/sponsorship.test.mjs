import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {validateInquiry,recipientFor,providerTransport} from '../scripts/contact-delivery.mjs';
import {createPreviewServer} from '../scripts/server.mjs';import {preparePages} from '../scripts/prepare-pages.mjs';
const valid=()=>({applicationVariant:'Sponsor a Project',mobileApplicationType:'Participate',name:'Test Applicant',email:'test@example.org',subject:'Sponsorship Opportunities',sponsoringAs:'Individual',location:'Greece',sponsorshipAreas:['Animal Welfare'],sponsorshipTypes:['Open to discussion'],message:'Sponsor a Project Inquiry\n\nAdditional information:\nWe would like to discuss a project.',consent:'yes'});
test('sponsorship inquiries use the existing recipient and require full name, category, country and consent',()=>{
 assert.equal(validateInquiry(valid()),null);assert.equal(recipientFor(valid().subject),'info@ygvoice.org');
 for(const update of [{name:''},{sponsoringAs:'Unknown'},{subject:'General Inquiries'},{location:''},{consent:'no'},{sponsorshipAreas:['Forged cause']},{sponsorshipTypes:['Invalid type']}])assert.ok(validateInquiry({...valid(),...update}));
 for(const update of [{sponsorshipAreas:[]},{sponsorshipTypes:[]},{message:'Sponsor a Project Inquiry\n\nAdditional information:\n'},{message:'Sponsor a Project Inquiry\n\nAdditional information:\n   '}])assert.ok(validateInquiry({...valid(),...update}));
 assert.ok(validateInquiry({...valid(),location:'Other'}));assert.equal(validateInquiry({...valid(),location:'Other',locationOther:'A territory'}),null);
 assert.ok(validateInquiry({...valid(),location:'United States'}));assert.equal(validateInquiry({...valid(),location:'United States',usState:'New York'}),null);
 assert.ok(validateInquiry({...valid(),sponsoringAs:'Foundation'}));assert.equal(validateInquiry({...valid(),sponsoringAs:'Foundation',organization:'Example Foundation'}),null);
 assert.ok(validateInquiry({...valid(),message:'Sponsor a Project Inquiry\n\nAdditional information:\nWe would like to discuss a project.'+'word '.repeat(1001)}));
});
test('existing email adapter routes the distinct sponsorship subject and requires provider acceptance',async()=>{
 let posted;const send=providerTransport({CONTACT_MAIL_API_KEY:'simulated-only',CONTACT_MAIL_FROM:'contact@example.org'},async(url,opts)=>{posted=JSON.parse(opts.body);return{ok:true,json:async()=>({id:'simulated-message'})};});assert.equal(await send(valid()),'simulated-message');assert.deepEqual(posted.to,['info@ygvoice.org']);assert.equal(posted.subject,'Your Global Voice: Sponsorship Opportunities');
 const rejected=providerTransport({CONTACT_MAIL_API_KEY:'simulated-only',CONTACT_MAIL_FROM:'contact@example.org'},async()=>({ok:false,json:async()=>({})}));await assert.rejects(rejected(valid()));
});
test('independent sponsorship route and production artifact retain the existing secure endpoint',async t=>{
 const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));for(const route of ['/sponsor-a-project','/sponsor-a-project/','/sponsor-a-project.html']){const r=await fetch(`http://127.0.0.1:${server.address().port}`+route);assert.equal(r.status,200);assert.match(await r.text(),/data-sponsorship-page/);assert.match(r.headers.get('content-security-policy'),/connect-src 'self'/);}
 const temp=await mkdtemp(join(tmpdir(),'ygv-sponsor-'));t.after(()=>rm(temp,{recursive:true,force:true}));await preparePages(join(temp,'site'),'https://ygvoice-contact.andyelft.workers.dev');const html=await readFile(join(temp,'site','sponsor-a-project','index.html'),'utf8');assert.match(html,/src="\.\.\/sponsor-project\.js\?v=/);assert.match(html,/name="ygv-contact-api" content="https:\/\/ygvoice-contact\.andyelft\.workers\.dev"/);assert.match(html,/<header class="site-header"/);assert.match(html,/<footer class="site-footer"/);assert.doesNotMatch(html,/\.\.\/https:/);
});
