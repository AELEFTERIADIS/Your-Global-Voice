// Provider-native monthly subscriptions, shared by existing sandbox/live adapters. No SDK.
export const subscriptionEvents=Object.freeze(['BILLING.SUBSCRIPTION.ACTIVATED','BILLING.SUBSCRIPTION.CANCELLED','BILLING.SUBSCRIPTION.SUSPENDED','BILLING.SUBSCRIPTION.PAYMENT.FAILED','PAYMENT.SALE.COMPLETED','PAYMENT.SALE.DENIED','PAYMENT.SALE.REFUNDED','PAYMENT.SALE.REVERSED']);
// Compare USD in integer cents: PayPal may return "10", "10.0" or "10.00".
export function paypalUsdCents(value){if(typeof value!=='string'||!/^\d{1,8}(?:\.\d{1,2})?$/.test(value))return null;const [whole,fraction='']=value.split('.');return Number(whole)*100+Number(fraction.padEnd(2,'0'));}
export function inspectMonthlyPayPalPlan(plan,amountCents,productId){
 const cycle=plan.billing_cycles?.[0],actual={status:plan.status??null,productId:plan.product_id??null,cycles:plan.billing_cycles?.length??null,tenure:cycle?.tenure_type??null,sequence:cycle?.sequence??null,totalCycles:cycle?.total_cycles??null,interval:cycle?.frequency?.interval_unit??null,intervalCount:cycle?.frequency?.interval_count??null,currency:cycle?.pricing_scheme?.fixed_price?.currency_code??null,amount:cycle?.pricing_scheme?.fixed_price?.value??null,setupFee:plan.payment_preferences?.setup_fee?.value??'0',taxPercentage:plan.taxes?.percentage??'0'};
 const expected={status:'ACTIVE',productId,cycles:1,tenure:'REGULAR',sequence:1,totalCycles:0,interval:'MONTH',intervalCount:1,currency:'USD',amount:(amountCents/100).toFixed(2),setupFee:'0',taxPercentage:'0'};
 const mismatches=[];for(const key of Object.keys(expected)){const matches=key==='amount'?paypalUsdCents(actual[key])===amountCents:key==='setupFee'?paypalUsdCents(actual[key])===0:key==='taxPercentage'?Number(actual[key])===0:actual[key]===expected[key];if(!matches)mismatches.push({field:key,expected:expected[key],actual:actual[key]});}
 return {planId:plan.id,valid:mismatches.length===0,expected,actual,mismatches,equivalentAmountFormatting:paypalUsdCents(actual.amount)===amountCents&&actual.amount!==expected.amount};
}
export function verifyMonthlyPayPalPlan(plan,amountCents,productId){const inspection=inspectMonthlyPayPalPlan(plan,amountCents,productId);if(!inspection.valid){const error=Error('Native PayPal plan cadence, amount or fees differ.');error.planInspection=inspection;throw error;}return plan;}
function inventory(list,key){if(Array.isArray(list?.[key]))return list[key];if(list&&list[key]===undefined&&(list.total_items===0||list.total_pages===0))return [];throw Error('Native '+(key==='products'?'product':'plan')+' inventory unverified.');}
export async function ensureMonthlyPayPalPlan(amountCents,api,cache){
 if(!Number.isSafeInteger(amountCents)||amountCents<100||amountCents>1000000)throw Error('Invalid monthly USD amount.');
 let productId=await cache.get('product');
 if(!productId){
  let found=[];for(let page=1;page<=10;page++){const list=await api('/v1/catalogs/products?page_size=20&page='+page+'&total_required=true');const items=inventory(list,'products');found.push(...items.filter(p=>p.name==='Your Global Voice Monthly Donations'));if(items.length<20)break;if(page===10)throw Error('Product inventory needs review; no duplicate created.');}
  if(found.length>1)throw Error('Duplicate native donation products need review.');
  const product=found[0]||await api('/v1/catalogs/products',{method:'POST',headers:{'PayPal-Request-Id':'ygv-monthly-donation-product-v1'},body:JSON.stringify({name:'Your Global Voice Monthly Donations',type:'SERVICE',category:'CHARITY'})});productId=product.id;await cache.put('product',productId);
 }
 const product=await api('/v1/catalogs/products/'+encodeURIComponent(productId));if(product.id!==productId||product.name!=='Your Global Voice Monthly Donations'||product.type!=='SERVICE')throw Error('Native monthly product differs.');
 const key='plan-usd-month-'+amountCents;let planId=await cache.get(key);
 if(!planId){
  const name='YGV USD '+(amountCents/100).toFixed(2)+' monthly';let found=[];
  for(let page=1;page<=20;page++){const list=await api('/v1/billing/plans?product_id='+encodeURIComponent(productId)+'&page_size=20&page='+page+'&total_required=true');const items=inventory(list,'plans');found.push(...items.filter(p=>p.name===name&&p.product_id===productId));if(items.length<20)break;if(page===20)throw Error('Plan inventory needs review; no duplicate created.');}
  if(found.length>1)throw Error('Duplicate monthly price plans need review.');
  const plan=found[0]||await api('/v1/billing/plans',{method:'POST',headers:{'PayPal-Request-Id':'ygv-usd-monthly-'+amountCents},body:JSON.stringify({product_id:productId,name,status:'ACTIVE',quantity_supported:false,billing_cycles:[{frequency:{interval_unit:'MONTH',interval_count:1},tenure_type:'REGULAR',sequence:1,total_cycles:0,pricing_scheme:{fixed_price:{currency_code:'USD',value:(amountCents/100).toFixed(2)}}}],payment_preferences:{auto_bill_outstanding:true,setup_fee_failure_action:'CANCEL',payment_failure_threshold:1}})});planId=plan.id;await cache.put(key,planId);
 }
 if(!/^P-[A-Z0-9]{10,48}$/.test(planId||''))throw Error('Native plan ID differs.');return verifyMonthlyPayPalPlan(await api('/v1/billing/plans/'+planId),amountCents,productId);
}
export function verifyPayPalSubscription(sub,intent,plan){
 if(!/^I-[A-Z0-9]{5,48}$/.test(sub.id||'')||sub.custom_id!==intent.requestId||sub.plan_id!==plan.id||sub.plan_overridden===true||sub.quantity&&sub.quantity!=='1'||Number(sub.shipping_amount?.value||0)!==0)throw Error('Subscription attribution, plan or quantity differs.');return sub;
}
export function monthlyApprovalURL(sub,sandbox){const href=sub.links?.find(l=>l.rel==='approve')?.href,url=new URL(href);if(url.origin!==(sandbox?'https://www.sandbox.paypal.com':'https://www.paypal.com')||url.username||url.password||!['/webapps/billing/subscriptions','/checkoutnow'].includes(url.pathname))throw Error('Invalid native subscription approval destination.');return url.href;}
export async function readPayPalSubscriptionPayments(sub,api,{atTime}={}){
 const created=Date.parse(sub.create_time);if(!Number.isFinite(created))throw Error('Subscription creation time unavailable.');
 const selected=Date.parse(atTime),start=new Date(Number.isFinite(selected)?selected-86400000:Math.max(created-86400000,Date.now()-179*86400000)).toISOString(),end=new Date(Number.isFinite(selected)?Math.min(selected+86400000,Date.now()+60000):Date.now()+60000).toISOString();
 const list=await api('/v1/billing/subscriptions/'+sub.id+'/transactions?start_time='+encodeURIComponent(start)+'&end_time='+encodeURIComponent(end));if(!Array.isArray(list.transactions))throw Error('Native subscription payments unavailable.');return list.transactions;
}
export function verifiedMonthlyTransaction(transaction,amountCents){return transaction?.status==='COMPLETED'&&transaction.amount_with_breakdown?.gross_amount?.currency_code==='USD'&&paypalUsdCents(transaction.amount_with_breakdown.gross_amount.value)===amountCents;}
