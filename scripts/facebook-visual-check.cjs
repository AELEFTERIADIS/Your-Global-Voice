const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url='https://www.facebook.com/people/Your-Global-Voice-Inc/61565778235381/';
const origin='https://ygvoice.org';
const files=['index','about','mission','purposes','causes','projects','get-involved','donate','contact','human-rights','humanitarian','animal-welfare','environmental-protection','andreas-elefteriadis','maximos-weimar','robert-shillenn','coming-soon'];
(async()=>{
  // Wait for the normal Pages publication; this verification never publishes anything.
  let active=false;
  for(let i=0;i<48;i++){
    try{
      const response=await fetch(origin+'/index.html?facebook-review=87ea8cfa-'+i,{cache:'no-store'});
      active=response.ok&&(await response.text()).includes(url);
      if(active)break;
    }catch{}
    await new Promise(r=>setTimeout(r,5000));
  }
  assert.ok(active,'The Facebook link was not published to ygvoice.org within the check window');
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox']});
  let clicks=0,anchorCount=0;
  try {
    for(const viewport of [{width:1440,height:900},{width:390,height:844}]){
      const context=await browser.newContext({viewport,deviceScaleFactor:1,isMobile:viewport.width<500,hasTouch:viewport.width<500});
      // Keep all payment providers and other external requests isolated. Verify the actual requested Facebook URL without requiring login.
      await context.route('**/*',route=>{
        const u=route.request().url();
        if(u.startsWith(origin+'/')) return route.continue();
        if(u===url) return route.fulfill({status:200,contentType:'text/html',body:'<title>Facebook destination URL verified</title>'});
        return route.abort();
      });
      const page=await context.newPage();
      for(const file of files){
        const tag=viewport.width+'px '+file;
        const response=await page.goto(origin+'/'+file+'.html?facebook-review=87ea8cfa');
        assert.ok(response.ok(),tag);
        const links=page.locator('a[aria-label^="Facebook"]');
        const expected=['index','donate'].includes(file)?2:1;
        const raw=await response.text();
        const count=raw.split(url).length-1;
        assert.equal(count,expected,tag+' published markup');anchorCount+=count;
        const runtimeCount=await links.count();
        assert.ok(runtimeCount>=1&&runtimeCount<=expected,tag+' runtime responsive templates');
        let visibleCount=0;
        for(let i=0;i<runtimeCount;i++){
          const link=links.nth(i);assert.equal(await link.getAttribute('href'),url,tag);assert.equal(await link.getAttribute('target'),'_blank',tag);
          if(!await link.isVisible())continue;
          visibleCount++;
          await link.evaluate(el=>el.scrollIntoView({block:'center',inline:'center'}));
          const points=await link.evaluate(el=>{
            const box=(el.classList.contains('mobile-social-facebook')?el:el.querySelector('svg')).getBoundingClientRect();
            return [[.5,.5],[.15,.5],[.85,.5],[.5,.15],[.5,.85]].map(([x,y])=>{const px=box.x+box.width*x,py=box.y+box.height*y;return {x:px,y:py,hit:document.elementFromPoint(px,py)?.closest('a')===el}})
          });
          assert.ok(points.every(p=>p.hit),tag+' icon hit area');
          const p=points[2],oldUrl=page.url();const [popup]=await Promise.all([context.waitForEvent('page'),viewport.width<500?page.touchscreen.tap(p.x,p.y):page.mouse.click(p.x,p.y)]);
          await popup.waitForURL(url);assert.equal(popup.url(),url);assert.equal(page.url(),oldUrl);await popup.close();clicks++;
          console.log('PASS live',tag,'full icon opened exact Facebook URL in new tab');
        }
        assert.equal(visibleCount,viewport.width>=1280||['index','donate','contact','human-rights','humanitarian'].includes(file)?1:0,tag+' expected visible icon');
      }
      await context.close();
    }
  }finally{await browser.close()}
  console.log(JSON.stringify({liveAnchorsChecked:anchorCount,liveClicks:clicks},null,2));assert.equal(anchorCount,38);assert.equal(clicks,22);
})().catch(e=>{console.error(e);process.exitCode=1});
