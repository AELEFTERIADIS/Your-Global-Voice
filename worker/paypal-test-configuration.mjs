import {subscriptionEvents} from './paypal-subscriptions-native.mjs';
import {paypalToken} from './donation-test-service.mjs';
const base='https://api-m.sandbox.paypal.com';
const target='https://ygvoice-donations-test.andyelft.workers.dev/test/paypal/webhook';
export const paypalEvents=Object.freeze(['PAYMENT.CAPTURE.COMPLETED','PAYMENT.CAPTURE.DENIED','PAYMENT.CAPTURE.REFUNDED','PAYMENT.CAPTURE.REVERSED',...subscriptionEvents]);
async function api(path,token,send,options={}){const response=await send(base+path,{...options,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('PayPal Sandbox app does not permit webhook configuration.');return response.status===204?null:response.json();}
export async function configureExistingPayPalSandboxWebhook(env,send=fetch){
 if(env.DONATION_TEST_MODE!=='true'||!env.DONATION_DB)throw Error('Existing sandbox ledger required.');
 // Serialize setup in existing D1; a failed setup can be safely retried after the lease.
 const now=Date.now(),lock=await env.DONATION_DB.prepare("INSERT INTO donation_provider_settings(name,value,updated_at) VALUES ('paypal_setup_lock',?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at WHERE CAST(value AS INTEGER)<? RETURNING value").bind(String(now+120000),new Date().toISOString(),now).first();
 if(!lock)throw Error('Sandbox webhook setup is already in progress; retry after two minutes.');
 try{
  const token=await paypalToken(env,send),list=await api('/v1/notifications/webhooks',token,send);if(!Array.isArray(list.webhooks))throw Error('Invalid sandbox webhook inventory.');
  const matches=list.webhooks.filter(x=>x.url===target);if(matches.length>1)throw Error('Duplicate existing PayPal destinations require review; none were added.');
  let hook=matches[0];
  if(!hook)hook=await api('/v1/notifications/webhooks',token,send,{method:'POST',body:JSON.stringify({url:target,event_types:paypalEvents.map(name=>({name}))})});
  else if(!hook.event_types?.some(x=>x.name==='*')&&paypalEvents.some(name=>!hook.event_types?.some(x=>x.name===name))){const names=[...new Set([...(hook.event_types||[]).map(x=>x.name),...paypalEvents])];await api('/v1/notifications/webhooks/'+encodeURIComponent(hook.id),token,send,{method:'PATCH',body:JSON.stringify([{op:'replace',path:'/event_types',value:names.map(name=>({name}))}])});hook=await api('/v1/notifications/webhooks/'+encodeURIComponent(hook.id),token,send);}
  if(typeof hook.id!=='string'||!/^[A-Z0-9]{5,64}$/i.test(hook.id)||hook.url!==target||!hook.event_types?.some(x=>x.name==='*')&&paypalEvents.some(name=>!hook.event_types?.some(x=>x.name===name)))throw Error('Sandbox webhook configuration not verified.');
  await env.DONATION_DB.prepare("INSERT INTO donation_provider_settings(name,value,updated_at) VALUES ('paypal_sandbox_webhook_id',?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(hook.id,new Date().toISOString()).run();
  return {testMode:true,provider:'paypal',webhookId:hook.id,url:target,events:paypalEvents,productionChanged:false};
 }finally{await env.DONATION_DB.prepare("DELETE FROM donation_provider_settings WHERE name='paypal_setup_lock' AND value=?").bind(lock.value).run();}
}
