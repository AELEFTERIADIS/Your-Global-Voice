import {renderMobileGetInvolved} from './mobile-get-involved.mjs';
import {readFileSync} from 'node:fs';
import {renderMobileHome} from './mobile-home.mjs';
import {mobileProjectDirectory,causeIcons} from './mobile-projects.mjs';
const destinations=['human-rights.html','humanitarian.html','animal-welfare.html','environmental-protection.html'];
const esc=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;');
export function renderMobileCauses(){
 const icons=causeIcons(),home=renderMobileHome(),wave=readFileSync(new URL('../public/mobile-home-wave-top.svg',import.meta.url),'utf8');
 const involvement=renderMobileGetInvolved();
 const existingIcon=cls=>involvement.match(new RegExp('<a class="'+cls+'"[^>]*>(<svg[\\s\\S]*?<\\/svg>)'))[1];
 const explore=existingIcon('mgi-option mgi-navigation mgi-explore'),people=existingIcon('mgi-option mgi-navigation mgi-volunteer');
 const heart=home.match(/<a class="mobile-home-donate"[^>]*>(<svg[\s\S]*?<\/svg>)/)[1];
 const secondary=`<nav class="mp-groups mca-secondary" aria-label="Take part in our work">${[['projects.html','Explore Our Projects',explore],['get-involved.html','Get Involved',people]].map(([href,title,icon])=>`<section class="mp-cause"><a class="mp-cause-heading mca-cause-link" href="${href}"><span class="mp-icon">${icon}</span><h2>${title}</h2><span class="mp-chevron" aria-hidden="true"></span></a></section>`).join('')}</nav>`;
 const footer=home.slice(home.indexOf('<svg class="mobile-home-landscape"'),home.lastIndexOf('</div>')).replace('</footer>','<p class="mp-copyright">© 2026 Your Global Voice, Inc.</p></footer>');
 return `<template id="mobile-causes-content"><div class="mobile-projects mobile-causes">${wave.replaceAll('mobile-top-reference-colors','mobile-causes-top-colors')}<header class="mp-page-title"><h1>Our Causes</h1></header><nav class="mp-groups" aria-label="Explore our four causes">${mobileProjectDirectory.map((cause,index)=>`<section class="mp-cause mp-${cause.id}"><a class="mp-cause-heading mca-cause-link" href="${destinations[index]}"><span class="mp-icon">${icons.get(cause.id)}</span><h2>${esc(cause.title)}</h2><span class="mp-chevron" aria-hidden="true"></span></a></section>`).join('')}</nav><div class="mca-support"><a href="donate.html?designation=general-support#donation-payment">${heart}<span>Support Our Work</span></a></div>${secondary}${wave.replaceAll('mobile-top-reference-colors','mobile-causes-bottom-colors')}${footer}</div></template>`;
}
