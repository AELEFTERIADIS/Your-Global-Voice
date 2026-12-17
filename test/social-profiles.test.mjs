import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pagesFiles} from '../scripts/prepare-pages.mjs';

const facebookUrl = 'https://www.facebook.com/people/Your-Global-Voice-Inc/61565778235381/';

test('every generated desktop and mobile Facebook icon points to the verified public page', async () => {
  for (const file of pagesFiles) {
    const html = await readFile(new URL('../public/' + file, import.meta.url), 'utf8');
    const expectedCount = ['index.html', 'donate.html'].includes(file) ? 2 : 1;
    const facebookLinks = [...html.matchAll(/<a\b[^>]*aria-label="Facebook \(opens in a new tab\)"[^>]*>[\s\S]*?<\/a>/g)].map(m => m[0]);
    assert.equal(facebookLinks.length, expectedCount, file);
    for (const anchor of facebookLinks) {
      assert.ok(anchor.includes('href="' + facebookUrl + '"'), file);
      assert.match(anchor, /target="_blank"/);
      assert.match(anchor, /rel="noopener noreferrer"/);
      assert.match(anchor, /<svg\b[^>]*aria-hidden="true"/);
    }
    assert.equal(html.split(facebookUrl).length - 1, expectedCount, file);
    assert.doesNotMatch(html, /aria-label="Facebook[^"]*not configured|facebook\.com\/share\//i);
    for (const name of ['Instagram', 'X', 'TikTok']) {
      assert.ok(html.includes('aria-label="' + name + ': profile link not configured"'), file);
      if (expectedCount === 2) assert.ok(html.includes('aria-label="' + name + ' — official profile link not configured"'), file);
    }
    assert.doesNotMatch(html, /href="https?:\/\/(?:www\.)?(?:instagram\.com|tiktok\.com|x\.com)\//i);
  }
});
