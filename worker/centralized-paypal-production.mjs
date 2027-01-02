import {paypalUsdCents,subscriptionEvents,ensureMonthlyPayPalPlan,verifyMonthlyPayPalPlan,verifyPayPalSubscription,monthlyApprovalURL,readPayPalSubscriptionPayments,verifiedMonthlyTransaction} from './paypal-subscriptions-native.mjs';
// Provider-native one-time and monthly centralized PayPal extension. Existing credentials and CONTACT_LIMITS only; OFF by default.
import {paypalLiveJSON} from './project-paypal.mjs';import {donationRegistry,donationPurposeLabel} from './donation-registry.mjs';
const webhookURL='https://ygvoice-contact.andyelft.workers.dev/api/donations/paypal/webhook',orderEvents=['PAYMENT.CAPTURE.COMPLETED','PAYMENT.CAPTURE.DENIED','PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED'];
const events=[...orderEvents,...subscriptionEvents];
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x),identifier=x=>typeof x==='string'&&/^[A-Z0-9]{10,32}$/.test(x),merchant=x=>typeof x==='string'&&/^[A-Z0-9]{8,32}$/.test(x);
const json=(status,value)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}}),object=(env,id)=>env.CONTACT_LIMITS.get(env.CONTACT_LIMITS.idFromName('central-paypal:request:'+id));
const internal=(action,data)=>new Request('https://internal/central-paypal/'+action,{method:'POST',body:JSON.stringify(data)});
export async function centralizedPayPalReadiness(env,send=fetch,{inspectDisabled=false}={}){
 const enabled=env.CENTRALIZED_PAYPAL_LIVE_ENABLED==='true',result={available:false,configurationReady:false,monthlyConfigurationReady:false,frequency:['once'],merchantConfigured:merchant(env.CENTRALIZED_PAYPAL_MERCHANT_ID),webhookConfigured:false};
 if(!enabled&&!inspectDisabled||!result.merchantConfigured||!env.PAYPAL_CLIENT_ID||!env.PAYPAL_CLIENT_SECRET||!env.PAYPAL_CENTRALIZED_WEBHOOK_ID||!env.CONTACT_LIMITS)return result;
 try{const list=await paypalLiveJSON(env,'/v1/notifications/webhooks',{},send);result.webhookConfigured=Array.isArray(list.webhooks)&&list.webhooks.some(h=>h.id===env.PAYPAL_CENTRALIZED_WEBHOOK_ID&&h.url===webhookURL&&Array.isArray(h.event_types)&&(h.event_types.some(e=>e.name==='*')||orderEvents.every(name=>h.event_types.some(e=>e.name===name))));result.configurationReady=result.webhookConfigured;result.available=enabled&&result.webhookConfigured;if((inspectDisabled||env.CENTRALIZED_PAYPAL_MONTHLY_ENABLED==='true')&&result.configurationReady){const hook=list.webhooks.find(h=>h.id===env.PAYPAL_CENTRALIZED_WEBHOOK_ID);result.monthlyWebhookConfigured=hook.event_types.some(e=>e.name==='*')||subscriptionEvents.every(name=>hook.event_types.some(e=>e.name===name));if(result.monthlyWebhookConfigured){await paypalLiveJSON(env,'/v1/billing/plans?page_size=1',{},send);result.monthlyConfigurationReady=true;if(enabled&&env.CENTRALIZED_PAYPAL_MONTHLY_ENABLED==='true')result.frequency.push('monthly');}}}
 catch(error){result.reason=error.reason||'paypal_provider_or_webhook_unverified';if(error.httpStatus)result.httpStatus=error.httpStatus;}return result;
}
export async function centralizedPayPalCheckout(intent,env){
 if(env.CENTRALIZED_PAYPAL_LIVE_ENABLED!=='true'||!['once','monthly'].includes(intent.frequency)||!uuid(intent.requestId))return json(503,{message:'One-time PayPal checkout is not enabled.'});
 const readiness=await centralizedPayPalReadiness(env);if(!readiness.available||!readiness.frequency.includes(intent.frequency))return json(503,{message:'PayPal receiving account and webhook configuration require verification.'});
 return object(env,intent.requestId).fetch(internal('checkout',intent));
}
export function centralizedPayPalConfirmation(requestId,env){return object(env,requestId).fetch(internal('confirmation',{}));}
function checkOrder(order,saved){
 const unit=order.purchase_units?.[0];if(!identifier(order.id)||order.id!==saved.orderId||order.purchase_units?.length!==1||unit.custom_id!==saved.intent.requestId||unit.reference_id!==saved.intent.designationId||unit.amount?.currency_code!=='USD'||paypalUsdCents(unit.amount.value)!==saved.intent.amountCents||unit.payee?.merchant_id!==saved.merchantId)throw Error('PayPal order recipient, attribution or amount differs.');return unit;
}
function checkedCapture(order,saved,capture){const unit=checkOrder(order,saved);if(!identifier(capture?.id)||!unit.payments?.captures?.some(c=>c.id===capture.id)||capture.amount?.currency_code!=='USD'||paypalUsdCents(capture.amount.value)!==saved.intent.amountCents)throw Error('PayPal capture differs.');return capture;}
export async function centralizedPayPalDurable(request,env,storage,send=fetch){
 const action=new URL(request.url).pathname.split('/').pop(),data=await request.json();let saved=await storage.get('central-paypal-attempt');
 if(action==='monthly-plan'){
  if(env.CENTRALIZED_PAYPAL_LIVE_ENABLED!=='true'||env.CENTRALIZED_PAYPAL_MONTHLY_ENABLED!=='true')return json(503,{message:'Monthly PayPal is not enabled.'});
  const cache={get:key=>storage.get('native-monthly-'+key),put:(key,value)=>storage.put('native-monthly-'+key,value)};
  return json(200,await ensureMonthlyPayPalPlan(data.amountCents,(path,options)=>paypalLiveJSON(env,path,options,send),cache));
 }
 if(action==='checkout'&&data.frequency==='monthly'){
  if(env.CENTRALIZED_PAYPAL_LIVE_ENABLED!=='true'||env.CENTRALIZED_PAYPAL_MONTHLY_ENABLED!=='true'||!merchant(env.CENTRALIZED_PAYPAL_MERCHANT_ID)||!uuid(data.requestId)||!Number.isSafeInteger(data.amountCents)||data.amountCents<100||data.amountCents>1000000)return json(503,{message:'Monthly PayPal is not enabled.'});
  if(saved&&(JSON.stringify(saved.intent)!==JSON.stringify(data)||saved.merchantId!==env.CENTRALIZED_PAYPAL_MERCHANT_ID))return json(409,{message:'Donation reference differs.'});
  if(!saved){saved={intent:data,merchantId:env.CENTRALIZED_PAYPAL_MERCHANT_ID,created:Date.now()};await storage.put('central-paypal-attempt',saved);}
  const planResponse=await object(env,'catalog:'+saved.merchantId).fetch(internal('monthly-plan',{amountCents:data.amountCents}));if(!planResponse.ok)return planResponse;const plan=await planResponse.json();
  if(!saved.subscriptionId){
   if(Date.now()-saved.created>5*60*60*1000)return json(409,{message:'Preserve this pending subscription reference and contact support.'});
   const created=await paypalLiveJSON(env,'/v1/billing/subscriptions',{method:'POST',headers:{'PayPal-Request-Id':'ygv-monthly:'+data.requestId,Prefer:'return=representation'},body:JSON.stringify({plan_id:plan.id,custom_id:data.requestId,application_context:{brand_name:'Your Global Voice',shipping_preference:'NO_SHIPPING',user_action:'SUBSCRIBE_NOW',return_url:'https://ygvoice.org/donation-thank-you.html?provider=paypal&request_id='+data.requestId,cancel_url:'https://ygvoice.org/donate.html?checkout=cancelled'}})},send);
   if(!/^I-[A-Z0-9]{5,48}$/.test(created.id||''))throw Error('Invalid subscription reference.');const sub=await paypalLiveJSON(env,'/v1/billing/subscriptions/'+created.id,{},send);if(sub.id!==created.id)throw Error('Subscription identity differs.');verifyPayPalSubscription(sub,data,plan);saved.subscriptionId=sub.id;saved.planId=plan.id;saved.productId=plan.product_id;saved.approvalURL=monthlyApprovalURL(sub,false);await storage.put('central-paypal-attempt',saved);
  }
  const sub=await paypalLiveJSON(env,'/v1/billing/subscriptions/'+saved.subscriptionId,{},send);verifyPayPalSubscription(sub,data,plan);if(sub.status==='ACTIVE')return json(409,{message:'This subscription is already active. Check its confirmation before subscribing again.'});
  return json(200,{mode:'live',testMode:false,provider:'paypal',checkoutReference:saved.subscriptionId,approvalURL:saved.approvalURL});
 }
 if(saved?.subscriptionId){
  const sub=await paypalLiveJSON(env,'/v1/billing/subscriptions/'+saved.subscriptionId,{},send),plan=await paypalLiveJSON(env,'/v1/billing/plans/'+saved.planId,{},send);verifyMonthlyPayPalPlan(plan,saved.intent.amountCents,saved.productId);verifyPayPalSubscription(sub,saved.intent,plan);if(sub.id!==saved.subscriptionId)throw Error('Native subscription identity differs.');
  if(action==='subscription-webhook'){
   const key='paypal-sub-event:'+data.eventId;if(await storage.get(key))return json(200,{duplicate:true});let transaction=null;
   if(data.type.startsWith('PAYMENT.SALE.')){const list=await readPayPalSubscriptionPayments(sub,(path,options)=>paypalLiveJSON(env,path,options,send),{atTime:data.occurredAt});transaction=list.find(t=>t.id===data.transactionId);if(!transaction)throw Error('Sale is absent from the canonical subscription history.');const amount=transaction.amount_with_breakdown?.gross_amount;if(amount?.currency_code!=='USD'||paypalUsdCents(amount.value)!==saved.intent.amountCents)throw Error('Monthly PayPal amount differs.');}
   if(data.type==='PAYMENT.SALE.COMPLETED'&&verifiedMonthlyTransaction(transaction,saved.intent.amountCents)&&!saved.signedInitialSale){saved.signedInitialSale={id:transaction.id,time:transaction.time};await storage.put('central-paypal-attempt',saved);}
   await storage.put(key,{eventId:data.eventId,type:data.type,status:sub.status,transactionId:transaction?.id||null});return json(200,{received:true});
  }
  if(action==='confirmation'){
   if(!saved.signedInitialSale)return json(200,{paymentVerified:false,status:['CANCELLED','EXPIRED','SUSPENDED'].includes(sub.status)?'failed':'processing'});
   const list=await readPayPalSubscriptionPayments(sub,(path,options)=>paypalLiveJSON(env,path,options,send),{atTime:saved.signedInitialSale.time}),paid=list.find(t=>t.id===saved.signedInitialSale.id);if(!verifiedMonthlyTransaction(paid,saved.intent.amountCents))return json(200,{paymentVerified:false,status:'pending'});
   const name=id=>donationPurposeLabel(id,{generalCauseSupport:!saved.intent.projectId});return json(200,{paymentVerified:true,amountCents:saved.intent.amountCents,currency:'usd',frequency:'monthly',purpose:name(saved.intent.causeId||saved.intent.designationId),project:saved.intent.projectId?donationRegistry.find(d=>d.id===(saved.intent.rootProjectId||saved.intent.projectId))?.name:null,...(saved.intent.rootProjectId||saved.intent.supportAreaId?{supportPurpose:saved.intent.supportPurpose}:{})});
  }
 }
 if(action==='checkout'){
  if(env.CENTRALIZED_PAYPAL_LIVE_ENABLED!=='true'||!merchant(env.CENTRALIZED_PAYPAL_MERCHANT_ID)||!uuid(data.requestId)||data.frequency!=='once'||!Number.isSafeInteger(data.amountCents)||data.amountCents<100||data.amountCents>1000000) return json(503,{message:'PayPal checkout unavailable.'});
  if(saved&&(JSON.stringify(saved.intent)!==JSON.stringify(data)||saved.merchantId!==env.CENTRALIZED_PAYPAL_MERCHANT_ID))return json(409,{message:'Donation reference belongs to different selections.'});
  if(!saved){saved={intent:data,merchantId:env.CENTRALIZED_PAYPAL_MERCHANT_ID,created:Date.now()};await storage.put('central-paypal-attempt',saved);}
  if(!saved.orderId){
   if(Date.now()-saved.created>5*60*60*1000)return json(409,{message:'Preserve this donation reference and contact support before retrying.'});
   const order=await paypalLiveJSON(env,'/v2/checkout/orders',{method:'POST',headers:{'PayPal-Request-Id':'ygv-create:'+data.requestId,Prefer:'return=representation'},body:JSON.stringify({intent:'CAPTURE',purchase_units:[{reference_id:data.designationId,custom_id:data.requestId,...(data.rootProjectId||data.supportAreaId?{description:donationPurposeLabel(data.designationId)+(data.supportAreaId?' — '+data.supportPurpose:'')}:{}),amount:{currency_code:'USD',value:(data.amountCents/100).toFixed(2)}}],payment_source:{paypal:{experience_context:{shipping_preference:'NO_SHIPPING',user_action:'PAY_NOW',return_url:'https://ygvoice.org/donation-thank-you.html?provider=paypal&request_id='+data.requestId,cancel_url:'https://ygvoice.org/donate.html?checkout=cancelled'}}}})},send);
   saved.orderId=order.id;checkOrder(order,saved);const link=order.links?.find(l=>['payer-action','approve'].includes(l.rel))?.href,url=new URL(link);if(url.origin!=='https://www.paypal.com'||url.username||url.password||!['/checkoutnow','/checkoutnow/'].includes(url.pathname)||url.searchParams.get('token')!==order.id)throw Error('Invalid PayPal approval destination.');saved.approvalURL=url.href;await storage.put('central-paypal-attempt',saved);
  }
  const order=await paypalLiveJSON(env,'/v2/checkout/orders/'+saved.orderId,{},send);checkOrder(order,saved);if(order.status==='COMPLETED')return json(409,{message:'This donation was already completed. Check its confirmation before paying again.'});
  return json(200,{mode:'live',testMode:false,provider:'paypal',checkoutReference:saved.orderId,approvalURL:saved.approvalURL});
 }
 if(!saved?.orderId)return json(404,{message:'Donation reference not found.'});
 if(action==='confirmation'){
  let order=await paypalLiveJSON(env,'/v2/checkout/orders/'+saved.orderId,{},send);checkOrder(order,saved);
  if(order.status==='APPROVED'&&env.CENTRALIZED_PAYPAL_LIVE_ENABLED==='true'){if(saved.merchantId!==env.CENTRALIZED_PAYPAL_MERCHANT_ID)return json(409,{message:'Receiving account changed; contact support before completing this donation.'});await paypalLiveJSON(env,'/v2/checkout/orders/'+saved.orderId+'/capture',{method:'POST',headers:{'PayPal-Request-Id':'ygv-capture:'+saved.intent.requestId},body:'{}'},send);order=await paypalLiveJSON(env,'/v2/checkout/orders/'+saved.orderId,{},send);}
  const unit=checkOrder(order,saved),captures=unit.payments?.captures||[];if(order.status!=='COMPLETED'||captures.length!==1)return json(200,{paymentVerified:false,status:'pending'});
  const capture=checkedCapture(order,saved,await paypalLiveJSON(env,'/v2/payments/captures/'+captures[0].id,{},send));if(capture.status!=='COMPLETED')return json(200,{paymentVerified:false,status:['REFUNDED','REVERSED','DECLINED','FAILED'].includes(capture.status)?'failed':'pending'});
  if(saved.signedCaptureId!==capture.id)return json(200,{paymentVerified:false,status:'processing'});
  const name=id=>donationPurposeLabel(id,{generalCauseSupport:!saved.intent.projectId});
  return json(200,{paymentVerified:true,amountCents:saved.intent.amountCents,currency:'usd',frequency:'once',purpose:name(saved.intent.causeId||saved.intent.designationId),project:saved.intent.projectId?donationRegistry.find(d=>d.id===(saved.intent.rootProjectId||saved.intent.projectId))?.name:null,...(saved.intent.rootProjectId||saved.intent.supportAreaId?{supportPurpose:saved.intent.supportPurpose}:{})});
 }
 if(action==='webhook'){
  if(data.order.id!==saved.orderId)return json(409,{message:'PayPal order differs.'});const capture=checkedCapture(data.order,saved,data.capture);
  const eventKey='central-paypal-event:'+data.eventId;if(await storage.get(eventKey))return json(200,{duplicate:true});
  if(data.type==='PAYMENT.CAPTURE.COMPLETED'&&capture.status==='COMPLETED'){saved.signedCaptureId=capture.id;await storage.put('central-paypal-attempt',saved);}
  await storage.put(eventKey,{eventId:data.eventId,type:data.type,captureId:capture.id,status:capture.status});return json(200,{received:true});
 }
 return json(404,{message:'Not found.'});
}
function parent(object,kind){const direct=object.supplementary_data?.related_ids?.[kind+'_id'];if(identifier(direct))return direct;for(const link of object.links||[]){if(link.rel!=='up')continue;try{const url=new URL(link.href),match=url.pathname.match(kind==='order'?/^\/v2\/checkout\/orders\/([A-Z0-9]{10,32})$/:/^\/v2\/payments\/captures\/([A-Z0-9]{10,32})$/);if(['https://api.paypal.com','https://api-m.paypal.com'].includes(url.origin)&&!url.username&&!url.password&&match)return match[1];}catch{}}return null;}
export async function centralizedPayPalWebhook(request,env,send=fetch){
 if(request.method!=='POST')return json(405,{message:'Method not allowed.'});
 try{
  if(!env.PAYPAL_CENTRALIZED_WEBHOOK_ID)throw Error('Webhook not configured.');let length=0,text='';const reader=request.body?.getReader(),decoder=new TextDecoder();if(!reader)throw Error();while(true){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>262144){await reader.cancel();throw Error();}text+=decoder.decode(value,{stream:true});}const event=JSON.parse(text+decoder.decode());
  if(!/^WH-[A-Za-z0-9-]{5,128}$/.test(event.id||'')||!events.includes(event.event_type))throw Error('Unsupported event.');
  const cert=new URL(request.headers.get('paypal-cert-url'));if(!['https://api.paypal.com','https://api-m.paypal.com'].includes(cert.origin)||!cert.pathname.startsWith('/v1/notifications/certs/')||cert.username||cert.password||cert.search||cert.hash)throw Error('Invalid certificate destination.');
  const header=name=>{const value=request.headers.get('paypal-'+name);if(!value||value.length>4096)throw Error('Missing transmission header.');return value;};
  const signature=await paypalLiveJSON(env,'/v1/notifications/verify-webhook-signature',{method:'POST',body:JSON.stringify({auth_algo:header('auth-algo'),cert_url:cert.href,transmission_id:header('transmission-id'),transmission_sig:header('transmission-sig'),transmission_time:header('transmission-time'),webhook_id:env.PAYPAL_CENTRALIZED_WEBHOOK_ID,webhook_event:event})},send);if(signature.verification_status!=='SUCCESS')return json(400,{message:'PayPal signature rejected.'});
  if(subscriptionEvents.includes(event.event_type)){
   let subId=event.event_type.startsWith('BILLING.SUBSCRIPTION.')?event.resource?.id:event.resource?.billing_agreement_id;
   if(!subId&&event.event_type.startsWith('PAYMENT.SALE.')&&identifier(event.resource?.sale_id)){const sale=await paypalLiveJSON(env,'/v1/payments/sale/'+event.resource.sale_id,{},send);if(sale.id!==event.resource.sale_id)throw Error('Monthly refund sale differs.');subId=sale.billing_agreement_id;}
   if(!/^I-[A-Z0-9]{5,48}$/.test(subId||''))return json(200,{ignored:true});const sub=await paypalLiveJSON(env,'/v1/billing/subscriptions/'+subId,{},send);if(sub.id!==subId||!uuid(sub.custom_id))return json(200,{ignored:true});
   return await object(env,sub.custom_id).fetch(internal('subscription-webhook',{eventId:event.id,type:event.event_type,transactionId:event.resource?.sale_id||event.resource?.id,occurredAt:event.create_time}));
  }
  let captureId=event.resource?.id;if(event.event_type==='PAYMENT.CAPTURE.REFUNDED'){if(!identifier(captureId))throw Error('Invalid refund.');captureId=parent(await paypalLiveJSON(env,'/v2/payments/refunds/'+captureId,{},send),'capture');}if(!identifier(captureId))throw Error('Invalid capture.');
  const capture=await paypalLiveJSON(env,'/v2/payments/captures/'+captureId,{},send),orderId=parent(capture,'order');if(capture.id!==captureId)throw Error('Capture identity differs.');if(!orderId)throw Error('Order relation missing.');const order=await paypalLiveJSON(env,'/v2/checkout/orders/'+orderId,{},send),requestId=order.purchase_units?.[0]?.custom_id;if(order.id!==orderId)throw Error('Order identity differs.');if(!uuid(requestId))return json(200,{ignored:true});
  return await object(env,requestId).fetch(internal('webhook',{eventId:event.id,type:event.event_type,order,capture}));
 }catch{return json(503,{message:'PayPal webhook could not be verified. No payment confirmation issued.'});}
}
