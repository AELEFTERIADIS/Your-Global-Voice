// Strict proof for the two failed scenarios only; never reinterpret Link payments.
export function verifiedDirectCardScenario(report,scenario){
 if(report?.testMode!==true||report.diagnosticsVersion!==1||report.scenario!==scenario||report.verified!==true)return false;
 const d=report.diagnostics;if(!d||d.wallet!==null)return false;
 if(scenario==='3ds')return d.cardLast4==='3220'&&d.paymentStatus==='succeeded'&&d.threeDSResult==='authenticated'&&d.amountReceivedCents===1000;
 if(scenario==='decline')return d.cardLast4==='0002'&&d.paymentStatus==='requires_payment_method'&&d.amountReceivedCents===0&&d.declineCode==='card_declined';
 return false;
}
