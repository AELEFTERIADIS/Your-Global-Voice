import test from 'node:test';
import assert from 'node:assert/strict';
import {validateInquiry} from '../scripts/contact-delivery.mjs';
const valid=()=>({name:'Application Reviewer',email:'preview@example.org',subject:'Volunteering Opportunities',mobileApplicationType:'Participate',applicationVariant:'Become a Volunteer',location:'Greece',volunteerCauses:['Animal Welfare'],message:'Participate Application\n\nApplication: Become a Volunteer\n\nDescription:\n',consent:'yes'});
test('volunteer required fields are enforced while phone, opportunities and message remain optional',()=>{
 assert.equal(validateInquiry(valid()),null);
 for(const field of ['name','email','location','consent'])assert.notEqual(validateInquiry({...valid(),[field]:''}),null,field);
 assert.notEqual(validateInquiry({...valid(),volunteerCauses:[]}),null);
 assert.notEqual(validateInquiry({...valid(),volunteerCauses:['Community Outreach']}),null);
 assert.notEqual(validateInquiry({...valid(),location:'Other',locationOther:''}),null);
 assert.equal(validateInquiry({...valid(),location:'Other',locationOther:'A territory not listed'}),null);
});
test('ordinary contact inquiries keep their established validation',()=>{
 assert.equal(validateInquiry({name:'Reviewer',email:'preview@example.org',subject:'General Inquiries',message:'An ordinary contact inquiry.',consent:'yes'}),null);
 assert.notEqual(validateInquiry({name:'Reviewer',email:'preview@example.org',subject:'General Inquiries',message:'',consent:'yes'}),null);
});
