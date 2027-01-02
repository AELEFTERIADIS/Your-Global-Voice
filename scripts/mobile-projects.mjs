import {readFileSync} from 'node:fs';
import {renderMobileHome} from './mobile-home.mjs';
import {renderDonateReference} from './donate-reference.mjs';
const escape=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
// Each cause owns a normal-flow list. Add future projects here without changing
// layout markup; links are rendered only after a real project page exists.
export const mobileProjectDirectory=Object.freeze([
 {id:'human-rights-dignity',generalSupport:'Human Rights & Dignity – General Support',title:'Human Rights & Dignity',color:'#7834a6',background:'#f3edf8',projects:[]},
 {id:'humanitarian-assistance',generalSupport:'Humanitarian Assistance – General Support',title:'Humanitarian Assistance',color:'#b91c2c',background:'#fff0ef',projects:[]},
 {id:'animal-welfare',generalSupport:'Animal Welfare – General Support',title:'Animal Welfare',color:'#935321',background:'#f3e7d9',projects:[{id:'hope-for-stray-dogs-and-cats',title:'Hope for Stray Dogs & Cats',icon:'dog-cat',href:'hope-for-stray-dogs-and-cats.html'}]},
 {id:'environmental-conservation',generalSupport:'Environmental Protection – General Support',title:'Environmental Protection',color:'#238044',background:'#eef6ec',projects:[]}
]);
const silhouette='<svg viewBox="0 0 104 64" fill="currentColor" aria-hidden="true" focusable="false"><path d="M7 55c4 2 8 2 11 0l6-19 3-12-5-9c-3-7 1-10 7-9l6 5 13 4 1 4c-4 4-10 4-16 1l1 12 9 13h8v5H40l-8-9-3 15h11v5H18C7 61 3 55 4 47c0 5 1 7 3 8Z"/><path d="m70 8-3-7 12 8L91 2l-2 19 8 9-10 6 2 18 10 6H68c-13 0-20-5-20-14-1-4 2-7 4-7-2 8 2 13 12 14l2-19 7-10Z"/></svg>';
export function causeIcons(){
 const source=renderDonateReference(),icons=new Map();
 for(const match of source.matchAll(/<label class="give-cause">([\s\S]*?)<\/label>/g)){
  const id=match[1].match(/value="([^"]+)"/)?.[1],svg=match[1].match(/<svg\b[\s\S]*?<\/svg>/)?.[0];if(id&&svg)icons.set(id,svg);
 }
 return icons;
}
export function renderMobileProjects(){
 const icons=causeIcons(),home=renderMobileHome(),wave=readFileSync(new URL('../public/mobile-home-wave-top.svg',import.meta.url),'utf8');
 const topWave=wave.replaceAll('mobile-top-reference-colors','mobile-projects-top-reference-colors'),bottomWave=wave.replaceAll('mobile-top-reference-colors','mobile-projects-bottom-reference-colors');
 const footer=home.slice(home.indexOf('<svg class="mobile-home-landscape"'),home.lastIndexOf('</div>')).replace('</footer>','<p class="mp-copyright">© 2026 Your Global Voice, Inc.</p></footer>');
 return `<template id="mobile-projects-content"><div class="mobile-projects">${topWave}<header class="mp-page-title"><h1>Our Projects</h1></header><div class="mp-groups">${mobileProjectDirectory.map(cause=>`<section class="mp-cause mp-${cause.id}" aria-labelledby="mp-${cause.id}-title"><div class="mp-cause-heading"><span class="mp-icon">${icons.get(cause.id)}</span><h2 id="mp-${cause.id}-title">${escape(cause.title)}</h2></div><div class="mp-project-list"><a class="mp-project-row mp-support-row" href="${cause.id==='animal-welfare'?'animal-welfare-general-support.html':'donate.html?designation='+cause.id+'#donation-payment'}"><span class="mp-support-title">${escape(cause.generalSupport)}</span><span class="mp-chevron" aria-hidden="true"></span></a>${cause.projects.length?`${cause.projects.map(project=>{const tag=project.href?'a':'div';return `<${tag} class="mp-project-row" data-project-id="${project.id}"${project.href?` href="${escape(project.href)}"`:''}><span class="mp-icon">${project.icon==='dog-cat'?silhouette:icons.get(cause.id)}</span><span class="mp-project-title">${escape(project.title)}</span><span class="mp-chevron" aria-hidden="true"></span></${tag}>`;}).join('')}`:''}</div></section>`).join('')}</div>${bottomWave}${footer}</div></template>`;
}
