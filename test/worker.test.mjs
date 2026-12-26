import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { ContactLimits } from '../worker/index.mjs';
import { preparePages } from '../scripts/prepare-pages.mjs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('Worker restricts origins, handles preflight, and fails closed without secrets', async () => {
  const env = { CONTACT_SITE_ORIGIN: 'https://aelefteriadis.github.io' };
  const request = (origin, method = 'GET') => new Request('https://test.workers.dev/api/contact/status', { method, headers: { Origin: origin } });
  assert.equal((await worker.fetch(request('https://other.example'), env)).status, 403);
  assert.equal((await worker.fetch(request(env.CONTACT_SITE_ORIGIN, 'OPTIONS'), env)).status, 204);
  const result = await worker.fetch(request(env.CONTACT_SITE_ORIGIN), env);
  assert.equal(result.status, 503); assert.equal((await result.json()).available, false);
  assert.equal(result.headers.get('Access-Control-Allow-Origin'), env.CONTACT_SITE_ORIGIN);
});

test('persistent Worker limiter validates, routes both inboxes, rejects replay and provider errors', async () => {
  const data = new Map();
  const state = { blockConcurrencyWhile: fn => fn(), storage: { get: async key => structuredClone(data.get(key)), put: async (key, value) => data.set(key, structuredClone(value)), setAlarm: async () => {}, deleteAll: async () => data.clear() } };
  const env = { RESEND_API_KEY: 'simulated-test-key', CONTACT_MAIL_FROM: 'info@ygvoice.org' };
  const handler = new ContactLimits(state, env);
  const payload = { name: 'Test Person', email: 'test@example.org', subject: 'General Inquiries', message: 'This is a simulated inquiry.', consent: 'yes', website: '' };
  const post = body => handler.fetch(new Request('https://test.workers.dev/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
  const original = globalThis.fetch; const sent = [];
  globalThis.fetch = async (url, options) => { sent.push(JSON.parse(options.body)); return Response.json({ id: 'simulated-accepted' }); };
  try {
    assert.equal((await post({ ...payload, token: '__proto__' })).status, 400);
    for (const subject of ['General Inquiries', 'Donations & Financial Support']) {
      const status = await handler.fetch(new Request('https://test.workers.dev/api/contact/status'));
      const { token } = await status.json(); const record = data.get('window'); record.tokens[token] -= 1100;
      const response = await post({ ...payload, subject, token }); assert.equal(response.status, 200); assert.equal((await response.json()).accepted, true);
      assert.deepEqual(sent.at(-1).to, [subject.startsWith('Donations') ? 'support@ygvoice.org' : 'info@ygvoice.org']);
      assert.equal((await post({ ...payload, token })).status, 400);
    }
    assert.equal((await post(payload)).status, 429);
    data.get('window').start -= 900001;
    for (const token of Object.keys(data.get('window').tokens)) data.get('window').tokens[token] -= 900001;
    await handler.alarm(); assert.equal(data.size, 0);
    const { token } = await (await handler.fetch(new Request('https://test.workers.dev/api/contact/status'))).json(); data.get('window').tokens[token] -= 1100;
    globalThis.fetch = async () => Response.json({ error: 'private details' }, { status: 403 });
    const response = await post({ ...payload, token }); assert.equal(response.status, 502); assert.ok(!(await response.text()).includes('private details'));
  } finally { globalThis.fetch = original; }
});

test('configured Pages artifact permits only exact public Worker origin; no credentials included', async () => {
  const temp = await mkdtemp(join(tmpdir(), 'ygv-api-'));
  try {
    await preparePages(join(temp, 'pages'), 'https://contact.example.workers.dev');
    const html = await readFile(join(temp, 'pages/contact.html'), 'utf8');
    assert.match(html, /name="ygv-contact-api" content="https:\/\/contact.example.workers.dev"/);
    assert.match(html, /connect-src 'self' https:\/\/contact.example.workers.dev/);
    for (const origin of ['http://bad.workers.dev', 'https://bad.workers.dev/path', 'https://bad.example', 'https://x.workers.dev"']) await assert.rejects(() => preparePages(join(temp, 'invalid'), origin));
  } finally { await rm(temp, { recursive: true, force: true }); }
});

test('Worker rejects honeypots, missing consent, oversized bodies and expired tokens', async () => {
  const data = new Map(); const state = { blockConcurrencyWhile: fn => fn(), storage: { get: async key => structuredClone(data.get(key)), put: async (key, value) => data.set(key, structuredClone(value)), setAlarm: async () => {} } };
  const handler = new ContactLimits(state, { RESEND_API_KEY: 'simulated-test-key', CONTACT_MAIL_FROM: 'info@ygvoice.org' });
  const base = { name: 'Test Person', email: 'test@example.org', subject: 'General Inquiries', message: 'This is only a test inquiry.', consent: 'yes', website: '' };
  const { token } = await (await handler.fetch(new Request('https://test.workers.dev/api/contact/status'))).json();
  data.get('window').tokens[token] -= 1100;
  const post = body => handler.fetch(new Request('https://test.workers.dev/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
  assert.equal((await post({ ...base, token, website: 'spam' })).status, 400);
  assert.equal((await post({ ...base, token, consent: '' })).status, 400);
  assert.equal((await post({ ...base, token, message: 'x'.repeat(33000) })).status, 413);
  data.get('window').tokens[token] -= 900000;
  assert.equal((await post({ ...base, token })).status, 400);
});

test('Pages workflow connects the confirmed production Worker and isolates its permission to Donate, Contact, Get Involved, Projects and cause contact modals', async () => {
  const workflow = await readFile(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
  const origin = workflow.match(/^\s+CONTACT_API_ORIGIN: (https:\/\/\S+)$/m)?.[1];
  assert.equal(origin, 'https://ygvoice-contact.andyelft.workers.dev');
  const temp = await mkdtemp(join(tmpdir(), 'ygv-production-contact-'));
  try {
    await preparePages(join(temp, 'pages'), origin);
    const contact = await readFile(join(temp, 'pages/contact.html'), 'utf8');
    const application = await readFile(join(temp, 'pages/get-involved.html'), 'utf8');
    assert.ok(application.includes(`connect-src 'self' ${origin}`));
    assert.ok(application.includes(`name="ygv-contact-api" content="${origin}"`));
    assert.ok(contact.includes(`name="ygv-contact-api" content="${origin}"`));
    assert.ok(contact.includes(`connect-src 'self' ${origin}`));
    const projects = await readFile(join(temp, 'pages/projects.html'), 'utf8');
    assert.ok(projects.includes(`connect-src 'self' ${origin}`));
    assert.ok(projects.includes(`name="ygv-contact-api" content="${origin}"`));
    const animal = await readFile(join(temp, 'pages/animal-welfare.html'), 'utf8');
    assert.ok(animal.includes(`connect-src 'self' ${origin}`));
    assert.ok(animal.includes(`name="ygv-contact-api" content="${origin}"`));
    const environment = await readFile(join(temp, 'pages/environmental-protection.html'), 'utf8');
    assert.ok(environment.includes(`connect-src 'self' ${origin}`));
    assert.ok(environment.includes(`name="ygv-contact-api" content="${origin}"`));
    const donate=await readFile(join(temp,'pages/donate.html'),'utf8');
    assert.ok(donate.includes(`connect-src 'self' ${origin}`));
    assert.ok(donate.includes(`name="ygv-donation-api" data-mode="live" content="${origin}/api/donations"`));
    const volunteer=await readFile(join(temp,'pages/volunteer.html'),'utf8');assert.ok(volunteer.includes(`connect-src 'self' ${origin}`));assert.ok(volunteer.includes(`name="ygv-contact-api" content="${origin}"`));
    const { pagesFiles } = await import('../scripts/prepare-pages.mjs');
    for (const file of pagesFiles.filter(file => !['volunteer.html','donation-thank-you.html','donate.html','contact.html', 'get-involved.html', 'projects.html', 'animal-welfare.html','environmental-protection.html'].includes(file))) {
      assert.ok(!(await readFile(join(temp, 'pages', file), 'utf8')).includes(origin));
    }
  } finally { await rm(temp, { recursive: true, force: true }); }
});

test('all three configured website origins receive exact CORS headers for initialization, preflight and submission', async () => {
  const config = await readFile(new URL('../worker/wrangler.toml', import.meta.url), 'utf8');
  assert.match(config, /^keep_vars = true$/m);
  // Only nonsecret identifiers and the five owner-approved new-method switches
  // may be versioned. Existing card/account settings and credentials stay preserved.
  const variableNames = [...config.matchAll(/^([A-Z][A-Z0-9_]*)\s*=/gm)].map(match => match[1]);
  const activationNames = ['CENTRALIZED_STRIPE_WALLETS_ENABLED', 'CENTRALIZED_STRIPE_ACH_LIVE_ENABLED', 'CENTRALIZED_STRIPE_ACH_MONTHLY_ENABLED', 'CENTRALIZED_PAYPAL_LIVE_ENABLED', 'CENTRALIZED_PAYPAL_MONTHLY_ENABLED'];
  assert.deepEqual(variableNames.sort(), ['CENTRALIZED_PAYPAL_MERCHANT_ID', 'PAYPAL_CENTRALIZED_WEBHOOK_ID', ...activationNames].sort());
  for (const name of activationNames) assert.match(config, new RegExp('^' + name + ' = "true"$', 'm'));
  assert.match(config, /^CENTRALIZED_PAYPAL_MERCHANT_ID = "[A-Z0-9]{8,32}"$/m);
  assert.match(config, /^PAYPAL_CENTRALIZED_WEBHOOK_ID = "[A-Z0-9]{5,64}"$/m);
  const expected = ['https://aelefteriadis.github.io', 'https://ygvoice.org', 'https://www.ygvoice.org'];
  const origins = expected.join(',');
  let forwarded = 0;
  const env = { CONTACT_SITE_ORIGINS: origins, RESEND_API_KEY: 'simulated-only', CONTACT_MAIL_FROM: 'info@ygvoice.org', CONTACT_LIMITS: { idFromName: name => name, get: () => ({ fetch: async request => { forwarded++; return Response.json(request.method === 'POST' ? { accepted: true } : { available: true, token: 'simulated-only' }); } }) } };
  for (const origin of expected) {
    for (const method of ['GET', 'OPTIONS', 'POST']) {
      const path = method === 'GET' ? '/api/contact/status' : '/api/contact';
      const response = await worker.fetch(new Request('https://test.workers.dev' + path, { method, headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1', 'Content-Type': 'application/json' }, ...(method === 'POST' ? { body: '{}' } : {}) }), env);
      assert.equal(response.status, method === 'OPTIONS' ? 204 : 200);
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
      assert.equal(response.headers.get('Vary'), 'Origin');
      if (method === 'OPTIONS') assert.equal(response.headers.get('Access-Control-Allow-Headers'), 'Content-Type');
    }
  }
  assert.equal(forwarded, 6);
  for (const origin of ['https://other.example', 'http://ygvoice.org', 'https://ygvoice.org.evil.example', 'null', 'https://ygvoice.org:8443']) {
    const response = await worker.fetch(new Request('https://test.workers.dev/api/contact/status', { headers: { Origin: origin } }), env);
    assert.equal(response.status, 403); assert.equal(response.headers.get('Access-Control-Allow-Origin'), null);
  }
  assert.equal((await worker.fetch(new Request('https://test.workers.dev/api/contact/status'), env)).status, 403);
});

test('approved origins can read initialization errors without bypassing verification', async () => {
  const origins = ['https://aelefteriadis.github.io', 'https://ygvoice.org', 'https://www.ygvoice.org'];
  for (const origin of origins) {
    const base = { CONTACT_SITE_ORIGINS: origins.join(','), RESEND_API_KEY: 'simulated-only', CONTACT_MAIL_FROM: 'info@ygvoice.org' };
    let forwarded = false;
    const cases = [
      { status: 403, ip: false, env: { ...base, CONTACT_LIMITS: { idFromName: () => { forwarded = true; throw new Error('Must not forward without trusted IP'); } } } },
      { status: 503, ip: true, env: { ...base, RESEND_API_KEY: '' } },
      { status: 502, ip: true, env: { ...base, CONTACT_LIMITS: { idFromName: () => { throw new Error('Simulated unavailable binding'); } } } },
      { status: 429, ip: true, env: { ...base, CONTACT_LIMITS: { idFromName: name => name, get: () => ({ fetch: async () => Response.json({ message: 'Please wait.' }, { status: 429 }) }) } } }
    ];
    for (const scenario of cases) {
      const response = await worker.fetch(new Request('https://test.workers.dev/api/contact/status', { headers: { Origin: origin, ...(scenario.ip ? { 'CF-Connecting-IP': '192.0.2.1' } : {}) } }), scenario.env);
      assert.equal(response.status, scenario.status);
      assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin);
      assert.equal(response.headers.get('Vary'), 'Origin');
      assert.equal(response.headers.get('Cache-Control'), 'no-store');
      const body = await response.json();
      assert.notEqual(body.available, true); assert.equal(body.token, undefined);
    }
    assert.equal(forwarded, false);
  }
});

test('fresh Worker tokens survive rate-window rollover and obsolete alarms, but retain minimum age, expiry and replay checks', async () => {
  const data = new Map(); let alarmAt;
  const state = { blockConcurrencyWhile: fn => fn(), storage: { get: async key => structuredClone(data.get(key)), put: async (key, value) => data.set(key, structuredClone(value)), setAlarm: async at => { alarmAt = at; }, deleteAll: async () => data.clear() } };
  const handler = new ContactLimits(state, { RESEND_API_KEY: 'simulated-test-key', CONTACT_MAIL_FROM: 'info@ygvoice.org' });
  const originalNow = Date.now; const originalFetch = globalThis.fetch; let now = 1000000; let deliveries = 0;
  Date.now = () => now;
  globalThis.fetch = async () => { deliveries++; return Response.json({ id: 'simulated-accepted' }); };
  const issue = async () => (await (await handler.fetch(new Request('https://test.workers.dev/api/contact/status'))).json()).token;
  const post = token => handler.fetch(new Request('https://test.workers.dev/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Test', email: 'test@example.org', subject: 'General Inquiries', message: 'Simulated message only.', consent: 'yes', website: '', token }) }));
  try {
    await issue(); now += 899000;
    const token = await issue(); assert.equal(alarmAt, now + 900000);
    assert.equal((await post(token)).status, 400); assert.equal(deliveries, 0);
    now += 2000;
    await handler.alarm(); assert.equal(data.size, 1);
    assert.equal((await post(token)).status, 200); assert.equal(deliveries, 1);
    assert.equal((await post(token)).status, 400); assert.equal(deliveries, 1);
    const expiring = await issue(); now += 900001;
    assert.equal((await post(expiring)).status, 400); assert.equal(deliveries, 1);
  } finally { Date.now = originalNow; globalThis.fetch = originalFetch; }
});

test('production Worker accepts all 17 categories through its provider path with unchanged inbox routing', async () => {
  const { categories } = await import('../scripts/contact-delivery.mjs');
  assert.equal(categories.length, 17);
  const originalFetch = globalThis.fetch; const sent = [];
  globalThis.fetch = async (url, options) => { assert.equal(url, 'https://api.resend.com/emails'); sent.push(JSON.parse(options.body)); return Response.json({ id: 'simulated-accepted' }); };
  try {
    for (const subject of categories) {
      const data = new Map();
      const state = { blockConcurrencyWhile: fn => fn(), storage: { get: async key => structuredClone(data.get(key)), put: async (key, value) => data.set(key, structuredClone(value)), setAlarm: async () => {} } };
      const handler = new ContactLimits(state, { RESEND_API_KEY: 'simulated-test-key', CONTACT_MAIL_FROM: 'info@ygvoice.org' });
      const { token } = await (await handler.fetch(new Request('https://test.workers.dev/api/contact/status'))).json(); data.get('window').tokens[token] -= 1100;
      const response = await handler.fetch(new Request('https://test.workers.dev/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Test', email: 'test@example.org', subject, message: 'Simulated message only.', consent: 'yes', website: '', token }) }));
      assert.equal(response.status, 200, subject); assert.equal((await response.json()).accepted, true);
      assert.deepEqual(sent.at(-1).to, [subject === 'Donations & Financial Support' ? 'support@ygvoice.org' : 'info@ygvoice.org']);
    }
    assert.equal(sent.length, 17);
  } finally { globalThis.fetch = originalFetch; }
});
