// Extend test attribution without changing the production registry or website.
import {donationRegistry,resolveDesignation} from './donation-registry.mjs';
export const testDonationDesignations=Object.freeze([...donationRegistry,Object.freeze({id:'support-operations',kind:'general',name:'Support Our Operations'})]);
export function resolveTestDesignation(value){
 if(value==='support-operations')return Object.freeze({designationId:value,kind:'general',causeId:null,projectId:null});
 return resolveDesignation(value);
}
