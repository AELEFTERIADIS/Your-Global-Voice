export function pendingProductionActions(report){
 if(!report||report.configurationRequiresReview)return ['service_verification'];
 if(report.liveCheckoutEnabled!==false)throw Error('Live checkout must stay disabled during preparation.');
 if(!['standard_live','restricted_live'].includes(report.credentialKind)||report.verificationErrors?.some(e=>e.check==='account_identity'&&e.reason==='authentication_rejected'))return ['live_credential'];
 if(report.verificationErrors?.some(e=>e.reason==='permission_denied'))return ['credential_permissions_or_provider_access'];
 if(report.verificationErrors?.length)return ['service_verification'];
 if(!report.accountId)return ['account_identity'];
 const actions=[];
 if(!report.accountMatched)actions.push('confirm_receiving_account');
 if(!report.checkoutPermissionProbePassed)actions.push('checkout_permission_verification');
 if(!report.liveKeyVerified||!report.cardCapabilityVerified)actions.push('stripe_account_readiness');
 if(!report.cardConfigurationVerified||!report.walletRestrictionsVerified)actions.push('card_only_settings');
 if(!report.webhookConfigured)actions.push('production_webhook');
 if(!report.webhookSecretPresent)actions.push('encrypted_webhook_secret');
 if(!report.signedWebhookProbeVerified)actions.push('webhook_signature_probe');
 return actions;
}

export function serviceFailureSummary(report){
 if(report?.workerFailure){const f=report.workerFailure;return 'Worker failure at '+f.phase+': '+f.name+': '+f.message;}
 const failure=report?.stripeRequests?.find(x=>x.workerOrNetworkError||(x.httpStatus>=300&&(!x.nonfinancialPermissionProbe||!report.checkoutPermissionProbePassed)));
 if(!failure)return 'Service verification stopped without an upstream response detail. No configuration changes should be inferred.';
 if(failure.workerOrNetworkError)return failure.method+' '+failure.endpoint+' failed before an HTTP response: '+failure.workerOrNetworkError.name+': '+failure.workerOrNetworkError.message;
 const e=failure.stripeError||{};return failure.method+' '+failure.endpoint+' returned HTTP '+failure.httpStatus+(failure.stripeRequestId?' ('+failure.stripeRequestId+')':'')+': '+[e.type,e.code,e.param,e.message].filter(Boolean).join(' | ');
}
