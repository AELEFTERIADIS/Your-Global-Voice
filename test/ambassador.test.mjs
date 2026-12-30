import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validateInquiry,providerTransport} from '../scripts/contact-delivery.mjs';
import {representationOptions} from '../public/ambassador-options.js';
import {preparePages} from '../scripts/prepare-pages.mjs';
import {createPreviewServer} from '../scripts/server.mjs';
const valid=()=>({applicationVariant:'Become an Ambassador',mobileApplicationType:'Participate',name:'Preview Applicant',email:'preview@example.org',subject:'Volunteering Opportunities',location:'Greece',ambassadorInterests:['Animal Welfare'],areasOfRepresentation:['Community Outreach'],message:'Become an Ambassador Inquiry\n\nAdditional information:\nI would like to represent our community.',consent:'yes'});
test('ambassador inquiries enforce required selections, approved options, country and message limits',()=>{
 assert.deepEqual(representationOptions,['Community Outreach','Advocacy & Awareness','Public Events & Engagement','National Representation','International Representation','Social Media & Digital Advocacy','Education & Public Speaking','Partnerships & Networking','Fundraising & Donor Engagement','Other']);
 assert.equal(validateInquiry(valid()),null);
 for(const change of [{name:''},{email:'invalid'},{location:''},{location:'United States'},{location:'Other'},{ambassadorInterests:[]},{areasOfRepresentation:[]},{areasOfRepresentation:['Unknown']},{areasOfRepresentation:['Other','Other']},{consent:'no'},{message:'Become an Ambassador Inquiry\n\nAdditional information:\n  '},{message:'Become an Ambassador Inquiry\n\nAdditional information:\n'+'word '.repeat(1001)}])assert.ok(validateInquiry({...valid(),...change}),JSON.stringify(change));
 assert.equal(validateInquiry({...valid(),location:'United States',usState:'New York',ambassadorInterests:['Other'],areasOfRepresentation:['Other','Community Outreach'],message:'Become an Ambassador Inquiry\n\nAdditional information:\n'+'word '.repeat(1000)}),null);
 assert.equal(validateInquiry({...valid(),location:'Other',locationOther:'An island'}),null);
});
test('ambassador delivery uses the existing provider, info inbox and distinct subject only after provider acceptance',async()=>{
 let email;const env={CONTACT_MAIL_API_KEY:'simulated-only',CONTACT_MAIL_FROM:'contact@example.org'};
 const send=providerTransport(env,async(url,options)=>{assert.equal(url,'https://api.resend.com/emails');email=JSON.parse(options.body);return{ok:true,json:async()=>({id:'simulated-ambassador'})};});
 assert.equal(await send(valid()),'simulated-ambassador');assert.deepEqual(email.to,['info@ygvoice.org']);assert.equal(email.reply_to,'preview@example.org');assert.equal(email.subject,'Your Global Voice: Ambassador Inquiry');
 await assert.rejects(()=>providerTransport(env,async()=>({ok:false,json:async()=>({})}))(valid()),/did not accept/);
});
test('independent ambassador routes and published artifact retain secure contact configuration and mobile navigation',async t=>{
 const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 for(const route of ['/become-an-ambassador','/become-an-ambassador/','/become-an-ambassador.html']){const r=await fetch(`http://127.0.0.1:${server.address().port}`+route);assert.equal(r.status,200);assert.match(await r.text(),/data-ambassador-page/);assert.match(r.headers.get('content-security-policy'),/connect-src 'self'/);}
 const temp=await mkdtemp(join(tmpdir(),'ygv-ambassador-'));t.after(()=>rm(temp,{recursive:true,force:true}));await preparePages(join(temp,'site'),'https://ygvoice-contact.andyelft.workers.dev');
 const html=await readFile(join(temp,'site','become-an-ambassador','index.html'),'utf8');assert.match(html,/name="ygv-contact-api" content="https:\/\/ygvoice-contact\.andyelft\.workers\.dev"/);assert.match(html,/src="\.\.\/sponsor-project\.js\?v=/);assert.doesNotMatch(html,/\.\.\/https:/);
 const involved=await readFile(new URL('../public/get-involved.html',import.meta.url),'utf8');assert.match(involved,/class="mgi-option mgi-navigation" href="become-an-ambassador\/"/);
});
