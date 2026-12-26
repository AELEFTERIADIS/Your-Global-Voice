import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createPreviewServer} from '../scripts/server.mjs';
import {preparePages} from '../scripts/prepare-pages.mjs';
test('standalone Volunteer route serves the existing application without adding a navigation item',async t=>{
 const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));const origin=`http://127.0.0.1:${server.address().port}`;
 for(const route of ['/volunteer','/volunteer/','/volunteer.html']){const r=await fetch(origin+route);assert.equal(r.status,200);const html=await r.text();assert.match(html,/data-volunteer-page/);assert.match(html,/data-application/);assert.doesNotMatch(html.match(/<header[\s\S]*?<\/header>/)[0],/>Volunteer<|>Become a Volunteer</);assert.match(r.headers.get('content-security-policy'),/connect-src 'self'/);}
 assert.equal((await fetch(origin+'/volunteer.css')).status,200);const involved=await readFile(new URL('../public/get-involved.html',import.meta.url),'utf8');assert.match(involved,/class="mgi-option mgi-navigation mgi-volunteer" href="volunteer\/"/);
});
test('published /volunteer/ preserves project-relative assets and the existing secure contact endpoint',async t=>{
 const temp=await mkdtemp(join(tmpdir(),'ygv-volunteer-'));t.after(()=>rm(temp,{recursive:true,force:true}));await preparePages(join(temp,'site'),'https://ygvoice-contact.andyelft.workers.dev');const html=await readFile(join(temp,'site','volunteer','index.html'),'utf8');assert.match(html,/src="\.\.\/mobile-get-involved\.js\?v=/);assert.match(html,/href="\.\.\/volunteer\.css\?v=/);assert.match(html,/name="ygv-contact-api" content="https:\/\/ygvoice-contact\.andyelft\.workers\.dev"/);assert.doesNotMatch(html,/<base\b/);
});
