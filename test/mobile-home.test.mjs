import test from 'node:test';
import assert from 'node:assert/strict';
import {renderMobileHome} from '../scripts/mobile-home.mjs';
import {readFile} from 'node:fs/promises';
test('mobile home keeps approved extracted artwork, functional cause/action links, and official contact destinations',()=>{
 const html=renderMobileHome();
 for(const href of ['human-rights.html','humanitarian.html','animal-welfare.html','environmental-protection.html','donate.html#donation-payment','projects.html','https://wa.me/16316379508','mailto:info@ygvoice.org'])assert.ok(html.includes(`href="${href}"`),href);
 assert.match(html,/href="Your Global Voice_ A Voice for All.png"/);
 assert.match(html,/id="mobile-scene-clean-controls"/);
 assert.equal((html.match(/class="mobile-home-cause /g)||[]).length,4);
 assert.match(html,/id="mobile-home-language"/);
 assert.ok(html.includes('class="mobile-social-facebook" href="https://www.facebook.com/people/Your-Global-Voice-Inc/61565778235381/" target="_blank" rel="noopener noreferrer" aria-label="Facebook (opens in a new tab)" title="Facebook"'));
 for(const name of ['Instagram','X','TikTok'])assert.ok(html.includes(`${name} — official profile link not configured`));
 assert.doesNotMatch(html,/<iframe|<form/);
});
test('mobile home visual overrides are restricted to phones',async()=>{
 const css=await readFile(new URL('../public/mobile-home.css',import.meta.url),'utf8');
 assert.match(css,/^\.mobile-home\{display:none\}\n@media\(max-width:47\.999rem\)/);
 assert.match(css,/grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
 assert.match(css,/clip-path:ellipse\(49\.3% 48\.2% at 49\.76% 49\.12%\);transform:none/);
 assert.match(css,/-webkit-text-size-adjust:100%/);
 assert.match(css,/overflow-wrap:normal;word-break:normal;hyphens:none/);
});
test('the mobile reference URL serves the exact newly approved artwork',async t=>{
 const {createPreviewServer}=await import('../scripts/server.mjs');
 const server=createPreviewServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>server.close(resolve)));
 const name='Your Global Voice_ A Voice for All.png';
 const response=await fetch(`http://127.0.0.1:${server.address().port}/${encodeURIComponent(name)}`);
 assert.equal(response.status,200);
 assert.deepEqual(Buffer.from(await response.arrayBuffer()),await readFile(new URL('../public/'+name,import.meta.url)));
});
