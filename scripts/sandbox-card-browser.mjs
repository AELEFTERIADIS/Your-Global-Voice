// Optional hosted-SANDBOX card automation. Never imports a personal browser profile.
import{mkdir,readFile,writeFile}from'node:fs/promises';import{resolve}from'node:path';import{homedir}from'node:os';import{pathToFileURL}from'node:url';import{execFileSync}from'node:child_process';
export async function createSandboxCardBrowser(){
 const tools=resolve(homedir(),'.ygvoice-sandbox-browser-tools');await mkdir(tools,{recursive:true,mode:0o700});const module=resolve(tools,'node_modules/playwright/index.mjs');
 try{await readFile(module);}catch{
  console.log('Preparing the local sandbox browser helper (Playwright 1.66.0). No website files or Cloudflare resources change.');
  await writeFile(resolve(tools,'package.json'),'{"private":true}',{mode:0o600});
  execFileSync(process.platform==='win32'?'npm.cmd':'npm',['install','--prefix',tools,'--no-save','--package-lock=false','playwright@1.66.0'],{stdio:['ignore','ignore','ignore'],timeout:240000});
 }
 const {chromium}=await import(pathToFileURL(module).href),browser=await chromium.launch({channel:process.platform==='linux'?undefined:'chrome',...(process.platform==='linux'?{executablePath:'/usr/bin/chromium'}:{}),headless:false});
 const visible=async(page,selector)=>{for(const frame of page.frames()){const locator=frame.locator(selector);for(let i=0;i<await locator.count();i++){const n=locator.nth(i);if(await n.isVisible())return n;}}return null;};
 return {
  close:()=>browser.close(),
  async openCheckout({url,item,session}){
   const target=new URL(url);if(item.provider!=='stripe'||item.paymentMethod!=='card'||session?.testMode!==true||!/^cs_test_[a-zA-Z0-9]+$/.test(session.checkoutReference||'')||target.origin!=='https://checkout.stripe.com'||!target.pathname.includes(session.checkoutReference))throw Error('Browser automation only accepts verified Stripe test Sessions.');
   const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage();await page.goto(url,{waitUntil:'domcontentloaded'});
   try{
    await page.waitForTimeout(1500);
    if(await page.locator('iframe[src*="captcha"]').evaluateAll(nodes=>nodes.some(n=>{const r=n.getBoundingClientRect();return r.width>50&&r.height>50;}))){console.log('Complete the provider challenge in the sandbox browser. No challenge bypass is attempted.');return {outcome:'manual_required'};}
    const number=await visible(page,'#cardNumber,input[autocomplete="cc-number"]');if(!number){console.log('Select Card and complete this hosted sandbox form manually; automatic field matching was unavailable.');return {outcome:'manual_required'};}
    const fill=async(selector,value)=>{const field=await visible(page,selector);if(field)await field.fill(value);};
    await fill('input[type="email"]','ygv.sandbox.'+crypto.randomUUID()+'@example.org');
    const expectedCard=item.interaction==='decline'?'4000000000000002':item.interaction==='3ds'?'4000000000003220':item.interaction==='dispute'?'4000000000000259':'4242424242424242';
    await number.fill(expectedCard);
    await fill('#cardExpiry,input[autocomplete="cc-exp"]','1234');await fill('#cardCvc,input[autocomplete="cc-csc"]','123');
    await fill('#billingName,input[autocomplete="cc-name"]','YGV Sandbox Test');
    const country=await visible(page,'select#billingCountry,select[autocomplete="billing country"]');if(country)await country.selectOption('US');
    await fill('#billingPostalCode,input[autocomplete="billing postal-code"]','10001');
    for(const frame of page.frames()){const save=frame.getByRole('checkbox',{name:/save.*(?:info|payment)|remember me/i});if(await save.count()===1&&await save.isVisible().catch(()=>false))await save.uncheck();}
    const submit=await visible(page,'button.SubmitButton,button[type="submit"]');if(!submit)throw Error('No unambiguous card submit control.');
    const label=await submit.innerText();if(!/pay|donate|subscribe/i.test(label)||/paypal|apple|google|with link/i.test(label))throw Error('Ambiguous provider submit control.');
    if((await number.inputValue()).replace(/\D/g,'')!==expectedCard)throw Error('Scenario card input was replaced; do not submit a different card.');
    await submit.click();
    for(let i=0;i<12;i++){
     await page.waitForTimeout(1000);
     if(item.interaction==='decline'&&await page.getByText(/card.*declined/i).first().isVisible().catch(()=>false))return {outcome:'declined'};
     if(item.interaction==='3ds')for(const frame of page.frames()){
      // Stripe's documented test authentication simulator, never a real-bank challenge.
      if(!/^https:\/\/(?:hooks|js)\.stripe\.com\//.test(frame.url()))continue;
      const complete=frame.getByRole('button',{name:/^complete authentication$/i});if(await complete.isVisible().catch(()=>false)){await complete.click();return {outcome:'test_authentication_completed'};}
     }
     if(!page.url().startsWith('https://checkout.stripe.com/'))return {outcome:'submitted'};
    }
    return {outcome:'submitted_or_manual_required'};
   }catch{console.log('This sandbox Checkout needs browser interaction. Keep the same Session; payment success is determined only from the ledger/webhook checks.');return {outcome:'manual_required'};}
  }
 };
}
