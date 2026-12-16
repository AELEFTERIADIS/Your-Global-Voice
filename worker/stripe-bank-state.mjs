// Native Stripe bank-payment verification. Uses existing PaymentIntent/Charge Read permissions.
const ref=x=>typeof x==='string'?x:x?.id;
export async function readLiveBankPayment(intent,piId,read,{invoiceId,validateMetadata}={}){
 if(!piId)return {status:'pending',paymentVerified:false};
 if(!/^pi_[A-Za-z0-9]+$/.test(piId))throw Error('Bank payment reference differs.');
 const pi=await read('payment_intents/'+piId);
 if(pi.id!==piId||pi.livemode!==true||pi.currency!=='usd'||pi.amount!==intent.amountCents)throw Error('Bank payment identity or amount differs.');
 if(!invoiceId)validateMetadata?.(pi.metadata);
 let charge=null;
 if(ref(pi.latest_charge)){
  if(!/^ch_[A-Za-z0-9]+$/.test(ref(pi.latest_charge)))throw Error('Bank charge reference differs.');charge=await read('charges/'+ref(pi.latest_charge));
  if(charge.id!==ref(pi.latest_charge)||charge.livemode!==true||ref(charge.payment_intent)!==pi.id||charge.amount!==intent.amountCents||charge.currency!=='usd'||invoiceId&&ref(charge.invoice)!==invoiceId)throw Error('Bank charge attribution differs.');
  if(charge.payment_method_details?.type!=='us_bank_account'||!ref(pi.payment_method)||ref(charge.payment_method)!==ref(pi.payment_method))throw Error('Actual payment method is not the selected bank account.');
 }
 if(pi.status==='succeeded'){
  if(pi.amount_received!==intent.amountCents||!charge||charge.paid!==true||charge.captured!==true||charge.status!=='succeeded')throw Error('Bank payment is not settled as expected.');
  if(charge.amount_refunded>0)return {status:'refunded',paymentVerified:false};if(charge.disputed===true)return {status:'disputed',paymentVerified:false};
  return {status:'settled',paymentVerified:true};
 }
 if(pi.status==='canceled'||pi.status==='requires_payment_method'&&pi.last_payment_error)return {status:'failed',paymentVerified:false};
 return {status:pi.status==='requires_action'?'requires_action':'processing',paymentVerified:false};
}
