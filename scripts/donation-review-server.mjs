import {resolveTestDesignation} from '../worker/donation-test-designations.mjs';
// Private same-origin review gateway on the operator's Mac. Admin token stays server-side.
import{createServer}from'node:http';import{readFile,stat}from'node:fs/promises';import{homedir}from'node:os';import{resolve,extname}from'node:path';import{fileURLToPath}from'node:url';import{realpathSync}from'node:fs';
import{safeReadinessReport,verifyExpectedStripeAccount}from'./check-existing-donation-readiness.mjs';
const backend='https://ygvoice-donations-test.andyelft.workers.dev',account='acct_1UPjs98UB0tJCYmG';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.PNG':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.woff2':'font/woff2'};
export async function createDonationReviewServer({token,send=fetch,cardOnly=false,root=fileURLToPath(new URL('../public/',import.meta.url))}={}){
 if(!token){const file=resolve(homedir(),'.ygvoice-donation-test-token'),info=await stat(file);if(process.platform!=='win32'&&(info.mode&0o077)!==0)throw Error('Existing admin-token file must be owner-only.');token=(await readFile(file,'utf8')).trim();}if(token.length<32||/[\r\n]/.test(token))throw Error('Existing test admin token required.');
 const call=async(path,data)=>{const response=await send(backend+path,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(35000)});if(!response.ok)throw Error('Sandbox backend returned HTTP '+response.status+'. No payment is confirmed; retain the same request ID.');return response.json();};
 const ready=safeReadinessReport(await call('/test/readiness',{}));verifyExpectedStripeAccount(ready,account);if(!ready.constraints.verified)throw Error('Existing ledger constraints are unverified.');
 const attempts=new Map();
 const server=createServer(async(request,response)=>{
  const localOrigin='http://127.0.0.1:'+server.address().port;
  const json=(status,data)=>{response.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer'});response.end(JSON.stringify(data));};
  try{
   if(request.headers.host!=='127.0.0.1:'+server.address().port)return json(403,{message:'Loopback host required.'});
   const url=new URL(request.url,localOrigin);
   if(url.pathname.startsWith('/api/donations/')){
    if(url.pathname==='/api/donations/status'&&request.method==='GET')return json(200,{available:true,mode:'sandbox',liveCheckoutEnabled:false,methods:cardOnly?{card:['once','monthly']}:{card:['once','monthly'],ach:['once','monthly'],paypal:['once']}});
    if(request.method!=='POST'||request.headers.origin!==localOrigin||!/^application\/json(?:;|$)/i.test(request.headers['content-type']||''))return json(403,{message:'Trusted review-page JSON request required.'});
    let text='';for await(const chunk of request){text+=chunk;if(Buffer.byteLength(text)>4096)return json(413,{message:'Request too large.'});}const body=JSON.parse(text);
    if(url.pathname==='/api/donations/checkout'){
     if(cardOnly&&(body?.provider!=='stripe'||body?.paymentMethod!=='card'))return json(403,{message:'Only card testing is available. Other payment methods remain disabled.'});
     if(!body||!['stripe','paypal'].includes(body.provider))return json(400,{message:'Choose a supported payment method.'});
     if(body.provider==='paypal'&&body.frequency!=='once')return json(400,{message:'Monthly PayPal is unavailable. Monthly Stripe card and bank donations are supported.'});
     const purpose=resolveTestDesignation(body.designationId);if(body.projectId&&body.projectId!==purpose.designationId){const project=resolveTestDesignation(body.projectId);if(project.projectId!==body.projectId||project.causeId!==purpose.designationId)return json(400,{message:'Project and purpose do not match.'});}
     const input=body.provider==='paypal'?{provider:'paypal',designationId:body.projectId||body.designationId,amountCents:body.amountCents,requestId:body.requestId}:body;
     const result=await call('/test/donations',input);const destination=new URL(result.approvalURL),expected=body.provider==='stripe'?'https://checkout.stripe.com':'https://www.sandbox.paypal.com';
     if((body.provider==='stripe'&&(result.testMode!==true||!/^cs_test_[a-zA-Z0-9]+$/.test(result.checkoutReference||'')))||destination.origin!==expected||destination.username||destination.password)throw Error('Unexpected sandbox destination.');
     attempts.set(result.donationId,{provider:body.provider,requestId:body.requestId});return json(200,{...result,testMode:true});
    }
    if(url.pathname==='/api/donations/paypal-status'){
     if(attempts.get(body.donationId)?.provider!=='paypal')return json(403,{message:'Unknown review checkout.'});
     const state=await call('/test/paypal/status',{donationId:body.donationId});
     if(state.buyerApproved||state.completed)return json(200,await call('/test/paypal/capture',{donationId:body.donationId}));
     return json(200,{testMode:true,paymentVerified:false,status:'awaiting_sandbox_approval'});
    }
    return json(404,{message:'Not found.'});
   }
   if(!['GET','HEAD'].includes(request.method))return json(405,{message:'Method not allowed.'});
   const decoded=decodeURIComponent(url.pathname==='/'?'/donate.html':url.pathname),file=resolve(root,'.'+decoded);if(!file.startsWith(resolve(root)+'/'))return json(403,{message:'Forbidden.'});
   let bytes=await readFile(file);
   if(extname(file)==='.html'){
    let html=bytes.toString();html=html.replace('<head>','<head>\n<meta name="ygv-donation-api" content="/api/donations">');bytes=Buffer.from(html);
   }
   response.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"});response.end(request.method==='HEAD'?undefined:bytes);
  }catch{json(400,{message:'Sandbox review request could not be verified. No payment success is claimed; preserve your request ID.'});}
 });return server;
}
let direct=false;try{direct=!!process.argv[1]&&realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url));}catch{}
if(direct)createDonationReviewServer().then(server=>server.listen(8743,'127.0.0.1',()=>console.log('Interactive SANDBOX Donate review: http://127.0.0.1:8743/donate.html\nAdmin credentials remain server-side. Live checkout is disabled.'))).catch(()=>{console.error('Review gateway could not start. Check existing test access; no credentials were printed.');process.exitCode=1;});
