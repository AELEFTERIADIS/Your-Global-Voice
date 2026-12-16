import {createPayPalSubscriptionTest,paypalSubscriptionTestReport,paypalSubscriptionReadiness} from './paypal-subscriptions-test.mjs';
import {configureExistingPayPalSandboxWebhook} from './paypal-test-configuration.mjs';
import {paypalSandboxWebhook,PayPalWebhookRejection} from './paypal-test-webhook.mjs';
import {diagnoseSandboxAch,diagnoseSandboxGooglePay,createCentralStripeCheckout,centralStripeWebhook,reconcileCentralStripeDonation,centralStripeReport,verifyCentralStripeWallet,advanceSandboxSubscription,donationActivationReadiness,refundCentralStripeSandbox,verifySandboxCardScenario,StripeWebhookRejection} from './centralized-stripe-test.mjs';
import { testReadiness } from './donation-test-readiness.mjs';
import { verifySyntheticLedger } from './synthetic-ledger-test.mjs';
import { PayPalSandboxError } from './paypal-test-diagnostics.mjs';
import { createTestCheckout, reconcileTestDonation, captureTestPayPal, inspectTestPayPalOrder, refundTestPayPal } from './donation-test-service.mjs';
const response=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export default { async fetch(request,env) {
 if(env.DONATION_TEST_MODE!=='true' || !env.DONATION_DB || typeof env.DONATION_TEST_ADMIN_TOKEN!=='string' || env.DONATION_TEST_ADMIN_TOKEN.length<32)return response(503,{message:'Test ledger is not configured.'});
 const path=new URL(request.url).pathname;
 if(path==='/test/paypal/webhook'&&request.method==='POST'){try{return response(200,await paypalSandboxWebhook(request,env));}catch(error){return response(error instanceof PayPalWebhookRejection?400:503,{message:'Sandbox PayPal webhook not accepted. No success claimed.'});}}
 if(path==='/test/stripe/webhook'&&request.method==='POST'){
  try{return response(200,await centralStripeWebhook(request,env));}
  catch(error){return response(error instanceof StripeWebhookRejection?400:503,{message:'Sandbox webhook was not accepted. No payment confirmation issued.'});}
 }
 if(path==='/return' && request.method==='GET')return response(200,{message:'Test checkout returned. Use authenticated reconciliation; this is not payment confirmation.'});
 if(request.headers.get('Authorization')!=='Bearer '+env.DONATION_TEST_ADMIN_TOKEN)return response(403,{message:'Forbidden.'});
 if(request.method!=='POST' || !['/test/donations','/test/reconcile','/test/paypal/capture','/test/ledger/verify','/test/readiness','/test/stripe/report','/test/paypal/status','/test/paypal/configure-webhook','/test/stripe/wallet-evidence','/test/stripe/advance-subscription','/test/activation-readiness','/test/stripe/refund','/test/paypal/refund','/test/stripe/scenario-evidence','/test/stripe/google-pay-diagnostics','/test/stripe/ach-diagnostics','/test/paypal/subscriptions/report','/test/paypal/subscriptions/readiness'].includes(path))return response(404,{message:'Not found.'});
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return response(415,{message:'JSON required.'});
 try {
  const reader=request.body?.getReader();if(!reader)return response(400,{message:'Invalid request.'});
  let text='',size=0;const decoder=new TextDecoder();while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2048){await reader.cancel();return response(413,{message:'Request too large.'});}text+=decoder.decode(value,{stream:true});}
  const data=JSON.parse(text+decoder.decode());
  const record=path==='/test/reconcile'?await env.DONATION_DB.prepare('SELECT provider FROM donations WHERE id=?').bind(data.donationId).first():null;
  const result=path==='/test/paypal/subscriptions/readiness'?await paypalSubscriptionReadiness(env):path==='/test/paypal/subscriptions/report'?await paypalSubscriptionTestReport(env,data.donationId):path==='/test/stripe/ach-diagnostics'?await diagnoseSandboxAch(env,data.donationId,fetch,{invoiceId:data.invoiceId}):path==='/test/stripe/google-pay-diagnostics'?await diagnoseSandboxGooglePay(env,data.donationId):path==='/test/stripe/scenario-evidence'?await verifySandboxCardScenario(env,data.donationId,data.scenario):path==='/test/stripe/refund'?await refundCentralStripeSandbox(env,data.donationId,data.requestId):path==='/test/paypal/refund'?await refundTestPayPal(env,data.donationId,data.requestId):path==='/test/stripe/wallet-evidence'?await verifyCentralStripeWallet(env,data.donationId,data.wallet):path==='/test/stripe/advance-subscription'?await advanceSandboxSubscription(env,data.donationId,data.requestId):path==='/test/activation-readiness'?await donationActivationReadiness(env):path==='/test/paypal/configure-webhook'?await configureExistingPayPalSandboxWebhook(env):path==='/test/paypal/status'?await inspectTestPayPalOrder(env,data.donationId):path==='/test/stripe/report'?await centralStripeReport(env,data.donationId):path==='/test/readiness'?await testReadiness(env):path==='/test/ledger/verify'?await verifySyntheticLedger(env,data):path==='/test/donations'?(data.provider==='paypal'&&data.frequency==='monthly'?await createPayPalSubscriptionTest(env,data):data.provider==='stripe'?await createCentralStripeCheckout(env,data):await createTestCheckout(env,data,new URL('/return',request.url).href)):path==='/test/paypal/capture'?await captureTestPayPal(env,data.donationId):record?.provider==='stripe'?await reconcileCentralStripeDonation(env,data.donationId)||await reconcileTestDonation(env,data.donationId):await reconcileTestDonation(env,data.donationId);
  return response(200,result);
 } catch(error) {
  if(error instanceof PayPalSandboxError)return response(400,{message:'PayPal Sandbox request failed.',diagnostic:error.diagnostic});
  return response(400,{message:'Test donation request failed validation or provider verification. Inspect test records before retrying.'});
 }
} };

