import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pagesFiles} from '../scripts/prepare-pages.mjs';

const facebookUrl = 'https://www.facebook.com/people/Your-Global-Voice-Inc/61565778235381/';

test('every generated desktop and mobile Facebook, Instagram, TikTok and X icon links directly to its approved profile', async () => {
  for (const file of pagesFiles) {
    const html = await readFile(new URL('../public/' + file, import.meta.url), 'utf8');
    const baseCount = ['index.html', 'donate.html', 'contact.html', 'about.html', 'get-involved.html','volunteer.html'].includes(file) ? 2 : 1;
    const awarenessCount=['get-involved.html','volunteer.html'].includes(file)?1:0;
    const expectedCount=baseCount+awarenessCount;
    const facebookLinks = [...html.matchAll(/<a\b[^>]*aria-label="Facebook \(opens in a new tab\)"[^>]*>[\s\S]*?<\/a>/g)].map(m => m[0]);
    assert.equal(facebookLinks.length, expectedCount, file);
    for (const anchor of facebookLinks) {
      assert.ok(anchor.includes('href="' + facebookUrl + '"'), file);
      assert.match(anchor, /target="_blank"/);
      assert.match(anchor, /rel="noopener noreferrer"/);
      assert.match(anchor, /<svg\b[^>]*aria-hidden="true"/);
    }
    assert.equal(html.split(facebookUrl).length - 1, expectedCount, file);
    const instagramUrl = 'https://www.instagram.com/yourglobalvoice/';
    const instagramLinks = [...html.matchAll(/<a\b[^>]*aria-label="Instagram \(opens in a new tab\)"[^>]*>[\s\S]*?<\/a>/g)].map(m => m[0]);
    assert.equal(instagramLinks.length, expectedCount, file);
    for (const anchor of instagramLinks) {
      assert.ok(anchor.includes('href="' + instagramUrl + '"'), file);
      assert.match(anchor, /target="_blank"/);
      assert.match(anchor, /rel="noopener noreferrer"/);
      assert.match(anchor, /<svg\b[^>]*aria-hidden="true"/);
    }
    assert.equal(html.split(instagramUrl).length - 1, expectedCount, file);
    assert.doesNotMatch(html, /aria-label="Instagram[^"<>]*(?:not configured|unavailable)|instagram\.com\/yourglobalvoice\/?\?/i, file);
    const tiktokUrl = 'https://www.tiktok.com/@yourglobalvoice';
    const tiktokLinks = [...html.matchAll(/<a\b[^>]*aria-label="TikTok \(opens in a new tab\)"[^>]*>[\s\S]*?<\/a>/g)].map(m => m[0]);
    assert.equal(tiktokLinks.length, expectedCount, file);
    for (const anchor of tiktokLinks) {
      assert.ok(anchor.includes('href="' + tiktokUrl + '"'), file);
      assert.match(anchor, /target="_blank"/);
      assert.match(anchor, /rel="noopener noreferrer"/);
      assert.match(anchor, /<svg\b[^>]*aria-hidden="true"/);
    }
    assert.equal(html.split(tiktokUrl).length - 1, expectedCount, file);
    assert.doesNotMatch(html, /aria-label="TikTok[^"<>]*(?:not configured|unavailable)|tiktok\.com\/@yourglobalvoice\/?\?/i, file);
    const xUrl = 'https://x.com/YGV_org';
    const xLinks = [...html.matchAll(/<a\b[^>]*aria-label="X \(opens in a new tab\)"[^>]*>[\s\S]*?<\/a>/g)].map(m => m[0]);
    assert.equal(xLinks.length, expectedCount, file);
    for (const anchor of xLinks) {
      assert.ok(anchor.includes('href="' + xUrl + '"'), file);
      assert.match(anchor, /target="_blank"/);
      assert.match(anchor, /rel="noopener noreferrer"/);
      assert.match(anchor, /<svg\b[^>]*aria-hidden="true"/);
    }
    assert.equal(html.split(xUrl).length - 1, expectedCount, file);
    assert.doesNotMatch(html, /aria-label="X[^"<>]*(?:not configured|unavailable)|x\.com\/@yourglobalvoice\/?\?/i, file);
    assert.doesNotMatch(html, /aria-label="Facebook[^"]*not configured|facebook\.com\/share\//i);

  }
});
