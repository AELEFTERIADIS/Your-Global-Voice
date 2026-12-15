// Shared raw-body signature verification and pinned Stripe schema contract.
export const STRIPE_API_VERSION='2024-06-20';
export const STRIPE_WEBHOOK_API_VERSIONS=Object.freeze([STRIPE_API_VERSION,'2026-09-30.endive']);
export const STRIPE_TEST_EVENTS=Object.freeze(['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired','invoice.paid','invoice.payment_failed','customer.subscription.updated','customer.subscription.deleted','charge.refunded','charge.dispute.created','charge.dispute.closed']);
export async function verifyStripeSignature(bytes,header,secret,now=Date.now()){
 if(!/^whsec_\S+$/.test(secret||''))throw Error('Sandbox webhook secret required.');
 const parts=(header||'').split(',').map(p=>p.trim().split('=')),times=parts.filter(([k])=>k==='t'),signatures=parts.filter(([k,v])=>k==='v1'&&/^[a-f0-9]{64}$/i.test(v||''));
 if(times.length!==1||!/^\d+$/.test(times[0][1]||'')||Math.abs(now/1000-Number(times[0][1]))>300||!signatures.length)throw Error('Invalid webhook timestamp/signature.');
 const prefix=new TextEncoder().encode(times[0][1]+'.'),message=new Uint8Array(prefix.length+bytes.length);message.set(prefix);message.set(bytes,prefix.length);
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']),mac=new Uint8Array(await crypto.subtle.sign('HMAC',key,message));
 let valid=0;for(const [,sig] of signatures){const decoded=Uint8Array.from(sig.match(/../g),x=>parseInt(x,16));let difference=0;for(let i=0;i<mac.length;i++)difference|=mac[i]^decoded[i];valid|=difference===0?1:0;}
 if(!valid)throw Error('Invalid webhook signature.');
}
