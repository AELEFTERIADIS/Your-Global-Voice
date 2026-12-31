import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validateInquiry,providerTransport} from '../scripts/contact-delivery.mjs';
import {preparePages} from '../scripts/prepare-pages.mjs';
import {createPreviewServer} from '../scripts/server.mjs';
const valid=()=>({applicationVariant:'Suggest an Initiative',mobileApplicationType:'Participate',name:'Preview Applicant',email:'preview@example.org',subject:'Project Proposals & New Ideas',location:'Greece',initiativeInterests:['Animal Welfare'],initiativeTitle:'Community care initiative',message:'Suggest an Initiative Inquiry\n\nAdditional information:\nI would like to suggest a community initiative.',consent:'yes'});
test('initiative inquiries enforce title, required interests, country, consent and 1000-word limit',()=>{
 assert.equal(validateInquiry(valid()),null);
 for(const change of [{name:''},{email:'invalid'},{location:''},{location:'United States'},{location:'Other'},{initiativeTitle:undefined},{initiativeTitle:'  '},{initiativeTitle:'x'.repeat(201)},{initiativeTitle:'Invalid\nTitle'},{initiativeInterests:[]},{initiativeInterests:['Unknown']},{initiativeInterests:['Other','Other']},{consent:'no'},{message:'Suggest an Initiative Inquiry\n\nAdditional information:\n  '},{message:'Suggest an Initiative Inquiry\n\nAdditional information:\n'+'word '.repeat(1001)}])assert.ok(validateInquiry({...valid(),...change}),JSON.stringify(change));
 assert.equal(validateInquiry({...valid(),location:'United States',usState:'New York',initiativeInterests:['Other','Animal Welfare'],message:'Suggest an Initiative Inquiry\n\nAdditional information:\n'+'word '.repeat(1000)}),null);
 assert.equal(validateInquiry({...valid(),location:'Other',locationOther:'An island'}),null);
});
test('initiative inquiries use existing delivery with a distinct subject, info recipient and provider acceptance',async()=>{
 let email;const env={CONTACT_MAIL_API_KEY:'simulated-only',CONTACT_MAIL_FROM:'contact@example.org'};
 const send=providerTransport(env,async(url,options)=>{assert.equal(url,'https://api.resend.com/emails');email=JSON.parse(options.body);return {ok:true,json:async()=>({id:'simulated-initiative'})};});
 assert.equal(await send(valid()),'simulated-initiative');assert.deepEqual(email.to,['info@ygvoice.org']);assert.equal(email.reply_to,'preview@example.org');assert.equal(email.subject,'Your Global Voice: Initiative Proposal');
 await assert.rejects(()=>providerTransport(env,async()=>({ok:false,json:async()=>({})}))(valid()),/did not accept/);
});
test('independent initiative routes and static artifact retain secure contact API and mobile navigation',async t=>{
 const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 for(const route of ['/suggest-an-initiative','/suggest-an-initiative/','/suggest-an-initiative.html']){const r=await fetch(`http://127.0.0.1:${server.address().port}`+route);assert.equal(r.status,200);assert.match(await r.text(),/data-initiative-page/);assert.match(r.headers.get('content-security-policy'),/connect-src 'self'/);}
 const temp=await mkdtemp(join(tmpdir(),'ygv-initiative-'));t.after(()=>rm(temp,{recursive:true,force:true}));await preparePages(join(temp,'site'),'https://ygvoice-contact.andyelft.workers.dev');
 const html=await readFile(join(temp,'site','suggest-an-initiative','index.html'),'utf8');assert.match(html,/name="ygv-contact-api" content="https:\/\/ygvoice-contact\.andyelft\.workers\.dev"/);assert.match(html,/src="\.\.\/sponsor-project\.js\?v=/);assert.doesNotMatch(html,/\.\.\/https:/);
 const involved=await readFile(new URL('../public/get-involved.html',import.meta.url),'utf8');assert.match(involved,/class="mgi-option mgi-navigation" href="suggest-an-initiative\/"/);
});
