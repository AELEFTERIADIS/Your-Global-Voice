import {animalSupportArea} from './animal-general-support-options.js';
// Pure shared intent contract: no DOM, presentation, credentials or network access.
// Desktop, tablet and mobile can all submit this same request to the same backend.
export function donationIntent({purposeId,projectId,amountUSD,frequency,paymentMethod,requestId,supportAreaId}){
 const text=String(amountUSD).trim();if(!/^\d{1,5}(?:\.\d{1,2})?$/.test(text))throw Error('Use a USD amount with at most two decimal places.');
 const [whole,cents='']=text.split('.'),amountCents=Number(whole)*100+Number(cents.padEnd(2,'0'));
 if(amountCents<100||amountCents>1000000)throw Error('Supported test amounts are $1–$10,000 USD.');
 if(!['once','monthly'].includes(frequency)||!['card','ach'].includes(paymentMethod)||typeof purposeId!=='string'||!purposeId)throw Error('Invalid donation selections.');
 if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(requestId||''))throw Error('Use one UUID per donation attempt and retain it for retries.');
 if(supportAreaId!==undefined&&(!animalSupportArea(supportAreaId)||purposeId!=='animal-welfare'||projectId&&projectId!==purposeId))throw Error('Invalid animal support area.');
 return {provider:'stripe',designationId:purposeId,...(projectId&&projectId!==purposeId?{projectId}:{}),amountCents,frequency,paymentMethod,requestId,...(supportAreaId!==undefined?{supportAreaId}:{})};
}
