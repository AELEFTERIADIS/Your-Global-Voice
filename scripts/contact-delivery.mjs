import {representationOptions} from '../public/ambassador-options.js';
import {partnershipTypes} from '../public/partnership-options.js';
import {expertiseOptions} from '../public/expertise-options.js';
import {fundraiserTypes} from '../public/fundraiser-options.js';
import {sponsorTypes,sponsorshipAreas,sponsorshipTypes} from '../public/sponsorship-options.js';
import countries from '../content/countries.json' with {type:'json'};
import { randomBytes } from 'node:crypto';

export const categories = [
  'General Inquiries',
  'Human Rights & Discrimination',
  'Humanitarian Assistance',
  'Animal Welfare',
  'Environmental Protection',
  'Our Projects & Initiatives',
  'Project Proposals & New Ideas',
  'Donations & Financial Support',
  'In-Kind Donations',
  'Volunteering Opportunities',
  'Partnerships & Collaboration',
  'Grants & Funding Opportunities',
  'Sponsorship Opportunities',
  'Media & Press Inquiries',
  'International Cooperation',
  'Requests for Assistance',
  'Other Inquiries',
];
export const successMessage = 'Thank you for contacting Your Global Voice. Your message has been sent successfully. We will respond as soon as possible.';
export const recipientFor = (category) => category === 'Donations & Financial Support' ? 'support@ygvoice.org' : 'info@ygvoice.org';

export function validateInquiry(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return 'Please provide your contact information.';
  if (typeof data.name !== 'string' || !data.name.trim() || data.name.length > 120 || /[\r\n\x00-\x1f\x7f]/.test(data.name)) return 'Please enter a valid full name.';
  if (typeof data.email !== 'string' || data.email.length > 254 || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(data.email)) return 'Please enter a valid email address.';
  if (!categories.includes(data.subject)) return 'Please choose an inquiry category.';
  const initiative=data.applicationVariant==='Suggest an Initiative';
  const ambassador=data.applicationVariant==='Become an Ambassador';
  const partnership=data.applicationVariant==='Partner With Us';
  const sponsorship=data.applicationVariant==='Sponsor a Project',fundraiser=data.applicationVariant==='Start a Fundraiser',expertise=data.applicationVariant==='Share Your Expertise';
  const mobileApplication=!sponsorship&&!fundraiser&&!expertise&&!partnership&&!ambassador&&!initiative&&['Contribute','Participate'].includes(data.mobileApplicationType);
  if (sponsorship||fundraiser||expertise||partnership||ambassador||initiative) {
    const asValue=partnership?data.partneringAs:fundraiser?data.fundraisingAs:data.sponsoringAs,interestLabel=initiative?'initiative':ambassador?'ambassador':partnership?'partnership':expertise?'expertise':fundraiser?'fundraising':'sponsorship';
    if(data.subject!==(initiative?'Project Proposals & New Ideas':ambassador?'Volunteering Opportunities':partnership?'Partnerships & Collaboration':expertise?'Volunteering Opportunities':fundraiser?'Other Inquiries':'Sponsorship Opportunities')||(!expertise&&!ambassador&&!initiative&&!sponsorTypes.includes(asValue)))return partnership?'Please select who you are partnering as.':fundraiser?'Please select who you are fundraising as.':'Please select who you are sponsoring as.';
    if(!expertise&&!ambassador&&!initiative&&asValue!=='Individual'&&asValue!=='Other'&&(typeof data.organization!=='string'||!data.organization.trim()))return 'Please enter your organization or group name.';
    for(const key of ['organization','position'])if(data[key]!==undefined&&(typeof data[key]!=='string'||data[key].length>120||/[\r\n\x00-\x1f\x7f]/.test(data[key])))return 'Please check your organization details.';
    if(typeof data.location!=='string'||(!countries.includes(data.location)&&data.location!=='Other')||(data.location==='Other'&&(typeof data.locationOther!=='string'||!data.locationOther.trim()||data.locationOther.length>120)))return 'Please select a country.';
    if(['United States','United States of America'].includes(data.location)&&(typeof data.usState!=='string'||!data.usState.trim()||data.usState.length>80))return 'Please select a US state.';
    if(initiative&&(typeof data.initiativeTitle!=='string'||!data.initiativeTitle.trim()||data.initiativeTitle.length>200||/[\r\n\x00-\x1f\x7f]/.test(data.initiativeTitle)))return 'Please enter a valid initiative title.';
    for(const [key,allowed] of (initiative?[['initiativeInterests',sponsorshipAreas]]:[[ambassador?'ambassadorInterests':partnership?'partnershipAreas':expertise?'expertiseInterests':fundraiser?'fundraisingAreas':'sponsorshipAreas',sponsorshipAreas],[ambassador?'areasOfRepresentation':partnership?'partnershipTypes':expertise?'areasOfExpertise':fundraiser?'fundraiserTypes':'sponsorshipTypes',ambassador?representationOptions:partnership?partnershipTypes:expertise?expertiseOptions:fundraiser?fundraiserTypes:sponsorshipTypes]]))if(!Array.isArray(data[key])||!data[key].length||data[key].length>allowed.length||new Set(data[key]).size!==data[key].length||data[key].some(x=>!allowed.includes(x)))return 'Please check your '+interestLabel+' interests.';
    const extra=fundraiser?data.fundraisingGoal:data.preferredProject;if(extra!==undefined&&(typeof extra!=='string'||extra.length>200))return fundraiser?'Please shorten your fundraising goal.':'Please shorten your preferred project.';
    if(typeof data.message!=='string'||data.message.length>24000||data.message.includes('\0')||!data.message.startsWith((initiative?'Suggest an Initiative':ambassador?'Become an Ambassador':partnership?'Partner With Us':expertise?'Share Your Expertise':fundraiser?'Start a Fundraiser':'Sponsor a Project')+' Inquiry\n\n')||!data.message.includes('\n\nAdditional information:\n'))return 'Please provide a valid '+interestLabel+' inquiry.';
    const description=data.message.split('\n\nAdditional information:\n').slice(1).join('\n\nAdditional information:\n');
    if(!description.trim())return 'Please enter your message.';
    let words;try{words=[...new Intl.Segmenter(typeof data.applicationLanguage==='string'?data.applicationLanguage:'en',{granularity:'word'}).segment(description)].filter(x=>x.isWordLike).length;}catch{words=(description.trim().match(/\S+/gu)||[]).length;}if(words>1000)return 'Please use no more than 1,000 words.';
  } else if (mobileApplication) {
    if (data.subject!=='Volunteering Opportunities' || typeof data.message!=='string' || data.message.length>24000 || data.message.includes('\0') || !data.message.startsWith(data.mobileApplicationType+' Application\n\n') || !data.message.includes('\n\nDescription:\n')) return 'Please provide a valid application.';
    const description=data.message.slice(data.message.indexOf('\n\nDescription:\n')+15);
    let words;try{words=[...new Intl.Segmenter(typeof data.applicationLanguage==='string'?data.applicationLanguage:'en',{granularity:'word'}).segment(description)].filter(x=>x.isWordLike).length;}catch{words=(description.trim().match(/\S+/gu)||[]).length;}
    if(words>1000)return 'Please use no more than 1,000 words.';
  } else if (typeof data.message !== 'string' || data.message.trim().length < 10 || data.message.length > 5000 || data.message.includes('\0')) return 'Please enter a message between 10 and 5,000 characters.';
  if(mobileApplication&&data.applicationVariant==='Become a Volunteer'){
    if(typeof data.location!=='string'||(!countries.includes(data.location)&&data.location!=='Other')||(data.location==='Other'&&(typeof data.locationOther!=='string'||!data.locationOther.trim()||data.locationOther.length>120)))return 'Please select a country.';
    const causes=['Human Rights & Dignity','Humanitarian Assistance','Animal Welfare','Environmental Protection'];
    if(!Array.isArray(data.volunteerCauses)||!data.volunteerCauses.length||data.volunteerCauses.length>4||data.volunteerCauses.some(value=>!causes.includes(value)))return 'Please select at least one area of interest.';
  }
  if (data.consent !== 'yes') return 'Please agree to the use of your information to respond.';
  return null;
}

export function providerTransport(env = process.env, request = fetch) {
  const key = env.CONTACT_MAIL_API_KEY;
  const from = env.CONTACT_MAIL_FROM;
  if (!key || !from || !/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(from)) return null;
  return async (data) => {
    const response = await request('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(10000),
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [recipientFor(data.subject)], reply_to: data.email,
        subject: data.applicationVariant==='Suggest an Initiative'?'Your Global Voice: Initiative Proposal':data.applicationVariant==='Become an Ambassador'?'Your Global Voice: Ambassador Inquiry':data.applicationVariant==='Partner With Us'?'Your Global Voice: Partnership Inquiry':data.applicationVariant==='Share Your Expertise'?'Your Global Voice: Share Your Expertise':data.applicationVariant==='Start a Fundraiser'?'Your Global Voice: Fundraising Inquiry':`Your Global Voice: ${data.subject}`,
        text: `Full Name: ${data.name.trim()}\nEmail Address: ${data.email}\nInquiry Category: ${data.subject}\n\n${data.message.trim()}` })
    });
    const result = await response.json();
    if (!response.ok || typeof result.id !== 'string' || !result.id) throw new Error('Delivery service did not accept the message.');
    return result.id;
  };
}

export function createContactHandler({ send = providerTransport(), now = Date.now, siteOrigin = process.env.CONTACT_SITE_ORIGIN } = {}) {
  const sessions = new Map();
  const limits = new Map();
  const windowMs = 15 * 60 * 1000;
  const respond = (res, status, message, extra = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ message, ...extra }));
  };
  return async (req, res, path) => {
    if (!['/api/contact', '/api/contact/status'].includes(path)) return false;
    const ip = req.socket.remoteAddress;
    const time = now();
    for (const [token, session] of sessions) if (time - session.time > windowMs) sessions.delete(token);
    for (const [key, limit] of limits) if (time - limit.time > windowMs) limits.delete(key);
    if (path === '/api/contact/status' && req.method === 'GET') {
      if (!send) { respond(res, 503, 'Message delivery is not yet configured. Please use our email or WhatsApp contact.', { available: false }); return true; }
      const limit = limits.get(ip) || { time, attempts: 0, issued: 0 };
      if (limit.issued >= 20 || sessions.size >= 10000) { respond(res, 429, 'Please wait before trying again.'); return true; }
      limit.issued++; limits.set(ip, limit);
      const token = randomBytes(24).toString('hex'); sessions.set(token, { ip, time });
      respond(res, 200, 'You can send your message securely.', { available: true, token }); return true;
    }
    if (path !== '/api/contact' || req.method !== 'POST') { respond(res, 405, 'Method not allowed.'); return true; }
    const allowedOrigin = siteOrigin || (/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '') ? `http://${req.headers.host}` : null);
    if (!allowedOrigin || req.headers.origin !== allowedOrigin) { respond(res, 403, 'This submission origin is not permitted.'); return true; }
    if (!send) { respond(res, 503, 'Message delivery is not yet configured. Please use our email or WhatsApp contact.'); return true; }
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) { respond(res, 415, 'Unsupported submission format.'); return true; }
    const limit = limits.get(ip) || { time, attempts: 0, issued: 0 };
    if (limit.attempts >= 5) { respond(res, 429, 'Too many attempts. Please wait 15 minutes before trying again.'); return true; }
    limit.attempts++; limits.set(ip, limit);
    try {
      const chunks = []; let bytes = 0;
      for await (const chunk of req) { bytes += chunk.length; if (bytes > 32768) { respond(res, 413, 'Your message is too large.'); return true; } chunks.push(chunk); }
      let data;
      try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { respond(res, 400, 'Invalid submission.'); return true; }
      const session = sessions.get(data?.token);
      if (!session || session.ip !== ip || time - session.time < 1000 || data.website) { respond(res, 400, 'Unable to verify this submission. Please refresh the page and try again.'); return true; }
      const error = validateInquiry(data);
      if (error) { respond(res, 400, error); return true; }
      sessions.delete(data.token);
      const accepted = await send(data);
      if (typeof accepted !== 'string' || !accepted) throw new Error('No acceptance identifier.');
      respond(res, 200, successMessage, { accepted: true });
    } catch { respond(res, 502, 'Your message could not be confirmed as received. Please retry or contact us by email.'); }
    return true;
  };
}
