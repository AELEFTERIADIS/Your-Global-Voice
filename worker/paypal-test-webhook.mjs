import {subscriptionEvents} from './paypal-subscriptions-native.mjs';
import {paypalSubscriptionSignedEvent} from './paypal-subscriptions-test.mjs';
// PayPal Sandbox signature verification through PayPal's own verification API.
import {paypalToken,reconcileTestDonation} from './donation-test-service.mjs';
const base='https://api-m.sandbox.paypal.com',identifier=/^[A-Z0-9]{10,32}$/;
export class PayPalWebhookRejection extends Error{}
async function api(path,token,send,options={}){const response=await send(base+path,{...options,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...options.headers},signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Sandbox PayPal verification failed.');return response.json();}
function relatedId(object,kind){
 const supplied=object.supplementary_data?.related_ids?.[kind+'_id'];if(identifier.test(supplied||''))return supplied;
 for(const link of object.links||[]){if(link.rel!=='up')continue;let url;try{url=new URL(link.href);}catch{continue;}if(!['https://api-m.sandbox.paypal.com','https://api.sandbox.paypal.com'].includes(url.origin))continue;const match=url.pathname.match(kind==='order'?/^\/v2\/checkout\/orders\/([A-Z0-9]{10,32})$/:/^\/v2\/payments\/captures\/([A-Z0-9]{10,32})$/);if(match)return match[1];}
 return null;
}
export async function paypalSandboxWebhook(request,env,send=fetch){
 if(env.DONATION_TEST_MODE!=='true'||!env.DONATION_DB)throw Error('Existing sandbox ledger required.');
 let stored;try{stored=await env.DONATION_DB.prepare("SELECT value FROM donation_provider_settings WHERE name='paypal_sandbox_webhook_id'").first();}catch{}
 const webhookId=stored?.value||env.TEST_PAYPAL_WEBHOOK_ID;if(!webhookId)throw Error('Sandbox webhook ID required.');
 const reader=request.body?.getReader();if(!reader)throw new PayPalWebhookRejection();let text='',size=0;const decoder=new TextDecoder();while(true){const{done,value}=await reader.read();if(done)break;size+=value.length;if(size>262144){await reader.cancel();throw new PayPalWebhookRejection();}text+=decoder.decode(value,{stream:true});}let event;try{event=JSON.parse(text+decoder.decode());}catch{throw new PayPalWebhookRejection();}
 const header=name=>request.headers.get('paypal-'+name),cert=header('cert-url');let certURL;try{certURL=new URL(cert);}catch{throw new PayPalWebhookRejection();}
 if(certURL.protocol!=='https:'||certURL.port||certURL.search||certURL.hash||certURL.username||certURL.password||!['api.paypal.com','api-m.paypal.com','api.sandbox.paypal.com','api-m.sandbox.paypal.com'].includes(certURL.hostname)||!certURL.pathname.startsWith('/v1/notifications/certs/'))throw new PayPalWebhookRejection();
 const body={auth_algo:header('auth-algo'),cert_url:cert,transmission_id:header('transmission-id'),transmission_sig:header('transmission-sig'),transmission_time:header('transmission-time'),webhook_id:webhookId,webhook_event:event};
 if(!body.auth_algo||!body.transmission_id||!body.transmission_sig||!body.transmission_time||!/^WH-[A-Z0-9-]{5,120}$/i.test(event.id||''))throw new PayPalWebhookRejection();
 const token=await paypalToken(env,send),verification=await api('/v1/notifications/verify-webhook-signature',token,send,{method:'POST',body:JSON.stringify(body)});if(verification.verification_status!=='SUCCESS')throw new PayPalWebhookRejection();
 if(subscriptionEvents.includes(event.event_type))return paypalSubscriptionSignedEvent(event,env,send);
 if(!['PAYMENT.CAPTURE.COMPLETED','PAYMENT.CAPTURE.DENIED','PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED'].includes(event.event_type))return {ignored:true};
 if(await env.DONATION_DB.prepare("SELECT id FROM donation_events WHERE provider='paypal' AND provider_event_id=?").bind(event.id).first())return {duplicate:true};
 let resource=event.resource,captureId=resource?.id;if(event.event_type==='PAYMENT.CAPTURE.REFUNDED'){
  if(!identifier.test(resource?.id||''))throw new PayPalWebhookRejection();const refund=await api('/v2/payments/refunds/'+resource.id,token,send);captureId=relatedId(refund,'capture')||relatedId(resource,'capture');
 }
 if(!identifier.test(captureId||''))throw new PayPalWebhookRejection();
 const capture=await api('/v2/payments/captures/'+captureId,token,send);if(capture.id!==captureId)throw Error('Capture identity mismatch.');
 const orderId=relatedId(capture,'order')||relatedId(resource,'order');if(!orderId)return {ignored:true};
 const row=await env.DONATION_DB.prepare("SELECT * FROM donations WHERE provider='paypal' AND checkout_reference=?").bind(orderId).first();if(!row)return {ignored:true};
 const order=await api('/v2/checkout/orders/'+orderId,token,send),unit=order.purchase_units?.[0],captures=unit?.payments?.captures||[];
 if(order.id!==orderId||order.purchase_units?.length!==1||unit.custom_id!==row.id||unit.reference_id!==row.designation_id||unit.amount?.currency_code!=='USD'||unit.amount.value!==(row.amount_cents/100).toFixed(2)||!captures.some(c=>c.id===captureId)||capture.amount?.currency_code!=='USD'||capture.amount.value!==(row.amount_cents/100).toFixed(2))throw Error('Sandbox capture attribution/amount mismatch.');
 const now=new Date().toISOString(),occurredAt=Number.isFinite(Date.parse(event.create_time))?new Date(event.create_time).toISOString():now;
 if(event.event_type==='PAYMENT.CAPTURE.REFUNDED'&&!['REFUNDED','PARTIALLY_REFUNDED'].includes(capture.status))throw Error('Refund settlement is not yet authoritative.');
 if(event.event_type==='PAYMENT.CAPTURE.REVERSED'&&!['REVERSED','FAILED'].includes(capture.status))throw Error('Reversal settlement is not yet authoritative.');
 if(capture.status==='COMPLETED'){
  await reconcileTestDonation(env,row.id,send,{id:event.id,type:event.event_type,occurredAt});return {received:true};
 }
 const mapped={REFUNDED:'refunded',PARTIALLY_REFUNDED:'partially_refunded',DECLINED:'failed',FAILED:'failed',REVERSED:'failed'},status=mapped[capture.status];if(!status)throw Error('Capture has no final verified state.');
 await env.DONATION_DB.batch([
  env.DONATION_DB.prepare("INSERT INTO donation_events(donation_id,provider,provider_event_id,event_type,occurred_at,received_at) VALUES (?,'paypal',?,?,?,?) ON CONFLICT(provider,provider_event_id) DO NOTHING").bind(row.id,event.id,event.event_type,occurredAt,now),
  env.DONATION_DB.prepare("UPDATE donations SET status=CASE WHEN status='refunded' THEN status ELSE ? END WHERE id=?").bind(status,row.id)
 ]);return {received:true};
}
