import {animalSupportArea} from '../public/animal-general-support-options.js';
import {centralizedPayPalReadiness,centralizedPayPalCheckout,centralizedPayPalConfirmation,centralizedPayPalWebhook} from './centralized-paypal-production.mjs';
// Existing production Worker/DO extension. No new resources; activation defaults OFF.
import {readLiveBankPayment} from './stripe-bank-state.mjs';
import {createHostedStripeSession,checkoutClientHash} from './project-checkout.mjs';
import {resolveDesignation,donationRegistry,donationPurposeLabel} from './donation-registry.mjs';
import {verifyStripeSignature,STRIPE_API_VERSION,STRIPE_TEST_EVENTS,STRIPE_WEBHOOK_API_VERSIONS} from './stripe-verification.mjs';
export const PRODUCTION_REVISION='centralized-production-payments-v5';
const effectiveKey=env=>env.CENTRALIZED_STRIPE_SECRET_KEY||env.STRIPE_SECRET_KEY;
const apiOrigin='https://api.stripe.com/v1/',webhookURL='https://ygvoice-contact.andyelft.workers.dev/api/donations/stripe/webhook';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const ref=x=>typeof x==='string'?x:x?.id;
const json=(status,value)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
export function productionIntent(input){
 if(!input||Object.keys(input).some(k=>!['provider','designationId','projectId','amountCents','frequency','paymentMethod','requestId','supportAreaId'].includes(k))||input.provider!=='stripe'||!['card','ach'].includes(input.paymentMethod)||!uuid.test(input.requestId||'')||!Number.isSafeInteger(input.amountCents)||input.amountCents<100||input.amountCents>1000000||!['once','monthly'].includes(input.frequency))throw Error('Invalid card donation.');
 let d=input.designationId==='support-operations'?{designationId:'support-operations',kind:'general',causeId:null,projectId:null}:resolveDesignation(input.designationId);
 if(input.projectId){const p=resolveDesignation(input.projectId);if(p.projectId!==input.projectId||p.causeId!==d.designationId)throw Error('Project/cause conflict.');d=p;}
 const area=input.supportAreaId!==undefined?animalSupportArea(input.supportAreaId):null;if(input.supportAreaId!==undefined&&(!area||d.designationId!=='animal-welfare'||d.projectId))throw Error('Invalid animal support area.');
 return {...d,...(area?{supportAreaId:area.id,supportPurpose:area.name}:{}),amountCents:input.amountCents,frequency:input.frequency,requestId:input.requestId.toLowerCase(),...(input.paymentMethod==='ach'?{paymentMethod:'ach'}:{})};
}
export function productionMetadata(intent){return {ygv_integration:'centralized-v1',donation_id:intent.requestId,designation_id:intent.designationId,cause_id:intent.causeId||'',project_id:intent.projectId||'',frequency:intent.frequency,amount_cents:String(intent.amountCents),...(intent.paymentMethod==='ach'?{payment_method:'ach'}:{}),...(intent.rootProjectId?{root_project_id:intent.rootProjectId,support_purpose:intent.supportPurpose}:{}),...(intent.supportAreaId?{support_area_id:intent.supportAreaId,support_purpose:intent.supportPurpose}:{})};}
function metadataIntent(m){if(m?.ygv_integration!=='centralized-v1')return null;const p=productionIntent({provider:'stripe',designationId:m.project_id?m.cause_id:m.designation_id,...(m.project_id?{projectId:m.project_id}:{}),amountCents:Number(m.amount_cents),frequency:m.frequency,paymentMethod:m.payment_method||'card',requestId:m.donation_id,...(m.support_area_id?{supportAreaId:m.support_area_id}:{})});for(const[k,v]of Object.entries(productionMetadata(p)))if((m[k]||'')!==v)throw Error('Payment attribution differs.');return p;}
export function productionCheckoutParams(intent){
 const baseName=donationPurposeLabel(intent.designationId,{generalCauseSupport:!intent.projectId}),name=baseName&&(intent.supportAreaId?baseName+' — '+intent.supportPurpose:baseName);
 if(!name)throw Error('Designation is unavailable.');
 const p=new URLSearchParams({mode:intent.frequency==='monthly'?'subscription':'payment','payment_method_types[0]':intent.paymentMethod==='ach'?'us_bank_account':'card','line_items[0][quantity]':'1','line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(intent.amountCents),'line_items[0][price_data][product_data][name]':'Your Global Voice — '+name,success_url:'https://ygvoice.org/donation-thank-you.html?request_id='+intent.requestId,cancel_url:'https://ygvoice.org/donate.html?checkout=cancelled'});
 if(intent.frequency==='monthly')p.set('line_items[0][price_data][recurring][interval]','month');
 const target=intent.frequency==='monthly'?'subscription_data':'payment_intent_data';for(const[k,v]of Object.entries(productionMetadata(intent)))if(v){p.set('metadata['+k+']',v);p.set(target+'[metadata]['+k+']',v);}return p;
}
export function stripeCredentialKind(value){
 if(!value)return 'missing';
 for(const [prefix,kind] of [['sk_live_','standard_live'],['rk_live_','restricted_live'],['sk_test_','standard_test'],['rk_test_','restricted_test']])if(value.startsWith(prefix)&&/^\S+$/.test(value)&&value.length>prefix.length)return kind;
 return 'unrecognized';
}
export function safeProductionError(value,env={}){
 let text=typeof value==='string'?value:'Operation failed before a diagnostic response.';
 for(const name of ['STRIPE_SECRET_KEY','CENTRALIZED_STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','RESEND_API_KEY','PAYPAL_CLIENT_ID','PAYPAL_CLIENT_SECRET'])if(typeof env[name]==='string'&&env[name])text=text.replaceAll(env[name],'[redacted]');
 return text.replace(/\b(?:sk|rk|pk)_(?:live|test)_[^\s"'<>]+/g,'[redacted-key]').replace(/\bwhsec_[^\s"'<>]+/g,'[redacted-secret]').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,'[redacted-email]').slice(0,700);
}
const liveCredential=value=>['standard_live','restricted_live'].includes(stripeCredentialKind(value));
async function api(env,path,send=fetch,options={}){
 if(!liveCredential(effectiveKey(env)))throw Error('Live Stripe credential required.');
 const r=await send(apiOrigin+path,{...options,redirect:'manual',headers:{Authorization:'Bearer '+effectiveKey(env),'Stripe-Version':STRIPE_API_VERSION,...options.headers},signal:AbortSignal.timeout(15000)});if(!r.ok){const error=new Error('Stripe verification failed.');error.httpStatus=r.status;throw error;}return r.json();
}
export async function productionPreflight(env,send=fetch){
 const report={integrationRevision:PRODUCTION_REVISION,mode:'live',credentialKind:stripeCredentialKind(effectiveKey(env)),credentialSource:env.CENTRALIZED_STRIPE_SECRET_KEY?'centralized_secret':'existing_project_secret',verificationErrors:[],stripeRequests:[],liveCheckoutEnabled:false,available:false,accountId:null,accountMatched:false,liveKeyVerified:false,checkoutPermissionProbePassed:false,cardCapabilityVerified:false,cardConfigurationVerified:false,walletRestrictionsVerified:false,webhookConfigured:false,webhookSecretPresent:/^whsec_\S+$/.test(env.STRIPE_WEBHOOK_SECRET||''),signedWebhookProbeVerified:false,actualLiveEventObserved:false,methods:{},requiresApproval:true};
 if(!liveCredential(effectiveKey(env)))return report;
 const tracedSend=async(url,options)=>{
  const trace={method:options.method||'GET',endpoint:url,httpStatus:null,stripeRequestId:null,...(options.body==='mode=ygv_invalid_permission_probe'?{nonfinancialPermissionProbe:true}:{} )};
  report.stripeRequests.push(trace);
  try{
   const response=await send(url,options);trace.httpStatus=response.status;
   const id=response.headers.get('request-id');trace.stripeRequestId=/^req_[A-Za-z0-9]+$/.test(id||'')?id:null;
   if(!response.ok){try{const value=await response.clone().json(),e=value?.error;if(e&&typeof e==='object')trace.stripeError={...Object.fromEntries(['type','code','param'].filter(k=>typeof e[k]==='string'&&/^[A-Za-z0-9_.\[\]-]{1,160}$/.test(e[k])).map(k=>[k,e[k]])),...(typeof e.message==='string'?{message:safeProductionError(e.message,env)}:{})};}catch{trace.responseFormat='non_json_error';}}
   return response;
  }catch(error){trace.workerOrNetworkError={name:typeof error?.name==='string'?error.name.slice(0,60):'Error',message:safeProductionError(error?.message,env)};throw error;}
 };

 const check=async(name,path)=>{try{return await api(env,path,tracedSend);}catch(error){report.verificationErrors.push({check:name,reason:error.httpStatus===401?'authentication_rejected':error.httpStatus===403?'permission_denied':'provider_or_network_error',...(Number.isInteger(error.httpStatus)?{httpStatus:error.httpStatus}:{})});return null;}};
 const account=await check('account_identity','account');if(!account)return report;
 if(!/^acct_[A-Za-z0-9]+$/.test(account.id||'')){report.verificationErrors.push({check:'account_identity',reason:'unexpected_account_response'});return report;}
 report.accountId=account.id;report.accountMatched=account.id===env.CENTRALIZED_STRIPE_ACCOUNT_ID;report.cardCapabilityVerified=account.charges_enabled===true&&account.capabilities?.card_payments==='active';report.achCapabilityVerified=account.charges_enabled===true&&account.capabilities?.us_bank_account_ach_payments==='active';
 const balance=await check('live_mode','balance');report.liveKeyVerified=balance?.livemode===true;
 if(report.liveKeyVerified){
  // Intentionally invalid mode and no line items: Stripe cannot create a Session.
  // An authorization failure is distinct from successful access to parameter validation.
  try{
   const probe=await tracedSend(apiOrigin+'checkout/sessions',{method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+effectiveKey(env),'Stripe-Version':STRIPE_API_VERSION,'Content-Type':'application/x-www-form-urlencoded'},body:'mode=ygv_invalid_permission_probe',signal:AbortSignal.timeout(15000)});
   let value;try{value=await probe.json();}catch{}
   report.checkoutPermissionProbePassed=probe.status===400&&value?.error?.type==='invalid_request_error'&&value.error.param==='mode';
   if(!report.checkoutPermissionProbePassed)report.verificationErrors.push({check:'checkout_write_permission_probe',reason:probe.status===403?'permission_denied':'expected_validation_response_not_observed',httpStatus:probe.status});
  }catch{report.verificationErrors.push({check:'checkout_write_permission_probe',reason:'provider_or_network_error'});}
 }
 const configs=await check('payment_configuration','payment_method_configurations?limit=100');
 const defaults=configs?.data?.filter(x=>x.is_default===true&&x.active===true&&x.livemode===true)||[];
 report.cardConfigurationVerified=configs?.has_more===false&&defaults.length===1&&defaults[0].card?.available===true&&defaults[0].card?.display_preference?.value==='on';
 report.achConfigurationVerified=configs?.has_more===false&&defaults.length===1&&defaults[0].us_bank_account?.available===true&&defaults[0].us_bank_account?.display_preference?.value==='on';
 const walletsOptedIn=env.CENTRALIZED_STRIPE_WALLETS_ENABLED==='true',configuration=defaults[0];report.walletConfiguration=Object.fromEntries(['apple_pay','google_pay','link'].map(name=>[name,{available:configuration?.[name]?.available===true,preference:configuration?.[name]?.display_preference?.value||'unknown'}]));
 report.hostedWallets={optedIn:walletsOptedIn,applePay:walletsOptedIn&&configuration?.apple_pay?.available===true&&configuration.apple_pay.display_preference?.value==='on',googlePay:walletsOptedIn&&configuration?.google_pay?.available===true&&configuration.google_pay.display_preference?.value==='on'};
 report.walletRestrictionsVerified=configs?.has_more===false&&defaults.length===1&&configuration.link?.display_preference?.value==='off'&&['apple_pay','google_pay'].every(name=>configuration[name]?.display_preference?.value==='off'||(walletsOptedIn&&configuration[name]?.display_preference?.value==='on'));
 const endpoints=await check('webhook_inventory','webhook_endpoints?limit=100');report.webhookConfigured=endpoints?.has_more===false&&endpoints.data?.some(x=>x.livemode===true&&x.status==='enabled'&&x.url===webhookURL&&STRIPE_WEBHOOK_API_VERSIONS.includes(x.api_version)&&Array.isArray(x.enabled_events)&&STRIPE_TEST_EVENTS.every(e=>x.enabled_events.includes(e)||x.enabled_events.includes('*')))===true;

 report.paypal=await centralizedPayPalReadiness(env,tracedSend,{inspectDisabled:true});
 return report;
}
async function body(request,limit){const reader=request.body?.getReader();if(!reader)throw Error('Body required.');let n=0;const chunks=[];while(true){const x=await reader.read();if(x.done)break;n+=x.value.length;if(n>limit){await reader.cancel();throw Error('Body too large.');}chunks.push(x.value);}const bytes=new Uint8Array(n);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}return bytes;}
async function digest(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');}
function object(env,name){return env.CONTACT_LIMITS.get(env.CONTACT_LIMITS.idFromName('central-donation:'+name));}
const internal=(path,value)=>new Request('https://internal/donation/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)});
async function proofTag(env){return digest((effectiveKey(env)||'')+'\n'+(env.STRIPE_WEBHOOK_SECRET||'')+'\n'+(env.CENTRALIZED_STRIPE_ACCOUNT_ID||''));}
async function preflightWithProof(env){const report=await productionPreflight(env);const proof=await (await object(env,'webhook-proof').fetch(internal('proof-read',{}))).json();report.signedWebhookProbeVerified=proof.tag===await proofTag(env);report.actualLiveEventObserved=report.signedWebhookProbeVerified&&proof.liveEventObserved===true;const eligible=report.accountMatched&&report.liveKeyVerified&&report.checkoutPermissionProbePassed&&report.cardCapabilityVerified&&report.cardConfigurationVerified&&report.walletRestrictionsVerified&&report.webhookConfigured&&report.webhookSecretPresent&&report.signedWebhookProbeVerified;report.readyForActivationApproval=eligible;report.available=eligible&&env.CENTRALIZED_STRIPE_LIVE_ENABLED==='true';report.liveCheckoutEnabled=report.available;report.methods=report.available?{card:['once','monthly'],...(report.paypal?.available?{paypal:report.paypal.frequency}:{}),...(env.CENTRALIZED_STRIPE_ACH_LIVE_ENABLED==='true'&&report.achCapabilityVerified&&report.achConfigurationVerified?{ach:env.CENTRALIZED_STRIPE_ACH_MONTHLY_ENABLED==='true'?['once','monthly']:['once']}:{})}:{};return report;}
export async function productionDonationRequest(request,env){
 const path=new URL(request.url).pathname;
 if(path==='/api/donations/stripe/webhook')return productionWebhook(request,env);
 if(path==='/api/donations/paypal/webhook')return centralizedPayPalWebhook(request,env);
 const origin=request.headers.get('Origin'),allowed=new Set((env.CONTACT_SITE_ORIGINS||'').split(',').map(x=>x.trim()).filter(x=>['https://ygvoice.org','https://www.ygvoice.org','https://aelefteriadis.github.io'].includes(x)));
 if(!origin||!allowed.has(origin))return json(403,{message:'Origin not permitted.'});
 const cors={'Access-Control-Allow-Origin':origin,Vary:'Origin'};let response,workerPhase='request_routing';
 try{
  if(request.method==='OPTIONS')response=new Response(null,{status:204,headers:{'Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'Content-Type'}});
  else if(!['/api/donations/status','/api/donations/preflight','/api/donations/checkout','/api/donations/confirmation'].includes(path))response=json(404,{message:'Not found.'});
  else if(!request.headers.get('CF-Connecting-IP'))response=json(403,{message:'Trusted client address required.'});
  else{
   workerPhase='client_identity_and_durable_rate_gate';
   const rateKey=await checkoutClientHash(request.headers.get('CF-Connecting-IP'),effectiveKey(env)||env.RESEND_API_KEY);const limited=await object(env,'rate:'+rateKey).fetch(internal('rate',{operation:path.endsWith('/checkout')?'checkout':'readiness'}));
   if(!limited.ok)response=limited;
   else if((path.endsWith('/status')||path.endsWith('/preflight'))&&request.method==='GET'){workerPhase='stripe_preflight_and_webhook_proof';const p=await preflightWithProof(env);response=json(200,path.endsWith('/preflight')?p:{mode:'live',liveCheckoutEnabled:p.available,available:p.available,methods:p.methods});}
   else if(path.endsWith('/confirmation')&&request.method==='POST'){
    const input=JSON.parse(new TextDecoder().decode(await body(request,256)));
    if(!uuid.test(input.requestId||'')||Object.keys(input).some(k=>!['requestId','provider'].includes(k))||input.provider&&!['stripe','paypal'].includes(input.provider))response=json(400,{message:'Valid donation reference required.'});
    else response=input.provider==='paypal'?await centralizedPayPalConfirmation(input.requestId.toLowerCase(),env):await object(env,'request:'+input.requestId.toLowerCase()).fetch(internal('confirmation',{}));
   }
   else if(path.endsWith('/checkout')&&request.method==='POST'){
    if(env.CENTRALIZED_STRIPE_LIVE_ENABLED!=='true')response=json(503,{message:'Online checkout is temporarily unavailable. Please use Other Ways to Donate.'});
    else if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))response=json(415,{message:'JSON required.'});
    else{const input=JSON.parse(new TextDecoder().decode(await body(request,2048))),paypal=input.provider==='paypal';if(paypal&&(!['once','monthly'].includes(input.frequency)||input.paymentMethod!=='card'))throw Error('Unsupported PayPal selection.');const intent=productionIntent(paypal?{...input,provider:'stripe'}:input),p=await preflightWithProof(env);if(!p.available||!p.methods[paypal?'paypal':intent.paymentMethod||'card']?.includes(intent.frequency))response=json(503,{message:'The selected payment method and frequency are not available.'});else response=paypal?await centralizedPayPalCheckout(intent,env):await object(env,'request:'+intent.requestId).fetch(internal('checkout',intent));}
   }else response=json(405,{message:'Method not allowed.'});
  }
 }catch(error){response=json(503,{...(path.endsWith('/preflight')?{integrationRevision:PRODUCTION_REVISION,mode:'live',liveCheckoutEnabled:false,available:false,configurationRequiresReview:true,workerFailure:{phase:workerPhase,name:error?.name||'Error',message:safeProductionError(error?.message,env)}}:{}),message:'Checkout could not be verified. No payment is confirmed.'});}
 const result=new Response(response.body,response);for(const[k,v]of Object.entries(cors))result.headers.set(k,v);return result;
}
export async function productionDonationDurable(request,env,storage,send=fetch){
 const path=new URL(request.url).pathname,data=await request.json();
 if(path.endsWith('/rate')){const key='central-rate:'+ (data.operation==='checkout'?'checkout':'readiness'),limit=data.operation==='checkout'?15:60,now=Date.now();let rate=await storage.get(key);if(!rate||now-rate.start>=900000)rate={start:now,count:0};rate.count++;await storage.put(key,rate);return rate.count>limit?json(429,{message:'Please wait before retrying.'}):json(200,{allowed:true});}
 if(path.endsWith('/proof-read'))return json(200,await storage.get('central-proof')||{tag:null,liveEventObserved:false});
 if(path.endsWith('/proof-write')){const old=await storage.get('central-proof');await storage.put('central-proof',{tag:data.tag,liveEventObserved:data.liveEventObserved===true||(old?.tag===data.tag&&old?.liveEventObserved===true)});return json(200,{received:true});}
 if(path.endsWith('/event')){const old=await storage.get('central-event');if(old)return json(200,{duplicate:true});await storage.put('central-event',data);return json(200,{received:true});}
 if(path.endsWith('/payment-state')){
  if(data.initialInvoiceId&&!/^in_[A-Za-z0-9]+$/.test(data.initialInvoiceId))throw Error('Invalid initial bank invoice.');
  if(!Number.isSafeInteger(data.created)||!['pending','processing','requires_action','failed','expired','settled','refunded','disputed'].includes(data.status))throw Error('Invalid bank state.');
  const old=await storage.get('central-bank-state');
  if(data.initialInvoiceId&&old?.initialInvoiceId&&old.initialInvoiceId!==data.initialInvoiceId)throw Error('Initial invoice identity differs.');
  if(old?.initialInvoiceId&&!data.initialInvoiceId)return json(200,{retained:true});
  if(!old||data.created>=old.created&&!(old.status==='settled'&&['pending','processing'].includes(data.status)))await storage.put('central-bank-state',{...old,...data});
  return json(200,{received:true});
 }
 if(path.endsWith('/confirmation')){
  const saved=await storage.get('central-attempt');
  if(!saved?.sessionId||saved.accountId!==env.CENTRALIZED_STRIPE_ACCOUNT_ID)return json(404,{message:'Donation reference not found. No payment is confirmed.'});
  const intent=JSON.parse(saved.fingerprint),session=await api(env,'checkout/sessions/'+saved.sessionId,send);
  if(session.livemode!==true||session.id!==saved.sessionId||session.currency!=='usd'||session.amount_total!==intent.amountCents||session.mode!==(intent.frequency==='monthly'?'subscription':'payment')||JSON.stringify(metadataIntent(session.metadata))!==saved.fingerprint)throw Error('Donation verification differs.');
  if(intent.paymentMethod==='ach'){
   const recorded=await storage.get('central-bank-state');let piId=ref(session.payment_intent),invoiceId;
   if(intent.frequency==='monthly'){
    invoiceId=recorded?.initialInvoiceId;
    if(!invoiceId)return json(200,{paymentVerified:false,status:recorded?.status==='failed'?'failed':session.status==='expired'?'expired':'processing'});
    const invoice=await api(env,'invoices/'+invoiceId,send),sub=await api(env,'subscriptions/'+ref(session.subscription),send);
    if(ref(invoice.subscription)!==sub.id||sub.id!==ref(session.subscription)||invoice.billing_reason!=='subscription_create'||invoice.currency!=='usd'||invoice.total!==intent.amountCents||invoice.paid_out_of_band===true||JSON.stringify(metadataIntent(sub.metadata))!==saved.fingerprint)throw Error('Initial bank invoice differs.');
    if(invoice.status!=='paid'||invoice.amount_paid!==intent.amountCents)return json(200,{paymentVerified:false,status:['failed','requires_action'].includes(recorded.status)?recorded.status:'processing'});
    piId=ref(invoice.payment_intent);
   }
   const bank=await readLiveBankPayment(intent,piId,path=>api(env,path,send),{invoiceId,validateMetadata:m=>{if(JSON.stringify(metadataIntent(m))!==saved.fingerprint)throw Error('Bank attribution differs.');}});
   if(!bank.paymentVerified)return json(200,{paymentVerified:false,status:session.status==='expired'?'expired':bank.status});
  }
  const verified=session.status==='complete'&&session.payment_status==='paid';
  if(!verified)return json(200,{paymentVerified:false,status:session.status==='expired'?'expired':'unconfirmed'});
  const label=id=>donationPurposeLabel(id,{generalCauseSupport:!intent.projectId});
  return json(200,{paymentVerified:true,amountCents:intent.amountCents,currency:'usd',frequency:intent.frequency,purpose:label(intent.causeId||intent.designationId),project:intent.projectId?donationRegistry.find(d=>d.id===(intent.rootProjectId||intent.projectId))?.name:null,...(intent.rootProjectId||intent.supportAreaId?{supportPurpose:intent.supportPurpose}:{})});
 }
 if(!path.endsWith('/checkout')||env.CENTRALIZED_STRIPE_LIVE_ENABLED!=='true')return json(503,{message:'Checkout disabled.'});
 const intent=productionIntent({provider:'stripe',designationId:data.projectId?data.causeId:data.designationId,...(data.projectId?{projectId:data.projectId}:{}),amountCents:data.amountCents,frequency:data.frequency,paymentMethod:data.paymentMethod||'card',requestId:data.requestId,...(data.supportAreaId!==undefined?{supportAreaId:data.supportAreaId}:{})});
 if(intent.paymentMethod==='ach'&&(env.CENTRALIZED_STRIPE_ACH_LIVE_ENABLED!=='true'||intent.frequency==='monthly'&&env.CENTRALIZED_STRIPE_ACH_MONTHLY_ENABLED!=='true'))return json(503,{message:'Bank checkout is not enabled.'});
 let saved=await storage.get('central-attempt');const fingerprint=JSON.stringify(intent);
 if(saved&&(saved.fingerprint!==fingerprint||saved.accountId!==env.CENTRALIZED_STRIPE_ACCOUNT_ID))return json(409,{message:'This request ID belongs to different selections.'});
 if(!saved){saved={fingerprint,accountId:env.CENTRALIZED_STRIPE_ACCOUNT_ID,startedAt:Date.now()};await storage.put('central-attempt',saved);}
 if(!saved.sessionId&&Date.now()-saved.startedAt>23*60*60*1000)return json(409,{message:'Preserve this request ID and contact support before retrying.'});
 const session=saved.sessionId?await api(env,'checkout/sessions/'+saved.sessionId,send):await createHostedStripeSession({...env,STRIPE_SECRET_KEY:effectiveKey(env)},productionCheckoutParams(intent),'ygv-centralized-live:'+intent.requestId,send,STRIPE_API_VERSION);
 if(session.livemode!==true||!/^cs_live_[A-Za-z0-9]+$/.test(session.id||'')||session.amount_total!==intent.amountCents||session.currency!=='usd'||session.mode!==(intent.frequency==='monthly'?'subscription':'payment')||JSON.stringify(metadataIntent(session.metadata))!==fingerprint)throw Error('Hosted Session differs.');
 if(!saved.sessionId){saved.sessionId=session.id;await storage.put('central-attempt',saved);}
 if(session.status!=='open')return json(409,{message:'This checkout has already completed or expired. Do not repeat payment without checking its status.'});
 const url=new URL(session.url);if(url.origin!=='https://checkout.stripe.com'||url.username||url.password||!url.pathname.includes(session.id))throw Error('Invalid hosted destination.');
 return json(200,{mode:'live',testMode:false,checkoutReference:session.id,approvalURL:url.href});
}
async function productionWebhook(request,env){
 if(request.method!=='POST')return json(405,{message:'Method not allowed.'});
 try{
  const bytes=await body(request,262144);await verifyStripeSignature(bytes,request.headers.get('Stripe-Signature'),env.STRIPE_WEBHOOK_SECRET);
  const event=JSON.parse(new TextDecoder().decode(bytes));if(!/^evt_[A-Za-z0-9]+$/.test(event.id||'')||!STRIPE_WEBHOOK_API_VERSIONS.includes(event.api_version))throw Error('Invalid event envelope.');
  // Stripe's signed dashboard test delivery verifies the secret without recording a gift.
  if(event.livemode===false){await object(env,'webhook-proof').fetch(internal('proof-write',{tag:await proofTag(env)}));return json(200,{received:true,ignoredTestEvent:true,paymentConfirmed:false});}
  if(event.livemode!==true||!STRIPE_TEST_EVENTS.includes(event.type))return json(200,{ignored:true});
  const id=event.data?.object?.id;if(!/^(?:cs_live_|(?:in|sub|ch|dp)_)[A-Za-z0-9]+$/.test(id||''))throw Error('Event object missing.');
  let actual,intent,status,initialInvoiceId,bankInitial=false;
  if(event.type.startsWith('checkout.session.')){actual=await api(env,'checkout/sessions/'+id);intent=metadataIntent(actual.metadata);if(!intent)return json(200,{ignored:true});if(actual.currency!=='usd'||actual.amount_total!==intent.amountCents)throw Error('Session amount differs.');status=actual.payment_status==='paid'?'settled':actual.status==='expired'?'expired':'pending';
   if(intent.paymentMethod==='ach'){
    bankInitial=true;
    if(intent.frequency==='once'){const bank=await readLiveBankPayment(intent,ref(actual.payment_intent),path=>api(env,path),{validateMetadata:m=>{if(JSON.stringify(metadataIntent(m))!==JSON.stringify(intent))throw Error('Bank attribution differs.');}});status=actual.status==='expired'&&!bank.paymentVerified?'expired':bank.status;}
    else status=actual.status==='expired'?'expired':'pending';
   }
  }
  else if(event.type.startsWith('invoice.')){actual=await api(env,'invoices/'+id);if(!ref(actual.subscription))return json(200,{ignored:true});const sub=await api(env,'subscriptions/'+ref(actual.subscription));intent=metadataIntent(sub.metadata);if(!intent)return json(200,{ignored:true});if(intent.frequency!=='monthly'||actual.currency!=='usd'||actual.total!==intent.amountCents)throw Error('Invoice differs.');status=actual.status==='paid'&&actual.amount_paid===intent.amountCents&&actual.paid_out_of_band!==true?'settled':'not_settled';
   if(intent.paymentMethod==='ach'){
    const bank=await readLiveBankPayment(intent,ref(actual.payment_intent),path=>api(env,path),{invoiceId:actual.id});
    if(actual.status==='paid'&&(actual.amount_paid!==intent.amountCents||actual.paid_out_of_band===true||!bank.paymentVerified))throw Error('Bank invoice is not settled as expected.');status=bank.status;
    bankInitial=actual.billing_reason==='subscription_create';if(bankInitial)initialInvoiceId=actual.id;
   }
  }
  else if(event.type.startsWith('customer.subscription.')){actual=await api(env,'subscriptions/'+id);intent=metadataIntent(actual.metadata);status=actual.status;}
  else{actual=await api(env,(event.type==='charge.refunded'?'charges/':'disputes/')+id);const charge=event.type==='charge.refunded'?actual:await api(env,'charges/'+ref(actual.charge));if(!ref(charge.payment_intent))return json(200,{ignored:true});const pi=await api(env,'payment_intents/'+ref(charge.payment_intent));intent=metadataIntent(pi.metadata);if(!intent)return json(200,{ignored:true});if(charge.currency!=='usd'||charge.amount!==intent.amountCents)throw Error('Charge differs.');status=event.type==='charge.refunded'?'refund_recorded':'dispute_recorded';}
  if(!intent)return json(200,{ignored:true});if(actual.livemode!==true||actual.id!==id)throw Error('Live event object differs.');
  await object(env,'event:'+event.id).fetch(internal('event',{eventId:event.id,type:event.type,donationId:intent.requestId,designationId:intent.designationId,causeId:intent.causeId,projectId:intent.projectId,amountCents:intent.amountCents,frequency:intent.frequency,status,objectId:id,...(intent.rootProjectId?{rootProjectId:intent.rootProjectId,supportPurpose:intent.supportPurpose}:{}),...(intent.supportAreaId?{supportAreaId:intent.supportAreaId,supportPurpose:intent.supportPurpose}:{})}));
  if(intent.paymentMethod==='ach'&&bankInitial)await object(env,'request:'+intent.requestId).fetch(internal('payment-state',{status,created:event.created,...(initialInvoiceId?{initialInvoiceId}:{})}));
  await object(env,'webhook-proof').fetch(internal('proof-write',{tag:await proofTag(env),liveEventObserved:true}));return json(200,{received:true});
 }catch{return json(503,{message:'Webhook verification failed. No payment confirmation issued.'});}
}
