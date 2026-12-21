import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {renderMobileContact} from '../scripts/mobile-contact.mjs';
import {categories} from '../scripts/contact-delivery.mjs';
test('mobile contact reuses all countries and categories, enforces limits, retains consent and safe official links',async()=>{
 const html=renderMobileContact(),countries=JSON.parse(await readFile(new URL('../content/countries.json',import.meta.url)));
 const esc=s=>s.replaceAll('&','&amp;');
 for(const country of countries)assert.ok(html.includes(`value="${esc(country)}"`));
 for(const category of categories)assert.ok(html.includes(`<option>${esc(category)}</option>`));
 for(const name of ['name','email','country','subject','message','consent'])assert.match(html,new RegExp(`name="${name}"[^>]*required`));
 assert.match(html,/minlength="10" maxlength="2000"/);
 assert.match(html,/name="phone"[^>]*type="tel"/);assert.doesNotMatch(html,/name="phone"[^>]*required/);
 assert.doesNotMatch(html,/name="state"/i);
 for(const link of ['mailto:info@ygvoice.org','mailto:support@ygvoice.org','tel:+16316379508'])assert.ok(html.includes(link));
 assert.match(html,/957 Broadway Avenue<br>Holbrook, NY 11741/);
 assert.match(html,/name="website" tabindex="-1"/);
 assert.match(html,/Please do not include sensitive personal or financial information\./);
});
