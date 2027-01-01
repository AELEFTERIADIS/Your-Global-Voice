import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {renderMobileDonate} from '../scripts/mobile-donate.mjs';
import {donationCauses} from '../worker/donation-registry.mjs';
import {createPreviewServer} from '../scripts/server.mjs';

test('mobile donation template preserves registered causes, functional controls, truthful ACH state and existing giving dialogs',()=>{
 const html=renderMobileDonate();
 for(const cause of donationCauses)assert.ok(html.includes(`value="${cause.id}"`));
 for(const value of ['10','25','50','100','custom'])assert.ok(html.includes(`name="giving-amount" value="${value}"`));
 assert.match(html,/name="md-method" value="ach" disabled/);
 for(const cls of ['donate-mailing-dialog','donate-bank-dialog','donate-inkind-dialog','donate-corporate-dialog'])assert.ok(html.includes(cls));
 assert.match(html,/Online checkout is temporarily unavailable/);
 assert.match(html,/<button class="md-donate"[^>]*disabled/);
 assert.match(html,/501\(c\)\(3\)/);
 assert.match(html,/<div class="md-project-group" hidden>/);
 assert.match(html,/<fieldset class="md-frequency"><legend class="md-sr">Donation Frequency<\/legend>/);
 assert.equal((html.match(/class="md-summary-row(?: md-summary-total)?"/g)||[]).length,5);
 const tax=html.match(/<p class="md-tax">([\s\S]*?)<\/p>/)[1];
 assert.equal(tax.replace(/<[^>]+>/g,''),'Your Global Voice, Inc. is a 501(c)(3) tax-exempt nonprofit organization, and donations are tax-deductible to the extent permitted by law.');
 assert.equal((tax.match(/class="md-tax-line"/g)||[]).length,2);
 assert.doesNotMatch(html,/<iframe|Your Global Voice Donation Page\.png|battery|5:44|type="password"|name="card-number"/);
 const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(ids.length,new Set(ids).size);
});
test('mobile donation assets are explicitly served and installation is guarded by the phone breakpoint',async t=>{
 const server=createPreviewServer();await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 for(const name of ['mobile-donate.css','mobile-donate.js']){const res=await fetch(`http://127.0.0.1:${server.address().port}/${name}`);assert.equal(res.status,200);assert.match(res.headers.get('content-type'),name.endsWith('css')?/text\/css/:/javascript/);}
 const js=await readFile(new URL('../public/mobile-donate.js',import.meta.url),'utf8');assert.match(js,/if\(!media.matches\)\{[\s\S]*?return;\s*\}/);assert.match(js,/max-width:47\.999rem/);
 const css=await readFile(new URL('../public/mobile-donate.css',import.meta.url),'utf8');assert.match(css,/@media\(max-width:47\.999rem\)/);
 assert.doesNotMatch(js,/window\.open|buy\.stripe\.com|paypal\.com\/ncp/);
});
